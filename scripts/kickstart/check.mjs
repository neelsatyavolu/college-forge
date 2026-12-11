/**
 * Checks shared by the data-contract test and the yearly refresh: does a quote carry its figure,
 * is a figure's source official, and is a quote still on its page.
 */

import { isOfficial } from "./score.mjs";

/** Whitespace collapsed, curly quotes and dashes straightened, lowercased. */
export function normText(s) {
  return String(s || "")
    .replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, "-")
    .replace(/\s+/g, " ").trim().toLowerCase();
}

const ONES = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
/** "Ninety-five percent" → "95 percent", so a spelled-out rate counts like a written one. */
export function spelledPercents(text) {
  const word = `(${TENS.slice(2).join("|")})(?:[- ](${ONES.slice(1, 10).join("|")}))?|(${ONES.join("|")})|(one hundred)`;
  return String(text || "").replace(new RegExp(`\\b(?:${word})\\s+percent\\b`, "gi"), (m, tens, one, small, hundred) => {
    const n = hundred ? 100 : small ? ONES.indexOf(small.toLowerCase()) : TENS.indexOf(tens.toLowerCase()) * 10 + (one ? ONES.indexOf(one.toLowerCase()) : 0);
    return `${n} percent`;
  });
}

/** Every percent the quote states, written (93%, 93.4 percent) or spelled out (ninety-three percent). */
const percents = (quote) => [...spelledPercents(quote).matchAll(/(\d{1,3}(?:\.\d+)?)\s*(?:%|percent)/gi)].map((m) => Number(m[1]));

/** True when the quote shows the rate as a percent (93% or 93.4%), allowing for rounding to whole or tenths. */
export function quoteHasRate(quote, value) {
  if (!quote || typeof value !== "number") return false;
  const nums = percents(quote);
  const p = value * 100;
  return nums.some((n) => Math.abs(n - p) < 0.051 || Math.round(n) === Math.round(p) && Math.abs(n - p) < 0.51);
}


/**
 * When a quote gives a rate as parts (employed 72% + grad school 24%), the 2–4 quoted percents that add up to it
 * within 0.15 points; or, as [100, -x], the one quoted share still seeking work that it is 100% minus. Null otherwise.
 */
export function rateParts(quote, value) {
  const nums = percents(quote), p = value * 100, tol = 0.15;
  const one = nums.find((n) => Math.abs(100 - n - p) < tol);
  if (one != null) return [100, -one];
  const pick = (start, left, sum, used) => {
    if (left === 0) return Math.abs(sum - p) < tol ? used : null;
    for (let i = start; i < nums.length; i++) {
      const r = pick(i + 1, left - 1, sum + nums[i], [...used, nums[i]]);
      if (r) return r;
    }
    return null;
  };
  for (const k of [2, 3, 4]) { const r = pick(0, k, 0, []); if (r) return r; }
  return null;
}

/** A rate figure is backed by its quote: shown directly, or by its recorded parts (all quoted, summing to it). */
export function rateBacked(fig) {
  if (!fig || typeof fig.value !== "number") return false;
  if (quoteHasRate(fig.quote, fig.value)) return true;
  const parts = fig.parts;
  if (!Array.isArray(parts) || parts.length < 2) return false;
  const nums = percents(fig.quote);
  const sum = parts.reduce((a, b) => a + b, 0);
  return Math.abs(sum - fig.value * 100) < 0.15 && parts.every((x) => x === 100 || nums.includes(Math.abs(x)));
}

/** Every source URL in one college's facts with whether it is official (directly or via report.linkedFrom). */
export function sourceChecks(f, domain) {
  const out = [];
  const reportOk = (u) => isOfficial(u, domain) || (!!f.report?.linkedFrom && isOfficial(f.report.linkedFrom, domain));
  const add = (where, url, viaReport) => { if (url) out.push({ where, url, ok: viaReport ? reportOk(url) : isOfficial(url, domain) }); };
  add("report", f.report?.url, true);
  for (const k of ["outcome", "internship"]) add(k, f[k]?.url, true);
  for (const k of ["coop", "funding"]) add(k, f[k]?.url, false);
  for (const s of f.schools || []) {
    const sub = { ...f, report: { ...(f.report || {}), ...(s.report || {}) } };
    const ok = (u) => isOfficial(u, domain) || (!!sub.report.linkedFrom && isOfficial(sub.report.linkedFrom, domain));
    for (const [where, url] of [["school report", s.report?.url], ["school outcome", s.outcome?.url], ["school internship", s.internship?.url]]) {
      if (url) out.push({ where: `${s.name}: ${where}`, url, ok: ok(url) });
    }
  }
  return out;
}

/** Text with every non-alphanumeric run removed, for matching quotes across PDF line breaks and table layout. */
const squash = (s) => normText(s).replace(/[^a-z0-9.%]+/g, "");

/**
 * "ok" when the quote is on the page (ignoring spacing and punctuation); "number" when its wording isn't but every
 * percent it cites is; else "changed".
 */
export function checkFact(pageText, quote) {
  if (squash(pageText).includes(squash(quote))) return "ok";
  const page = normText(pageText).replace(/\s+%/g, "%");
  const cited = percents(quote).map((n) => `${n}%`);
  return cited.length && cited.every((p) => page.includes(p)) ? "number" : "changed";
}
