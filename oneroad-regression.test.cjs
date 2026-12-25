const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
test('OneRoad quota logic',async()=>{await import('./oneroad.test.mjs');});
test('OneRoad only extends existing routes and denies unapproved access',()=>{
  const src=fs.readFileSync('index.html','utf8'),nav=fs.readFileSync('portal-navigation.js','utf8');
  const sidebar=src.slice(src.indexOf('<aside class="sidebar"'),src.indexOf('</aside>',src.indexOf('<aside class="sidebar"')));
  const keys=[...sidebar.matchAll(/data-module="([^"]+)"/g)].map(x=>x[1]);
  const expected=['admin','bikenights','bft','records','volunteers','finance','marketplace','merchandiseCatalog','membership','shipments','sponsors','storage','tracker'];
  for(const key of expected)assert.ok(keys.includes(key),key+' route retained');
  assert.ok(nav.includes("['Events',['bikenights','volunteers']]"));
  assert.ok(nav.includes("['Commerce',['marketplace','merchandiseCatalog','shipments']]"));
  assert.ok(nav.includes("group.append(h,...buttons)"));
  assert.ok(nav.includes("key === 'oneroad') return user.isAdmin && user.email === administrator;"));
  assert.ok(nav.includes("key !== 'oneroad' && key !== catalog"));
  assert.ok(nav.includes("view.module==='oneroad'&&!window.BSSCOneRoadAllowed"));
  assert.ok(nav.includes("['home','admin','oneroad'].includes(button.dataset.module)"));
  const monitor=fs.readFileSync('oneroad.mjs','utf8');
  // The former no-network preview now permits only a Google identity check and
  // a project-scoped read-only Monitoring API request; never database writes.
  assert.equal([...monitor.matchAll(/\bfetch\s*\(/g)].length,1);
  assert.ok(monitor.includes("fetch('https://www.googleapis.com/oauth2/v2/userinfo'"));
  assert.ok(monitor.includes('fetcher(monitorUrl(id,start,end,page)'));
  assert.ok(monitor.includes('https://www.googleapis.com/auth/monitoring.read'));
  assert.ok(monitor.includes('https://monitoring.googleapis.com/v3/projects/'));
  assert.ok(monitor.includes('include_granted_scopes:false'));
  assert.ok(monitor.includes('info.verified_email!==true'));
  assert.ok(nav.includes('accessToken===portalToken&&sessionUser?.isAdmin===true&&sessionUser?.email===administrator'));
  assert.ok(!/method\s*:\s*['"](?:POST|PUT|PATCH|DELETE)['"]/.test(monitor));
  assert.ok(!/https:\/\/firestore\.googleapis\.com\/v1/.test(monitor));
});

test('OneRoad private archive logic (synthetic)',()=>{require('./migration/oneroad/usage-archive/archive.test.cjs');});

test('OneRoad restored session still verifies exact identity',()=>{require('node:child_process').execFileSync(process.execPath,['tests/oneroad-session-restore.cjs'],{stdio:'inherit'});});
