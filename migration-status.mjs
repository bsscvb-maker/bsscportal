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
export function summarizeModules(rows){
  const modules=new Map();
  for(const row of rows){if(!modules.has(row.module))modules.set(row.module,[]);modules.get(row.module).push(row);}
  return [...modules].map(([module,items])=>{
    const completed=items.filter(r=>r.status==='Complete').length;
    const status=completed===items.length?'Complete':['Action required','Hold','In progress','Planned','Not started'].find(status=>items.some(r=>r.status===status))||'Not started';
    return {module,completed,total:items.length,status};
  });
}
const el=(p,t,txt='',cls='')=>{const n=document.createElement(t);if(txt)n.textContent=txt;if(cls)n.className=cls;p.append(n);return n;};
const when=v=>new Intl.DateTimeFormat('en-US',{dateStyle:'medium',timeStyle:'short',timeZone:'America/New_York'}).format(new Date(v))+' ET';
export function mountMigrationTracker(host,config){
  let disposed=false,loading=false,rows=[],filter='All',interval=null;
  const authorized=()=>!disposed&&host.isConnected&&config.authorized()===true;
  const heading=el(host,'div','','or-row');el(heading,'h2','Migration progress');
  const refresh=el(heading,'button','Refresh','or-secondary');refresh.type='button';refresh.setAttribute('aria-label','Refresh migration tracker');
  const summary=el(host,'div','','or-kpis');
  const next=el(host,'div','','or-next-grid');
  const status=el(host,'p','Loading tracker…','or-muted or-compact-status');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const modules=el(host,'details','','or-details');el(modules,'summary','Module status');
  const moduleList=el(modules,'div');
  const details=el(modules,'details','','or-details');el(details,'summary','Detailed milestones & evidence');
  const actions=el(details,'div','','or-actions');
  const label=el(actions,'label','Filter');
  const select=el(label,'select');select.setAttribute('aria-label','Filter migration milestones');for(const s of ['All',...STATES]){const o=el(select,'option',s);o.value=s;}
  if(config.link){const link=el(actions,'a','Open tracker sheet','or-native-link');link.href=config.link;link.target='_blank';link.rel='noopener noreferrer';}
  const list=el(details,'div','','or-stages');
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
    const s=summarizeMigrationTracker(rows);summary.replaceChildren();next.replaceChildren();moduleList.replaceChildren();
    for(const [title,num,color] of [['Complete',s.counts.Complete+'/'+s.total,'verified'],['Action needed',s.counts['Action required'],'yellow'],['In progress',s.counts['In progress'],'underway'],['On hold',s.counts.Hold,'red'],['Waiting',s.counts.Planned+s.counts['Not started'],'unknown']]){
      const c=el(summary,'div','','or-kpi');el(c,'strong',String(num));el(c,'span',title,'or-status '+color);
    }
    const action=el(next,'div','','or-next');el(action,'span',s.action?'Next action':'All recorded milestones complete','or-muted');
    if(s.action){
      el(action,'h3',s.action.module+' — '+s.action.milestone);
      el(action,'p',s.action.next,'or-muted');
      if(s.action.id==='bike-live-check'||s.action.id==='events-preview'){
        const go=el(action,'button','Go to comparison');go.type='button';
        go.onclick=()=>{const preview=host.closest('.oneroad')?.querySelector(s.action.id==='events-preview'?'#oneroad-events-preview':'#oneroad-bike-preview');if(preview){preview.scrollIntoView({block:'start'});preview.querySelector('input[type=password]')?.focus({preventScroll:true});}};
      }
    }
    if(s.work&&s.work.id!==s.action?.id){
      const work=el(next,'div','','or-next');el(work,'span','Next module','or-muted');
      el(work,'h3',s.work.module);el(work,'p',s.work.milestone,'or-muted');
    }
    for(const m of summarizeModules(rows)){
      const line=el(moduleList,'div','','or-module-row');el(line,'strong',m.module);el(line,'span',m.completed+'/'+m.total+' milestones','or-muted');el(line,'span',m.status,'or-status '+COLORS[m.status]);
    }
    status.className='or-muted or-compact-status';status.textContent='Tracker updated '+when(s.updated)+' · refreshes every minute';
    if(details.open)renderRows();
  }
  function close(){if(disposed)return;disposed=true;clearInterval(interval);observer.disconnect();rows=[];host.replaceChildren();}
  const observer=new MutationObserver(()=>{if(!authorized())close();});
  observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class']});
  async function load(){
    if(!authorized()){close();return;}if(loading)return;
    loading=true;refresh.disabled=true;
    try{const incoming=parseMigrationTracker(await config.read());if(!authorized())return;rows=incoming;render();}
    catch{if(authorized()){status.className='or-notice red';status.textContent=rows.length?'Tracker unavailable — last verified snapshot.':'Tracker unavailable — status unknown.';}}
    finally{loading=false;if(authorized())refresh.disabled=false;}
  }
  select.onchange=()=>{filter=select.value;renderRows();};
  details.addEventListener('toggle',()=>{if(details.open)renderRows();});
  refresh.onclick=()=>void load();void load();
  interval=setInterval(()=>void load(),60000);
  return close;
}
