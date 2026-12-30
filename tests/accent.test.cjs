const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText, file);
const { THEME_BOOTSTRAP } = require('../lib/theme-bootstrap.ts');

function hubBootstrap(page) {
  const html = fs.readFileSync(path.join(__dirname, '..', 'public', 'hub', page), 'utf8');
  const head = html.split(/<link rel="stylesheet"|<\/head>/)[0];
  const script = head.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(script, `${page} needs an inline bootstrap before styles load`);
  return script[1];
}

function restore(script, saved) {
  const attrs = {};
  const documentElement = { setAttribute(name, value) { attrs[name] = value; } };
  const localStorage = { getItem(key) {
    if (saved === null) throw new Error('Storage blocked');
    return saved[key] ?? null;
  } };
  vm.runInNewContext(script, { document: { documentElement }, localStorage });
  return attrs;
}

for (const [page, script] of Object.entries({
  'index.html': hubBootstrap('index.html'),
  'share.html': hubBootstrap('share.html'),
  'theme-bootstrap.ts': THEME_BOOTSTRAP,
})) {
  test(`${page} restores the saved theme and accent before first paint`, () => {
    for (const accent of ['purple', 'teal', 'rose', 'amber', 'blue']) {
      assert.deepEqual(restore(script, { 'cf.theme': 'dark', 'cf.accent': accent }),
        { 'data-theme': 'dark', 'data-accent': accent });
    }
  });

  test(`${page} defaults to periwinkle for missing, blocked or invalid preferences`, () => {
    const defaults = { 'data-theme': 'light', 'data-accent': 'periwinkle' };
    assert.deepEqual(restore(script, {}), defaults);
    assert.deepEqual(restore(script, null), defaults);
    assert.deepEqual(restore(script, { 'cf.theme': 'dark', 'cf.accent': '#abcdef' }),
      { 'data-theme': 'dark', 'data-accent': 'periwinkle' });
  });
}
