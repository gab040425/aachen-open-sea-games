export const MATCH_SPORTS = [
  { id: 'volleyball', name: 'Volleyball' },
  { id: 'basketball', name: 'Basketball' },
  { id: 'futsal', name: 'Futsal' },
  { id: 'badminton', name: 'Badminton' },
  { id: 'chess', name: 'Chess' },
];

export const MATCH_STATUSES = ['UPCOMING', 'LIVE', 'FINISHED', 'POSTPONED', 'CANCELLED'];
const berlinDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin', dateStyle: 'short' });
const firstDay = berlinDate.format(new Date('2026-12-05T12:00:00Z'));
const secondDay = berlinDate.format(new Date('2026-12-06T12:00:00Z'));

export function tournamentDay(timestamp) {
  const date = berlinDate.format(new Date(timestamp));
  if (date === firstDay) return 1;
  if (date === secondDay) return 2;
  return undefined;
}

export function isMatchTimestamp(value) {
  const format = /^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d+)?)?(?:Z|[+-]\d{2}:\d{2})$/;
  if (typeof value !== 'string' || !format.test(value) || !Number.isFinite(Date.parse(value))) return false;
  const date = value.slice(0, 10);
  return new Date(date).toISOString().startsWith(date);
}

const text = (value) => typeof value === 'string' && value.trim() !== '';
// Optional API metadata never determines whether the core match is valid.
export function matchReferees(match) {
  if (match.sport === 'chess') return ['Committee'];
  if (match.sport === 'badminton' && Array.isArray(match.referees)) {
    const names = match.referees.filter(text).slice(0, 2);
    if (names.length) return names;
  }
  return [text(match.referee) ? match.referee : 'Undetermined'];
}
export const isMatchScore = (value, sport) => typeof value === 'number' && value >= 0 &&
  value <= 1_000_000 && Number.isInteger(sport === 'chess' ? value * 2 : value);
const score = (value, sport) => value == null || isMatchScore(value, sport);
const player = (value) => text(value?.id) && text(value.name) && typeof value.isCaptain === 'boolean';
const team = (value) => text(value?.id) && text(value.name) &&
  (value.logo === undefined || text(value.logo)) &&
  (value.players === undefined || (Array.isArray(value.players) && value.players.every(player)));

export function validateMatches(matches) {
  if (!Array.isArray(matches)) throw new Error('Invalid matches response');
  const ids = new Set();
  for (const match of matches) {
    if (!text(match?.matchId) || ids.has(match.matchId) ||
        !MATCH_SPORTS.some(({ id }) => id === match.sport) || !MATCH_STATUSES.includes(match.status) ||
        ![1, 2].includes(match.day) || !isMatchTimestamp(match.scheduledAt) ||
        tournamentDay(match.scheduledAt) !== match.day || !text(match.stage) || !text(match.court) ||
        !team(match.teamA) || !team(match.teamB) || match.teamA.id === match.teamB.id ||
        !score(match.scoreA, match.sport) || !score(match.scoreB, match.sport)) {
      throw new Error('Invalid matches response');
    }
    ids.add(match.matchId);
  }
  return matches;
}
