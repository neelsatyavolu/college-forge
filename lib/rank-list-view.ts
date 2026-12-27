import rankListModule from "../public/hub/rank-list.js";
import { forgeList, summaryOf } from "./forge-list";
import type { Workspace } from "./store";

const { copyText } = rankListModule as unknown as { copyText: (rows: { app: { name: string; round: string } }[]) => string };

export type RankListRow = {
  id: string;
  name: string;
  /** Place in the Forge ranking; null for a school it has no data for. */
  position: number | null;
  /** The same place, under the name released iPhone apps read. */
  average: number | null;
  /** "Forge #12 · U.S. News #15 · …", or "Not ranked". */
  summary: string;
  detail: string;
  outcome: "admitted" | "committed" | null;
};
export type RankListView = { rows: RankListRow[]; copyText: string };

/** The student's applications in Forge ranking order, in the shape /api/rankings/list has always had. */
export function buildRankListView(ws: Workspace | null): RankListView {
  const { mine, rows } = forgeList(ws);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return {
    rows: mine.map((m, i) => {
      const r = m.school == null ? undefined : byId.get(m.school);
      const text = r ? summaryOf(r) : { summary: "Not ranked", detail: "Not ranked" };
      return { id: m.appId, name: m.name, position: r ? i + 1 : null, average: r?.rank ?? null, ...text, outcome: m.outcome };
    }),
    copyText: copyText(mine.map((m) => ({ app: { name: m.name, round: m.round } }))),
  };
}
