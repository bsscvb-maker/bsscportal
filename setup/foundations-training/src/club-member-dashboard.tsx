import React,{useEffect,useState} from 'react';
import {memberRpc} from './member-session';
import './club-member-dashboard.css';
const root='https://boneshakerssocialclub.org';
const training='https://bsscvb-maker.github.io/bsscportal/training/';
type ClubResource={title:string;description:string;url:string;category?:'document'|'form'};
type ClubNotice={message:string};
type Profile={firstName?:string;lastName?:string;membershipType?:string;dues?:string;year?:string};
const links=[{symbol:'▶',title:'Foundations training',description:'Progress, modules and certificates',url:training},{symbol:'▦',title:'Rides & events',description:'Club calendar and upcoming events',url:root+'/events.html'},{symbol:'✓',title:'Code of conduct',description:'Club standards and responsibilities',url:root+'/code-of-conduct.html'},{symbol:'≡',title:'Forms & requests',description:'Club forms and service requests',url:root+'/forms.html'}];
export default function ClubMemberDashboard({loadSession=()=>memberRpc('clubMemberDashboardSession'),sessionSnapshot,standalone=false}:{loadSession?:()=>Promise<any>;sessionSnapshot?:any;standalone?:boolean}={}){
 const [legacyAccess,setAccess]=useState<'checking'|'member'|'denied'>('checking');
 const [legacyProfile,setProfile]=useState<Profile|null>(null);
 const [legacyResources,setResources]=useState<ClubResource[]>([]);
 const [legacyAnnouncements,setAnnouncements]=useState<ClubNotice[]>([]);
 useEffect(()=>{if(sessionSnapshot!==undefined)return;let cancelled=false;loadSession().then(d=>{if(!cancelled){setAccess(d?.role==='member'?'member':'denied');if(d?.role==='member'){if(d.profile)setProfile(d.profile);setResources(Array.isArray(d.resources)?d.resources:[]);setAnnouncements(Array.isArray(d.announcements)?d.announcements:[])}}}).catch(()=>{if(!cancelled)setAccess('denied')});return()=>{cancelled=true}},[]);
 // The standalone service supplies the latest verified snapshot on each
 // recheck. The existing training/pilot path retains its original RPC.
 const controlled=sessionSnapshot!==undefined;
 const access=controlled?(sessionSnapshot?.role==='member'?'member':'denied'):legacyAccess;
 const profile=controlled?(sessionSnapshot?.profile||null):legacyProfile;
 const resources:ClubResource[]=controlled?(Array.isArray(sessionSnapshot?.resources)?sessionSnapshot.resources:[]):legacyResources;
 const announcements:ClubNotice[]=controlled?(Array.isArray(sessionSnapshot?.announcements)?sessionSnapshot.announcements:[]):legacyAnnouncements;
 if(access!=='member')return <main className="club-dashboard"><section className="club-dash-error"><h1>{access==='checking'?'Verifying your membership…':'Member dashboard access is unavailable'}</h1><p>{access==='checking'?'Please wait a moment.':'The dashboard is limited to verified active members. You can still use your existing training account or contact the club for help.'}</p>{access==='denied'&&<><a className="club-action" href={training} target="_top">Open training</a><p><a className="club-dash-link" href={root+'/members.html'} target="_top">Return to member sign-in</a></p></>}</section></main>;
 const approvedDocs=resources.filter(r=>(r.category==='document'||!r.category)&&/^https:\/\/(?:drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{10,}\/(?:view|preview)|docs\.google\.com\/document\/d\/[A-Za-z0-9_-]{10,}\/(?:view|preview))$/.test(r.url));
 const approvedForms=standalone?resources.filter(r=>r.category==='form'&&/^https:\/\/(?:docs\.google\.com\/forms\/d\/(?:e\/)?[A-Za-z0-9_-]{10,}\/viewform|script\.google\.com\/(?:a\/macros\/boneshakerssocialclub\.com\/s|macros\/s)\/[A-Za-z0-9_-]{20,}\/exec)$/.test(r.url)):[];
 const hour=Number(new Intl.DateTimeFormat('en-US',{timeZone:'America/New_York',hour:'numeric',hourCycle:'h23'}).format(new Date()));
 const greeting=hour<12?'Good morning':hour<18?'Good afternoon':'Good evening';
 const resourceTiles=(items:ClubResource[])=> <div className="club-tiles">{items.map(r=><a key={r.title} href={r.url} className="club-tile" target="_blank" rel="noopener noreferrer"><span className="club-tile-icon" aria-hidden="true">{r.category==='form'?'↗':'≡'}</span><div className="club-tile-copy"><h3>{r.title}</h3><p>{r.description}</p></div><span className="club-chevron" aria-hidden="true">›</span></a>)}</div>;
 const displayName=[profile?.firstName,profile?.lastName].filter(Boolean).join(' ');
 return <main className="club-dashboard"><div className="club-dashboard-inner"><header className="club-dash-header"><div className="club-dash-brand"><img src={root+'/apple-touch-icon.png'} alt=""/><span>BoneShakers Social Club</span></div><a className="club-dash-link" href={root} target="_top">Public website</a></header>
 <section className="club-hero"><img src={root+'/assets/public-media/44df7a9e27d71359778c66db.jpg'} alt="BoneShakers riders together on the road"/><div className="club-welcome"><span className="club-account-status">● Active membership verified</span><h1>{profile?.firstName?(standalone?greeting:'Welcome')+', '+profile.firstName+'.':'Welcome back.'}</h1><p>Brotherhood. Sisterhood. Service.</p></div></section>
 <section className="club-summary" aria-label="Membership overview"><div className="club-stat"><span>Membership</span><strong className="club-good">Active</strong></div><div className="club-stat"><span>Membership type</span><strong>{profile?.membershipType||'Not available'}</strong></div><div className="club-stat"><span>{profile?.year?profile.year+' dues':'Annual dues'}</span><strong className={profile?.dues==='Paid'?'club-good':''}>{profile?.dues||'Not available'}</strong></div></section>
 <h2 className="club-section-title">Quick access</h2><div className="club-tiles">{links.map(t=><a key={t.title} className="club-tile" href={t.url} target="_top"><span className="club-tile-icon" aria-hidden="true">{t.symbol}</span><div className="club-tile-copy"><h3>{t.title}</h3><p>{t.description}</p></div><span className="club-chevron" aria-hidden="true">›</span></a>)}</div>
 <section className="club-panel"><h2>My membership</h2><dl className="club-profile-grid"><div><dt>Name</dt><dd>{displayName||'Not available'}</dd></div><div><dt>Status</dt><dd>Active</dd></div><div><dt>Membership type</dt><dd>{profile?.membershipType||'Not available'}</dd></div><div><dt>{profile?.year?profile.year+' dues status':'Dues status'}</dt><dd>{profile?.dues||'Not available'}</dd></div></dl><p className="club-note">The club roster is the source for this information; <a href={root+'/contact.html'} target="_top">contact the club</a> for corrections. Dues status is not a payment receipt.</p></section>
 <section className="club-panel"><h2>Club announcements</h2>{announcements.length?announcements.map((a,i)=><p className="club-note" key={i}>{a.message}</p>):<p className="club-note">No member announcements posted.</p>}<p className="club-note"><a href={root+'/events.html'} target="_top">View club calendar and meeting information</a></p></section>
 <section className="club-panel"><h2>Club documents</h2>{approvedDocs.length?resourceTiles(approvedDocs):<p className="club-note">No private club documents have been enabled yet.</p>}<p className="club-note">Documents retain their existing access permissions.</p></section>
 {standalone&&<section className="club-panel"><h2>Member forms &amp; requests</h2>{approvedForms.length?resourceTiles(approvedForms):<p className="club-note">No internal forms have been enabled yet.</p>}<p className="club-note">Forms retain their own access and submission controls.</p></section>}
 <footer className="club-dash-footer"><span>BoneShakers Social Club · Virginia Beach, VA</span><a className="club-dash-link" href={root+'/contact.html'} target="_top">Need help?</a></footer></div></main>
}
