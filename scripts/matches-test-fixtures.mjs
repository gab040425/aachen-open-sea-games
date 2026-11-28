export const testHeaders = [
  ['team_id', 'name', 'logo'],
  ['team_id', 'id', 'name', 'captain'],
  ['match_id', 'sport', 'teamA_id', 'teamB_id', 'day', 'scheduled_at', 'stage', 'court', 'score_A', 'score_B', 'status'],
];
export const testRanges = ['Teams!A1:C', 'Players!A1:D', 'Matches!A1:K'];
export const metadataResponse = () => Response.json({ properties: { timeZone: 'Europe/Berlin' } });
export const isMetadataRequest = (url) => new URL(url).searchParams.has('fields');

export function fixtureRanges(rows = [[], [], []]) {
  return testRanges.map((range, i) => ({ range: range + '1000', values: [testHeaders[i].slice(), ...rows[i]] }));
}
