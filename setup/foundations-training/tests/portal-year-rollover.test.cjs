const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const uid='test-uid',email='member@example.invalid',project='synthetic-project';
const headers=['Email','Status','First Name','Last Name','Membership Type','Dues Paid'];
const row26=[email,'Active','Test','Member','Full','Yes'];
const row27=[email,'Active','Test','Member','Associate','No'];
const before=Date.parse('2027-01-01T04:59:59Z'),after=Date.parse('2027-01-01T05:00:00Z');
const auth=Math.floor(before/1000)-100;
const claims={aud:project,iss:'https://securetoken.google.com/'+project,sub:uid,iat:auth,exp:auth+3600,auth_time:auth,email,email_verified:true,firebase:{sign_in_provider:'password'}};
const enc=x=>Buffer.from(JSON.stringify(x)).toString('base64url');
const token=[enc({alg:'RS256',kid:'test'}),enc(claims),'synthetic-signature'].join('.');
function fixture({nextYear=[headers,row27],crossOnProfileRead=false}={}){
 let time=before;
 const calls=[];
 const settings={BSSC_PORTAL_AUTH_MODE:'pilot',BSSC_PORTAL_PILOT_UID:uid,LMS_FIREBASE_PROJECT:project,LMS_FIREBASE_API_KEY:'fake',BSSC_PORTAL_ACCOUNT_BOOK_ID:'registry',BSSC_PORTAL_ROSTER_BOOK_ID:'roster'};
 class Clock extends Date{constructor(...args){super(...(args.length?args:[time]));}static now(){return time}}
 const env=vm.createContext({Date:Clock,PORTAL_HTML:'',PropertiesService:{getScriptProperties:()=>({getProperty:k=>settings[k]})},
  Utilities:{base64DecodeWebSafe:x=>Buffer.from(x,'base64url'),newBlob:b=>({getDataAsString:()=>b.toString('utf8')}),formatDate:(date,tz,pattern)=>{assert.equal(tz,'America/New_York');assert.equal(pattern,'yyyy');return new Intl.DateTimeFormat('en-US',{year:'numeric',timeZone:tz}).format(date)}},
  Sheets:{Spreadsheets:{Values:{get:(id,range)=>{calls.push([id,range]);if(id==='registry')return {values:[['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime'],[uid,email,'active',true,true,auth-100]]};
    if(crossOnProfileRead&&calls.filter(c=>c[0]==='roster').length===2)time=after;
    if(range==="'2026'")return {values:[headers,row26]};
    if(range==="'2027'"&&nextYear)return {values:nextYear};
    throw Error('No current year sheet');}}}},
  UrlFetchApp:{fetch:()=>({getResponseCode:()=>200,getContentText:()=>JSON.stringify({users:[{localId:uid,email,emailVerified:true,validSince:String(auth-100)}]})})}
 });
 for(const f of ['portal-member-access-policy.gs','portal-member-auth.gs','portal-recovery.gs','portal-service.gs'])vm.runInContext(fs.readFileSync(path.join(__dirname,'../staged',f),'utf8'),env);
 return {advance:()=>{time=after},calls,session:()=>JSON.parse(JSON.stringify(env.portalMemberDashboardSession({idToken:token})))};
}
test('same valid ID token crosses midnight Eastern from 2026 to 2027 and displays only new-year dues and membership',()=>{
 const f=fixture();assert.equal(f.session().profile.year,'2026');assert.equal(f.session().profile.dues,'Paid');
 f.advance();const next=f.session();assert.equal(next.profile.year,'2027');assert.equal(next.profile.dues,'Not marked paid');assert.equal(next.profile.membershipType,'Associate');
 assert.deepEqual(f.calls.filter(x=>x[0]==='roster').map(x=>x[1]),["'2026'","'2026'","'2026'","'2026'","'2027'","'2027'"]);
});
test('missing, inactive or ambiguous new-year roster denies without fallback to prior year',()=>{
 for(const nextYear of [null,[headers],[headers,[...row27.slice(0,1),'Inactive',...row27.slice(2)]],[headers,row27,row27]]){
  const f=fixture({nextYear});assert.equal(f.session().role,'member');f.advance();const previousCount=f.calls.length;
  assert.deepEqual(f.session(),{error:'Members Only is unavailable for this account.'});
  assert.ok(f.calls.slice(previousCount).every(x=>x[1]!=="'2026'"));
 }
});
test('year changing between authorization and profile read fails closed; next request uses new year',()=>{
 const f=fixture({crossOnProfileRead:true});assert.deepEqual(f.session(),{error:'Members Only is unavailable for this account.'});
 assert.equal(f.session().profile.year,'2027');
});
