import { studentFacts } from "./list-facts";
import { nursingAdmission, nursingLabel, wantsNursing } from "./nursing-admission";
import { EXTRA_TOOL_SPECS, runExtraTool } from "./copilot-extra-tools";
import { recExtras, trackedAppIds, withoutExtras } from "./recommenders";
import { bridgeToolSpecs, runBridgeTool } from "./copilot-bridge-tools";
import type { ToolSpec, ToolExecutor } from "./chat-types";
import { runWebSearch, runWebFetch } from "./web-search-tool";
import {
  getWorkspace,
  updateWorkspace,
  readUpload,
  type Workspace,
  type College,
} from "./store";
import { slugify, upsertCollegeInto, removeCollegeFrom } from "./colleges";
import { gateAiCollegeAdd } from "./seed-college-list";
import { recommendColleges } from "./college-recommendations";
import { mergeSupplements } from "./essay-supplements";
import { essayView, withSuggestion } from "./essay-tools";
import { applyRounds, workloadSummary, type RoundChoice } from "./application-rounds";
import { editApp, findApp, isRound, isStatus, newApp, replaceApp, statusInfo } from "./tracker";
import { oddsFromArgs, oddsTargets, readFromArgs } from "./admission-odds";
import { applicationMaterial, localRecord, schoolMaterial } from "./odds-plan";
import { loadScattergrams } from "./scattergram-summary";
import { PROFILE_TOOL_SPECS, runProfileTool } from "./hub-profile-tools";
import { checkAidAgainstWorkspace, checkFinancialAid, checkScholarshipList, mergeScholarshipList } from "./aid-validate";
import { aidPlan } from "./aid-plan";
import { AID_TOOL_SPECS, runAidTool } from "./aid-tools";

class AidToolError extends Error {}
import { DECISION_TOOL_SPECS, runDecisionTool } from "./decision-picks";
import { DECISION_BOARD_TOOL_SPECS, runDecisionBoardTool } from "./decision-tools";
import { RANKING_TOOL_SPECS, runRankingTool } from "./ranking-tools";

type Args = Record<string, unknown>;

/**
 * Builds the copilot's tool set for one workspace. Every mutating tool loads
 * the workspace, applies an immutable change, persists it, and returns a short
 * confirmation the model relays to the user. The hub UI re-fetches the
 * workspace after each turn, so these writes show up on the page immediately.
 */
const MIX_WORDS = /\b(reach|reaches|balanced|likely|safer|safety|safeties|ambitious|conservative|mix|target)\b/i;

const NUMBER_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];

/** Whether the student's own message gives this count (as digits, or "none"/"zero" for 0). */
export function saidCount(userText: string, value: unknown): boolean {
  const n = String(value ?? "").trim();
  if (!/^\d{1,2}$/.test(n)) return false;
  if (new RegExp(`(^|[^\\d])${Number(n)}([^\\d]|$)`).test(userText)) return true;
  const word = NUMBER_WORDS[Number(n)];
  if (word && new RegExp(`\\b${word}\\b`, "i").test(userText)) return true;
  return Number(n) === 0 && /\b(none|zero|no quick|no schools?|not any)\b/i.test(userText);
}

/**
 * While setup's early-plan card waits for the student to confirm it, an ED change made in chat updates that
 * plan too, so the card the student confirms shows the school they chose.
 */
function withPendingStrategyEd(ws: Workspace): Workspace {
  const iv = ws.onboarding?.interview;
  if (!iv || iv.phase !== "strategy" || !iv.strategy || iv.strategy.confirmed) return ws;
  const { ed: _old, ...rest } = iv.strategy;
  const strategy = ws.ed?.school ? { ...rest, ed: ws.ed.school } : rest;
  return { ...ws, onboarding: { ...ws.onboarding, interview: { ...iv, strategy } } };
}

export function makeHubTools(
  workspaceId: string,
  opts?: { userText?: string; draftStorageKey?: string }
): { tools: ToolSpec[]; executeTool: ToolExecutor } {
  const wsTag = workspaceId.slice(0, 8);
  const userText = opts?.userText || "";

  function assertWorkspaceScope(ws: Workspace): void {
    if (opts?.draftStorageKey && ws.draftStorageKey !== opts.draftStorageKey) {
      throw new Error("This workspace was reset or changed. Start a new chat before using workspace tools.");
    }
  }

  async function scopedWorkspace(): Promise<Workspace> {
    const ws = await getWorkspace(workspaceId);
    assertWorkspaceScope(ws);
    return ws;
  }

  async function mutate(fn: (ws: Workspace) => Workspace): Promise<Workspace> {
    const next = await updateWorkspace(workspaceId, (ws) => {
      assertWorkspaceScope(ws);
      return fn(ws);
    });
    console.log(
      `[hub-tools] ws=${wsTag} persisted colleges=${next.colleges.length} ` +
        `activities=${next.profile.activities.length} honors=${next.profile.honors.length} ` +
        `dates=${next.criticalDates.length} ed=${next.ed ? next.ed.school : "none"}`
    );
    return next;
  }

  const tools: ToolSpec[] = [
    {
      name: "get_college_recommendations",
      description: "Read personalized college suggestions grounded in Forge's fair ranking, federal outcomes and stored admissions data. Call before recommending a college list. Returns real schools, evidence, provisional academic categories, sources and limitations. Does not change the list. Never invent absent data or call outcome rankings personal admission chances.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "read_upload",
      description:
        "Read the full text of a file the user uploaded to their hub (transcript, resume, award list, college list, essay draft, etc.). Use this FIRST whenever uploads are listed in the system prompt, then extract structured data and write it with the other tools.",
      parameters: {
        type: "object",
        properties: { name: { type: "string", description: "Exact upload filename from the system prompt." } },
        required: ["name"],
        additionalProperties: false,
      },
    },
    ...PROFILE_TOOL_SPECS,
    {
      name: "upsert_college",
      description:
        "Add or update a real college on the saved list, matched by canonical slug or Scorecard ID. For recommendations, call get_college_recommendations first and copy its college fields. Preserve provisional categories; omit tier for Research/unknown. Save only sourced facts. Never invent admission probabilities or use a fair rank as a US News rank. Adding a college opens its essay group. Existing choices are preserved. Server may reject unsupported ultra-selective additions; do not retry rejected schools.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string" }, short: { type: "string", description: "Short display name, e.g. 'MIT'" },
          scorecardId: { type: "integer", description: "Federal UNITID from grounded evidence." },
          slug: { type: "string" }, location: { type: "string", description: "'City, ST · Setting'" },
          setting: { type: "string", description: "urban | suburban | town" }, rank: { type: "number" },
          admit: { type: "string" }, satRange: { type: "string" }, gpa: { type: "string" },
          tier: { type: "string", description: "reach | target | safety (Likely). Omit when evidence says Research/unknown." },
          verdict: {
            type: "object",
            properties: { tone: { type: "string", description: "top | good | caution" }, label: { type: "string" } },
          },
          priority: { type: "boolean", description: "true for the top ED/priority school" },
          major: { type: "string" }, deadline: { type: "string", description: "e.g. 'ED · Nov 1'" },
          supp: { type: "string", description: "No supps | Supps optional | Supps required" },
          tags: {
            type: "array",
            items: { type: "object", properties: { label: { type: "string" }, tone: { type: "string" } } },
          },
          size: { type: "string" }, act: { type: "string" }, netPrice: { type: "string" },
          grad6: { type: "string" }, earnings: { type: "string" }, fee: { type: "string" }, transfer: { type: "string" },
          plans: {
            type: "array",
            items: { type: "object", properties: { plan: { type: "string" }, rate: { type: "string" } } },
          },
          deadlines: {
            type: "array",
            items: { type: "object", properties: { plan: { type: "string" }, date: { type: "string" } } },
          },
        },
        required: ["name"],
        additionalProperties: false,
      },
    },
    {
      name: "remove_college",
      description: "Remove a college from the list by slug.",
      parameters: {
        type: "object",
        properties: { slug: { type: "string" } },
        required: ["slug"],
        additionalProperties: false,
      },
    },
    {
      name: "set_early_decision",
      description: "Set the priority Early Decision school shown on the Overview page. Pass school:null to clear it.",
      parameters: {
        type: "object",
        properties: {
          school: { type: ["string", "null"] },
          deadline: { type: "string", description: "ISO date 'YYYY-MM-DD'" },
          daysLeft: { type: "number" }, reason: { type: "string" },
        },
        required: ["school"],
        additionalProperties: false,
      },
    },
    {
      name: "set_application_rounds",
      description:
        "Choose the round the student applies in at each school (e.g. EA, RD, ED I). plan must match one of that school's saved deadline plans exactly. The Timeline and Planner then show only that round's dates. Returns the resulting workload by half month so you can rebalance.",
      parameters: {
        type: "object",
        properties: {
          rounds: {
            type: "array",
            items: {
              type: "object",
              properties: { slug: { type: "string" }, plan: { type: "string" } },
              required: ["slug", "plan"],
            },
          },
        },
        required: ["rounds"],
        additionalProperties: false,
      },
    },
    {
      name: "set_critical_dates",
      description: "Replace the AI-written milestones on the Timeline and Overview. Dates the student added themselves are kept automatically.",
      parameters: {
        type: "object",
        properties: {
          dates: {
            type: "array",
            items: {
              type: "object",
              properties: { date: { type: "string" }, label: { type: "string" }, detail: { type: "string" } },
              required: ["date", "label"],
            },
          },
        },
        required: ["dates"],
        additionalProperties: false,
      },
    },
    {
      name: "set_essays",
      description:
        "Update essay prompts. commonApp replaces the Common App list if provided. supplements is a PARTIAL map: each college slug (or 'uc-application' for UC PIQs) you pass is merged in without wiping other schools. Each essay needs id, label, prompt, limit, unit ('words'). After adding schools, call this with researched real prompts to replace placeholders.",
      parameters: {
        type: "object",
        properties: {
          commonApp: { type: "array", items: { type: "object" } },
          supplements: {
            type: "object",
            description:
              "{ '<college-slug>': [essay, …], 'uc-application': [piq, …] }. Partial — only listed slugs are updated.",
          },
        },
        additionalProperties: false,
      },
    },
    {
      name: "get_essay",
      description:
        "Read one essay: its prompt, limit, the student's current draft and word count, its status, and any suggestion of yours they haven't used yet. Call this before giving feedback on an essay; the id comes from the Essays tab request or the workspace snapshot.",
      parameters: {
        type: "object",
        properties: { id: { type: "string", description: "Essay id, e.g. 'ca-ps-1', 'uc-piq-3' or 'duke-university-supp-1'." } },
        required: ["id"],
        additionalProperties: false,
      },
    },
    {
      name: "suggest_essay_edit",
      description:
        "Offer a revised full text for one essay. It is saved beside the draft for the student to use or dismiss on the Essays tab; their draft is not changed. Keep it within the essay's limit and in the student's own voice. Don't invent experiences they haven't described.",
      parameters: {
        type: "object",
        properties: {
          id: { type: "string" },
          text: { type: "string", description: "The full suggested essay text." },
        },
        required: ["id", "text"],
        additionalProperties: false,
      },
    },
    {
      name: "web_search",
      description:
        "Search the LIVE web (Exa + TinyFish when configured) for current facts: admit rates, ED/RD deadlines, SAT ranges, net price, rankings, supplements, scholarships. Returns ranked results, URLs, excerpts, and deep-reads of top pages when TinyFish is available. Always use before inventing numbers. Cite source URLs.",
      parameters: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description:
              "Specific query, e.g. 'Boston University Class of 2029 acceptance rate' or 'UCSB RD application deadline 2026'.",
          },
        },
        required: ["query"],
        additionalProperties: false,
      },
    },
    {
      name: "web_fetch",
      description:
        "Fetch a full web page as clean markdown (TinyFish Fetch). Use after web_search when you need the complete admissions page, Common Data Set, or deadline FAQ. Pass a full https URL.",
      parameters: {
        type: "object",
        properties: {
          url: { type: "string", description: "Full https URL from search results or an official school page." },
          purpose: {
            type: "string",
            description: "Optional: what you need from the page (e.g. 'RD deadline and test policy').",
          },
        },
        required: ["url"],
        additionalProperties: false,
      },
    },
    {
      name: "set_recommendations",
      description:
        "Replace the recommendation-letter tracker list. status ∈ not_asked | asked | in_progress | submitted | waived. type ∈ counselor | teacher | other. schools are application ids from list_applications; askedAt is yyyy-mm-dd. Keep fields you are not changing.",
      parameters: {
        type: "object",
        properties: {
          recommendations: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                type: { type: "string" },
                subject: { type: "string" },
                status: { type: "string" },
                deadline: { type: "string" },
                notes: { type: "string" },
                askedAt: { type: "string" },
                email: { type: "string" },
                schools: { type: "array", items: { type: "string" } },
                thankYouSent: { type: "boolean" },
                bragSheet: { type: "string" },
              },
              required: ["name", "type"],
            },
          },
        },
        required: ["recommendations"],
        additionalProperties: false,
      },
    },
    {
      name: "set_scholarships",
      description:
        "Replace the scholarship tracker. status ∈ researching | in_progress | submitted | won | lost | skipped. deadline is yyyy-mm-dd or empty; url starts with https://. For a school's own award, set kind \"school\" and slug to the college's slug on the list.",
      parameters: {
        type: "object",
        properties: {
          scholarships: {
            type: "array",
            items: {
              type: "object",
              properties: {
                id: { type: "string" },
                name: { type: "string" },
                amount: { type: "string" },
                deadline: { type: "string" },
                status: { type: "string" },
                url: { type: "string" },
                notes: { type: "string" },
                kind: { type: "string", enum: ["outside", "school"] },
                slug: { type: "string" },
              },
              required: ["name"],
            },
          },
        },
        required: ["scholarships"],
        additionalProperties: false,
      },
    },
    {
      name: "set_financial_aid",
      description:
        "Update the FAFSA / CSS Profile / IDOC checklist. fafsaStatus, cssStatus and idocStatus ∈ not_started | in_progress | submitted | processed (css and idoc also n_a). fafsaOpenDate is yyyy-mm-dd.",
      parameters: {
        type: "object",
        properties: {
          fafsaStatus: { type: "string" },
          cssStatus: { type: "string" },
          idocStatus: { type: "string" },
          fafsaOpenDate: { type: "string" },
          notes: { type: "string" },
        },
        additionalProperties: false,
      },
    },
    {
      name: "get_aid_plan",
      description:
        "Read which aid forms each school on the Applications tab needs (CSS Profile required / not required / unknown, IDOC), with the research source, aid and scholarship deadlines, open aid follow-ups and suggested to-dos. Read-only: add the to-dos with add_follow_up. \"unknown\" means check the school's aid page, never that it isn't required.",
      parameters: { type: "object", properties: {}, additionalProperties: false },
    },
    {
      name: "read_application",
      description: "Read the student's profile, essay drafts and list of uploads in one go (the 'Estimate my chances' read step). With school set to a school's key, read instead the supplements the student is writing for that school, with drafts and status, and their logged demonstrated interest (the per-school estimate step).",
      parameters: { type: "object", properties: { school: { type: "string", description: "A school's key from the estimate step, e.g. a shortlist slug or app:<id>." } }, additionalProperties: false },
    },
    {
      name: "set_application_read",
      description: "Save what you took from the student's whole application (profile, activities, essays) for chance estimates. Only for the 'Estimate my chances' read step. No names, contact details, ID numbers, race or ethnicity.",
      parameters: {
        type: "object",
        properties: {
          summary: { type: "string", description: "Two or three sentences a reader would say about this applicant." },
          academics: { type: "string" }, activities: { type: "string" }, essays: { type: "string" },
          context: { type: "string", description: "Circumstances a reader weighs (first-gen, residency, family duties, hooks)." },
          strengths: { type: "array", items: { type: "string" } },
          concerns: { type: "array", items: { type: "string" } },
        },
        required: ["summary"],
        additionalProperties: false,
      },
    },
    {
      name: "set_admission_odds",
      description: "Save an admission chance estimate for one school. The server holds the percent within a fixed range of the school's published admission rate (shown as the starting point in the request). Cite https sources.",
      parameters: {
        type: "object",
        properties: {
          key: { type: "string", description: "The school's key from the request, in brackets." },
          percent: { type: "number", description: "Estimated chance, 1-95." },
          low: { type: "number" }, high: { type: "number" },
          summary: { type: "string", description: "One or two plain sentences on why." },
          factors: {
            type: "array",
            items: {
              type: "object",
              properties: { label: { type: "string" }, effect: { type: "string", enum: ["up", "down", "neutral"] }, detail: { type: "string" } },
              required: ["label", "effect"],
              additionalProperties: false,
            },
          },
          sources: { type: "array", items: { type: "string" }, description: "https pages used." },
          published_rate: { type: "number", description: "A newer or round-specific published admission rate you found, as a percent. 0 or omitted if none." },
          published_rate_label: { type: "string", description: "e.g. 'ED admission rate, Class of 2029 (CDS)'" },
        },
        required: ["key", "percent", "summary"],
        additionalProperties: false,
      },
    },
    {
      name: "set_application_status",
      description:
        "Track an application (Progress and Portals tabs) (adds the school if it isn't tracked yet). school: a shortlist slug or the college's name. status ∈ planning (not started) | in_progress | final_checks | submitted | submitted_npy (submitted, no portal yet) | complete (under review) | deferred | waitlisted | admitted | committed | denied | withdrawn. Optional round (ED, ED2, EA, REA, RD, Rolling), deadline (yyyy-mm-dd), notes.",
      parameters: {
        type: "object",
        properties: {
          school: { type: "string" },
          status: { type: "string" },
          round: { type: "string" },
          deadline: { type: "string" },
          notes: { type: "string" },
        },
        required: ["school", "status"],
        additionalProperties: false,
      },
    },
  ];

  // The MCP server's tracker, sharing and read tools, for everything the list above doesn't cover.
  const bridged = bridgeToolSpecs(new Set([...tools.map((t) => t.name), ...PROFILE_TOOL_SPECS.map((t) => t.name), ...EXTRA_TOOL_SPECS.map((t) => t.name), ...DECISION_TOOL_SPECS.map((t) => t.name), ...DECISION_BOARD_TOOL_SPECS.map((t) => t.name), ...AID_TOOL_SPECS.map((t) => t.name), ...RANKING_TOOL_SPECS.map((t) => t.name)]));
  const bridgedNames = new Set(bridged.map((t) => t.name));
  const allTools = [...tools, ...EXTRA_TOOL_SPECS, ...DECISION_TOOL_SPECS, ...DECISION_BOARD_TOOL_SPECS, ...AID_TOOL_SPECS, ...RANKING_TOOL_SPECS, ...bridged];

  const executeTool: ToolExecutor = async (name, argsJson) => {
    // Log the operation, not student details or URLs contained in arguments.
    console.log(`[hub-tools] ws=${wsTag} CALL ${name}`);
    let a: Args;
    try {
      a = JSON.parse(argsJson || "{}");
      if (!a || typeof a !== "object" || Array.isArray(a)) return `Invalid JSON object arguments for ${name}.`;
    } catch {
      console.error(`[hub-tools] ws=${wsTag} ${name} — invalid JSON args`);
      return `Invalid JSON arguments for ${name}.`;
    }

    try {
      // A model saving other list preferences tends to pass the current ambition along. Only the student's
      // own answer about their mix (reach / balanced / likely) changes it, so the interview really asks.
      if (name === "set_list_preferences" && a.ambition !== undefined && !MIX_WORDS.test(userText)) {
        const { ambition: _ignored, ...rest } = a;
        a = rest;
      }
      // Application counts likewise come from the student: a number they typed or picked, or a
      // recommendation they accepted. A count the model inferred (say, 0 quick apps) is dropped.
      const droppedCounts: string[] = [];
      if (name === "set_list_preferences" && a.countsRecommended !== true) {
        // Codex fills unused fields with "": that's no answer. A count resent unchanged (the model passing
        // the 8 saved last turn along with this turn's 2) is no change, not an invented number.
        const saved = (await getWorkspace(workspaceId)).onboarding.listPrefs;
        for (const key of ["suppCount", "noSuppCount"] as const) {
          const v = a[key];
          if (v === "" || v === null || (v !== undefined && saved?.[key] !== undefined && String(saved[key]) === String(v).trim())) {
            const { [key]: _same, ...rest } = a;
            a = rest;
          }
        }
        for (const key of ["suppCount", "noSuppCount"] as const) {
          if (a[key] !== undefined && !saidCount(userText, a[key])) {
            droppedCounts.push(key);
            const { [key]: _dropped, ...rest } = a;
            a = rest;
          }
        }
      }
      const countNote = droppedCounts.length
        ? ` Not saved: ${droppedCounts.join(" and ")} (the student hasn't given ${droppedCounts.length === 1 ? "that number" : "those numbers"}). Ask with a number question, or recommend counts and save them with countsRecommended true once they agree.`
        : "";
      const profileReply = await runProfileTool(name, a, mutate);
      if (profileReply !== null) return profileReply + countNote;
      const extraReply = await runExtraTool(workspaceId, mutate, name, a, scopedWorkspace);
      if (extraReply !== null) return extraReply;
      const decisionReply = await runDecisionTool(name, a, mutate);
      if (decisionReply !== null) return decisionReply;
      const boardReply = await runDecisionBoardTool(name, a, scopedWorkspace, mutate);
      if (boardReply !== null) return boardReply;
      const aidReply = await runAidTool(name, a, mutate, scopedWorkspace);
      if (aidReply !== null) return aidReply;
      const rankingReply = await runRankingTool(name, a, scopedWorkspace, mutate);
      if (rankingReply !== null) return rankingReply;
      switch (name) {
        case "get_college_recommendations": {
          const ws = await scopedWorkspace();
          const result = recommendColleges(ws, { morePerTier: 8 });
          // What each school would cost this family and whether it needs supplements, from Forge's research files.
          const forYou = (name: string, slug?: string) => {
            const f = studentFacts(ws, name, slug);
            const nursing = wantsNursing(ws.profile.intended) ? nursingLabel(nursingAdmission(slug)) : null;
            return { netPriceForYou: f.netPrice?.label ?? (f.outOfState ? "out-of-state public: the income averages are for residents; check the nonresident cost" : null), fitsBudget: f.fitsBudget, supplements: f.supplements, ...(nursing ? { nursingEntry: nursing } : {}) };
          };
          return JSON.stringify({
            ...result,
            recommendations: result.recommendations.map((r) => ({ ...r, forYou: forYou(r.college.name, r.college.slug) })),
            more: (result.more ?? []).map((m) => ({ ...m, ...forYou(m.name, m.slug) })),
            inState: (result.inState ?? []).map((m) => ({ ...m, ...forYou(m.name, m.slug) })),
          });
        }
        case "read_upload": {
          if (typeof a.name !== "string") return "read_upload requires a string 'name'.";
          await scopedWorkspace();
          const text = await readUpload(workspaceId, a.name);
          return text === null ? `No upload named "${a.name}" was found.` : text;
        }
        case "web_search": {
          if (typeof a.query !== "string") return "web_search requires a string 'query'.";
          const r = await runWebSearch(a.query);
          return r.ok ? r.content : r.error;
        }
        case "web_fetch": {
          if (typeof a.url !== "string") return "web_fetch requires a string 'url'.";
          const purpose = typeof a.purpose === "string" ? a.purpose : undefined;
          const r = await runWebFetch(a.url, purpose);
          return r.ok ? r.content : r.error;
        }
        case "upsert_college": {
          if (typeof a.name !== "string") return "upsert_college requires a 'name'.";
          const slug = typeof a.slug === "string" && a.slug ? a.slug : slugify(a.name);
          const short = typeof a.short === "string" && a.short ? a.short : a.name;
          // Agent-added schools are kept on a rebalance, even when the agent re-saves a seeded row.
          const incoming = { ...a, slug, short, origin: "agent" } as unknown as College;
          await mutate((ws) => {
            // The gate must inspect the same latest version that is committed.
            const gate = gateAiCollegeAdd({ ws, incoming, userText });
            if (!gate.allow) throw new Error(`NOT added "${a.name}": ${gate.reason} Do not retry this rejected school.`);
            return upsertCollegeInto(ws, incoming);
          });
          return `Saved "${a.name}" to the school list${a.tier ? ` as a ${a.tier}` : ""}.`;
        }
        case "remove_college": {
          if (typeof a.slug !== "string") return "remove_college requires a 'slug'.";
          await mutate((ws) => removeCollegeFrom(ws, a.slug as string));
          return `Removed ${a.slug}.`;
        }
        case "set_early_decision": {
          await mutate((ws) => withPendingStrategyEd({
            ...ws,
            ed:
              a.school === null || a.school === ""
                ? null
                : {
                    school: String(a.school),
                    deadline: typeof a.deadline === "string" ? a.deadline : "",
                    daysLeft: typeof a.daysLeft === "number" ? a.daysLeft : "",
                    reason: typeof a.reason === "string" ? a.reason : "",
                  },
          }));
          return a.school ? `Set Early Decision to ${a.school}.` : "Cleared Early Decision.";
        }
        case "set_application_rounds": {
          if (!Array.isArray(a.rounds)) return "set_application_rounds requires a 'rounds' array.";
          let outcome = { saved: [] as string[], problems: [] as string[] };
          const next = await mutate((ws) => {
            const result = applyRounds(ws, a.rounds as RoundChoice[]);
            outcome = result;
            return result.ws;
          });
          const { saved, problems } = outcome;
          return [
            `Saved rounds for ${saved.length} school${saved.length === 1 ? "" : "s"}.`,
            problems.length ? `Not saved: ${problems.join(" ")}` : "",
            `Workload: ${workloadSummary(next)}`,
          ].filter(Boolean).join("\n");
        }
        case "set_critical_dates": {
          if (!Array.isArray(a.dates)) return "set_critical_dates requires a 'dates' array.";
          const dates = (a.dates as Workspace["criticalDates"]).map(({ source: _source, ...d }) => d);
          await mutate((ws) => ({
            ...ws,
            criticalDates: [...ws.criticalDates.filter((d) => d.source === "student"), ...dates],
          }));
          return `Saved ${(a.dates as unknown[]).length} critical dates.`;
        }
        case "set_essays": {
          await mutate((ws) => {
            const supplements =
              a.supplements && typeof a.supplements === "object"
                ? mergeSupplements(
                    ws.essays.supplements,
                    a.supplements as Workspace["essays"]["supplements"]
                  )
                : ws.essays.supplements;
            return {
              ...ws,
              essays: {
                commonApp: Array.isArray(a.commonApp)
                  ? (a.commonApp as Workspace["essays"]["commonApp"])
                  : ws.essays.commonApp,
                supplements,
              },
            };
          });
          const slugs =
            a.supplements && typeof a.supplements === "object"
              ? Object.keys(a.supplements as object)
              : [];
          return slugs.length
            ? `Updated essay prompts for: ${slugs.join(", ")}.`
            : "Updated essays.";
        }
        case "get_essay": {
          if (typeof a.id !== "string" || !a.id) return "get_essay requires an essay 'id'.";
          const view = essayView(await scopedWorkspace(), a.id);
          return view ? JSON.stringify(view) : `No essay has the id "${a.id}".`;
        }
        case "suggest_essay_edit": {
          if (typeof a.id !== "string" || !a.id) return "suggest_essay_edit requires an essay 'id'.";
          if (typeof a.text !== "string" || !a.text.trim()) return "suggest_essay_edit requires the suggested 'text'.";
          let problem = "";
          await mutate((ws) => {
            const r = withSuggestion(ws, a.id as string, a.text as string);
            if (!r.ok) { problem = r.error; return ws; }
            return r.value;
          });
          return problem || "Saved the suggestion. The student can use it or dismiss it on the Essays tab.";
        }
        case "set_recommendations": {
          if (!Array.isArray(a.recommendations)) return "set_recommendations requires a recommendations array.";
          const given = a.recommendations as Workspace["recommendations"];
          if (given.some((r) => !r || typeof r !== "object" || typeof r.name !== "string" || !r.name.trim())) return "Each recommender needs a name.";
          const recommendations = await mutate((ws) => {
            const ids = trackedAppIds(ws);
            return {
              ...ws,
              recommendations: given.map((r, i) => {
                // Per-school fields the model leaves out (email, schools, brag sheet...) keep their saved values.
                const existing = r.id ? ws.recommendations.find((x) => x.id === r.id) : undefined;
                return {
                  ...withoutExtras(r),
                  ...recExtras(r as Record<string, unknown>, existing, ids),
                  id: r.id || `rec-${i + 1}`,
                  status: r.status || "not_asked",
                };
              }),
            };
          }).then((ws) => ws.recommendations);
          return `Saved ${recommendations.length} recommenders.`;
        }
        case "set_scholarships": {
          if (!Array.isArray(a.scholarships)) return "set_scholarships requires a scholarships array.";
          const checked = checkScholarshipList(a.scholarships);
          if (!checked.ok) return checked.error;
          try {
            await mutate((ws) => {
              // Thrown, not returned, so a refused write doesn't save (and bump the revision).
              const problem = checkAidAgainstWorkspace(ws, { scholarships: checked.value });
              if (problem) throw new AidToolError(problem);
              return { ...ws, scholarships: mergeScholarshipList(ws.scholarships, checked.value) };
            });
          } catch (err) {
            if (err instanceof AidToolError) return err.message;
            throw err;
          }
          return `Saved ${checked.value.length} scholarships.`;
        }
        case "set_financial_aid": {
          // Models fill unused fields with "": those mean "not given", except notes, where "" clears.
          const checked = checkFinancialAid(Object.fromEntries(Object.entries(a).filter(([k, v]) => v !== "" || k === "notes")));
          if (!checked.ok) return checked.error;
          await mutate((ws) => ({ ...ws, financialAid: { ...ws.financialAid, ...checked.value } }));
          return "Updated financial aid checklist.";
        }
        case "get_aid_plan": {
          return JSON.stringify(aidPlan(await scopedWorkspace()));
        }
        case "read_application": {
          if (typeof a.school === "string" && a.school.trim()) return schoolMaterial(await scopedWorkspace(), a.school.trim().slice(0, 120));
          return applicationMaterial(await scopedWorkspace());
        }
        case "set_application_read": {
          const read = readFromArgs(a, new Date().toISOString());
          if (!read) return "set_application_read requires a summary.";
          await mutate((ws) => ({ ...ws, applicationRead: readFromArgs(a, read.readAt, ws) || read }));
          return "Saved the application read.";
        }
        case "set_admission_odds": {
          const key = typeof a.key === "string" ? a.key : typeof a.slug === "string" ? a.slug : "";
          if (!key) return "set_admission_odds requires the school's key.";
          let reply = "";
          const scattergrams = await loadScattergrams(workspaceId);
          await mutate((ws) => {
            const target = oddsTargets(ws).find((t) => t.key === key);
            if (!target) throw new Error(`No school with key "${key}" is being estimated.`);
            const r = oddsFromArgs(target.college, ws, a, new Date().toISOString(), target.app, localRecord(scattergrams, ws, target));
            if (!r.ok) throw new Error(r.error);
            reply = `Saved ${target.college.short || target.college.name}: ${r.odds.percent}% (${r.odds.low}–${r.odds.high}%).${r.note}`;
            return { ...ws, admissionOdds: { ...(ws.admissionOdds || {}), [key]: r.odds } };
          });
          return reply;
        }
        case "set_application_status": {
          if (typeof a.school !== "string" || typeof a.status !== "string") {
            return "set_application_status requires school and status.";
          }
          if (!isStatus(a.status)) return `Unknown status "${a.status}".`;
          const edit = {
            status: a.status,
            ...(isRound(a.round) ? { round: a.round } : {}),
            ...(typeof a.deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(a.deadline) ? { deadline: a.deadline } : {}),
            ...(typeof a.notes === "string" ? { notes: a.notes } : {}),
          };
          let label = "";
          // Through the scoped mutate, so a tool call from before a reset can't write into the new workspace.
          await mutate((ws) => {
            const school = a.school as string;
            const shortlisted = ws.colleges.find((c) => c.slug === school);
            const existing = findApp(ws.tracker, shortlisted?.slug ?? school) ?? (shortlisted ? findApp(ws.tracker, shortlisted.name) : undefined);
            const next = editApp(existing ?? newApp({ name: shortlisted?.name ?? school, slug: shortlisted?.slug }), edit);
            label = `${next.name}: ${statusInfo(next.status).label}.`;
            return { ...ws, tracker: existing ? replaceApp(ws.tracker, next) : { ...ws.tracker, apps: [...ws.tracker.apps, next] } };
          });
          return label;
        }
        default: {
          await scopedWorkspace();
          const bridgedReply = await runBridgeTool(workspaceId, bridgedNames, name, argsJson);
          if (bridgedReply !== null) return bridgedReply;
        }
          console.error(`[hub-tools] ws=${wsTag} unknown tool ${name}`);
          return `Unknown tool: ${name}`;
      }
    } catch (err) {
      // Surfaced to the model AND to the logs — a silently failing write is
      // exactly how "the AI said it updated but the page is blank" happens.
      console.error(`[hub-tools] ws=${wsTag} ${name} FAILED:`, err);
      return `Tool ${name} failed: ${err instanceof Error ? err.message : String(err)}`;
    }
  };

  return { tools: allTools, executeTool };
}
