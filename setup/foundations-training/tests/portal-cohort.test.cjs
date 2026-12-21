const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'../staged');
const now=1700000000, project='synthetic-project';
const people=[
 {uid:'owner-test',email:'owner@example.invalid',name:'Owner',dues:'Yes'},
 {uid:'cohort-test',email:'cohort@example.invalid',name:'Cohort',dues:'No'},
 {uid:'other-test',email:'other@example.invalid',name:'Other',dues:'Yes'}
];
const [owner,member,other]=people;
const registryHeader=['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime'];
const rosterHeader=['Email','Status','First Name','Last Name','Membership Type','Dues Paid','Phone'];
const registry=()=>[registryHeader,...people.map(p=>[p.uid,p.email,'active',true,true,now-200])];
const roster=()=>[rosterHeader,...people.map(p=>[p.email,'Active',p.name,'Test','Full',p.dues,'private-'+p.uid])];
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=(p,extra={})=>[enc({alg:'RS256',kid:'synthetic-key'}),enc({aud:project,iss:'https://securetoken.google.com/'+project,sub:p.uid,iat:now-5,exp:now+3600,auth_time:now-100,email:p.email,email_verified:true,firebase:{sign_in_provider:'password'},...extra}),'synthetic-signature'].join('.');
const denied={error:'Members Only is unavailable for this account.'};
const listing=ids=>JSON.stringify(ids);
function fixture(opts={}){
 let time=now;const calls=[],reg=opts.registry??registry(),rows=opts.roster??roster();
 const settings={BSSC_PORTAL_AUTH_MODE:'cohort',BSSC_PORTAL_PILOT_UID:owner.uid,
  BSSC_PORTAL_COHORT_UIDS:listing([owner.uid,member.uid]),BSSC_PORTAL_COHORT_APPROVED_AT:String(now-10),BSSC_PORTAL_COHORT_UNTIL:String(now+3600),
  BSSC_PORTAL_RECOVERY_MODE:'closed',LMS_FIREBASE_PROJECT:project,LMS_FIREBASE_API_KEY:'public-key',
  BSSC_PORTAL_ACCOUNT_BOOK_ID:'private-registry',BSSC_PORTAL_ROSTER_BOOK_ID:'private-roster',...opts.settings};
 class Clock extends Date{static now(){return time*1000}}
 const env=vm.createContext({Date:Clock,PORTAL_HTML:'<script>/*PORTAL_CONFIG*/</script>',
   PropertiesService:{getScriptProperties:()=>({getProperty:k=>settings[k],setProperty:()=>{throw Error('unexpected write')}})},
   HtmlService:{createHtmlOutput:html=>({html,setTitle(){return this},addMetaTag(){return this}})},
   Utilities:{base64DecodeWebSafe:s=>Buffer.from(s,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')}),formatDate:()=> '2027'},
   UrlFetchApp:{fetch:(url,options)=>{
     calls.push(['provider',url]);assert.match(url,/accounts:lookup\?/);
     const t=JSON.parse(options.payload).idToken;
     const p=people.find(x=>token(x)===t);
     if(!p)return {getResponseCode:()=>400,getContentText:()=>''};
     const u={localId:p.uid,email:p.email,emailVerified:true,disabled:false,validSince:String(now-200),...opts.provider?.[p.uid]};
     return {getResponseCode:()=>200,getContentText:()=>JSON.stringify({users:[u]})};
   }},
   Sheets:{Spreadsheets:{Values:{get:(id,range)=>{
     calls.push(['sheet',id,range]);
     if(id==='private-registry')return {values:reg};
     if(id!=='private-roster')throw Error('unexpected sheet');
     if(calls.filter(c=>c[0]==='sheet'&&c[1]==='private-roster').length===2)opts.onSecondRosterRead?.({settings,advance:t=>time=t});
     return {values:rows};
   }}}}
 });
 for(const f of ['portal-member-access-policy.gs','portal-member-auth.gs','portal-recovery.gs','portal-service.gs'])
  vm.runInContext(fs.readFileSync(path.join(dir,f),'utf8'),env);
 return {env,settings,calls,reg,rows,advance:t=>time=t,session:(p=member,input={})=>JSON.parse(JSON.stringify(env.portalMemberDashboardSession({idToken:token(p),...input})))};
}

test('two approved cohort identities see only their own records, ignoring client selectors and administrator claims',()=>{
 const f=fixture();
 for(const [p,attempt] of [[owner,member],[member,owner]]){
  const data=f.session(p,{uid:attempt.uid,email:attempt.email,role:'admin',registry:[],year:'2026'});
  assert.equal(data.role,'member');
  assert.deepEqual(data.profile,{firstName:p.name,lastName:'Test',membershipType:'Full',year:'2027',dues:p.dues==='Yes'?'Paid':'Not marked paid'});
  assert.doesNotMatch(JSON.stringify(data),/private-|@example\.invalid|other-test|registry/);
 }
});

test('verified, bound active member outside explicit cohort receives no data and no sheet is read',()=>{
 const f=fixture();assert.deepEqual(f.session(other,{uid:member.uid,role:'admin'}),denied);
 assert.equal(f.calls.length,1);assert.equal(f.calls[0][0],'provider');
});

test('cohort configuration rejects malformed, expired, overbroad or missing approvals before any provider or sheet read',()=>{
 for(const ids of [undefined,'bad','{}','null',listing([]),listing([owner.uid]),listing([owner.uid,owner.uid]),listing([member.uid,other.uid]),listing([owner.uid,42]),listing([owner.uid,'bad uid']),listing([owner.uid,'a','b','c','d','e'])]){
  const f=fixture({settings:{BSSC_PORTAL_COHORT_UIDS:ids}});
  assert.deepEqual(f.session(),denied);assert.match(f.env.doGet().html,/not yet available/);assert.equal(f.calls.length,0);
 }
 for(const until of [undefined,'',String(now),String(now-1),String(now+7*86400+1),'1e12','999999999999999999999']){
  const f=fixture({settings:{BSSC_PORTAL_COHORT_UNTIL:until}});assert.deepEqual(f.session(),denied);assert.equal(f.calls.length,0);
 }
 for(const approvedAt of [undefined,'',String(now+1),'0','not a date',String(now-8*86400)]){
  const f=fixture({settings:{BSSC_PORTAL_COHORT_APPROVED_AT:approvedAt}});assert.deepEqual(f.session(),denied);assert.equal(f.calls.length,0);
 }
 for(const mode of ['closed','members','all',undefined]){
  const f=fixture({settings:{BSSC_PORTAL_AUTH_MODE:mode}});assert.deepEqual(f.session(),denied);assert.equal(f.calls.length,0);
 }
 for(const recovery of [undefined,'pilot-enabled','open']){
  const f=fixture({settings:{BSSC_PORTAL_RECOVERY_MODE:recovery}});assert.deepEqual(f.session(),denied);assert.equal(f.calls.length,0);
 }
});

test('an overlong configured window never becomes eligible merely by approaching its expiry',()=>{
 const f=fixture({settings:{BSSC_PORTAL_COHORT_UNTIL:String(now+8*86400)}});
 assert.deepEqual(f.session(),denied);
 f.advance(now+2*86400);
 assert.equal(f.env.portalAuthConfig_(),null);assert.equal(f.calls.length,0);
});
test('ordinary pilot remains singular even with dormant valid cohort configuration',()=>{
 const f=fixture({settings:{BSSC_PORTAL_AUTH_MODE:'pilot'}});
 assert.equal(f.session(owner).profile.firstName,'Owner');assert.deepEqual(f.session(member),denied);
});

test('cohort requires actual current non-revoked provider identity, private binding and unique active roster',()=>{
 for(const change of [{disabled:true},{emailVerified:false},{validSince:String(now-50)},{localId:owner.uid},{email:owner.email}]){
  const f=fixture({provider:{[member.uid]:change}});assert.deepEqual(f.session(),denied);
  assert.equal(f.session(owner).role,'member');
 }
 for(const change of [[2,'suspended'],[3,false],[4,false],[5,now-50]]){
  const reg=registry();reg[2][change[0]]=change[1];
  const f=fixture({registry:reg});assert.deepEqual(f.session(),denied);
  assert.equal(f.session(owner).role,'member');
 }
 for(const rows of [roster().filter(r=>r[0]!==member.email),[...roster(),[member.email,'Inactive']]]){
  assert.deepEqual(fixture({roster:rows}).session(),denied);
 }
 const duplicates=registry();duplicates.push([...duplicates[2]]);
 assert.deepEqual(fixture({registry:duplicates}).session(),denied);
});

test('rechecking same token after removal, close, or expiry immediately denies',()=>{
 const a=fixture();assert.equal(a.session().role,'member');
 a.settings.BSSC_PORTAL_COHORT_UIDS=listing([owner.uid,other.uid]);
 assert.deepEqual(a.session(),denied);assert.equal(a.session(owner).role,'member');
 const b=fixture();assert.equal(b.session().role,'member');
 b.settings.BSSC_PORTAL_AUTH_MODE='closed';assert.deepEqual(b.session(),denied);
 const c=fixture();assert.equal(c.session().role,'member');
 c.settings.BSSC_PORTAL_COHORT_UNTIL=String(now+60);c.advance(now+60);assert.deepEqual(c.session(),denied);
});

test('configuration change during profile read discards protected response',()=>{
 for(const change of [
  ({settings})=>{settings.BSSC_PORTAL_AUTH_MODE='closed'},
  ({settings})=>{settings.BSSC_PORTAL_COHORT_UIDS=listing([owner.uid,other.uid])},
  ({settings,advance})=>{settings.BSSC_PORTAL_COHORT_UNTIL=String(now+15);advance(now+15)}
 ]){
  const f=fixture({onSecondRosterRead:change});assert.deepEqual(f.session(),denied);
 }
});

test('cohort publishes only public config and does not enable recovery or identity-only preflight',()=>{
 const f=fixture(),html=f.env.doGet().html;
 assert.match(html,/public-key/);assert.match(html,/"recoveryEnabled":false/);
 for(const hidden of [owner.uid,member.uid,other.uid,owner.email,'private-registry','private-roster',String(now+3600)])assert.ok(!html.includes(hidden));
 assert.equal(f.env.portalRecoveryEnabled_(),false);
 assert.equal(f.env.portalPilotIdentityCheck_({idToken:token(member)}),false);
 f.env.portalMemberRequestRecovery({email:member.email});assert.equal(f.calls.length,0);
});
