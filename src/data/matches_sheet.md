# Local Google Sheets verification

Copy .env.example to .env.local if it does not already exist. In that ignored file, set:

```dotenv
VITE_SHEET_ID=<ID from the authorized spreadsheet URL>
VITE_SHEETS_API_KEY=<API key for a Google Cloud project with Sheets API enabled>
VITE_USE_MOCK_MATCHES=false
```

Restart the local Vite dev server after changing the file. Set the flag to lowercase `true` to use the fictional development fixtures. The local browser can see the key. Keep the dev server local and restrict the key to the Sheets API and your local HTTP referrer as applicable. API keys alone only support data already accessible without user authorization. For private data, keep existing sharing settings and use an authorized read-only export or a separate authorized verification fixture. The production build uses the unpublished schedule until a server-side provider is connected.

## Phase 1 sheet layout

The local adapter reads these columns starting on row 2:

| Range | Columns in order |
| --- | --- |
| `Teams!A2:C` | id, name, logo |
| `Players!A2:D` | teamId, id, name, isCaptain |
| `Matches!A2:K` | matchId, sport, teamAId, teamBId, day, scheduledAt, stage, court, scoreA, scoreB, status |

- Use unique team, player and match IDs. Store IDs as plain text to preserve leading zeros. Player team IDs and both match team IDs must reference existing teams. Match sides must reference different teams.
- Use `volleyball`, `basketball`, `futsal`, `badminton` or `chess`. Use day 1 for December 5 and day 2 for December 6 in Berlin.
- Use ISO timestamps with an explicit offset or Z, or use native Sheets date/time cells with the sheet timezone set to Europe/Berlin. The adapter interprets native serials on the two event dates as Berlin wall time. Confirm the day column agrees with the Berlin date of each timestamp.
- Status is required. Supported values are `UPCOMING`, `LIVE`, `FINISHED`, `POSTPONED` and `CANCELLED`. Supply a stage and court for each populated match.
- Leave an unknown score blank. Enter an explicit 0 for a zero score. Scores can be nonnegative decimals.
- Use TRUE/FALSE checkboxes or text flags for captains. A blank flag is false.
- Leave the logo blank or supply a browser-loadable image URL. Leave a team without player rows if its lineup is unavailable. Partially completed player rows trigger a loading error.

The backend handoff describes a future schema with a different column order and a derived day. Use the table above for the current local adapter.
