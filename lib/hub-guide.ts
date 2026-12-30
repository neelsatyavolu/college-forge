/**
 * What the copilot knows about Forge itself: every tab in the hub (public/hub/nav.js) and the full pages
 * beside it, what each shows, where its data comes from and which tools read or change it. Students ask
 * about tabs by name ("why is Northwestern first on my Ranked list?"), so the copilot needs this to answer
 * about the page they're looking at. tests/hub-guide.test.cjs fails when a tab has no entry here.
 * When you add or change a tab, update its entry (see AGENTS.md "Keep the copilot informed").
 */
export const HUB_TABS: Record<string, { label: string; what: string; tools: string[] }> = {
  today: {
    label: "Today",
    what: "The home page shows submission progress, a season line (application deadlines above it and decision dates below it, by college logo, with today marked), school follow-ups, writing steps, upcoming dates and applications. Adding a task creates a follow-up in Progress. On a wide window every page is in the sidebar. On a narrower one the top bar links to Today, Progress, Portals, Timeline, Decisions, Essays and Shortlist, and More lists the rest; on a phone the bar is at the bottom.",
    tools: ["get_today_plan", "set_writing_step", "list_applications", "add_follow_up", "complete_follow_up", "upcoming_dates", "list_essays"],
  },
  applications: {
    label: "Portals",
    what: "Every applicant portal: what each school's portal says, missing items, the expected decision date and each application's status. Opening a school shows its full portal checklist (missing items first, each with its status and date), its portal link, saved login and checks. Mid-year items (mid-year report, BU's \"Senior Grades\") aren't counted as missing before Jan 5; they show as \"not due until Jan 5\" instead. Schools with no portal login yet are listed under \"No portal yet\". Forge signs in on the student's check schedule (automatic checks skip schools marked withdrawn or denied, and check a school whose portal already posted a final decision only every 5 days; a deferral or waitlist stays on the schedule), and when automatic checks are on and a school's decision has a release time (set_decision_release), it also checks that school one minute after the release, unless the Decisions page already checked it on screen. A posted decision only shows as \"posted\" here. A \"Find a school\" box narrows every section to the schools whose name or initials match. \"Forward a setup email\", next to \"Check portals now\", gives the student a private address: forwarding a school's portal setup email (PIN or activation link) there lets Forge set up that portal with a strong password and save the login. While a forwarded email is being handled, the status line under the header says so (reading it, then setting up that school's portal) and then says how it went. When a school's sign-in stops at a Duo push (UC Riverside, for example), the school shows \"Verify with Duo →\": it sends one push to the student's phone (when the school uses Duo Verified Push, the row shows the code to type into Duo Mobile), and once they approve it Forge asks Duo to remember that sign-in, so later checks (automatic ones too) skip Duo until the school's remember period ends; then the button shows again. Only the student can do this from Portals; the copilot can't send a push.",
    tools: ["list_applications", "get_application", "check_portals", "set_portal_settings"],
  },
  progress: {
    label: "Progress",
    what: "Where every application stands (status and round), with per-school follow-ups and cross-school flags. Open a school for the major and key dates. Expand Application & notes to edit the round, dates, major, aid, supplements and notes or remove the school. Follow-ups, Testing plan, Interest and interviews, and Admission chances expand separately. Portal fields live on Portals. A \"Find a school\" box beside the tabs shows only the schools whose name or initials match (UCLA, NYU). It is the page parents and counselors see through a share link.",
    tools: ["list_applications", "update_application", "add_application", "remove_application", "add_follow_up", "complete_follow_up", "add_flag", "resolve_flag"],
  },
  timeline: {
    label: "Timeline",
    what: "Every date from now through decision day (school deadlines not yet submitted, milestones, aid deadlines when the student needs aid) a week-by-week supplement writing plan (each outline, draft and final pass on its own day; This week lists them day by day), and a Calendar tab showing five weeks of writing steps and dates. For a student in a later cycle, dates are last cycle's moved forward a year and marked est.",
    tools: ["upcoming_dates", "set_critical_dates", "set_application_rounds"],
  },
  decisions: {
    label: "Decisions",
    what: "Posted decisions stay covered until the student opens them; below them, the schools still waiting, soonest expected decision first, with the release time when one is known. A deferred school shows its Regular Decision date under its deferral (estimated from last year until one is saved), is listed under Still waiting by that date, and gets the same countdown and checks for it; its chance can be re-estimated, for Regular Decision as a deferred applicant. A release with a known time in the next 12 hours gets a live countdown at the top (schools sharing a moment together); when it reaches zero with the page on screen, Forge checks those portals five seconds later, then every 30 seconds for half an hour until the decision posts. A posted decision opens in a full-screen pop-up that waits for the student to choose \"Open my decision\", builds up for a few seconds, then shows the outcome (confetti for an admit), any merit awards the letter names and the decision letter itself, which Forge saves from the portal when it can. Opening the decision also adds each of those awards once to that school's decision note (\"Merit scholarship: $37,000 annually.\"), also for a letter Forge saves after the decision was opened; the note shows on the Decisions tab and on parent and counselor progress links, the letter itself never does. \"Research decisions\" asks the copilot to find each school's release date and time (or project it from past cycles) and save it; with a time a decision goes on the calendar as a 15-minute free block, without one as an all-day event, either way with the portal link as location and the school's Forge page in the description.",
    tools: ["list_applications", "get_decision_dates", "set_decision_release", "record_decision", "reveal_decision (only when the student asks to see it)"],
  },
  board: {
    label: "Decision board",
    what: "Shown once a school admits the student: their offers ordered by fit, a 0-100 score on what matters to them. Percentages that add up to 100 set how much career, cost, switching majors, campus life and reputation count (career first by default). A year's cost is the aid offer, or else the full price for where the student lives (out-of-state at public colleges elsewhere) less the scholarships saved or noted for that school. Each offer opens to its rank, what's for and against it, switching rules, cost, aid offer and notes, and the board's AI names two picks on request, going by the same priorities.",
    tools: ["get_decision_board", "set_decision_priorities", "list_applications"],
  },
  essays: {
    label: "Essays",
    what: "Common App personal statement prompts and each school's supplements (UC PIQs under uc-application), with drafts, draft/final marks and hidden prompts. Focus mode hides the prompt list and writing help until the student exits focus. Under each prompt, an AI writing check runs the saved draft through the student's own GPTZero or Pangram account (connected in Settings; it spends that account's words or credits), shows the verdict with AI / mixed (Pangram: AI-assisted) / human shares and can highlight the flagged sentences or passages. The student runs it themselves; the copilot can't run or read it.",
    tools: ["list_essays", "get_essay", "set_essays", "suggest_essay_edit", "set_essay_status", "set_essay_visibility"],
  },
  track: {
    label: "Recs & aid",
    what: "Recommendation letters (who, which schools, asked date, thank-you), scholarships, FAFSA / CSS Profile / IDOC status, and the aid estimate when the student needs aid.",
    tools: ["set_recommendations", "draft_rec_request", "set_scholarships", "set_financial_aid", "get_aid_estimate", "get_aid_plan", "set_aid_details"],
  },
  recommendations: {
    label: "Colleges for you",
    what: "Forge's suggested colleges by Reach / Target / Likely, grounded in graduate outcomes for the student's majors, their academics and preferences.",
    tools: ["get_college_recommendations", "upsert_college", "rebalance_list", "set_list_preferences"],
  },
  shortlist: {
    label: "Your shortlist",
    what: "The student's saved college list with tier, round, supplements and sourced research. Schools that count demonstrated interest (their Common Data Set or admissions site) carry a \"Counts interest\" flag suggesting a visit or info session; list_interest gives the source. Clicking a school opens its detail page (deadlines, essays, cost for them, major notes). Schools here also show on Progress as Not started. \"Estimate my chances\" gives each school a % chance and a likely range. The starting point is the school's published rate for the student's round (or, at a public university, the in-state or out-of-state rate from its Common Data Set), moved for where their SAT and unweighted GPA sit in the school's range, then blended with how past applicants near them from their own high school fared (Maia scattergrams; deferrals don't count). The line under each estimate shows those steps, and \"Re-estimate\" next to it reruns just that school (also on its detail page). Applying ED or ED II uses the school's ED rate (the Common Data Set reports ED I and II together); with none published, ED gets a fixed early-decision bump. The AI then reads the profile, essays, supplements and uploads and may move it at most threefold. An estimate is marked stale when the scores, GPAs, testing plan, major or residency change. \"Audit shortlist via scattergrams\" asks the copilot (sent at once) to place each school as reach, target or likely from the student's own high school's scattergrams, check the balance against their list preferences, recommend ED/EA, and propose cuts, swaps and adds backed by scattergrams, asking before changing the list.",
    tools: ["get_shortlist", "list_interest", "upsert_college", "set_school_majors", "remove_college", "set_school_research", "set_application_rounds"],
  },
  explore: {
    label: "Explore colleges",
    what: "Every four-year public and nonprofit college with 1,000+ undergraduates plus every ranked school, filterable by cost, aid, testing and rounds; each opens to its facts and rankings.",
    tools: ["web_search", "get_official_rankings", "get_federal_data", "upsert_college"],
  },
  official: {
    label: "Official rankings",
    what: "The published lists in the publishers' own order (U.S. News national and liberal arts, Forbes, Niche, WSJ, Princeton Review best value), plus Forge's own list for all majors, and Pay: every four-year college ordered by the federal median pay of its graduates and nothing else, overall (5 years out) or in one major (4 years out). Pay is raw, so a college full of engineers or in an expensive city sits high overall; Forge's own ranking (the List tab) allows for that.",
    tools: ["get_official_rankings", "get_federal_data"],
  },
  list: {
    label: "Ranked list",
    what: "The List tab (\"Ranked list\" in More): Forge's own ranking, the only one it makes. It covers 171 colleges (U.S. News national top 100, Forbes top 150 and Bentley): 66% career (pay 20, getting a job 16, getting rich 16, pay growth 14, from federal records by major), 15% campus life (Niche grades) and 19% U.S. News and Forbes. The student picks the majors that count and each college is scored on its best one; opening a college shows the numbers behind it, what is estimated because the government withholds it, its likely range, where their other picked majors would put its career, and lets the student count different majors just there. \"Copy prompt to select majors\", next to the picked majors, copies text to paste into an AI agent connected to Forge: it checks which majors they could switch into at each school from the one they're applying in and saves them with set_ranking_majors (for schools where switching is limited). Share makes a link that shows anyone the student's own list (schools, ranks and majors, never decisions, chances or essays) until they press Stop sharing. My schools shows the student's applications (not the shortlist) in this order, All colleges shows the whole ranking. A college outside the 171 gets the place it would take. Outcomes, not admission chances: a school first here can still be a reach. On My schools, \"Rank + chances\" orders by rank divided by the student's estimated chance from Progress (admitted = 100%); schools with no estimate, denials and unranked schools follow. The same ranking is public at /rankings, with the method at /rankings/methodology.",
    tools: ["get_ranked_list", "set_ranking_majors", "get_federal_data", "create_share_link", "revoke_share_link"],
  },
  scattergrams: {
    label: "Scattergrams",
    what: "In More under Find colleges. Where past applicants from the student's own high school landed by GPA and SAT, per college, best U.S. News rank first (the #N on each chart; unranked last). Before anything is saved it shows Connect Scoir and Connect Maia: a bookmarks-bar button (computer only) clicked once while signed in, after which College Forge keeps the sign-in encrypted for up to 30 days and the student can look up any college live, or press Refresh my list. When the sign-in expires a banner asks them to click the bookmark again; Disconnect forgets it. An older Maia bookmark import (no connection) is still offered, collapsed. Each college's header shows applicants, accepted %, \"near you\" (past applicants within 0.1 GPA and 50 SAT of the student: accepted of those with a final decision, deferrals not counted) and early-round results. Schools on the list with no data yet are listed under the charts; the student can look up one (picking from the platform's matches when there are several) or all of them. Lookups are limited to 300 an hour; back-to-back ones wait their turn instead of failing, and Refresh my list skips schools looked up in the last hour. Local evidence for chances, never a prediction.",
    tools: ["get_scattergrams"],
  },
  profile: {
    label: "Your profile",
    what: "Grades, GPA scale, the high school transcript (every class with its year, level and grade, and an unweighted GPA Forge works out from those grades, overall and by year, counting plus and minus or whole letters only to match how the school counts its GPA; set_coursework gpaMethod changes that), testing, coursework (honors, AP, senior year, and dual-enrollment college courses with their college, term, grade, units and a separate college GPA), activities, honors, intended major and the application read.",
    tools: ["get_profile", "set_applicant_snapshot", "set_testing", "set_coursework", "set_profile_identity", "upsert_activity", "upsert_honor", "read_application"],
  },
  share: {
    label: "Share & export",
    what: "Read-only share links for parents or a counselor, family and counselor invites with a level, and exports of the workspace. An invited parent or counselor opens an Overview of submissions, missing items, shared reminders, upcoming dates and decisions. Counselors can leave notes in Notes. Progress, Portals, Decisions and Dates are available at every parent access level: status, round, deadlines, % chance (the AI's reasons only at Full), expected decision dates, what each portal received and still needs, and decisions only after the student opens them. Standard adds to-dos, the college list, letters and aid; Full adds the profile and essays. \"Subscribe in your calendar\" makes a private link that keeps Google, Apple or Outlook Calendar updated, with options for which dates go on it (deadlines, decisions, estimated decisions, to-dos, interviews and visits, key dates, shortlist deadlines, scholarships, rec letters), title style, full or short school names, deadline reminder lead time and an alert at decision release times.",
    tools: ["list_share_links", "create_share_link", "revoke_share_link", "set_calendar_options"],
  },
  settings: {
    label: "Settings",
    what: "Appearance lets you switch between light and dark and choose a highlighter color (periwinkle, blue, purple, teal, rose or amber), used to mark today, the next step and new items. These preferences stay in this browser. Parents can also use the palette button in their dashboard. Other settings include the AI provider sign-in, account, the GPTZero and Pangram logins the essay AI writing check uses, and setup: \"Update your plan\" reopens the setup chat as an open-ended follow-up (change the major, rework the list, new scores, early plans), also on Your shortlist (\"Rework my list\") and Your profile (\"Change my major or plan\"); \"Redo onboarding\" runs the full setup again. The student changes these themselves; suggest Update your plan when they want a bigger rework. Account also has \"Delete account…\": after typing DELETE it permanently deletes the Forge account and all its Forge data (list, applications, essays, uploads, chats, portal logins, share links, calendar feed, parent and counselor access, notifications); the Xanom sign-in account stays. In the iPhone app it is More → Delete account. Only the student can do it: the copilot has no tool for it, so point them to it and mention exporting a backup first (Share & export).",
    tools: [],
  },
};

/** The prompt section: one line per tab. */
export function hubGuide(): string {
  const line = (t: { label: string; what: string; tools: string[] }) => `- **${t.label}**: ${t.what}${t.tools.length ? ` Tools: ${t.tools.join(", ")}.` : ""}`;
  return [
    "## Forge's tabs (what the student sees)",
    "When the student names a tab or something on it, answer about that tab using its tools, not a different measure. If two tabs disagree (the Ranked list vs. a scattergram), say what each one measures.",
    ...Object.values(HUB_TABS).map(line),
    "- **Copilot** (this chat): each conversation is saved after you reply. History in the chat's header lists past chats (newest first, up to 50) to reopen and carry on, or delete; New chat starts a fresh one. While a reply is running the student can type more: those messages queue and send one by one when it ends, Stop ends the reply after its current step (saved hub changes stay), and Send now on a queued message stops the reply and sends that message next. When the student refers to an earlier conversation, read it with get_past_chats (list, search, or one chat by id).",
  ].join("\n");
}
