const fs=require('node:fs');const assert=require('node:assert/strict');const {chromium}=require('playwright');
const source=fs.readFileSync('staged/portal-build/Code.gs','utf8').split('\n')[0];
const html=JSON.parse(source.slice('const PORTAL_HTML='.length,-1));
const names=['Bylaws','Operating Policies','Requirements to Serve','Club Event Request','Internal Funds Request','Join Future Shakers','Ride Incident Report Form','Ride Proposal Form','Tally Sheet'];
const resources=names.map((title,i)=>({title,description:'Synthetic test only',category:i<3?'document':'form',url:i<3?'https://drive.google.com/file/d/synthetic-document-'+i+'/view':'https://docs.google.com/forms/d/e/synthetic-form-'+i+'/viewform'}));
const fixture={role:'member',profile:{firstName:'Test',lastName:'Member',membershipType:'Full',dues:'Paid',year:'2027',currentOffice:'President'},renewal:{year:'2027',status:'Paid',deadline:'2026-11-03',nextDeadline:'2027-11-02'},contactDetails:{phone:'555-0100',address:'1 Example Street',email:'test@example.invalid',dateOfBirth:'2000-01-01'},editableFields:['phone','address','membershipType'],profileRequestsEnabled:true,resources,announcements:[],attendanceSummary:{year:'2027',count:4,label:'4 events',tier:'Active',matchedEventCount:4,events:[{title:'General Meeting',date:'2027-03-04'},{title:'Bike Night',date:'2027-02-10'},{title:'Club Ride',date:'2027-01-10'},{title:'General Meeting',date:'2027-01-06'}]}};
const mock='window.BSSC_STANDALONE_PORTAL_CONFIG={apiKey:"synthetic-test-key",recoveryEnabled:false};window.fetch=async()=>({ok:true,json:async()=>({idToken:"synthetic-token"})});window.__fixtureRole="member";window.google={script:{run:{withSuccessHandler(success){return {withFailureHandler(){return {portalMemberDashboardSession(input){success(input.idToken==="synthetic-token"?Object.assign({},'+JSON.stringify(fixture)+',{role:window.__fixtureRole}):{error:"Denied"})},portalMemberSubmitProfileRequest(input){window.__changes=input.changes;success({id:"synthetic",status:"Pending review"})}}}}}}}};';
(async()=>{const browser=await chromium.launch({headless:true,args:['--no-sandbox']});const ctx=await browser.newContext();await ctx.route('**/*',route=>route.abort());const page=await ctx.newPage();fs.mkdirSync('staged/portal-ui-results',{recursive:true});
for(const [width,height] of [[1920,1080],[1440,900],[1024,768],[820,1180],[768,1024],[430,932],[390,844],[360,800],[320,568],[844,390]]){
 await page.setViewportSize({width,height});await page.setContent(html.replace('/*PORTAL_CONFIG*/',mock),{waitUntil:'domcontentloaded'});
 await page.getByRole('heading',{name:'Welcome, BoneShaker.'}).waitFor();
 assert.equal(await page.locator('.portal-brand-logos img').count(),2);
 const login=await page.locator('.portal-member-signin').boundingBox();
 assert(login.width<=560.5 && login.width>=Math.min(560,width-40)-1, 'login width '+login.width+' for '+width);
 if(width>=1024)assert.equal(Math.round(login.width),560);
 assert((await page.locator('.portal-brand-logos img').first().boundingBox()).height>=(width>=601?130:90));
 assert((await page.getByLabel('Email address').boundingBox()).height>=52);
 assert((await page.getByRole('button',{name:'Show password'}).boundingBox()).height>=44);
 assert(await page.getByLabel('Password',{exact:true}).evaluate(e=>e.type==='password'&&parseFloat(getComputedStyle(e).fontSize)>=16));
 await page.getByLabel('Password',{exact:true}).fill('synthetic-password');
 await page.getByRole('button',{name:'Show password'}).click();
 assert(await page.getByLabel('Password',{exact:true}).evaluate(e=>e.type==='text'&&e.value==='synthetic-password'));
 await page.getByRole('button',{name:'Hide password'}).click();
 assert(await page.getByLabel('Password',{exact:true}).evaluate(e=>e.type==='password'));
 assert.equal(await page.locator('.portal-login-bg').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(8, 8, 8)');
 assert.equal(await page.locator('.portal-member-signin').evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(19, 19, 19)');
 assert.equal(await page.locator('a[href*="synthetic-form"]').count(),0);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:'staged/portal-ui-results/login-'+width+'.png',fullPage:true});
 await page.getByLabel('Email address').fill('test@example.invalid');await page.getByLabel('Password',{exact:true}).fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('heading',{name:/Good (morning|afternoon|evening), Test\./}).waitFor();
 const nav=page.getByRole('navigation',{name:'Member sections'});
 const go=async label=>{if(width<=900)await page.getByRole('button',{name:'Dashboard menu',exact:true}).click();await nav.getByRole('button',{name:label,exact:true}).click();};
 assert.equal(await page.locator('a[href*="admin.html"],a[href*="/bsscportal/index.html"]').count(),0);
 assert.equal(await page.getByRole('button',{name:'Sign out'}).count(),1);
 if(width<=900){
  const menu=page.getByRole('button',{name:'Dashboard menu',exact:true});
  await menu.click();assert.equal(await menu.getAttribute('aria-expanded'),'true');
  assert(await nav.isVisible());assert.equal(await page.locator('.mh-sidebar').evaluate(e=>getComputedStyle(e).position),'fixed');
  await page.getByRole('button',{name:'Close dashboard menu',exact:true}).click();
  assert.equal(await menu.getAttribute('aria-expanded'),'false');
  await menu.click();await page.keyboard.press('Escape');assert.equal(await menu.getAttribute('aria-expanded'),'false');
 }
 const noOverflow=async()=>assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await noOverflow();
 await go('Club Documents');for(const name of names.slice(0,3))assert.equal(await page.getByRole('heading',{name,exact:true}).count(),1,name);
 assert.equal(await page.locator('a[href*="synthetic-document"]').count(),3);
 await go('Member Forms');for(const name of names.slice(3))assert.equal(await page.getByRole('heading',{name,exact:true}).count(),1,name);
 assert.equal(await page.locator('a[href*="synthetic-form"]').count(),6);
 await go('Membership Card');await noOverflow();assert.equal(await page.locator('.mh-card-name').textContent(),'Test Member');
 await go('My Profile');await noOverflow();assert(await page.getByLabel('Date of birth',{exact:true}).evaluate(x=>x.readOnly));
 await page.getByLabel('Phone number',{exact:false}).fill('757 555 0101');
 await page.getByRole('button',{name:'Submit changes for approval'}).click();
 await page.getByText('Request synthetic · Pending review').waitFor();
 assert.deepEqual(await page.evaluate(()=>window.__changes),{phone:'757 555 0101'});
 assert.equal(await page.getByLabel('Phone number',{exact:false}).inputValue(),'555-0100');
 await go('Dues & Payments');await noOverflow();
 await go('Member Directory');await noOverflow();
 await go('Dashboard');await noOverflow();assert.equal(await page.locator('.mh-attendance-number').textContent(),'4');assert.equal(await page.locator('.mh-feature-grid .mh-mini-card').count(),1);assert.equal(await page.locator('.mh-stats button[data-page="Membership Card"]').count(),0);assert.equal(await page.locator('.mh-month-chart .mh-month').count(),12);assert.deepEqual(await page.locator('.mh-attendance-breakdown strong').allTextContents(),['2','1','1']);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 await page.screenshot({path:'staged/portal-ui-results/dashboard-'+width+'.png',fullPage:true});
 await page.getByRole('button',{name:'Sign out'}).click();await page.getByRole('heading',{name:'Welcome, BoneShaker.'}).waitFor();assert(await page.getByLabel('Password',{exact:true}).evaluate(e=>e.type==='password'&&e.value===''));assert.equal(await page.locator('a[href*="synthetic-form"]').count(),0);
 // A forged admin response cannot enter the member dashboard, even with private fields.
 await page.evaluate(()=>{window.__fixtureRole='admin'});
 await page.getByLabel('Email address').fill('test@example.invalid');await page.getByLabel('Password',{exact:true}).fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('alert').waitFor();assert.equal(await page.locator('a[href*="synthetic-form"],a[href*="synthetic-document"]').count(),0);
 // A member session removed by the backend is cleared on focus recheck.
 await page.evaluate(()=>{window.__fixtureRole='member'});
 await page.getByLabel('Email address').fill('test@example.invalid');await page.getByLabel('Password',{exact:true}).fill('synthetic-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
 await page.getByRole('heading',{name:/Good (morning|afternoon|evening), Test\./}).waitFor();
 await page.evaluate(()=>{window.__fixtureRole='denied';window.dispatchEvent(new Event('focus'))});
 await page.getByRole('heading',{name:'Welcome, BoneShaker.'}).waitFor();await page.getByRole('alert').waitFor();
 assert.equal(await page.locator('a[href*="synthetic-form"],a[href*="synthetic-document"],.member-home').count(),0);
 console.log('PASS',width+'x'+height,'dark login, both logo elements, personalized greeting, nine resources, integrated header, role denial, logout and revoked-session cleanup');
}await browser.close();})().catch(e=>{console.error(e);process.exit(1)});


