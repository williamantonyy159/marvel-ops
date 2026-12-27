// Only aggregate counts leave the backup process. Findings never mutate data.
export function audit({documents}){
  const all=new Map(documents.map(d=>[d.path,d.fields]));
  const counts={missingTicket:0,missingSprintTicket:0,staleHead:0,missingHead:0,orphanNote:0,orphanFile:0,missingFile:0,missingReply:0,brokenDependency:0,duplicateNo:0};
  const numbers=new Set();
  for(const [path,f] of all){
    if(!/^tickets\/[^/]+$/.test(path))continue;
    const n=f.no?.stringValue;
    if(!n)continue;
    if(numbers.has(n))counts.duplicateNo++;
    numbers.add(n);
  }
  for(const [path,f] of all){
    const [collection,id,sub]=path.split('/');
    if(sub==='audit'){
      const event=all.get('activity/'+f.eventId?.stringValue);
      const row=all.get(collection+'/'+id);
      const after=event?.after?.mapValue?.fields;
      if(event?.kind?.stringValue!==collection||event?.recordId?.stringValue!==id||
        !!row!==!!after||row?.revision?.stringValue!==after?.revision?.stringValue)counts.staleHead++;
    }else if(collection==='tickets'||collection==='unplanned'){
      if(f.revision&&!all.has(path+'/audit/head'))counts.missingHead++;
      if(collection==='unplanned'){
        for(const field of ['ticket','delayed']){
          const n=f[field]?.stringValue;
          if(n&&!numbers.has(n))counts.missingTicket++;
        }
      }
    }else if(collection==='sprintItems'&&!all.has('tickets/'+f.ticket?.stringValue))counts.missingSprintTicket++;
    else if(collection==='boardNotes'){
      if(!all.has('tickets/'+f.ticket?.stringValue))counts.orphanNote++;
      if(f.kind?.stringValue==='file'&&!all.has('boardFiles/'+id))counts.missingFile++;
      if(f.kind?.stringValue==='dependency'&&!all.has('tickets/'+f.target?.stringValue))counts.brokenDependency++;
      if(f.reply?.stringValue&&!all.has('boardNotes/'+f.reply.stringValue))counts.missingReply++;
    }else if(collection==='boardFiles'&&all.get('boardNotes/'+id)?.kind?.stringValue!=='file')counts.orphanFile++;
  }
  return counts;
}
