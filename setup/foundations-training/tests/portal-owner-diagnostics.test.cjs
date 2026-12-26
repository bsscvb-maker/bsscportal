const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'../staged');
const source=fs.readFileSync(path.join(dir,'portal-owner-diagnostics.gs'),'utf8');
function fixture(opts={}){
 const uid='synthetic-approved-uid',email='approved@example.invalid',logs=[],providerCalls=[],sessionCalls=[],reads=[];
 const config={mode:'pilot',pilotUids:[uid],projectId:'test-project',apiKey:'test-key',registryBookId:'private-registry',...opts.config};
 const binding={uid,email,status:'active',setupComplete:true,emailOwnershipVerified:true,minimumAuthTime:10};
 const env=vm.createContext({console:{log:x=>logs.push(x)},LMS_BOOK:'private-roster',
  portalAuthConfig_:()=>config,portalRecoveryEnabled_:()=>false,portalCurrentRosterYear_:()=> '2026',
  PropertiesService:{getScriptProperties:()=>({getProperty:()=>opts.recoveryMode??'closed'})},
  portalReadTable_:(id,sheet)=>{reads.push([id,sheet]);return id==='private-registry'?(opts.registry??[binding]):(sheet==='2027'&&opts.nextRoster?opts.nextRoster:[{Email:email,Status:'Active'}])},
  portalMemberDashboardSession:input=>{sessionCalls.push(input);return opts.leak?{role:'member',profile:{}}:{error:'Unavailable'}},
  Utilities:{base64EncodeWebSafe:s=>Buffer.from(s).toString('base64url')},
  UrlFetchApp:{fetch:(url,options)=>{providerCalls.push({url,options});return {getResponseCode:()=>opts.httpStatus??400,getContentText:()=>JSON.stringify({error:{message:opts.providerCode??'INVALID_ID_TOKEN'}})}}}
 });
 vm.runInContext(source,env);const result=JSON.parse(JSON.stringify(env.portalOwnerSecurityDiagnostics_()));
 return {result,providerCalls,sessionCalls,reads,logs};
}
test('owner diagnostics checks real provider rejection contract and both years; output is aggregate only',()=>{
 const f=fixture();assert.equal(f.result.passed,true);assert.equal(Object.keys(f.result.checks).length,11);
 assert.deepEqual(f.reads,[['private-registry','Portal Accounts'],['private-roster','2026'],['private-roster','2027']]);
 assert.equal(f.providerCalls.length,1);assert.equal(f.providerCalls[0].url,'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=test-key');
 assert.equal(f.providerCalls[0].options.followRedirects,false);
 const token=JSON.parse(f.providerCalls[0].options.payload).idToken;
 const c=JSON.parse(Buffer.from(token.split('.')[1],'base64url').toString());
 assert.equal(c.email,'security-diagnostic@example.invalid');assert.equal(c.aud,'test-project');
 assert.equal(f.sessionCalls.length,4);assert.doesNotMatch(f.logs.join(''),/approved@example|synthetic-approved-uid|test-key|private-roster|notARealSignature/);
});
test('unsafe mode, recovery enabled or unexpected active binding stops before provider requests',()=>{
 for(const opts of [{config:{mode:'members'}},{recoveryMode:'pilot-enabled'},{registry:[]}]){const f=fixture(opts);assert.equal(f.result.passed,false);assert.equal(f.providerCalls.length,0);}
});
test('outage, unexpected provider response, profile leak or roster ambiguity cannot be reported as passed',()=>{
 for(const opts of [{httpStatus:503},{providerCode:'OTHER_ERROR'},{leak:true},{nextRoster:[{Email:'approved@example.invalid',Status:'Inactive'}]}])assert.equal(fixture(opts).result.passed,false);
});
test('diagnostics stays outside both deployable builds and contains no mutating API',()=>{
 for(const file of ['build-portal.mjs','../service/build-service.py'])assert.doesNotMatch(fs.readFileSync(path.join(dir,file),'utf8'),/portal-owner-diagnostics/);
 assert.doesNotMatch(source,/setProperty\(|\.append\(|\.update\(|accounts:(signUp|sendOobCode|resetPassword|delete|update)/);
});
