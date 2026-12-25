import assert from 'node:assert/strict';
import fs from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocs, setDoc, updateDoc, deleteDoc, serverTimestamp, Timestamp } from 'firebase/firestore';
// Hard stop: this test runs only against the exact local emulator and demo project.
assert.equal(process.env.FIRESTORE_EMULATOR_HOST,'127.0.0.1:8088','Refusing to use a non-demo server');
const projectId='demo-oneroad';
const env=await initializeTestEnvironment({projectId,firestore:{host:'127.0.0.1',port:8088,rules:fs.readFileSync(new URL('./candidate.firestore.rules',import.meta.url),'utf8')}});
const ts=Timestamp.fromMillis(Date.now()-60000),future=Timestamp.fromMillis(Date.now()+86400000),expired=Timestamp.fromMillis(Date.now()-1000);
const grant=(memberId,options={})=>({enabled:true,memberAccess:true,memberId,validUntil:future,permissions:{membershipRead:false},...options});
const bike=(ownerId,overrides={})=>({ownerId,year:2023,make:'Test Make',model:'Test Model',color:'Red',nickname:'',createdAt:ts,updatedAt:ts,...overrides});
const freshBike=(ownerId,overrides={})=>bike(ownerId,{createdAt:serverTimestamp(),updatedAt:serverTimestamp(),...overrides});
const member=(uid,verified=true,extra={})=>env.authenticatedContext(uid,{email:'synthetic@example.invalid',email_verified:verified,...extra}).firestore();
const unauth=env.unauthenticatedContext().firestore();
let passed=0;
const allow=async(label,fn)=>{await assertSucceeds(fn());passed++;console.log('ALLOW '+label);};
const deny=async(label,fn)=>{await assertFails(fn());passed++;console.log('DENY '+label);};
try {
 await env.withSecurityRulesDisabled(async c=>{
  const db=c.firestore();
  for(const [id,value] of Object.entries({
   alice:grant('member-a'),bob:grant('member-b'),
   suspended:grant('member-c',{enabled:false}),expired:grant('member-d',{validUntil:expired}),
   prospect:grant('member-e',{memberAccess:false}),
   reader:grant('staff',{memberAccess:false,permissions:{membershipRead:true}}),
   noRole:grant('staff2',{memberAccess:false}),
   malformed:grant('member-g',{validUntil:'bad'}),
   revokedRole:grant('staff3',{enabled:false,memberAccess:false,permissions:{membershipRead:true}})
  }))await setDoc(doc(db,'accessGrants',id),value);
  await setDoc(doc(db,'membersPrivate','member-a'),{name:'Synthetic A',privateField:'Never share'});
  await setDoc(doc(db,'membersPrivate','member-b'),{name:'Synthetic B',privateField:'Never share'});
  await setDoc(doc(db,'membersDirectory','member-a'),{displayName:'Synthetic A'});
  await setDoc(doc(db,'membersDirectory','member-b'),{displayName:'Synthetic B'});
  await setDoc(doc(db,'vehicles','bike-a'),bike('member-a'));
  await setDoc(doc(db,'vehicles','bike-b'),bike('member-b'));
  await setDoc(doc(db,'financeTransactions','test'),{amountCents:100});
  await setDoc(doc(db,'auditEvents','test'),{type:'synthetic'});
  await setDoc(doc(db,'trainingEnrollments','test'),{memberId:'member-a'});
 });
 const a=member('alice'),b=member('bob'),reader=member('reader');
 await allow('member reads own private record',()=>getDoc(doc(a,'membersPrivate','member-a')));
 await deny('member cannot read another private record',()=>getDoc(doc(a,'membersPrivate','member-b')));
 await deny('member cannot list private profiles',()=>getDocs(collection(a,'membersPrivate')));
 await deny('member cannot overwrite own official private record',()=>updateDoc(doc(a,'membersPrivate','member-a'),{name:'Changed'}));
 await allow('authorized membership reader can get other member',()=>getDoc(doc(reader,'membersPrivate','member-b')));
 await allow('authorized membership reader can list private profiles',()=>getDocs(collection(reader,'membersPrivate')));
 await deny('membership reader cannot edit official records',()=>updateDoc(doc(reader,'membersPrivate','member-a'),{name:'Changed'}));
 await allow('active member lists curated directory',()=>getDocs(collection(a,'membersDirectory')));
 await deny('member cannot inject private information into directory',()=>updateDoc(doc(a,'membersDirectory','member-a'),{privateField:'bad'}));
 await allow('member reads another uploaded bike',()=>getDoc(doc(a,'vehicles','bike-b')));
 await allow('member lists club garage',()=>getDocs(collection(a,'vehicles')));
 await deny('non-member membership reader has no garage permission',()=>getDocs(collection(reader,'vehicles')));
 await allow('owner creates own motorcycle',()=>setDoc(doc(a,'vehicles','new-a'),freshBike('member-a')));
 await deny('member cannot create motorcycle for another',()=>setDoc(doc(a,'vehicles','fake-b'),freshBike('member-b')));
 await deny('member cannot create a private bike visibility field',()=>setDoc(doc(a,'vehicles','private-a'),freshBike('member-a',{private:true})));
 await deny('member cannot expose a VIN in shared projection',()=>setDoc(doc(a,'vehicles','vin-a'),freshBike('member-a',{vin:'SYNTHETIC'})));
 await deny('member cannot change bike owner',()=>updateDoc(doc(a,'vehicles','bike-a'),{ownerId:'member-b',updatedAt:serverTimestamp()}));
 await deny('member cannot change creation timestamp',()=>updateDoc(doc(a,'vehicles','bike-a'),{createdAt:serverTimestamp(),updatedAt:serverTimestamp()}));
 await deny('member cannot insert invalid year',()=>updateDoc(doc(a,'vehicles','bike-a'),{year:42,updatedAt:serverTimestamp()}));
 await deny('member cannot insert invalid make',()=>updateDoc(doc(a,'vehicles','bike-a'),{make:'',updatedAt:serverTimestamp()}));
 await allow('owner edits own bike',()=>updateDoc(doc(a,'vehicles','bike-a'),{nickname:'New nickname',updatedAt:serverTimestamp()}));
 await deny('member cannot edit another bike',()=>updateDoc(doc(a,'vehicles','bike-b'),{color:'Blue',updatedAt:serverTimestamp()}));
 await deny('member cannot delete another bike',()=>deleteDoc(doc(a,'vehicles','bike-b')));
 await allow('owner removes their own bike',()=>deleteDoc(doc(b,'vehicles','bike-b')));
 await deny('unauthenticated profile access',()=>getDoc(doc(unauth,'membersPrivate','member-a')));
 await deny('unauthenticated garage access',()=>getDocs(collection(unauth,'vehicles')));
 await deny('unverified email cannot read own record',()=>getDoc(doc(member('alice',false),'membersPrivate','member-a')));
 for(const uid of ['unknown','suspended','expired','prospect','malformed','noRole','revokedRole']){
  await deny(uid+' cannot read directory',()=>getDocs(collection(member(uid),'membersDirectory')));
  await deny(uid+' cannot read garage',()=>getDocs(collection(member(uid),'vehicles')));
 }
 await deny('client-provided admin claim does not grant membership access',()=>getDoc(doc(member('unknown',true,{admin:true}),'membersPrivate','member-a')));
 await deny('own grant is not client-editable',()=>updateDoc(doc(a,'accessGrants','alice'),{permissions:{membershipRead:true}}));
 await deny('own grant is not exposed',()=>getDoc(doc(a,'accessGrants','alice')));
 await deny('member cannot read finance',()=>getDoc(doc(a,'financeTransactions','test')));
 await deny('membership reader cannot read finance',()=>getDoc(doc(reader,'financeTransactions','test')));
 await deny('membership reader cannot read audit',()=>getDoc(doc(reader,'auditEvents','test')));
 await deny('unspecified training data denied',()=>getDoc(doc(a,'trainingEnrollments','test')));
 await deny('unspecified subcollection denied',()=>setDoc(doc(a,'vehicles','new-a','secret','test'),{bad:true}));
 console.log(passed+' OneRoad synthetic permission checks passed.');
} finally { await env.cleanup(); }
