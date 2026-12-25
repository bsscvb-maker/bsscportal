const HEADER=['Task ID','Module','Milestone','Status','Evidence / current state','Next action','Updated UTC'];
const STATES=['Complete','Action required','In progress','Not started','Planned','Hold'];
const COLORS={'Complete':'verified','Action required':'yellow','In progress':'underway','Not started':'unknown','Planned':'unknown','Hold':'red'};
export function parseMigrationTracker(raw){
  if(!Array.isArray(raw)||JSON.stringify(raw[0])!==JSON.stringify(HEADER)||raw.length>98)throw Error('Tracker schema unavailable');
  const ids=new Set(),rows=[];
  for(const row of raw.slice(1)){
    if(Array.isArray(row)&&row.every(v=>v===''||v==null))continue;
    if(!Array.isArray(row)||row.length!==7||row.some(v=>typeof v!=='string'||!v.trim()||v.length>1000))throw Error('Incomplete migration milestone');
    const [id,module,milestone,status,evidence,next,updated]=row;
    if(!/^[a-z0-9-]{3,80}$/.test(id)||ids.has(id)||!STATES.includes(status)||!Number.isFinite(Date.parse(updated)))throw Error('Invalid or duplicate migration milestone');
    ids.add(id);rows.push({id,module,milestone,status,evidence,next,updated});
  }
  if(!rows.length)throw Error('No migration milestones');
  return rows;
}
export function summarizeMigrationTracker(rows){
  const counts=Object.fromEntries(STATES.map(s=>[s,0]));
  for(const r of rows)counts[r.status]++;
  const work=rows.find(r=>r.status==='In progress'&&r.module!=='Foundation')||null;
  const action=rows.find(r=>r.status==='Action required')||work||rows.find(r=>r.status==='In progress')||rows.find(r=>r.status==='Hold')||rows.find(r=>r.status==='Not started'||r.status==='Planned')||null;
  return {total:rows.length,counts,action,work,updated:rows.reduce((a,r)=>Date.parse(r.updated)>Date.parse(a)?r.updated:a,rows[0].updated)};
}
const el=(p,t,txt='',cls='')=>{const n=document.createElement(t);if(txt)n.textContent=txt;if(cls)n.className=cls;p.append(n);return n;};
const when=v=>new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/New_York'}).format(new Date(v))+' ET';
export function mountMigrationTracker(host,config){
  let disposed=false,loading=false,rows=[],filter='All',interval=null;
  const authorized=()=>!disposed&&host.isConnected&&config.authorized()===true;
  const heading=el(host,'div','','or-row');el(heading,'h2','Live migration tracker');el(heading,'span','Private · updated from workbook','or-status verified');
  el(host,'p','The club’s migration milestones, evidence, and next actions. Status changes are recorded in the private tracker after verification.','or-muted or-description');
  const status=el(host,'p','Loading current migration status…','or-muted');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const summary=el(host,'div','','or-grid');
  const next=el(host,'div','','or-panel');
  const actions=el(host,'div','','or-actions');
  const label=el(actions,'label','Show milestones');
  const select=el(label,'select');select.setAttribute('aria-label','Filter migration milestones');for(const s of ['All',...STATES]){const o=el(select,'option',s);o.value=s;}
  const refresh=el(actions,'button','Refresh tracker','or-secondary');refresh.type='button';
  if(config.link){const link=el(actions,'a','Open private tracker sheet','or-native-link');link.href=config.link;link.target='_blank';link.rel='noopener noreferrer';}
  const list=el(host,'div','','or-stages');
  function renderRows(){
    if(!authorized())return;
    list.replaceChildren();
    for(const r of rows.filter(r=>filter==='All'||r.status===filter)){
      const entry=el(list,'article','','or-stage');
      el(entry,'span',r.status,'or-status '+COLORS[r.status]);
      const body=el(entry,'div');el(body,'h3',r.module+' — '+r.milestone);el(body,'p',r.evidence,'or-muted or-description');el(body,'p','Next: '+r.next,'or-description');el(body,'p','Updated '+when(r.updated),'or-muted');
    }
    if(!list.children.length)el(list,'p','No milestones in this status.','or-muted');
  }
  function render(){
    const s=summarizeMigrationTracker(rows);summary.replaceChildren();next.replaceChildren();
    for(const [title,num] of [['Completed milestones',s.counts.Complete],['Action required',s.counts['Action required']],['In progress',s.counts['In progress']],['Hold',s.counts.Hold],['Planned / not started',s.counts.Planned+s.counts['Not started']]]){
      const c=el(summary,'div','','or-panel');el(c,'div',title,'or-muted');el(c,'strong',String(num),'or-value');
    }
    el(next,'h3',s.action?'Next action':'All recorded milestones complete');
    if(s.action){el(next,'p',s.action.module+' — '+s.action.milestone);el(next,'p',s.action.next,'or-muted or-description');}
    if(s.work&&s.work.id!==s.action?.id){el(next,'h3','Next module in progress','or-description');el(next,'p',s.work.module+': '+s.work.next,'or-muted');}
    status.className='or-muted';status.textContent='Private tracker connected · last recorded update '+when(s.updated)+' · refreshes every minute while open.';
    renderRows();
  }
  function close(){if(disposed)return;disposed=true;clearInterval(interval);observer.disconnect();rows=[];host.replaceChildren();}
  const observer=new MutationObserver(()=>{if(!authorized())close();});
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  async function load(){
    if(!authorized()){close();return;}if(loading)return;
    loading=true;refresh.disabled=true;
    try{const incoming=parseMigrationTracker(await config.read());if(!authorized())return;rows=incoming;render();}
    catch{if(authorized()){status.className='or-notice red';status.textContent='Private tracker unavailable. '+(rows.length?'Showing the last verified workbook snapshot; refresh before acting.':'No current status is verified.');}}
    finally{loading=false;if(authorized())refresh.disabled=false;}
  }
  select.onchange=()=>{filter=select.value;renderRows();};
  refresh.onclick=()=>void load();void load();
  interval=setInterval(()=>void load(),60000);
  return close;
}
