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
  assert.ok(!/\bfetch\s*\(/.test(fs.readFileSync('oneroad.mjs','utf8')));
});
