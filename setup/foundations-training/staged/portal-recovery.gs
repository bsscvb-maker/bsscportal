/**
 * Standalone recovery, disabled by default. The shared Firebase project owns
 * password credentials. The provider's hosted action handler validates and
 * redeems reset codes; the club service never sees a code or new password.
 * Do not enable until the isolated return route and shared-provider action
 * handler are confirmed and an owner-only email test is explicitly approved.
 */
const PORTAL_RECOVERY_RETURN_URL='https://boneshakerssocialclub.org/member-standalone-pilot/';
const PORTAL_RECOVERY_MESSAGE='If your account is eligible, follow the password reset instructions sent to your email. Otherwise, contact the club.';
const PORTAL_RECOVERY_COOLDOWN=10*60;

function portalRecoveryEnabled_() {
  const config=portalAuthConfig_();
  const props=PropertiesService.getScriptProperties();
  return !!config && config.mode==='pilot' && !!LMS_BOOK &&
    props.getProperty('BSSC_PORTAL_RECOVERY_MODE')==='pilot-enabled' &&
    props.getProperty('BSSC_PORTAL_RECOVERY_RETURN_URL')===PORTAL_RECOVERY_RETURN_URL;
}
function portalRecoveryEligible_(email,config) {
  const norm=value=>typeof value==='string'?value.trim().toLowerCase():'';
  const registry=portalReadTable_(config.registryBookId,'Portal Accounts',
    ['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime']);
  const byEmail=registry.filter(row=>norm(row.email)===email);
  if(byEmail.length!==1)return false;
  const row=byEmail[0];
  if(row.uid!==config.pilotUids[0]||registry.filter(a=>a.uid===row.uid).length!==1||
      row.status!=='active'||row.setupComplete!==true||row.emailOwnershipVerified!==true||
      !Number.isSafeInteger(row.minimumAuthTime)||row.minimumAuthTime<0)return false;
  const year=portalCurrentRosterYear_();
  const matches=portalReadTable_(LMS_BOOK,year,['Email','Status']).filter(r=>norm(r.Email)===email);
  return matches.length===1 && norm(matches[0].Status)==='active' && portalCurrentRosterYear_()===year;
}
function portalMemberRequestRecovery(input) {
  // Same response for every address, even on provider/network errors. Never
  // return provider details, account presence, codes, or an eligibility flag.
  const result={message:PORTAL_RECOVERY_MESSAGE};
  try {
    if(!portalRecoveryEnabled_())return result;
    const email=typeof input?.email==='string'?input.email.trim().toLowerCase():'';
    if(email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||email.split('@').length!==2)return result;
    const config=portalAuthConfig_();
    if(!portalRecoveryEligible_(email,config))return result;
    const lock=LockService.getScriptLock();
    if(!lock.tryLock(1000))return result;
    try {
      // Recheck feature flag and live roster/registry inside the lock. Reserve
      // the cooldown before provider I/O; failures cannot trigger a retry storm.
      if(!portalRecoveryEnabled_()||!portalRecoveryEligible_(email,portalAuthConfig_()))return result;
      const props=PropertiesService.getScriptProperties();
      const now=Math.floor(Date.now()/1000),last=props.getProperty('BSSC_PORTAL_RECOVERY_LAST_REQUEST');
      if(last!==null&&last!==undefined&&(!/^\d+$/.test(last)||!Number.isSafeInteger(Number(last))||
        Number(last)>now||now-Number(last)<PORTAL_RECOVERY_COOLDOWN))return result;
      props.setProperty('BSSC_PORTAL_RECOVERY_LAST_REQUEST',String(now));
      // No caller-supplied redirect, request type, provider endpoint, ID, code,
      // template or email HTML. Firebase owns the password reset operation.
      UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:sendOobCode?key='+encodeURIComponent(portalAuthConfig_().apiKey),
        {method:'post',contentType:'application/json',payload:JSON.stringify({requestType:'PASSWORD_RESET',email,continueUrl:PORTAL_RECOVERY_RETURN_URL}),
         muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
    } finally { lock.releaseLock(); }
  } catch (_) { /* Fail closed, without account disclosures or logs. */ }
  return result;
}
