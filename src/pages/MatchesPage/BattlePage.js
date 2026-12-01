import { Link, useLocation, useParams } from 'react-router-dom';
import Icon from '../../components/Icon/Icon';
import useMatches from '../../components/Matches/useMatches';
import MatchesSync from '../../components/Matches/MatchesSync';
import { MatchesState, MatchScore, MatchStatusBadge, MatchTeam, matchWinner, TeamLineup } from '../../components/Matches/MatchComponents';
import { MATCH_SPORTS, findMatch, matchCompetition, matchTime, validCompetition } from '../../data/matches';
import './Matches.css';

function CompletedSets({ match }) {
  const { sport, status, scoring, teamA, teamB } = match;
  const showSets = sport === 'volleyball' ||
    (sport === 'badminton' && scoring?.stageKey && scoring.stageKey !== 'GROUP');
  if (status !== 'FINISHED' || !showSets || !Array.isArray(scoring?.sets) || !scoring.sets.length) return null;

  const sets = scoring.sets;
  if (!sets.every((set, index) => set?.number === index + 1 &&
      [set.scoreA, set.scoreB].every(score => Number.isInteger(score) && score >= 0))) return null;

  return (
    <ol className="battle-page__sets" aria-label="Completed set scores">
      {sets.map(({ number, scoreA, scoreB }) => (
        <li key={number} className="battle-page__set">
          <span>Set {number}</span>
          <span className="battle-page__set-score" role="group" aria-label={`${teamA.name}: ${scoreA}, ${teamB.name}: ${scoreB}`}>
            <span className={scoreA > scoreB ? 'battle-page__set-winner' : undefined} aria-hidden="true">{scoreA}</span>
            <span aria-hidden="true">–</span>
            <span className={scoreB > scoreA ? 'battle-page__set-winner' : undefined} aria-hidden="true">{scoreB}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

export function MatchScoreboard({ match }) {
  const winner = matchWinner(match);
  return (
    <section className={`battle-page__scoreboard matches-match-card--${match.status.toLowerCase()}`} aria-label="Match scoreboard">
      <div className="battle-page__scores">
        <MatchTeam team={match.teamA} winner={winner} showWinnerLabel />
        <div className="battle-page__score-center">
          <MatchStatusBadge status={match.status} />
          <MatchScore match={match} winner={winner} />
        </div>
        <MatchTeam team={match.teamB} winner={winner} showWinnerLabel />
      </div>
      <CompletedSets match={match} />
      <div className="battle-page__metadata">
        <span><Icon name="pin" />{match.court}</span>
        <span><Icon name="calendar" /><time dateTime={match.scheduledAt}>Day {match.day}, {matchTime(match.scheduledAt)}</time> (Berlin)</span>
        <span><Icon name="trophy" />{match.stage}</span>
      </div>
    </section>
  );
}

export default function BattlePage() {
  const { matchId } = useParams();
  const { state } = useLocation();
  const feed = useMatches();
  const { matches, loading, error, expired, retry } = feed;
  // Direct URLs use the same provider rather than relying on a prior card visit.
  const match = findMatch(matches, matchId);
  // Prefer original filters; direct entry falls back to the loaded match's filters.
  const selection = state?.selection || (match ? { competition: validCompetition(matchCompetition(match)), day: match.day } : undefined);

  // Keep the back link outside these branches so it remains available in every state.
  function renderMatch() {
    if (loading) return <MatchesState title="Loading match…" />;

    if (error || expired) {
      return (
        <MatchesState title={expired ? 'Match data expired' : 'Unable to load this match'} error>
          <button type="button" className="matches-retry" onClick={retry}>Try again</button>
        </MatchesState>
      );
    }

    if (!match) {
      return (
        <MatchesState title="Match not found">
          <p>This match is not available. Explore the schedule for published fixtures.</p>
          <Link className="matches-retry" to="/matches">Back to schedule</Link>
        </MatchesState>
      );
    }

    return (
      <>
        <header className="battle-page__header">
          <p><span>{MATCH_SPORTS.find(({ id }) => id === match.sport)?.name}</span> · Match {match.matchId}</p>
          <h1>{match.teamA.name} vs {match.teamB.name}</h1>
        </header>
        <MatchScoreboard match={match} />
        <section className="battle-page__lineups" aria-labelledby="matches-lineups-heading">
          <h2 id="matches-lineups-heading">Team Lineups</h2>
          <div className="battle-page__teams">
            <TeamLineup team={match.teamA} />
            <TeamLineup team={match.teamB} />
          </div>
        </section>
      </>
    );
  }

  return (
    <div className="battle-page container">
      <Link to="/matches" state={selection ? { selection } : null} className="battle-page__back">
        <Icon name="chevron-left" />All Matches
      </Link>
      <MatchesSync feed={feed} />
      {renderMatch()}
    </div>
  );
}
