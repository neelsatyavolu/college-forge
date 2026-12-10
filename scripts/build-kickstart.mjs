#!/usr/bin/env node
/**
 * Scores scripts/kickstart/facts.json + universe.json into public/data/kickstart-ranking.json,
 * the only Kickstart file the app reads. See docs/kickstart/METHODOLOGY.md.
 *
 * Usage: node scripts/build-kickstart.mjs [--draws 2000]
 */

import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { scoreAll } from "./kickstart/score.mjs";

const root = (p) => fileURLToPath(new URL(`../${p}`, import.meta.url));
const OUT = root("public/data/kickstart-ranking.json");

async function main() {
  const { values } = parseArgs({ options: { draws: { type: "string", default: "2000" } } });
  const universe = JSON.parse(await readFile(root("scripts/kickstart/universe.json"), "utf8"));
  const facts = JSON.parse(await readFile(root("scripts/kickstart/facts.json"), "utf8"));
  const ranking = scoreAll(universe, facts, { draws: Number(values.draws), seed: 1 });
  const out = {
    ...ranking,
    version: "1.0",
    methodology: "/rankings/methodology#kickstart",
    sources: { facts: facts.generated ?? null, federal: universe.generated, federalSource: universe.source },
  };
  await writeFile(OUT, `${JSON.stringify(out)}\n`);
  process.stdout.write(`Ranked ${ranking.colleges.length}, unranked ${ranking.unranked.length}; used ${ranking.used.join(", ")}\n`);
}

main().catch((e) => { process.stderr.write(`${e.stack || e.message}\n`); process.exit(1); });
