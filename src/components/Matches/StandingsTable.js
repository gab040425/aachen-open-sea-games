import { MatchesState, TeamLogo } from './MatchComponents';
import { STANDINGS_POINTS } from '../../data/standings-points';
import Icon from '../Icon/Icon';

const qualifiers = { advance: 'Advance', C1: 'C1', C2: 'C2' };
const formatPoints = points => `${points} ${points === 1 ? 'pt' : 'pts'}`;

export default function StandingsTable({ group, feed }) {
  const { standings, loading, error, expired, retry } = feed;
  if (loading) return <MatchesState title="Loading standings…" />;
  if (error || expired || standings?.state === 'unavailable') {
    return (
      <MatchesState title={expired ? 'Standings data expired' : 'Standings unavailable'} error>
        <button type="button" className="matches-retry" onClick={retry}>Try again</button>
      </MatchesState>
    );
  }
  if (!group || !group.rows.length) {
    return <MatchesState title="Standings not configured"><p>Group tables will appear here once they are configured for this competition.</p></MatchesState>;
  }

  const showDraws = group.sport !== 'basketball';
  const { win, loss, draw } = STANDINGS_POINTS[group.sport];
  const tiebreakers = Array.isArray(group.tiebreakers)
    ? group.tiebreakers.filter(note => typeof note === 'string' && note.trim() && note.length <= 160)
    : [];
  return (
    <section className="matches-standings">
      {group.incomplete && <p className="matches-standings__notice" role="status">Results are incomplete. Rankings may change as results are recorded.</p>}
      <table className="matches-standings__table">
        <caption>Group {group.groupId} standings</caption>
        <thead>
          <tr>
            <th scope="col">Rank</th>
            <th scope="col">Team</th>
            <th scope="col" aria-label="Won">W</th>
            <th scope="col" aria-label="Lost">L</th>
            {showDraws && <th scope="col" aria-label="Drawn">D</th>}
            <th scope="col" aria-label="Tournament points">Pts</th>
          </tr>
        </thead>
        <tbody>
          {group.rows.map(({ rank, tied, team, wins, draws, losses, points, qualification }) => {
            const position = group.incomplete ? null : qualification.position;
            return (
              <tr key={team.id} data-qualification={position || undefined}>
                <td>{rank}</td>
                <th scope="row">
                  <div className="matches-standings__team">
                    <TeamLogo team={team} />
                    <span>{team.name}
                      {(tied || position) && (
                        <span className="matches-standings__labels">
                          {tied && <span>Tied</span>}
                          {position && <span className="matches-standings__qualification">{qualifiers[position]}</span>}
                        </span>
                      )}
                    </span>
                  </div>
                </th>
                <td>{wins}</td>
                <td>{losses}</td>
                {showDraws && <td>{draws}</td>}
                <td>{points}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      {tiebreakers.length > 0 && (
        <ul className="matches-standings__tiebreakers" aria-label="Applied tiebreakers">
          {tiebreakers.map(note => <li key={note}><Icon name="info" /><span>{note}</span></li>)}
        </ul>
      )}
      <p className="matches-standings__points">
        <span>Win = {formatPoints(win)}</span>
        <span>Loss = {formatPoints(loss)}</span>
        {showDraws && <span>Draw = {formatPoints(draw)}</span>}
      </p>
      {group.rows.some(row => row.tied) && <p className="matches-standings__note">Teams marked Tied share a rank until the tie is resolved.</p>}
      {group.rows.some(row => row.qualification.position) && !group.incomplete && (
        <p className="matches-standings__note">
          {group.sport === 'chess'
            ? 'Highlighted places are provisional. C1 is Championship and C2 is Community.'
            : 'Highlighted teams are provisionally in qualifying positions.'}
        </p>
      )}
    </section>
  );
}
