/**
 * The AI requests behind "Estimate my chances": one that reads the whole application and saves what it
 * found (set_application_read), then a few schools per request that research each school and save a
 * held-to-the-published-rate estimate (set_admission_odds). Same chunking reason as build-plan.ts:
 * providers cap tool rounds per request.
 */

import type { Workspace } from "./store";
import type { BuildStep } from "./build-plan";
import { dualEnrollmentLine } from "./dual-enrollment";
import { transcriptLine } from "./hs-transcript";
import { baselineFor, boundsFor, chosenRound, knownDecisions, oddsTargets, profileFingerprint, type DecidedApp, type OddsTarget } from "./admission-odds";
import { decisionOf, statusInfo } from "./tracker";
import { isEssayHidden, skippedEssayIds } from "./essay-tools";
import { essayGroupKey } from "./essay-supplements";
import { interestOf } from "./interest-log";
import type { ScattergramDoc } from "./scattergrams";
import { studentPoint, summarizeCollege, summaryLine } from "./scattergram-summary";
import type { LocalRecord } from "./odds-model";
import { schoolPlace } from "./college-recommendations";

export const ODDS_SCHOOLS_PER_STEP = 2;
const ESSAY_CHARS = 24_000;
const MAX_UPLOADS_TO_READ = 3;
const MAX_DECISIONS_LISTED = 20;
/** Decision notes share this budget (each clipped to NOTE_CHARS), so the step prompt stays under chat's 8,000 characters. */
const NOTE_CHARS = 150;
const NOTES_BUDGET = 1_500;

export type OddsStep = BuildStep & { keys: string[] };
/** `read` is null for a one-school run when the saved application read still matches the profile. */
export type OddsPlan = { read: BuildStep | null; schools: OddsStep[] };

const PRIVACY = "Write nothing that identifies the student: no names, addresses, phone numbers, emails or ID numbers. Race and ethnicity are not admission factors (US colleges may not consider them since 2023), so leave them out; what the student wrote about their own experiences in essays may count.";

function essayText(ws: Workspace): string {
  const labels = new Map<string, string>();
  for (const e of ws.essays.commonApp) labels.set(e.id, `Common App: ${e.label}`);
  for (const [slug, list] of Object.entries(ws.essays.supplements || {})) for (const e of list) labels.set(e.id, `${slug}: ${e.label}`);
  // Supplements for schools the student turned off are not part of the application.
  const off = skippedEssayIds(ws);
  let left = ESSAY_CHARS;
  const blocks: string[] = [];
  for (const [id, body] of Object.entries(ws.essayDrafts || {})) {
    const t = (body || "").trim();
    if (!t || left <= 0 || off.has(id)) continue;
    const piece = t.slice(0, left);
    left -= piece.length;
    blocks.push(`### ${labels.get(id) || id}\n${piece}`);
  }
  return blocks.join("\n\n");
}

function profileText(ws: Workspace): string {
  const p = ws.profile;
  const a = ws.applicant;
  const lines = [
    `GPA weighted/unweighted: ${a.gpaWeighted}/${a.gpaUnweighted}; SAT: ${a.sat}${a.satNote ? ` (${a.satNote})` : ""}; ACT: ${(p.testing as { act?: string }).act || "—"}`,
    ...(a.gpaByYear && Object.keys(a.gpaByYear).length
      ? [`Unweighted GPA by year: ${(["9", "10", "11", "12"] as const).filter((y) => a.gpaByYear?.[y]).map((y) => `${y}th ${a.gpaByYear![y]}`).join(", ")}${a.gpaTrend ? ` (trend ${a.gpaTrend}${a.gpaRecent ? `; 10th-11th ${a.gpaRecent}` : ""})` : ""}`]
      : a.gpaTrend ? [`Grade trend: ${a.gpaTrend}${a.gpaRecent ? `; 10th-11th GPA ${a.gpaRecent}` : ""}`] : []),
    ...(ws.onboarding?.listPrefs?.firstGen === "yes" ? ["First-generation college student"] : []),
    `Intended: ${p.intended || "—"}; residency: ${p.residency || "—"}; class of ${p.gradYear || "—"}`,
    `AP scores: ${p.testing.aps.map((x) => `${x.course} ${x.score}`).join(", ") || "—"}`,
    `Coursework: APs ${p.coursework.aps.join(", ") || "—"}; honors ${p.coursework.honors.join(", ") || "—"}; senior year ${p.coursework.senior.join(", ") || "—"}`,
    `High school transcript (every class with its grade): ${transcriptLine(p.coursework.transcript, p.coursework.gpaMethod) || "none"}`,
    `Dual enrollment (college courses during high school; top rigor, not in the high school GPA): ${dualEnrollmentLine(p.coursework.dualEnrollment) || "none"}`,
    "Activities:",
    ...p.activities.map((x) => `- ${x.name}${x.role ? ` (${x.role})` : ""}${x.years ? `, ${x.years}` : ""}${x.hpw ? `, ${x.hpw} h/wk` : ""}: ${(x.desc || (x.bullets || []).join("; ") || "").slice(0, 300)}`),
    "Honors:",
    ...p.honors.map((h) => `- ${h.title} (${h.level}${h.year ? `, ${h.year}` : ""})`),
  ];
  return lines.join("\n");
}

/** The profile and essay drafts on file, for the read_application tool (kept out of chat messages, which are capped). */
export function applicationMaterial(ws: Workspace): string {
  const uploads = ws.uploads.map((u) => `- ${u.name} (${u.chars} chars)`).join("\n") || "(none)";
  return [
    "## Profile on file",
    profileText(ws),
    "",
    "## Essay drafts on file",
    essayText(ws) || "(none; look for essays in the uploads)",
    "",
    "## Uploads",
    uploads,
  ].join("\n");
}

const DRAFT_CHARS = 2_500;
const wordsIn = (t: string) => (t.trim() ? t.trim().split(/\s+/).length : 0);

/**
 * One school's part of the application for its estimate: the supplements the student writes for it (hidden and
 * opted-out ones left out), each with status and draft, and their demonstrated-interest log. read_application
 * returns this for a school key, since step prompts are capped at 8,000 characters.
 */
export function schoolMaterial(ws: Workspace, key: string): string {
  const target = oddsTargets(ws).find((t) => t.key === key);
  if (!target) return `No school with key ${key}.`;
  const { college, app } = target;
  const group = essayGroupKey(college) ?? college.slug;
  const essays = (group ? ws.essays.supplements?.[group] || [] : []).filter((e) => !isEssayHidden(ws, e, group || undefined));
  const blocks = essays.map((e) => {
    const draft = (ws.essayDrafts?.[e.id] || "").trim();
    const need = e.required === false ? "optional" : "required";
    const option = e.options?.length && ws.essayOption?.[e.id] !== undefined ? `\nAnswering: ${e.options[ws.essayOption[e.id]] || ""}` : "";
    if (!draft) return `### ${e.label} (${need}): not written yet (judge the application without it; never count it against the student)${option}`;
    const status = ws.essayStatus?.[e.id] === "final" ? "final" : "draft";
    return `### ${e.label} (${need}, ${status}, ${wordsIn(draft)} ${e.unit} of ${e.limit})${option}\nPrompt: ${(e.prompt || "").split(/\n\n/)[0].slice(0, 400)}\n${draft.slice(0, DRAFT_CHARS)}`;
  });
  const interest = app ? interestOf(app).slice(-8).map((i) => `- ${i.kind} ${i.date}${i.who ? ` with ${i.who}` : ""}${i.notes ? `: ${i.notes.slice(0, 200)}` : ""}`) : [];
  return [
    `## ${college.name}: supplements`,
    blocks.join("\n\n") || "(no supplement prompts on file for this school)",
    "",
    "## Demonstrated interest logged",
    interest.join("\n") || "(none logged)",
  ].join("\n");
}

function readStep(): BuildStep {
  return {
    label: "Reading your application",
    prompt: `Read this student's whole application the way an admissions reader would, then save what you found with set_application_read. Do not search the web.

1. Call read_application for the profile, essay drafts and the list of uploads.
2. Call read_upload on up to ${MAX_UPLOADS_TO_READ} uploads that hold the application itself (essays, a profile or application package, a resume or activity list). Skip transcripts and score reports when the profile already has the numbers.
3. Call set_application_read with:
- summary: two or three sentences a reader would say about this applicant.
- academics, activities, essays: a short honest assessment of each (rigor across every AP, honors, senior-year and dual-enrollment college course, and trend; depth, leadership and impact; voice, specificity and what the essays show). Judge essays as an admissions reader deciding on the applicant, not as an editor improving a draft: a clear, specific essay that shows who the student is counts as a strength even if it could go further.
- context: circumstances a reader weighs, such as first-generation status, family responsibilities, school context, in-state residency, or a recruited, legacy or donor connection when stated.
- strengths and concerns: up to six short items each. Be candid both ways: name real strengths as specifically as weak spots, and don't invent concerns to sound careful. A concern is something a reader would hold against the applicant (an essay that is generic, unfocused, cliché, careless or raises a red flag; a weak spot in the record), never an editing suggestion such as an angle the essay could explore more. An essay or supplement not written yet is not a concern: judge the essays that exist.
${PRIVACY}
Reply in one sentence.`,
  };
}

const SCHOOL_INSTRUCTIONS = `Estimate the student's chance of admission at each school. The applicant read ("Application read") and decisions the student already has are in the workspace snapshot; use them, do not reread uploads.

First call read_application with school set to each school's key (both together): it returns the supplements the student is writing for that school, with their drafts and status, and the demonstrated interest they logged. Weigh them as this school's reader would: how specific and convincing the why-this-school and major essays are, and logged visits or interviews where the school considers interest. An essay counts against the student only for what would cost them with a reader (generic, unfocused, careless, or a red flag), not for ways a good draft could be developed further; don't list those as "down" factors. A supplement not written yet is neutral: the student may still be writing it or wrote it outside Forge, so estimate as if it will be typical for this school's admits, and never list it as a factor.

For each school, run at most two web_search calls and at most two web_fetch calls (issue both schools' calls together), looking for:
- the latest published admission rate for the student's round and residency (Common Data Set section C, the school's class profile), and how the intended major is admitted (some schools admit to competitive or capped majors separately);
- what this school weighs most (CDS C7: rigor, essays, interview, demonstrated interest, recommendations) and any institutional priorities that fit or miss this student.

Save each school with set_admission_odds as soon as its research is done; this request has a limited number of steps, and a school not saved is lost. If a page won't load or a number isn't published, keep the starting point and save anyway.

Call set_admission_odds once per school, passing its key:
- percent: your estimate. The starting point already counts the round, the student's residency, where their SAT and GPA sit in the school's range, and (when given) their high school's record, so don't count those again. Move it for what it leaves out: course rigor (read the whole course record in the snapshot: AP, honors, senior-year courses and every dual-enrollment college course, which the starting point and the high school GPA ignore; judge its level, grades and fit with the major, and count courses marked possible as not yet taken), activities, essays, recommendations, the major, hooks and fit with what this school weighs. Compare the student with the students this school admits, not with all applicants, and move up as readily as down: a strong application for this school should sit well above the starting point. An admit at a more selective school is evidence the application reads well; denials at peer schools are evidence against. Deferrals say little. Read the notes on decisions too: a large merit scholarship, an honors college or a competitive program admit means that school placed the student near the top of its admitted class, which is stronger evidence than the admit alone, especially for schools of similar selectivity. When a school's line gives the student's high school's past applicants, name that record as a factor; it is already in the starting point.
- low and high: an honest range. Admissions at selective schools are noisy; keep ranges wide when evidence is thin.
- factors: up to six, each {label, effect: up|down|neutral, detail}.
- sources: the https pages you used. If you found a newer or round-specific rate than the starting point, pass it as published_rate (number) with published_rate_label and its page in sources. Otherwise leave published_rate out; never repeat the starting point as one.
- summary: one or two plain sentences.
The server holds every estimate within a fixed range of the published rate; an estimate outside it is pulled back. Never use race or ethnicity. Reply in one or two sentences with what you saved.`;

/** Targets still worth estimating: no decision known yet (recorded or opened), or deferred to Regular Decision; not withdrawn. */
export function openTargets(ws: Workspace): OddsTarget[] {
  return oddsTargets(ws).filter(({ app }) => {
    if (!app) return true;
    const stage = statusInfo(app.status).stage;
    const d = decisionOf(app).state;
    // A deferral isn't a final decision: the application is read again with Regular Decision.
    return (stage === "working" || stage === "waiting") && (app.status === "deferred" || (d !== "recorded" && d !== "revealed"));
  });
}

/** A public school whose starting point isn't residency-specific: ask the AI to find the rate for the student's state. */
function residencyHint(ws: Workspace, c: OddsTarget["college"], source: string): string {
  const state = String(ws.profile?.residency ?? "").trim().toUpperCase();
  const place = /^[A-Z]{2}$/.test(state) ? schoolPlace(c.name || "", c.slug) : null;
  if (!place?.isPublic || !source.startsWith("Overall admission rate")) return "";
  const which = place.state === state ? "in-state" : "out-of-state";
  return ` Public school and the student is ${which}: if one of your searches finds its ${which} admission rate, pass it as published_rate; don't spend extra steps hunting for it.`;
}

/** How past applicants near the student from their own high school fared at this school (Maia scattergrams). */
export function localRecord(scattergrams: ScattergramDoc | null, ws: Workspace, target: OddsTarget): LocalRecord | undefined {
  if (!scattergrams) return undefined;
  const c = scattergrams.colleges[target.college.slug] ?? (target.app?.slug ? scattergrams.colleges[target.app.slug] : undefined);
  const near = c ? summarizeCollege(c, studentPoint(scattergrams, ws)).near_student : null;
  // Only final results count: a deferral (or an unknown result) is neither an admit nor a denial.
  const decided = near ? near.accepted + near.denied + near.waitlisted : 0;
  return near && decided ? { applicants: decided, accepted: near.accepted } : undefined;
}

/** "A U EA: Admitted (Dean's Scholarship ...)"; notes are clipped and stop once their shared budget is spent. */
function decisionsLine(decided: DecidedApp[]): string {
  let left = NOTES_BUDGET;
  return decided.map((d) => {
    const head = `${d.name}${d.round ? ` ${d.round}` : ""}: ${d.outcome}`;
    const note = (d.note || "").replace(/\s+/g, " ").slice(0, Math.min(NOTE_CHARS, left));
    left -= note.length;
    return note ? `${head} (${note})` : head;
  }).join("; ");
}

/**
 * `scattergrams`: the student's imported Maia data, so each estimate sees how their own school's applicants fared.
 * `only`: one school's key, to re-estimate just that school; the application is reread only when the saved
 * read is missing or older than the profile.
 */
export function oddsPlan(ws: Workspace, scattergrams: ScattergramDoc | null = null, only?: string): OddsPlan {
  const open = openTargets(ws).filter((t) => !only || t.key === only);
  const student = scattergrams ? studentPoint(scattergrams, ws) : null;
  const local = (slug: string) => {
    const c = scattergrams?.colleges[slug];
    const label = scattergrams?.activeSource === "scoir" ? "Scoir" : "Maia";
    return c ? ` Your high school's past applicants (${label} scattergram): ${summaryLine(summarizeCollege(c, student)).replace(/^[^:]+: /, "")}.` : "";
  };
  const decided = knownDecisions(ws).slice(0, MAX_DECISIONS_LISTED);
  const schools: OddsStep[] = [];
  for (let i = 0; i < open.length; i += ODDS_SCHOOLS_PER_STEP) {
    const batch = open.slice(i, i + ODDS_SCHOOLS_PER_STEP);
    const lines = batch.map((target) => {
      const { key, college: c, app } = target;
      const base = baselineFor(c, ws, undefined, app, localRecord(scattergrams, ws, target));
      const round = app?.status === "deferred"
        ? `deferred from ${app.round || app.portal?.round || "an early round"} to Regular Decision (estimate the chance of admission in RD for a deferred applicant; weigh the school's deferral outcomes if published)`
        : chosenRound(c, ws, app) || "round not chosen";
      if (!base) return `- ${c.name} [${key}], ${round}: no admission rate saved; find its published rate and pass it as published_rate with its source. If the school publishes none (many schools outside the U.S.), estimate from what you found and save anyway; the range is kept wide.${local(c.slug)}`;
      const { min, max } = boundsFor(base.percent);
      return `- ${c.name} [${key}], ${round}: starting point ${base.percent}% (${base.source}); estimates are held between ${min}% and ${max}%.${residencyHint(ws, c, base.source)}${local(c.slug)}`;
    });
    schools.push({
      label: batch.map(({ college: c }) => c.short || c.name).join(" & "),
      keys: batch.map((t) => t.key),
      prompt:
        "Estimate admission chances at these schools the student is applying to (the key is in brackets):\n" +
        lines.join("\n") +
        (decided.length ? `\n\nDecisions so far: ${decisionsLine(decided)}.` : "") +
        "\n\n" +
        SCHOOL_INSTRUCTIONS,
    });
  }
  const readFresh = !!only && !!ws.applicationRead && ws.applicationRead.profileFingerprint === profileFingerprint(ws);
  return { read: readFresh ? null : readStep(), schools };
}
