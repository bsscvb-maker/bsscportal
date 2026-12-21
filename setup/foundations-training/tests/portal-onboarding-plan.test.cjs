const {test}=require('node:test'),assert=require('node:assert/strict');
const {planPortalAccountSetup}=require('../staged/portal-onboarding-plan.mjs');
const email='member@example.invalid',uid='synthetic-uid';
const roster=[{email,status:'Active'}],account={uid,email,passwordConfigured:true,emailVerified:true,disabled:false};
const identity={uid,email,verified:true,revoked:false,emailVerified:true,authTime:100};
const base={email,rosterYear:2027,roster,providerAccounts:[account],providerExportComplete:true,registry:[],registryExportComplete:true,reviewTime:150};
const plan=extra=>planPortalAccountSetup({...base,...extra});
test('all new account and setup categories await explicit approval and never write or send',()=>{
 for(const providerAccounts of [[],[{...account,passwordConfigured:false}],[{...account,emailVerified:false}],[account]]){
  const r=plan({providerAccounts});assert.equal(r.step,'await-owner-approval');assert.equal(r.grants,0);assert.equal(r.invitations,0);assert.equal(r.accountWrites,0);assert.doesNotMatch(JSON.stringify(r),/member@example|synthetic-uid/);
 }
});
test('after approval, selects correct separate provider-managed setup step, never creates credentials',()=>{
 assert.equal(plan({ownerApproved:true,providerAccounts:[]}).step,'prepare-new-account');
 assert.equal(plan({ownerApproved:true,providerAccounts:[{...account,passwordConfigured:false}]}).step,'prepare-password-setup');
 assert.equal(plan({ownerApproved:true,providerAccounts:[{...account,emailVerified:false}]}).step,'prepare-email-verification');
 assert.equal(plan({ownerApproved:true}).step,'verify-existing-login');
});
test('existing password binding requires actual verified identity proof and no Foundation enrollment',()=>{
 assert.equal(plan({ownerApproved:true,verifiedIdentity:identity,roster:[{...roster[0],trainingEnrolled:false}]}).step,'ready-for-binding-review');
 for(const change of [{uid:'wrong'},{email:'wrong@example.invalid'},{revoked:true},{verified:false},{emailVerified:false},{authTime:0},{authTime:151}])
  assert.equal(plan({ownerApproved:true,verifiedIdentity:{...identity,...change}}).step,'verify-existing-login');
 assert.equal(plan({ownerApproved:true,verifiedIdentity:identity,reviewTime:401}).step,'verify-existing-login');
});
test('conflicts, missing year or incomplete sources fail closed regardless of approval',()=>{
 for(const change of [{providerExportComplete:false},{registryExportComplete:false},{rosterYear:undefined},{roster:[]},{roster:[...roster,{email,status:'Inactive'}]},{providerAccounts:[account,{...account,email:'other@example.invalid'}]},{providerAccounts:[{...account,disabled:true}]},{registry:[{uid:'other',email,status:'active'}]},{providerAccounts:[],registry:[{uid,email,status:'pending'}]}])
  assert.equal(plan({ownerApproved:true,...change}).step,'blocked');
});
test('already-bound accounts must be internally consistent; suspended accounts never reopen',()=>{
 const binding={uid,email,status:'active',setupComplete:true,emailOwnershipVerified:true,minimumAuthTime:100};
 assert.equal(plan({registry:[binding]}).step,'already-bound');
 for(const change of [{status:'suspended'},{setupComplete:false},{emailOwnershipVerified:false},{minimumAuthTime:'100'}])
  assert.equal(plan({ownerApproved:true,registry:[{...binding,...change}]}).step,'blocked');
});
test('unknown verification evidence stays blocked from binding even with approval and identity claims',()=>{
 const providerAccounts=[{...account,emailVerified:null}];
 assert.equal(plan({providerAccounts}).step,'await-owner-approval');
 for(const verifiedIdentity of [undefined,identity]){
  const r=plan({providerAccounts,ownerApproved:true,verifiedIdentity});
  assert.equal(r.step,'obtain-email-verification-evidence');
  assert.equal(r.accountWrites,0);assert.equal(r.invitations,0);assert.equal(r.grants,0);
 }
 const binding={uid,email,status:'active',setupComplete:true,emailOwnershipVerified:true,minimumAuthTime:100};
 assert.equal(plan({providerAccounts,registry:[binding]}).step,'blocked');
});
test('partial evidence does not prevent safe planning for other categories',()=>{
 const extra={uid:'other',email:'other@example.invalid',emailVerified:null,passwordConfigured:true,disabled:false};
 assert.equal(plan({providerAccounts:[account,extra],ownerApproved:true,verifiedIdentity:identity}).step,'ready-for-binding-review');
 assert.equal(plan({providerAccounts:[{...account,passwordConfigured:false,emailVerified:null}],ownerApproved:true}).step,'prepare-password-setup');
 for(const emailVerified of [undefined,'unknown','true',1])
  assert.equal(plan({providerAccounts:[{...account,emailVerified}],ownerApproved:true}).step,'blocked');
});
test('shared-email exception leaves other unique members independently reviewable without writes or invitations',()=>{
 const shared='shared@example.invalid',a='a@example.invalid',b='b@example.invalid',c='c@example.invalid';
 const rows=[
  {email:shared,status:'Active',memberId:'synthetic-1',name:'A. Shared'},
  {email:shared.toUpperCase(),status:'Active',memberId:'synthetic-2',name:'B. Shared'},
  {email:a,status:'Active',name:'T. Example'},
  {email:b,status:'Active',name:'T. Example'},
  {email:c,status:'Active',name:'C. Example'}
 ];
 const accounts=[
  {...account,uid:'shared-uid',email:shared},
  {...account,uid:'unique-a',email:a,emailVerified:null},
  {...account,uid:'unique-b',email:b,passwordConfigured:false}
 ];
 const input={...base,roster:rows,providerAccounts:accounts,registry:[]};
 const before=JSON.stringify(input);
 for(const e of [shared,shared.toUpperCase()]){
  const result=planPortalAccountSetup({...input,email:e,ownerApproved:true});
  assert.equal(result.step,'blocked');
 }
 for(const [e,step] of [[a,'obtain-email-verification-evidence'],[b,'prepare-password-setup'],[c,'prepare-new-account']]){
  // This synthetic approval tests the planner only, not a live grant.
  const result=planPortalAccountSetup({...input,email:e,ownerApproved:true});
  assert.equal(result.step,step);
  assert.equal(result.grants,0);assert.equal(result.invitations,0);assert.equal(result.accountWrites,0);
  assert.equal(planPortalAccountSetup({...input,email:e}).step,'await-owner-approval');
 }
 assert.equal(JSON.stringify(input),before);
});
