const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const ts = require('typescript');
require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true } }).outputText, file);
const { saveChat, decodeChatHistory, deleteChat, summaries, titleFor, MAX_CHATS, ChatHistoryInputError } = require('../lib/copilot-history.ts');

const msgs = (q = 'What should I write for NYU?') => [{ role: 'user', content: q }, { role: 'assistant', content: 'Start with why the city matters.' }];

test('saves a new chat titled by its first question, newest first', () => {
  const a = saveChat({ chats: [] }, { id: 'chat-aaaaaaaa', messages: msgs('First   question\nhere') }, '2026-11-01T00:00:00Z').doc;
  const b = saveChat(a, { id: 'chat-bbbbbbbb', messages: msgs() }, '2026-11-02T00:00:00Z').doc;
  assert.deepEqual(b.chats.map((c) => c.id), ['chat-bbbbbbbb', 'chat-aaaaaaaa']);
  assert.equal(b.chats[1].title, 'First question here');
});

test('continuing a chat keeps its title and start date and moves it to the top', () => {
  let doc = saveChat({ chats: [] }, { id: 'chat-aaaaaaaa', messages: msgs('Old title') }, '2026-11-01T00:00:00Z').doc;
  doc = saveChat(doc, { id: 'chat-bbbbbbbb', messages: msgs() }, '2026-11-02T00:00:00Z').doc;
  const { doc: next, chat } = saveChat(doc, { id: 'chat-aaaaaaaa', messages: [...msgs('Old title'), { role: 'user', content: 'more' }] }, '2026-11-03T00:00:00Z');
  assert.equal(next.chats[0].id, 'chat-aaaaaaaa');
  assert.equal(chat.title, 'Old title');
  assert.equal(chat.createdAt, '2026-11-01T00:00:00Z');
  assert.equal(chat.messages.length, 3);
  assert.equal(doc.chats[0].id, 'chat-bbbbbbbb', 'the input doc is not changed');
});

test('drops empty and malformed messages, rejects bad ids and empty chats', () => {
  const { chat } = saveChat({ chats: [] }, { id: 'chat-aaaaaaaa', messages: [{ role: 'system', content: 'x' }, { role: 'user', content: '  ' }, ...msgs(), 5] }, 'now');
  assert.equal(chat.messages.length, 2);
  assert.throws(() => saveChat({ chats: [] }, { id: '../x', messages: msgs() }, 'now'), ChatHistoryInputError);
  assert.throws(() => saveChat({ chats: [] }, { id: 'chat-aaaaaaaa', messages: [] }, 'now'), ChatHistoryInputError);
});

test('keeps at most MAX_CHATS, dropping the oldest', () => {
  let doc = { chats: [] };
  for (let i = 0; i < MAX_CHATS + 3; i++) doc = saveChat(doc, { id: 'chat-' + String(i).padStart(8, '0'), messages: msgs() }, 't' + i).doc;
  assert.equal(doc.chats.length, MAX_CHATS);
  assert.equal(doc.chats.at(-1).id, 'chat-00000003');
});

test('decode tolerates junk, delete and summaries work', () => {
  assert.deepEqual(decodeChatHistory('not json'), { chats: [] });
  assert.deepEqual(decodeChatHistory(null), { chats: [] });
  const doc = saveChat({ chats: [] }, { id: 'chat-aaaaaaaa', messages: msgs() }, 't').doc;
  const round = decodeChatHistory(JSON.stringify({ chats: [...doc.chats, { id: 'bad id!', messages: msgs() }] }));
  assert.equal(round.chats.length, 1);
  assert.deepEqual(summaries(round), [{ id: 'chat-aaaaaaaa', title: 'What should I write for NYU?', updatedAt: 't', count: 2 }]);
  assert.equal(deleteChat(round, 'chat-aaaaaaaa').chats.length, 0);
});

test('long first questions are cut with an ellipsis', () => {
  const t = titleFor([{ role: 'user', content: 'x'.repeat(200) }]);
  assert.equal(t.length, 80);
  assert.ok(t.endsWith('…'));
});

test('get_past_chats lists, searches and opens one chat, trimmed for the model', () => {
  const { pastChatsResult } = require('../lib/copilot-history.ts');
  let doc = saveChat({ chats: [] }, { id: 'chat-aaaaaaaa', messages: msgs('Essay help') }, 't1').doc;
  const long = Array.from({ length: 60 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: (i === 59 ? 'y'.repeat(3000) : 'WashU ED talk ' + i) }));
  doc = saveChat(doc, { id: 'chat-bbbbbbbb', messages: long }, 't2').doc;
  assert.deepEqual(pastChatsResult(doc, {}).chats.map((c) => c.id), ['chat-bbbbbbbb', 'chat-aaaaaaaa']);
  assert.deepEqual(pastChatsResult(doc, { search: 'washu' }).chats.map((c) => c.id), ['chat-bbbbbbbb']);
  assert.match(pastChatsResult(doc, { search: 'nothing here' }).note, /No saved chat/);
  const one = pastChatsResult(doc, { id: 'chat-bbbbbbbb' });
  assert.equal(one.messages.length, 40);
  assert.match(one.note, /last 40 of 60/);
  assert.equal(one.messages.at(-1).content.length, 2001);
  assert.ok(pastChatsResult(doc, { id: 'chat-zzzzzzzz' }).error);
});

test('get_past_chats is a read-only MCP tool and the copilot guide names it', () => {
  const src = fs.readFileSync(require.resolve('../lib/mcp-tools.ts'), 'utf8');
  assert.match(src, /name: "get_past_chats"[\s\S]{0,700}readOnly: true/);
  assert.match(fs.readFileSync(require.resolve('../lib/hub-guide.ts'), 'utf8'), /get_past_chats/);
});
