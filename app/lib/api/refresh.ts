// Coalesce bursty Realtime/focus events, serialize requests, and discard a
// fetch that started before a local mutation. No stale response may overwrite
// the server-confirmed result of a save or commit after unmount.
export function createRefreshCoordinator<T>(
  load:()=>Promise<T>,
  commit:(data:T)=>void,
  fail:(error:unknown)=>void,
) {
  let disposed=false, active=false, queued=false, blocked=false, epoch=0;
  async function refresh():Promise<void> {
    if(disposed)return;
    if(active||blocked){queued=true;return;}
    active=true;
    const started=epoch;
    try{
      const result=await load();
      if(!disposed&&!blocked&&started===epoch)commit(result);
      else if(!disposed)queued=true;
    }catch(error){
      if(!disposed&&!blocked&&started===epoch)fail(error);
    }finally{
      active=false;
      if(!disposed&&queued&&!blocked){
        queued=false;
        void refresh();
      }
    }
  }
  return {
    refresh,
    beginMutation(){blocked=true;epoch++;},
    endMutation(){blocked=false;queued=false;void refresh();},
    dispose(){disposed=true;queued=false;},
  };
}
