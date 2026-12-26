/**
 * Standalone member access policy, staging only. No public endpoint, credentials,
 * live member data, mutations, invitations or admin grants.
 * The trusted adapter MUST verify provider token signature, issuer, audience,
 * expiry, revocation/disabled status and email ownership before calling this.
 * Never pass browser-submitted claims, role, registry or roster to this function.
 */
// A bounded cohort includes the original pilot and at most four other people.
function portalValidCohort_(config) {
 const uids=config?.cohortUids, pilot=config?.pilotUids;
 const validUid=uid=>typeof uid==='string'&&/^[A-Za-z0-9_-]{1,128}$/.test(uid);
 return Array.isArray(pilot)&&pilot.length===1&&validUid(pilot[0])&&
   Array.isArray(uids)&&uids.length>=2&&uids.length<=5&&uids.every(validUid)&&
   new Set(uids).size===uids.length&&uids.includes(pilot[0]);
}
function portalConfiguredUidAllowed_(config,uid) {
 if(config?.mode==='pilot')return Array.isArray(config.pilotUids)&&config.pilotUids.length===1&&config.pilotUids[0]===uid;
 if(config?.mode==='cohort')return portalValidCohort_(config)&&config.cohortUids.includes(uid);
 return false;
}
function portalMemberAccess_(verified, registry, roster, config) {
 const deny=()=>({allowed:false,role:null});
 const norm=x=>String(x||'').trim().toLowerCase();
 if(!config||!['pilot','cohort'].includes(config.mode))return deny();
 if(!verified||verified.verified!==true||verified.revoked!==false||verified.emailVerified!==true||!verified.uid||!norm(verified.email))return deny();
 if(!portalConfiguredUidAllowed_(config,verified.uid))return deny();
 if(!Array.isArray(registry)||!Array.isArray(roster))return deny();
 const email=norm(verified.email);
 const matches=registry.filter(x=>x&&x.uid===verified.uid);
 const byEmail=registry.filter(x=>x&&norm(x.email)===email);
 if(matches.length!==1||byEmail.length!==1||matches[0]!==byEmail[0])return deny();
 const account=matches[0];
 if(account.status!=='active'||account.setupComplete!==true||account.emailOwnershipVerified!==true)return deny();
 if(!Number.isSafeInteger(verified.authTime)||verified.authTime<=0||!Number.isSafeInteger(account.minimumAuthTime)||account.minimumAuthTime<0||verified.authTime<account.minimumAuthTime)return deny();
 // Roster identity remains an exact, unambiguous match across ALL statuses.
 const members=roster.filter(x=>x&&norm(x.email)===email);
 if(members.length!==1||norm(members[0].status)!=='active')return deny();
 // No training enrollment, payment or office title may grant access or elevate privileges.
 return {allowed:true,role:'member'};
}
