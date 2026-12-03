export const REFEREE_HEADER = 'referee';
const refereeIndex = 14;
const text = value => typeof value === 'string' ? value.trim() : '';
const id = value => Number.isSafeInteger(value) ? String(value) : text(value);
const blank = value => value == null || (typeof value === 'string' && !value.trim());

export function resolveMatchReferees(matches, rows, teams, groups) {
  const issues = [];
  const warn = (row, rule, message) => issues.push({
    severity: 'warning', tab: 'Matches', column: REFEREE_HEADER, row, cell: `O${row}`, rule, message,
  });
  const header = rows?.[0]?.[refereeIndex];
  const hasHeader = header === REFEREE_HEADER;
  if (!hasHeader && (!blank(header) || rows?.slice(1).some(row => !blank(row?.[refereeIndex])))) {
    warn(1, 'referee-header', 'Use the exact optional header referee in column O.');
  }
  const assignments = new Map();
  if (hasHeader) {
    for (const [index, row] of rows.slice(1).entries()) {
      const value = row?.[refereeIndex];
      if (!blank(value)) assignments.set(id(row[0]), { value, row: index + 2 });
    }
  }

  const memberships = new Map();
  const registered = new Set();
  // Both badminton categories share the same pool of eligible referee teams.
  for (const { sport, teamIds } of groups.values()) {
    if (!memberships.has(sport)) memberships.set(sport, new Set());
    for (const teamId of teamIds) {
      memberships.get(sport).add(teamId);
      registered.add(teamId);
    }
  }

  const enriched = matches.map(match => {
    const assignment = assignments.get(match.matchId);
    const defaultMatch = match.sport === 'chess' ? { ...match, referee: 'Committee' } : match;
    if (!assignment) return defaultMatch;
    const ids = [...new Set(id(assignment.value).split(',').map(text).filter(Boolean))];
    const maxTeams = match.sport === 'badminton' ? 2 : 1;
    if (ids.length > maxTeams) {
      warn(assignment.row, 'referee-limit', `Select at most ${maxTeams} referee team${maxTeams === 1 ? '' : 's'}.`);
    }
    const members = memberships.get(match.sport);
    const names = [];
    let unknown = !ids.length;
    for (const refereeId of ids) {
      if (refereeId === 'Committee' || refereeId === 'Undetermined') continue;
      const referee = teams.get(refereeId);
      if (!referee) {
        unknown = true;
        continue;
      }
      if ([match.teamA.id, match.teamB.id].includes(refereeId)) {
        warn(assignment.row, 'referee-participant', 'A participating team is assigned to referee its own match.');
      } else if (members && registered.has(refereeId) && !members.has(refereeId)) {
        warn(assignment.row, 'referee-competition', 'The referee team has group membership in another sport only.');
      }
      if (names.length < maxTeams) names.push(referee.name);
    }
    if (unknown) warn(assignment.row, 'referee-team', 'Enter registered team IDs, Committee, Undetermined, or leave this cell blank.');
    if (ids.includes('Committee')) {
      if (ids.length > 1) warn(assignment.row, 'referee-committee', 'Select Committee by itself.');
      return { ...match, referee: 'Committee' };
    }
    if (match.sport === 'chess') return defaultMatch;
    if (!names.length) return ids.includes('Undetermined') ? { ...match, referee: 'Undetermined' } : defaultMatch;
    return names.length === 1 ? { ...match, referee: names[0] } : { ...match, referees: names };
  });
  return { matches: enriched, issues };
}
