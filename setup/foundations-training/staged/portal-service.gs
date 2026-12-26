/** Separate project only: never append this file to the Foundations service. */
const TIME_ZONE='America/New_York';
const LMS_BOOK=PropertiesService.getScriptProperties().getProperty('BSSC_PORTAL_ROSTER_BOOK_ID');
function doGet(){
  const config=portalAuthConfig_();
  if(!config||!LMS_BOOK)return HtmlService.createHtmlOutput('<h1>Members Only is not yet available.</h1>').setTitle('BSSC Members Only');
  // Only the browser Firebase API key is public. Never inject settings/UIDs,
  // spreadsheet IDs or private data. Escape '<' to prevent script termination.
  const publicConfig=JSON.stringify({apiKey:config.apiKey,recoveryEnabled:portalRecoveryEnabled_()}).replace(/</g,'\\u003c');
  return HtmlService.createHtmlOutput(PORTAL_HTML.replace('/*PORTAL_CONFIG*/',()=> 'window.BSSC_STANDALONE_PORTAL_CONFIG='+publicConfig+';'))
    .setTitle('BSSC Members Only').addMetaTag('viewport','width=device-width, initial-scale=1');
}
function portalMemberDashboardSession(input){
  try {
    if (portalPilotIdentityCheck_(input)) return {pilotIdentityVerified:true};
    const result=portalStandaloneDashboard_(input);
    return result?.role==='member'?result:{error:'Members Only is unavailable for this account.'};
  }catch(_){return {error:'Members Only is unavailable for this account.'};}
}


function portalMemberSubmitProfileRequest(input){
  try{return portalSubmitProfileRequest_(input)||{error:"Profile change request unavailable."};}
  catch(_){return {error:"Profile change request unavailable."};}
}
