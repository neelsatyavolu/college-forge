// Puts the Forge ranking's top 100 (no majors picked) into public/data/official-rankings.json as lists.forge.
// The website reads the ranking itself; this list feeds Explore's "Forge" rank and iPhone apps released before it.
//   node scripts/forge-ranking/write-list.mjs
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { build } from "esbuild";
import { schoolKey } from "../rankings/official.mjs";

const root = (p) => fileURLToPath(new URL(`../../${p}`, import.meta.url));
const OUT = root("public/data/official-rankings.json");
const TOP = 100;

async function ranked() {
  const dir = await mkdtemp(join(tmpdir(), "forge-list-"));
  try {
    const out = join(dir, "list.mjs");
    await build({ entryPoints: [root("lib/forge-list.ts")], bundle: true, format: "esm", platform: "node", outfile: out, logLevel: "error", alias: { "@": root(".") } });
    const { forgeList } = await import(pathToFileURL(out).href);
    return forgeList(null, { majors: [], schoolMajors: {}, source: "none" }).rows.filter((r) => r.listed).slice(0, TOP);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

/** Rows in the file's shape; facts come from the published lists where the school is on one. */
export async function forgeRows(lists) {
  const published = Object.entries(lists).filter(([id]) => id !== "forge");
  return (await ranked()).map((r) => {
    const on = published.flatMap(([id, list]) => { const e = list.find((x) => schoolKey(x.name) === schoolKey(r.name)); return e ? [[id, e]] : []; });
    const facts = on[0]?.[1].facts ?? { admitRate: null, sat: null, cost: null, salary: null, undergrads: null, setting: null, website: null };
    return { rank: r.rank, name: r.name, city: r.city, state: r.state, logo: r.logo, facts, elsewhere: Object.fromEntries(on.map(([id, e]) => [id, e.rank])), avg: r.rank };
  });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const data = JSON.parse(await readFile(OUT, "utf8"));
  const forge = await forgeRows(data.lists);
  await writeFile(OUT, JSON.stringify({ ...data, lists: { ...data.lists, forge } }) + "\n");
  console.log(`forge: ${forge.length} schools`);
}
