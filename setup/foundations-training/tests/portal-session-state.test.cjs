const {test}=require('node:test'),assert=require('node:assert/strict');
const {createPortalSessionState}=require('../staged/portal-session-state.mjs');
const old={role:'member',profile:{year:'2026',dues:'Paid'},resources:[]};
const fresh={role:'member',profile:{year:'2027',dues:'Not marked paid'},resources:[{title:'Bylaws'}]};
function fixture(loadSession){
 const snapshots=[],denials=[],signouts=[];
 const state=createPortalSessionState({client:{loadSession,signOut:()=>signouts.push(true)},onSnapshot:x=>snapshots.push(x),onDenied:()=>denials.push(true)});
 return {state,snapshots,denials,signouts};
}
test('all displayed member fields are replaced by the most recent authorized snapshot',async()=>{
 const f=fixture(async()=>fresh);assert.equal(f.state.begin(old),true);
 assert.equal(await f.state.recheck(),true);assert.deepEqual(f.snapshots,[old,fresh]);
});
test('focus, visibility and timer events coalesce into one recheck',async()=>{
 let count=0,release;const f=fixture(()=>{count++;return new Promise(r=>release=r)});
 f.state.begin(old);const a=f.state.recheck(),b=f.state.recheck(),c=f.state.recheck();
 await new Promise(r=>setImmediate(r));assert.equal(count,1);assert.equal(a,b);assert.equal(b,c);
 release(fresh);await a;assert.deepEqual(f.snapshots,[old,fresh]);
});
test('authorization removal or provider outage clears snapshot and signs out',async()=>{
 for(const load of [async()=>({role:'denied'}),async()=>{throw Error('outage')}]) {
  const f=fixture(load);f.state.begin(old);assert.equal(await f.state.recheck(),false);
  assert.deepEqual(f.snapshots,[old,null]);assert.equal(f.signouts.length,1);assert.equal(f.denials.length,1);
  assert.equal(await f.state.recheck(),false);
 }
});
test('late response after logout cannot resurrect a private session',async()=>{
 let release;const f=fixture(()=>new Promise(r=>release=r));f.state.begin(old);
 const pending=f.state.recheck();await new Promise(r=>setImmediate(r));f.state.clear();
 release(fresh);assert.equal(await pending,false);assert.deepEqual(f.snapshots,[old,null]);
});
test('old recheck failure never clears a newly signed-in account',async()=>{
 let reject;const f=fixture(()=>new Promise((r,j)=>reject=j));f.state.begin(old);
 const pending=f.state.recheck();await new Promise(r=>setImmediate(r));f.state.clear();f.state.begin(fresh);
 reject(Error('old failure'));assert.equal(await pending,false);assert.deepEqual(f.snapshots,[old,null,fresh]);assert.equal(f.denials.length,0);
});
test('unverified or admin snapshot never opens dashboard',()=>{const f=fixture(async()=>old);assert.equal(f.state.begin({role:'admin'}),false);assert.deepEqual(f.snapshots,[null]);});
