const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('portal-navigation.js','utf8');
const hook=src.slice(src.indexOf('  async function syncRestoredOneRoad()'),src.indexOf('  new MutationObserver(()=>void syncRestoredOneRoad())'));
assert(hook.includes("const user = await identity()"));
const admin='synthetic-admin@example.invalid';
const visible=[]; let gateOpen=true,calls=0,answer={isAdmin:true,email:admin};
let context={accessToken:'synthetic-token',gate:{classList:{contains:()=>gateOpen}},identity:async()=>{calls++;return answer},allowed:(user,key)=>key==='oneroad'&&user.isAdmin&&user.email===admin,window:{bsscSyncOneRoadNavigation:v=>visible.push(v)}};
vm.createContext(context);vm.runInContext(hook,context);
(async()=>{
 await context.syncRestoredOneRoad();assert.deepEqual(visible,[true]);
 answer={isAdmin:true,email:'other@example.invalid'};await context.syncRestoredOneRoad();assert.deepEqual(visible,[true,false]);
 gateOpen=false;const before=calls;await context.syncRestoredOneRoad();assert.equal(calls,before);
 gateOpen=true;context.accessToken='';await context.syncRestoredOneRoad();assert.equal(calls,before);
 context.accessToken='old';let resolve;context.identity=()=>new Promise(r=>resolve=r);const stale=context.syncRestoredOneRoad();context.accessToken='new';resolve({isAdmin:true,email:admin});await stale;assert.deepEqual(visible,[true,false]);
 context.identity=()=>Promise.reject(new Error('verified service unavailable'));await context.syncRestoredOneRoad();assert.deepEqual(visible,[true,false,false]);
 console.log('PASS: restored session checks exact verified role; wrong identity, signed-out gate, blank/changed token and service failure cannot reveal OneRoad.');
})().catch(e=>{console.error(e);process.exitCode=1});
