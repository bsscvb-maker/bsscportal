const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs');
const api=require('./bod-nominations-results.js');
test('years have isolated nomination, candidate and audit sources',()=>{
 for(const year of [2026,2027,2028])assert.deepEqual(api.yearSheets(year),{year,nominations:'BOD Nominations '+year,candidates:'BOD Candidates '+year,audit:'BOD Nomination Changes '+year});
 for(const year of ['2027x',NaN,1999,2101])assert.throws(()=>api.yearSheets(year));
});
const nominationSheet=year=>({properties:{title:'BOD Nominations '+year}});
test('selector includes the active election and nomination sheets but excludes future years',()=>{
 const years=api.availableYears([2024,2026,2027,2028,2035].map(nominationSheet));
 assert.deepEqual(years,[2027,2026,2024]);
 const markup=api.markup(api.buildModel([]),'now','#',false,2026,years);
 assert.match(markup,/Nominations <span>2026<\/span>/);
 assert.match(markup,/<option value="2026" selected>/);
 assert.doesNotMatch(markup,/<option value="2027" selected>/);
});
test('admin reads and recovery use the year captured with the record',()=>{
 const s=fs.readFileSync('bod-nominations-results.js','utf8');
 assert.match(s,/context\.nominationSheet/);assert.match(s,/context\.auditSheet/);
 assert.doesNotMatch(s,/getSheetValues\("'BOD Nominations 2027/);
 assert.match(s,/nominationSheet:names\.nominations,auditSheet:names\.audit/);
});

test('combined selector includes archives alongside years with nomination sheets and the active election',()=>{
 globalThis.BSSCBodElectionHistoryData={2014:{},2015:{},2026:{}};
 try { const years=api.availableYears([2025,2026].map(nominationSheet));assert.deepEqual(years,[2027,2026,2025,2015,2014]);assert.match(api.yearSelector(2014,years),/Board service year/); }
 finally {delete globalThis.BSSCBodElectionHistoryData;}
});
test('historical year delegates before any live sheet access',async()=>{
 const vm=require('node:vm');let historyCall;
 const context={window:{BSSCBodElectionHistoryData:{2026:{}},BSSCBodElectionHistory:{load:(year,years)=>{historyCall={year,years};}}},accessToken:'test-token',globalThis:{},Date};vm.createContext(context);
 vm.runInContext(fs.readFileSync('bod-nominations-results.js','utf8'),context);
 await context.window.BSSCBodNominations.selectYear(2026);
 assert.equal(historyCall.year,2026);assert.ok(historyCall.years.includes(2027));
});
test('membership navigation consolidates saved pins and retires standalone history',()=>{
 const source=fs.readFileSync('index.html','utf8');assert.doesNotMatch(source,/'BOD Election History':\{group:/);assert.match(source,/'BOD Nominations 2027':'Board Elections'/);assert.match(source,/bssc_board_elections_combined_v1/);assert.match(source,/savedPinned=savedPinned.filter\(name=>name!=='BOD Election History'\)/);
});

test('the active year opens from the cold archive selector and shows the published results',async()=>{
 const vm=require('node:vm'),listeners=new Map();
 const target={innerHTML:'',querySelector:selector=>({
  addEventListener(type,handler){listeners.set(selector+':'+type,handler);}
 }),querySelectorAll:()=>[]};
 const status={classList:{remove(){}}};
 let sheetsReads=0;
 const context=vm.createContext({
  window:{BSSCBodElectionHistoryData:{2026:{year:2026,candidates:[]}}},
  accessToken:'fixture',MEMBERSHIP_SPREADSHEET_ID:'fixture',
  currentMembershipSheet:'',moduleLoadingKey:'membership',
  document:{getElementById:id=>({
   membershipContent:target,membershipStatus:status,
   'bod-results-style':{},'bod-history-style':{}
  })[id]??null},
  fetchSheetRead:async()=>{sheetsReads++;return {sheets:[]};},
  getPortalAuditActor:async()=> 'viewer@example.test'
 });
 for(const file of ['bod-nominations-results.js','bod-election-history.js']){
  vm.runInContext(fs.readFileSync(file,'utf8'),context);
 }
 await context.window.BSSCBodNominations.selectYear(2026);
 assert.equal(sheetsReads,0);
 assert.match(target.innerHTML,/<option value="2027"\s*>2027<\/option>/);
 assert.doesNotMatch(target.innerHTML,/2027 Board Election Results/);
 listeners.get('[data-history-year]:change')({target:{value:'2027'}});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(sheetsReads,1);
 assert.match(target.innerHTML,/2027 Board Election Results/);
 assert.match(target.innerHTML,/Austin Reiter/);
 assert.match(target.innerHTML,/Toni Biffle/);
});
