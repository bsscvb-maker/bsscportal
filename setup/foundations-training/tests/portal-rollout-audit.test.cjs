const {test}=require('node:test');
const assert=require('node:assert/strict');
const load=()=>import('../staged/portal-rollout-audit.mjs');
const member=(email,status='Active')=>({email,status});
const provider=(uid,email,extra={})=>({uid,email,passwordConfigured:true,emailVerified:true,disabled:false,...extra});
const base={rosterYear:2027,providerExportComplete:true};
test('counts only active roster rows, including existing, new, and setup categories',async()=>{
  const {auditPortalRollout}=await load();
  const result=auditPortalRollout({...base,roster:[member(' A@example.invalid '),member('b@example.invalid'),member('c@example.invalid'),member('d@example.invalid','inactive')],providerAccounts:[provider('a','a@example.invalid'),provider('b','b@example.invalid',{passwordConfigured:false})]});
  assert.equal(result.activeRecords,3);
  assert.equal(result.counts.existingVerifiedPassword,1);
  assert.equal(result.counts.passwordSetupRequired,1);
  assert.equal(result.counts.newAccountRequired,1);
  assert.equal(result.grants,0);assert.equal(result.invitations,0);
  assert.doesNotMatch(JSON.stringify(result),/@example/);
});
test('duplicate roster emails across all statuses fail closed',async()=>{
  const {auditPortalRollout}=await load();
  const result=auditPortalRollout({...base,roster:[member('x@example.invalid'),member('X@example.invalid','Inactive'),member('y@example.invalid'),member('Y@example.invalid')],providerAccounts:[]});
  assert.equal(result.activeRecords,3);
  assert.equal(result.counts.duplicateRosterEmail,3);
  assert.equal(result.counts.newAccountRequired,0);
});
test('duplicate provider UID or email never qualifies as existing password',async()=>{
  const {auditPortalRollout}=await load();
  const result=auditPortalRollout({...base,roster:[member('a@example.invalid'),member('b@example.invalid')],providerAccounts:[provider('same','a@example.invalid'),provider('same','other@example.invalid'),provider('b1','b@example.invalid'),provider('b2','B@example.invalid')]});
  assert.equal(result.counts.conflictingProviderIdentity,2);
  assert.equal(result.counts.existingVerifiedPassword,0);
});
test('disabled and unverified accounts must not be classified ready',async()=>{
  const {auditPortalRollout}=await load();
  const result=auditPortalRollout({...base,roster:[member('a@example.invalid'),member('b@example.invalid'),member('not-an-email')],providerAccounts:[provider('a','a@example.invalid',{disabled:true}),provider('b','b@example.invalid',{emailVerified:false})]});
  assert.equal(result.counts.disabledProviderAccount,1);
  assert.equal(result.counts.emailVerificationRequired,1);
  assert.equal(result.counts.missingOrInvalidRosterEmail,1);
  assert.equal(result.counts.existingVerifiedPassword,0);
});
test('missing year or incomplete/invalid provider export cannot generate new account classification',async()=>{
  const {auditPortalRollout}=await load();
  for(const extra of [{rosterYear:undefined},{providerExportComplete:false},{providerAccounts:[{uid:'a',email:'a@example.invalid'}]},{roster:[{email:'a@example.invalid'}]}])
    assert.throws(()=>auditPortalRollout({...base,roster:[member('a@example.invalid')],providerAccounts:[],...extra}));
});
test('aggregate categories reconcile exactly; inputs unchanged; training status never influences result',async()=>{
  const {auditPortalRollout}=await load();
  const input={...base,roster:[{...member('a@example.invalid'),training:false},{...member('b@example.invalid'),training:true}],providerAccounts:[provider('a','a@example.invalid'),provider('b','b@example.invalid')]};
  const before=JSON.stringify(input);
  const result=auditPortalRollout(input);
  assert.equal(result.counts.existingVerifiedPassword,2);
  assert.equal(Object.values(result.counts).reduce((a,b)=>a+b,0),result.activeRecords);
  assert.equal(JSON.stringify(input),before);
});
test('complete account inventory may have explicit unknown email verification, never treating it as verified or new',async()=>{
  const {auditPortalRollout}=await load();
  const roster=['a','b','c','d','e','f'].map(x=>member(x+'@example.invalid'));
  const providerAccounts=[
    provider('a','a@example.invalid',{emailVerified:null}),
    provider('b','b@example.invalid',{emailVerified:false}),
    provider('c','c@example.invalid'),
    provider('d','d@example.invalid',{emailVerified:null,passwordConfigured:false}),
    provider('e','e@example.invalid',{emailVerified:null,disabled:true})
  ];
  const result=auditPortalRollout({...base,roster,providerAccounts});
  for(const key of ['emailVerificationUnknown','emailVerificationRequired','existingVerifiedPassword','passwordSetupRequired','disabledProviderAccount','newAccountRequired'])
    assert.equal(result.counts[key],1,key);
  assert.equal(Object.values(result.counts).reduce((a,b)=>a+b,0),6);
  assert.equal(result.grants,0);assert.equal(result.invitations,0);
});
test('missing or malformed verification metadata is not silently treated as unknown',async()=>{
  const {auditPortalRollout}=await load();
  for(const emailVerified of [undefined,'unknown',0,'true'])
    assert.throws(()=>auditPortalRollout({...base,roster:[member('a@example.invalid')],providerAccounts:[provider('a','a@example.invalid',{emailVerified})]}));
});
