// Standalone dashboard lifecycle. A single in-flight verification avoids
// stale responses and duplicate requests. Closing a session invalidates
// outstanding work before clearing the in-memory provider token.
export function createPortalSessionState({client, onSnapshot, onDenied}) {
  let generation=0, open=false, pending=null;
  function clear() {
    generation++; open=false; pending=null;
    client.signOut(); onSnapshot(null);
  }
  function begin(snapshot) {
    generation++; pending=null;
    open=snapshot?.role==='member';
    if(!open){clear();return false;}
    onSnapshot(snapshot); return true;
  }
  function recheck() {
    if(!open)return Promise.resolve(false);
    if(pending)return pending;
    const attempt=generation;
    let check;
    check=Promise.resolve().then(()=>client.loadSession()).then(snapshot=>{
      if(attempt!==generation||!open)return false;
      if(snapshot?.role!=='member')throw Error('Denied');
      onSnapshot(snapshot); return true;
    }).catch(()=>{
      if(attempt===generation&&open){clear();onDenied();}
      return false;
    }).finally(()=>{if(pending===check)pending=null;});
    pending=check;
    return check;
  }
  return {begin, recheck, clear};
}
