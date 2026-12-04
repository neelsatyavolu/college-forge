const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);
const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...args) {
  return resolve.call(this, request.startsWith('@/') ? path.join(__dirname, '..', request.slice(2)) + '.ts' : request, ...args);
};

const C = require('../lib/codex-client.ts');

const CATALOG = [{ id: 'big' }, { id: 'mid' }, { id: 'other' }, { id: 'fast', tier: 'fast' }];

test('pickCodexModel keeps the wanted model, else tries the fast one, then the rest of the catalog', () => {
  assert.equal(C.pickCodexModel(CATALOG, 'mid', new Set()), 'mid');
  assert.equal(C.pickCodexModel(CATALOG, 'mid', new Set(['mid'])), 'fast');
  assert.equal(C.pickCodexModel(CATALOG, 'mid', new Set(['mid', 'fast'])), 'other');
  assert.equal(C.pickCodexModel(CATALOG, 'other', new Set(['other', 'fast'])), 'big');
  assert.equal(C.pickCodexModel(CATALOG, 'mid', new Set(CATALOG.map((m) => m.id))), null);
});

const sse = (text) => [
  `event: response.output_text.delta\ndata: ${JSON.stringify({ type: 'response.output_text.delta', delta: text })}`,
  `event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { status: 'completed' } })}`,
  '',
].join('\n\n');

test('runCodexChat falls back when the ChatGPT plan refuses a model, and remembers it', async () => {
  const real = globalThis.fetch;
  const asked = [];
  globalThis.fetch = async (url, init) => {
    const u = String(url);
    if (!u.includes('/backend-api/codex/responses')) throw new Error(`offline: ${u}`);
    const { model } = JSON.parse(init.body);
    asked.push(model);
    if (model !== 'gpt-6-luna') {
      return new Response(JSON.stringify({ detail: `The '${model}' model is not supported when using Codex with a ChatGPT account.`, error: { code: 'model_not_found' } }), { status: 400 });
    }
    return new Response(sse('hello'), { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const tokens = { accessToken: 'x', refreshToken: 'y', expiresAt: Date.now() + 1e6, accountId: 'acct-free' };
    const run = () => C.runCodexChat({ tokens, instructions: 'hi', turns: [{ role: 'user', content: 'hi' }], emit: () => {}, tools: [] });
    const first = await run();
    assert.equal(first.model, 'gpt-6-luna');
    assert.match(first.text, /hello/);
    // One refusal, then straight to the fast model free plans get.
    assert.equal(asked.length, 2);
    assert.equal(asked[1], 'gpt-6-luna');
    asked.length = 0;
    await run();
    assert.deepEqual(asked, ['gpt-6-luna']);
  } finally {
    globalThis.fetch = real;
  }
});

test('runCodexChat explains when no model works for the plan', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    if (!String(url).includes('/backend-api/codex/responses')) throw new Error('offline');
    return new Response('{"error":{"code":"model_not_found"}}', { status: 400 });
  };
  try {
    const tokens = { accessToken: 'x', refreshToken: 'y', expiresAt: Date.now() + 1e6, accountId: 'acct-none' };
    await assert.rejects(C.runCodexChat({ tokens, instructions: 'hi', turns: [{ role: 'user', content: 'hi' }], emit: () => {}, tools: [] }), { message: C.NO_CODEX_MODEL_MESSAGE });
  } finally {
    globalThis.fetch = real;
  }
});

const sseToolCall = (name) => [
  `event: response.output_item.done\ndata: ${JSON.stringify({ type: 'response.output_item.done', item: { type: 'function_call', call_id: 'c1', name, arguments: '{}' } })}`,
  `event: response.completed\ndata: ${JSON.stringify({ type: 'response.completed', response: { status: 'completed' } })}`,
  '',
].join('\n\n');

test('a final round that only saves still ends with a reply, asked for with no tools', async () => {
  const real = globalThis.fetch;
  const bodies = [];
  globalThis.fetch = async (url, init) => {
    if (!String(url).includes('/backend-api/codex/responses')) throw new Error(`offline: ${url}`);
    const body = JSON.parse(init.body);
    bodies.push(body);
    const sseBody = body.tools ? sseToolCall('set_application_read') : sse('Here is what I saved.');
    return new Response(sseBody, { status: 200, headers: { 'content-type': 'text/event-stream' } });
  };
  try {
    const tokens = { accessToken: 'x', refreshToken: 'y', expiresAt: Date.now() + 1e6, accountId: 'acct-final' };
    const tools = ['read_application', 'set_application_read'].map((name) => ({ name, description: '', parameters: { type: 'object', properties: {} } }));
    // afterMs 0: the first round is already the final one.
    const wrapUp = { afterMs: 0, deadlineMs: 290_000, tools: ['set_application_read'], note: 'wrap up' };
    const result = await C.runCodexChat({ tokens, instructions: 'hi', turns: [{ role: 'user', content: 'hi' }], emit: () => {}, tools, executeTool: async () => 'ok', maxRounds: Infinity, wrapUp });
    assert.equal(bodies.length, 2);
    assert.equal(bodies[1].tools, undefined, 'the closing request offers no tools');
    assert.match(result.text, /Here is what I saved/);
    assert.doesNotMatch(result.text, /ran out of steps/);
    assert.equal(result.rounds, 2);
  } finally {
    globalThis.fetch = real;
  }
});
