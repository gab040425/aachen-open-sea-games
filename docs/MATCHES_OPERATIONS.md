# Matches and scores operations

## Committee score entry

Keep the three tab names and the required headers in row 1 exactly as shown. Enter records from row 2. Leave unrelated working notes in columns beyond the required ones.

| Tab | Required headers in order | What to enter |
| --- | --- | --- |
| Teams | `team_id, name, logo` | One stable team ID, the public display name, and an optional browser-loadable image URL or site-relative path. |
| Players | `team_id, id, name, captain` | An existing team ID, a unique player ID across the Players tab, an approved public display name, and an optional TRUE/FALSE checkbox or text flag. An otherwise unused unchecked row is fine. |
| Matches | `match_id, sport, teamA_id, teamB_id, day, scheduled_at, stage, court, score_A, score_B, status` | A unique match ID, sport identifier, two different existing team IDs, tournament day, scheduled time, stage and court labels, each side’s score, and the current status. |

- Format ID columns as **Plain text** before typing. Preserve leading zeros and case. Use the same ID in references and retain match IDs through reschedules.
- Use `volleyball`, `basketball`, `futsal`, `badminton`, or `chess`.
- Keep the workbook timezone at `Europe/Berlin`. Day 1 is December 5, 2026 and Day 2 is December 6, 2026. Use native date/time cells or enter offset ISO text such as `2026-12-05T10:00:00+01:00`. Check that the day matches the Berlin date.
- Use `UPCOMING` for a scheduled match. When it begins, set `LIVE` and enter scores as they are confirmed. When it ends, record the final scores and set `FINISHED`.
- Leave an unrecorded score blank. Enter **0** for a confirmed zero. Use finite nonnegative numbers, including fractional scores such as 2.5. Use the event’s agreed scoring rules.
- Set `POSTPONED` or `CANCELLED` to publish that outcome. To reschedule, update `scheduled_at`, `day` if needed, `court` if applicable, and the status when the schedule is confirmed. Keep the match row to show a cancellation. Removing the row removes the published match.
- Leave a missing logo blank or omit player rows for a team with no public lineup. The website uses a placeholder or a lineup message. Player display names and captain flags are public when included. Only publish organizer-approved lineup information.

### Fictional examples

Paste values into the corresponding columns and enter each example in its named tab.

| Tab | Example rows in column order |
| --- | --- |
| Teams | `001, Example Owls, /images/example-owls.png` and `002, Example Foxes, [blank]` |
| Players | `001, P-001, Example Player, TRUE` |
| Matches | `CH-01, chess, 001, 002, 1, 2026-12-05T10:00:00+01:00, Group, Court A, [blank], [blank], UPCOMING` |

### During the tournament

Allow approximately two minutes for normal score updates. **Last synced** shows when the website retrieved the workbook. **Scores may be outdated** means the website kept an older snapshot while reconnecting. An expired message means the retained scores are too old to show. If data stays wrong after two minutes, check the row, ID references, status and date once. If the warning persists or several matches are affected, send the tab name and row number to the technical organizer.

## Technical troubleshooting

From the repository root in Windows PowerShell on Node.js 24, run:

```powershell
npm.cmd ci
npm.cmd run validate:matches
```

The command reads the existing ignored server environment with the read-only service account. Errors include the tab, cell or row and what to correct. Correct all errors and rerun. Warnings identify optional or suspicious data to review. A technically valid empty workbook exits successfully and has no fixtures to publish. A populated validated workbook still requires organizer approval for public lineup information.

Example output from a fictional workbook:

```text
ERROR Matches!K2 (status) [status]: Invalid match: use UPCOMING, LIVE, FINISHED, POSTPONED, or CANCELLED.
WARNING Teams!C3 (logo) [missing-logo]: Optional logo is blank. The website uses a placeholder.
```

If the command succeeds and the site is stale, check a request to `/api/matches` for HTTP status, `X-Matches-Data-Updated-At`, `X-Matches-Stale`, and `x-vercel-cache`. Inspect the project and Google access settings if authentication or workbook reads fail. Share diagnostic locations or aggregate counts with the committee. Keep credentials and player records out of support logs.

## Phase 6 acceptance and release

1. Validate an approved populated workbook. Resolve errors, review warnings, and record organizer approval for all public lineup fields.
2. Configure the existing project’s server-only environment variables for an authorized Vercel Preview. Confirm the API returns JSON and read-only authentication works.
3. Check same-region CDN hits, freshness expiry and stale/error no-store behavior using approved controlled fixtures. Verify that the API retains the last valid snapshot on failure, expires it on schedule, and recovers after correction.
4. Verify real fixtures render on both pages. Open and reload a direct Battle Page URL. Check desktop and mobile layouts, filtering, navigation and sync indicators. Measure an approved score update end to end.
5. Obtain release approval, set Production environment values, and record the last known-good deployment. Release through the existing production workflow and smoke-test the schedule, a direct Battle URL and API freshness.
6. If the release fails, restore the recorded last known-good deployment through the approved Vercel rollback workflow and rerun those smoke tests. If the problem is a workbook edit, have the organizer correct it using a validated prior version, then rerun the read-only command.
