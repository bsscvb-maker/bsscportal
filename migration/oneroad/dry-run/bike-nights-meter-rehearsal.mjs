// Synthetic-only rehearsal of the 149-row Bike Nights mapping. No club records,
// credentials, network access, Firebase SDK or production writes.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import { LEDGER_HEADER, reserveBeforeRun, parseLedger, budgetForDay, budgetDay } from '../../../oneroad-budget.mjs';
const now=Date.parse('2026-12-25T20:00:00Z');
const count=149;
const inputs=Array.from({length:count},(_,i)=>({
 id:'synthetic-bike-night-'+String(i+1).padStart(3,'0'),
 club:'Example club '+(i%7),dateSerial:46000+i,time:'18:00',
 location:'Synthetic venue '+(i%9),
 visited:i%3===0?null:i%2===0,
 planToAttend:i%5===0?null:i%2!==0
}));
const normalize=row=>{
 assert.match(row.id,/^synthetic-bike-night-\d{3}$/);
 assert(Number.isInteger(row.dateSerial));
 assert(['string'].includes(typeof row.club)&&typeof row.time==='string'&&typeof row.location==='string');
 for(const field of ['visited','planToAttend']) assert(row[field]===null||typeof row[field]==='boolean');
 return {club:row.club,dateSerial:row.dateSerial,time:row.time,location:row.location,visited:row.visited,planToAttend:row.planToAttend,schemaVersion:1};
};
const hash=x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const ids=new Set();
const manifest=rows=>rows.map(row=>{
 assert(!ids.has(row.id),'Duplicate source ID');ids.add(row.id);
 const data=normalize(row);return {id:row.id,data,digest:hash(data)};
});
const plan=manifest(inputs);assert.equal(plan.length,count);
assert.equal(plan[0].data.visited,null);
assert.equal(plan[1].data.visited,false);
assert.equal(plan[2].data.visited,true);
assert.equal(plan[0].data.planToAttend,null);
const target=new Map(),journal=[LEDGER_HEADER];
let sequence=0,reads=0,writes=0;
async function runCopy(){
 let created=0,unchanged=0;
 for(let offset=0;offset<plan.length;offset+=25){
  const batch=plan.slice(offset,offset+25);
  const payloadBytes=batch.reduce((sum,d)=>sum+Buffer.byteLength(JSON.stringify(d.data),'utf8'),0);
  // Planning-only byte estimates, intentionally padded. Never claim these as
  // measured Firebase storage or wire bytes. Actual index schema must be reviewed.
  const values={reads:batch.length*2,writes:batch.length,deletes:0,
    storage:payloadBytes*16+4096*batch.length,egress:payloadBytes*8+8192*batch.length};
  await reserveBeforeRun({
   read:async()=>journal,append:async row=>journal.push(row),exclusive:async fn=>fn(),
   mode:'rehearsal',id:'synthetic-bike-batch-'+String(++sequence).padStart(3,'0'),now:()=>now,values,
   run:async()=>{
    // Preflight the entire batch before any changes, then copy new documents.
    for(const d of batch){reads++;const existing=target.get(d.id);if(existing)assert.equal(hash(existing),d.digest,'Conflicting destination; stop');}
    for(const d of batch){if(target.has(d.id)){unchanged++;continue;}target.set(d.id,structuredClone(d.data));created++;writes++;}
    for(const d of batch){reads++;assert.equal(hash(target.get(d.id)),d.digest,'Verification hash mismatch');}
   }
  });
 }
 return {created,unchanged};
}
assert.deepEqual(await runCopy(),{created:149,unchanged:0});
assert.equal(target.size,149);
assert.deepEqual(await runCopy(),{created:0,unchanged:149});
assert.equal(writes,149);assert.equal(reads,596);
const total=budgetForDay(parseLedger(journal,now),budgetDay(now),'rehearsal').values;
assert.equal(total.reads,596);assert.equal(total.writes,298,'Rerun conservatively reserves possible writes');
assert.equal(total.deletes,0);assert(total.storage>0&&total.egress>0);
const last=plan[0];target.set(last.id,{...last.data,location:'Synthetic conflict'});
const writesBefore=writes;await assert.rejects(runCopy(),/Conflicting destination/);assert.equal(writes,writesBefore);
console.log(JSON.stringify({result:'PASS',mode:'synthetic-only',sourceRows:count,firstCopyWrites:149,rerunWrites:0,verificationReads:reads-1,reservationsBeforeConflict:sequence-1,plannedReadReservations:total.reads,plannedWriteReservations:total.writes,storageEstimateBytes:total.storage,transferEstimateBytes:total.egress,productionWrites:0},null,2));
