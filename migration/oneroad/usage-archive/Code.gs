// OneRoad daily usage archive, private standalone Apps Script, review only.
// No Firestore document access, no public web app, no token persistence.
var OR_PROJECT='bssc-members-portal';
var OR_REGION='us-east4';
var OR_DB='(default)';
var OR_RESOURCE='firestore.googleapis.com/Database';
var OR_ZONE='America/Los_Angeles';
var OR_PREFIX='daily:';
var OR_METRICS={reads:'document/read_ops_count',writes:'document/write_ops_count',deletes:'document/delete_ops_count'};
var OR_DAY=86400000;

function archiveDay_(ms){return Utilities.formatDate(new Date(ms),OR_ZONE,'yyyy-MM-dd');}
function archiveBounds_(day){
  if(typeof day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(day))throw Error('Invalid archive day');
  var utc=Date.parse(day+'T00:00:00Z');
  if(!Number.isFinite(utc)||new Date(utc).toISOString().slice(0,10)!==day)throw Error('Invalid archive day');
  function midnight(key,center){var lo=center-OR_DAY,hi=center+OR_DAY;
    while(hi-lo>1){var m=Math.floor((hi+lo)/2);if(archiveDay_(m)>=key)hi=m;else lo=m;}return hi;}
  return {start:midnight(day,utc),end:midnight(new Date(utc+OR_DAY).toISOString().slice(0,10),utc+OR_DAY)};
}
function archiveOwner_(){
  var expected=String(PropertiesService.getScriptProperties().getProperty('ONEROAD_OWNER_EMAIL')||'').trim().toLowerCase();
  var actual=String(Session.getEffectiveUser().getEmail()||'').trim().toLowerCase();
  if(!expected||expected!==actual)throw Error('Archive owner verification failed');
  return PropertiesService.getUserProperties();
}
function archiveMetricUrl_(id,bounds,page){
  if(!Object.prototype.hasOwnProperty.call(OR_METRICS,id))throw Error('Invalid archive metric');
  var filter='project = "'+OR_PROJECT+'" AND metric.type = "firestore.googleapis.com/'+OR_METRICS[id]+'" AND resource.type = "'+OR_RESOURCE+'" AND resource.labels.database_id = "'+OR_DB+'" AND resource.labels.location = "'+OR_REGION+'"';
  var q={filter:filter,'interval.startTime':new Date(bounds.start).toISOString(),'interval.endTime':new Date(bounds.end).toISOString(),view:'FULL',pageSize:10000};
  if(page)q.pageToken=page;
  return 'https://monitoring.googleapis.com/v3/projects/'+OR_PROJECT+'/timeSeries?'+Object.keys(q).map(function(k){return encodeURIComponent(k)+'='+encodeURIComponent(q[k]);}).join('&');
}
function archiveSummarize_(id,series,bounds){
  var samples=new Map();
  series.forEach(function(s){
    if(s.metric.type!=='firestore.googleapis.com/'+OR_METRICS[id]||s.resource.type!==OR_RESOURCE||s.resource.labels.database_id!==OR_DB||s.resource.labels.location!==OR_REGION)throw Error('Unexpected archive resource');
    var labels=Object.keys(s.metric.labels||{}).sort().map(function(k){return [k,s.metric.labels[k]];});
    (s.points||[]).forEach(function(p){
      var start=Date.parse(p.interval.startTime),end=Date.parse(p.interval.endTime),raw=p.value.int64Value;
      if(!Number.isFinite(start)||!Number.isFinite(end)||start>=end||typeof raw!=='string'||!/^\d+$/.test(raw)||!Number.isSafeInteger(Number(raw)))throw Error('Invalid archive sample');
      if(end<=bounds.start||end>bounds.end)return;
      if(start<bounds.start)throw Error('Cross-day sample');
      var key=JSON.stringify([labels,start,end]);
      if(samples.has(key)&&samples.get(key).value!==Number(raw))throw Error('Conflicting archive sample');
      samples.set(key,{value:Number(raw),at:end});
    });
  });
  if(!samples.size)return {value:null,observedAt:null,state:'no-data'};
  var total=0,at=0;
  samples.forEach(function(p){total+=p.value;at=Math.max(at,p.at);});
  if(!Number.isSafeInteger(total))throw Error('Archive total overflow');
  return {value:total,observedAt:at,state:'observed'};
}
function archiveReadMetric_(id,bounds,token){
  var page='',series=[],count=0;
  do{
    if(++count>10)throw Error('Archive response exceeds page limit');
    var r=UrlFetchApp.fetch(archiveMetricUrl_(id,bounds,page),{
      method:'get',headers:{Authorization:'Bearer '+token},muteHttpExceptions:true,followRedirects:false
    });
    if(r.getResponseCode()!==200)throw Error('Monitoring access or response unavailable');
    var data=JSON.parse(r.getContentText());
    if((data.executionErrors||[]).length||(data.unreachable||[]).length||(data.timeSeries!==undefined&&!Array.isArray(data.timeSeries)))throw Error('Partial monitoring response');
    series=series.concat(data.timeSeries||[]);
    page=data.nextPageToken||'';
    if(typeof page!=='string')throw Error('Invalid page token');
  }while(page);
  return archiveSummarize_(id,series,bounds);
}
function archiveMerge_(day,previous,measurements,attemptedAt){
  var metrics={},states=[];
  Object.keys(OR_METRICS).forEach(function(id){
    var fresh=measurements[id],old=previous&&previous.metrics&&previous.metrics[id];
    if(fresh&&Number.isSafeInteger(fresh.value)&&fresh.value>=0&&Number.isFinite(fresh.observedAt)){
      metrics[id]={value:fresh.value,observedAt:fresh.observedAt,state:'observed'};
    }else if(old&&Number.isSafeInteger(old.value)&&old.value>=0&&Number.isFinite(old.observedAt)){
      metrics[id]={value:old.value,observedAt:old.observedAt,state:'retained',latestAttempt:fresh&&fresh.state==='no-data'?'no-data':'unavailable'};
    }else{
      metrics[id]={value:null,observedAt:null,state:fresh&&fresh.state==='no-data'?'no-data':'unavailable'};
    }
    states.push(metrics[id].state);
  });
  return {day:day,attemptedAt:attemptedAt,source:'cloud-monitoring-estimate',status:states.every(function(s){return s==='observed';})?'observed':'partial',metrics:metrics};
}
function archiveCollectDay_(day,store,token,now){
  var bounds=archiveBounds_(day);
  if(bounds.end>now-15*60000)throw Error('Quota day not settled');
  if(now-bounds.end>35*OR_DAY)throw Error('Day beyond safe live-history window');
  var previousRaw=store.getProperty(OR_PREFIX+day);
  var previous=previousRaw?JSON.parse(previousRaw):null,values={};
  Object.keys(OR_METRICS).forEach(function(id){
    try{values[id]=archiveReadMetric_(id,bounds,token);}
    catch(e){values[id]={value:null,observedAt:null,state:'unavailable'};}
  });
  var record=archiveMerge_(day,previous,values,now);
  store.setProperty(OR_PREFIX+day,JSON.stringify(record));
  return Object.keys(record.metrics).some(function(id){var m=record.metrics[id];return m.state==='unavailable'||m.latestAttempt==='unavailable';})?'error':record.status;
}
// Runs once daily as the authorized owner. Rechecks the last three complete days
// for delayed metrics. No data or errors are never converted into zero.
function archiveDailyUsage(){
  var store=archiveOwner_(),lock=LockService.getScriptLock();
  if(!lock.tryLock(10000))throw Error('Archive collector already running');
  try{
    var now=Date.now(),today=Date.parse(archiveDay_(now)+'T00:00:00Z'),token=ScriptApp.getOAuthToken();
    // Keep capacity headroom; do not silently delete old records.
    var all=store.getProperties(),size=Object.keys(all).reduce(function(total,k){return total+k.length+all[k].length;},0);
    if(size>400000)throw Error('Archive approaching property-storage limit; export and extend before continuing');
    var incomplete=false;
    for(var i=1;i<=3;i++){
      var day=new Date(today-i*OR_DAY).toISOString().slice(0,10);
      if(archiveBounds_(day).end>now-15*60000)continue;
      if(archiveCollectDay_(day,store,token,now)==='error')incomplete=true;
    }
    if(incomplete)throw Error('OneRoad usage archive has missing or unverified metrics; inspect private archive');
  }finally{lock.releaseLock();}
}
function installDailyArchive(){
  archiveOwner_();
  // Idempotent, install only after owner approves and the API has been verified.
  if(ScriptApp.getProjectTriggers().some(function(t){return t.getHandlerFunction()==='archiveDailyUsage';}))return 'Already installed';
  ScriptApp.newTrigger('archiveDailyUsage').timeBased().everyDays(1).atHour(4).inTimezone(OR_ZONE).create();
  return 'Installed daily archive';
}
function getPrivateArchive(){
  var store=archiveOwner_(),all=store.getProperties();
  return Object.keys(all).filter(function(k){return k.indexOf(OR_PREFIX)===0;}).sort().reverse().map(function(k){return JSON.parse(all[k]);});
}
