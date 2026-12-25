// BSSC OneRoad: read-only migration planning. No network requests, credentials or cloud data writes.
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
const percentFmt = new Intl.NumberFormat('en-US',{maximumFractionDigits:1});
const compactPercent = ratio => ratio===null?'—':ratio>9.99?'999+%':percentFmt.format(ratio*100)+'%';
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
// Usage is cumulative within a Pacific quota day; keep the latest observed sample,
// not a sum of samples. A missing day is not a zero-usage day.
export const DAILY_METRICS = METRICS.filter(m=>m.period==='daily');
export const HISTORY_KEY = 'bssc-oneroad-manual-daily-history-v1';
export function dailyEntry(sample) {
  if(!sample||typeof sample.at!=='number'||!Number.isFinite(sample.at)||!Number.isFinite(new Date(sample.at).getTime()))return null;
  const values={};
  for(const m of DAILY_METRICS){const v=parseMetric(sample.values?.[m.id],m);if(v===null)return null;values[m.id]=v;}
  return {day:periodKey(new Date(sample.at),'daily'),at:sample.at,values,source:'manual'};
}
export function normalizeDailyHistory(entries) {
  const byDay=new Map();
  for(const raw of Array.isArray(entries)?entries:[]){
    const clean=dailyEntry(raw);
    if(!clean||raw.day!==clean.day||raw.source!=='manual')continue;
    if(!byDay.has(clean.day)||byDay.get(clean.day).at<=clean.at)byDay.set(clean.day,clean);
  }
  return [...byDay.values()].sort((a,b)=>b.day.localeCompare(a.day));
}
export function recordDailyHistory(entries,sample) {
  const next=dailyEntry(sample);
  return normalizeDailyHistory([...normalizeDailyHistory(entries),...(next?[next]:[])]);
}
export function peakDaily(entry) {
  const clean=dailyEntry(entry);
  if(!clean)return null;
  return DAILY_METRICS.map(m=>({metric:m,used:clean.values[m.id],ratio:clean.values[m.id]/m.limit}))
    .reduce((a,b)=>a.ratio>=b.ratio?a:b);
}
let dailyHistory=[];
function loadDailyHistory(){
  try{const raw=localStorage.getItem(HISTORY_KEY);if(raw!==null)dailyHistory=normalizeDailyHistory([...dailyHistory,...JSON.parse(raw)]);}catch{}
  return dailyHistory;
}
function saveDailyHistory(sample){
  dailyHistory=recordDailyHistory(loadDailyHistory(),sample);
  try{localStorage.setItem(HISTORY_KEY,JSON.stringify(dailyHistory));return true;}catch{return false;}
}
const stages=[
  ['verified','Repository and portal inventory','Three source repositories located; existing Management Portal routes mapped.'],
  ['verified','Firebase plan and database readiness','Spark plan ($0/month) and empty Firestore Standard database verified in Northern Virginia (us-east4). No club data imported.'],
  ['underway','Navigation and OneRoad tracker','Grouped navigation and tracker in isolated review; production acceptance remains outstanding.'],
  ['underway','Dependency and data-source review','Core workbook structures verified; one legacy reference unresolved. Classify authoritative and calculated tabs and map Apps Script, authentication, payment and document integrations.'],
  ['underway','Firebase foundation and permissions','Empty locked database provisioned; deny-all client rules verified. Design schema and test secure role/owner access before any data transfer.'],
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
const NS='http://www.w3.org/2000/svg';
function svgNode(tag,attrs={},text){const n=document.createElementNS(NS,tag);for(const [k,v] of Object.entries(attrs))n.setAttribute(k,String(v));if(text!==undefined)n.textContent=text;return n;}
const point=(radius,angle)=>[120+radius*Math.sin(angle*Math.PI/180),120-radius*Math.cos(angle*Math.PI/180)];
function arc(radius,start,end){
 const [x1,y1]=point(radius,start),[x2,y2]=point(radius,end);
 return 'M '+x1.toFixed(2)+' '+y1.toFixed(2)+' A '+radius+' '+radius+' 0 '+(end-start>180?1:0)+' 1 '+x2.toFixed(2)+' '+y2.toFixed(2);
}
export function needleAngle(ratio){return Number.isFinite(ratio)&&ratio>=0?-135+Math.min(1,ratio)*270:null;}
function gauge(parent,label,value,limit,valueText){
 const ratio=Number.isFinite(value)&&value>=0&&limit>0?value/limit:null;
 const state=ratio===null?'unknown':level(value,limit);
 const wrap=add(parent,'div','or-meter '+state);
 wrap.setAttribute('aria-label',label+(ratio===null?' usage unknown':' usage'));
 if(ratio!==null){wrap.setAttribute('role','meter');wrap.setAttribute('aria-valuemin','0');wrap.setAttribute('aria-valuemax',String(limit));wrap.setAttribute('aria-valuenow',String(Math.min(value,limit)));wrap.setAttribute('aria-valuetext',valueText);}
 const svg=svgNode('svg',{viewBox:'0 0 240 240',class:'or-dial','aria-hidden':'true'});
 svg.append(svgNode('circle',{cx:120,cy:120,r:116,class:'or-rim'}),svgNode('circle',{cx:120,cy:120,r:109,class:'or-face'}));
 for(const [start,end,cls] of [[-135,-135+270*CAUTION,'green'],[-135+270*CAUTION,-135+270*HOLD,'yellow'],[-135+270*HOLD,135,'red']]){
  svg.append(svgNode('path',{d:arc(88,start,end),class:'or-zone '+cls,fill:'none'}));
 }
 for(let i=0;i<=50;i++){
  const angle=-135+i*270/50,outer=point(105,angle),inner=point(i%10===0?94:100,angle);
  svg.append(svgNode('line',{x1:outer[0],y1:outer[1],x2:inner[0],y2:inner[1],class:i%10===0?'or-tick major':'or-tick'}));
 }
 for(let i=0;i<=5;i++){
  const angle=-135+i*270/5,pos=point(70,angle);
  svg.append(svgNode('text',{x:pos[0],y:pos[1]+4,class:'or-scale'},String(20*i)));
 }
 const angle=needleAngle(ratio);
 if(angle!==null){
  const needle=svgNode('g',{class:'or-needle',transform:'rotate('+angle+' 120 120)','data-angle':angle});
  needle.append(svgNode('path',{d:'M 116 133 L 120 36 L 124 133 Z'}),svgNode('circle',{cx:120,cy:120,r:7}));svg.append(needle);
 }
 svg.append(svgNode('rect',{x:74,y:153,width:92,height:48,rx:7,class:'or-lcd'}),svgNode('text',{x:120,y:178,class:'or-percent'},compactPercent(ratio)),svgNode('text',{x:120,y:193,class:'or-dial-label'},ratio===null?'NO READING':'QUOTA USED'));
 wrap.append(svg);
 return wrap;
}
const CSS = '.oneroad{grid-column:1/-1;min-width:0;color:#f5f5f5;background:#080809;border:1px solid #414146;border-radius:16px;padding:clamp(14px,3vw,26px);font:inherit;line-height:1.5}.oneroad *{box-sizing:border-box}.oneroad h2,.oneroad h3,.oneroad p{margin:0;color:inherit}.oneroad h2{font-size:1.4rem}.oneroad h3{font-size:1.05rem}.oneroad .or-muted{color:#b8b8c1;font-size:.9rem}.oneroad .or-heading{display:flex;flex-wrap:wrap;gap:10px;justify-content:space-between;align-items:start}.oneroad .or-sub{margin-top:4px}.oneroad .or-section{margin-top:25px}.oneroad .or-panel{background:#17171b;border:1px solid #34343b;border-radius:12px;padding:16px;min-width:0}.oneroad .or-notice{margin-top:14px;padding:12px 14px;border-left:4px solid #e9af43;background:#232018;border-radius:6px;color:#f5e1b1;font-weight:650}.oneroad .or-notice.green{border-color:#36b979;background:#10261b;color:#bbefd2}.oneroad .or-notice.red{border-color:#ef676c;background:#301719;color:#ffc6c8}.oneroad .or-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr));gap:12px;margin-top:12px}.oneroad .or-meter{display:flex;justify-content:center;margin:8px auto;width:min(100%,230px)}.oneroad .or-dial{display:block;width:100%;height:auto;overflow:visible}.oneroad .or-rim{fill:#09090b;stroke:#72747b;stroke-width:3}.oneroad .or-face{fill:#131316;stroke:#28282e;stroke-width:2}.oneroad .or-tick{stroke:#84848b;stroke-width:1.2}.oneroad .or-tick.major{stroke:#f6f6f6;stroke-width:2.4}.oneroad .or-zone{stroke-width:8;stroke-linecap:butt}.oneroad .or-zone.green{stroke:#45c885}.oneroad .or-zone.yellow{stroke:#f5c14e}.oneroad .or-zone.red{stroke:#f06c70}.oneroad .or-scale{fill:#e9e9ed;font-size:12px;font-weight:800;text-anchor:middle}.oneroad .or-needle{fill:#f5f5f7;stroke:#bd1838;stroke-width:1.5;filter:drop-shadow(0 0 3px #0008)}.oneroad .or-needle circle{fill:#bd1838;stroke:#fafafa;stroke-width:2}.oneroad .or-lcd{fill:#070708;stroke:#55555c;stroke-width:1}.oneroad .or-percent{fill:#fbfbfc;font-size:24px;font-weight:800;font-variant-numeric:tabular-nums;text-anchor:middle}.oneroad .or-dial-label{fill:#bcbcc7;font-size:8px;font-weight:700;letter-spacing:1px;text-anchor:middle}.oneroad .or-history-layout{display:grid;grid-template-columns:minmax(155px,240px) minmax(0,1fr);gap:16px;align-items:center}.oneroad .or-history-controls{display:flex;gap:10px;align-items:center;flex-wrap:wrap}.oneroad .or-history-controls select{max-width:100%;min-width:140px;background:#0b0b0e;border:1px solid #777781;border-radius:7px;padding:10px;color:white;font:inherit}.oneroad .or-history-readout{display:grid;gap:8px}.oneroad .or-history-metric{display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;padding:8px 0;border-bottom:1px solid #34343b}.oneroad .or-history-metric:last-child{border:0}.oneroad .or-history-metric strong{font-variant-numeric:tabular-nums}.oneroad .or-history .or-panel{margin-top:12px}@media(max-width:520px){.oneroad .or-history-layout{grid-template-columns:1fr}.oneroad .or-history-layout>.or-meter{max-width:205px}}.oneroad .or-value{font-size:1.32rem;font-weight:800;font-variant-numeric:tabular-nums}.oneroad .or-status{font-size:.82rem;font-weight:750;border-radius:6px;padding:4px 8px;display:inline-block;white-space:nowrap}.oneroad .or-status.verified,.oneroad .or-status.green{background:#153b28;color:#a3e9c1}.oneroad .or-status.underway,.oneroad .or-status.yellow{background:#3e3217;color:#ffe0a1}.oneroad .or-status.pending,.oneroad .or-status.red{background:#492126;color:#ffc4c6}.oneroad .or-status.unknown{background:#34343a;color:#e6e6ec}.oneroad .or-stages{display:grid;gap:8px;margin-top:12px}.oneroad .or-stage{display:grid;grid-template-columns:112px 1fr;gap:12px;align-items:start;padding:12px;background:#17171b;border:1px solid #34343b;border-radius:10px}.oneroad fieldset{min-width:0;border:1px solid #414146;border-radius:10px;padding:12px;margin:12px 0}.oneroad label{display:grid;gap:5px;font-size:.88rem;font-weight:700}.oneroad input{width:100%;min-width:0;background:#0b0b0e;border:1px solid #777781;border-radius:7px;padding:10px;color:white;font:inherit}.oneroad button{font:inherit;cursor:pointer;min-height:44px;border-radius:8px;border:1px solid #9b3349;color:white;background:#a91d36;padding:8px 14px;font-weight:750}.oneroad button.or-secondary{background:#28282f;border-color:#6c6c76}.oneroad input:focus-visible,.oneroad button:focus-visible,.oneroad a:focus-visible{outline:3px solid #e8b64d;outline-offset:2px}.oneroad .or-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:12px}.oneroad a{color:#f2b4be;text-decoration:underline}.oneroad .or-row{display:flex;align-items:center;gap:10px;justify-content:space-between;flex-wrap:wrap}.oneroad .or-description{margin-top:6px}.oneroad .or-legend{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.oneroad .or-section>p{margin-top:5px}@media(max-width:520px){.oneroad .or-stage{grid-template-columns:1fr;gap:6px}.oneroad .or-panel{padding:12px}}@media(prefers-reduced-motion:reduce){.oneroad .or-needle{transition:none}}';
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
  const cards=add(quota,'div','or-grid or-current-gauges');
  const stamp=add(quota,'p','or-muted or-description','Usage unknown — live monitoring not connected.');
  const history=add(quota,'section','or-section or-history');add(history,'h2','','Daily usage history');
  const historyHint=add(history,'p','or-muted','Select a recorded day to see its highest daily quota and actual reads, writes and deletes. Manual readings stay on this browser; automatic history is not connected yet.');
  const historyPanel=add(history,'div','or-panel');
  let selectedHistoryDay='';
  function renderHistory(){
    const entries=loadDailyHistory();historyPanel.replaceChildren();
    const controls=add(historyPanel,'div','or-history-controls');
    const label=add(controls,'label','','Day');const select=add(label,'select');select.setAttribute('aria-label','Recorded quota day');
    if(!entries.length){const opt=add(select,'option','','No recorded days');opt.value='';select.disabled=true;}
    else for(const e of entries){const peak=peakDaily(e);const opt=add(select,'option','',e.day+' — '+compactPercent(peak.ratio));opt.value=e.day;}
    if(!entries.some(e=>e.day===selectedHistoryDay))selectedHistoryDay=entries[0]?.day??'';
    select.value=selectedHistoryDay;
    select.onchange=()=>{selectedHistoryDay=select.value;renderHistory();};
    const e=entries.find(e=>e.day===selectedHistoryDay),peak=peakDaily(e);
    const layout=add(historyPanel,'div','or-history-layout');
    gauge(layout,'Highest recorded daily quota',peak?100*peak.ratio:null,100,peak?percentFmt.format(100*peak.ratio)+'% of '+peak.metric.label.toLowerCase():'Unknown');
    const readout=add(layout,'div','or-history-readout');
    add(readout,'h3','',peak?'Highest daily usage: '+peak.metric.label:'No daily history yet');
    add(readout,'p','or-muted',e?'Last manual reading: '+new Date(e.at).toLocaleString()+' · not a final daily total. History day follows Pacific time.':'A day appears here after a valid usage reading is recorded. Missing days are not zero.');
    for(const m of DAILY_METRICS){const line=add(readout,'div','or-history-metric');add(line,'span','',m.label);add(line,'strong','',e?fmt(e.values[m.id],m)+' / '+fmt(m.limit,m):'— / '+fmt(m.limit,m));}
  }
  renderHistory();
  const form=add(quota,'form','or-panel or-section');
  add(form,'h3','','Manual usage and batch estimate');
  add(form,'p','or-muted or-description','Copy current measured usage from Firebase or Cloud Monitoring. The current snapshot expires after 15 minutes; the last observed reading for each quota day is saved to the history on this browser. Monitoring metrics can differ from billed operations; include retries and index reads in estimates.');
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
      gauge(card,m.label,fresh?used:null,m.limit,fmt(used??0,m)+' of '+fmt(m.limit,m));
      add(card,'div','or-value',fresh&&used!==null?fmt(used,m):'—');
      add(card,'div','or-muted','Limit '+fmt(m.limit,m)+' · '+m.period);
      add(card,'div','or-muted',projected===null?'After batch: unknown':'After batch: '+fmt(projected,m)+' ('+moneyless.format(100*projected/m.limit)+'%)');
    }
  }
  form.onsubmit=e=>{e.preventDefault();const values={};for(const m of METRICS){values[m.id]=parseMetric(inputs[m.id].value,m);plan[m.id]=plannedInputs[m.id].value;}
    if(METRICS.some(m=>values[m.id]===null)){snapshot=null;redraw();status.textContent='All observed values must be valid non-negative numbers. Do not substitute zero for unavailable usage.';return;}
    snapshot={at:Date.now(),values};const persisted=saveDailyHistory(snapshot);selectedHistoryDay=periodKey(new Date(snapshot.at),'daily');renderHistory();if(!persisted)historyHint.textContent='Browser storage unavailable. Recorded history is temporary until automatic monitoring is connected.';redraw();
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
