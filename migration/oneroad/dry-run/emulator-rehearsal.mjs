// Demonstration database ONLY. No live imports, files, credentials or external source.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import fs from 'node:fs';
import {initializeTestEnvironment, assertFails, assertSucceeds} from '@firebase/rules-unit-testing';
import {doc, collection, getDoc, getDocs, setDoc, runTransaction, Timestamp} from 'firebase/firestore';
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8088','Refusing a non-local endpoint');
const projectId='demo-oneroad';
const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8088,rules:fs.readFileSync(new URL('../rules/candidate.firestore.rules',import.meta.url),'utf8')}});
const fixtures=[
 {source:'canonical',id:'synthetic-001',name:'Synthetic Member One',active:true,privateNote:'Test detail one'},
 {source:'projection',id:'synthetic-001',name:'Synthetic Member One'},
 {source:'canonical',id:'synthetic-002',name:'Synthetic Member Two',active:true,privateNote:'Test detail two'}
];
function stable(data){
 return JSON.stringify(Object.fromEntries(Object.entries(data).sort(([a],[b])=>a.localeCompare(b))));
}
const digest=data=>createHash('sha256').update(stable(data)).digest('hex');
function manifest(rows){
 const seen=new Set(), result=[];
 for(const row of rows){
  if(row.source==='projection')continue;
  assert.equal(row.source,'canonical');assert.match(row.id,/^synthetic-\d{3}$/);
  assert(!seen.has(row.id),'Duplicate canonical source');seen.add(row.id);
  assert(typeof row.name==='string'&&row.name.length>0);
  assert(typeof row.active==='boolean');assert(typeof row.privateNote==='string');
  const privateData={name:row.name,active:row.active,privateNote:row.privateNote};
  const directoryData={displayName:row.name};
  result.push({id:row.id,documents:[{path:'membersPrivate/'+row.id,data:privateData,hash:digest(privateData)},{path:'membersDirectory/'+row.id,data:directoryData,hash:digest(directoryData)}]});
 }
 assert(result.length>0);return result;
}
async function preflight(db,plan){
 for(const record of plan){
  for(const item of record.documents){
   const target=await getDoc(doc(db,item.path));
   if(target.exists())assert.equal(digest(target.data()),item.hash,'Conflicting destination; do not overwrite');
  }
 }
}
async function copy(db,plan,limit){
 assert(Number.isSafeInteger(limit)&&limit>=0&&limit<=plan.length);
 await preflight(db,plan);
 let created=0,unchanged=0,pending=0;
 for(const record of plan){
  if(created>=limit){pending++;continue;}
  const outcome=await runTransaction(db,async tx=>{
   const refs=record.documents.map(item=>doc(db,item.path));
   const existing=await Promise.all(refs.map(ref=>tx.get(ref)));
   for(let i=0;i<existing.length;i++){
    if(existing[i].exists())assert.equal(digest(existing[i].data()),record.documents[i].hash,'Conflicting destination');
   }
   if(existing.every(x=>x.exists()))return 'unchanged';
   // A canonical record is written as one atomic transaction. No private data
   // goes in the intentionally separate directory projection.
   for(let i=0;i<refs.length;i++)if(!existing[i].exists())tx.set(refs[i],record.documents[i].data);
   return 'created';
  });
  if(outcome==='created')created++;else unchanged++;
 }
 return {created,unchanged,pending};
}
async function reconcile(db,plan){
 const actualPrivate=await getDocs(collection(db,'membersPrivate'));
 const actualDirectory=await getDocs(collection(db,'membersDirectory'));
 assert.equal(actualPrivate.size,plan.length);assert.equal(actualDirectory.size,plan.length);
 for(const item of plan.flatMap(x=>x.documents)){
  const target=await getDoc(doc(db,item.path));assert(target.exists());
  assert.equal(digest(target.data()),item.hash,'Hash mismatch');
 }
}
try{
 await env.clearFirestore(); // local demo emulator only; safety check above
 const plan=manifest(fixtures);
 assert.equal(plan.length,2);
 assert.throws(()=>manifest([...fixtures,fixtures[0]]),/Duplicate/);
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  assert.deepEqual(await copy(db,plan,1),{created:1,unchanged:0,pending:1});
  assert.equal((await getDocs(collection(db,'membersPrivate'))).size,1);
  assert.equal((await getDocs(collection(db,'membersDirectory'))).size,1);
 });
 // Reopen a new server-test context; simulate interruption and restart.
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  assert.deepEqual(await copy(db,plan,2),{created:1,unchanged:1,pending:0});
  await reconcile(db,plan);
  assert.deepEqual(await copy(db,plan,2),{created:0,unchanged:2,pending:0});
  const future=Timestamp.fromMillis(Date.now()+3600000);
  for(const [uid,memberId] of [['synthetic-user-a','synthetic-001'],['synthetic-user-b','synthetic-002']]){
   await setDoc(doc(db,'accessGrants',uid),{enabled:true,memberAccess:true,memberId,validUntil:future,permissions:{membershipRead:false}});
  }
 });
 const a=env.authenticatedContext('synthetic-user-a',{email:'a@example.invalid',email_verified:true}).firestore();
 const unauth=env.unauthenticatedContext().firestore();
 const own=await assertSucceeds(getDoc(doc(a,'membersPrivate','synthetic-001')));
 assert.equal(own.data().privateNote,'Test detail one');
 await assertFails(getDoc(doc(a,'membersPrivate','synthetic-002')));
 const directory=await assertSucceeds(getDocs(collection(a,'membersDirectory')));
 assert.equal(directory.size,2);
 for(const d of directory.docs)assert.deepEqual(Object.keys(d.data()),['displayName']);
 await assertFails(getDocs(collection(unauth,'membersDirectory')));
 await env.withSecurityRulesDisabled(async ctx=>{
  const db=ctx.firestore();
  await setDoc(doc(db,'membersPrivate','synthetic-002'),{name:'Altered synthetic record'});
  await assert.rejects(copy(db,plan,2),/Conflicting destination/);
  assert.equal((await getDoc(doc(db,'membersPrivate','synthetic-002'))).data().name,'Altered synthetic record');
 });
 console.log('PASS: emulator-only canonical import, atomic private/directory projection, restart and idempotent rerun, counts/hashes, owner privacy, directory allowlist, anonymous denial, conflicts halted.');
} finally {await env.cleanup();}
