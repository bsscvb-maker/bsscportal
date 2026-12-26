import React,{useEffect,useMemo,useRef,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {mountMemberHome} from './member-home.mjs';
import './member-home.css';
import {createPortalSignIn} from './portal-signin.mjs';
import {createPortalSessionState} from './portal-session-state.mjs';
import '../src/style.css';
import './portal-member-theme.css';
const config=(window as any).BSSC_STANDALONE_PORTAL_CONFIG||{};
function callPortal(name:string,payload:any):Promise<any>{
 return new Promise((resolve,reject)=>{
  const runner=(window as any).google?.script?.run;
  if(!runner){reject(Error('Portal service unavailable'));return;}
  const rpc=runner.withSuccessHandler(resolve).withFailureHandler(reject);
  if(name==='session')rpc.portalMemberDashboardSession(payload);
  else if(name==='recovery')rpc.portalMemberRequestRecovery(payload);
  else if(name==='profile')rpc.portalMemberSubmitProfileRequest(payload);
  else reject(Error('Unsupported request'));
 });
}
const client=createPortalSignIn({apiKey:config.apiKey,fetcher:window.fetch.bind(window),authorize:(payload:any)=>callPortal('session',payload),submitProfile:(payload:any)=>callPortal('profile',payload)});
function MemberHome({session,onSignOut}:{session:any;onSignOut:()=>void}){
 const host=useRef<HTMLDivElement>(null),controller=useRef<any>(null),signOut=useRef(onSignOut);
 signOut.current=onSignOut;
 useEffect(()=>{controller.current=mountMemberHome(host.current!,session,{onSignOut:()=>signOut.current(),onRequest:changes=>client.requestProfileChanges(changes)});return()=>controller.current?.destroy();},[]);
 useEffect(()=>{controller.current?.update(session)},[session]);
 return <div ref={host}/>;
}
function StandalonePortal(){
 const [session,setSession]=useState<any>(null),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[showPassword,setShowPassword]=useState(false),[busy,setBusy]=useState(false),[error,setError]=useState(''),[recovering,setRecovering]=useState(false),[notice,setNotice]=useState('');
 const submitGeneration=useRef(0);
 const lifecycle=useMemo(()=>createPortalSessionState({client,onSnapshot:setSession,onDenied:()=>setError('Your session is no longer available. Sign in again.')}),[]);
 const signedIn=session?.role==='member';
 useEffect(()=>{
  if(!signedIn)return;
  const verify=()=>{void lifecycle.recheck()};
  const visibility=()=>{if(document.visibilityState==='visible')verify()};
  const timer=window.setInterval(verify,60000);
  window.addEventListener('focus',verify);document.addEventListener('visibilitychange',visibility);
  return()=>{window.clearInterval(timer);window.removeEventListener('focus',verify);document.removeEventListener('visibilitychange',visibility)};
 },[signedIn,lifecycle]);
 useEffect(()=>{
  const clear=()=>{submitGeneration.current++;lifecycle.clear();setEmail('');setPassword('');setShowPassword(false);setBusy(false);setNotice('');setRecovering(false)};
  // The browser back/forward cache must not restore an old private snapshot.
  const restored=(e:PageTransitionEvent)=>{if(e.persisted)clear()};
  window.addEventListener('pagehide',clear);window.addEventListener('pageshow',restored);
  return()=>{window.removeEventListener('pagehide',clear);window.removeEventListener('pageshow',restored)};
 },[lifecycle]);
 async function submit(event:any){
  event.preventDefault();if(busy)return;const attempt=++submitGeneration.current;setBusy(true);setError('');setNotice('');
  try{
   if(recovering){
    if(config.recoveryEnabled!==true)return;
    // No account-existence information or provider errors exposed in UI.
    try{await callPortal('recovery',{email:email.trim()})}catch(_){}
    if(attempt===submitGeneration.current)setNotice('If your account is eligible, follow the password reset instructions sent to your email. Otherwise, contact the club.');
    return;
   }
   const result=await client.signIn(email,password);
   if(attempt!==submitGeneration.current)return;
   if(result?.pilotIdentityVerified===true){setError('Pilot identity verified. Dashboard access is still closed.');return;}
   lifecycle.begin(result);
  } catch(e:any){if(attempt===submitGeneration.current)setError(e.message)}
  finally{if(attempt===submitGeneration.current){setPassword('');setShowPassword(false);setBusy(false)}}
 }
 function leave(){submitGeneration.current++;lifecycle.clear();setEmail('');setPassword('');setShowPassword(false);setError('');setNotice('');setBusy(false)}
 if(signedIn)return <MemberHome session={session} onSignOut={leave}/>;
 return <div className="portal-login-bg"><main className="loading sign-in-page portal-member-signin"><div className="portal-brand-logos"><img src="https://boneshakerssocialclub.org/assets/public-media/8d4694992a84c49f04a6daa2.png" alt="BoneShakers Social Club"/><img src="https://boneshakerssocialclub.org/assets/bft-pocket-artwork.webp" alt="Bikes for Tykes"/></div><p className="eyebrow">MEMBERS ONLY</p><h1>{recovering?'Recover your account':'Welcome, BoneShaker.'}</h1><p className="sign-in-help">{recovering?'Enter your roster email. Your existing BSSC password is shared with Foundations; a completed reset changes it for both.':'Sign in to your club member account using your roster email and existing password.'}</p>{error&&<p role="alert" className="account-notice">{error}</p>}{notice&&<p role="status" className="account-notice">{notice}</p>}<form onSubmit={submit}><label className="member-label">Email address<input type="email" inputMode="email" autoCapitalize="none" spellCheck={false} autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy} required/></label>{!recovering&&<div className="member-label"><label htmlFor="portal-password">Password</label><span className="portal-password-row"><input id="portal-password" type={showPassword?'text':'password'} autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy} required/><button type="button" className="portal-password-toggle" aria-label={showPassword?'Hide password':'Show password'} aria-controls="portal-password" aria-pressed={showPassword} disabled={busy} onClick={()=>setShowPassword(v=>!v)}>{showPassword?'Hide':'Show'}</button></span></div>}<button className="primary" disabled={busy}>{busy?(recovering?'Requesting…':'Verifying membership…'):(recovering?'Request reset instructions':'Sign in')}</button></form>{config.recoveryEnabled===true&&<button type="button" className="sign-in-back" disabled={busy} onClick={()=>{setPassword('');setShowPassword(false);setError('');setNotice('');setRecovering(!recovering)}}>{recovering?'Back to sign in':'Forgot your password?'}</button>}<a className="sign-in-back" href="https://boneshakerssocialclub.org/contact.html" target="_top">Need account help? Contact the club.</a><a className="sign-in-back" href="https://boneshakerssocialclub.org/" target="_top">Public website</a></main></div>
}
createRoot(document.getElementById('root')!).render(<StandalonePortal/>);


