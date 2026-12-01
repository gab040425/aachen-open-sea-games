import { createSnapshotHandler, createTournamentCache, getTournamentSnapshot } from '../server/tournament-snapshot.js';

export function createMatchesHandler(options = {}) {
  return createSnapshotHandler(createTournamentCache(options), 'matches');
}

export default createSnapshotHandler(getTournamentSnapshot, 'matches');
