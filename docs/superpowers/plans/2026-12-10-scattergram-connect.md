# Connect Scoir and Maia Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A student connects Scoir or Maia once through a bookmark. After that, Forge looks up any college's scattergram live on the server and saves it.

**Architecture:**
- A bookmarklet on the platform's tab hands the session token to a Forge popup, which POSTs it to a connect route.
- The route checks the token with one server-side read and stores it encrypted, in its own storage key.
- `lib/scatter-live.ts` resolves the college's platform ID, fetches from a fixed host, normalizes, and merges into the existing scattergram doc.
- Tab, copilot and MCP all go through it.

**Tech Stack:**
- Next.js route handlers (nodejs runtime) and the TypeScript libs in `lib/`.
- The plain-JS hub (`public/hub/*.jsx`, built by `scripts/build-hub.mjs`).
- `node:test` `.cjs` tests that transpile TS (pattern: `tests/scattergram-ai.test.cjs` header).

**Spec:** `docs/superpowers/specs/2026-12-10-scattergram-connect-design.md`

## Global Constraints

- **Public repo** (AGENTS.md):
  - Server fetches go only to `https://app.scoir.com/api/` and `https://app-www-maia.maialearning.com/ajs-services/`, with URLs built from validated numeric IDs or `encodeURIComponent` names.
  - Never return internal error text.
  - No secrets or student data in tests: fixtures are synthetic.
- **Tokens:**
  - Never returned by any route, never logged, never in the workspace doc, exports, share links or copilot context.
  - Encrypted with an HKDF subkey of `FORGE_TOKEN_KEY` under the label `forge-token-vault:scatter`.
  - Without `FORGE_TOKEN_KEY`, connecting is refused with a plain message.
- **Connection lifetime:** deleted at the earliest of the JWT `exp`, `connectedAt + 30 days`, a 401/403, Disconnect, workspace reset or retire. Maia's refresh token was later kept (see the spec's Maia refresh token note) because Maia access tokens last one hour.
- **Read-only:** only these platform calls are allowed:
  - Scoir: `GET student/profile`, `GET university/search/name/{name}`, `GET high_school/{hs}/class_years`, `GET highschools/{hs}/prospects/assessments`, `GET high_school_colleges/{hs}/historical_app_data/{scid}`.
  - Maia: `GET college_nid_by_unitid/{id}`, `POST college_search_for_add`, `POST scattergram-colleges-by-name`.
- **Scoir header:** `Authentication: Bearer <token>`. It is not `Authorization`.
- **Live fetches:**
  - A college fetched within 7 days is served from storage unless `refresh: true`.
  - Per workspace, at most 1 live fetch per second and 60 per hour.
  - Timeout 15 s per platform call.
- **One platform at a time:**
  - One active platform per workspace.
  - Each college records `source: "maia" | "scoir"`, and the student marker is stored per source.
  - Colleges from the inactive source are hidden from the tab, the copilot and chance estimates, but stay stored.
  - Docs without `source` read as `"maia"`.
- **GPA:**
  - Point GPA is accepted in 0–5.
  - Each college stores `gpaMax` (the highest point GPA, rounded up to 4.0 or 4.33 or 5).
  - There is no Forge-profile fallback for the "You" marker on platform data.
- **Docs:** the `lib/hub-guide.ts` Scattergrams entry and the `app/mcp/route.ts` INSTRUCTIONS are updated, and `tests/hub-guide.test.cjs` passes.
- **Copy:** the Maia card no longer says Forge never sees the session. New text: "Forge keeps your Maia sign-in encrypted for up to 30 days so it can look up schools for you. It never sees your password."
- **Git:** work on branch `feat/scattergram-connect` from `main`. Commits use the `feat:` / `fix:` / `test:` style.

## Review Focus

1. **Token returned or leaked through an error path.** A thrown fetch error whose message holds the URL or headers must not reach JSON responses or `console.error`. Task 3 tests every route body for the token string.
2. **Scoir name search picks the wrong college** (e.g. "Columbia College" for Columbia University). A low-confidence match must not be saved silently. Task 2 tests `pickScoirCollege` returns `null` on ambiguity, and Task 5 returns `candidates`.
3. **Token expires mid-session.** A 401 on lookup must delete the connection and return `{ error: "reconnect" }`, not a 500. Task 5 tests this.
4. **A school without scattergrams enabled, or a college with no data.** An empty result must be saved as `n: 0` and shown as "No past applicants from your school", not an error. Task 2 and Task 5 test it.
5. **Old docs and mixed sources.** A stored Maia doc from before this change must keep working unchanged, and switching to Scoir must hide, not delete, the Maia colleges. Task 4 tests both.

---

### Task 1: Connection vault

**Files:**
- Modify: `lib/token-vault.ts`. Export a generic `sealJson(value: unknown, label: string, k?)` / `openJson<T>(text: string, label: string, k?): T | null`. `sealVault`/`openVault` become thin wrappers using label `enc`, with unchanged output.
- Create: `lib/scatter-connection.ts`
- Modify: `lib/store.ts`:
  - add the key `scatter-connections/${safeId(id)}.json` and `readScatterConnectionText`/`writeScatterConnectionText`/`deleteScatterConnectionText`;
  - delete it in `resetWorkspace` and `retireWorkspace`;
  - copy it in `copyWorkspace` (same pattern as `scattergramKey`).
- Test: `tests/scatter-connection.test.cjs`

**Interfaces:**
- Produces:
  - `type ScatterPlatform = "scoir" | "maia"`
  - `type ScatterConnection = { platform: ScatterPlatform; token: string; schoolId: string; studentUid: string | null; connectedAt: number; expiresAt: number; student: { gpa: number | null; wgpa: number | null; sat: number | null } | null }`
  - `connectionExpiry(token: string, connectedAt: number): number` returns `min(jwt exp*1000 if present, connectedAt + 30*86400000)`
  - `saveConnection(workspaceId: string, c: ScatterConnection): Promise<void>` throws `ConnectionUnavailableError` when `FORGE_TOKEN_KEY` is unset
  - `loadConnection(workspaceId: string, now?: number): Promise<ScatterConnection | null>` returns null and deletes the stored connection when it has expired
  - `deleteConnection(workspaceId: string): Promise<void>`
  - `connectionStatus(c: ScatterConnection | null): { platform: ScatterPlatform; connectedAt: number; expiresAt: number } | null` gives the public view, never the token

- [ ] **Step 1: Write failing tests**
  - `seal/open round-trips and the stored text does not contain the token`
  - `connectionExpiry uses JWT exp when sooner, else 30 days` (asserts `Date.UTC(2026,11,10)+30*86400000` for a non-JWT token)
  - `loadConnection deletes and returns null after expiresAt`
  - `connectionStatus has no token field` (`assert.equal('token' in s, false)`)
  - `resetWorkspace and retireWorkspace delete the connection; copyWorkspace copies it`
  - `sealVault output still opens with openVault` (regression)

  Use `FORGE_TOKEN_KEY=Buffer.alloc(32,7).toString('base64')` and the store's local-file mode used by other tests.
- [ ] **Step 2:** Run `node --test tests/scatter-connection.test.cjs`. Expected: FAIL (module not found).
- [ ] **Step 3: Implement the above.** Decode the JWT payload with base64url and JSON only; the signature is never checked and nothing else is trusted.
- [ ] **Step 4:** Run `node --test tests/scatter-connection.test.cjs tests/token-vault*.test.cjs`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: encrypted scattergram platform connection`.

### Task 2: Platform clients (pure normalizers and fixed-host fetchers)

**Files:**
- Create: `lib/scatter-platforms/scoir.ts`, `lib/scatter-platforms/maia.ts`, `lib/scatter-platforms/http.ts`
- Test: `tests/scatter-platforms.test.cjs`, with fixtures `tests/fixtures/scoir-assessments.json` and `tests/fixtures/maia-scattergram.json` (synthetic, shaped from the spec's field names and `normalizeScatter` in `public/maia/import.js`)

**Interfaces:**
- Produces (`http.ts`):
  - `class PlatformError extends Error { kind: "expired" | "busy" | "not_found" | "unavailable" }`
  - `platformFetch(url: string, init: RequestInit, fetchImpl = fetch): Promise<unknown>`:
    - 15 s `AbortSignal.timeout`;
    - 401/403 throws `expired`; 429/503 or a "try after some time" body throws `busy`; other non-OK statuses throw `unavailable`;
    - the error message never contains the URL or headers.
- Produces (`scoir.ts`, base `https://app.scoir.com/api/`):
  - `scoirProfile(token): Promise<{ highSchoolId: string; canSeeScattergrams: boolean; student: StudentMarker }>`
  - `scoirSearch(token, name): Promise<{ scid: string; name: string; state: string | null }[]>`
  - `pickScoirCollege(hits, college: { name: string; state: string | null }): string | null` returns the exact case-insensitive name match, or else the single hit whose name contains the wanted name and whose state matches; otherwise `null`
  - `scoirScattergram(token, hsId, scid): Promise<{ points: ScatterPoint[]; averages: ScatterStats }>`. It first reads `class_years` to find the min/max year, sends all six `applicationType` values, then calls `historical_app_data` with `redacted=true` for averages.
  - `normalizeScoirPoints(raw: unknown): ScatterPoint[]` maps `systemState` / flags to `Accepted`/`Denied`/`Waitlisted`/`Deferred`, sets `Other` for rescinded or guaranteed transfer, and maps `round` to Maia-style strings (`Early Decision II` becomes `Early Decision 2` so `roundKind()` stays correct).
- Produces (`maia.ts`, base `https://app-www-maia.maialearning.com/ajs-services/`):
  - `maiaNidFor(token, college: { scorecardId: number | null; name: string; nid?: number | null }): Promise<number | null>`
  - `maiaScattergram(token, schoolId, studentUid, nid): Promise<{ points; averages; student: StudentMarker }>`, using the body of `public/maia/import.js` `scattergram-colleges-by-name` with `class_of_years: "4"`
  - `normalizeMaia(raw)`, ported from `normalizeScatter`
- Every fetcher takes an optional `fetchImpl` for tests.

- [ ] **Step 1: Write failing tests**
  - Scoir fixtures normalize to the expected `{sat,gpa,result,round}` list, including the Rescinded→`Other` and `Early Decision II`→`Early Decision 2` mappings.
  - `pickScoirCollege` returns `null` for hits `[Columbia College (SC), Columbia University (NY)]` when the wanted name is `Columbia College Chicago`, and returns the NY scid for `Columbia University in the City of New York` only when it's an exact name match.
  - Scoir requests carry the header `Authentication: Bearer t0k` and no `Authorization` header (checked with a recording `fetchImpl`).
  - A 401 rejects with `kind: "expired"` whose `message` does not include `t0k` or `scoir.com`.
  - Maia normalizes its fixture and finds the nid by unit ID before name search; name search isn't called when the unit-ID lookup hits.
  - An empty assessments array gives `points: []`.
- [ ] **Step 2:** Run `node --test tests/scatter-platforms.test.cjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Point and average GPA and SAT go through the existing validators (export `sanitizePoint` from `lib/scattergrams.ts`).
- [ ] **Step 4:** Run the same command. Expected: PASS.
- [ ] **Step 5:** Commit `feat: Scoir and Maia scattergram clients`.

### Task 3: Connect route, bookmarklets and popup

**Files:**
- Create: `app/api/workspace/scattergrams/connect/route.ts`
  - `GET` returns `connectionStatus`.
  - `POST {platform, token, schoolId?, studentUid?}` connects.
  - `DELETE` disconnects.
- Create: `public/scoir/connect.js` reads `document.cookie` `bearer`, gets `highSchoolId` with an in-page `GET /api/student/profile`, and posts `{type:"cf-connect", platform:"scoir", token, schoolId}` to the popup.
- Create: `public/maia/connect.js` reuses `readSession` (move the pure helpers to `public/maia/session.js`, loaded by both scripts) and posts `{platform:"maia", token, schoolId, studentUid}`.
- Create: `public/hub/scatter-connect.html`, `public/hub/scatter-connect.js`
  - The popup accepts messages only from `https://app.scoir.com` or `https://app.maialearning.com` with `event.source === window.opener`.
  - It POSTs same-origin and shows the result.
- Test: `tests/scatter-connect-route.test.cjs`, plus helper tests in `tests/maia-import.test.cjs` (session.js still exports `readSession`)

**Interfaces:**
- Consumes: Task 1 `saveConnection`/`connectionStatus`/`deleteConnection`; Task 2 `scoirProfile`, `maiaScattergram` (the server check, for Maia: fetch one known nid; use Harvard's nid from `maiaNidFor` by unit ID 166027).
- Produces:
  - The POST response `{ success: true, data: { platform, connectedAt, expiresAt, student } }`.
  - Errors:
    - `{ success:false, error }`, status 400 for invalid input;
    - 409 `"Your school hasn't turned on scattergrams in Scoir."`;
    - 502 `"Scoir didn't accept the connection from Forge's server."` (or Maia);
    - 503 when there's no `FORGE_TOKEN_KEY`.
  - POST requires `sameSite(req)`; DELETE requires `sameOrigin(req)` (as in `app/api/workspace/scattergrams/route.ts`).
  - On connect, set the doc's active source to `platform` (Task 4 `setActiveSource`). Implement as a no-op stub until Task 4 lands, and replace it there.

- [ ] **Step 1: Write failing tests** (route handlers called directly with a `Request`; platform clients stubbed through `fetchImpl` injection or module stubbing):
  - On a successful Scoir connect, the response JSON string does not contain the token.
  - Token over 4096 chars, a non-JWT Maia token, or a non-numeric `schoolId` gets 400.
  - A server check that returns 401 gives 502 with the fixed message, and nothing is stored.
  - Without `FORGE_TOKEN_KEY`, the route returns 503.
  - `GET` after connect has no `token` key.
  - `DELETE` removes the connection.
  - `console.error` is spied: no call argument contains the token.
- [ ] **Step 2:** Run `node --test tests/scatter-connect-route.test.cjs`. Expected: FAIL.
- [ ] **Step 3:** Implement the route, the two connect scripts and the popup. Bookmarklet strings are built in `Scattergrams.jsx` in Task 6. For manual testing now, add `public/hub/scatter-connect.html?dev` instructions in a code comment only.
- [ ] **Step 4:** Run `npm test`. Expected: PASS, including `maia-import.test.cjs`.
- [ ] **Step 5:** Commit `feat: connect Scoir or Maia to Forge`.

### Task 3b: LIVE CHECK (gate; needs a user)

- [ ] **Step 1:** Push the branch, open a draft PR, and wait for the Vercel preview. Preview needs `FORGE_TOKEN_KEY`; check that it's set for Preview, and if not, ask the user to set it.
- [ ] **Step 2: Maia.** In Perch, on the user's Maia tab, run the Maia connect script against the preview origin and confirm the POST returns success.
- [ ] **Step 3: Scoir.** Send the user a two-line instruction for the Scoir tester's Claude Code (Perch): run the Scoir connect bookmarklet against the preview origin and report the HTTP status and message only.
- [ ] **Step 4:** Record each token's `expiresAt − connectedAt`.
- [ ] **Step 5: Decide whether to continue.**
  - **Stop and report to the user** if Scoir returns 502, or if either lifetime is under 24 h (spec: "Calls made after the builder check").
  - **Otherwise continue.** Also capture one real, redacted assessments response (structure only) and update `tests/fixtures/scoir-assessments.json` if any field name differs.

### Task 4: Scattergram doc: sources, markers, scale

**Files:**
- Modify: `lib/scattergrams.ts`:
  - `CollegeScattergram` gains `source?: ScatterPlatform`, `gpaMax?: number` and `platformId?: string` (Scoir `scid`; Maia keeps `maiaNid`).
  - `ScattergramDoc` gains `activeSource?: ScatterPlatform` and `students?: Partial<Record<ScatterPlatform, StudentMarker>>`.
  - Bump nothing: `version` stays 1, and the fields are optional.
- Modify: `lib/scattergram-summary.ts`: `loadScattergrams` returns a view filtered to the active source, with `student` set to that source's marker.
- Test: extend `tests/scattergrams.test.cjs`

**Interfaces:**
- Produces:
  - `activeSource(doc): ScatterPlatform` returns `doc.activeSource ?? "maia"`
  - `visibleDoc(doc): ScattergramDoc` gives the colleges whose `(source ?? "maia") === activeSource(doc)`, with `student: doc.students?.[active] ?? (active === "maia" ? doc.student : null)`
  - `mergeLiveCollege(doc: ScattergramDoc | null, entry: { slug; name; rank; source; platformId; points; averages }, student: StudentMarker | null, now): ScattergramDoc` applies the same caps as imports and sets `gpaMax`
  - `setActiveSource(doc, source): ScattergramDoc`
- `applyScattergramImport` (bookmark import) tags colleges `source: "maia"`.

- [ ] **Step 1: Write failing tests:**
  - An old doc without `source` shows all colleges and its `student`.
  - After `setActiveSource(doc,"scoir")` and a Scoir merge, `visibleDoc` shows only the Scoir college and the Scoir marker. Switching back to `"maia"` shows the Maia colleges again, and none were deleted.
  - `gpaMax` is 4.33 for points topping out at 4.2, and 4.0 for 3.98.
  - Merging past `MAX_STORED_COLLEGES` throws `ScattergramInputError`.
  - A college with zero points is stored with `n: 0`.
- [ ] **Step 2:** Run `node --test tests/scattergrams.test.cjs`. Expected: FAIL.
- [ ] **Step 3:** Implement, and replace Task 3's stub with `setActiveSource`.
- [ ] **Step 4:** Run `npm test`. Expected: PASS, including `scattergram-ai.test.cjs` unchanged.
- [ ] **Step 5:** Commit `feat: scattergram sources and per-source student marker`.

### Task 5: Live lookup

**Files:**
- Create: `lib/scatter-live.ts`
- Create: `app/api/workspace/scattergrams/lookup/route.ts`, `POST { slug: string, refresh?: boolean }`, `sameSite` required
- Test: `tests/scatter-live.test.cjs`

**Interfaces:**
- Consumes: Tasks 1, 2 and 4. College facts come from `CATALOG` / `US_NEWS_TOP_250` / the workspace list, as in `importable()` in the existing route. Extend it with `scorecardId` and `state`.
- Produces:
  - `fetchLive(workspaceId: string, slug: string, opts?: { refresh?: boolean; now?: number; fetchImpl?: typeof fetch }): Promise<LiveResult>`
  - `type LiveResult = { ok: true; college: CollegeScattergram; cached: boolean } | { ok: false; error: "not_connected" | "reconnect" | "busy" | "rate_limited" | "not_found" | "unknown_college" | "unavailable"; candidates?: { scid: string; name: string; state: string | null }[] }`
  - Uses `allow(\`scatter-live:${workspaceId}:s\`, 1, 1000)` and `allow(\`scatter-live:${workspaceId}:h\`, 60, 3600000)` from `lib/rate-limit.ts`.
  - On `expired`, it calls `deleteConnection` and returns `reconnect`.
  - The route maps each error to a fixed sentence (200 status with `success:false` for `reconnect`/`not_connected`/`not_found`, 429 for `rate_limited`/`busy`) and never returns `candidates` names beyond `name`/`state`.

- [ ] **Step 1: Write failing tests:**
  - A fresh cached college (within 7 days) makes no fetch calls and returns `cached: true`; `refresh: true` fetches.
  - A 401 deletes the connection and returns `reconnect`.
  - A second call within 1 s returns `rate_limited`.
  - An ambiguous Scoir name returns `not_found` with `candidates` and saves nothing.
  - `scid` is saved as `platformId` and reused: the second fetch makes no search call.
  - An unknown slug returns `unknown_college`.
  - The route response for a successful lookup has no token.
- [ ] **Step 2:** Run `node --test tests/scatter-live.test.cjs`. Expected: FAIL.
- [ ] **Step 3:** Implement. Saving uses `writeScattergramText` after `mergeLiveCollege`. Two quick lookups can race, so do a read-modify-write via the store's `updateDoc` if it's exported, or else re-read before write.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: look up any scattergram live`.

### Task 6: Scattergrams tab

**Files:**
- Modify: `public/hub/Scattergrams.jsx`, `public/hub/api.js`

**Interfaces:**
- Consumes: `GET/DELETE /api/workspace/scattergrams/connect`, `POST /api/workspace/scattergrams/lookup`.
- **Not connected:**
  - Two cards, "Connect Scoir" and "Connect Maia", each with a draggable bookmarklet, built like `maiaBookmarklet()`. The Scoir one checks `location.hostname === 'app.scoir.com'` and opens `/hub/scatter-connect.html`, then injects `/scoir/connect.js`; the Maia one injects `/maia/connect.js`.
  - The old Maia import stays in its `<details>`, with the rewritten copy line from Global Constraints.
- **Connected:**
  - Header line: "Connected to Scoir · until Jan 9 · Disconnect".
  - "Look up any school": picking a result calls lookup and shows "Loading Cornell from Scoir…", then the chart. The queue UI is removed when connected.
  - "Refresh my list" looks up list colleges one at a time, 1.1 s apart, with "3 of 12".
  - On a `reconnect` result: a banner, "Your Scoir sign-in expired. Click the Connect Scoir bookmark on Scoir to reconnect.", with the bookmarklet.
  - On `not_found` with candidates: a pick list. Picking one re-calls lookup with `{ slug, scid }`. Extend Task 5's route to accept an optional `scid`, validated as digits only.
  - A college with `n: 0`: "No past applicants from your school for this college."
- **Chart:** uses `gpaMax` for the y-axis top when present.

- [ ] **Step 1:** Run `node scripts/build-hub.mjs && node scripts/test-hub-build.mjs`. Expected: PASS before the change (baseline).
- [ ] **Step 2:** Implement.
- [ ] **Step 3:** Run `npm test`. Expected: PASS.
- [ ] **Step 4: Visual check.** Follow the repo's local visual-check method (a worktree outside the repo without `.env.local`; see the project memory "Local visual check without touching production data"). Screenshot at 1440, 1000 and 390 widths in both states (stub `GET connect` with a fake status), and fix any empty space.
- [ ] **Step 5:** Commit `feat: connect cards and live lookup in Scattergrams`.

### Task 7: Copilot, MCP and docs

**Files:**
- Modify: `lib/mcp-tools.ts` (`get_scattergrams`: when `school` isn't in the visible doc and a connection exists, call `fetchLive` with the slug resolved by `findImported`'s catalog match, then answer from the new doc).
- Modify: `lib/scattergram-summary.ts` (`scattergramToolResult` notes the source).
- Modify: `lib/hub-context.ts` (the section title says "Scoir" or "MaiaLearning" from `activeSource`; the not-imported line mentions connecting Scoir or Maia).
- Modify: `lib/hub-guide.ts` (Scattergrams entry: connect, live lookup, reconnect).
- Modify: `app/mcp/route.ts` (one INSTRUCTIONS line: "get_scattergrams fetches any college live when the student has connected Scoir or Maia").
- Test: extend `tests/scattergram-ai.test.cjs`

- [ ] **Step 1: Write failing tests:**
  - `get_scattergrams` for an unsaved school with a stub connection and stub fetch returns that school's summary.
  - Without a connection, it returns today's "not found" answer.
  - The hub prompt names Scoir when `activeSource` is `scoir`.
  - No prompt or tool result contains the token.
- [ ] **Step 2:** Run `node --test tests/scattergram-ai.test.cjs tests/hub-guide.test.cjs`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test && npm run typecheck`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: copilot and MCP look up scattergrams live`.

### Task 8: Ship checks

- [ ] **Step 1:** Run `npm test && npm run typecheck && gitleaks git .`. Expected: all pass, no leaks.
- [ ] **Step 2:** Grep docs, lib, app, public and tests for the Scoir tester's name and school. Expected: no hits.
- [ ] **Step 3:** Re-run the Task 3b live checks on the final preview: one Scoir lookup (through the user) and one Maia lookup (Perch).
- [ ] **Step 4:** Update the PR description and mark it ready. Merge only when the user says so.
