import React,{useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import ClubMemberDashboard from '../src/club-member-dashboard';
import {createPortalSignIn} from './portal-signin.mjs';
import '../src/style.css';
const config=(window as any).BSSC_STANDALONE_PORTAL_CONFIG||{};
const client=createPortalSignIn({
 apiKey:config.apiKey, fetcher:window.fetch.bind(window),
 authorize:(payload:any)=>new Promise((resolve,reject)=>{
  const runner=(window as any).google?.script?.run;
  if(!runner){reject(Error('Portal service unavailable'));return;}
  runner.withSuccessHandler(resolve).withFailureHandler(reject).portalMemberDashboardSession(payload);
 })
});
function StandalonePortal(){
 const [signedIn,setSignedIn]=useState(false),[email,setEmail]=useState(''),[password,setPassword]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState('');
 useEffect(()=>{if(!signedIn)return;let active=true;const verify=()=>{client.loadSession().catch(()=>{if(active){setSignedIn(false);setError('Your session is no longer available. Sign in again.')}})};const timer=window.setInterval(verify,60000);window.addEventListener('focus',verify);return()=>{active=false;window.clearInterval(timer);window.removeEventListener('focus',verify)}},[signedIn]);
 async function submit(event:any){
  event.preventDefault();setBusy(true);setError('');
  try{const result=await client.signIn(email,password);if(result?.pilotIdentityVerified===true){setError('Pilot identity verified. Dashboard access is still closed.');return;}setSignedIn(true);}
  catch(e:any){setError(e.message);}
  finally{setPassword('');setBusy(false);}
 }
 if(signedIn)return <><div className="member-session"><span>Members Only</span><button onClick={()=>{client.signOut();setSignedIn(false);setError('');setPassword('')}}>Sign out</button></div><ClubMemberDashboard loadSession={client.loadSession}/></>;
 return <main className="loading sign-in-page"><img src="https://boneshakerssocialclub.org/apple-touch-icon.png" alt="BoneShakers Social Club"/><p className="eyebrow">BSSC MEMBERS ONLY</p><h1>Welcome to BSSC Members.</h1><p className="sign-in-help">Sign in with your roster email and your existing BSSC account password.</p>{error&&<p role="alert" className="account-notice">{error}</p>}<form onSubmit={submit}><label className="member-label">Email address<input type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)} disabled={busy} required/></label><label className="member-label">Password<input type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)} disabled={busy} required/></label><button className="primary" disabled={busy}>{busy?'Verifying membership…':'Sign in'}</button></form><a className="sign-in-back" href="https://boneshakerssocialclub.org/contact.html" target="_top">Need account help? Contact the club.</a><a className="sign-in-back" href="https://boneshakerssocialclub.org/" target="_top">Public website</a></main>
}
createRoot(document.getElementById('root')!).render(<StandalonePortal/>);
