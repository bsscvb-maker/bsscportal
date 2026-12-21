/* Presentation only. Never grants access or persists identity. */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.BSSCAdminGreeting=api;
})(typeof globalThis==='object'?globalThis:this,function(){
 'use strict';
 const email=value=>typeof value==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())?value.trim().toLowerCase():'';
 const name=value=>{const n=typeof value==='string'?value.normalize('NFC').trim():'';return n.length<=45&&/^[\p{L}\p{M}][\p{L}\p{M}'’ .-]*$/u.test(n)?n:'';};
 const normalizeHeader=value=>String(value??'').trim().toLowerCase().replace(/\s+/g,' ');
 function firstNameFromRoster(rows,verifiedEmail){
  const address=email(verifiedEmail);
  if(!address||!Array.isArray(rows)||!Array.isArray(rows[0]))return '';
  const headers=rows[0].map(normalizeHeader);
  const emailColumns=headers.map((h,i)=>h==='email'?i:-1).filter(i=>i>=0);
  const firstColumns=headers.map((h,i)=>h==='first name'?i:-1).filter(i=>i>=0);
  if(emailColumns.length!==1||firstColumns.length!==1)return '';
  const matches=rows.slice(1).filter(row=>Array.isArray(row)&&email(row[emailColumns[0]])===address);
  return matches.length===1?name(matches[0][firstColumns[0]]):'';
 }
 function greetingAt(date,firstName){
  const person=name(firstName);
  if(!person)return {personalized:false,greeting:'Club Command Center'};
  const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',hourCycle:'h23'}).format(date));
  const prefix=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
  return {personalized:true,greeting:prefix+', '+person+'.'};
 }
 function createGreetingController({getToken,resolveEmail,render,now=()=>new Date()}){
  let revision=0;
  const reset=()=>{revision++;render(greetingAt(now(),''));};
  async function update(rows,token){
   if(!token||getToken()!==token)return;
   const version=++revision;
   let address='';try{address=await resolveEmail();}catch(_){}
   if(version!==revision||!getToken()||getToken()!==token)return;
   render(greetingAt(now(),firstNameFromRoster(rows,address)));
  }
  return {reset,update};
 }
 return Object.freeze({firstNameFromRoster,greetingAt,createGreetingController});
});
