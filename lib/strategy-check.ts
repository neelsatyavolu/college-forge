/**
 * Rules an early application plan must keep before the student sees it: only schools on their list, no
 * binding round they weren't offered as their ED, and no restrictive early action beside another private
 * early application.
 */
import { roundKey } from "./admission-odds";
import type { UiStrategy } from "./chat-types";
import { expandAlias } from "./college-aliases";
import { schoolPlace } from "./college-recommendations";
import { roundIdOf } from "./round-sync";
import type { College, Workspace } from "./store";

const FILLER = /\b(university|college|of|the|at)\b/g;
const key = (name: string) =>
  (expandAlias(name) ?? name).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").replace(FILLER, " ").replace(/\s+/g, " ").trim();
const keysOf = (c: College) => [c.name, c.short, c.slug].filter((n): n is string => Boolean(n)).map(key);

const BINDING = new Set(["ED", "ED2"]);
const EARLY = new Set(["ED", "ED2", "EA", "EA2", "REA"]);

export function checkStrategy(ws: Workspace, proposed: UiStrategy): { strategy: UiStrategy; dropped: string[]; problem: string | null } {
  const find = (name: string) => ws.colleges.find((c) => keysOf(c).includes(key(name)));
  const listed = (name: string) => !ws.colleges.length || Boolean(find(name));
  const same = (a: string, b: string) => key(a) === key(b) || (find(a) !== undefined && find(a) === find(b));
  const all = proposed.rounds ?? [];
  const rounds = all.filter((r) => listed(r.school));
  const dropped = all.filter((r) => !listed(r.school)).map((r) => r.school);
  const roundAt = (school: string) => rounds.find((r) => same(r.school, school));
  const ea = proposed.ea.filter((s) => {
    const r = roundAt(s);
    return listed(s) && (!r || EARLY.has(roundKey(r.round)));
  });
  const strategy: UiStrategy = { ...proposed, ea, ...(proposed.rounds ? { rounds } : {}) };
  const result = (problem: string | null) => ({ strategy, dropped, problem });

  const ed = proposed.ed;
  if (ed && !listed(ed)) return result(`${ed} is the ED pick but isn't on their list.`);
  const stray = rounds.filter((r) => BINDING.has(roundKey(r.round)) && !(ed && (roundKey(r.round) === "ED2" || same(r.school, ed))));
  if (stray.length) {
    return result(`${stray.map((r) => `${r.school} (${r.round})`).join(", ")} ${stray.length === 1 ? "is" : "are"} marked binding Early Decision, but ${ed ? `the ED school is ${ed}` : "this plan recommends no ED"}.`);
  }

  // A school whose only early plan is restrictive counts as REA even when labelled "EA".
  const restrictive = (r: { school: string; round: string }) => {
    if (roundKey(r.round) === "REA") return true;
    const plans = (find(r.school)?.deadlines ?? []).map((d) => roundIdOf(d.plan));
    return roundKey(r.round) === "EA" && plans.includes("REA") && !plans.includes("EA");
  };
  const isPrivate = (school: string) => schoolPlace(find(school)?.name ?? school, find(school)?.slug)?.isPublic === false;
  const early = rounds.filter((r) => EARLY.has(roundKey(r.round)));
  const rea = early.find(restrictive);
  // ED II and EA II fall due after restrictive decisions are out, so they can follow it.
  const clash = rea ? early.filter((r) => r !== rea && !["ED2", "EA2"].includes(roundKey(r.round)) && isPrivate(r.school)) : [];
  if (rea && clash.length) {
    return result(`${rea.school} is restrictive early action, which can't be combined with another private early application: ${clash.map((r) => `${r.school} (${r.round})`).join(", ")}. Keep one side and move the other to Regular Decision.`);
  }
  return result(null);
}
