(() => {
  'use strict';
  const roles = ['president', 'secretary', 'board', 'member', 'prospect'];
  const role = () => {
    const value = localStorage.getItem('bssc-dev-role');
    return roles.includes(value) ? value : 'president';
  };
  const originalFetch = window.fetch.bind(window);
  const linkBlocked = value => {
    try {
      const url = new URL(value || '/', location.href);
      return url.origin !== location.origin && url.protocol !== 'blob:' && url.protocol !== 'data:';
    } catch {
      return true;
    }
  };

  window.fetch = (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input, location.href);
    if (url.origin === location.origin) return originalFetch(input, init);
    if (url.hostname === 'sheets.googleapis.com' && url.pathname.startsWith('/v4/spreadsheets/')) {
      return originalFetch('/dev/api/sheets' + url.pathname.slice('/v4/spreadsheets'.length) + url.search, init);
    }
    if (/^(www\.)?googleapis\.com$/.test(url.hostname) && url.pathname === '/oauth2/v2/userinfo') {
      return Promise.resolve(Response.json({email: role() + '@example.invalid', verified_email:true}));
    }
    return Promise.resolve(Response.json({ok:false,error:{message:'External integrations are disabled in DEV.'}}, {status: 403}));
  };
  const open = window.open.bind(window);
  window.open = (url, ...args) => {
    if (!linkBlocked(url)) return open(url,...args);
    showBlocked();
    return null;
  };
  document.addEventListener('click', event => {
    const anchor = event.target.closest?.('a[href]');
    if (!anchor || !linkBlocked(anchor.href)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showBlocked();
  },true);
  document.addEventListener('submit', event => {
    if (!linkBlocked(event.target.action)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    showBlocked();
  },true);
  function showBlocked() {
    const message = document.querySelector('[data-dev-status]');
    if (message) message.textContent = 'External links and services are disabled in DEV.';
  }

  window.devPortal = {role};
  if (window.self !== window.top) return;
  document.addEventListener('DOMContentLoaded', () => {
    const header = document.createElement('div');
    header.className = 'dev-ribbon';
    header.innerHTML = '<strong>BSSC DEV</strong><span>Sample data · live integrations off</span><label>Test as <select aria-label="Test as"></select></label><button type="button" data-dev-minutes>Test minutes</button><button type="button" data-dev-outbox>Test outbox</button><span role="status" data-dev-status></span>';
    document.body.prepend(header);
    document.documentElement.classList.add('dev-environment');
    const selector = header.querySelector('select');
    const labels = {president:'President',secretary:'Secretary',board:'Board member',member:'General member',prospect:'Prospect'};
    for (const value of roles) selector.add(new Option(labels[value],value));
    selector.value = role();
    selector.onchange = () => {
      localStorage.setItem('bssc-dev-role',selector.value);
      const url = new URL(location.href);
      if (!url.searchParams.has('minutes')) url.searchParams.set('minutes','archive');
      location.href = url.toString();
      if (url.toString() === location.href) location.reload();
    };
    header.querySelector('[data-dev-minutes]').onclick = () => {
      const url = new URL(location.href);
      url.searchParams.set('minutes','archive');
      if (url.toString() === location.href) {
        window.bsscMinutesWorkflow?.restore();
      } else {
        history.replaceState(history.state,'',url);
        window.bsscMinutesWorkflow?.restore();
      }
    };
    header.querySelector('[data-dev-outbox]').onclick = async () => {
      try {
        const response = await originalFetch('/dev/api/outbox');
        const {outbox, error} = await response.json();
        if (!response.ok) throw Error(error || 'Could not load the outbox.');
        const popup = document.createElement('dialog');
        popup.className = 'dev-outbox';
        popup.innerHTML = '<h2>DEV test outbox</h2><p>These messages are captured here. No email leaves DEV.</p><button type="button">Close</button>';
        popup.querySelector('button').onclick = () => popup.close();
        const list = document.createElement('ul');
        for (const notice of outbox) {
          const row = document.createElement('li');
          const link = document.createElement('a');
          link.href = '/?minutes=' + encodeURIComponent(notice.id);
          link.textContent = notice.subject;
          row.append(link, document.createTextNode(' · ' + notice.to + ' · ' + notice.at.slice(0,16).replace('T',' ')));
          list.append(row);
        }
        if (!outbox.length) list.textContent = 'No test messages yet.';
        popup.append(list);
        document.body.append(popup);
        popup.addEventListener('close', () => popup.remove(), {once:true});
        popup.showModal();
      } catch (error) {
        header.querySelector('[data-dev-status]').textContent = error.message;
      }
    };
  }, {once:true});
})();
