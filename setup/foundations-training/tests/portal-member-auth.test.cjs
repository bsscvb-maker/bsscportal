const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const now=1700000000, uid='synthetic-uid', email='member@example.invalid', project='test-project';
const claims={aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,iat:now-20,
 exp:now+100,auth_time:now-100,email,email_verified:true,firebase:{sign_in_provider:'password'}};
const user={localId:uid,email,emailVerified:true,disabled:false,validSince:String(now-200)};
const headers=['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime'];
const record=[uid,email,'active',true,true,now-200];
const roster=[['Email','Status'],[email,'Active']];
const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=(c=claims,h={alg:'RS256',kid:'test-key'})=>[encode(h),encode(c),'syntheticSignature'].join('.');
const denied={allowed:false,role:null}, allowed={allowed:true,role:'member'};
function fixture(options={}) {
 const settings={BSSC_PORTAL_AUTH_MODE:'pilot',LMS_FIREBASE_PROJECT:project,LMS_FIREBASE_API_KEY:'fake-key',
  BSSC_PORTAL_ACCOUNT_BOOK_ID:'private-registry',BSSC_PORTAL_PILOT_UID:uid,...options.settings};
 const calls=[];
 class Clock extends Date {static now(){return now*1000;}}
 const env=vm.createContext({Date:Clock,LMS_BOOK:'private-roster',TIME_ZONE:'America/New_York',
   PropertiesService:{getScriptProperties:()=>({getProperty:k=>settings[k]})},
   Utilities:{base64DecodeWebSafe:p=>Buffer.from(p,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')}),
    formatDate:()=>options.year||'2027'},
   UrlFetchApp:{fetch:(url,opts)=>{calls.push(['provider',url,opts]);if(options.providerError)throw Error('network');
    return {getResponseCode:()=>options.httpStatus??200,getContentText:()=>JSON.stringify(options.provider??{users:[user]})};}},
   Sheets:{Spreadsheets:{Values:{get:(id,range,params)=>{
    assert.equal(params.majorDimension,'ROWS');assert.equal(params.valueRenderOption,'UNFORMATTED_VALUE');
    const name=range.slice(1,-1);assert.equal(range,"'"+name+"'");
    calls.push(['sheet',id,name]);const rows=id==='private-registry'&&name==='Portal Accounts'?(options.registry??[headers,record]):
      id==='private-roster'&&name===(options.year||'2027')?(options.roster??roster):null;
    if(!rows)throw Error('Missing table');return {values:rows};
   }}}}});
 for(const f of ['portal-member-access-policy.gs','portal-member-auth.gs'])
  vm.runInContext(fs.readFileSync(path.join(__dirname,'../staged',f),'utf8'),env);
 return {calls,run:(input={idToken:token()})=>JSON.parse(JSON.stringify(env.portalStandaloneSession_(input)))};
}
test('valid Firebase password account and roster member without LMS enrollment',()=>{
 const f=fixture();assert.deepEqual(f.run({idToken:token(),role:'admin',email:'other@example.invalid'}),allowed);
 assert.deepEqual(f.calls.slice(1),[['sheet','private-registry','Portal Accounts'],['sheet','private-roster','2027']]);
 assert.equal(f.calls[0][1],'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=fake-key');
 assert.equal(f.calls[0][2].followRedirects,false);
 assert.deepEqual(JSON.parse(f.calls[0][2].payload),{idToken:token()});
});
test('default off, missing flags or member-wide mode cannot reach provider',()=>{
 for(const settings of [{BSSC_PORTAL_AUTH_MODE:undefined},{BSSC_PORTAL_AUTH_MODE:'members'},
  {BSSC_PORTAL_PILOT_UID:''},{LMS_FIREBASE_PROJECT:''},{LMS_FIREBASE_API_KEY:''},{BSSC_PORTAL_ACCOUNT_BOOK_ID:''}]){
  const f=fixture({settings});assert.deepEqual(f.run(),denied);assert.equal(f.calls.length,0);}
});
test('malformed or missing tokens denied before any service calls',()=>{
 for(const idToken of [null,'','a.b.c','a.b.c.d','x'.repeat(6001),{}]){
  const f=fixture();assert.deepEqual(f.run({idToken}),denied);assert.equal(f.calls.length,0);}
});
test('invalid JWT claims rejected before lookup',()=>{
 for(const change of [{aud:'wrong'},{iss:'wrong'},{exp:now},{iat:now+1},{auth_time:now+1},
  {auth_time:'123'},{sub:''},{email_verified:false},{email:''},{firebase:{sign_in_provider:'google.com'}},
  {firebase:{sign_in_provider:'password',tenant:'other'}}]){
  const f=fixture();assert.deepEqual(f.run({idToken:token({...claims,...change})}),denied);
  assert.equal(f.calls.length,0);}
});
test('unsigned or unexpected JWT algorithms rejected',()=>{
 for(const alg of ['none','HS256','ES256']){const f=fixture();assert.deepEqual(f.run({idToken:token(claims,{alg,kid:'x'})}),denied);assert.equal(f.calls.length,0);}
});
test('provider rejection (including invalid signature), redirect and outage deny without private data access',()=>{
 for(const options of [{httpStatus:400},{httpStatus:401},{httpStatus:302},{httpStatus:503},{providerError:true}]){
  const f=fixture(options);assert.deepEqual(f.run(),denied);assert.equal(f.calls.length,1);}
});
test('current provider identity, verification, revocation and disabled checks are mandatory',()=>{
 for(const change of [{localId:'other'},{email:'different@example.invalid'},{emailVerified:false},
  {disabled:true},{disabled:'false'},{validSince:String(now-50)},{validSince:undefined},{validSince:'bad'},{tenantId:'other'}]){
  const f=fixture({provider:{users:[{...user,...change}]}});assert.deepEqual(f.run(),denied);assert.equal(f.calls.length,1);}
});
test('missing or ambiguous provider response denies',()=>{
 for(const provider of [{},{users:[]},{users:[user,user]},{users:[null]}]){
  const f=fixture({provider});assert.deepEqual(f.run(),denied);assert.equal(f.calls.length,1);}
});
test('other verified Firebase UID cannot reach private registry',()=>{
 const f=fixture({settings:{BSSC_PORTAL_PILOT_UID:'other'}});assert.deepEqual(f.run(),denied);assert.equal(f.calls.length,1);
});
test('registry requires exact columns, unique binding, enabled status and completed setup',()=>{
 for(const registry of [[headers],[[...headers,'uid'],record],[headers,record,record],
  [headers,[uid,email,'pending',true,true,0]],[headers,[uid,email,'active',false,true,0]],
  [headers,[uid,email,'active',true,false,0]],[headers,[uid,email,'active',true,true,now]],
  [headers,[uid,email,'active','true',true,0]],[headers,[uid,email,'active',true,true,'0']]]){
  assert.deepEqual(fixture({registry}).run(),denied);}
});
test('roster requires unique current active match, including duplicate inactive records',()=>{
 for(const r of [[roster[0]], [['Email','Status','Status'],[email,'Active','Inactive']],
  [roster[0],[email,'Inactive']],[...roster,[email,'Inactive']],[roster[0],['other@example.invalid','Active']]])
  assert.deepEqual(fixture({roster:r}).run(),denied);
});
test('current roster year recalculated each request; no earlier-year fallback',()=>{
 const f=fixture({year:'2028',roster:[roster[0]]});assert.deepEqual(f.run(),denied);
 assert.deepEqual(f.calls.at(-1),['sheet','private-roster','2028']);
});
test('standalone adapter is not included in pilot service build',()=>{
 const build=fs.readFileSync(path.join(__dirname,'../service/build-service.py'),'utf8');
 assert.ok(!build.includes('portal-member-auth.gs'));assert.ok(!build.includes('portal-member-access-policy.gs'));
});
