const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'../staged'),src=fs.readFileSync(path.join(dir,'portal-disposable-test.gs'),'utf8');
const email='owner-test@example.invalid',uid='fresh-disposable',pilot='approved-pilot-uid';
function fixture(opts={}){
 const logs=[],calls=[],cache=new Map(),config={mode:'pilot',pilotUids:[pilot],apiKey:'placeholder',registryBookId:'registry',...opts.config};
 const env=vm.createContext({console:{log:x=>logs.push(x)},LMS_BOOK:'roster',portalAuthConfig_:()=>config,portalRecoveryEnabled_:()=>false,portalCurrentRosterYear_:()=> '2026',
 PropertiesService:{getScriptProperties:()=>({getProperty:()=>opts.recoveryMode??'closed'})},
 portalReadTable_:(id)=>id==='registry'?[{uid:pilot,email:'approved@example.invalid',status:'active'}]:opts.roster??[{Email:'approved@example.invalid',Status:'Active'}],
 LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock:()=>{}})},CacheService:{getScriptCache:()=>({get:k=>cache.get(k),put:(k,v,ttl)=>{assert.equal(ttl,900);cache.set(k,v)},remove:k=>cache.delete(k)})},
 Utilities:{getUuid:()=> 'synthetic-random-password'},portalMemberDashboardSession:()=>opts.leak?{role:'member',profile:{}}:{error:'Denied'},
 portalVerifiedIdentity_:()=>opts.unverified?null:{verified:true,revoked:false,emailVerified:true,uid,email},
 UrlFetchApp:{fetch:(url,o)=>{const action=url.includes('securetoken')?'refresh':url.match(/accounts:(\w+)/)[1];calls.push(action);
  let body=action==='refresh'?{user_id:uid,id_token:'fresh-token'}:action==='signUp'?{email,localId:uid,idToken:'start-token',refreshToken:'temporary-refresh'}:action==='lookup'?{users:[{email,localId:opts.wrongLookup?'wrong':uid}]}:{};
  return {getResponseCode:()=>opts.failAction===action?400:200,getContentText:()=>JSON.stringify(body)}
 }}});
 vm.runInContext(src,env);const run=(name,e=email,a=true)=>JSON.parse(JSON.stringify(env[name](e,a)));
 return {run,calls,cache,logs};
}
test('disposable identity test rejects unapproved, unsafe or roster-bound address before provider writes',()=>{
 for(const opts of [{config:{mode:'members'}},{recoveryMode:'pilot-enabled'},{roster:[{Email:email,Status:'Inactive'}]}]){
  const f=fixture(opts);assert.equal(f.run('portalDisposableStart_').created,false);assert.deepEqual(f.calls,[]);}
 const f=fixture();assert.equal(f.run('portalDisposableStart_',email,false).created,false);assert.deepEqual(f.calls,[]);
});
test('one fresh account verification, verified non-member denial, exact cleanup; no credentials in logs',()=>{
 const f=fixture();const start=f.run('portalDisposableStart_');assert.equal(start.created,true);assert.equal(start.unverifiedDenied,true);assert.equal(start.verificationRequested,true);
 assert.deepEqual(f.calls,['signUp','sendOobCode']);assert.equal(f.cache.size,1);
 const finish=f.run('portalDisposableFinish_');assert.equal(finish.passed,true);assert.equal(finish.cleanedUp,true);assert.equal(f.cache.size,0);
 assert.deepEqual(f.calls,['signUp','sendOobCode','refresh','lookup','delete']);assert.doesNotMatch(f.logs.join(''),/temporary-refresh|fresh-token|start-token|owner-test@example|synthetic-random-password/);
});
test('provider failure or unexpected authorization fails closed and cleanup is restricted to exact UID',()=>{
 for(const opts of [{failAction:'sendOobCode'},{leak:true}]){
  const f=fixture(opts);const res=f.run('portalDisposableStart_');assert.equal(res.incomplete,true);assert.equal(res.cleanedUp,true);assert.equal(f.cache.size,0);
 }
 const f=fixture({wrongLookup:true});f.run('portalDisposableStart_');const result=f.run('portalDisposableFinish_');assert.equal(result.passed,false);assert.equal(result.cleanedUp,false);assert.ok(!f.calls.includes('delete'));
});
test('unverified account cannot be reported as valid verified non-member; test account still cleaned',()=>{
 const f=fixture({unverified:true});f.run('portalDisposableStart_');const result=f.run('portalDisposableFinish_');assert.equal(result.passed,false);assert.equal(result.cleanedUp,true);
});
test('editor-only test deliberately excluded from both deployed packages',()=>{
 for(const file of ['build-portal.mjs','../service/build-service.py'])assert.doesNotMatch(fs.readFileSync(path.join(dir,file),'utf8'),/portal-disposable-test/);
 assert.doesNotMatch(src,/setProperty\(|Sheets\.Spreadsheets\.Values\.(update|append|clear)/);
});
