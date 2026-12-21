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
