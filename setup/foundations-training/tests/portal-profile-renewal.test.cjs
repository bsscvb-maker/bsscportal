const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'../staged/portal-member-auth.gs'),'utf8');
function fixture({nextRows,enabled=true,authorized=true}={}){
 const uid='synthetic-member',email='member@example.invalid',props={BSSC_MEMBER_PROFILE_ENABLED:'true',BSSC_MEMBER_PROFILE_REQUESTS_ENABLED:String(enabled),['BSSC_MEMBER_CURRENT_OFFICE_'+uid]:JSON.stringify({year:'2026',title:'Director'})};
 const settings={getProperty:k=>props[k],setProperty:(k,v)=>props[k]=v,getProperties:()=>({...props}),deleteProperty:k=>delete props[k]};
 const row={Email:email,Status:'Active','First Name':'Example','Last Name':'Member','Membership Type':'Past President','Director Position':'President','Dues Paid':'No','Phone':'555-0100','Address':'1 Example Street','City':'Example','State':'VA','Zip':'00000','Road Name':'Example','Date of Birth':36526,'Start Year':2020};
 const context={identity:{uid,email},year:'2026',config:{}};
 const env=vm.createContext({TIME_ZONE:'America/New_York',LMS_BOOK:'synthetic-book',PropertiesService:{getScriptProperties:()=>settings},Utilities:{formatDate:(_d,_tz,f)=>f==='yyyy-MM-dd'?'2026-12-20':'2026',getUuid:()=> 'synthetic-request'},LockService:{getScriptLock:()=>({tryLock:()=>true,releaseLock(){}})}});
 vm.runInContext(src,env);
 env.portalAuthorizedContext_=()=>authorized?context:null;env.portalAccessStillConfigured_=()=>authorized;
 env.portalReadTable_=(_book,year)=>year==='2026'?[row]:nextRows??[{Email:email,Status:'Active','Dues Paid':'Yes'}];
 const run=e=>JSON.parse(JSON.stringify(e));
 return {env,row,context,props,profile:()=>{let r={profile:{year:'2026',membershipType:'Past President',dues:'Not marked paid'}};env.portalAddProfileDetails_(r,context,row,settings);return run(r)},request:changes=>run(env.portalSubmitProfileRequest_({idToken:'synthetic',changes,role:'admin',email:'other@example.invalid'}))};
}
test('renewal changes at first Tuesday in November, not January',()=>{
 const {env}=fixture();
 for(const [date,year,due] of [['2026-11-02','2026','2025-11-04'],['2026-11-03','2027','2026-11-03'],['2026-12-20','2027','2026-11-03'],['2027-11-01','2027','2026-11-03'],['2027-11-02','2028','2027-11-02']]){
  const result=env.portalRenewalCycle_(date);assert.equal(result.year,year);assert.equal(result.deadline,due);
 }
});
test('next-year payment is distinct from current-year membership and office from historical classification',()=>{
 const p=fixture().profile();assert.equal(p.renewal.year,'2027');assert.equal(p.renewal.status,'Paid');assert.equal(p.profile.dues,'Not marked paid');assert.equal(p.profile.currentOffice,'President');assert.equal(p.profile.membershipType,'Past President');assert.equal(p.contactDetails.dateOfBirth,'2000-01-01');assert.equal(p.contactDetails.email,'member@example.invalid');
});
test('missing, ambiguous and unverified renewal rows do not inherit payment',()=>{
 for(const nextRows of [[],[{Email:'member@example.invalid',Status:'Inactive','Dues Paid':'Yes'}],[{Email:'member@example.invalid',Status:'Active','Dues Paid':'Yes'},{Email:'member@example.invalid',Status:'Active','Dues Paid':'Yes'}]])assert.equal(fixture({nextRows}).profile().renewal.status,'Not recorded');
});
test('editable changes create only one durable approval request; original roster remains unchanged',()=>{
 const f=fixture();const r=f.request({phone:'757 555 0101',address:'2 Example Street',membershipType:'Full'});assert.deepEqual(r,{id:'synthetic-request',status:'Pending review'});assert.equal(f.row.Phone,'555-0100');assert.equal(f.row['Membership Type'],'Past President');const q=JSON.parse(f.props['BSSC_MEMBER_PROFILE_REQUEST_synthetic-member']);assert.equal(q.email,'member@example.invalid');assert.equal(q.changes.phone.to,'757 555 0101');assert.equal(q.changes.membershipType.to,'Full');assert.deepEqual(f.request({phone:'757 555 0102'}),r);assert.equal(JSON.parse(f.props['BSSC_MEMBER_PROFILE_REQUEST_synthetic-member']).changes.phone.to,'757 555 0101');assert.equal(f.profile().pendingProfileRequest.status,'Pending review');
});
test('locked fields, malformed requests, no changes and unauthorized accounts are rejected',()=>{
 for(const changes of [{dateOfBirth:'2001-01-01'},{role:'admin'},{email:'other@example.invalid'},{dues:'Paid'},{currentOffice:'President'},{phone:'bad phone'},{membershipType:''},{address:'=formula'},{phone:'555-0100'},{city:'bad\ntext'},{}]){
  const f=fixture();assert.equal(f.request(changes),null);assert.equal(f.props['BSSC_MEMBER_PROFILE_REQUEST_synthetic-member'],undefined);
 }
 assert.equal(fixture({enabled:false}).request({city:'New City'}),null);assert.equal(fixture({authorized:false}).request({city:'New City'}),null);
});

test('private approval verifies roster changes before resolving; rejection never writes the roster',()=>{
 const f=fixture();f.request({city:'New City'});
 assert.throws(()=>f.env.portalAdminResolveProfileRequest_('synthetic-member','synthetic-request','Approved'));
 f.row.City='New City';
 assert.equal(f.env.portalAdminResolveProfileRequest_('synthetic-member','synthetic-request','Approved').status,'Approved');
 assert.equal(f.profile().pendingProfileRequest,null);assert.equal(f.profile().lastProfileReview.status,'Approved');
 f.request({city:'Other City'});assert.equal(f.env.portalAdminResolveProfileRequest_('synthetic-member','synthetic-request','Rejected').status,'Rejected');assert.equal(f.row.City,'New City');
});

test('roster exempt and half dues statuses display accurately',()=>{
 assert.equal(fixture({nextRows:[{Email:'member@example.invalid',Status:'Active','Dues Paid':'Exempt'}]}).profile().renewal.status,'Exempt');
 assert.equal(fixture({nextRows:[{Email:'member@example.invalid',Status:'Active','Dues Paid':'1/2'}]}).profile().renewal.status,'Partially paid');
});

test('attendance links only the unique verified roster email and exact name; no other member records returned',()=>{
 const f=fixture(),date='2026-12-20';
 const header=['First Name','Last Name','Email','Ride A\n12/1/2026','Ride B\n12/2/2026','Future\n12/31/2026','2026 Events Attended','Participation Tier'];
 const self=['Example','Member','member@example.invalid','Yes','No','Yes','1','Active'];
 const other=['Other','Person','other@example.invalid','Yes','Yes','Yes','3','Other tier'];
 let values=[header,self,other]; f.env.Sheets={Spreadsheets:{Values:{get:()=>({values})}}};
 const summary=f.env.portalOwnAttendance_(f.context,f.row);
 assert.equal(summary.count,1);assert.equal(summary.events.length,1);assert.equal(summary.events[0].title,'Ride A');assert.ok(!JSON.stringify(summary).includes('other@example.invalid'));
 values=[header,self,self];assert.equal(f.env.portalOwnAttendance_(f.context,f.row),null);
 values=[header,['Wrong','Person',...self.slice(2)]];assert.equal(f.env.portalOwnAttendance_(f.context,f.row),null);
 values=[header,other];assert.equal(f.env.portalOwnAttendance_(f.context,f.row),null);
});
