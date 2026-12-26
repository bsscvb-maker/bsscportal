const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const uid='test-uid',email='member@example.invalid',now=1700000000;
const headers=['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime'];
const registry=[headers,[uid,email,'active',true,true,now-100]],roster=[['Email','Status'],[email,'Active']];
const returnURL='https://boneshakerssocialclub.org/member-standalone-pilot/';
function fixture(opts={}){
 const calls=[],writes=[],locks=[];
 const props={BSSC_PORTAL_RECOVERY_MODE:'pilot-enabled',BSSC_PORTAL_RECOVERY_RETURN_URL:returnURL,...opts.props};
 const config={mode:'pilot',apiKey:'synthetic-key',registryBookId:'test-registry',pilotUids:[uid],...opts.config};
 class Clock extends Date{static now(){return now*1000}}
 const env=vm.createContext({Date:Clock,LMS_BOOK:'test-roster',TIME_ZONE:'America/New_York',portalAuthConfig_:()=>config,
  PropertiesService:{getScriptProperties:()=>({getProperty:k=>props[k]??null,setProperty:(k,v)=>{writes.push([k,v]);props[k]=v;}})},
  Utilities:{formatDate:()=> '2027'},
  Sheets:{Spreadsheets:{Values:{get:(id,range)=>({values:id==='test-registry'?(opts.registry??registry):(opts.roster??roster)})}}},
  LockService:{getScriptLock:()=>({tryLock:()=>{locks.push('try');return opts.lock!==false},releaseLock:()=>locks.push('release')})},
  UrlFetchApp:{fetch:(url,options)=>{calls.push({url,options});if(opts.providerThrows)throw Error('private provider data');return {getResponseCode:()=>200}}}
 });
 // Load real table reader but keep the fixture's provider config.
 const auth=fs.readFileSync(path.join(__dirname,'../staged/portal-member-auth.gs'),'utf8');
 vm.runInContext(auth.slice(auth.indexOf('function portalReadTable_('),auth.indexOf('function portalAuthorizedContext_(')),env);
 vm.runInContext(fs.readFileSync(path.join(__dirname,'../staged/portal-recovery.gs'),'utf8'),env);
 return {calls,writes,locks,props,request:(input={email})=>JSON.parse(JSON.stringify(env.portalMemberRequestRecovery(input))),enabled:()=>env.portalRecoveryEnabled_()};
}
test('recovery is fail-closed unless explicit pilot and exact standalone continuation are configured',()=>{
 for(const opts of [{props:{BSSC_PORTAL_RECOVERY_MODE:undefined}},{props:{BSSC_PORTAL_RECOVERY_MODE:'enabled'}},{props:{BSSC_PORTAL_RECOVERY_RETURN_URL:'https://attacker.invalid/'}},{config:{mode:'preflight'}},{config:{mode:'members'}}]){
  const f=fixture(opts);assert.equal(f.enabled(),false);assert.ok(f.request().message);assert.equal(f.calls.length,0);assert.equal(f.writes.length,0);
 }
});
test('only the single active verified and previously configured password account can request recovery',()=>{
 const expected=fixture({config:{mode:'closed'}}).request();
 for(const opts of [{config:{pilotUids:['other']}},{registry:[headers]},{registry:[...registry,registry[1]]},{registry:[headers,[uid,email,'pending',true,true,0]]},{registry:[headers,[uid,email,'active',false,true,0]]},{registry:[headers,[uid,email,'active',true,false,0]]},{roster:[roster[0],[email,'Inactive']]},{roster:[...roster,[email,'Inactive']]}]){
  const f=fixture(opts);assert.deepEqual(f.request(),expected);assert.equal(f.calls.length,0);
 }
 for(const input of [{email:'nonmember@example.invalid'},{uid,role:'admin'},{email:'not email'},null]){
  const f=fixture();assert.deepEqual(f.request(input),expected);assert.equal(f.calls.length,0);
 }
});
test('approved pilot request uses only fixed Firebase operation and continuation URL; caller cannot redirect',()=>{
 const f=fixture();assert.ok(f.request({email:' MEMBER@example.invalid ',continueUrl:'https://attacker.invalid',requestType:'VERIFY_EMAIL'}).message);
 assert.equal(f.calls.length,1);const call=f.calls[0];
 assert.equal(call.url,'https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key=synthetic-key');
 assert.deepEqual(JSON.parse(call.options.payload),{requestType:'PASSWORD_RESET',email,continueUrl:returnURL});
 assert.equal(call.options.followRedirects,false);
 assert.deepEqual(f.writes,[['BSSC_PORTAL_RECOVERY_LAST_REQUEST',String(now)]]);
 assert.deepEqual(f.locks,['try','release']);
});
test('cooldown is durable, lock-protected and reserved before provider errors; no retries or disclosure',()=>{
 const f=fixture({providerThrows:true});const first=f.request(),second=f.request();
 assert.deepEqual(first,second);assert.equal(f.calls.length,1);assert.equal(f.writes.length,1);assert.doesNotMatch(JSON.stringify(first),/private provider data|member@example/);
 for(const last of [String(now-599),String(now+1),'bad','-1']){
  const g=fixture({props:{BSSC_PORTAL_RECOVERY_LAST_REQUEST:last}});assert.deepEqual(g.request(),first);assert.equal(g.calls.length,0);
 }
 const g=fixture({lock:false});assert.deepEqual(g.request(),first);assert.equal(g.calls.length,0);
});
test('recovery module is isolated from v27 and no password or account mutation API exists',()=>{
 const src=fs.readFileSync(path.join(__dirname,'../staged/portal-recovery.gs'),'utf8');
 assert.doesNotMatch(src,/accounts:(signUp|resetPassword|update|delete)/);
 assert.doesNotMatch(fs.readFileSync(path.join(__dirname,'../service/build-service.py'),'utf8'),/portal-recovery/);
});
