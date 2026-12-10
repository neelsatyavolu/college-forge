#!/usr/bin/env node
/**
 * Writes scripts/kickstart/universe.json: the Kickstart colleges with their Scorecard UNITID, web domain
 * the federal launch-check counts (completers working or enrolled vs. not, 1 and 3 years out) and job quality
 * (earnings against the same major nationally, from the field-of-study file).
 *
 * Usage: node scripts/kickstart/build-universe.mjs --scorecard <Most-Recent-Cohorts-Institution.csv>
 *          --fos <Most-Recent-Cohorts-Field-of-Study.csv>
 */

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { domainOf, jobQuality, matchScorecard, selectUniverse } from "./universe.mjs";

const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const FOS_COLUMNS = ["UNITID", "CIPCODE", "CREDLEV", "EARN_MDN_1YR", "EARN_COUNT_WNE_1YR", "EARN_MDN_4YR", "EARN_COUNT_WNE_4YR"];
const COLUMNS = ["UNITID", "INSTNM", "STABBR", "INSTURL", "MAIN", "COUNT_NWNE_1YR", "COUNT_WNE_1YR", "COUNT_NWNE_3YR", "COUNT_WNE_3YR"];

/** Minimal RFC 4180 CSV reader keeping only the named columns. */
export function readCsv(text, keep) {
  const rows = [];
  let field = "", row = [], quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") { row.push(field); field = ""; }
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field); field = "";
      rows.push(row); row = [];
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [head, ...body] = rows;
  const idx = keep.map((k) => head.indexOf(k));
  const missing = keep.filter((_, i) => idx[i] < 0);
  if (missing.length) throw new Error(`Scorecard file lacks columns: ${missing.join(", ")}`);
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(keep.map((k, i) => [k, r[idx[i]]])));
}

const count = (v) => (/^\d+$/.test(String(v)) ? Number(v) : null);

async function main() {
  const { values } = parseArgs({ options: { scorecard: { type: "string" }, fos: { type: "string" } } });
  if (!values.scorecard || !values.fos) throw new Error("--scorecard <csv> and --fos <csv> are required");
  const quality = jobQuality(readCsv(await readFile(values.fos, "utf8"), FOS_COLUMNS));
  const official = JSON.parse(await readFile(here("../../public/data/official-rankings.json"), "utf8"));
  const overrides = JSON.parse(await readFile(here("./overrides.json"), "utf8"));
  const rows = readCsv(await readFile(values.scorecard, "utf8"), COLUMNS);
  const missed = [];
  const colleges = selectUniverse(official).map((e) => {
    const r = matchScorecard(e, rows, overrides.unitid || {});
    if (!r) { missed.push(`${e.key} (${e.name}, ${e.state})`); return null; }
    return {
      key: e.key, name: e.name, state: e.state, list: e.list, rank: e.rank,
      unitid: Number(r.UNITID), domain: domainOf(r.INSTURL),
      ...(overrides.aliases?.[e.key] ? { aliases: overrides.aliases[e.key] } : {}),
      nwne1: count(r.COUNT_NWNE_1YR), wne1: count(r.COUNT_WNE_1YR),
      nwne: count(r.COUNT_NWNE_3YR), wne: count(r.COUNT_WNE_3YR),
      quality: quality.get(String(Number(r.UNITID))) || null,
    };
  });
  if (missed.length) {
    process.stderr.write(`Unmatched colleges (add to overrides.json "unitid"):\n  ${missed.join("\n  ")}\n`);
    process.exit(1);
  }
  const out = { generated: new Date().toISOString().slice(0, 10), source: "College Scorecard Most-Recent-Cohorts-Institution and Field-of-Study", colleges };
  await writeFile(here("./universe.json"), `${JSON.stringify(out, null, 1)}\n`);
  process.stdout.write(`Wrote ${colleges.length} colleges\n`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { process.stderr.write(`${e.message}\n`); process.exit(1); });
}
