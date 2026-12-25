const { chromium }=require('playwright');
const fs=require('node:fs');const assert=require('node:assert/strict');
const source=fs.readFileSync('oneroad.mjs','utf8');
const nav=fs.readFileSync('portal-navigation.js','utf8');
const group=nav.split('/* Portal-only navigation.')[0];
const moduleNames=['admin','bikenights','bft','records','volunteers','finance','marketplace','merchandiseCatalog','membership','shipments','sponsors','storage','tracker'];
const stub='<html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>body{font-family:Arial;margin:0}.sidebar{max-width:280px;display:flex;flex-direction:column;background:black;color:white}.nav{display:grid}.nav button{color:inherit;background:none}.mobile-more-sheet{display:block}#detailTasks{display:grid;grid-template-columns:repeat(3,1fr);padding:14px}</style></head><body><div id="authGate" class="hidden"></div><aside class="sidebar" id="sidebar"><nav class="nav"><button data-module="admin">Administration</button></nav><nav class="nav" aria-label="Portal modules">'+moduleNames.slice(1).map(k=>'<button data-module="'+k+'">'+k+'</button>').join('')+'</nav></aside><div id="detailTasks"></div><script>const modules={};let moduleLoadingKey="home";window.clicked=[];function showModule(k){clicked.push(k)};document.querySelectorAll("[data-module]").forEach(b=>b.addEventListener("click",()=>showModule(b.dataset.module)));</script><script src="/group.js"></script><script type="module">import * as tracking from "/oneroad.mjs";window.BSSCOneRoad=tracking;tracking.render(document.getElementById("detailTasks"));window.ready=true</script></body></html>';
(async()=>{
 const browser=await chromium.launch({headless:true,args:['--no-sandbox']});
 try{
 const page=await browser.newPage({viewport:{width:1250,height:900}});let err=[];page.on('pageerror',e=>err.push(e.message));
 await page.route('**/*', async route=>{const p=new URL(route.request().url()).pathname;const files={'/':stub,'/group.js':group,'/oneroad.mjs':source};if(Object.hasOwn(files,p))await route.fulfill({body:files[p],contentType:p==='/'?'text/html':'text/javascript'});else await route.abort();});
 await page.goto('http://oneroad.test/');await page.waitForFunction(()=>window.ready);
 assert.equal(await page.locator('.sidebar [data-module]').count(),14);
 assert.equal(await page.locator('[role=group][aria-label=Events] [data-module]').count(),2);
 assert.equal(await page.locator('[role=group][aria-label=Commerce] [data-module]').count(),3);
 await page.locator('[data-module=bikenights]').click();assert.deepEqual(await page.evaluate(()=>clicked),['bikenights']);
 assert.equal(await page.locator('[data-module=oneroad]').isVisible(),false);
 assert.equal(await page.locator('.or-meter').count(),5);assert.equal(await page.locator('[role=meter]').count(),0);
 await page.evaluate(()=>{const sheet=document.createElement('section');sheet.className='mobile-more-sheet';sheet.innerHTML='<div class="mobile-more-grid"><button data-mobile-module="oneroad">BSSC OneRoad</button></div>';document.body.append(sheet);});
 await page.waitForFunction(()=>document.querySelector('[data-mobile-module=oneroad]').hidden);
 assert.equal(await page.locator('[data-mobile-module=oneroad]').isVisible(),false);
 await page.evaluate(()=>window.bsscSyncOneRoadNavigation(true));
 assert.equal(await page.locator('[data-module=oneroad]').isVisible(),true);
 assert.equal(await page.locator('[data-mobile-module=oneroad]').isVisible(),true);
 await page.locator('[data-module=oneroad]').click();assert.deepEqual(await page.evaluate(()=>clicked),['bikenights','oneroad']);
 await page.evaluate(()=>{for(const b of document.querySelectorAll('[aria-label="Commerce"] [data-module]'))b.style.display='none';window.bsscSyncOneRoadNavigation(true);});
 assert.equal(await page.locator('[role=group][aria-label=Commerce]').isVisible(),false);
 let obs=page.locator('fieldset').nth(0).locator('input'),plan=page.locator('fieldset').nth(1).locator('input');
 for(let i=0;i<5;i++){await obs.nth(i).fill(['10000','1000','0','.1','1'][i]);await plan.nth(i).fill(['1000','100','0','0','.1'][i]);}
 await page.getByRole('button',{name:'Assess estimated batch'}).click();
 await page.waitForFunction(()=>document.querySelector('.or-notice').textContent.includes('Within planning headroom'));
 assert.equal(await page.locator('[role=meter]').count(),5);
 assert.equal(await page.locator('.or-meter.green').count(),5);
 await plan.nth(0).fill('30000');await page.getByRole('button',{name:'Assess estimated batch'}).click();
 assert.match(await page.locator('.or-notice').innerText(),/HOLD/);
 await obs.nth(0).fill('35000');await plan.nth(0).fill('100');await page.getByRole('button',{name:'Assess estimated batch'}).click();
 assert.match(await page.locator('.or-notice').innerText(),/CAUTION/);assert.equal(await page.locator('.or-meter.yellow').count(),1);
 await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
 await page.getByRole('button',{name:'Clear snapshot'}).click();assert.equal(await page.locator('[role=meter]').count(),0);
 await page.evaluate(()=>document.getElementById('authGate').classList.remove('hidden'));await page.waitForFunction(()=>!window.BSSCOneRoadAllowed);
 assert.equal(await page.locator('[data-module=oneroad]').isVisible(),false);assert.equal(await page.locator('[data-mobile-module=oneroad]').isVisible(),false);
 assert.equal(err.length,0,err.join('\n'));
 assert.ok(nav.includes("key === 'oneroad') return user.isAdmin && user.email === administrator;"));
 assert.ok(nav.includes("key !== 'oneroad' && key !== catalog"));
 assert.ok(nav.includes("view.module==='oneroad'&&!window.BSSCOneRoadAllowed"));
 console.log('OneRoad isolated browser QA passed: groups, preserved click handlers, admin visibility, mobile, blank/current/yellow/red gauge states, reset and logout.');
 }finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
