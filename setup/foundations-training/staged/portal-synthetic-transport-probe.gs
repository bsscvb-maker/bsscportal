// Disposable, synthetic transport probe. NO real accounts, services or data.
function doGet() {
  return HtmlService.createHtmlOutput(`<!doctype html><html lang="en"><head><meta name="robots" content="noindex,nofollow"><title>Synthetic transport test</title></head><body><h1>Synthetic hosting test</h1><p>No real member data or credentials.</p><button id="run">Run synthetic checks</button><p id="result" role="status">Not run</p><script>
document.getElementById('run').onclick=async function(){
 const result=document.getElementById('result');result.textContent='Running';
 const call=x=>new Promise((resolve,reject)=>google.script.run.withSuccessHandler(resolve).withFailureHandler(reject).portalSyntheticRpc(x));
 try{
  const denied=await call({role:'admin'});
  const allowed=await call({evidence:'synthetic-only',role:'admin'});
  const bad=await call({evidence:'incorrect',role:'member'});
  const ok=denied.allowed===false&&denied.role===null&&allowed.allowed===true&&allowed.role==='member'&&bad.allowed===false;
  result.textContent=ok?'PASS: anonymous transport and three synthetic RPC checks':'FAIL: synthetic RPC contract';
 }catch(_){result.textContent='FAIL: transport unavailable';}
};
</script></body></html>`).setTitle('Synthetic transport test').addMetaTag('viewport','width=device-width, initial-scale=1');
}
function portalSyntheticRpc(input) {
  return privateSyntheticDecision_(input);
}
function privateSyntheticDecision_(input) {
  return input && input.evidence==='synthetic-only'?{allowed:true,role:'member'}:{allowed:false,role:null};
}
