const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const code = fs.readFileSync(require('node:path').join(__dirname, 'Code.gs'), 'utf8');
vm.runInNewContext(code + `
  const member = (first, last, email, status = 'Active') => Object.assign(Array(22).fill(''), {
    0: status, 1: last, 2: first, 21: email
  });
  const roster = minutesDirectory_(
    [member('Todd','Humphrey','todd@example.com'), member('Amy','Melfy','amy@example.com'),
     member('James','Henning','shared@example.com'), member('Larraine','Henning','shared@example.com'),
     member('Steve','Leone','steve@example.com'), member('Jeff','Martin','jeff@example.com','Prospect')],
    [['President','Todd Humphrey'], ['Secretary','Amy Melfy'], ['Srg at Arms','James Hennings'],
     ['Vice President','Steve Leone']], [1]
  );
  const president = minutesActor_('todd@example.com', roster);
  const secretary = minutesActor_('amy@example.com', roster);
  const board = minutesActor_('steve@example.com', roster);
  const memberOnly = minutesActor_('shared@example.com', roster);
  const prospect = minutesActor_('jeff@example.com', roster);
  assert.equal(president.president, true);
  assert.equal(secretary.secretary, true);
  assert.equal(board.board, true);
  assert.equal(memberOnly.board, false);
  assert.equal(prospect.member, false);
  assert.equal(minutesActor_('president@boneshakerssocialclub.com', roster).president, true);

  for (const type of ['general','board','emergency']) {
    const record = {type, date:'2026-12-01', status:'draft', draft:'Opening\\nOriginal\\nClosing',
      suggestions:[], history:[], attachment:{id:'private-drive-id',name:'draft.docx'}};
    assert.equal(minutesCanRead_(record, board), false);
    assert.throws(() => minutesTransition_(record,{action:'submit'},secretary,roster),/President/);
    minutesTransition_(record,{action:'submit'},president,roster);
    assert.throws(() => minutesTransition_(record,{action:'return',note:'', suggestions:[
      {start:2,end:2,replacement:'Revised',reason:''},
      {start:2,end:3,replacement:'Conflicting',reason:''}
    ]},secretary,roster),/overlap/);
    minutesTransition_(record,{action:'return',note:'',suggestions:[
      {start:2,end:2,replacement:'Revised',reason:'Correction'},
      {start:3,end:3,replacement:'Other',reason:''}
    ]},secretary,roster);
    assert.throws(() => minutesTransition_(record,{action:'publish',note:'',decisions:{1:'accept'}},president,roster),/every suggestion/);
    minutesTransition_(record,{action:'resubmit',note:'Please recheck',decisions:{1:'accept',2:'decline'}},president,roster);
    assert.equal(record.draft, 'Opening\\nRevised\\nClosing');
    assert.equal(record.history[2].suggestions[1].decision, 'decline');
    minutesTransition_(record,{action:'return',note:'Approved',suggestions:[]},secretary,roster);
    assert.throws(() => minutesTransition_(record,{action:'publish',note:'',decisions:{},audience:'board'},secretary,roster),/President/);
    const audience = type === 'general' ? 'members' : 'board';
    minutesTransition_(record,{action:'publish',note:'',decisions:{},audience},president,roster);
    assert.equal(minutesCanRead_(record, memberOnly), type === 'general');
    assert.equal(minutesCanRead_(record, board), true);
    assert.equal(minutesView_(record, board).publishedText, record.draft);
    assert.equal(minutesView_(record, board).history, undefined);
    assert.equal(minutesView_(record, president).attachment.id, undefined);
    const recipients = minutesRecipients_(record, roster).map(person => person.email);
    assert.equal(recipients.includes('shared@example.com'), type === 'general');
    assert.equal(recipients.includes('jeff@example.com'), false);
    assert.equal(recipients.filter(email => email === 'shared@example.com').length, type === 'general' ? 1 : 0);
  }
`, {assert});
console.log('Minutes review, publication, and roster access tests passed.');
