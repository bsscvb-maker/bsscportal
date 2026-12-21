/**
 * Editor-only disposable non-member identity test, excluded from all builds.
 * Requires the owner's explicit approval for a specific owner-controlled
 * unused email and one verification email. Never use a member email or
 * existing provider account. Do not deploy this file.
 * No roster/registry writes, no grants, no invitation, no passwords logged.
 * Only the freshly created non-member test account may be deleted.
 */
const PORTAL_DISPOSABLE_CACHE_KEY='BSSC_OWNER_DISPOSABLE_TEST_V1';
function portalDisposableContext_(email) {
  const config=portalAuthConfig_();
  const props=PropertiesService.getScriptProperties();
  if(!config||config.mode!=='pilot'||config.pilotUids.length!==1||
    props.getProperty('BSSC_PORTAL_RECOVERY_MODE')!=='closed'||portalRecoveryEnabled_()||!LMS_BOOK)
    throw Error('Unsafe test mode');
  const norm=x=>typeof x==='string'?x.trim().toLowerCase():'';
  if(email!==norm(email)||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email))throw Error('Invalid test address');
  const year=portalCurrentRosterYear_();
  for(const y of [year,String(Number(year)+1)]){
    if(portalReadTable_(LMS_BOOK,y,['Email','Status']).some(row=>norm(row.Email)===email))throw Error('Roster identity must never be used');
  }
  const registry=portalReadTable_(config.registryBookId,'Portal Accounts',['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime']);
  if(registry.length!==1||registry[0].uid!==config.pilotUids[0]||registry[0].status!=='active'||registry.some(r=>norm(r.email)===email))
    throw Error('Invalid pilot registry');
  return config;
}
function portalDisposableRequest_(config,action,body) {
  const allowed=['signUp','sendOobCode','lookup','delete'];
  if(!allowed.includes(action))throw Error('Unsupported disposable test action');
  const r=UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:'+action+'?key='+encodeURIComponent(config.apiKey),
    {method:'post',contentType:'application/json',payload:JSON.stringify(body),muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
  if(r.getResponseCode()!==200)throw Error('Provider request failed');
  return JSON.parse(r.getContentText());
}
function portalDisposableDenied_(result) {
  return !!result&&typeof result.error==='string'&&!('role' in result)&&!('profile' in result)&&!('resources' in result)&&!('announcements' in result);
}
function portalDisposableDelete_(config,idToken,uid,email){
  const check=portalDisposableRequest_(config,'lookup',{idToken});
  if(!Array.isArray(check.users)||check.users.length!==1||check.users[0].localId!==uid||
    String(check.users[0].email||'').trim().toLowerCase()!==email||config.pilotUids.includes(uid))
    throw Error('Refusing ambiguous deletion');
  portalDisposableRequest_(config,'delete',{idToken});
}
function portalDisposableStart_(email,approved) {
  const report={stage:'start',created:false,unverifiedDenied:false,verificationRequested:false,cleanedUp:false};
  const lock=LockService.getScriptLock();
  if(approved!==true||!lock.tryLock(1000)){console.log(JSON.stringify(report));return report;}
  let created=null,config=null;
  try{
    config=portalDisposableContext_(email);
    const cache=CacheService.getScriptCache();
    if(cache.get(PORTAL_DISPOSABLE_CACHE_KEY))throw Error('Existing test in progress');
    // Fresh random password exists only in execution memory. Never returned,
    // stored, copied into source, or logged. Provider retains its normal hash.
    const password=Utilities.getUuid()+Utilities.getUuid()+'Aa1!';
    created=portalDisposableRequest_(config,'signUp',{email,password,returnSecureToken:true});
    if(String(created.email||'').toLowerCase()!==email||!created.localId||config.pilotUids.includes(created.localId)||!created.idToken||!created.refreshToken)
      throw Error('Ambiguous creation response');
    report.created=true;
    // Cache only the temporary test refresh token; bounded lifetime, never log it.
    cache.put(PORTAL_DISPOSABLE_CACHE_KEY,JSON.stringify({email,uid:created.localId,refreshToken:created.refreshToken}),900);
    report.unverifiedDenied=portalDisposableDenied_(portalMemberDashboardSession({idToken:created.idToken}));
    if(!report.unverifiedDenied)throw Error('Unverified identity was not denied');
    portalDisposableRequest_(config,'sendOobCode',{requestType:'VERIFY_EMAIL',idToken:created.idToken});
    report.verificationRequested=true;
  }catch(_){
    report.incomplete=true;
    if(report.created&&config&&created){
      try{portalDisposableDelete_(config,created.idToken,created.localId,email);CacheService.getScriptCache().remove(PORTAL_DISPOSABLE_CACHE_KEY);report.cleanedUp=true;}catch(_){}
    }
  }finally{lock.releaseLock();}
  console.log(JSON.stringify(report));return report;
}
function portalDisposableFinish_(email,approved) {
  const report={stage:'finish',realVerifiedNonMember:false,verifiedNonMemberDenied:false,cleanedUp:false};
  const lock=LockService.getScriptLock();
  if(approved!==true||!lock.tryLock(1000)){console.log(JSON.stringify(report));return report;}
  let config=null,record=null,idToken=null;
  try{
    config=portalDisposableContext_(email);
    const cache=CacheService.getScriptCache(),raw=cache.get(PORTAL_DISPOSABLE_CACHE_KEY);
    if(!raw)throw Error('Missing temporary test state');
    record=JSON.parse(raw);
    if(record.email!==email||!record.uid||config.pilotUids.includes(record.uid)||!record.refreshToken)throw Error('Mismatched temporary identity');
    const refresh=UrlFetchApp.fetch('https://securetoken.googleapis.com/v1/token?key='+encodeURIComponent(config.apiKey),
      {method:'post',contentType:'application/x-www-form-urlencoded',payload:'grant_type=refresh_token&refresh_token='+encodeURIComponent(record.refreshToken),
       muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
    if(refresh.getResponseCode()!==200)throw Error('Refresh failed');
    const data=JSON.parse(refresh.getContentText());
    if(data.user_id!==record.uid||!data.id_token)throw Error('Mismatched refreshed identity');
    idToken=data.id_token;
    const verified=portalVerifiedIdentity_(idToken,config);
    report.realVerifiedNonMember=!!verified&&verified.verified===true&&verified.revoked===false&&verified.emailVerified===true&&
      verified.uid===record.uid&&verified.email===email&&!config.pilotUids.includes(verified.uid);
    if(report.realVerifiedNonMember)report.verifiedNonMemberDenied=portalDisposableDenied_(portalMemberDashboardSession({idToken,role:'admin'}));
  }catch(_){report.incomplete=true;}
  finally{
    // Cleanup is deliberately restricted to the exact fresh test identity.
    if(config&&record&&idToken){
      try{portalDisposableDelete_(config,idToken,record.uid,email);CacheService.getScriptCache().remove(PORTAL_DISPOSABLE_CACHE_KEY);report.cleanedUp=true;}catch(_){}
    }
    lock.releaseLock();
  }
  report.passed=!report.incomplete&&report.realVerifiedNonMember&&report.verifiedNonMemberDenied&&report.cleanedUp;
  console.log(JSON.stringify(report));return report;
}
