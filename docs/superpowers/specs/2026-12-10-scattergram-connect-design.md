# Connect Scoir and Maia: look up any scattergram

Date: 2026-12-10. Status: design, awaiting approval.

## Why

Forge's scattergrams come from MaiaLearning today, through a bookmark the student clicks on their Maia tab. It brings over only the colleges on their list plus a few they queue by hand, and every new lookup means going back to Maia and clicking the bookmark again.

A student at a Scoir school (the first one is a friend whose school uses Scoir) gets nothing at all.

The goal: a student connects their Scoir or Maia account once, then looks up **any** college's scattergram from inside Forge, with their own point placed on it by their school, so no GPA conversion is needed.

## Goals

- **Connect once.** On their Scoir or Maia tab, the student clicks a "Connect to Forge" bookmark. Forge stores the sign-in, encrypted.
- **Look up anything.** In the Scattergrams tab, "Look up any school" fetches that college live from Scoir or Maia and shows it right away. No queue, no trip back to Maia.
- **Their own point comes from their platform.** Scoir and Maia know the student's GPA on their school's own scale. That point is the "You" marker, so it's on the same scale as the classmates' points.
- **Fetched colleges are kept.** Everything fetched is saved the way imports are today, so saved charts keep working after the sign-in expires.
- **The copilot can look up any college too.** The hub copilot and the MCP server (`get_scattergrams`) can do the same live lookup for a college that isn't saved yet.
- **Clear reconnect.** When the sign-in expires, Forge says so: "Your Scoir sign-in expired. Reconnect", with one click on the bookmark.

## Non-goals

- Forge never signs in to Scoir or Maia by itself and never sees the student's password. Scoir's login has a captcha and a texted code, and many students sign in through Google, Clever or ClassLink. The student always signs in on Scoir or Maia's own site.
- No Chrome extension (approach C, set aside).
- No predicted chances from Scoir's `predicted-chances` endpoint, and no college-list sync from either platform.
- Naviance and other platforms are out of scope.

## Anti-goals (failures even if it "works")

- **Tokens must not leak.** A stored token must never reach a browser, a log, an export, a share link, or the copilot's context. These tokens open the student's whole Scoir or Maia account.
- **Read-only.** Forge must never write to the student's Scoir or Maia account. It calls only a fixed list of read endpoints.
- **Classmates' data stays private.** It must never become visible beyond the student's own workspace. It's the student's classmates' data, and it stays exactly as private as Maia data is today: out of share links and exports.
- **No hammering.** Forge must not overload either platform, for example by fanning out over hundreds of colleges per click. Maia already rate-limits name searches.

## Constraints and facts

From a private Scoir research report (kept out of the repo; gathered on a signed-in student account, read from Scoir's front-end code; responses were not seen live):

- **Session:** the session is a bearer token in a cookie named `bearer`. It isn't HttpOnly, so JavaScript on `app.scoir.com` can read it. It's sent as the header `Authentication: Bearer <token>`. Note the header is `Authentication`, not `Authorization`.
- **No refresh:** a 401 means the student has to sign in again. How long a token lasts is unknown.
- **Scattergram points:** `GET https://app.scoir.com/api/highschools/{highSchoolId}/prospects/assessments?scid=&fromYear=&toYear=&applicationType=...`
  - `applicationType` is repeated, once per round.
  - Each point has `gpa`, `sat`, `act`, `systemState` / outcome flags, a round and a year.
- **Averages:** `GET /api/high_school_colleges/{hsId}/historical_app_data/{scid}?...&redacted=true`.
- **College lookup:** Scoir's college ID is `scid`. Look it up by name with `GET /api/university/search/name/{name}?limit=50&exclude2year=false`. No lookup by IPEDS ID was found.
- **Class years:** `GET /api/high_school/{hsId}/class_years`.
- **School must allow it:** the school has to enable scattergrams (`HighSchool.displayScattergrams`, student `canSeeScattergrams`).
- **The student's own stats** come from `GET /api/student/profile`: `studentUnweightedGpa`, `studentWeightedGpa`, `preferredGpa`, `studentSat`, `studentHighestSat`.

From the existing Maia bookmarklet (`public/maia/import.js`):

- **Session:** the token is a JWT in Maia's localStorage. Calls go to the fixed host `https://app-www-maia.maialearning.com/ajs-services` with `authorization: Bearer`.
- **College ID:** `college_nid_by_unitid/{scorecardId}` maps the College Scorecard ID straight to Maia's college ID (`nid`). Name search (`college_search_for_add`) is rate-limited to about 40 a session.
- **Scattergram:** `scattergram-colleges-by-name` (POST, read-only) returns points and the student marker.
- **Busy responses:** Maia answers 429/503 or "try after some time" when busy. `patiently()` already backs off and retries.

Forge:

- **Encryption:** `lib/token-vault.ts` already encrypts AI sign-ins with AES-256-GCM under an HKDF subkey of `FORGE_TOKEN_KEY` and stores them apart from the workspace. Without the key, nothing is stored.
- **Storage:** scattergrams live in their own storage key per workspace (`lib/scattergrams.ts`), capped at `MAX_STORED_COLLEGES` (500). They are read by the Scattergrams tab, `get_scattergrams` (hub and MCP), and chance estimates.
- **Repo rules (`AGENTS.md`):**
  - The repo is public: server fetches only to fixed hosts, never echo internal errors, and keep workspace checks intact.
  - New features need a `lib/hub-guide.ts` entry, plus hub and MCP tools.

**Unverified, and it decides whether this works at all:** whether Scoir and Maia accept these tokens when the request comes from Forge's servers on Vercel, not the student's browser. Some sites check the origin, a browser fingerprint, or block data-centre IP addresses. **This gets checked first** (see "Order of work").

## Approaches

| | Approach | Trade-offs |
|---|---|---|
| **A (picked)** | A "Connect to Forge" bookmark on Scoir or Maia sends the session token to Forge, which stores it encrypted and fetches any college on demand until the token expires. | Closest to "connect once, look up anything". Forge holds a powerful token, so it needs strict handling. Reconnecting is needed whenever the token expires, and how often that is isn't known. |
| B | The bookmark fetches scattergrams in the browser, like today's Maia import, and stores no token. | Safest and simplest, but every lookup needs the Scoir or Maia tab open. That's not what was asked for. |
| C | A Chrome extension that refreshes the token whenever the student visits Scoir or Maia. | Fewest reconnects, but it has to be installed and published to the Chrome Web Store, and it's more to maintain. |

The user picked **A** for Scoir and asked for the same model for Maia. B stays as the fallback if the server-side check fails. Maia's existing bookmark import keeps working; the new flow sits beside it.

## Design

### Connecting

- **The bookmark.** One new bookmarklet per platform: `public/scoir/connect.js` and a connect mode in `public/maia/`.
- **How it reaches Forge.** It runs on the platform's tab and opens a Forge popup at a fixed origin, as the Maia import does now. It sends the popup three things by `postMessage`:
  - the token,
  - the IDs Forge needs (Scoir: `highSchoolId`; Maia: `schoolId`, `studentUid`),
  - the platform name.
- **What the popup does with it.** The popup, already signed in to the student's workspace, POSTs these to a new route, `app/api/workspace/scattergrams/connect`.
- **How the Scoir ID is found.** If `highSchoolId` isn't in Scoir's page storage, the bookmarklet reads it from `GET /api/student/profile` in the page, where it is signed in.
- **The route:**
  - checks the workspace as other workspace routes do,
  - validates the input,
  - makes one read call to confirm the token works from the server (the "server check"),
  - reads the student's own GPA and SAT,
  - stores the connection encrypted.
- **If the server check fails,** the popup says: "Scoir didn't accept the connection from Forge's server." The bookmarklet then falls back to approach B (fetch in the browser), for Maia the existing import flow.
- **Popup security.** The popup checks the message's origin, accepting only `https://app.scoir.com` and the Maia origins, and checks the shape of the data. The token travels in the POST body only, never in a URL.

### Storing the connection

- **Where.** A new encrypted vault entry per workspace and platform, with its own storage key. It's kept apart from the scattergram document and the workspace document, and uses an HKDF subkey label that's different from the AI vault's.
- **What's in it:** platform, token, school and student IDs, connected-at time, last-success time, and the token's `exp` claim if it's a JWT (decoded only, never trusted for anything else).
- **When it's deleted:**
  - on a 401/403 from the platform,
  - on "Disconnect",
  - on workspace reset and sign-out of the workspace,
  - after the JWT `exp`, or 30 days after connecting, whichever comes first.
- **Without `FORGE_TOKEN_KEY`,** the connect button explains that live lookups are unavailable, and the bookmark import still works.
- **One platform at a time.** A workspace is connected to one platform. A school uses one or the other, and mixing schools' data in one chart would be wrong. Connecting to the other platform replaces the first after a confirm.
  - **Existing saved colleges** keep their source label.
  - **How the source is labelled:** `ScattergramDoc` gets `source: "maia" | "scoir"` per college (my call; the old Maia docs default to `"maia"`).
  - **Scoir points are converted** to the existing `ScatterPoint` shape: `systemState` becomes Accepted / Denied / Waitlisted / Deferred, and rounds are mapped to the same strings `roundKind()` understands.

### Looking up a college

- **One server function** (new `lib/scatter-live.ts`): `fetchLive(workspaceId, college)`. It:
  - opens the vault,
  - finds the platform's college ID,
    - **Maia:** by Scorecard ID through `college_nid_by_unitid`, falling back to name search.
    - **Scoir:** by name search, matched against Forge's own college name and state, with the best-match logic moved over from `pickSearchHit`. The `scid` is saved on the college record so it's looked up only once.
  - fetches points and averages,
  - normalizes them,
  - saves the college into the scattergram document (same caps as imports),
  - returns the summary.
- **Allowed requests only.** Requests go only to fixed URLs built from validated numeric IDs, with a short timeout. Errors map to plain messages ("Scoir is busy, try again in a minute", "Your Scoir sign-in expired, reconnect"); internal text never reaches the client.
- **Which years.**
  - **Scoir:** the student's school's class-year range from `class_years`, all application types.
  - **Maia:** the existing `CLASS_OF_YEARS`.
- **Fresh enough.** A college fetched in the last 7 days is served from storage without a new call (my call: scattergrams change once a year). A "Refresh" link forces a new fetch.
- **Rate limit.** At most 1 live fetch per second per workspace, and at most 60 per hour (my call). Over the limit, it shows "try again shortly".

### Where students use it

- **Scattergrams tab, connected:**
  - The header shows "Connected to Scoir · Disconnect".
  - "Look up any school" fetches live on pick and shows a loading state, then the chart. It replaces the queue.
  - "Refresh all on my list" fetches the list's colleges one by one, with progress.
- **Scattergrams tab, not connected:** the tab shows two cards, "Connect Scoir" and "Connect Maia", with the drag-the-bookmark steps. The old Maia import stays reachable.
- **Reconnect:** a banner with the bookmark and one line of instructions.
- **Copilot and MCP:** `get_scattergrams` with a `school` that isn't saved calls `fetchLive` when connected. Otherwise it answers as today.
  - **Docs:** update the `lib/hub-guide.ts` entry for Scattergrams, and the `app/mcp/route.ts` INSTRUCTIONS line.
  - **Context:** the copilot snapshot stays as is, since it already summarizes saved colleges.
- **The "You" point.** It comes from the connection: Scoir's `preferredGpa` / unweighted GPA and highest SAT, or Maia's marker as today. If the student has no platform stats, it falls back to the Forge profile.
  - **Display:** the chart labels the axes with the platform's GPA scale (for Scoir, whatever the school reports, e.g. up to 4.33), and the axis range already fits the points.

### Order of work

1. **Server check first.** Build the connect route and bookmarklets far enough to store a token, then run one live fetch from a Vercel preview for Scoir (with the friend's account) and for Maia.
   - **If Scoir refuses server calls,** stop and come back: Scoir falls back to B.
   - **Also record how long each token lasts,** from the JWT `exp` or the first 401.
2. Vault, `fetchLive`, normalization and saving.
3. UI: connect cards, live lookup, reconnect banner.
4. Copilot/MCP tool and hub guide.
5. Tests:
   - Normalizing Scoir and Maia responses into points: unit tests, with synthetic fixtures built from the report's field names. The live response shape is unconfirmed, so step 1 captures one real, redacted response to check the fixtures against.
   - Vault seal/open, and that a token is never returned by any route.
   - Rate limits.
   - Origin checks in the popup.

## Decided by the user

- **Rollout:** open to every student from the start, with no allowlist or feature flag. The private-API and terms-of-service risk is accepted.
  - The Maia card's promise "College Forge never sees your Maia password or session" is rewritten. It now says Forge stores the Maia session encrypted, to look up schools, and never the password.
- **Token lifetime:** Every connection is deleted 30 days after it's made, whatever the token itself allows, so the student reconnects at least monthly.
- **Maia refresh token (changed after the live check, 2026-12-10):** Maia's access tokens last one hour, so a connection without renewal would end within the hour. The decision was to keep Maia's refresh token, encrypted with the rest of the connection. Forge renews the access token two minutes before it expires (`POST ajs-services/user/jwt-refresh?skipAuthorization=true`, the call Maia's own app makes) and saves the rotated refresh token. The connection ends at the refresh token's expiry, capped at 30 days; a refused renewal deletes it. Live check: Maia refresh tokens last two hours from their last use and old ones keep working after renewal (no reuse detection, so Forge and the student's browser don't sign each other out). The hourly cron therefore renews every Maia connection with under 90 minutes left, and the app shows the 30-day end for these connections.

## Calls made after the builder check (open to correction)

- **If Scoir's server check fails:**
  - Don't build a Scoir browser importer (approach B) as part of this work. Stop and come back with the result.
  - Also stop and come back if a Scoir or Maia token lasts under 24 hours. At that point "connect once" is barely better than B.
  - Maia keeps its existing import either way.
- **GPA scale:**
  - The "You" point uses the same GPA type as that platform's points. Step 1 confirms whether Scoir's points are weighted or unweighted, and the `preferredGpa` / weighted / unweighted field is chosen to match.
  - The GPA scale is stored per college (`gpaMax`, taken from the points).
  - Point validation allows GPAs up to 5, which covers 4.33 scales.
  - Schools on a 100-point scale are out of scope: their GPAs are dropped and the chart says the scale isn't supported.
  - There's no Forge-profile fallback for the "You" point on platform data. A missing marker is shown as missing, so a 4.0 number is never placed on a different scale.
  - Chance estimates keep their 0.1 GPA / 50 SAT window. That's fine for scales up to about 4.33.
- **Switching platforms:**
  - The student marker is stored per source.
  - Colleges from the old platform stay saved but hidden while the other platform is connected, and they come back if it's reconnected.
  - Summaries, the copilot and chance estimates read only the active source.
- **Who owns the connection:**
  - The connection belongs to the workspace, like its other data, so signing out on one device doesn't disconnect the account everywhere.
  - It's deleted on Disconnect, workspace reset, retire, a 401/403, or reaching its maximum age.
  - When an anonymous workspace is copied into an account, the connection moves with it.

## Left to the builder

- Exact storage key names, file splits and component structure, following the existing code.
- How the bookmarklet code is shared between the import and connect modes.
- Match thresholds for the Scoir name search, as long as a wrong match is never saved silently. If confidence is low, show the top candidates and let the student pick.
- Copy wording, within Forge's writing rules.
