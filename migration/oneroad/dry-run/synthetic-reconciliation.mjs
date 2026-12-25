// Isolated, synthetic fixture only. No SDK, credentials, network or real import.
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const sha = value => createHash('sha256').update(JSON.stringify(value)).digest('hex');
const memberId = 'synthetic-001';
const fixture = [
  {source:'canonical', key:memberId, displayName:'Synthetic Member', active:true, privateNote:'Synthetic private detail'},
  {source:'projection', key:memberId, displayName:'Synthetic Member', active:true}
];
function prepare(rows) {
  const seen = new Set(), docs = [];
  for (const row of rows) {
    if (row.source === 'projection') continue;
    assert.equal(row.source,'canonical','Unknown source authority');
    assert.match(row.key,/^synthetic-[0-9]{3}$/,'Only synthetic test records are accepted');
    assert(!seen.has(row.key),'Duplicate canonical source key');
    seen.add(row.key);
    assert(typeof row.displayName==='string' && row.displayName.trim().length>0,'Missing display name');
    assert(typeof row.active==='boolean','Missing or ambiguous status');
    assert(typeof row.privateNote==='string','Missing private detail');
    for (const [collection, data] of [
      ['membersPrivate',{name:row.displayName,active:row.active,privateNote:row.privateNote}],
      ['membersDirectory',{displayName:row.displayName}]
    ]) {
      const path = collection+'/'+row.key;
      docs.push({path,data,digest:sha(data)});
    }
  }
  assert(docs.length>0,'No canonical data');
  // Deterministic stable IDs; never infer missing fields as zero or false.
  return docs.sort((a,b)=>a.path.localeCompare(b.path));
}
function copySynthetic(plan,dest,{maxWrites=Infinity}={}) {
  assert(dest instanceof Map,'Only an in-memory synthetic sink is accepted');
  // Reconcile the whole target set before any write. Conflicts halt.
  for(const item of plan) if(dest.has(item.path)) assert.equal(sha(dest.get(item.path)),item.digest,'Conflict: destination differs');
  let created=0, skipped=0, pending=0;
  for(const item of plan) {
    if(dest.has(item.path)){skipped++;continue}
    if(created>=maxWrites){pending++;continue}
    dest.set(item.path,structuredClone(item.data));created++;
  }
  return {created,skipped,pending};
}
function reconcile(plan,dest) {
  for(const item of plan) assert(dest.has(item.path)&&sha(dest.get(item.path))===item.digest,'Missing or altered target');
  assert.equal(dest.size,plan.length,'Unexpected extra documents');
  return sha(plan.map(({path,digest})=>({path,digest})));
}
const plan = prepare(fixture);
assert.equal(plan.length,2);
assert.deepEqual(plan.find(x=>x.path.startsWith('membersDirectory/')).data,{displayName:'Synthetic Member'});
assert.throws(()=>prepare([...fixture,fixture[0]]),/Duplicate/);
assert.throws(()=>prepare([{...fixture[0],key:'real-record'}]),/synthetic/);
assert.throws(()=>prepare([{...fixture[0],active:undefined}]),/status/);
assert.throws(()=>prepare([{...fixture[0],source:'unknown'}]),/authority/);
const dest=new Map();
assert.deepEqual(copySynthetic(plan,dest,{maxWrites:1}),{created:1,skipped:0,pending:1});
assert.throws(()=>reconcile(plan,dest),/Missing/);
assert.deepEqual(copySynthetic(plan,dest),{created:1,skipped:1,pending:0});
const digest=reconcile(plan,dest);
assert.deepEqual(copySynthetic(plan,dest),{created:0,skipped:2,pending:0});
assert.equal(reconcile(plan,dest),digest);
const conflicting=new Map([[plan[0].path,{displayName:'Conflicting record'}]]);
assert.throws(()=>copySynthetic(plan,conflicting),/Conflict/);
assert.equal(conflicting.size,1);
assert.throws(()=>reconcile(plan,new Map([...dest,['unexpected/doc',{}]])),/extra/);
console.log('PASS: synthetic source projection deduplicated, private directory separation, deterministic keys, interrupted copy resumed, rerun adds zero, count and hash reconciled, conflicts and invalid inputs blocked.');
