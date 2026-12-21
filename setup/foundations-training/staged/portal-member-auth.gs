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
function portalReadTable_(bookId, sheetName, required) {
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
    Object.fromEntries(required.map((key,i)=>[key,row[indexes[i]]])));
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
  const rows=portalReadTable_(LMS_BOOK,context.year,['Email','Status','First Name','Last Name','Membership Type','Dues Paid']);
  const matches=rows.filter(row=>String(row.Email||'').trim().toLowerCase()===context.identity.email);
  if(matches.length!==1||String(matches[0].Status).trim().toLowerCase()!=='active'||portalCurrentRosterYear_()!==context.year||!portalAccessStillConfigured_(context.config,context.identity.uid))return null;
  const row=matches[0],display=x=>String(x??'').trim().slice(0,100),dues=display(row['Dues Paid']).toLowerCase();
  const settings=PropertiesService.getScriptProperties(),resources=[],announcements=[];
  const url=String(settings.getProperty('BSSC_MEMBER_BYLAWS_URL')||'').trim();
  if(/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{10,}\/(?:view|preview)$/.test(url))
    resources.push({title:'Club bylaws',description:'Official club governing document (Drive access required)',url});
  const notice=String(settings.getProperty('BSSC_MEMBER_ANNOUNCEMENT')||'').trim();
  if(notice&&notice.length<=1500)announcements.push({message:notice});
  return {role:'member',profile:{firstName:display(row['First Name']),lastName:display(row['Last Name']),
    membershipType:display(row['Membership Type']),year:context.year,
    dues:['yes','true','paid'].includes(dues)?'Paid':['no','false','unpaid'].includes(dues)?'Not marked paid':'Not recorded'},resources,announcements};
}
