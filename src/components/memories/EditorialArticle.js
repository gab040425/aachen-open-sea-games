import { Link } from 'react-router-dom';
import EditorialMedia from './EditorialMedia';

function ArticleResults({ story }) {
  const { stats, journey, teams, results, sets, note, links } = story;
  return (
    <>
      {journey && <div className="journey">
        {journey.map(([stage, outcomes]) => (
          <div key={stage}><small>{stage}</small>
            <strong aria-label={outcomes.length + (outcomes.includes('W') ? ' wins' : ' losses')}>
              {[...outcomes].join(' — ')}
            </strong>
          </div>
        ))}
      </div>}
      {stats && <dl className="figures">
        {stats.map(([value, label]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}
      </dl>}
      {teams && <p className="teams">{teams}</p>}
      {results && <div className="results">
        {results.map(([round, score, id]) => (
          <Link key={id} to={'/matches/' + id}>
            <span>{round} ↗</span><strong>{score}</strong>
          </Link>
        ))}
      </div>}
      {sets && <div className="sets">
        {sets.map((score, i) => <span key={i}>Set {i + 1} · {score}</span>)}
      </div>}
      {note && <p className="note">{note}</p>}
      {links?.map(([label, id]) => <Link className="reference" key={id} to={'/matches/' + id}>{label} ↗</Link>)}
    </>
  );
}

function Article({ story, Heading }) {
  const { number, category, layout, title, paragraphs, mediaId, tone } = story;
  const feature = layout === 'feature';
  const media = <EditorialMedia section={mediaId} label={title} />;
  const record = <div className="record"><ArticleResults story={story} /></div>;
  return (
    <article className={'story ' + layout} data-tone={tone}>
      {!feature && media}
      <div className="copy">
        <header>
          <div className="kicker"><b>{number}</b> {category}</div>
          <Heading>{title}</Heading>
        </header>
        <div className="prose">
          {paragraphs.map(text => <p key={text}>{text}</p>)}
        </div>
        {!feature && record}
      </div>
      {feature && <div className="feature-media">{media}{record}</div>}
    </article>
  );
}

export default function Articles({ entries, Heading = 'h2' }) {
  return entries.map(entry => entry.group ? (
    <section key={entry.group} aria-label={entry.group} className="pair">
      <Articles entries={entry.articles} Heading={Heading} />
    </section>
  ) : <Article key={entry.number} story={entry} Heading={Heading} />);
}
