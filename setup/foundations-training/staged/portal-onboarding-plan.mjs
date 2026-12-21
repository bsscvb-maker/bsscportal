// Offline administrative planning only. Never import into a deployed service.
// Source records must be authoritative, complete and privately reviewed.
// This function cannot provision accounts, send email, write registry state,
// or authorize access. A plan is NOT a role grant.
export function planPortalAccountSetup({email,rosterYear,roster,providerAccounts,providerExportComplete,registry,registryExportComplete,ownerApproved=false,verifiedIdentity=null,reviewTime=null}){
 const result=(step,reason)=>({step,reason,mode:'dry-run',grants:0,invitations:0,accountWrites:0});
 const norm=v=>typeof v==='string'?v.trim().toLowerCase():'';
 const target=norm(email);
 if(!Number.isInteger(rosterYear)||rosterYear<2000||rosterYear>2100||!Array.isArray(roster)||!Array.isArray(providerAccounts)||!Array.isArray(registry)||providerExportComplete!==true||registryExportComplete!==true)
   return result('blocked','Complete roster-year, provider and registry exports required.');
 if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(target)||target.length>254)
   return result('blocked','Invalid roster email.');
 if(roster.some(row=>!row||typeof row.status!=='string'||!row.status.trim())||
    providerAccounts.some(row=>!row||typeof row.uid!=='string'||!row.uid||!norm(row.email)||!['passwordConfigured','disabled'].every(k=>typeof row[k]==='boolean')||(typeof row.emailVerified!=='boolean'&&row.emailVerified!==null))||
    registry.some(row=>!row||typeof row.uid!=='string'||!row.uid||!norm(row.email)||typeof row.status!=='string'))
   return result('blocked','Incomplete or invalid source records.');
 const rosterMatches=roster.filter(row=>norm(row.email)===target);
 if(rosterMatches.length!==1||norm(rosterMatches[0].status)!=='active')return result('blocked','No unique active roster match, including other statuses.');
 const matches=providerAccounts.filter(row=>norm(row.email)===target);
 const bindings=registry.filter(row=>norm(row.email)===target||matches.some(a=>a.uid===row.uid));
 if(matches.length>1||bindings.length>1)return result('blocked','Conflicting provider or private registry identities.');
 if(matches.length===0){
   if(bindings.length)return result('blocked','Existing private binding must be investigated before creating a provider identity.');
   return ownerApproved===true?result('prepare-new-account','Eligible for a privately reviewed account creation request; no account has been created.'):result('await-owner-approval','New account requires separate approval.');
 }
 const account=matches[0],binding=bindings[0];
 if(providerAccounts.filter(a=>a.uid===account.uid).length!==1||account.disabled)return result('blocked','Conflicting or disabled provider account.');
 if(binding&&(binding.uid!==account.uid||norm(binding.email)!==target||!['pending','active'].includes(binding.status)))
   return result('blocked','Mismatched or suspended private account binding.');
 if(binding?.status==='active'){
   return binding.setupComplete===true&&binding.emailOwnershipVerified===true&&account.passwordConfigured&&account.emailVerified&&Number.isSafeInteger(binding.minimumAuthTime)&&binding.minimumAuthTime>=0
     ?result('already-bound','Private active binding exists; live authorization remains mandatory.'):result('blocked','Existing active binding is inconsistent; administrator review required.');
 }
 if(ownerApproved!==true)return result('await-owner-approval','Account setup or binding requires separate approval.');
 if(!account.passwordConfigured)return result('prepare-password-setup','Use a provider-managed one-time setup flow after approved identity review. No email sent.');
 if(account.emailVerified===null)return result('obtain-email-verification-evidence','Provider export did not expose email verification. Require authoritative evidence; do not infer it from password setup or training.');
 if(account.emailVerified!==true)return result('prepare-email-verification','Provider email ownership must be verified before access. No email sent.');
 const verified=verifiedIdentity;
 if(!verified||verified.verified!==true||verified.revoked!==false||verified.emailVerified!==true||verified.uid!==account.uid||norm(verified.email)!==target||!Number.isSafeInteger(verified.authTime)||verified.authTime<=0||!Number.isSafeInteger(reviewTime)||reviewTime<verified.authTime||reviewTime-verified.authTime>300)
   return result('verify-existing-login','Preserve the current password; require a real, fresh provider-verified identity before a private binding can be reviewed.');
 return result('ready-for-binding-review','Verified identity matches the uniquely active roster and provider account. A separate approved binding operation is required.');
}
