import { createSnapshotHandler, getTournamentSnapshot } from '../server/tournament-snapshot.js';

export default createSnapshotHandler(getTournamentSnapshot, 'standings');
