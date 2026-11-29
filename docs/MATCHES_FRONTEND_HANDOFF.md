# Matches and Results handoff

## Architecture

Both React routes use `useMatches()`. The hook handles loading, retry, failures, and cancellation when the user leaves a page. `getMatches()` fetches the same-origin `GET /api/matches` in production and in local real-data mode. Development can opt into fictional fixtures using `VITE_USE_MOCK_MATCHES=true`.

`api/matches.js` is a Vercel Node.js function. It authorizes the configured service account with the Sheets read-only scope, reads three ranges, joins validated rows, and returns a bare `Match[]` JSON array. Only observed schedule and roster fields leave the server. See [Google Sheets setup](../src/data/matches_sheet.md) for the workbook schema, local commands, credentials, and Vercel configuration.

## API contract

| Result | HTTP behavior |
| --- | --- |
| Valid snapshot | `200` with a JSON array. An unpublished workbook returns `[]`. |
| Unsupported method | `405`, with `Allow: GET`. |
| Missing server configuration | `503` with a sanitized JSON error. |
| Authentication, upstream, or data validation failure | `502` with a sanitized JSON error. |

`getMatches()` validates the response before rendering and forwards its abort signal. The function returns the same public array shape for fresh and stale successes.

Each match contains `matchId`, `sport`, `day`, `scheduledAt`, `stage`, `court`, `status`, `teamA`, and `teamB`. Optional `scoreA` and `scoreB` are finite nonnegative numbers. Zero is displayed and a missing score is rendered as a dash. The supported sports are volleyball, basketball, futsal, badminton, and chess. Statuses are `UPCOMING`, `LIVE`, `FINISHED`, `POSTPONED`, and `CANCELLED`. Status is supplied by the workbook.

Teams contain `id`, `name`, and optionally `logo` and `players`. Each player contains `id`, `name`, and boolean `isCaptain`. An unavailable logo uses the shield and a missing lineup has its own message. IDs are case-sensitive strings. The adapter rejects duplicate source IDs, invalid required cells, unresolved team references, and self-matches. It derives the day from the timestamp in Berlin and checks the workbook day column. The only supported tournament dates are December 5 and 6, 2026.

Player names and the rest of the response are publicly accessible when the function is deployed. Confirm the intended publication of lineup names with the tournament organizer before setting Production credentials. Store only approved display names in these columns.

### Snapshot cache and response metadata

Each warm function instance stores its last validated public snapshot in memory. A cold request or the first request after 60 seconds runs the existing read-only Google pipeline. Concurrent requests on that instance wait for the same refresh, even if one client disconnects. A validated empty array is a successful snapshot.

After a failure, the instance waits 10 seconds before another attempt. It keeps the last successful snapshot and can serve it until its age reaches 15 minutes from the last successful retrieval. Once that limit is reached, or if the instance has never loaded a snapshot, requests receive the sanitized error. Failed or malformed responses never overwrite a valid snapshot. The next eligible request retries the upstream operation.

Fresh responses use browser `Cache-Control: public, max-age=0, must-revalidate`. The function sets `Vercel-CDN-Cache-Control: public, s-maxage=N, must-revalidate` with N equal to the remaining fresh lifetime rounded down in whole seconds. With less than one second left, the CDN receives `no-store`. Stale responses and errors receive `no-store` on both headers. The CDN has no configured stale extension. These settings prevent a warm origin hit from granting another full freshness window.

| Header | Meaning |
| --- | --- |
| `X-Matches-Data-Updated-At` | ISO timestamp of the last successful validated retrieval. It does not report when a score was edited. |
| `X-Matches-Cache` | Origin outcome. `MISS` is the first successful load, `HIT` is a fresh memory hit, `REFRESH` replaces a prior snapshot, and `STALE` is a fallback after failure or during backoff. Coalesced requests share the refresh outcome. |
| `X-Matches-Stale` | `true` for a stale fallback and `false` for a fresh snapshot. |

Vercel can reuse a fresh public response across spectators at a regional CDN cache. Cache headers on that response describe what the origin did at fill time. Check `x-vercel-cache` for the CDN outcome. Memory is isolated by function instance, so cold starts, separate instances, and regions can independently query Google. A cold instance has no stale fallback, and CDN entries can be evicted early.

While Google is healthy, a new request may see a snapshot up to about a minute old. During an outage the origin can return a labeled stale snapshot within the 15-minute limit. An active matches page checks for updates in the background. See [Vercel cache-control headers](https://vercel.com/docs/caching/cache-control-headers).

## Import validation and operations

The shared server validator checks the exact row 1 headers and the workbook timezone before publication. It collects row and cell diagnostics for the local read-only command `npm.cmd run validate:matches`. Blocking issues reject the whole snapshot. Optional warnings retain legitimate data and invalid logos are omitted so the existing image fallback applies. The public API retains the existing sanitized errors and last-good cache behavior.

A cold or expired refresh makes one values batch read, including the headers, and one small timezone metadata read. They share an eight-second deadline, and the Google token transport has a separate eight-second deadline. Warm hits make neither read. These deadlines protect the cache from hanging upstream operations without tying cancellation to an individual spectator request.

The [operations guide](MATCHES_OPERATIONS.md) includes score entry, troubleshooting, approval for public lineup information, Preview acceptance, release, and rollback.

## Testing

Run in the Windows VS Code PowerShell terminal from the repository root.

```powershell
node --test scripts/test-matches-cache.mjs scripts/test-matches-sheets.mjs
node --test scripts/test-matches-refresh.mjs scripts/test-matches-validation.mjs
node scripts/test-matches.mjs
node scripts/test-matches-browser.mjs
node scripts/test-matches-browser.mjs --mock
npm.cmd run build
```

The server suites simulate Google authorization and Sheets responses, and use a controllable clock for cache boundaries, backoff, request counts and recovery. The browser suite simulates the same-origin API, and `--mock` checks the built-in fixtures. Browser tests use a disposable Chrome profile and an isolated local Vite server. Set `CHROME_PATH` if Chrome is installed outside its normal Windows location.

Production prerendering renders the initial loading state and creates an empty-root shell for dynamic match routes. Vercel checks the filesystem before applying either frontend fallback, so the Node function serves `/api/matches`. On an authorized Preview, verify function discovery and Battle Page deep links. Send repeated requests to the same URL and region, compare `x-vercel-cache` with the origin metadata, verify that freshness expires at the original snapshot deadline, and check stale and error behavior with controlled fixtures.

## Known limitations

Tournament brackets remain future work. Browser memory is local to the current tab and resets on a full page reload. The public API returns the normalized schedule and lineups without exposing raw rows, metadata, or credentials. Preview routing and a populated real-data Battle Page require an authorized preview and published fixture rows, respectively.


## E. Frontend refresh

Both routes subscribe to one in-memory store per provider with React's `useSyncExternalStore`. Navigation reuses the latest snapshot or the current request. On the last unsubscription, cleanup waits one task so a route swap or Strict Mode resubscription can reuse the store. If no consumer returns, it cancels the request, timers and browser listeners. SSR reads only the initial state.

A visible active page starts a request when there is no snapshot and polls again roughly 60 seconds after each request completes. Hidden tabs pause scheduled polling. An overdue tab refreshes when shown, and a visible page attempts a refresh on reconnect. In-flight requests are shared. Retry after a recent failure is deferred to respect the 10-second backoff. Development fixtures load once without polling.

The synchronization indicator uses the server retrieval timestamp in Berlin time. The frontend reads all three cache headers, treats the origin labels as advisory, and rejects a strictly older timestamp after accepting a newer one. Missing metadata does not fabricate a sync time or reset a previously known age. An unstamped feed uses its first receipt solely as a conservative local age baseline.

During an update the existing content stays mounted. Errors and server-reported stale snapshots show a warning, as does a local snapshot that reaches two minutes. At 15 minutes the score content gives way to an expired state with retry. Polling can recover automatically. Valid empty arrays are successful and can later become populated. A missing match in a newly validated snapshot shows the unavailable state with a schedule link.

The 60-second backend freshness and 60-second browser interval can combine to produce approximately two minutes of normal score update latency. Failures can take longer. Preview verification still needs an authorized deployment, same-region CDN reuse and expiry checks, and an authorized populated fixture to observe score changes through the entire pipeline.

## F. Match Status and Sorting Rules

1. Status comes exclusively from the source's normalized status field. Time passing does not turn UPCOMING into LIVE or FINISHED.
2. All matching fixtures remain in one chronological list. Sort by actual scheduled instant, then lexicographic match ID for ties. Equal-time matches stay adjacent. Sorting copies arrays rather than mutating provider data.
3. Score/status changes do not affect ordering. Do not group completed/live/upcoming sections or add a NOW divider.
4. Initial scroll priority is earliest LIVE; otherwise first UPCOMING; otherwise last scheduled only when every match is FINISHED. Empty or mixed postponed/cancelled schedules without an eligible target do not scroll.
5. Multiple LIVE matches retain the same normal layout/status styling. Only initial scroll chooses the earliest; no special promoted card exists.
6. Current auto-scroll waits for browser preferences, font readiness, and two committed animation frames after route-to-top handling. It respects reduced motion and resets on explicit sport/day changes. Background updates to a retained mounted list must not re-scroll.
7. Automatic navigation hides the controls and centers below the measured visible navbar. Native focus/scrollIntoView margins account for controls only while they are revealed. Resizing remeasures offsets without automatically scrolling.

## G. Dynamic Routing

`/matches` renders the overview. `/matches/:matchId` renders one reusable BattlePage, with `useParams()` selecting the ID and findMatch selecting its data. For example, a card for ID VB02 links to `/matches/VB02`; the source constructs this as:

```jsx
<Link
  to={`/matches/${encodeURIComponent(match.matchId)}`}
  state={{ selection }}
>
  {/* MatchCard content */}
</Link>
```

This is an excerpt illustrating the existing MatchCard behavior, not a second card implementation. One Battle Page is enough because its heading, scoreboard, metadata, teams, and players are all driven by the selected match object. Do not create individual match source files.

Selection state carries sport/day back through the top All Matches link. With direct entry and valid data, the return link derives selection from the match. It does not preserve the previous tab or exact scroll pixel. The overview also remembers the sport in localStorage under `acop.matches.sport`.

The build prerenders `/matches` with its initial loading state and metadata. Dynamic IDs are not known at build time. `scripts/prerender.mjs` therefore writes an empty-root matches-shell.html, and vercel.json serves it for one match-ID segment before the generic homepage fallback. Existing client bootstrap uses createRoot for an empty root and hydrateRoot for prerendered markup; the dedicated shell avoids hydrating a Battle Page against the homepage. Verify this route on a preview host; local Vite browser tests do not prove Vercel routing.

The internal component/file is now `BattlePage` (`src/pages/MatchesPage/BattlePage.js`), and scoped detail-page classes use `battle-page`. The route remains `/matches/:matchId`; no `/battle` route was introduced. Shared feature styling remains in Matches.css, so there was no separate detail-page CSS file to rename.

## H. Styling Guidelines and Sticky Controls

**Preserve the global design system.** Do not edit `src/App.css`, global font imports/variables, DitherWave/background, navbar CSS, footer, or unrelated components to adjust the match layout. Use existing tokens, fonts, and container. Do not add global element selectors or another reset.

Safe feature stylesheet: **`src/pages/MatchesPage/Matches.css`**, imported by both pages. All new selectors use matches-/battle-page prefixes. Desktop card/Battle Page styling is shared and unchanged by the sticky addition; adjust scoped layout rules only when needed.

### Scroll-direction-aware schedule controls

MatchesPage wraps sport selection, tabs, and day selection in one .matches-controls region. CSS position:sticky retains normal document flow beneath the existing navbar; a local data-hidden attribute slides/fades the whole unit upward on downward scrolling and reveals it below the navbar on upward scrolling. At the normal-flow start it is visible; near the schedule end it hides rather than floating over other content. The existing navbar is permanently sticky and does not hide by direction, so no gap needs to be reserved for a hidden navbar.

useScheduleLayout receives page, controls, normal-flow start sentinel, and schedule panel refs. Its passive scroll listener queues at most one requestAnimationFrame; cumulative movement of at least 8px changes direction state. It mutates local DOM attributes/CSS properties, without React state updates on each scroll. ResizeObserver tracks navbar/control dimensions, and scrolling remeasures the navbar's visible bottom. Cleanup removes every listener, observer, and animation frame on unmount.

The panel's z-index 10 stays below the navbar/menu's existing 50. CSS transitions transform/opacity for .18s and delays visibility removal until the exit animation ends; prefers-reduced-motion disables transitions. A focused keyboard control remains visible; a reveal that would obscure the currently focused match card is suppressed. Buttons remain text-only and existing sport/day/tab handlers are preserved. Clicking an already selected control does not restart automatic navigation.

Local properties on the Matches page are --matches-navbar-offset (visible navbar bottom) and --matches-scroll-margin. The latter is max(0, navbarBottom + visibleControlsHeight + 16 - globalScrollPaddingTop), where hidden controls contribute zero. The measured global padding is subtracted for native focus/scrollIntoView clearance; no global variable, navbar CSS, or global scrolling rule is changed.

Automatic navigation instead computes a document Y coordinate from the target card's measured center and (viewportHeight + visibleNavbarBottom)/2. It hides controls before moving, so their transition cannot alter the desired center halfway through. It ensures the normal-flow controls have scrolled past the navbar, clamps to document scroll bounds, and uses smooth scrolling or instant for reduced motion. A frame-based settling guard prevents programmatic motion from being mistaken for user direction changes; wheel/touch/key input releases that guard immediately. No arbitrary long setTimeout is used.

Desktop retains sport buttons, tabs, and schedule header in their original order. At 860px and below the sport row scrolls horizontally, and phone controls stay compact. The panel remains scoped to the schedule and is removed on route exit.

### Automatic-scroll diagnosis and lifecycle fix

The previous pure priority helper already recognized supplied LIVE statuses. Reproduction with the real mocks confirmed a scroll request was issued; this was not a missing status/time transition. The old native-centering calculation reserved the full control height as though pinned, while the short desktop timeline could leave the controls in their normal position. In one 1280x900 reproduction, the controls remained at y=163..426 and the LIVE card center was about 628, while the actual available-viewport center was about 671. That mismatch and the short four-card Day 1 mock timeline made the result look like failed automatic navigation. Day 2 also legitimately has no LIVE fixtures and must use UPCOMING fallback.

The new direct geometry calculation, hidden-during-auto panel, font/layout readiness, page-owned guard, and longer mock timeline address these independently. The unchanged shared ScrollToHash still resets route navigation to the top; automatic positioning waits until after its effect rather than changing global route scroll behavior. A test selects Day 1 explicitly, so the real-world date never needs to equal the tournament date. Status remains exclusively data-authoritative.

### Score sizing and Battle Page naming

The previous card grid assigned only 90px/80px/74px to the score at desktop/tablet/phone widths. A nowrap double/triple-digit score could exceed those columns. Score columns now use max-content; the box itself has width:max-content, a minimum of calc(7ch + 24px), tabular numbers, and horizontal padding. Team columns use minmax(0,1fr), so long names wrap instead of squeezing the score.

On phones the card gap is 8px and the score remains between the teams. On a Battle Page below 600px, teams occupy two columns and the large status/score gets its own full-width second row. Existing fonts, colors, outlines, and score font-size rules remain intact. No clipping/ellipsis or tiny-font workaround is used.

Use /matches/VB07 for 2 - 1, VB08 for 12 - 10, VB09 for 21 - 19, VB10 for 105 - 98, and BB01 for 120 - 115. These are fictional development scenarios, not sport-specific scoring rules. Both card and Battle Page layouts are checked at 1280, 768, 390, and 320px. The component/file/import name is BattlePage and CSS detail selectors are battle-page; URLs stay unchanged.

### Scoped code cleanup (behavior preserved)

The Matches/Battle Page cleanup keeps the existing component exports, props, DOM structure, classes, data contract, and provider/mock interfaces. No CSS, routes, global components, or mock records were changed.

- MatchesPage now uses a local renderSchedule function with explicit bracket/loading/error/empty/list branches. Bracket precedence is unchanged. MATCH_VIEWS is shared by the tab markup and its named handleViewKeyDown handler.
- BattlePage uses a local renderMatch function with explicit loading/error/missing/success branches; its back link remains outside those branches. Shared match components use expanded JSX and TeamLogo uses an equivalent early-return image branch.
- Data helpers retain copy-before-sort, exact filters, deterministic ID ties, and LIVE/UPCOMING/all-FINISHED priority. Their steps are written explicitly rather than compressed into nested expressions.
- useScheduleLayout names its unchanged 16px clearance, 8px direction threshold, .5px settling tolerance, and three settling frames. A duplicate focus-overlap check in the direction branch was removed after confirming an earlier branch already handles it. The listener/observer lifecycle, animation-frame timing, and scroll geometry remain unchanged.
- Page readiness state, memoized filtering, the stable scroll callback, and page-owned scroll-completion refs remain in place because they protect hydration and scrolling behavior.

Verification includes 263 exact before/after rendered-markup comparisons, helper edge cases/provider abort handling, all configured route renders, native tab keyboard events, and the existing desktop/mobile scrolling and score-layout suites. The baseline contains fixed mock scenarios, not a tournament-clock simulator; no simulation feature was removed or added.
