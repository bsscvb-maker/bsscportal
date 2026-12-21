/**
 * Owner-run staging diagnostics only. NOT included in either deployable build.
 * Install as a separate file in the isolated Apps Script project HEAD, run
 * from the editor using the existing owner session, and never deploy it.
 * No credentials, token contents, roster/email/UIDs, or provider bodies logged.
 * No account, sheet, property or mail mutations.
 */
function portalOwnerSecurityDiagnostics_() {
  const report={mode:'owner-only-diagnostic',checks:{}};
  const check=(name,condition)=>{report.checks[name]=condition===true;};
  try {
    const config=portalAuthConfig_(), props=PropertiesService.getScriptProperties();
    check('pilotOnly',!!config&&config.mode==='pilot'&&config.pilotUids.length===1);
    check('recoveryClosed',props.getProperty('BSSC_PORTAL_RECOVERY_MODE')==='closed'&&!portalRecoveryEnabled_());
    if(!report.checks.pilotOnly||!report.checks.recoveryClosed||!LMS_BOOK)throw Error('Unsafe diagnostic mode');
    const rows=portalReadTable_(config.registryBookId,'Portal Accounts',
      ['uid','email','status','setupComplete','emailOwnershipVerified','minimumAuthTime']);
    const binding=rows.length===1?rows[0]:null;
    check('singleApprovedBinding',!!binding&&binding.uid===config.pilotUids[0]&&
      binding.status==='active'&&binding.setupComplete===true&&binding.emailOwnershipVerified===true&&
      Number.isSafeInteger(binding.minimumAuthTime)&&binding.minimumAuthTime>=0&&typeof binding.email==='string'&&!!binding.email.trim());
    if(!report.checks.singleApprovedBinding)throw Error('Invalid staging registry');
    const norm=x=>typeof x==='string'?x.trim().toLowerCase():'';
    const year=portalCurrentRosterYear_();
    const nextYear=String(Number(year)+1);
    for(const [label,y] of [['currentYear',year],['nextYear',nextYear]]){
      const roster=portalReadTable_(LMS_BOOK,y,['Email','Status']);
      const matching=roster.filter(x=>norm(x.Email)===norm(binding.email));
      check(label+'UniqueActivePilot',matching.length===1&&norm(matching[0].Status)==='active');
    }
    const denied=x=>x&&typeof x.error==='string'&&!('role' in x)&&!('profile' in x)&&!('resources' in x)&&!('announcements' in x);
    check('noCredentialDenied',denied(portalMemberDashboardSession({role:'admin'})));
    const now=Math.floor(Date.now()/1000);
    const enc=x=>Utilities.base64EncodeWebSafe(JSON.stringify(x)).replace(/=+$/,'');
    // Deliberately synthetic identity, not a member account or real signature.
    const base={aud:config.projectId,iss:'https://securetoken.google.com/'+config.projectId,
      sub:'synthetic-security-diagnostic',iat:now-10,exp:now+120,auth_time:now-20,
      email:'security-diagnostic@example.invalid',email_verified:true,firebase:{sign_in_provider:'password'}};
    const token=claims=>[enc({alg:'RS256',kid:'synthetic-diagnostic-not-a-real-key'}),enc(claims),'notARealSignature'].join('.');
    check('expiredDenied',denied(portalMemberDashboardSession({idToken:token({...base,exp:now-1})})));
    check('wrongProjectDenied',denied(portalMemberDashboardSession({idToken:token({...base,aud:'other-synthetic-project'})})));
    // Verify actual configured provider rejects a structurally plausible,
    // unsigned-by-provider ID token rather than merely relying on a mock.
    const forged=token(base);
    const result=UrlFetchApp.fetch('https://identitytoolkit.googleapis.com/v1/accounts:lookup?key='+encodeURIComponent(config.apiKey),
      {method:'post',contentType:'application/json',payload:JSON.stringify({idToken:forged}),
       muteHttpExceptions:true,followRedirects:false,validateHttpsCertificates:true});
    let code='';
    try{code=String(JSON.parse(result.getContentText())?.error?.message||'').split(':')[0].trim()}catch(_){}
    check('realProviderRejectedForgery',result.getResponseCode()===400&&['INVALID_ID_TOKEN','INVALID_ARGUMENT','INVALID_CREDENTIAL','INVALID_JWT'].includes(code));
    check('serverDeniedForgedIdentity',denied(portalMemberDashboardSession({idToken:forged,role:'admin'})));
    check('yearStable',portalCurrentRosterYear_()===year);
  }catch(_){report.incomplete=true;}
  report.passed=!report.incomplete&&Object.keys(report.checks).length===11&&Object.values(report.checks).every(Boolean);
  console.log(JSON.stringify(report));
  return report;
}
