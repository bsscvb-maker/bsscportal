import fs from 'node:fs';
import path from 'node:path';
import {execFileSync} from 'node:child_process';

const read = filename => fs.readFileSync(filename, 'utf8');
const write = (filename, value) => fs.writeFileSync(filename, value);
const source = read('index.html');
const books = new Map(Array.from(source.matchAll(/const ([A-Z_]*SPREADSHEET_ID) = '([^']+)'/g),
  ([, key, id]) => [id, 'dev-' + key.replace('_SPREADSHEET_ID', '').toLowerCase().replaceAll('_', '-')]));
books.set(source.match(/const SPREADSHEET_ID = '([^']+)'/)[1], 'dev-core');
const schemas = JSON.parse(JSON.stringify(Function("return (" + source.match(/const clubSchemas = (\{[\s\S]*?\n    \});/)[1] + ")")()));
const ids = [...new Set(books.values())];
const csp = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; font-src 'self' data:; media-src 'self' blob: data:; frame-src 'self' blob:; object-src 'none'; base-uri 'self'; form-action 'self'; worker-src 'self' blob:; manifest-src 'self'";
const lift = '<meta http-equiv="Content-Security-Policy" content="' + csp + '"><meta name="robots" content="noindex,nofollow"><script src="/dev-shell.js"></script>';
const output = '.devcontainer/output';
fs.rmSync(output, {recursive:true,force:true});
fs.mkdirSync(output + '/server',{recursive:true});
fs.mkdirSync(output + '/client',{recursive:true});
const publishDirs = new Set(['assets','bank-sync','docs','integrations','marketplace','next','training']);
const runtimeExtensions = /\.(?:html|m?js|css|svg|png|webp|jpg|jpeg|gif|json|pdf|docx|mp4|webm|mp3|wav|vtt|woff2?|ico|ttf)$/i;
const tracked = execFileSync('git',['ls-files','-z'],{encoding:'utf8'}).split('\0');
for (const filename of tracked) {
  if (!runtimeExtensions.test(filename) || !fs.existsSync(filename) || !fs.lstatSync(filename).isFile()) continue;
  if (filename.includes('/') && !publishDirs.has(filename.split('/')[0])) continue;
  const target = path.join(output,'client',filename);
  fs.mkdirSync(path.dirname(target),{recursive:true});
  fs.copyFileSync(filename,target);
}
fs.copyFileSync('.devcontainer/portal/dev-shell.js',output + '/client/dev-shell.js');
fs.copyFileSync('.devcontainer/portal/dev-theme.css',output + '/client/dev-theme.css');
for (const name of fs.readdirSync(output + '/client',{recursive:true})) {
  if (!/\.(html|js|css)$/i.test(name)) continue;
  const file = path.join(output + '/client',name);
  let text = read(file);
  for (const [id, alias] of books) text = text.replaceAll(id,alias);
  if (name.endsWith('.html')) {
    text = text.replace(/<head(?: [^>]*)?>/i, match => match + lift)
      .replace(/<script\b[^>]*\bsrc=["']https?:\/\/[^"']+["'][^>]*>\s*<\/script>/gi,'');
  }
  if (name === 'index.html') {
    text = text.replace(/<title>[^<]+<\/title>/i,'<title>BoneShakers Portal DEV</title>')
      .replace(/(<meta name="bssc-minutes-service" content=")[^"]*/, '$1/dev/api/minutes')
      .replace('    initializeGoogleAuth();\n    const clubFramework', `    accessToken = window.devPortal.role();
    document.documentElement.classList.remove('bssc-session-pending');
    document.getElementById('authGate').classList.add('hidden');
    setTimeout(() => { restorePortalView(); startPortalSession(); }, 0);
    const clubFramework`)
      .replace('<meta name="robots" content="noindex,nofollow">','<meta name="robots" content="noindex,nofollow"><link rel="stylesheet" href="/dev-theme.css">')
      .replace("if (accessToken) google.accounts.oauth2.revoke(accessToken, () => {});","if (accessToken) window.google?.accounts?.oauth2?.revoke(accessToken, () => {});")
      .replace("    document.getElementById('signOut').addEventListener('click', () => {", "    document.getElementById('signOut').addEventListener('click', () => {\n      location.reload(); return;");
    text = text.replace(/(<button\b[^>]*\bid="signOut")/i, '$1 hidden');
    if (!text.includes('accessToken = window.devPortal.role();') || !text.includes('content="/dev/api/minutes"')) throw Error('Could not isolate the portal bootstrap');
  }
  if (name === 'minutes-workflow.js') {
    text = text.replace(/\s+return \/\^https:[^\n]+/, "\n    return value === '/dev/api/minutes' ? value : '';")
      .replace("id && /^[0-9a-f-]{36}$/.test(id)", "(id === 'archive' || (id && /^[0-9a-f-]{36}$/.test(id)))")
      .replace("&& endpoint()) open(id);", "&& endpoint()) open(id === 'archive' ? undefined : id);")
      .replace('Each recipient receives a sign-in link.', 'Each notification goes to the DEV outbox.');
    if (!text.includes("return value === '/dev/api/minutes'")) throw Error('Could not configure DEV minutes');
  }
  write(file,text);
}
write(output + '/server/index.mjs', 'const DEV_BOOKS = ' + JSON.stringify(ids) +
  '; const DEV_SCHEMAS = ' + JSON.stringify(schemas) + ';\n' +
  read('setup/minutes-workflow/Code.gs').split('function setupMinutesWorkflow()')[0] +
  read('setup/minutes-workflow/Code.gs').match(/function minutesRequire_\([\s\S]*?(?=function minutesCreate_)/)[0] +
  read('setup/minutes-workflow/Code.gs').match(/function minutesSuggestions_\([\s\S]*?(?=function minutesLink_)/)[0] +
  read('.devcontainer/portal/worker.mjs'));
