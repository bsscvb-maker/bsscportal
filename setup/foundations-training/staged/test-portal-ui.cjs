const fs=require('node:fs');const assert=require('node:assert/strict');const {chromium}=require('playwright');
const source=fs.readFileSync('staged/portal-build/Code.gs','utf8').split('\n')[0];
const html=JSON.parse(source.slice('const PORTAL_HTML='.length,-1));
const names=['Bylaws','Operating Policies','Requirements to Serve','Club Event Request','Internal Funds Request','Join Future Shakers','Ride Incident Report Form','Ride Proposal Form','Tally Sheet'];
const resources=names.map((title,i)=>({title,description:'Synthetic test only',category:i<3?'document':'form',url:i<3?'https://drive.google.com/file/d/synthetic-document-'+i+'/view':'https://docs.google.com/forms/d/e/synthetic-form-'+i+'/viewform'}));
const fixture={role:'member',profile:{firstName:'Test',lastName:'Member',membershipType:'Full',dues:'Paid',year:'2027'},resources,announcements:[]};
const mock='window.BSSC_STANDALONE_PORTAL_CONFIG={apiKey:"synthetic-test-key",recoveryEnabled:false};window.fetch=async()=>({ok:true,json:async()=>({idToken:"synthetic-token"})});window.__fixtureRole="member";window.google={script:{run:{withSuccessHandler(success){return {withFailureHandler(){return {portalMemberDashboardSession(input){success(input.idToken==="synthetic-token"?Object.assign({},'+JSON.stringify(fixture)+',{role:window.__fixtureRole}):{error:"Denied"})}}}}}}}};';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const ctx=await browser.newContext();await ctx.route('**/*',route=>route.abort());const page=await ctx.newPage();fs.mkdirSync('staged/portal-ui-results',{recursive:true});
for(const width of [1440,768,390,320]){
 await page.setViewportSize({width,height:900});await page.setContent(html.replace('/*PORTAL_CONFIG*/',mock),{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:'Welcome, BoneShaker.'}).waitFor();
 assert.equal(await page.locator('.portal-brand-logos img').count(),2);
 assert.equal(await page.locator('.portal-login-bg').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(8, 8, 8)');
 assert.equal(await page.locator('.portal-member-signin').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(19, 19, 19)');
 assert.equal(await page.locator('a[href*="synthetic-form"]').count(),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:'staged/portal-ui-results/login-'+width+'.png',fullPage:true});
 await page.getByLabel('Email address').fill('test@example.invalid');await page.getByLabel('Password').fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('heading',{name:/Good (morning|afternoon|evening), Test\./}).waitFor();
 for(const name of names)assert.equal(await page.getByRole('heading',{name,exact:true}).count(),1,name);
 assert.equal(await page.locator('a[href*="synthetic-document"]').count(),3);assert.equal(await page.locator('a[href*="synthetic-form"]').count(),6);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 const header=page.locator('.club-standalone-header');
 assert.equal(await header.count(),1);assert.equal(await header.getByRole('button',{name:'Sign out'}).count(),1);
 assert.equal(await page.locator('a[href*="admin.html"],a[href*="/bsscportal/index.html"]').count(),0);
 const menu=page.getByRole('button',{name:'Dashboard menu'});
 if(width<=650){
  assert(await menu.isVisible());assert.equal(await menu.getAttribute('aria-expanded'),'false');
  await menu.click();assert.equal(await menu.getAttribute('aria-expanded'),'true');
  assert(await page.getByRole('navigation',{name:'Dashboard sections'}).isVisible());assert(await page.getByRole('navigation',{name:'Dashboard sections'}).getByRole('link',{name:'Public website'}).isVisible());
  await page.getByRole('button',{name:'Club documents',exact:true}).click();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  assert.equal(await page.evaluate(()=>document.activeElement.id),'club-documents');
  await menu.click();await page.keyboard.press('Escape');
  assert.equal(await menu.getAttribute('aria-expanded'),'false');assert(await menu.evaluate(e=>e===document.activeElement));
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }else{assert.equal(await menu.isVisible(),false);}
 await page.screenshot({path:'staged/portal-ui-results/dashboard-'+width+'.png',fullPage:true});
 await page.getByRole('button',{name:'Sign out'}).click();await page.getByRole('heading',{name:'Welcome, BoneShaker.'}).waitFor();assert.equal(await page.locator('a[href*="synthetic-form"]').count(),0);
 // A forged admin response cannot enter the member dashboard, even with private fields.
 await page.evaluate(()=>{window.__fixtureRole='admin'});
 await page.getByLabel('Email address').fill('test@example.invalid');await page.getByLabel('Password').fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('alert').waitFor();assert.equal(await page.locator('a[href*="synthetic-form"],a[href*="synthetic-document"]').count(),0);
 // A member session removed by the backend is cleared on focus recheck.
 await page.evaluate(()=>{window.__fixtureRole='member'});
 await page.getByLabel('Email address').fill('test@example.invalid');await page.getByLabel('Password').fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('heading',{name:/Good (morning|afternoon|evening), Test\./}).waitFor();
 await page.evaluate(()=>{window.__fixtureRole='denied';window.dispatchEvent(new Event('focus'))});
 await page.getByRole('heading',{name:'Welcome, BoneShaker.'}).waitFor();await page.getByRole('alert').waitFor();
 assert.equal(await page.locator('a[href*="synthetic-form"],a[href*="synthetic-document"],.club-standalone-header').count(),0);
 console.log('PASS',width,'dark login, both logo elements, personalized greeting, nine resources, integrated header, role denial, logout and revoked-session cleanup');
}await browser.close();})().catch(e=>{console.error(e);process.exit(1)});
