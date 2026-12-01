const berlinClock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit', second: '2-digit',
});

export default function MatchesSync({ feed, label = 'Scores' }) {
  const { updatedAt, refreshing, refreshError, serverStale, locallyStale, expired } = feed;
  const warning = !expired && (refreshError || serverStale || locallyStale);
  return (
    <div className="matches-sync">
      <span aria-hidden="true">{refreshing ? `Updating ${label.toLowerCase()}…` : ''}</span>
      <span>{updatedAt !== null && <>Last synced: <time dateTime={new Date(updatedAt).toISOString()}>{berlinClock.format(updatedAt)}</time> (Berlin)</>}</span>
      <span className="matches-sync__warning" role="status">
        {warning ? `${label} may be outdated. Reconnecting…` : ''}
      </span>
    </div>
  );
}
