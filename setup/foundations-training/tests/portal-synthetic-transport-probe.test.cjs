const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path');
const dir=path.join(__dirname,'../staged');
const source=fs.readFileSync(path.join(dir,'portal-synthetic-transport-probe.gs'),'utf8');
test('disposable hosting probe contains fixed synthetic decisions and no live services or user data',()=>{
 const env=vm.createContext({HtmlService:{createHtmlOutput:html=>({html,setTitle(){return this},addMetaTag(){return this}})}});
 vm.runInContext(source,env);
 const run=input=>JSON.parse(JSON.stringify(env.portalSyntheticRpc(input)));
 assert.deepEqual(run({evidence:'synthetic-only',role:'admin'}),{allowed:true,role:'member'});
 for(const input of [undefined,null,{}, {role:'admin'}, {evidence:'incorrect',role:'member'}])
  assert.deepEqual(run(input),{allowed:false,role:null});
 const html=env.doGet().html;
 assert.match(html,/No real member data or credentials/);
 assert.match(html,/Run synthetic checks/);
 assert.match(html,/google\.script\.run/);
 assert.doesNotMatch(source,/UrlFetchApp|PropertiesService|SpreadsheetApp|Sheets\.|DriveApp|GmailApp|MailApp|Session\.|accounts:|firebaseapp\.com/);
});
test('synthetic hosting probe stays outside both service builds; standalone server exports only intended RPCs',()=>{
 const build=fs.readFileSync(path.join(dir,'build-portal.mjs'),'utf8');
 const legacy=fs.readFileSync(path.join(dir,'../service/build-service.py'),'utf8');
 assert.doesNotMatch(build,/portal-synthetic-transport-probe/);
 assert.doesNotMatch(legacy,/portal-synthetic-transport-probe/);
 const matches=build.match(/const modules=await Promise\.all\(\[(.*?)\]\.map/s);
 assert.ok(matches,'Explicit isolated server module list is required');
 const modules=[...matches[1].matchAll(/'([^']+\.gs)'/g)].map(m=>m[1]);
 assert.deepEqual(modules,['portal-member-access-policy.gs','portal-member-auth.gs','portal-recovery.gs','portal-service.gs']);
 const publicFunctions=modules.flatMap(f=>[...fs.readFileSync(path.join(dir,f),'utf8').matchAll(/^function\s+(\w+)\s*\(/gm)].map(m=>m[1]).filter(name=>!name.endsWith('_')));
 assert.deepEqual(publicFunctions.sort(),['doGet','portalMemberDashboardSession','portalMemberRequestRecovery','portalMemberSubmitProfileRequest'].sort());
});

