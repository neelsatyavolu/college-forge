import { useMemo, useState } from "react";
import { KICK_LABELS, normKick, type KickFigure, type KickMeasure, type KickSchool, type KickstartData } from "@/lib/kickstart-ranking";

const pct = (v: number | null | undefined) => (v == null ? "—" : `${Math.round(v * 100)}%`);
/** Job quality as a percent above or below graduates of the same majors nationally: 1.25 → "+25%". */
const vsMajor = (v: number) => `${v >= 1 ? "+" : "−"}${Math.abs(Math.round((v - 1) * 100))}%`;
const LEVEL: Record<string, string> = { "1": "Yes, for everyone", "0.5": "Some students", "0": "None found" };
const MEASURES: KickMeasure[] = ["quality", "outcome", "internship", "launch", "coop", "funding"];
const COL: Partial<Record<KickMeasure, string>> = { quality: "Job quality", outcome: "Outcomes", internship: "Internships", launch: "Working" };

function show(k: KickMeasure, f: KickFigure | undefined): string {
  if (!f) return "—";
  if (f.estimated) return "Est.";
  if (k === "quality") return vsMajor(f.value);
  return k === "coop" || k === "funding" ? LEVEL[String(f.value)] ?? "—" : pct(f.value);
}
/** Logistic approximation of the normal percentile. */
const percentile = (z: number) => Math.round(100 / (1 + Math.exp(-1.7 * z)));

type Props = { data: KickstartData; query: string };

export default function KickstartList({ data, query }: Props) {
  const [open, setOpen] = useState<string | null>(null);
  // Columns for the rate measures that count this year (a measure too few colleges publish is left out).
  const cols = (["quality", "outcome", "internship", "launch"] as KickMeasure[]).filter((k) => data.used.includes(k));
  const rows = useMemo(() => {
    const q = normKick(query);
    return data.colleges.filter((c) => !q || normKick(c.name).includes(q));
  }, [data, query]);
  return (
    <>
      <div className={`rk-list rk-list--kickstart rk-list--kick${cols.length}`} role="list" aria-label="Kickstart ranking">
        <div className="rk-row rk-row--head" aria-hidden="true">
          <span>Rank</span>
          <span>College</span>
          <span title="0 to 100 on this list. 100 is the best college here.">Score</span>
          {cols.map((k) => <span key={k} title={KICK_LABELS[k][1]}>{COL[k]}</span>)}
          <span />
        </div>
        {rows.map((c) => {
          const isOpen = open === c.key, id = `kick-${c.key}`;
          return (
            <div role="listitem" key={c.key} className={"rk-item" + (isOpen ? " is-open" : "")}>
              <button type="button" className="rk-row" aria-expanded={isOpen} aria-controls={id} onClick={() => setOpen(isOpen ? null : c.key)}>
                <span className="rk-rank">
                  <span className="rk-rank__n">{c.rank}</span>
                  {c.range[0] !== c.range[1] && <span className="rk-rank__range" title="Likely range given how many graduates reported">{c.range[0]}–{c.range[1]}</span>}
                </span>
                <span className="rk-school">
                  <span className="rk-school__name">{c.name}</span>
                  <span className="rk-school__meta">
                    {c.state ? `${c.state} · ` : ""}{c.list === "lac" ? `Liberal arts #${c.listRank}` : `National #${c.listRank}`}
                  </span>
                  {notes(c).length > 0 && <span className="rk-school__notes">{notes(c).join(" · ")}</span>}
                </span>
                <span className="rk-scorebar" aria-label={`Score ${c.score} of 100`}>
                  <span className="rk-scorebar__track"><span className="rk-scorebar__fill" style={{ width: `${Math.max(3, c.score)}%` }} /></span>
                  <span className="rk-scorebar__n">{Math.round(c.score)}</span>
                </span>
                {cols.map((k) => <span key={k} className="rk-cell rk-num" data-label={COL[k]}>{show(k, c.measures[k])}</span>)}
                <span className="rk-chevron" aria-hidden="true">{isOpen ? "−" : "+"}</span>
              </button>
              {isOpen && (
                <div id={id} className="rk-detail">
                  <Measures data={data} measures={c.measures} />
                  {c.schools.length > 0 && <SubSchools schools={c.schools} />}
                </div>
              )}
            </div>
          );
        })}
        {rows.length === 0 && <p className="rk-resultline rk-kick__empty">No college here matches.</p>}
      </div>
      {data.unranked.length > 0 && !query && (
        <details className="rk-details rk-kick__unranked">
          <summary>Not ranked ({data.unranked.length})</summary>
          <ul>{data.unranked.map((u) => <li key={u.key}><strong>{u.name}</strong>: {u.reason}</li>)}</ul>
        </details>
      )}
    </>
  );
}

/** Short tags under a college's name: estimated or partial figures, schools inside. */
function notes(c: KickstartData["colleges"][number]): string[] {
  return [
    c.estimated.includes("outcome") ? "outcome rate estimated" : c.partial.includes("outcome") ? "outcome rate partial" : "",
    c.estimated.includes("launch") || c.estimated.includes("quality") ? "no federal data" : "",
    c.schools.length ? `${c.schools.length} ${c.schools.length === 1 ? "school" : "schools"} ranked inside` : "",
  ].filter(Boolean);
}

function Measures({ data, measures }: { data: KickstartData; measures: KickSchool["measures"] }) {
  const tot = Object.values(data.weights).reduce((a, b) => a + (b ?? 0), 0) || 100;
  const cards = MEASURES.filter((k) => data.used.includes(k) || (data.shown?.includes(k) && measures[k]));
  return (
    <div className="rk-metrics rk-metrics--kick" style={{ "--kick-cards": cards.length } as React.CSSProperties}>
      {cards.map((k) => {
        const f = measures[k];
        const scored = data.used.includes(k);
        return (
          <div className="rk-metric" key={k}>
            <div className="rk-metric__top">
              <span>{KICK_LABELS[k][0]}</span>
              <span className="rk-metric__weight">{scored ? `${Math.round((100 * (data.weights[k] ?? 0)) / tot)}% of score` : "Not scored"}</span>
            </div>
            <div className="rk-metric__value">{show(k, f)}</div>
            <p>{KICK_LABELS[k][1]}</p>
            {f && f.estimated && <p className="rk-kick__src">Not published in a usable form, so this is the average of the colleges that publish it, with a wider rank range.</p>}
            {f && f.partial && <p className="rk-kick__src">Published, but without a stated reporting rate or a 1–12 month window, so it counts for less.</p>}
            {f && f.classYear && <p className="rk-kick__src">Class of {f.classYear}{f.windowMonths ? `, ${f.windowMonths} months out` : ""}{f.knowledgeRate ? `, ${pct(f.knowledgeRate)} reporting` : ""}</p>}
            {f && f.url && <a className="rk-kick__src" href={f.url} target="_blank" rel="noopener noreferrer" title={f.quote ?? undefined}>Source</a>}
            {f && scored && !f.estimated && <div className="rk-meter" title={`Better than about ${percentile(f.z)}% of the colleges here`}><span style={{ width: `${percentile(f.z)}%` }} /></div>}
            {!f && <p className="rk-kick__src">No figure that meets the rules, so this counts toward the score only through the other measures.</p>}
          </div>
        );
      })}
    </div>
  );
}

function SubSchools({ schools }: { schools: KickSchool[] }) {
  return (
    <div className="rk-topmajors">
      <h4>Schools inside</h4>
      <ul>
        {schools.map((s) => (
          <li key={s.name}>
            {s.name} <span>#{s.rank}{s.range[0] !== s.range[1] ? ` (${s.range[0]}–${s.range[1]})` : ""} · outcomes {pct(s.measures.outcome?.value)}{s.measures.internship ? ` · internships ${pct(s.measures.internship.value)}` : ""}</span>
          </li>
        ))}
      </ul>
      <p className="rk-detail__note">Each school shows the rank it would hold among the colleges on this list.</p>
    </div>
  );
}
