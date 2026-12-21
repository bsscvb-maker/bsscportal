const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'../staged');
const now=1700000000,uid='synthetic-uid',email='member@example.invalid',project='test-project';
const headers=['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime'];
const roster=[['Email','Status','First Name','Last Name','Membership Type','Dues Paid','Phone'],[email,'Active','Test','Member','Full','Yes','private'],['other@example.invalid','Active','Other','Member','Full','No','other private']];
const claims={aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,iat:now-10,exp:now+100,auth_time:now-50,email,email_verified:true,firebase:{sign_in_provider:'password'}};
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=[enc({alg:'RS256',kid:'test'}),enc(claims),'signature'].join('.');
function fixture(overrides={}){
 const settings={BSSC_PORTAL_AUTH_MODE:'pilot',BSSC_PORTAL_PILOT_UID:uid,LMS_FIREBASE_PROJECT:project,LMS_FIREBASE_API_KEY:'fake-key',BSSC_PORTAL_ACCOUNT_BOOK_ID:'private-registry',BSSC_PORTAL_ROSTER_BOOK_ID:'private-roster',BSSC_MEMBER_BYLAWS_URL:'https://drive.google.com/file/d/example-test-id/view',BSSC_MEMBER_ANNOUNCEMENT:'Test notice',...overrides.settings};
 class Clock extends Date{static now(){return now*1000}}
 const env=vm.createContext({Date:Clock,PORTAL_HTML:'<script>/*PORTAL_CONFIG*/</script>',
 PropertiesService:{getScriptProperties:()=>({getProperty:k=>settings[k]})},
 HtmlService:{createHtmlOutput:html=>({html,setTitle(){return this},addMetaTag(){return this}})},
 Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')}),formatDate:()=> '2027'},
 UrlFetchApp:{fetch:()=>({getResponseCode:()=>overrides.httpStatus??200,getContentText:()=>JSON.stringify({users:[{localId:uid,email,emailVerified:true,disabled:false,validSince:String(now-100)}]})})},
 Sheets:{Spreadsheets:{Values:{get:(id,range,options)=>({values:id==='private-registry'?(overrides.registry??[headers,[uid,email,'active',true,true,now-100]]):overrides.roster??roster})}}}});
 for(const f of ['portal-member-access-policy.gs','portal-member-auth.gs','portal-recovery.gs','portal-service.gs'])vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),env);
 return {env,session:(input={idToken:token})=>JSON.parse(JSON.stringify(env.portalMemberDashboardSession(input)))};
}
test('separate page is closed unless pilot and private roster configured',()=>{
 for(const settings of [{BSSC_PORTAL_AUTH_MODE:'members'},{BSSC_PORTAL_AUTH_MODE:undefined},{BSSC_PORTAL_ROSTER_BOOK_ID:''}]){
  const {env}=fixture({settings});assert.match(env.doGet().html,/not yet available/);
 }
});
test('HTML contains only public browser key, no private config or member data',()=>{
 const {env}=fixture();const html=env.doGet().html;assert.match(html,/fake-key/);
 for(const hidden of [uid,'private-registry','private-roster',email,'Test notice'])assert.ok(!html.includes(hidden));
});
test('authorized endpoint returns only own profile and curated resources',()=>{
 const {session}=fixture();const data=session({idToken:token,role:'admin',email:'other@example.invalid'});
 assert.deepEqual(data.profile,{firstName:'Test',lastName:'Member',membershipType:'Full',year:'2027',dues:'Paid'});assert.equal(data.role,'member');assert.equal(data.resources.length,1);assert.equal(data.announcements.length,1);assert.ok(!JSON.stringify(data).includes('other private'));
});
test('denied accounts never get profile, resources or notices',()=>{
 for(const opts of [{settings:{BSSC_PORTAL_PILOT_UID:'other'}},{roster:[roster[0],[email,'Inactive','Test','Member','Full','Yes','private']]},{roster:[...roster,roster[1]]}]){
  const data=fixture(opts).session();assert.deepEqual(data,{error:'Members Only is unavailable for this account.'});
 }
 assert.ok(fixture().session({role:'admin'}).error);
});
test('arbitrary resource URLs and oversized announcements are omitted',()=>{
 const data=fixture({settings:{BSSC_MEMBER_BYLAWS_URL:'https://evil.invalid/file/d/example-test-id/view',BSSC_MEMBER_ANNOUNCEMENT:'a'.repeat(1501)}}).session();assert.deepEqual(data.resources,[]);assert.deepEqual(data.announcements,[]);
});

test('standalone deployment manifest requests only spreadsheet read and provider HTTPS access',()=>{
 const manifest=JSON.parse(fs.readFileSync(path.join(dir,'portal-manifest.json'),'utf8'));
 assert.deepEqual(manifest.oauthScopes.sort(),['https://www.googleapis.com/auth/script.external_request','https://www.googleapis.com/auth/spreadsheets.readonly'].sort());
 assert.deepEqual(manifest.dependencies.enabledAdvancedServices,[{userSymbol:'Sheets',serviceId:'sheets',version:'v4'}]);
 const source=fs.readFileSync(path.join(dir,'portal-member-auth.gs'),'utf8');
 assert.match(source,/Sheets\.Spreadsheets\.Values\.get\(/);
 assert.doesNotMatch(source,/SpreadsheetApp\.openById\(/);
 assert.doesNotMatch(source,/Sheets\.Spreadsheets\.Values\.(update|append|clear|batchUpdate)\(/);
});

test('identity-only preflight proves a verified pilot with empty registry but never releases a session',()=>{
 const {env,session}=fixture({settings:{BSSC_PORTAL_AUTH_MODE:'preflight'},registry:[headers]});
 assert.match(env.doGet().html,/fake-key/);
 assert.deepEqual(session(),{pilotIdentityVerified:true});
 assert.equal(env.portalStandaloneDashboard_({idToken:token}),null);
 assert.deepEqual(session({role:'admin',pilotIdentityVerified:true}),{error:'Members Only is unavailable for this account.'});
});
test('preflight denies non-pilot, inactive, duplicates, nonempty registry and rejected provider',()=>{
 for(const opts of [{settings:{BSSC_PORTAL_PILOT_UID:'other'}},{roster:[roster[0],[email,'Inactive']]},{roster:[...roster,roster[1]]},{registry:[headers,[uid,email,'active',true,true,0]]},{httpStatus:401}]){
  const result=fixture({registry:[headers],...opts,settings:{BSSC_PORTAL_AUTH_MODE:'preflight',...opts.settings}}).session();
  assert.deepEqual(result,{error:'Members Only is unavailable for this account.'});
 }
});
test('preflight is disabled in closed and pilot modes',()=>{
 for(const mode of ['closed','pilot']){
  const {env}=fixture({settings:{BSSC_PORTAL_AUTH_MODE:mode},registry:[headers]});
  assert.equal(env.portalPilotIdentityCheck_({idToken:token}),false);
 }
});

const allResourceKeys=['BYLAWS','OPERATING_POLICIES','REQUIREMENTS_TO_SERVE','CLUB_EVENT_REQUEST','INTERNAL_FUNDS_REQUEST','JOIN_FUTURE_SHAKERS','RIDE_INCIDENT_REPORT','RIDE_PROPOSAL','TALLY_SHEET'];
const resourceSettings=Object.fromEntries(allResourceKeys.flatMap((key,i)=>[['BSSC_MEMBER_RESOURCE_'+key+'_VERIFIED','true'],['BSSC_MEMBER_RESOURCE_'+key+'_URL',i<3?'https://drive.google.com/file/d/synthetic-document-'+i+'/view':'https://docs.google.com/forms/d/e/synthetic-form-'+i+'/viewform']]));
test('all nine reviewed resources are delivered only to an authorized active member',()=>{
 const {env,session}=fixture({settings:resourceSettings});const data=session();assert.equal(data.resources.length,9);assert.equal(data.resources.filter(r=>r.category==='document').length,3);assert.equal(data.resources.filter(r=>r.category==='form').length,6);assert.ok(!env.doGet().html.includes('synthetic-document-'));assert.ok(!env.doGet().html.includes('synthetic-form-'));assert.equal(session({role:'member'}).resources,undefined);
 assert.equal(fixture({settings:{...resourceSettings,BSSC_PORTAL_PILOT_UID:'another'}}).session().resources,undefined);
});
test('unverified or invalid destinations fail closed, even when client requests them',()=>{
 const {session}=fixture({settings:{...resourceSettings,BSSC_MEMBER_RESOURCE_CLUB_EVENT_REQUEST_VERIFIED:'false',BSSC_MEMBER_RESOURCE_INTERNAL_FUNDS_REQUEST_URL:'https://evil.invalid/form',BSSC_MEMBER_RESOURCE_TALLY_SHEET_URL:'https://docs.google.com/forms/d/e/synthetic-form/viewform?edit=1',BSSC_MEMBER_RESOURCE_OPERATING_POLICIES_URL:'https://docs.google.com/forms/d/e/synthetic-form/viewform'}});
 const data=session({idToken:token,resources:allResourceKeys});assert.equal(data.resources.length,5);assert.ok(!data.resources.some(r=>['Club Event Request','Internal Funds Request','Tally Sheet','Operating Policies'].includes(r.title)));
});
