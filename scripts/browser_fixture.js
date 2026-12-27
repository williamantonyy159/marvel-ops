(() => {
  let account={uid:'synthetic',displayName:'William',email:'review@example.invalid',emailVerified:true};
  const today=new Date().toLocaleDateString('sv-SE');
  const tickets=['Invoice','Receipt','Review'].map((title,i)=>({
    id:String(i+1),no:String(i+1),title,pic:'William',status:'SIT',
    blocked:i===1,kendala:i===1?'Needs confirmation':'',updatedOn:today,statusSince:today
  }));
  const rows=[{by:'William',desc:'Invoice check',date:today,minutes:30,type:'Other',status:'Done'}];
  const noop=()=>{};
  const notes=[],listeners=new Set();
  window.testWrites=[];
  const db={
    doc(path){return {async update(patch,version){window.testWrites.push([path,patch,version])}}},
    async presence(){},
    watchBoardWork(kind,id,fn){
      const update=()=>fn(notes.filter(r=>kind==='inbox'?r.mention===id:kind==='ticket'&&r.ticket===id));
      listeners.add(update);update();return ()=>listeners.delete(update);
    },
    async boardWork(){return notes},
    async addNote(n){notes.push({...n,id:String(notes.length+1),at:Date.now()});listeners.forEach(f=>f())},
    async changeTask(old,patch){Object.assign(old,patch);listeners.forEach(f=>f())},
    async allTickets(){return tickets},
    async planningInputs(){return {logs:rows,leave:[]}},
    async readSprint(){return [{ticket:'1',estimate:120,actual:null}]},

    watchAccess(user,next){next(null);return noop},
    watchQueue(next){next([]);return noop},
    watchMembers(next){next({version:0,entries:{}});return noop},
    watchTickets(stages,closed,limit,next){next(closed?[]:tickets);return noop},
    watchFirstLog(next){next(today);return noop},
    collection(name){return {onSnapshot(next){
      next({docs:(name==='leave'?[]:rows).map((row,i)=>({id:String(i),data:()=>row}))});
      return noop;
    }}},
    restoreActivity:noop,setLeave:noop,listSprints:async()=>[{id:'1',start:today,end:today,name:'Test sprint',version:1}],activityPage:async()=>({events:[]})
  };
  window.MARVEL_OPS_CONFIG={firebaseConfig:{apiKey:'test',projectId:'demo'}};
  window.firebase={};
  window.FirebaseDb.createFirebaseAdapter=()=>({auth:{currentUser:()=>account,onAuthStateChanged:fn=>{window.testEndSession=()=>{account=null;fn(null)};fn(account)}},db});
})();
