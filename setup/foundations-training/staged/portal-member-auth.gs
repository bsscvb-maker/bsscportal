/**
 * Staged standalone portal authentication. Never included in the existing
 * Foundations/pilot build; no browser-callable function or account mutation.
 * The future portal service must call this guard on every protected request.
 */
function portalAuthConfig_() {
  const p = PropertiesService.getScriptProperties();
  // No unbounded members mode. Cohort is staged, time-limited and opt-in.
  const mode = p.getProperty('BSSC_PORTAL_AUTH_MODE');
  if (!['preflight','pilot','cohort'].includes(mode)) return null;
  const projectId = p.getProperty('LMS_FIREBASE_PROJECT');
  const apiKey = p.getProperty('LMS_FIREBASE_API_KEY');
  const registryBookId = p.getProperty('BSSC_PORTAL_ACCOUNT_BOOK_ID');
  const pilotUid = p.getProperty('BSSC_PORTAL_PILOT_UID');
  if (!projectId || !apiKey || !registryBookId || !pilotUid) return null;
  const config={projectId, apiKey, registryBookId, mode, pilotUids:[pilotUid]};
  if(mode==='cohort'){
    // No self-enrollment, broad roster grant, or activation by client input.
    // The bounded list and expiry live only in owner-managed script settings.
    if(p.getProperty('BSSC_PORTAL_RECOVERY_MODE')!=='closed')return null;
    const raw=p.getProperty('BSSC_PORTAL_COHORT_UIDS');
    const approvedAt=p.getProperty('BSSC_PORTAL_COHORT_APPROVED_AT');
    const until=p.getProperty('BSSC_PORTAL_COHORT_UNTIL');
    if(typeof raw!=='string'||raw.length>1024||![approvedAt,until].every(x=>typeof x==='string'&&/^\d+$/.test(x)))return null;
    const now=Math.floor(Date.now()/1000),start=Number(approvedAt),expiry=Number(until);
    if(![start,expiry].every(Number.isSafeInteger)||start<=0||start>now||expiry<=now||expiry-start>7*24*60*60)return null;
    try{config.cohortUids=JSON.parse(raw);}catch(_){return null;}
    if(!portalValidCohort_(config))return null;
  }
  return config;
}
function portalTokenJson_(part) {
  return JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(part+'='.repeat((4-part.length%4)%4))).getDataAsString('UTF-8'));
}
function portalVerifiedIdentity_(token, config) {
  if (typeof token !== 'string' || token.length > 6000 ||
      !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token)) return null;
  const [headerPart, claimPart] = token.split('.');
  // Decode only to reject malformed or wrong-project tokens. These claims are
  // not accepted as identity until Google validates the SAME signed ID token.
  const h = portalTokenJson_(headerPart), c = portalTokenJson_(claimPart);
  const now = Math.floor(Date.now()/1000), norm = x => typeof x==='string'?x.trim().toLowerCase():'';
  if (!h || h.alg !== 'RS256' || typeof h.kid !== 'string' || !h.kid ||
      !c || c.aud !== config.projectId || c.iss !== 'https://securetoken.google.com/'+config.projectId ||
      typeof c.sub !== 'string' || !c.sub || c.sub.length>128 ||
      ![c.exp,c.iat,c.auth_time].every(Number.isSafeInteger) ||
      c.exp<=now || c.iat>now || c.auth_time<=0 || c.auth_time>c.iat || c.exp<=c.iat ||
      c.email_verified!==true || !norm(c.email) ||
      c.firebase?.sign_in_provider!=='password' || c.firebase.tenant!==undefined) return null;
  // Firebase/Identity Platform validates the credential at its own HTTPS
  // endpoint. No decoded-only JWT verification, caller-selected URL or redirects.
  const response = UrlFetchApp.fetch(
    'https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(config.apiKey),
    {method:'post',contentType:'application/json',payload:JSON.stringify({idToken:token}),
     muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
  if (response.getResponseCode()!==200 || c.exp<=Math.floor(Date.now()/1000)) return null;
  const data = JSON.parse(response.getContentText());
  if (!Array.isArray(data.users) || data.users.length!==1) return null;
  const u = data.users[0];
  // Check current account state and revocation boundary, not just token expiry.
  // Protobuf may omit the false disabled flag. Any other value is rejected.
  if (!u || u.localId!==c.sub || norm(u.email)!==norm(c.email) ||
      u.emailVerified!==true || (u.disabled!==undefined && u.disabled!==false) ||
      u.tenantId!==undefined || typeof u.validSince!=='string' ||
      !/^\d+$/.test(u.validSince) || !Number.isSafeInteger(Number(u.validSince)) ||
      c.auth_time<Number(u.validSince)) return null;
  return {verified:true,revoked:false,emailVerified:true,uid:u.localId,email:norm(u.email),authTime:c.auth_time};
}
function portalReadTable_(bookId, sheetName, required, optional = []) {
  // Advanced Sheets API supports a read-only OAuth scope, unlike
  // SpreadsheetApp.openById. Only server-selected book/sheet names are used.
  if (typeof bookId !== 'string' || !bookId || typeof sheetName !== 'string' || !sheetName) throw Error('Missing required private table');
  const range = "'" + sheetName.replace(/'/g, "''") + "'";
  const rows = Sheets.Spreadsheets.Values.get(bookId, range, {
    majorDimension:'ROWS',valueRenderOption:'UNFORMATTED_VALUE'
  }).values;
  if (!Array.isArray(rows) || !Array.isArray(rows[0])) throw Error('Invalid private table');
  const headers = rows[0].map(x=>String(x).trim());
  const indexes = required.map(key=>{
    const index=headers.indexOf(key);
    if(index<0 || headers.lastIndexOf(key)!==index) throw Error('Invalid private table schema');
    return index;
  });
  return rows.slice(1).filter(row=>row.some(x=>x!==''&&x!==null)).map(row=>
    Object.fromEntries([...required.map((key,i)=>[key,row[indexes[i]]]),...optional.flatMap(key=>{const i=headers.indexOf(key);return i>=0&&headers.lastIndexOf(key)===i?[[key,row[i]??'']]:[];})]));
}
function portalCurrentRosterYear_() {
  return Utilities.formatDate(new Date(),TIME_ZONE,'yyyy');
}
// Re-read the configuration before releasing any protected response. Removing
// a UID, closing the gate, or reaching the time limit invalidates in-flight reads.
function portalAccessStillConfigured_(original,uid) {
  const current=portalAuthConfig_();
  return !!current&&current.mode===original.mode&&current.projectId===original.projectId&&
    current.apiKey===original.apiKey&&current.registryBookId===original.registryBookId&&
    portalConfiguredUidAllowed_(current,uid);
}
function portalAuthorizedContext_(input) {
  const denied = null;
  try {
    const config=portalAuthConfig_();
    if (!config || !['pilot','cohort'].includes(config.mode)) return denied;
    const identity=portalVerifiedIdentity_(input?.idToken,config);
    if (!identity || !portalConfiguredUidAllowed_(config,identity.uid)) return denied;
    const registry=portalReadTable_(config.registryBookId,'Portal Accounts',
      ['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime']);
    // All membership statuses remain in the comparison to detect ambiguity.
    const year=portalCurrentRosterYear_();
    const roster=portalReadTable_(LMS_BOOK,year,['Email','Status']).map(row=>({email:row.Email,status:row.Status}));
    const access=portalMemberAccess_(identity,registry,roster,config);
    return access.allowed&&portalCurrentRosterYear_()===year&&portalAccessStillConfigured_(config,identity.uid)?{identity,year,config}:denied;
  } catch (_) {
    // Provider/service errors, malformed data and failed reads never grant access.
    // Never disclose tokens, user details, private data, or internal exceptions.
    return denied;
  }
}


// Owner-only staging preflight: confirm a real Firebase password identity and
// the current roster while the private account registry is still empty.
// No role, profile, resources, token, email, or UID are returned.
function portalPilotIdentityCheck_(input) {
  try {
    const config=portalAuthConfig_();
    if (!config || config.mode!=='preflight') return false;
    const identity=portalVerifiedIdentity_(input?.idToken,config);
    if (!identity || !config.pilotUids.includes(identity.uid)) return false;
    const registry=portalReadTable_(config.registryBookId,'Portal Accounts',
      ['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime']);
    if (registry.length!==0) return false;
    const year=portalCurrentRosterYear_();
    const rows=portalReadTable_(LMS_BOOK,year,['Email','Status']);
    const matches=rows.filter(row=>String(row.Email||'').trim().toLowerCase()===identity.email);
    return matches.length===1 && String(matches[0].Status||'').trim().toLowerCase()==='active' && portalCurrentRosterYear_()===year;
  } catch (_) {return false;}
}

function portalStandaloneSession_(input) {
  return portalAuthorizedContext_(input)?{allowed:true,role:'member'}:{allowed:false,role:null};
}
function portalStandaloneDashboard_(input) {
  const context=portalAuthorizedContext_(input);
  if(!context)return null;
  // Read only the current member's approved display fields. Recheck identity
  // and active status on the fresh roster snapshot before releasing any fields.
  const settings=PropertiesService.getScriptProperties();
  const enhanced=settings.getProperty('BSSC_MEMBER_PROFILE_ENABLED')==='true';
  const rows=portalReadTable_(LMS_BOOK,context.year,['Email','Status','First Name','Last Name','Membership Type','Dues Paid'],enhanced?['Phone','Address','City','State','Zip','Road Name','Date of Birth','Start Date','Start Year','Director Position','Member Classification','Tenure','Year Count','Code of Conduct Signed','Waiver']:[]);
  const matches=rows.filter(row=>String(row.Email||'').trim().toLowerCase()===context.identity.email);
  if(matches.length!==1||String(matches[0].Status).trim().toLowerCase()!=='active'||portalCurrentRosterYear_()!==context.year||!portalAccessStillConfigured_(context.config,context.identity.uid))return null;
  const row=matches[0],display=x=>String(x??'').trim().slice(0,100),dues=display(row['Dues Paid']).toLowerCase();
  const resources=portalApprovedResources_(settings),announcements=[];
  const notice=String(settings.getProperty('BSSC_MEMBER_ANNOUNCEMENT')||'').trim();
  if(notice&&notice.length<=1500)announcements.push({message:notice});
  const result={role:'member',profile:{firstName:display(row['First Name']),lastName:display(row['Last Name']),
    membershipType:display(row['Membership Type']),year:context.year,
    dues:portalDuesStatus_(dues)},resources,announcements};
  if(enhanced){portalAddProfileDetails_(result,context,row,settings);if(settings.getProperty('BSSC_MEMBER_ATTENDANCE_ENABLED')==='true'){try{result.attendanceSummary=portalOwnAttendance_(context,row);}catch(_){} }}
  if(portalCurrentRosterYear_()!==context.year||!portalAccessStillConfigured_(context.config,context.identity.uid))return null;
  return result;
}

// Curated server-side member resource registry. No destination appears in the signed-out HTML.
// Configure URLs only after the owner has verified the exact destination and its independent access controls.
function portalApprovedResources_(settings) {
  const definitions=[
    ['BYLAWS','Bylaws','Official club governing document','document'],
    ['OPERATING_POLICIES','Operating Policies','Club policies and procedures','document'],
    ['REQUIREMENTS_TO_SERVE','Requirements to Serve','Eligibility and service requirements','document'],
    ['CLUB_EVENT_REQUEST','Club Event Request','Request an internal club event','form'],
    ['INTERNAL_FUNDS_REQUEST','Internal Funds Request','Submit an internal funding request','form'],
    ['JOIN_FUTURE_SHAKERS','Join Future Shakers','Future Shakers program application','form'],
    ['RIDE_INCIDENT_REPORT','Ride Incident Report Form','Report a ride incident','form'],
    ['RIDE_PROPOSAL','Ride Proposal Form','Propose a club ride','form'],
    ['TALLY_SHEET','Tally Sheet','Submit a tally sheet','form']
  ];
  const doc=/^https:\/\/(?:drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{10,}\/(?:view|preview)|docs\.google\.com\/document\/d\/[A-Za-z0-9_-]{10,}\/(?:view|preview))$/;
  const form=/^https:\/\/(?:docs\.google\.com\/forms\/d\/(?:e\/)?[A-Za-z0-9_-]{10,}\/viewform|script\.google\.com\/(?:a\/macros\/boneshakerssocialclub\.com\/s|macros\/s)\/[A-Za-z0-9_-]{20,}\/exec)$/;
  return definitions.flatMap(([key,title,description,category])=>{
    const prefix='BSSC_MEMBER_RESOURCE_'+key;
    const approved=settings.getProperty(prefix+'_VERIFIED')==='true';
    const configured=String(settings.getProperty(prefix+'_URL')||'').trim();
    // Preserve the already approved pilot bylaws setting; all new links require affirmative review.
    const url=approved?configured:key==='BYLAWS'&&!configured?String(settings.getProperty('BSSC_MEMBER_BYLAWS_URL')||'').trim():'';
    return (category==='document'?doc:form).test(url)?[{title,description,category,url}]:[];
  });
}



// Separate renewal cycle; authentication still uses the calendar-year active
// roster. The next cycle begins on the first Tuesday of November (Eastern).
function portalFirstTuesday_(year) {
  const day=1+(2-new Date(Date.UTC(year,10,1)).getUTCDay()+7)%7;
  return String(year)+'-11-'+String(day).padStart(2,'0');
}
function portalRenewalCycle_(isoDate) {
  const year=Number(isoDate.slice(0,4)), deadline=portalFirstTuesday_(year);
  const renewalYear=isoDate>=deadline?year+1:year;
  return {year:String(renewalYear),deadline:portalFirstTuesday_(renewalYear-1),nextDeadline:portalFirstTuesday_(renewalYear)};
}
function portalDuesStatus_(value) {
  const x=String(value??'').trim().toLowerCase();
  return ['yes','true','paid'].includes(x)?'Paid':['exempt','waived'].includes(x)?'Exempt':['1/2','half','partial','partially paid'].includes(x)?'Partially paid':['no','false','unpaid'].includes(x)?'Not marked paid':'Not recorded';
}
function portalRenewalForMember_(context,row) {
  const cycle=portalRenewalCycle_(Utilities.formatDate(new Date(),TIME_ZONE,'yyyy-MM-dd'));
  let dues='Not recorded';
  if(cycle.year===context.year)dues=portalDuesStatus_(row['Dues Paid']);
  else{
    try{
      const rows=portalReadTable_(LMS_BOOK,cycle.year,['Email','Status','Dues Paid']);
      const matches=rows.filter(r=>String(r.Email||'').trim().toLowerCase()===context.identity.email);
      if(matches.length===1&&String(matches[0].Status||'').trim().toLowerCase()==='active')dues=portalDuesStatus_(matches[0]['Dues Paid']);
    }catch(_){ /* No fallback to a different year's payment. */ }
  }
  return {...cycle,status:dues};
}
const PORTAL_PROFILE_FIELDS_={phone:['Phone',35],address:['Address',180],city:['City',80],state:['State',60],zip:['Zip',20],roadName:['Road Name',80],membershipType:['Membership Type',80]};
function portalProfileRequestKey_(uid){return 'BSSC_MEMBER_PROFILE_REQUEST_'+uid;}
function portalProfileDate_(value){
  if(typeof value==='number'&&Number.isFinite(value)&&value>=2&&value<100000){
    return new Date(Date.UTC(1899,11,30)+Math.floor(value)*86400000).toISOString().slice(0,10);
  }
  return String(value??'').trim().slice(0,100);
}
function portalOwnPending_(settings,uid){
  const raw=settings.getProperty(portalProfileRequestKey_(uid));
  if(!raw)return null;
  const record=JSON.parse(raw);
  if(record.uid!==uid||typeof record.id!=='string'||record.status!=='Pending review')throw Error('Invalid request');
  return {id:record.id,status:record.status};
}
function portalAddProfileDetails_(result,context,row,settings){
  const text=x=>String(x??'').trim().slice(0,180);
  const fields=Object.keys(PORTAL_PROFILE_FIELDS_).filter(k=>Object.hasOwn(row,PORTAL_PROFILE_FIELDS_[k][0]));
  result.contactDetails={email:context.identity.email,dateOfBirth:portalProfileDate_(row['Date of Birth']),memberSince:portalProfileDate_(row['Start Date'])||text(row['Start Year'])};
  for(const key of fields)if(key!=='membershipType')result.contactDetails[key]=text(row[PORTAL_PROFILE_FIELDS_[key][0]]);
  result.renewal=portalRenewalForMember_(context,row);
  result.profile.classification=text(row['Member Classification']);
  result.profile.tenure=text(row['Tenure']);
  result.profile.yearsOfMembership=text(row['Year Count']);
  result.profile.codeOfConduct=text(row['Code of Conduct Signed']);
  result.profile.waiver=text(row['Waiver']);
  // The roster's verified Director Position is distinct from membership type.
  // Never derive office from a historical classification or browser input.
  const offices=['President','Vice President','Secretary','Treasurer','Director','Sergeant-at-Arms','Road Captain','Tail Gunner','Goodwill Ambassador'];
  const rosterOffice=offices.find(v=>v.toLowerCase()===text(row['Director Position']).toLowerCase());
  if(rosterOffice)result.profile.currentOffice=rosterOffice;
  try{
    const office=JSON.parse(settings.getProperty('BSSC_MEMBER_CURRENT_OFFICE_'+context.identity.uid)||'null');
    if(!rosterOffice&&office?.year===context.year&&offices.includes(office.title))result.profile.currentOffice=office.title;
  }catch(_){}
  result.profileRequestsEnabled=settings.getProperty('BSSC_MEMBER_PROFILE_REQUESTS_ENABLED')==='true';
  result.editableFields=fields;
  result.pendingProfileRequest=portalOwnPending_(settings,context.identity.uid);
  try{const review=JSON.parse(settings.getProperty('BSSC_MEMBER_PROFILE_LAST_REVIEW_'+context.identity.uid)||'null');if(review?.uid===context.identity.uid&&['Approved','Rejected'].includes(review.status))result.lastProfileReview={id:review.id,status:review.status};}catch(_){}
}
function portalSubmitProfileRequest_(input){
  const settings=PropertiesService.getScriptProperties();
  if(settings.getProperty('BSSC_MEMBER_PROFILE_ENABLED')!=='true'||settings.getProperty('BSSC_MEMBER_PROFILE_REQUESTS_ENABLED')!=='true')return null;
  // Every mutation revalidates identity; no browser-supplied email, UID, year,
  // office, date of birth, role, status or dues changes are accepted.
  const context=portalAuthorizedContext_(input);
  if(!context)return null;
  const changes=input?.changes;
  if(!changes||typeof changes!=='object'||Array.isArray(changes))return null;
  const keys=Object.keys(changes);
  if(!keys.length||keys.length>7||keys.some(k=>!Object.hasOwn(PORTAL_PROFILE_FIELDS_,k)))return null;
  const rows=portalReadTable_(LMS_BOOK,context.year,['Email','Status','Membership Type'],Object.values(PORTAL_PROFILE_FIELDS_).map(f=>f[0]).filter(f=>f!=='Membership Type'));
  const matches=rows.filter(r=>String(r.Email||'').trim().toLowerCase()===context.identity.email);
  if(matches.length!==1||String(matches[0].Status||'').trim().toLowerCase()!=='active')return null;
  const row=matches[0],validated={};
  for(const key of keys){
    const [column,max]=PORTAL_PROFILE_FIELDS_[key],value=changes[key];
    if(!Object.hasOwn(row,column)||typeof value!=='string'||value.length>max||/[\x00-\x1F\x7F]/.test(value)||/^[=+@-]/.test(value.trim())&&key!=='phone')return null;
    const next=value.trim(),old=String(row[column]??'').trim();
    if(key==='phone'&&next&&!/^[+()\d .xX-]{7,35}$/.test(next))return null;
    if(key==='membershipType'&&!next)return null;
    if(next!==old)validated[key]={from:old.slice(0,180),to:next};
  }
  if(!Object.keys(validated).length)return null;
  const lock=LockService.getScriptLock();if(!lock.tryLock(5000))return null;
  try{
    if(settings.getProperty('BSSC_MEMBER_PROFILE_REQUESTS_ENABLED')!=='true'||!portalAccessStillConfigured_(context.config,context.identity.uid)||portalCurrentRosterYear_()!==context.year)return null;
    const existing=portalOwnPending_(settings,context.identity.uid);
    if(existing)return existing; // one outstanding request, replay-safe; no overwrite
    const id=Utilities.getUuid();
    const record={id,uid:context.identity.uid,email:context.identity.email,year:context.year,changes:validated,status:'Pending review',createdAt:new Date().toISOString()};
    settings.setProperty(portalProfileRequestKey_(context.identity.uid),JSON.stringify(record));
    return {id,status:record.status};
  }finally{lock.releaseLock();}
}
// Owner/editor-only script helper, not callable via google.script.run. The
// web administrator reviews in the private project, never in public GitHub.
// Approval and actual roster writes remain separate administrative operations.
function portalAdminPendingProfileRequests_(){
  const all=PropertiesService.getScriptProperties().getProperties();
  return Object.keys(all).filter(k=>k.startsWith('BSSC_MEMBER_PROFILE_REQUEST_')).map(k=>JSON.parse(all[k]));
}
// Private editor-only review helper. A web administrator must update the
// official roster through the existing administration process first. Approval
// is recorded only after an exact own-row comparison confirms that update.
// Rejection changes no roster fields. Archive is bounded to latest review per UID.
function portalAdminResolveProfileRequest_(uid,id,decision){
  if(typeof uid!=='string'||!/^[A-Za-z0-9_-]{1,128}$/.test(uid)||typeof id!=='string'||!['Approved','Rejected'].includes(decision))throw Error('Invalid review');
  const settings=PropertiesService.getScriptProperties(),lock=LockService.getScriptLock();
  if(!lock.tryLock(5000))throw Error('Review busy');
  try{
    const key=portalProfileRequestKey_(uid),raw=settings.getProperty(key);
    if(!raw)throw Error('Request not found');
    const record=JSON.parse(raw);
    if(record.uid!==uid||record.id!==id||record.status!=='Pending review')throw Error('Request changed');
    if(decision==='Approved'){
      if(record.year!==portalCurrentRosterYear_())throw Error('Review the current roster year first');
      const cols=Object.keys(record.changes).map(k=>PORTAL_PROFILE_FIELDS_[k][0]);
      const rows=portalReadTable_(LMS_BOOK,record.year,['Email','Status',...cols]);
      const matches=rows.filter(r=>String(r.Email||'').trim().toLowerCase()===record.email);
      if(matches.length!==1||String(matches[0].Status||'').trim().toLowerCase()!=='active'||Object.keys(record.changes).some(k=>String(matches[0][PORTAL_PROFILE_FIELDS_[k][0]]??'').trim()!==record.changes[k].to))throw Error('Apply and verify the approved roster corrections first');
    }
    const reviewed={id,uid,status:decision,reviewedAt:new Date().toISOString()};
    settings.setProperty('BSSC_MEMBER_PROFILE_LAST_REVIEW_'+uid,JSON.stringify(reviewed));
    settings.deleteProperty(key);
    return {id,status:decision};
  }finally{lock.releaseLock();}
}

// Read the existing year-specific attendance sheet, never the admin overview.
// The authenticated roster identity must match one unique attendance row by
// email AND names. No caller-selected member, sheet or year can be supplied.
function portalOwnAttendance_(context,rosterRow){
  if(!/^20\d{2}$/.test(context.year))return null;
  const response=Sheets.Spreadsheets.Values.get(LMS_BOOK,"'"+context.year+"-Attendance'",{majorDimension:'ROWS',valueRenderOption:'FORMATTED_VALUE'});
  const rows=response.values;
  if(!Array.isArray(rows)||!Array.isArray(rows[0]))return null;
  const header=rows[0].map(x=>String(x??'').trim());
  const unique=key=>header.indexOf(key)>=0&&header.indexOf(key)===header.lastIndexOf(key)?header.indexOf(key):-1;
  const email=unique('Email'),first=unique('First Name'),last=unique('Last Name'),total=unique(context.year+' Events Attended'),tier=unique('Participation Tier');
  if([email,first,last,total,tier].some(i=>i<0))return null;
  const norm=x=>String(x??'').trim().toLowerCase();
  const matches=rows.slice(1).filter(r=>norm(r[email])===context.identity.email);
  if(matches.length!==1)return null;
  const own=matches[0];
  if(norm(own[first])!==norm(rosterRow['First Name'])||norm(own[last])!==norm(rosterRow['Last Name']))return null;
  const countText=String(own[total]??'').trim();
  if(!/^\d{1,3}$/.test(countText))return null;
  const count=Number(countText),events=[];
  const today=Utilities.formatDate(new Date(),TIME_ZONE,'yyyy-MM-dd');
  for(let i=0;i<header.length;i++){
    if(norm(own[i])!=='yes')continue;
    const match=/^(.+?)\s*\n\s*(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\s*$/s.exec(header[i]);
    if(!match||match[4]!==context.year)continue;
    const m=Number(match[2]),d=Number(match[3]),y=Number(match[4]),date=new Date(Date.UTC(y,m-1,d));
    if(date.getUTCMonth()!==m-1||date.getUTCDate()!==d)continue;
    const iso=date.toISOString().slice(0,10);
    if(iso>today)continue;
    events.push({title:match[1].trim().slice(0,150),date:iso});
  }
  events.sort((a,b)=>b.date.localeCompare(a.date)||a.title.localeCompare(b.title));
  return {year:context.year,count,label:count+' event'+(count===1?'':'s'),tier:String(own[tier]??'').trim().slice(0,80),events,matchedEventCount:events.length};
}
