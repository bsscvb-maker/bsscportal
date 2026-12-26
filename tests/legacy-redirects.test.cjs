// Test only the retired site's static compatibility entry points. No network or data writes.
'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const routes = {
  "assets/board-election-acceptance.html": "https://boneshakerssocialclub.org/management/assets/board-election-acceptance.html",
  "assets/board-service-requirements.html": "https://boneshakerssocialclub.org/management/assets/board-service-requirements.html",
  "assets/forms-tools/form-01.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-01.html",
  "assets/forms-tools/form-02.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-02.html",
  "assets/forms-tools/form-03.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-03.html",
  "assets/forms-tools/form-04.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-04.html",
  "assets/forms-tools/form-05.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-05.html",
  "assets/forms-tools/form-06.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-06.html",
  "assets/forms-tools/form-07.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-07.html",
  "assets/forms-tools/form-08.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-08.html",
  "assets/forms-tools/form-09.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-09.html",
  "assets/forms-tools/form-10.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-10.html",
  "assets/forms-tools/form-11.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-11.html",
  "assets/forms-tools/form-12.html": "https://boneshakerssocialclub.org/management/assets/forms-tools/form-12.html",
  "assets/governance/bylaws.html": "https://boneshakerssocialclub.org/management/assets/governance/bylaws.html",
  "assets/governance/operating-policies.html": "https://boneshakerssocialclub.org/management/assets/governance/operating-policies.html",
  "index.html": "https://boneshakerssocialclub.org/management/",
  "members-audit.html": "https://boneshakerssocialclub.org/management/members-audit.html",
  "merchandise-catalog/index.html": "https://boneshakerssocialclub.org/management/merchandise-catalog/index.html",
  "minutes-read.html": "https://boneshakerssocialclub.org/management/minutes-read.html",
  "minutes-review.html": "https://boneshakerssocialclub.org/management/minutes-review.html",
  "mobile-layout-qa.html": "https://boneshakerssocialclub.org/management/mobile-layout-qa.html",
  "profile-requests.html": "https://boneshakerssocialclub.org/management/profile-requests.html",
  "setup/foundations-training/index.html": "https://boneshakerssocialclub.org/management/setup/foundations-training/index.html",
  "setup/foundations-training/launch.html": "https://boneshakerssocialclub.org/management/setup/foundations-training/launch.html",
  "setup/foundations-training/next/email-preview.html": "https://boneshakerssocialclub.org/management/setup/foundations-training/next/email-preview.html",
  "setup/governance-certification/setup.html": "https://boneshakerssocialclub.org/management/setup/governance-certification/setup.html",
  "setup/sister-voting/page.html": "https://boneshakerssocialclub.org/management/setup/sister-voting/page.html",
  "shipments.html": "https://boneshakerssocialclub.org/management/shipments.html",
  "task-tracker-command.html": "https://boneshakerssocialclub.org/management/task-tracker-command.html",
  "task-tracker-visible-edit.html": "https://boneshakerssocialclub.org/management/task-tracker-visible-edit.html",
  "task-tracker.html": "https://boneshakerssocialclub.org/management/task-tracker.html",
  "tests/bod-results-design-preview.html": "https://boneshakerssocialclub.org/management/tests/bod-results-design-preview.html",
  "tests/election-summary-layout.html": "https://boneshakerssocialclub.org/management/tests/election-summary-layout.html",
  "tests/year-menu-preview.html": "https://boneshakerssocialclub.org/management/tests/year-menu-preview.html",
  "training/email-preview.html": "https://boneshakerssocialclub.org/management/training/email-preview.html",
  "training/index.html": "https://boneshakerssocialclub.org/management/training/index.html",
  "training/preview.html": "https://boneshakerssocialclub.org/management/training/preview.html"
};
for(const [file, target] of Object.entries(routes)){
  test('legacy route: '+file, ()=>{
    const source = fs.readFileSync(path.join(__dirname,'..',file),'utf8');
    assert.ok(source.includes('<link rel="canonical" href="'+target+'">'));
    assert.ok(source.includes('<a href="'+target+'">'));
    const scripts = [...source.matchAll(/<script>([\s\S]*?)<\/script>/gi)];
    assert.equal(scripts.length,1);
    for (const [search,hash] of [['',''], ['?request=example%20id','#!sample.encoded%2Ftoken'], ['?next=https%3A%2F%2Fexample.invalid%2F','#%23test']]) {
      let actual;
      vm.runInNewContext(scripts[0][1], {window:{location:{search,hash,replace(value){actual=value}}}}, {timeout:1000});
      assert.equal(actual,target+search+hash);
      assert.equal(new URL(actual).origin,'https://boneshakerssocialclub.org');
    }
  });
}
