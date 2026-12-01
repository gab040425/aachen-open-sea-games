import { isMatchTimestamp, MATCH_SPORTS, validateMatches } from './matches-contract.js';

export { MATCH_SPORTS };
// Store the stable sport ID rather than a display label that may change.
export const SPORT_STORAGE_KEY = 'acop.matches.sport';
export const validSport = (sport) => MATCH_SPORTS.some(({ id }) => id === sport) ? sport : 'volleyball';

export const LEGACY_BADMINTON = 'badminton';
const badmintonCompetitions = [
  { id: 'mens-doubles', sport: 'badminton', competitionKey: 'mens-doubles', name: "Badminton Men's Doubles" },
  { id: 'mixed-doubles', sport: 'badminton', competitionKey: 'mixed-doubles', name: 'Badminton Mixed Doubles' },
];
export const MATCH_COMPETITIONS = MATCH_SPORTS.flatMap(({ id, name }) => id === 'badminton'
  ? badmintonCompetitions
  : [{ id, sport: id, competitionKey: 'open', name }]);

export function matchCompetition(match) {
  if (match.sport !== 'badminton') return match.sport;
  return badmintonCompetitions.find(({ competitionKey }) => competitionKey === match.scoring?.competitionKey)?.id
    ?? LEGACY_BADMINTON;
}

export function validCompetition(id) {
  return id === LEGACY_BADMINTON || MATCH_COMPETITIONS.some(competition => competition.id === id) ? id : 'volleyball';
}

export function defaultMatchDay(now = new Date()) {
  // Use the event's calendar date, regardless of the visitor's device timezone.
  // Padded year/month/day parts allow comparison without parsing localized text.
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  const value = (type) => parts.find((part) => part.type === type).value;
  return `${value('year')}-${value('month')}-${value('day')}` >= '2026-12-06' ? 2 : 1;
}

// Copy before sorting to preserve provider data; IDs break simultaneous-start ties.
// Exclude status so score/status updates do not reorder the chronological schedule.
export const sortMatches = (matches) => [...matches].sort((a, b) => {
  const timeDifference = Date.parse(a.scheduledAt) - Date.parse(b.scheduledAt);
  return timeDifference || a.matchId.localeCompare(b.matchId, 'en');
});
// Omitted/falsy criteria disable that filter; the contract uses numeric day values.
export const filterMatches = (matches, sport, day) => {
  const filtered = matches.filter((match) => (
    (!sport || match.sport === sport) && (!day || match.day === day)
  ));
  return sortMatches(filtered);
};
export const findMatch = (matches, id) => matches.find((match) => match.matchId === id);
export function scrollTarget(matches) {
  const ordered = sortMatches(matches);
  // Only supplied statuses count: scheduled time never makes a match LIVE.
  // Without LIVE/UPCOMING fixtures, target the last only if all are FINISHED.
  const live = ordered.find(({ status }) => status === 'LIVE');
  if (live) return live;

  const upcoming = ordered.find(({ status }) => status === 'UPCOMING');
  if (upcoming) return upcoming;

  if (ordered.length && ordered.every(({ status }) => status === 'FINISHED')) {
    return ordered.at(-1);
  }
  return undefined;
}
// The provider supplies valid offset timestamps; every sport displays Berlin time.
export const matchTime = (scheduledAt) => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(new Date(scheduledAt));

// Mock fixtures are opt-in during development and excluded from production use.
export async function getMatchesSnapshot({ signal } = {}) {
  signal?.throwIfAborted();

  if (import.meta.env?.DEV && import.meta.env?.VITE_USE_MOCK_MATCHES === 'true') {
    const { default: mockMatches } = await import('./matches.mock.js');
    signal?.throwIfAborted();
    return { matches: mockMatches, mock: true };
  }

  return fetchSnapshot('/api/matches', 'matches', validateMatches, signal);
}

export async function fetchSnapshot(endpoint, key, validate, signal) {
  const response = await fetch(endpoint, { signal });
  if (!response.ok) throw new Error(`Matches request failed: ${response.status}`);
  const body = await response.json();
  signal?.throwIfAborted();
  const updatedAt = response.headers.get('X-Matches-Data-Updated-At');
  const cache = response.headers.get('X-Matches-Cache');
  return {
    [key]: validate(body),
    updatedAt: isMatchTimestamp(updatedAt) ? Date.parse(updatedAt) : null,
    cache: ['HIT', 'MISS', 'REFRESH', 'STALE'].includes(cache) ? cache : null,
    serverStale: response.headers.get('X-Matches-Stale')?.trim().toLowerCase() === 'true' || cache === 'STALE',
  };
}

export async function getMatches(options) {
  return (await getMatchesSnapshot(options)).matches;
}
