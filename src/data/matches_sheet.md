# Google Sheets and Matches API

The browser requests `GET /api/matches` from the same origin. The Vercel Node.js function uses a Google service account with `https://www.googleapis.com/auth/spreadsheets.readonly`. It returns normalized matches, teams, scores, and roster display fields.

## Google Cloud setup

1. In Google Cloud, open the project with display name **AachenOpenMatchesAPI** and enable the Google Sheets API.
2. Use the **ACOP Matches Reader** service account with account ID `acop-matches-reader`. Obtain its full email address from Google Cloud or its credential JSON. The project display name does not determine the project ID.
3. The service account needs Viewer access on the private workbook. Keep the original credential JSON securely outside the repository. Use its `client_email` and `private_key` values in the environment. Keep the private key out of chat, command history, logs, and version control.

## Windows local development

From the repository root in the VS Code PowerShell terminal, use Node.js 24 and install packages with `npm.cmd ci`. Add these entries to the existing ignored `.env.local`, or copy `.env.example` if you need a new file.

```dotenv
GOOGLE_SHEET_ID=your_spreadsheet_id_here
GOOGLE_SERVICE_ACCOUNT_EMAIL=<actual client_email>
GOOGLE_PRIVATE_KEY="<actual private_key including BEGIN/END lines>"
VITE_USE_MOCK_MATCHES=false
```

The private key can contain literal escaped newlines or real newlines inside the quoted value. Start the app with `npm.cmd run dev:full`. It loads `.env.local` into the Node process and serves the same Vercel handler through local Vite middleware on loopback. Open the localhost URL printed by Vite and go to `/matches`. Restart after editing the environment. The workflow does not require a Vercel link.

For frontend-only fictional fixtures, set `VITE_USE_MOCK_MATCHES=true` and run `npm.cmd run dev`. The flag only applies in development. Build and test commands are in the frontend handoff.

## Vercel configuration

Open the existing Vercel project and go to **Settings → Environment Variables**. Add `GOOGLE_SHEET_ID`, `GOOGLE_SERVICE_ACCOUNT_EMAIL`, and `GOOGLE_PRIVATE_KEY` to the required deployment environment. Configure Preview first for verification. Paste the key directly into the dashboard secret field without surrounding dotenv quotes, and use the Sensitive setting where available. Apply the same server-only names to Production after approving the public roster fields. These settings take effect on a subsequent deployment. No client environment variable is required. Use a read-only service account and keep its credential JSON outside the build.

## Workbook layout

Every upstream refresh reads row 1 and the data below it in the same values request, and checks the workbook timezone with a metadata request. Exact required headers must remain in order; unrelated columns to the right are ignored.

`Europe/Berlin` is the canonical tournament timezone. If Google Sheets reports `Arctic/Longyearbyen` for an imported workbook, the validator accepts this verified IANA alias and normalizes it to Berlin. Both identifiers use the same daylight-saving rules. Other identifiers are rejected even if their current UTC offset matches Berlin. [IANA timezone aliases](https://raw.githubusercontent.com/eggert/tz/main/backward)

| Range | Column meaning in order |
| --- | --- |
| `Teams!A1:C` | id, name, logo |
| `Players!A1:D` | teamId, id, name, isCaptain |
| `Matches!A1:K` | matchId, sport, teamAId, teamBId, day, scheduledAt, stage, court, scoreA, scoreB, status |

- Use stable, unique IDs and existing team references. Store identifiers as plain text to keep leading zeros.
- Use Berlin-local native date cells in a workbook set to `Europe/Berlin`, or use ISO timestamps with an explicit offset or `Z`. Day 1 is December 5, 2026 and Day 2 is December 6, 2026. The explicit day must agree with the derived Berlin day.
- Leave unknown scores blank and use zero for a recorded zero. Scores may be finite nonnegative numbers, including fractions.
- Use true or false checkbox values or equivalent text flags for captaincy. Blank flags are false. An otherwise empty row with an unchecked checkbox is ignored.
- Leave missing logos blank and use a browser-loadable image location for a supplied logo. An unused lineup has no player rows. Only publish player display names intended for public access.

The authenticated check found the expected three tabs and a Berlin workbook timezone. The actual headers are:

- Teams: `team_id, name, logo`
- Players: `team_id, id, name, captain`
- Matches: `match_id, sport, teamA_id, teamB_id, day, scheduled_at, stage, court, score_A, score_B, status`

At verification, Teams and Matches contained headers only, and Players contained prefilled unchecked checkboxes. Populated live matches and lineups are still pending. Visible Matches and Battle Pages now refresh automatically.

## Cache verification

The function keeps a validated snapshot fresh for 60 seconds in each warm instance and coalesces concurrent loads. Empty schedules are cacheable. After a failure it retries on demand after 10 seconds and can serve the previous snapshot only while its age is under 15 minutes. The Vercel CDN can share only the remaining fresh lifetime; stale and error responses receive `no-store`. Use `X-Matches-Cache`, `X-Matches-Data-Updated-At`, and `X-Matches-Stale` to inspect origin behavior. A manual reload or a new page visit requests the current API snapshot.

Run `node --test scripts/test-matches-cache.mjs scripts/test-matches-sheets.mjs` for simulated cache and adapter checks. With `npm.cmd run dev:full`, repeated requests to `/api/matches` exercise instance memory. The retrieval timestamp should stay fixed during hits and advance on the first successful request after the TTL. Check CDN reuse, expiry and no-store responses separately on an authorized Vercel Preview.

## Frontend refresh verification

The two routes share a single browser snapshot and poll every 60 seconds while visible. Returning to an overdue tab or reconnecting can trigger a request. Navigation reuses the current snapshot, and retries after errors respect a short backoff. The indicator shows the last successful retrieval in Berlin time. Temporary failures leave existing content visible with a warning, and a snapshot at 15 minutes expires. A healthy update can take approximately two minutes through the backend and browser intervals.

Run `node --test scripts/test-matches-refresh.mjs` and the Chrome suites listed in the handoff. With `npm.cmd run dev:full`, leave a matches page open for a full polling cycle and check the same-origin response metadata. Use simulated populated responses to exercise score changes. An authorized Vercel Preview is still required to verify CDN behavior and an approved populated fixture is required for full end-to-end verification.

## Publication validation

Run `npm.cmd run validate:matches` from the repository root. It uses the same read-only import and validation as the public API. Errors block publication and exit nonzero. Warnings identify optional or unusual fields, such as an invalid logo or missing final score. Output includes locations, aggregate counts, and the populated or empty result.

## Phase 7A.2 scoring and standings schema

Keep the six tab names and the header order below. Use plain text for IDs and keys, numeric cells for scores, and the Europe/Berlin workbook timezone. Bracketed <blank> below means an empty cell. The first three tabs still work on their own.

| Tab | Header row in order |
| --- | --- |
| Teams | `team_id, name, logo` |
| Players | `team_id, id, name, captain` |
| Matches | `match_id, sport, teamA_id, teamB_id, day, scheduled_at, stage, court, score_A, score_B, status, competition_key, group_id, official_winner_id` |
| Groups | `sport, competition_key, group_id, team_id` |
| MatchSets | `match_id, set_number, score_A, score_B` |
| StandingTieBreaks | `sport, competition_key, group_id, resolution_id, team_id, tie_order` |

Matches A–K retain their existing headers. L–N are optional for legacy fixtures. Use `open` except in badminton, which uses `mens-doubles` or `mixed-doubles`. For newly configured matches, enter the exact stage code in column G. Supported values are `GROUP`, `QUARTERFINAL`, `SEMIFINAL`, `FINAL`, `THIRD_PLACE`, `C1_QUARTERFINAL`, `C1_SEMIFINAL`, `C1_FINAL`, `C1_THIRD_PLACE`, `C2_SEMIFINAL`, and `C2_FINAL`, subject to the sport and category. The API generates display labels such as Group A and C1 Championship Final. Use `group_id` for group fixtures and leave it blank for knockouts. Use `official_winner_id` only for a participating team in a completed tied knockout. Legacy stage descriptions remain readable. Replace them with an exact code when adding the new classification fields.

Each Groups row registers one team for that competition. All columns are required. Teams can exist in the table before playing. MatchSets requires a match ID, a positive sequential set number, and two nonnegative integer scores. Enter the set rows after the match is complete. A match can stay UPCOMING or LIVE without scores. Only FINISHED matches use set rows. Incomplete or invalid set records preserve the legacy schedule score and are excluded from standings calculations. Volleyball uses sets won, badminton group matches use points, and badminton knockouts use sets won. Leave aggregate scores blank when the set breakdown is the source of truth. If both are filled and disagree, validated set results take precedence and the validator reports a warning.

StandingTieBreaks requires all six fields. Use an arbitrary stable ID for one organizer decision and enter one row per team in the exact tied cohort. Number the order consecutively from 1. Enter an order only after official resolution. Partial, duplicate, conflicting, or now-obsolete orders cannot resolve the current tie.

### Fictional example rows

```text
Teams
CHA, Chess A, <blank>
CHB, Chess B, <blank>
VBA, Volleyball A, <blank>
VBB, Volleyball B, <blank>
Players
CHA, CH-P01, Fictional Player, TRUE
Matches
CH-01, chess, CHA, CHB, 1, 2026-12-05T10:00:00+01:00, GROUP, Chess Hall, 2, 2, FINISHED, open, A, <blank>
CH-02, chess, CHA, CHB, 2, 2026-12-06T15:00:00+01:00, C1_FINAL, Chess Hall, 2, 2, FINISHED, open, <blank>, CHA
VB-01, volleyball, VBA, VBB, 1, 2026-12-05T10:30:00+01:00, GROUP, Court A, <blank>, <blank>, FINISHED, open, A, <blank>
Groups
chess, open, A, CHA
chess, open, A, CHB
volleyball, open, A, VBA
volleyball, open, A, VBB
MatchSets
VB-01, 1, 15, 11
VB-01, 2, 12, 15
StandingTieBreaks
chess, open, A, CH-TB-01, CHA, 1
chess, open, A, CH-TB-01, CHB, 2
```

### Separate test workbook

1. Create a separate Google Sheet with the six exact tab names and row 1 headers above. Set the spreadsheet timezone to Europe/Berlin and format IDs and keys as plain text.
2. Enter the fictional examples from row 2. Grant the existing service account Viewer access on the test workbook only. Retain the current live workbook permissions.
3. In a separate local PowerShell session, set `$env:GOOGLE_SHEET_ID='<test workbook ID>'` and run `npm.cmd run validate:matches`. The process variable takes precedence over the existing local dotenv value. Keep credentials server-side.
4. In that session, run `npm.cmd run dev:full`. Check `/api/matches` and `/api/standings` at the printed loopback URL. Expect VB-01 to show 1–1 sets, and CH-02 to retain 2–2 with official winner CHA. The chess group order uses the recorded tie resolution and qualification remains provisional.
5. Close the shell or run `Remove-Item Env:GOOGLE_SHEET_ID` to clear the override. Leave the live workbook unchanged.

`validate:matches` reports core blocking errors, feature errors, and warnings separately. Core errors retain the nonzero exit status. Feature errors preserve a valid schedule and should be corrected before relying on standings or detailed scoring.
