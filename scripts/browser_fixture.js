(() => {
  let account={uid:'synthetic',displayName:'William',email:'review@example.invalid',emailVerified:true};
  const today=new Date().toLocaleDateString('sv-SE');
  const tickets=['Invoice','Receipt','Review'].map((title,i)=>({
    id:String(i+1),no:String(i+1),title,pic:'William',status:'SIT',
    blocked:i===1,kendala:i===1?'Needs confirmation':'',updatedOn:today,statusSince:today
  }));
  let currentTickets=tickets;
  const rows=[{by:'William',desc:'Invoice check',date:today,minutes:30,type:'Other',status:'Done'}];
  const noop=()=>{};
  const notes=Array.from({length:27},(_,i)=>({kind:'comment',ticket:'2',mention:'William',
    author:'Sam',uid:'example',body:'Earlier comment '+i,id:'old'+i,at:Date.now()-50000+i})),listeners=new Set();
  window.testWrites=[];
  const pulseTest=window.pulseTest={hold:false,pending:[],access:0,queue:0,inbox:0};
  window.testPrefs={};
  const db={
    async savePreferences(key,data){window.testPrefs[key]=data},
    doc(path){return {async update(patch,version){if(window.failOnce){window.failOnce=false;throw Error('conflict')}window.testWrites.push([path,patch,version])}}},
    async presence(){},
    watchBoardWork(kind,id,fn,error,limit=25){
      if(kind==='inbox')pulseTest.inbox++;
      const update=()=>{
        const rows=notes.filter(r=>kind==='inbox'?r.mention===id:kind==='ticket'&&r.ticket===id);
        fn(rows.slice(-limit),rows.length>limit);
      };
      listeners.add(update);update();return ()=>listeners.delete(update);
    },
    async boardWork(){return notes},
    async addNote(n){notes.push({...n,id:String(notes.length+1),at:Date.now()});listeners.forEach(f=>f())},
    async changeTask(old,patch){Object.assign(old,patch);listeners.forEach(f=>f())},
    async allTickets(){return currentTickets},
    async planningInputs(){return {logs:rows,leave:[]}},
    async readSprint(){return [{ticket:'1',estimate:120,actual:null}]},

    watchAccess(user,next){
      pulseTest.access++;
      window.testAccess=next;
      next(user.uid==='synthetic'?null:{email:user.email,status:'pending'});
      return noop
    },
    watchQueue(next){pulseTest.queue++;window.testQueue=next;next([]);return noop},
    watchMembers(next){next({version:0,entries:{}});return noop},
    watchTickets(stages,closed,limit,next){
      if(!closed)window.testLateStage=enabled=>{
        currentTickets=enabled?tickets.map((t,i)=>({
          ...t,status:i===1?'Deploy Approval':t.status,
          statusSince:i===1?new Date(Date.now()-30*86400000).toLocaleDateString('sv-SE'):today,updatedOn:i===0?null:today
        })):tickets;
        next(currentTickets);
      };
      next(closed?[]:tickets);return noop
    },
    watchFirstLog(next){next(today);return noop},
    collection(name){return {onSnapshot(next){
      const send=()=>next({docs:(name==='leave'?[]:rows).map((row,i)=>({id:String(i),data:()=>row}))});
      if(pulseTest.hold)pulseTest.pending.push(send);
      else send();
      return noop;
    }}},
    restoreActivity:noop,setLeave:noop,listSprints:async()=>[{id:'1',start:today,end:today,name:'Test sprint',version:2,baseline:{version:1,legacy:false,start:today,end:today,estimates:{1:120,2:60}}}],activityPage:async()=>({events:[]})
  };
  window.MARVEL_OPS_CONFIG={firebaseConfig:{apiKey:'test',projectId:'demo'}};
  window.firebase={};
  let notify;
  const auth={
    currentUser:()=>account,
    onAuthStateChanged(fn){
      notify=fn;
      window.testEndSession=()=>{account=null;fn(null)};
      fn(account);
      return noop;
    },
    async signIn(email,password,create){
      if(!create||password!=='synthetic')throw new Error('Wrong action');
      account={uid:'guest',email,emailVerified:false};
      notify(account);
    },
    async sendPasswordReset(){throw Object.assign(new Error(),{code:'auth/user-not-found'})},
    async refreshVerification(){account.emailVerified=true;return account}
  };
  window.FirebaseDb={createFirebaseAdapter:()=>({auth,db})};
})();
