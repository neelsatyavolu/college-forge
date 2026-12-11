#!/usr/bin/env node
/**
 * Yearly Kickstart refresh check. Re-reads every source page in scripts/kickstart/facts.json (HTML or PDF, robots.txt
 * respected) and reports which quoted figures are gone or changed, which reports are older than last year's class,
 * and which colleges still lack a published outcome rate. It never edits facts.json: new figures come from a person
 * or an agent working in the review PR (see the runbook in the report).
 *
 * Usage: node scripts/fetch-kickstart.mjs [--report path.md] [--only key,key]
 */

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
// @ts-expect-error pdf-parse ships no types
import pdfParse from "pdf-parse/lib/pdf-parse.js";
import * as cheerio from "cheerio";
import { createFetcher } from "./supplements/http.mjs";
import { checkFact } from "./kickstart/check.mjs";

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));

/** Figures in one college's facts that carry a quote: [{where, url, quote}]. */
export function quotedFigures(f) {
  const out = [];
  const add = (where, fig, fallback) => { if (fig && fig.quote) out.push({ where, url: fig.url || fallback, quote: fig.quote }); };
  add("outcome", f.outcome, f.report?.url);
  add("internship", f.internship, f.report?.url);
  add("coop", f.coop, null);
  add("funding", f.funding, null);
  for (const s of f.schools || []) {
    const url = s.report?.url || f.report?.url;
    add(`${s.name} outcome`, s.outcome, url);
    add(`${s.name} internship`, s.internship, url);
  }
  return out.filter((x) => x.url);
}

async function pageText(fetcher, url) {
  const pdf = /\.pdf($|\?)/i.test(url);
  const r = await fetcher.get(url, { binary: pdf });
  if (r.status !== 200) return { error: r.error || `HTTP ${r.status}` };
  if (pdf || (r.buffer && r.buffer.subarray(0, 4).toString() === "%PDF")) return { text: (await pdfParse(r.buffer)).text };
  const $ = cheerio.load(r.text);
  $("script, style, noscript").remove();
  return { text: $("body").text() };
}

async function main() {
  const { values } = parseArgs({ options: { report: { type: "string" }, only: { type: "string" } } });
  const facts = JSON.parse(await readFile(root("scripts/kickstart/facts.json"), "utf8"));
  const universe = JSON.parse(await readFile(root("scripts/kickstart/universe.json"), "utf8"));
  const only = values.only ? new Set(values.only.split(",")) : null;
  const fetcher = createFetcher();
  const cache = new Map();
  const text = (url) => { if (!cache.has(url)) cache.set(url, pageText(fetcher, url).catch((e) => ({ error: e.message }))); return cache.get(url); };

  const thisYear = new Date().getFullYear();
  const lines = { changed: [], reworded: [], failed: [], stale: [], missing: [] };
  for (const c of universe.colleges) {
    if (only && !only.has(c.key)) continue;
    const f = facts.colleges[c.key] || {};
    if (!f.outcome) lines.missing.push(`- ${c.name} (\`${c.key}\`)`);
    if (f.report?.classYear && f.report.classYear < thisYear - 1) lines.stale.push(`- ${c.name}: class of ${f.report.classYear} (${f.report.url})`);
    for (const fig of quotedFigures(f)) {
      const page = await text(fig.url);
      if (page.error) lines.failed.push(`- ${c.name} ${fig.where}: ${page.error} (${fig.url})`);
      else {
        const r = checkFact(page.text, fig.quote);
        if (r === "number") lines.reworded.push(`- ${c.name} ${fig.where}: the number is on the page but the quote's wording isn't (${fig.url})`);
        if (r === "changed") lines.changed.push(`- ${c.name} ${fig.where}: quote and number no longer on the page (${fig.url})`);
      }
    }
  }
  const section = (title, xs) => `## ${title} (${xs.length})\n\n${xs.length ? xs.join("\n") : "None."}\n`;
  const report = [
    "# Kickstart Ranking refresh",
    "",
    "Federal data was rebuilt from the latest College Scorecard file. The facts below need a person or an agent to check.",
    "",
    section("Quoted figures that changed or moved", lines.changed),
    section("Quotes reworded (number still on the page)", lines.reworded),
    section("Pages that could not be read", lines.failed),
    section(`Reports older than the class of ${thisYear - 1}`, lines.stale),
    section("Colleges with no published outcome rate (ranked on estimates)", lines.missing),
    "## Runbook",
    "",
    "1. For each college above, find its newest first-destination report on its own site (or one its site links to).",
    "2. Update `scripts/kickstart/facts.json`: value, verbatim quote containing the number, url (plus `report.linkedFrom` when off-domain), classYear, windowMonths, knowledgeRate. Mark figures found with AI search `\"method\": \"ai-assisted\"`.",
    "3. Run `node scripts/build-kickstart.mjs` and `node --test tests/kickstart-*.test.cjs`, then push to this branch.",
    "",
  ].join("\n");
  if (values.report) await writeFile(values.report, report);
  else process.stdout.write(report);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => { process.stderr.write(`${e.stack || e.message}\n`); process.exit(1); });
}
