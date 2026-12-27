// Local, bounded diagnostics. Never keep error objects, URLs, identities or form values.
(() => {
  'use strict';
  const events = [];
  const categories = new Set(['script', 'asset', 'promise', 'access', 'listener', 'save', 'boot', 'render', 'paint', 'long-task']);
  const record = (kind, ms) => {
    if (!categories.has(kind)) return;
    if (events.length === 50) events.shift();
    const entry = {kind, at: Math.round(performance.now())};
    if (Number.isFinite(ms)) entry.ms = Math.round(ms);
    events.push(entry);
  };
  window.MarvelDiagnostics = Object.freeze({record, snapshot: () => events.map(e => ({...e}))});
  addEventListener('error', e => {
    if (e.target === window) record('script');
    else if (['SCRIPT','LINK'].includes(e.target?.tagName)) record('asset');
  }, true);
  addEventListener('unhandledrejection', () => record('promise'));
  addEventListener('load', () => record('boot', performance.now()), {once:true});
  if (window.PerformanceObserver) {
    for (const type of ['paint','longtask']) {
      if (!PerformanceObserver.supportedEntryTypes?.includes(type)) continue;
      new PerformanceObserver(list => {
        for (const entry of list.getEntries()) {
          if (type === 'paint') record('paint',entry.startTime);
          else if (entry.duration >= 200) record('long-task',entry.duration);
        }
      }).observe({type, buffered:true});
    }
  }
})();
