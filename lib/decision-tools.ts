/** Copilot and MCP tools for the Decision board: what it shows, and how much each priority counts. */
import careerJson from "../public/data/career-ranking.json";
import type { CareerData } from "./career-ranking";
import type { ToolSpec } from "./chat-types";
import { decisionBoard } from "./decision-board";
import { DEFAULT_DECISION_WEIGHTS, askedWeights, isDefaultWeights, PRIORITIES, PRIORITY_ABOUT, readDecisionWeights, weightShares, type DecisionWeights, type Priority } from "./decision-weights";
import type { Workspace } from "./store";

export const BOARD_DESCRIPTION =
  `The Decision board: the schools that admitted the student (then waitlisted and deferred ones), ordered by fit. Fit is a 0-100 score on the student's own weights for ${PRIORITIES.map((k) => `${k} (${PRIORITY_ABOUT[k].toLowerCase()})`).join(", ")}. Returns each school's fit and its score on each priority, cost, advantages, disadvantages and switching rules, plus the AI's saved picks. Use it when the student asks which offer to take.`;
export const PRIORITIES_DESCRIPTION =
  `Sets how much each priority counts on the Decision board, as percentages that add up to 100. A priority you name gets that percentage and the ones left out share the rest in their current proportions; name all five to set each one. It reorders the student's offers and tells the board's AI what to go by. The default puts career first (${PRIORITIES.map((k) => `${k} ${DEFAULT_DECISION_WEIGHTS[k]}`).join(", ")}). Only change it when the student says what matters to them, and tell them the new order.`;

const properties = Object.fromEntries(PRIORITIES.map((k) => [k, { type: "integer", minimum: 0, maximum: 100 }]));
export const DECISION_BOARD_TOOL_SPECS: ToolSpec[] = [
  { name: "get_decision_board", description: BOARD_DESCRIPTION, parameters: { type: "object", properties: {}, additionalProperties: false } },
  { name: "set_decision_priorities", description: PRIORITIES_DESCRIPTION, parameters: { type: "object", properties, additionalProperties: false } },
];

export function decisionBoardResult(ws: Workspace) {
  const b = decisionBoard(ws, careerJson as unknown as CareerData);
  return {
    weights: { shares_percent: weightShares(b.weights), set_by_student: !isDefaultWeights(b.weights) }, judged_for_majors: b.targets,
    schools: b.schools.map((s) => ({
      school: s.name, standing: s.standing, fit: s.fit?.score ?? null, scores: s.fit?.parts ?? null, no_data_for: s.fit?.missing ?? [],
      forge_rank: s.average, yearly_cost: s.cost?.label ?? s.costNote, for: s.pros, against: s.cons, switching: s.switch.map((x) => `${x.major}: ${x.label}`),
    })),
    ai_picks: b.picks ? { picks: b.picks.picks.map((p) => ({ school: b.schools.find((s) => s.id === p.appId)?.name, headline: p.headline })), out_of_date: b.stale } : null,
  };
}

/** The named weights as given, with the others sharing what is left of 100: in proportion, or by the defaults when all are 0. */
function withRest(w: DecisionWeights, others: Priority[]): DecisionWeights {
  const by = others.some((k) => w[k] > 0) ? w : DEFAULT_DECISION_WEIGHTS;
  const rest = others.reduce((t, k) => t + by[k], 0) || 1;
  const left = 100 - PRIORITIES.reduce((t, k) => t + (others.includes(k) ? 0 : w[k]), 0);
  return weightShares(Object.fromEntries(PRIORITIES.map((k) => [k, others.includes(k) ? by[k] * left : w[k] * rest])) as DecisionWeights);
}

export async function setDecisionPriorities(a: Record<string, unknown>, mutate: (fn: (ws: Workspace) => Workspace) => Promise<Workspace>) {
  if (!PRIORITIES.some((k) => a[k] !== undefined)) return { error: `Nothing to save: give at least one of ${PRIORITIES.join(", ")}.` };
  const named = PRIORITIES.filter((k) => a[k] !== undefined);
  const total = named.reduce((t, k) => t + Number(a[k]), 0);
  if (total > 100 || (named.length === PRIORITIES.length && total !== 100)) return { error: `Not saved: those add up to ${total}%. ${named.length === PRIORITIES.length ? "All five must add up to exactly 100." : "Keep them at 100 or less."}` };
  let error = "";
  const ws = await mutate((w) => {
    const now = readDecisionWeights(w.decisionWeights);
    const asked = askedWeights.safeParse(Object.fromEntries(named.map((k) => [k, a[k]])));
    if (asked.success) return { ...w, decisionWeights: withRest({ ...now, ...asked.data }, PRIORITIES.filter((k) => !named.includes(k))) };
    error = "Not saved: weights are whole numbers from 0 to 100.";
    return w;
  });
  return error ? { error } : { saved: true, ...decisionBoardResult(ws) };
}

export async function runDecisionBoardTool(name: string, a: Record<string, unknown>, read: () => Promise<Workspace>, mutate: (fn: (ws: Workspace) => Workspace) => Promise<Workspace>): Promise<string | null> {
  if (name === "get_decision_board") return JSON.stringify(decisionBoardResult(await read()));
  if (name === "set_decision_priorities") return JSON.stringify(await setDecisionPriorities(a, mutate));
  return null;
}
