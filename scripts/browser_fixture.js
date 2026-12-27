(() => {
  const account={uid:'synthetic',displayName:'William',email:'review@example.invalid',emailVerified:true};
  const today=new Date().toLocaleDateString('sv-SE');
  const tickets=['Invoice','Receipt','Review'].map((title,i)=>({
    id:String(i+1),no:String(i+1),title,pic:'William',status:'SIT',
    blocked:i===1,kendala:i===1?'Needs confirmation':'',updatedOn:today,statusSince:today
  }));
  const rows=[{by:'William',desc:'Invoice check',date:today,minutes:30,type:'Other',status:'Done'}];
  const noop=()=>{};
  const db={
    watchAccess(user,next){next(null);return noop},
    watchQueue(next){next([]);return noop},
    watchMembers(next){next({version:0,entries:{}});return noop},
    watchTickets(stages,closed,limit,next){next(closed?[]:tickets);return noop},
    watchFirstLog(next){next(today);return noop},
    collection(name){return {onSnapshot(next){
      next({docs:(name==='leave'?[]:rows).map((row,i)=>({id:String(i),data:()=>row}))});
      return noop;
    }}},
    restoreActivity:noop,setLeave:noop,listSprints:async()=>[],activityPage:async()=>({events:[]})
  };
  window.MARVEL_OPS_CONFIG={firebaseConfig:{apiKey:'test',projectId:'demo'}};
  window.firebase={};
  window.FirebaseDb.createFirebaseAdapter=()=>({auth:{currentUser:()=>account,onAuthStateChanged:fn=>fn(account)},db});
})();
