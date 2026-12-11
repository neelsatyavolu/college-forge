const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const Module = require('node:module');
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  if (!request.startsWith('@/')) return resolve.call(this, request, ...args);
  const file = path.join(__dirname, '..', request.slice(2));
  return resolve.call(this, /\.(js|json)$/.test(file) ? file : file + '.ts', ...args);
};
const { NAV, PAGE_LINKS } = require('../public/hub/nav.js');
const { HUB_TABS, HUB_PAGES, hubGuide } = require('../lib/hub-guide.ts');
const { emptyWorkspace, getWorkspace, updateWorkspace } = require('../lib/store.ts');
const { makeHubTools } = require('../lib/hub-tools.ts');
const { buildHubSystemPrompt } = require('../lib/hub-context.ts');

async function withStore(run) {
  const dir = await fs.promises.mkdtemp(path.join(os.tmpdir(), 'forge-guide-'));
  const oldDir = process.env.CF_DATA_DIR, oldToken = process.env.BLOB_READ_WRITE_TOKEN;
  process.env.CF_DATA_DIR = dir; delete process.env.BLOB_READ_WRITE_TOKEN;
  try { await run('guide-test-workspace'); } finally {
    if (oldDir === undefined) delete process.env.CF_DATA_DIR; else process.env.CF_DATA_DIR = oldDir;
    if (oldToken !== undefined) process.env.BLOB_READ_WRITE_TOKEN = oldToken;
    await fs.promises.rm(dir, { recursive: true, force: true });
  }
}

test('every hub tab and page has a copilot guide entry with its sidebar label', () => {
  for (const n of NAV) {
    assert.ok(HUB_TABS[n.id], `nav tab "${n.id}" (${n.label}) has no entry in lib/hub-guide.ts`);
    assert.equal(HUB_TABS[n.id].label, n.label, `guide label for "${n.id}" should match the sidebar`);
  }
  for (const p of PAGE_LINKS) assert.ok(HUB_PAGES[p.href], `page ${p.href} has no entry in lib/hub-guide.ts`);
  for (const id of Object.keys(HUB_TABS)) assert.ok(NAV.some((n) => n.id === id), `guide entry "${id}" is not a tab any more`);
});

test('every tool the guide names is one the copilot has', () => {
  const { tools } = makeHubTools('guide-names');
  const names = new Set(tools.map((t) => t.name));
  for (const t of [...Object.values(HUB_TABS), ...Object.values(HUB_PAGES)]) {
    for (const tool of t.tools) assert.ok(names.has(tool.split(' ')[0]), `${t.label} names unknown tool ${tool}`);
  }
});

test('the copilot prompt carries the tab guide', () => {
  const prompt = buildHubSystemPrompt(emptyWorkspace());
  assert.ok(prompt.includes(hubGuide()));
  assert.match(prompt, /\*\*Ranked list\*\*/);
});

test('get_ranked_list and get_official_rankings answer from the same data as the tabs', () => withStore(async (id) => {
  const ws = emptyWorkspace();
  await updateWorkspace(id, () => ws);
  const { executeTool } = makeHubTools(id);
  assert.match(await executeTool('get_ranked_list', '{}'), /empty/);
  await executeTool('add_application', JSON.stringify({ school: 'Northwestern University' }));
  await executeTool('add_application', JSON.stringify({ school: 'Northeastern University' }));
  const list = JSON.parse(await executeTool('get_ranked_list', '{}'));
  assert.deepEqual(list.rows.map((r) => r.name), ['Northwestern University', 'Northeastern University']);
  assert.match(list.how, /not an admission-chance order/);
  const off = JSON.parse(await executeTool('get_official_rankings', JSON.stringify({ schools: ['Northwestern University', 'Nowhere College'] })));
  assert.ok(off.schools[0].ranks.usn > 0);
  assert.equal(Object.keys(off.schools[1].ranks).length, 0);
  const top = JSON.parse(await executeTool('get_official_rankings', JSON.stringify({ list: 'usn', top: 3 })));
  assert.equal(top.top.length, 3);
  assert.equal(top.top[0].rank, 1);
}));

test('the MCP server exposes the Ranked list and official rankings', () => withStore(async (id) => {
  const { callTool, toolList } = require('../lib/mcp-tools.ts');
  const names = toolList().map((t) => t.name);
  assert.ok(names.includes('get_ranked_list') && names.includes('get_official_rankings'));
  await updateWorkspace(id, () => emptyWorkspace());
  const { executeTool } = makeHubTools(id);
  await executeTool('add_application', JSON.stringify({ school: 'Northeastern University' }));
  await executeTool('add_application', JSON.stringify({ school: 'Northwestern University' }));
  const text = JSON.stringify(await callTool(id, 'get_ranked_list', {}));
  assert.ok(text.indexOf('Northwestern University') < text.indexOf('Northeastern University'));
  assert.match(JSON.stringify(await callTool(id, 'get_official_rankings', { schools: ['Cornell University'] })), /Cornell/);
}));

test('Today offers the same writing steps to the copilot and MCP and only accepts visible writing keys', () => withStore(async id => {
  const { callTool } = require('../lib/mcp-tools.ts');
  const hub = makeHubTools(id);
  const ws = emptyWorkspace();
  ws.commonAppPrompt = 'ca-ps-5';
  const date = require('../public/hub/timeline-plan.js').addDays(require('../lib/tracker.ts').todayIso(), 10);
  ws.colleges = [{ slug: 'sample', name: 'Sample College', deadlines: [{ plan: 'RD', date }] }];
  await updateWorkspace(id, () => ws);
  const read = async () => JSON.parse(await hub.executeTool('get_today_plan', '{}'));
  const plan = await read();
  assert.deepEqual(plan, JSON.parse((await callTool(id, 'get_today_plan', {})).content[0].text));
  const task = plan.tasks.find(t => t.key.startsWith('writing:'));
  assert.ok(task);
  const toggle = key => callTool(id, 'set_writing_step', { key, done: true });
  const before = (await getWorkspace(id)).plannerDone;
  assert.ok((await toggle('writing:outline:missing')).isError);
  assert.deepEqual((await getWorkspace(id)).plannerDone, before);
  assert.ok(!(await toggle(task.key)).isError);
  assert.equal((await read()).tasks.find(t => t.key === task.key).done, true);
}));

test('Today previews four applications in deadline order without revealing portal data', () => withStore(async id => {
  const { newApp, todayIso } = require('../lib/tracker.ts');
  const { addDays } = require('../public/hub/timeline-plan.js');
  const ws = emptyWorkspace();
  const today = todayIso();
  ws.criticalDates = [-1, 6].map(days => ({ date: addDays(today, days), label: 'Meet counselor' }));
  const school = (name, days) => ({ ...newApp({ name }), offList: true, deadline: addDays(today, days) });
  const hidden = {
    ...school('Hidden College', 1), status: 'submitted', login: { username: 'private-user', hasPassword: true },
    portal: { checkedAt: 1, ok: true, error: '', statusText: 'Admitted', update: 'Decision posted', checklist: [] },
  };
  ws.tracker.apps = [hidden, school('Later College', 4), school('Soon College', 2), school('Middle College', 3),
    { ...school('Another College', 5), status: 'submitted' }];
  await updateWorkspace(id, () => ws);
  const plan = JSON.parse(await makeHubTools(id).executeTool('get_today_plan', '{}'));
  const { submitted, total, preview } = plan.applications;
  assert.equal(submitted, 2);
  assert.equal(total, 5);
  assert.deepEqual(preview.map(a => a.name), ['Soon College', 'Middle College', 'Later College', 'Hidden College']);
  assert.equal(preview[3].statusLabel, 'Decision posted');
  assert.doesNotMatch(JSON.stringify(plan), /Admitted|private-user|hasPassword|portalUrl/);
  assert.deepEqual(plan.upcoming.map(e => e.date), [2, 3, 4].map(days => addDays(today, days)));
}));
