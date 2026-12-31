// The motion rules in DESIGN.md that a stylesheet or script edit could quietly break.
const test = require("node:test");
const assert = require("node:assert/strict");
const { readFileSync, readdirSync } = require("node:fs");
const { join } = require("node:path");

const root = join(__dirname, "..");
const read = file => readFileSync(join(root, file), "utf8");
const css = ["public/styles.css", "public/oauth.css", "app/landing.css", ...readdirSync(join(root, "public/hub")).filter(f => f.endsWith(".css")).map(f => "public/hub/" + f)];

test("nothing entering starts smaller than 0.95 or further than 16px away", () => {
  for (const file of css) for (const [, name, from] of read(file).matchAll(/@keyframes ([\w-]+) \{ from \{([^}]*)\}/g)) {
    for (const [, n] of from.matchAll(/scale(?:: |\()(\.?\d[\d.]*)/g)) assert.ok(Number(n) >= 0.95, `${file} ${name} starts at scale ${n}`);
    for (const [, n] of from.matchAll(/(-?\d+)px/g)) if (!name.endsWith("-sheet")) assert.ok(Math.abs(n) <= 16, `${file} ${name} starts ${n}px away`);
  }
  assert.match(read("public/hub/smooth.js"), /TRAVEL = 16;/);
});

test("a glide is not ended by fonts that are already loaded", () => {
  assert.match(read("public/hub/motion.jsx"), /fonts\.status !== "loaded"\) document\.fonts\.ready/);
});
