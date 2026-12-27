// Only keep the fields needed for the report, never editor identities or work notes.
const SprintReport = (() => {
  const jakarta = new Intl.DateTimeFormat('sv-SE', {timeZone:'Asia/Jakarta'});
  const valid = s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s)
    && Number.isFinite(Date.parse(s)) && new Date(s).toISOString().startsWith(s);
  const done = s => s === 'Complete' || s === 'Closed';

  function transition(event, normalize) {
    if (event.kind !== 'tickets' || !event.after || event.restoredFrom) return null;
    const before = normalize(event.before?.status);
    const after = normalize(event.after.status);
    if (!after || before === after) return null;
    const date = valid(event.after.statusSince) ? event.after.statusSince : jakarta.format(event.at.toDate());
    const since = event.before?.statusSince;
    return {id:event.recordId, before, after, date, since:valid(since) ? since : null,
      person:event.after.pic || 'Unassigned'};
  }

  // Input is chronological. Keep the first observed completion across reopenings.
  function analyze(changes, currentIds, from, to, days) {
    const completed = new Set(), starts = new Map(), stages = new Map(), deliveries = [];
    for (const {id,before,after,since,date,person} of changes) {
      if (!currentIds.has(id)) continue;
      const selected = date >= from && date <= to;
      if (done(before)) completed.add(id);
      if (before && !done(before) && since && since <= date) {
        if (before === 'On Development' && !starts.has(id)) starts.set(id,since);
        if (selected) {
          if (!stages.has(before)) stages.set(before,{name:before,count:0,total:0,slow:new Set()});
          const stage = stages.get(before), duration = days(since,date);
          stage.total += duration;
          stage.count++;
          if (duration >= 3) stage.slow.add(id);
        }
      }
      if (after === 'On Development' && !starts.has(id)) starts.set(id,date);
      if (done(after) && !completed.has(id)) {
        completed.add(id);
        // Creation in an already completed state is not an observed delivery.
        if (!before || !selected) continue;
        const start = starts.get(id);
        deliveries.push({id,date,person,cycle:start && start<=date ? days(start,date) : null});
      }
    }
    const ranked = [...stages.values()].sort((a,b)=>b.slow.size-a.slow.size || b.total-a.total);
    return {deliveries, stages:ranked};
  }

  function series(deliveries, from, to, monthly) {
    const d = new Date(from);
    if (monthly) d.setUTCDate(1);
    else d.setUTCDate(d.getUTCDate() - (d.getUTCDay()+6)%7);
    const rows = [];
    let i = 0;
    const sorted = [...deliveries].sort((a,b)=>a.date.localeCompare(b.date));
    while (d.getTime() <= Date.parse(to)) {
      const key = d.toISOString().slice(0,monthly ? 7 : 10);
      if (monthly) d.setUTCMonth(d.getUTCMonth()+1);
      else d.setUTCDate(d.getUTCDate()+7);
      const start = i;
      while (i < sorted.length && Date.parse(sorted[i].date) < d.getTime()) i++;
      rows.push({key,count:i-start});
    }
    return rows;
  }
  // The immutable audit stream is ordered newest first. Only commit a new checkpoint
  // once every page has arrived. Replaying the boundary is idempotent by event ID.
  async function refresh(previous, read, normalize, current) {
    const since = previous?.since ?? null;
    let cursor = null, kind = 'tickets', newest = since;
    const delta = [];
    do {
      let page;
      try {
        page = await read(cursor, 200, kind, since);
      } catch (error) {
        if (cursor || error.code !== 'failed-precondition' || !current()) throw error;
        kind = null; // Index building. Keep the timestamp constraint on every page.
        page = await read(null, 200, kind, since);
      }
      if (!current()) return null;
      for (const event of page.events) {
        if (event.kind !== 'tickets') continue;
        if (!delta.length) newest = event.at;
        const {id, recordId, after, undoOf} = event;
        delta.push({id, recordId, undoOf,
          ticket: after && {no:after.no, title:after.title},
          move: undoOf ? null : transition(event, normalize)});
      }
      cursor = page.cursor;
    } while (cursor);

    const moves = new Map(previous?.moves);
    const byId = new Map(previous?.byId);
    const undone = new Set(delta.map(e=>e.undoOf).filter(Boolean));
    for (const e of delta.reverse()) {
      if (e.ticket) byId.set(e.recordId, e.ticket);
      else byId.delete(e.recordId);
      if (e.undoOf) moves.delete(e.undoOf);
      // Reinsert overlaps in server order, including ties across page boundaries.
      moves.delete(e.id);
      if (e.move && !undone.has(e.id)) moves.set(e.id, e.move);
    }
    return {since:newest, moves, byId};
  }
  return {transition,analyze,series,refresh};
})();
if (typeof module !== 'undefined') module.exports = SprintReport;
