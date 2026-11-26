const SHEET_ID = import.meta.env?.VITE_SHEET_ID;
const API_KEY = import.meta.env?.VITE_SHEETS_API_KEY;

const RANGES = ['Teams!A2:C', 'Players!A2:D', 'Matches!A2:K'];

// Blank cells -> undefined so the key can be omitted entirely.
const text = (v) => {
    const s = v === undefined || v === null ? '' : String(v).trim();
    return s === '' ? undefined : s;
};
const num = (v) => {
    const s = text(v);
    if (s === undefined) return undefined;
    const n = Number(s);
    return Number.isFinite(n) ? n : undefined;
};
const bool = (v) => v === true || String(v).toUpperCase() === 'TRUE';

function buildMatches([teamRows, playerRows, matchRows]) {
    const playersByTeam = new Map();
    for (const [teamId, id, name, isCaptain] of playerRows) {
        if (!text(teamId) || !text(id)) continue;
        if (!playersByTeam.has(teamId)) playersByTeam.set(teamId, []);
        playersByTeam.get(teamId).push({ id, name, isCaptain: bool(isCaptain) });
    }

    const teamsById = new Map();
    for (const [id, name, logo] of teamRows) {
        if (!text(id)) continue;
        const players = playersByTeam.get(id);
        teamsById.set(id, {
            id,
            name,
            ...(text(logo) ? { logo: text(logo) } : {}),
            ...(players?.length ? { players } : {}),
        });
    }

    return matchRows
        .filter(([matchId]) => text(matchId))
        .map(([matchId, sport, teamAId, teamBId, day, scheduledAt, stage, court, scoreA, scoreB, status]) => ({
            matchId,
            sport,
            teamA: teamsById.get(teamAId) ?? { id: teamAId, name: 'TBD' },
            teamB: teamsById.get(teamBId) ?? { id: teamBId, name: 'TBD' },
            day: num(day),
            scheduledAt: text(scheduledAt),
            stage,
            court,
            ...(num(scoreA) !== undefined ? { scoreA: num(scoreA) } : {}),
            ...(num(scoreB) !== undefined ? { scoreB: num(scoreB) } : {}),
            status: (text(status) ?? 'UPCOMING').toUpperCase(),
        }));
}

export async function getMatches({ signal } = {}) {
    if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

    if (import.meta.env?.DEV && import.meta.env?.VITE_USE_MOCK_MATCHES === 'true') {
        const { default: mockMatches } = await import('./matches.mock.js');
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        return mockMatches;
    }

    const params = new URLSearchParams({ key: API_KEY, valueRenderOption: 'UNFORMATTED_VALUE' });
    RANGES.forEach((r) => params.append('ranges', r));

    const res = await fetch(
        `https://sheets.googleapis.com/v4/spreadsheets/${SHEET_ID}/values:batchGet?${params}`,
        { signal },
    );
    if (!res.ok) throw new Error(`Sheets request failed: ${res.status}`);

    const { valueRanges = [] } = await res.json();
    return buildMatches(RANGES.map((_, i) => valueRanges[i]?.values ?? []));
}