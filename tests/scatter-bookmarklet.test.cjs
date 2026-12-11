// The Connect bookmarks run on Scoir's and Maia's pages: they must hand the session only to Forge's popup.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');

const FORGE = 'https://forge.test';

function loadConnect() {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'hub', 'ScatterConnect.jsx'), 'utf8');
  const js = ts.transpileModule(src, { compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.None, jsx: ts.JsxEmit.React } }).outputText;
  const window = { CollegeForgeDesignSystem_e95e63: { Button: () => null } };
  vm.runInNewContext(`(() => {${js}})()`, { window, React: {} });
  return window.cfScatterConnect;
}

/** Run a javascript: bookmark on a fake page; returns what it posted and to where. */
function runBookmark(code, { host, cookie = '' }) {
  const posted = [];
  const alerts = [];
  const listeners = [];
  const popup = { postMessage: (msg, origin) => posted.push({ msg, origin }) };
  const win = {
    open: (url) => { win.opened = url; return popup; },
    addEventListener: (type, fn) => listeners.push(fn),
    removeEventListener: (type, fn) => listeners.splice(listeners.indexOf(fn), 1),
  };
  const ctx = { window: win, location: { hostname: host }, document: { cookie, createElement: () => ({}), body: { appendChild() {} } }, alert: (m) => alerts.push(m), decodeURIComponent };
  vm.runInNewContext(decodeURIComponent(code.replace(/^javascript:/, '')), ctx);
  const send = (event) => [...listeners].forEach((fn) => fn(event));
  return { posted, alerts, popup, send, win };
}

test('the Scoir bookmark hands the bearer cookie only to the Forge popup, once it is ready', () => {
  const { connectBookmarklet } = loadConnect();
  const code = connectBookmarklet(FORGE, 'scoir');
  const page = runBookmark(code, { host: 'app.scoir.com', cookie: 'theme=dark; bearer=s3cret%2Btoken' });
  assert.equal(page.win.opened, `${FORGE}/hub/scatter-connect.html?platform=scoir`);
  assert.equal(page.posted.length, 0, 'nothing is sent before the popup asks');
  page.send({ origin: 'https://evil.example', source: page.popup, data: { type: 'cf-connect:ready' } });
  page.send({ origin: FORGE, source: {}, data: { type: 'cf-connect:ready' } });
  assert.equal(page.posted.length, 0, 'other origins and windows get nothing');
  page.send({ origin: FORGE, source: page.popup, data: { type: 'cf-connect:ready' } });
  assert.deepEqual(JSON.parse(JSON.stringify(page.posted)), [{ msg: { type: 'cf-connect', platform: 'scoir', token: 's3cret+token' }, origin: FORGE }]);
  page.send({ origin: FORGE, source: page.popup, data: { type: 'cf-connect:ready' } });
  assert.equal(page.posted.length, 1, 'sent once');
});

test('the Scoir bookmark refuses other sites and reports a missing sign-in', () => {
  const { connectBookmarklet } = loadConnect();
  const code = connectBookmarklet(FORGE, 'scoir');
  const elsewhere = runBookmark(code, { host: 'evil.example', cookie: 'bearer=x' });
  assert.equal(elsewhere.win.opened, undefined);
  assert.equal(elsewhere.alerts.length, 1);
  const signedOut = runBookmark(code, { host: 'app.scoir.com', cookie: 'theme=dark' });
  signedOut.send({ origin: FORGE, source: signedOut.popup, data: { type: 'cf-connect:ready' } });
  assert.equal(signedOut.posted[0].msg.type, 'cf-connect:error');
});

test('the Maia bookmark opens the popup and loads Forge’s connect script', () => {
  const { connectBookmarklet } = loadConnect();
  const page = runBookmark(connectBookmarklet(FORGE, 'maia'), { host: 'app.maialearning.com' });
  assert.equal(page.win.opened, `${FORGE}/hub/scatter-connect.html?platform=maia`);
  assert.equal(page.win.__cfConnectPopup, page.popup);
});

test('the Maia connect script sends the refresh token with the session, only to the Forge popup', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'maia', 'connect.js'), 'utf8');
  const posted = [];
  const listeners = [];
  const popup = { closed: false, postMessage: (msg, origin) => posted.push({ msg, origin }) };
  let loaded = null;
  const store = { userRefreshKey: JSON.stringify('rrr.sss.ttt'), userAccessKey: '"aaa.bbb.ccc"' };
  const helpers = {
    readSession: () => ({ token: 'aaa.bbb.ccc', schools: [{ id: '22' }], studentUid: '9001' }),
    findJwt: (v) => (typeof v === 'string' && /^[\w-]+\.[\w-]+\.[\w-]+$/.test(v) ? v : null),
  };
  const window = { __cfConnectPopup: popup, addEventListener: (t, fn) => listeners.push(fn), removeEventListener: (t, fn) => listeners.splice(listeners.indexOf(fn), 1) };
  const document = { currentScript: { src: `${FORGE}/maia/connect.js?v=1` }, createElement: () => ({}), body: { appendChild: (s) => { loaded = s; } } };
  const localStorage = { getItem: (k) => (k in store ? store[k] : null) };
  vm.runInNewContext(src, { window, document, localStorage, location: { hostname: 'app.maialearning.com' }, alert() {}, URL });
  window.__CF_MAIA_HELPERS__ = helpers;
  loaded.onload();
  [...listeners].forEach((fn) => fn({ origin: 'https://evil.example', source: popup, data: { type: 'cf-connect:ready' } }));
  assert.equal(posted.length, 0);
  [...listeners].forEach((fn) => fn({ origin: FORGE, source: popup, data: { type: 'cf-connect:ready' } }));
  assert.equal(posted.length, 1);
  assert.equal(posted[0].origin, FORGE);
  assert.equal(posted[0].msg.refreshToken, 'rrr.sss.ttt');
  assert.equal(posted[0].msg.token, 'aaa.bbb.ccc');
});

test('the popup forwards the refresh token to the connect route', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', 'public', 'hub', 'scatter-connect.js'), 'utf8');
  assert.match(src, /refreshToken:\s*message\.refreshToken/);
});
