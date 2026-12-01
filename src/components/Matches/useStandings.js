import { fetchSnapshot, MATCH_COMPETITIONS } from '../../data/matches';
import { INITIAL_FEED_STATE } from './matches-store';
import { useTournamentFeed } from './useMatches';

const initialState = { ...INITIAL_FEED_STATE, standings: null };
const nonnegativeInteger = value => Number.isInteger(value) && value >= 0;
const nonemptyText = value => typeof value === 'string' && value.trim() !== '';

function validRow(row, sport) {
  const statistics = [row?.played, row?.wins, row?.losses, row?.points];
  if (sport !== 'basketball') statistics.push(row?.draws);
  return row && nonnegativeInteger(row.rank) && row.rank > 0 && typeof row.tied === 'boolean' &&
    nonemptyText(row.team?.id) && nonemptyText(row.team?.name) &&
    (row.team.logo === undefined || nonemptyText(row.team.logo)) &&
    statistics.every(nonnegativeInteger) && [null, 'advance', 'C1', 'C2'].includes(row.qualification?.position) &&
    typeof row.qualification.confirmed === 'boolean';
}

function validateStandings(body) {
  if (!['provisional', 'unavailable', 'unconfigured'].includes(body?.state) ||
      !Array.isArray(body.groups) || !body.groups.every(group => (
        group && nonemptyText(group.groupId) && typeof group.incomplete === 'boolean' &&
        MATCH_COMPETITIONS.some(({ sport, competitionKey }) => group.sport === sport && group.competitionKey === competitionKey) &&
        Array.isArray(group.rows) && group.rows.every(row => validRow(row, group.sport))
      ))) throw new Error('Invalid standings response');
  return body;
}

function getStandingsSnapshot({ signal }) {
  if (import.meta.env?.DEV && import.meta.env?.VITE_USE_MOCK_MATCHES === 'true') {
    return { standings: { state: 'unconfigured', groups: [] }, mock: true };
  }
  return fetchSnapshot('/api/standings', 'standings', validateStandings, signal);
}

export default function useStandings(enabled) {
  return useTournamentFeed(getStandingsSnapshot, enabled, 'standings', initialState);
}
