const { chromium }=require('playwright');
const fs=require('node:fs');const path=require('node:path');const assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');const origin='https://admin-preview.invalid';
const fixture=[['First Name','Last Name','Email'],['Todd','Example','todd@example.test'],['John','Example','john@example.test']];
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
try{
 for(const width of [1440,768,390,320]){
  const context=await browser.newContext({viewport:{width,height:900}});const page=await context.newPage();
  await page.addInitScript(()=>{window.google={accounts:{oauth2:{initTokenClient:()=>({requestAccessToken(){}}),revoke(){}}}};});
  await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.href==='https://www.googleapis.com/oauth2/v2/userinfo')return route.fulfill({status:route.request().method()==='OPTIONS'?204:200,headers:{'access-control-allow-origin':origin,'access-control-allow-headers':'authorization','access-control-allow-methods':'GET, OPTIONS'},contentType:'application/json',body:route.request().method()==='OPTIONS'?'':JSON.stringify({email:'todd@example.test'})});
   if(u.origin!==origin)return route.abort();
   const file=path.resolve(root,'.'+(u.pathname==='/'?'/index.html':decodeURIComponent(u.pathname)));
   if(!file.startsWith(root+path.sep)||!fs.existsSync(file)||!fs.statSync(file).isFile())return route.abort();
   return route.fulfill({path:file});
  });
  await page.goto(origin+'/',{waitUntil:'domcontentloaded'});
  const heading=page.locator('#operationsOverviewTitle'),subtitle=page.locator('#operationsOverviewSubtitle');
  assert.equal(await heading.textContent(),'Club Command Center');assert.equal(await subtitle.evaluate(e=>e.hidden),true);
  // Test fixture only; the actual page's identity lookup receives the synthetic email above.
  await page.evaluate(async rows=>{accessToken='test-token';document.getElementById('authGate').classList.add('hidden');await commandGreeting.update(rows,accessToken);},fixture);
  assert.match(await heading.textContent(),/^Good (morning|afternoon|evening), Todd\.$/);
  assert.equal(await subtitle.evaluate(e=>e.hidden),false);assert.equal(await subtitle.textContent(),'Club Command Center');
  assert(await heading.evaluate(e=>e.scrollWidth<=e.clientWidth+2),'heading overflows at '+width);
  assert.equal(await page.locator('#operationsOverviewCards article').count(),5);
  await page.evaluate(()=>{accessToken='';clearSession();});
  assert.equal(await heading.textContent(),'Club Command Center');assert.equal(await subtitle.evaluate(e=>e.hidden),true);
  await context.close();console.log('PASS',width,'verified synthetic greeting, existing KPI cards and logout cleanup');
 }
}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
