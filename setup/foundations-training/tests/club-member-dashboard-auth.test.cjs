const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const source=readFileSync(path.join(__dirname,'../staged/member-dashboard-auth.gs'),'utf8');
const verified={uid:'test-uid',email:'example@example.invalid',enrollmentId:'test-enrollment',account:{uid:'test-uid',email:'example@example.invalid',enrollmentId:'test-enrollment'}};
const active=[['Email','Status'],['example@example.invalid','Active']];
function fixtures(overrides={}) {
  const state={enabled:true,pilotUid:'test-uid',rollout:'pilot',identity:verified,rows:active,year:'2026',enrollment:'test-enrollment',sheetFound:true,...overrides};
  let calls=[];
  class TrainingError extends Error {constructor(message,status){super(message);this.status=status;}}
  const env={TrainingError,LMS_BOOK:'test-book',TIME_ZONE:'America/New_York',
    PropertiesService:{getScriptProperties:()=>({getProperty:k=>{if(k==='BSSC_MEMBER_DASHBOARD_ENABLED')return state.enabled?'true':'false';if(k==='BSSC_MEMBER_DASHBOARD_PILOT_UID')return state.pilotUid;if(k==='BSSC_MEMBER_DASHBOARD_ROLLOUT')return state.rollout;if(k==='BSSC_MEMBER_BYLAWS_URL')return state.bylawsUrl;if(k==='BSSC_MEMBER_ANNOUNCEMENT')return state.announcement;throw Error('Unexpected setting');}})},
    memberIdentity_:(input,temporary)=>{calls.push(['verified',temporary]);assert.equal(temporary,false);if(!state.identity)throw new TrainingError('Sign in again.',401);return state.identity;},
    lmsUser_:()=>({row:[state.enrollment]}),
    SpreadsheetApp:{openById:()=>({getSheetByName:y=>{calls.push(['year',y]);return state.sheetFound?{getDataRange:()=>({getValues:()=>state.rows})}:null;}})},
    Utilities:{formatDate:()=>state.year},memberError_:e=>({error:e.message,status:e.status})};
  vm.createContext(env);vm.runInContext(source,env);
  return {state,env,calls,access:()=>JSON.parse(JSON.stringify(env.clubMemberDashboardSession({idToken:'mock',role:'admin',email:'other@example.invalid'})))};
}
test('active verified account gets member role only; request cannot elevate',()=>{const x=fixtures();assert.deepEqual(x.access(),{role:'member',profile:{firstName:'',lastName:'',membershipType:'',year:'2026',dues:'Not recorded'},resources:[],announcements:[]});assert.deepEqual(x.calls,[['verified',false],['year','2026']]);});
test('prospect, pending, inactive, suspended, archived, unknown statuses denied',()=>{for(const status of ['Prospect','Pending','Inactive','Suspended','Archived','Former','']){assert.equal(fixtures({rows:[active[0],[verified.email,status]]}).access().status,403);}});
test('missing status, duplicate emails or ambiguous columns fail closed',()=>{for(const rows of [[['Email'],[verified.email]],[active[0],active[1],active[1]],[['Email','Status','Status'],[verified.email,'Active','Inactive']],[]])assert.equal(fixtures({rows}).access().status,403);});
test('other roster email and missing roster deny',()=>{assert.equal(fixtures({rows:[active[0],['another@example.invalid','Active']]}).access().status,403);assert.equal(fixtures({sheetFound:false}).access().status,403);});
test('disabled flag and failed verification stop before roster access',()=>{let x=fixtures({enabled:false});assert.equal(x.access().status,503);assert.deepEqual(x.calls,[]);x=fixtures({identity:null});assert.equal(x.access().status,401);assert.deepEqual(x.calls,[['verified',false]]);});
test('stale, mismatched or incomplete account and enrollment fail closed',()=>{for(const change of [{minimumAuthTime:1,mustSetupPassword:true},{mustChangePassword:true},{archived:true},{uid:'mismatch'},{email:'mismatch@example.invalid'},{enrollmentId:'mismatch'}]){assert.equal(fixtures({identity:{...verified,account:{...verified.account,...change}}}).access().status,403);}assert.equal(fixtures({enrollment:'other-enrollment'}).access().status,403);});
test('year rollover checks only current authoritative roster',()=>{let x=fixtures({year:'2027'});assert.deepEqual(x.access(),{role:'member',profile:{firstName:'',lastName:'',membershipType:'',year:'2027',dues:'Not recorded'},resources:[],announcements:[]});assert.deepEqual(x.calls,[['verified',false],['year','2027']]);});

test('pilot access requires exact verified identity; no implicit rollout',()=>{for(const pilotUid of ['', 'another-uid']){const x=fixtures({pilotUid});assert.equal(x.access().status,403);assert.deepEqual(x.calls,[['verified',false]]);}});
test('even an all-active setting cannot bypass the Todd-only pilot allowlist',()=>{assert.equal(fixtures({pilotUid:'',rollout:'all-active'}).access().status,403);});

test('profile is limited to the authenticated member and whitelisted fields',()=>{const rows=[['Email','Status','First Name','Last Name','Membership Type','Dues Paid','Address','Phone','Date of Birth'],[verified.email,'Active','Test','Member','Full Member','Yes','private address','private phone','private birthday'],['another@example.invalid','Active','Other','Person','Full Member','No','other address','other phone','other birthday']];assert.deepEqual(fixtures({rows}).access(),{role:'member',profile:{firstName:'Test',lastName:'Member',membershipType:'Full Member',year:'2026',dues:'Paid'},resources:[],announcements:[]});});
test('unknown or duplicate dues fields are never treated as paid',()=>{for(const [headers,row] of [[['Email','Status','Dues Paid'],[verified.email,'Active','Unknown']],[['Email','Status','Dues Paid','Dues Paid'],[verified.email,'Active','Yes','No']]])assert.equal(fixtures({rows:[headers,row]}).access().profile.dues,'Not recorded');});
test('dues not marked paid is not presented as an amount owed',()=>{assert.equal(fixtures({rows:[['Email','Status','Dues Paid'],[verified.email,'Active','No']]}).access().profile.dues,'Not marked paid');});

test('curated resources are returned only after active member and pilot checks',()=>{const config={bylawsUrl:'https://drive.google.com/file/d/example-test-id/view',announcement:'Club meeting notice.'};const ok=fixtures(config).access();assert.equal(ok.resources.length,1);assert.equal(ok.announcements[0].message,config.announcement);for(const bad of [{enabled:false},{identity:null},{pilotUid:'different'},{rows:[active[0],[verified.email,'Inactive']]}]){const result=fixtures({...config,...bad}).access();assert.ok(result.status>=400);assert.equal(result.resources,undefined);assert.equal(result.announcements,undefined);}});
test('rejects arbitrary domains, folder links, fragments and oversized notices',()=>{for(const url of ['https://example.invalid/a','https://drive.google.com.evil.invalid/file/d/example-test-id/view','https://drive.google.com/drive/folders/example-test-id','https://drive.google.com/file/d/example-test-id/view?x=1','javascript:alert(1)']){const result=fixtures({bylawsUrl:url,announcement:'x'.repeat(1501)}).access();assert.deepEqual(result.resources,[]);assert.deepEqual(result.announcements,[]);}});
