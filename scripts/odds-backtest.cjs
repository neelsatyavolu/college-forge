#!/usr/bin/env node
// Scores the chance model against real outcomes in a Maia scattergram import (lib/odds-backtest.ts).
//
//   node scripts/odds-backtest.cjs --file scattergrams.json
//   node --env-file=.env.local scripts/odds-backtest.cjs --workspace <workspace id>
//
// --workspace reads the stored import read-only, from Vercel Blob when BLOB_READ_WRITE_TOKEN is set
// (production) or CF_DATA_DIR otherwise. The points are anonymous but describe real classmates: print
// only the report, never the points.
const fs = require('node:fs');
const path = require('node:path');
const ts = require('typescript');

require.extensions['.ts'] = (mod, file) => mod._compile(ts.transpileModule(fs.readFileSync(file, 'utf8'), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, esModuleInterop: true, resolveJsonModule: true } }).outputText, file);

const root = path.join(__dirname, '..');
const { backtest, formatReport } = require(path.join(root, 'lib/odds-backtest.ts'));
const { decodeScattergramDoc } = require(path.join(root, 'lib/scattergrams.ts'));

async function main() {
  const args = process.argv.slice(2);
  const flag = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : undefined; };
  const file = flag('--file');
  const workspace = flag('--workspace');
  let raw = null;
  if (file) raw = fs.readFileSync(file, 'utf8');
  else if (workspace) raw = await require(path.join(root, 'lib/store.ts')).readScattergramText(workspace);
  else {
    console.error('usage: odds-backtest.cjs --file <scattergrams.json> | --workspace <id>');
    process.exit(1);
  }
  const doc = decodeScattergramDoc(raw);
  if (!doc) {
    console.error('No scattergram import found.');
    process.exit(1);
  }
  console.log(formatReport(backtest(doc)));
}

main().catch((e) => { console.error(e instanceof Error ? e.message : e); process.exit(1); });
