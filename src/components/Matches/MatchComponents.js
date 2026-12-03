import { useState } from 'react';
import { Link } from 'react-router-dom';
import Icon, { ClockIcon } from '../Icon/Icon';
import { matchTime } from '../../data/matches';
import { matchReferees } from '../../data/matches-contract';

const matchDate = new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', day: 'numeric', month: 'short' });

export function TeamLogo({ team }) {
  // Remember the failed URL so a replacement URL can still load.
  // Missing/broken assets use a neutral shield.
  const [failedLogo, setFailedLogo] = useState(null);

  if (team.logo && failedLogo !== team.logo) {
    return (
      <img
        className="matches-team-logo"
        src={team.logo}
        alt={`${team.name} logo`}
        width="48"
        height="48"
        onError={() => setFailedLogo(team.logo)}
      />
    );
  }

  return (
    <svg
      className="matches-team-logo matches-team-logo--fallback"
      viewBox="0 0 32 32"
      role="img"
      aria-label={`${team.name} — team logo unavailable`}
    >
      <path d="M16 3 27 7v9c0 6-7 11-11 13C12 27 5 22 5 16V7Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
      <path d="m11 16 3 3 7-7" fill="none" stroke="currentColor" strokeWidth="1.5" />
    </svg>
  );
}

export function MatchStatusBadge({ status }) {
  // Status is provider-authoritative; this component only renders its label/style.
  return (
    <span className={`matches-status matches-status--${status.toLowerCase()}`}>
      {status === 'LIVE' && <span aria-hidden="true">● </span>}{status}
    </span>
  );
}

export function matchWinner(match) {
  const { status, scoreA, scoreB, scoring, teamA, teamB } = match;
  if (status !== 'FINISHED' || ![scoreA, scoreB].every(score => Number.isFinite(score) && score >= 0)) return undefined;
  return [teamA, teamB].find(team => team.id === scoring?.winnerId);
}

function teamResult(team, winner) {
  if (winner) return team.id === winner.id ? 'winner' : 'loser';
}

export function MatchScore({ match, winner }) {
  // Nullish fallback preserves zero while distinguishing unknown scores.
  return (
    <span
      className="matches-score"
      aria-label={`Score: ${match.scoreA ?? 'not available'} to ${match.scoreB ?? 'not available'}${winner ? `. Winner: ${winner.name}` : ''}`}
    >
      <span className="matches-score__value" data-result={teamResult(match.teamA, winner)}>{match.scoreA ?? '–'}</span>
      {' '}<span aria-hidden="true">–</span>{' '}
      <span className="matches-score__value" data-result={teamResult(match.teamB, winner)}>{match.scoreB ?? '–'}</span>
    </span>
  );
}

export function MatchTeam({ team, winner, showWinnerLabel = false }) {
  // Cards and scoreboards share markup; scoped parent CSS adapts the layout.
  return (
    <span className="matches-team">
      <TeamLogo team={team} />
      <span className="matches-team__identity">
        <span className="matches-team__name" data-result={teamResult(team, winner)}>{team.name}</span>
        {showWinnerLabel && (
          <span className="battle-page__winner-label" hidden={team.id !== winner?.id}>
            <Icon name="trophy" />Winner
          </span>
        )}
      </span>
    </span>
  );
}

export function MatchVenueTime({ match, showTimezone = false, groupDateTime = false }) {
  const referees = matchReferees(match);
  const dateTime = (
    <>
      <span><Icon name="calendar" /><time dateTime={match.scheduledAt}>{matchDate.format(new Date(match.scheduledAt))}</time></span>
      <span><ClockIcon /><time dateTime={match.scheduledAt}>{matchTime(match.scheduledAt)}{showTimezone && ' (Berlin)'}</time></span>
    </>
  );
  return (
    <>
      <span><Icon name="pin" />{match.court}</span>
      {groupDateTime ? <span className="matches-match-card__date-time">{dateTime}</span> : dateTime}
      <span className="matches-referee"><Icon name="whistle" /><span>{referees.length > 1 ? 'Referees' : 'Referee'}: {referees.join(' & ')}</span></span>
    </>
  );
}

export function MatchCard({ match, selection, knockout = false, featured = false }) {
  const winner = matchWinner(match);
  const score = knockout && match.status === 'UPCOMING' ? { ...match, scoreA: null, scoreB: null } : match;
  // The list item's data ID identifies the scroll target; state carries return filters.
  // Encode the ID so it stays within its intended route segment.
  return (
    <li data-match-id={match.matchId} className="matches-list__item">
      <Link
        className={`matches-match-card matches-match-card--${match.status.toLowerCase()}${knockout ? ' matches-match-card--knockout' : ''}${featured ? ' matches-match-card--featured' : ''}`}
        to={`/matches/${encodeURIComponent(match.matchId)}`}
        state={{ selection }}
      >
        <span className="matches-match-card__id">
          <strong>{featured && <Icon name="trophy" />}{match.matchId}</strong>
          <span>{match.stage}</span>
        </span>
        <MatchTeam team={match.teamA} winner={winner} />
        <span className="matches-match-card__score">
          <MatchScore match={score} winner={winner} />
        </span>
        <MatchTeam team={match.teamB} winner={winner} />
        <span className="matches-match-card__meta">
          <MatchVenueTime match={match} groupDateTime={knockout} />
        </span>
        <MatchStatusBadge status={match.status} />
        <Icon name="chevron-right" />
      </Link>
    </li>
  );
}

export function MatchesState({ title, children, error = false }) {
  // Announce failures as alerts and ordinary loading/empty updates as status messages.
  return (
    <div className="matches-state" role={error ? 'alert' : 'status'}>
      <Icon name="calendar" className="icon-accent" />
      <h2>{title}</h2>
      {children}
    </div>
  );
}

export function TeamLineup({ team }) {
  // Preserve roster order; captaincy comes from data, not player position.
  return (
    <article className="battle-page__lineup">
      <header>
        <TeamLogo team={team} />
        <h3>{team.name}</h3>
      </header>
      {team.players?.length ? (
        <ul>
          {team.players.map((player) => (
            <li key={player.id}>
              <Icon name="users" />
              <span>{player.name}</span>
              {player.isCaptain && <span className="battle-page__captain" aria-label="Captain">C</span>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="battle-page__unavailable">Lineup not available yet.</p>
      )}
    </article>
  );
}
