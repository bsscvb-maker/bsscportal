/** Staged BSSC member dashboard authorization. Not part of the deployed LMS bundle yet.
 * All data stays in the service, not GitHub Pages. Never grants administration.
 */
function clubMemberAccess_(identity, rows) {
  const denied = {allowed:false, role:null};
  if (!identity || !identity.uid || !identity.account || identity.account.archived ||
      identity.account.mustSetupPassword || identity.account.mustChangePassword ||
      identity.account.uid !== identity.uid) return denied;
  const email = String(identity.email || '').trim().toLowerCase();
  if (!email || email !== String(identity.account.email || '').trim().toLowerCase() ||
      !identity.enrollmentId || identity.account.enrollmentId !== identity.enrollmentId) return denied;
  if (!Array.isArray(rows) || !Array.isArray(rows[0])) return denied;
  const headers = rows[0].map(x => String(x).trim());
  const emailCol = headers.indexOf('Email'), statusCol = headers.indexOf('Status');
  if (emailCol < 0 || statusCol < 0 || headers.lastIndexOf('Email') !== emailCol ||
      headers.lastIndexOf('Status') !== statusCol) return denied;
  const matches = rows.slice(1).filter(row => Array.isArray(row) &&
    String(row[emailCol] || '').trim().toLowerCase() === email);
  if (matches.length !== 1 || String(matches[0][statusCol] || '').trim().toLowerCase() !== 'active') return denied;
  return {allowed:true, role:'member'};
}
function clubMemberSession_(input) {
  // Feature remains off until the roster/account binding and live tests are approved.
  if (PropertiesService.getScriptProperties().getProperty('BSSC_MEMBER_DASHBOARD_ENABLED') !== 'true') {
    throw new TrainingError('Member dashboard is not yet available.',503);
  }
  // Validate the provider token and private binding; ignore any submitted email or role.
  const identity = memberIdentity_(input,false);
  const settings = PropertiesService.getScriptProperties();
  const pilotUid = String(settings.getProperty('BSSC_MEMBER_DASHBOARD_PILOT_UID') || '').trim();
  // Pilot is closed unless the verified provider UID matches a server-only allowlist entry.
  if (!pilotUid || identity.uid !== pilotUid) throw new TrainingError('Member dashboard access is not available for this account.',403);
  const book = SpreadsheetApp.openById(LMS_BOOK);
  const enrolled = lmsUser_(book,identity.email);
  if (enrolled.row[0] !== identity.enrollmentId) throw new TrainingError('Access unavailable. Contact the club administrator.',403);
  // Check only the authoritative current-year roster in the club time zone. No future-year grants.
  const year = Utilities.formatDate(new Date(),TIME_ZONE,'yyyy');
  const sheet = book.getSheetByName(year);
  if (!sheet) throw new TrainingError('Access unavailable. Contact the club administrator.',403);
  const rows=sheet.getDataRange().getValues();
  const access=clubMemberAccess_(identity,rows);
  if (!access.allowed) throw new TrainingError('Access unavailable. Contact the club administrator.',403);
  return {role:'member',profile:clubMemberProfile_(identity,rows,year),...clubMemberResources_(settings)};
}
function clubMemberDashboardSession(input) {
  try { return clubMemberSession_(input); }
  catch(error) { return memberError_(error); }
}

/** Return only the verified member's own display fields. No contact, address, DOB or other roster rows. */
function clubMemberProfile_(identity,rows,year) {
 if(!clubMemberAccess_(identity,rows).allowed)throw new TrainingError('Access unavailable.',403);
 const headers=rows[0].map(x=>String(x).trim());
 const email=String(identity.email||'').trim().toLowerCase();
 const row=rows.slice(1).find(r=>Array.isArray(r)&&String(r[headers.indexOf('Email')]||'').trim().toLowerCase()===email);
 const field=name=>{const i=headers.indexOf(name);return i>=0&&headers.lastIndexOf(name)===i?String(row[i]??'').trim().slice(0,100):'';};
 const dues=field('Dues Paid').toLowerCase();
 return {firstName:field('First Name'),lastName:field('Last Name'),membershipType:field('Membership Type'),year:String(year),dues:['yes','true','paid'].includes(dues)?'Paid':['no','false','unpaid'].includes(dues)?'Not marked paid':'Not recorded'};
}

/** Return only club-admin-curated links; never proxy files or bypass Drive ACLs. */
function clubMemberResources_(settings) {
 const resources=[];
 const url=String(settings.getProperty('BSSC_MEMBER_BYLAWS_URL')||'').trim();
 if(/^https:\/\/drive\.google\.com\/file\/d\/[A-Za-z0-9_-]{10,}\/(?:view|preview)$/.test(url)) {
   resources.push({title:'Club bylaws',description:'Official club governing document (Drive access required)',url});
 }
 const announcements=[];
 const notice=String(settings.getProperty('BSSC_MEMBER_ANNOUNCEMENT')||'').trim();
 if(notice&&notice.length<=1500)announcements.push({message:notice});
 return {resources,announcements};
}
