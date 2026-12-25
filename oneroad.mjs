// BSSC OneRoad: read-only migration planning. No network requests, credentials or data writes.
export const METRICS = Object.freeze([
  {id:'reads',label:'Document reads',limit:50000,period:'daily',unit:'',integer:true},
  {id:'writes',label:'Document writes',limit:20000,period:'daily',unit:'',integer:true},
  {id:'deletes',label:'Document deletes',limit:20000,period:'daily',unit:'',integer:true},
  {id:'storage',label:'Database storage',limit:1,period:'persistent',unit:' GiB',integer:false},
  {id:'egress',label:'Outbound data transfer',limit:10,period:'monthly',unit:' GiB',integer:false}
]);
export const CAUTION = .60, HOLD = .80, MAX_AGE_MS = 15*60*1000;
const moneyless = new Intl.NumberFormat('en-US',{maximumFractionDigits:4});
const fmt = (v,m) => moneyless.format(v)+m.unit;
const pacific = new Intl.DateTimeFormat('en-CA',{timeZone:'America/Los_Angeles',year:'numeric',month:'2-digit',day:'2-digit'});
function periodKey(date,period) {
  const p=Object.fromEntries(pacific.formatToParts(date).map(({type,value})=>[type,value]));
  return period==='daily'?p.year+'-'+p.month+'-'+p.day:period==='monthly'?p.year+'-'+p.month:'persistent';
}
export function parseMetric(value,metric) {
  if (typeof value==='string' && !/^(?:\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())) return null;
  if (typeof value!=='string' && typeof value!=='number') return null;
  const n=Number(value);
  return Number.isFinite(n)&&n>=0&&(!metric.integer||Number.isSafeInteger(n))?n:null;
}
export function level(value,limit) {
  if (!Number.isFinite(value)||value<0) return 'unknown';
  const ratio=value/limit;
  return ratio>=HOLD-1e-12?'red':ratio>=CAUTION-1e-12?'yellow':'green';
}
export function snapshotFresh(snapshot,now=Date.now()) {
  if (!snapshot || !Number.isFinite(snapshot.at) || now<snapshot.at || now-snapshot.at>MAX_AGE_MS) return false;
  return METRICS.every(m=>parseMetric(snapshot.values?.[m.id],m)!==null &&
    periodKey(new Date(snapshot.at),m.period)===periodKey(new Date(now),m.period));
}
export function assess(snapshot,plan,now=Date.now()) {
  const fresh=snapshotFresh(snapshot,now);
  const rows=METRICS.map(metric=>{
    const used=parseMetric(snapshot?.values?.[metric.id],metric);
    const added=parseMetric(plan?.[metric.id],metric);
    const projected=fresh&&used!==null&&added!==null?used+added:null;
    return {metric,used,added,projected,level:fresh?level(used,metric.limit):'unknown',projectedLevel:level(projected,metric.limit)};
  });
  if(!snapshot) return {status:'blocked',reason:'No observed usage. Do not start a migration batch.',rows};
  if(!fresh) return {status:'blocked',reason:'Snapshot missing, stale or from an expired quota period. Refresh from the console.',rows};
  if(rows.some(r=>r.added===null)) return {status:'blocked',reason:'Enter an estimate for all five metrics; use an explicit zero if no usage is expected.',rows};
  if(rows.some(r=>r.projectedLevel==='red')) return {status:'hold',reason:'HOLD — at least one projected metric reaches the 80% safety threshold. Reduce the batch or wait for the applicable quota reset.',rows};
  if(!rows.some(r=>r.added>0)) return {status:'blocked',reason:'Enter a positive batch estimate to assess the transfer.',rows};
  if(rows.some(r=>r.projectedLevel==='yellow')) return {status:'caution',reason:'CAUTION — projected usage reaches 60%. Reduce or split the batch and recheck actual usage.',rows};
  return {status:'low',reason:'Within planning headroom. This is an estimate, not transfer authorization; verify live quota and migration gates before proceeding.',rows};
}
const stages=[
  ['verified','Repository and portal inventory','Three source repositories located; existing Management Portal routes mapped.'],
  ['verified','Firebase plan and database readiness','Spark plan verified; Firestore is not provisioned in the existing Members Portal project.'],
  ['underway','Navigation and OneRoad tracker','Grouped navigation and tracker in isolated review; production acceptance remains outstanding.'],
  ['underway','Dependency and data-source review','Core workbook structures verified; one legacy reference unresolved. Classify authoritative and calculated tabs and map Apps Script, authentication, payment and document integrations.'],
  ['pending','Firebase foundation and permissions','Confirm project/location, design schema, test access rules and provision a locked database only after review.'],
  ['pending','Safe copy and reconciliation','Inventory source records, archive original source data, run resumable staged copies and reconcile record counts and critical totals.'],
  ['pending','End-to-end verification','Test role isolation, workflows, payments/sandbox, mobile devices, backups, rollback and quota limits.'],
  ['pending','Hosting cutover and old-site retirement','Verify unified domain, login and data access; switch only after approval and preserve old services and originals until accepted.']
];
const groups=[
  ['Membership','Roster, renewals, dues, attendance, training, member profile and garage; preserve identity and approval boundaries.'],
  ['Finance & Bikes for Tykes','Financial ledgers, reconciliation, donations, budgets and ticket records; reconcile to authoritative source totals.'],
  ['Commerce','Marketplace, merchandise catalog and shipments; preserve checkout, payment and fulfillment routing.'],
  ['Events','Bike Nights, events and volunteers; preserve attendance, assignments and schedules.'],
  ['Club Records & operations','Documents, meeting workflows, sponsorships, inventory and task tracker; retain original Workspace documents and historical archives.'],
  ['Public website and Members Only','Public/protected routes, Firebase Auth, verified roster and official permissions; test independently before domain switch.']
];
function node(tag,cls,txt) {const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function add(parent,tag,cls,txt){const n=node(tag,cls,txt);parent.append(n);return n;}
const CSS = '.oneroad{grid-column:1/-1;min-width:0;color:#f5f5f5;background:#080809;border:1px solid #414146;border-radius:16px;padding:clamp(14px,3vw,26px);font:inherit;line-height:1.5}.oneroad *{box-sizing:border-box}.oneroad h2,.oneroad h3,.oneroad p{margin:0;color:inherit}.oneroad h2{font-size:1.4rem}.oneroad h3{font-size:1.05rem}.oneroad .or-muted{color:#b8b8c1;font-size:.9rem}.oneroad .or-heading{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:start}.oneroad .or-sub{margin-top:4px}.oneroad .or-section{margin-top:25px}.oneroad .or-panel{background:#17171b;border:1px solid #34343b;border-radius:12px;padding:16px;min-width:0}.oneroad .or-notice{margin-top:14px;padding:12px 14px;border-left:4px solid #e9af43;background:#232018;border-radius:6px;color:#f5e1b1;font-weight:650}.oneroad .or-notice.green{border-color:#36b979;background:#10261b;color:#bbefd2}.oneroad .or-notice.red{border-color:#ef676c;background:#301719;color:#ffc6c8}.oneroad .or-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px;margin-top:12px}.oneroad .or-meter{margin:13px 0 7px;height:12px;background:#35353a;border-radius:999px;overflow:hidden}.oneroad .or-meter span{display:block;height:100%;width:0%;background:#87878e;border-radius:999px;transition:width .2s}.oneroad .or-meter.green span{background:#38bd7d}.oneroad .or-meter.yellow span{background:#e8b64d}.oneroad .or-meter.red span{background:#f06c70}.oneroad .or-value{font-size:1.32rem;font-weight:800;font-variant-numeric:tabular-nums}.oneroad .or-status{font-size:.82rem;font-weight:750;border-radius:6px;padding:4px 8px;display:inline-block;white-space:nowrap}.oneroad .or-status.verified,.oneroad .or-status.green{background:#153b28;color:#a3e9c1}.oneroad .or-status.underway,.oneroad .or-status.yellow{background:#3e3217;color:#ffe0a1}.oneroad .or-status.pending,.oneroad .or-status.red{background:#492126;color:#ffc4c6}.oneroad .or-status.unknown{background:#34343a;color:#e6e6ec}.oneroad .or-stages{display:grid;gap:8px;margin-top:12px}.oneroad .or-stage{display:grid;grid-template-columns:112px 1fr;gap:12px;align-items:start;padding:12px;background:#17171b;border:1px solid #34343b;border-radius:10px}.oneroad fieldset{min-width:0;border:1px solid #414146;border-radius:10px;padding:12px;margin:12px 0}.oneroad label{display:grid;gap:5px;font-size:.88rem;font-weight:700}.oneroad input{width:100%;min-width:0;background:#0b0b0e;border:1px solid #777781;border-radius:7px;padding:10px;color:white;font:inherit}.oneroad button{font:inherit;cursor:pointer;min-height:44px;border-radius:8px;border:1px solid #9b3349;color:white;background:#a91d36;padding:8px 14px;font-weight:750}.oneroad button.or-secondary{background:#28282f;border-color:#6c6c76}.oneroad input:focus-visible,.oneroad button:focus-visible,.oneroad a:focus-visible{outline:3px solid #e8b64d;outline-offset:2px}.oneroad .or-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.oneroad a{color:#f2b4be;text-decoration:underline}.oneroad .or-row{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap}.oneroad .or-description{margin-top:6px}.oneroad .or-legend{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.oneroad .or-section>p{margin-top:5px}@media(max-width:520px){.oneroad .or-stage{grid-template-columns:1fr;gap:6px}.oneroad .or-panel{padding:12px}}@media(prefers-reduced-motion:reduce){.oneroad .or-meter span{transition:none}}';
const statusLabel={verified:'Verified',underway:'In progress',pending:'Pending',unknown:'Not connected',green:'Green',yellow:'Caution',red:'Hold'};
let snapshot=null;
let plan=Object.fromEntries(METRICS.map(m=>[m.id,'']));
export function clearSession(){snapshot=null;plan=Object.fromEntries(METRICS.map(m=>[m.id,'']));}
export function render(host) {
  host.replaceChildren();
  const root=add(host,'section','oneroad');root.setAttribute('aria-label','BSSC OneRoad migration tracker');
  const style=add(root,'style');style.textContent=CSS;
  const top=add(root,'div','or-heading');
  const heading=add(top,'div');add(heading,'h2','','One website. One login. One database.');
  add(heading,'p','or-muted or-sub','Migration control center — staging only. No production transfer is enabled.');
  add(top,'span','or-status underway','Review stage');
  const quota=add(root,'section','or-section');add(quota,'h2','','Firebase quota guard');
  add(quota,'p','or-muted','Cloud Firestore Standard free tier • daily limits reset approximately midnight Pacific; storage persists and outbound transfer is monthly.');
  const status=add(quota,'div','or-notice red','No live monitoring connection. Do not start a data transfer.');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const legend=add(quota,'div','or-legend');[['green','Green · below 60%'],['yellow','Yellow · 60–79%'],['red','Red · 80% or more']].forEach(([cls,txt])=>add(legend,'span','or-status '+cls,txt));
  const cards=add(quota,'div','or-grid');
  const stamp=add(quota,'p','or-muted or-description','Usage unknown — no database provisioned at last review.');
  const form=add(quota,'form','or-panel or-section');
  add(form,'h3','','Manual usage and batch estimate');
  add(form,'p','or-muted or-description','Once the database exists, copy current measured usage from Firebase or Cloud Monitoring. This temporary snapshot stays in this page session and expires after 15 minutes. Monitoring metrics can differ from billed operations; include retries and index reads in estimates.');
  const obs=add(form,'fieldset'),obsLegend=add(obs,'legend','','Observed usage (actual console values)');const obsGrid=add(obs,'div','or-grid');const inputs={};
  const planned=add(form,'fieldset');add(planned,'legend','','Estimated additional use (next batch)');const plannedGrid=add(planned,'div','or-grid');const plannedInputs={};
  function input(grid,m,value,prefix){const label=add(grid,'label','',prefix+m.label+m.unit);const i=add(label,'input');i.type='number';i.min='0';i.step=m.integer?'1':'any';i.inputMode=m.integer?'numeric':'decimal';i.placeholder='Not entered';i.value=value??'';return i;}
  for(const m of METRICS){inputs[m.id]=input(obsGrid,m,snapshot?.values?.[m.id],'');plannedInputs[m.id]=input(plannedGrid,m,plan[m.id],'');}
  const tools=add(form,'div','or-actions');const calculate=add(tools,'button','','Assess estimated batch');calculate.type='submit';
  const clear=add(tools,'button','or-secondary','Clear snapshot');clear.type='button';
  const link=add(tools,'a','','Open Firebase console');link.href='https://console.firebase.google.com/';link.target='_blank';link.rel='noopener noreferrer';
  function redraw(){
    const outcome=assess(snapshot,plan);
    const fresh=snapshotFresh(snapshot);
    status.className='or-notice '+(outcome.status==='low'?'green':outcome.status==='caution'?'':'red');
    status.textContent=outcome.reason;
    stamp.textContent=snapshot?'Manual snapshot captured '+new Date(snapshot.at).toLocaleString()+(fresh?' · current estimate only, not live.':' · stale; refresh before assessing.'):'Usage unknown — no live monitoring connection.';
    cards.replaceChildren();
    for(const row of outcome.rows){const {metric:m,used,projected}=row;const card=add(cards,'article','or-panel');
      const h=add(card,'div','or-row');add(h,'h3','',m.label);add(h,'span','or-status '+row.level,statusLabel[row.level]);
      add(card,'div','or-value',fresh&&used!==null?fmt(used,m):'—');
      add(card,'div','or-muted','Limit '+fmt(m.limit,m)+' · '+m.period);
      const meter=add(card,'div','or-meter '+row.level);meter.setAttribute('role','meter');meter.setAttribute('aria-label',m.label+' usage');meter.setAttribute('aria-valuemin','0');meter.setAttribute('aria-valuemax',String(m.limit));
      if(fresh&&used!==null){meter.setAttribute('aria-valuenow',String(Math.min(used,m.limit)));meter.setAttribute('aria-valuetext',fmt(used,m)+' of '+fmt(m.limit,m));}else {meter.removeAttribute('role');meter.setAttribute('aria-label',m.label+' usage unknown');}
      const fill=add(meter,'span');fill.style.width=fresh&&used!==null?Math.min(100,100*used/m.limit)+'%':'0%';
      add(card,'div','or-muted',projected===null?'After batch: unknown':'After batch: '+fmt(projected,m)+' ('+moneyless.format(100*projected/m.limit)+'%)');
    }
  }
  form.onsubmit=e=>{e.preventDefault();const values={};for(const m of METRICS){values[m.id]=parseMetric(inputs[m.id].value,m);plan[m.id]=plannedInputs[m.id].value;}
    if(METRICS.some(m=>values[m.id]===null)){snapshot=null;redraw();status.textContent='All observed values must be valid non-negative numbers. Do not substitute zero for unavailable usage.';return;}
    snapshot={at:Date.now(),values};redraw();
  };
  clear.onclick=()=>{clearSession();render(host);};
  redraw();
  // Refresh freshness while the page remains visible; never poll a paid service.
  const timer=setInterval(()=>{if(!root.isConnected){clearInterval(timer);return;}if(snapshot&&!snapshotFresh(snapshot))redraw();},30000);
  const road=add(root,'section','or-section');add(road,'h2','','Migration roadmap');
  add(road,'p','or-muted','Green is evidence-backed, yellow is active work, red is pending or blocked. Staging is not production acceptance.');
  const stageGrid=add(road,'div','or-stages');
  for(const [state,title,detail] of stages){const r=add(stageGrid,'article','or-stage');add(r,'span','or-status '+state,statusLabel[state]);const c=add(r,'div');add(c,'h3','',title);add(c,'p','or-muted or-description',detail);}
  const scope=add(root,'section','or-section');add(scope,'h2','','Migration scope');
  const groupGrid=add(scope,'div','or-grid');for(const [title,description] of groups){const c=add(groupGrid,'article','or-panel');add(c,'h3','',title);add(c,'p','or-muted or-description',description);}
  const sources=add(root,'p','or-muted or-section');add(sources,'span','','Quota reference: ');const doc=add(sources,'a','','Firestore usage and limits');doc.href='https://firebase.google.com/docs/firestore/quotas';doc.target='_blank';doc.rel='noopener noreferrer';
}
