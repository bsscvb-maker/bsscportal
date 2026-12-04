(() => {
  const types = {general: 'General', board: 'Board', emergency: 'Emergency'};
  const statuses = {draft: 'Draft', secretary: 'Secretary review', president: 'President decision', published: 'Published'};
  let dialog;
  let state;
  let openRequest = 0;

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function button(text, handler, primary = false) {
    const node = element('button', text, primary ? 'open-btn' : 'sponsor-tab');
    node.type = 'button';
    node.addEventListener('click', handler);
    return node;
  }

  function field(label, control) {
    const node = element('label', label);
    node.append(control);
    return node;
  }

  function input(type, maxLength) {
    const node = element('input');
    node.type = type;
    if (maxLength) node.maxLength = maxLength;
    return node;
  }

  function textarea(rows, maxLength) {
    const node = element('textarea');
    node.rows = rows;
    node.maxLength = maxLength;
    return node;
  }

  function select(options) {
    const node = element('select');
    for (const [value, label] of Object.entries(options)) {
      node.add(new Option(label, value));
    }
    return node;
  }

  function panel(title) {
    const node = element('section', '', 'minutes-flow-card');
    node.append(element('h3', title));
    return node;
  }

  function actions(...buttons) {
    const node = element('div', '', 'minutes-flow-actions');
    node.append(...buttons);
    return node;
  }

  function message(text, error = false) {
    const node = dialog.querySelector('[data-flow-status]');
    node.textContent = text;
    node.classList.toggle('flow-error', error);
  }

  function endpoint() {
    const value = document.querySelector('meta[name="bssc-minutes-service"]')?.content;
    return /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+\/s|macros\/s)\/[\w-]+\/exec$/.test(value || '') ? value : '';
  }

  async function request(action, data = {}) {
    const url = endpoint();
    if (!url) throw Error('The minutes service is awaiting activation.');
    if (!accessToken) throw Error('Sign in to the portal to view meeting minutes.');
    const response = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'text/plain;charset=UTF-8'},
      body: JSON.stringify({action, token: accessToken, ...data}),
      signal: AbortSignal.timeout(45000)
    });
    if (!response.ok) throw Error('The minutes service is temporarily unavailable.');
    const result = await response.json();
    if (!result.ok) throw Error(result.error || 'The minutes service could not complete this request.');
    return result;
  }

  function run(task) {
    return async event => {
      const owner = dialog;
      if (owner.dataset.busy) return;
      owner.dataset.busy = 'true';
      const control = event?.currentTarget;
      if (control) control.disabled = true;
      message('Working…');
      try {
        await task();
        if (dialog === owner && dialog.querySelector('[data-flow-status]').textContent === 'Working…') message('');
      } catch (error) {
        if (dialog === owner) message(error.message, true);
      } finally {
        delete owner.dataset.busy;
        if (control?.isConnected) control.disabled = false;
      }
    };
  }

  function screen(title, subtitle) {
    const body = dialog.querySelector('[data-flow-body]');
    body.replaceChildren(element('h2', title), element('p', subtitle, 'minutes-flow-subtitle'));
    body.firstElementChild.id = 'minutes-flow-title';
    return body;
  }

  function rowList(records, body) {
    for (const record of records) {
      const row = element('article', '', 'minutes-flow-record');
      const details = element('div');
      details.append(element('h3', record.title), element('p', types[record.type] + ' · ' + record.date));
      const status = element('span', statuses[record.status], 'minutes-flow-status');
      row.append(details, status, button('Open', run(() => openRecord(record.id))));
      body.append(row);
    }
    if (!records.length) body.append(element('p', 'No minutes to display.'));
  }

  async function showList() {
    state = await request('list');
    const {actor, records, secretary} = state;
    const body = screen('Meeting minutes', 'Review drafts and read published minutes.');
    if (actor.president) {
      body.append(actions(button('Upload draft', drawCreate, true)));
      if (secretary) body.append(element('p', 'Current Secretary · ' + secretary));
    }
    const filters = actions();
    const type = select({'': 'All meeting types', ...types});
    const status = select(actor.president || actor.secretary ? {'': 'All statuses', ...statuses} : {published: 'Published'});
    filters.append(field('Meeting type', type), field('Status', status));
    const list = element('div');
    const filter = () => {
      list.replaceChildren();
      rowList(records.filter(record => (!type.value || record.type === type.value) &&
        (!status.value || record.status === status.value)), list);
    };
    type.onchange = status.onchange = filter;
    body.append(filters, list);
    filter();
  }

  function readFile(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error('Could not read the file.'));
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(file);
    });
  }

  function drawCreate() {
    message('');
    const body = screen('Upload meeting minutes', 'The draft stays in the review queue until you publish it.');
    const form = element('form', '', 'minutes-flow-card');
    const type = select(types);
    const date = input('date');
    const title = input('text', 120);
    const file = input('file');
    file.accept = '.pdf,.docx,.txt';
    const editable = textarea(9, 60000);
    const id = crypto.randomUUID();
    date.required = title.required = file.required = true;
    const save = button('Save draft', () => {}, true);
    save.type = 'submit';
    form.append(field('Meeting type', type), field('Meeting date', date), field('Title', title), field('Source document', file));
    form.append(field('Editable minutes', editable), element('p', 'Word and text files can supply the review text automatically. For PDFs, paste the full text here.'), actions(save, button('Cancel', run(showList))));
    form.onsubmit = event => {
      event.preventDefault();
      run(async () => {
        save.disabled = true;
        try {
          const source = file.files[0];
          if (!source || source.size > 5242880) throw Error('Choose a file up to 5 MB.');
          const data = await readFile(source);
          const {record} = await request('create', {id, date: date.value, type: type.value, title: title.value, name: source.name, data, text: editable.value});
          drawRecord(record);
        } finally {
          save.disabled = false;
        }
      })(event);
    };
    body.append(form);
  }

  async function original(record) {
    const result = await request('original', {id: record.id});
    const bytes = Uint8Array.from(atob(result.data), char => char.charCodeAt(0));
    const url = URL.createObjectURL(new Blob([bytes], {type: result.mime}));
    const link = element('a');
    link.href = url;
    link.download = result.name;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  function drawSecretary(record) {
    const box = panel('Secretary review');
    const notes = textarea(3, 2000);
    const suggestions = element('div');
    const add = button('Add suggested edit', () => {
      const row = element('fieldset', '', 'minutes-flow-suggestion');
      const start = input('number');
      const end = input('number');
      const replacement = textarea(3, 10000);
      const reason = textarea(2, 1500);
      start.min = end.min = 1;
      start.max = end.max = record.draft.split('\n').length;
      row.append(element('legend', 'Suggested edit'), field('First line', start), field('Last line', end), field('Replacement text', replacement), field('Reason (optional)', reason), button('Remove', () => row.remove()));
      row.collect = () => ({start: start.valueAsNumber, end: end.valueAsNumber, replacement: replacement.value, reason: reason.value});
      suggestions.append(row);
      start.focus();
    });
    box.append(element('p', 'Use the numbered draft above to select the lines. Leave replacement text blank to delete those lines.'),
      suggestions, actions(add), field('Review note (optional)', notes),
      actions(button('Return to President', run(() => change(record, 'return', {
        note: notes.value, suggestions: Array.from(suggestions.children, row => row.collect())
      })), true)));
    return box;
  }

  function drawPresident(record) {
    const box = panel('President decision');
    const decisionFields = new Map();
    if (record.secretaryNote) box.append(element('p', record.secretaryNote, 'minutes-flow-text'));
    if (!record.suggestions.length) box.append(element('p', 'The Secretary returned these minutes without suggested edits.'));
    for (const suggestion of record.suggestions) {
      const card = element('fieldset', '', 'minutes-flow-suggestion');
      card.append(element('legend', 'Lines ' + suggestion.start + '–' + suggestion.end));
      const changes = element('div', '', 'minutes-flow-compare');
      for (const [label, value] of [['Original', suggestion.original], ['Suggested', suggestion.replacement || '(Delete these lines)']]) {
        const block = element('div');
        block.append(element('h4', label), element('p', value, 'minutes-flow-text'));
        changes.append(block);
      }
      card.append(changes);
      if (suggestion.reason) card.append(element('p', suggestion.reason, 'minutes-flow-text'));
      const selectDecision = select({'': 'Choose a decision', accept: 'Accept', decline: 'Decline'});
      decisionFields.set(suggestion.id, selectDecision);
      card.append(field('Decision', selectDecision));
      box.append(card);
    }
    const note = textarea(3, 2000);
    const audience = select({members: 'Active membership', board: 'Board only'});
    audience.value = record.type === 'general' ? 'members' : 'board';
    const values = () => ({audience: audience.value, note: note.value, decisions: Object.fromEntries(Array.from(decisionFields, ([id, field]) => [id, field.value]))});
    const buttons = actions(button('Send back to Secretary', run(() => change(record, 'resubmit', values()))),
      button('Approve & publish', run(async () => {
        const published = await change(record, 'publish', values());
        try {
          await drawRecipients(published);
        } catch (error) {
          message('Published. Open the recipient preview to try again.', true);
        }
      }), true));
    box.append(field('Decision note (optional)', note), field('Publishing audience', audience), buttons);
    return box;
  }

  async function drawRecipients(record) {
    const result = await request('recipients', {id: record.id});
    const body = screen('Notify recipients', record.title);
    const entries = result.delivery?.entries || {};
    const pending = result.recipients.filter(person => !entries[person.email]).length;
    const uncertain = result.recipients.filter(person => entries[person.email] === 'sending').length;
    const box = panel(result.recipients.length + ' eligible · ' + pending + ' ready to email');
    box.append(element('p', 'Each recipient receives a sign-in link. ' + (record.audience === 'members' ? 'Audience: active members.' : 'Audience: current Board members.')));
    if (result.missing?.length) box.append(element('p', 'These Board members need a unique roster email for private access: ' + result.missing.join(', ') + '.'));
    if (uncertain) box.append(element('p', uncertain + ' delivery outcome(s) could not be confirmed. Those messages are held to avoid duplicates.'));
    const list = element('ul', '', 'minutes-flow-recipient-list');
    result.recipients.forEach(person => list.append(element('li', person.name + ' · ' + person.email + (entries[person.email] === 'sent' ? ' · Sent' : ''))));
    box.append(list);
    const send = button('Send ' + pending + ' notification' + (pending === 1 ? '' : 's'), run(async () => {
      const response = await request('notify', {id: record.id, version: result.version, fingerprint: result.fingerprint});
      await drawRecipients(response.record);
    }), true);
    send.disabled = !pending;
    body.append(box, actions(send, button('Back to published minutes', () => drawRecord(record))));
  }

  async function change(record, action, values = {}) {
    const response = await request(action, {id: record.id, version: record.version, ...values});
    drawRecord(response.record);
    return response.record;
  }

  function drawRecord(record) {
    const {actor} = state;
    const body = screen(record.title, types[record.type] + ' meeting · ' + record.date + ' · ' + statuses[record.status]);
    const menu = actions(button('All minutes', run(showList)));
    body.append(menu);
    if (record.attachment) menu.append(button('Download original', run(() => original(record))));
    if (record.status === 'published' && actor.president) menu.append(button('Preview and notify recipients', run(() => drawRecipients(record)), true));
    const paper = panel(record.status === 'published' ? 'Approved minutes' : 'Current draft');
    if (record.status === 'published') {
      paper.append(element('div', record.publishedText, 'minutes-flow-text'));
    } else {
      const text = element('ol', '', 'minutes-flow-lines');
      record.draft.split('\n').forEach(line => text.append(element('li', line || ' ')));
      paper.append(text);
    }
    body.append(paper);
    if (record.status === 'draft' && actor.president) {
      body.append(actions(button('Submit to Secretary', run(() => change(record, 'submit')), true)));
    }
    if (record.status === 'secretary' && actor.secretary) body.append(drawSecretary(record));
    if (record.status === 'president' && actor.president) body.append(drawPresident(record));
    if (['queued','failed'].includes(record.reviewNotice?.state)) {
      body.append(actions(button('Retry review notice', run(() => change(record, 'retryReviewNotice')))));
    } else if (record.reviewNotice?.state === 'sending') {
      body.append(element('p', 'The review is ready. Email delivery could not be confirmed.'));
    }
    if (record.history?.length) {
      const history = element('details', '', 'minutes-flow-card');
      history.append(element('summary', 'Review history'));
      const labels = {submit:'Submitted to Secretary', return:'Returned to President', resubmit:'Sent back to Secretary', publish:'Approved and published'};
      for (const item of record.history) {
        history.append(element('p', labels[item.action] + ' · ' + new Date(item.date).toLocaleString() + ' · ' + item.actor));
        if (item.note) history.append(element('p', item.note, 'minutes-flow-text'));
        for (const suggestion of item.suggestions || []) {
          history.append(element('p', 'Lines ' + suggestion.start + '–' + suggestion.end + ' · ' + (suggestion.decision === 'accept' ? 'Accepted' : 'Declined') + '\nOriginal: ' + suggestion.original + '\nSuggested: ' + suggestion.replacement, 'minutes-flow-text'));
        }
      }
      body.append(history);
    }
  }

  async function openRecord(id) {
    const result = await request('get', {id});
    drawRecord(result.record);
  }

  function open(id) {
    if (dialog?.dataset.busy) return;
    const opening = ++openRequest;
    if (dialog?.open) dialog.close();
    const owner = element('dialog', '', 'minutes-flow-dialog');
    dialog = owner;
    owner.setAttribute('aria-labelledby', 'minutes-flow-title');
    const top = element('header', '', 'minutes-flow-header');
    top.append(element('span', 'BONESHAKERS SOCIAL CLUB'), button('Close', () => { if (!owner.dataset.busy) owner.close(); }));
    const status = element('p', '');
    status.setAttribute('role', 'status');
    status.setAttribute('data-flow-status', '');
    const body = element('div');
    body.setAttribute('data-flow-body', '');
    owner.append(top, status, body);
    document.body.append(owner);
    owner.addEventListener('cancel', event => { if (owner.dataset.busy) event.preventDefault(); });
    owner.addEventListener('close', () => {
      owner.remove();
      const url = new URL(location.href);
      if (url.searchParams.has('minutes')) {
        url.searchParams.delete('minutes');
        history.replaceState(history.state, '', url);
      }
    }, {once: true});
    owner.showModal();
    screen('Meeting minutes', 'Loading the minutes workspace…');
    run(async () => {
      await showList();
      if (id && opening === openRequest && owner.open) await openRecord(id);
    })();
  }

  function restore() {
    const id = new URLSearchParams(location.search).get('minutes');
    if (id && /^[0-9a-f-]{36}$/.test(id) && !dialog?.open && endpoint()) open(id);
  }

  function attach(navigation) {
    if (!navigation || !endpoint() || navigation.querySelector('[data-flow-open]')) return;
    const openButton = button('Review & published minutes', () => open(), true);
    openButton.dataset.flowOpen = '';
    navigation.append(openButton);
  }

  window.bsscMinutesWorkflow = {attach, restore};
  document.getElementById('authGate') && new MutationObserver(() => {
    if (!document.getElementById('authGate').classList.contains('hidden')) dialog?.close();
  }).observe(document.getElementById('authGate'), {attributes:true, attributeFilter:['class']});
})();
