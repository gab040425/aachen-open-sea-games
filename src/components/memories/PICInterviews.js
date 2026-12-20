import interviews from '../../data/memories/picInterviews';
import { MediaContent } from './EditorialMedia';
import './PICInterviews.css';

function Portrait({ interview }) {
  const { name, club, role, portrait, portraitAlt, objectPosition } = interview;
  const item = {
    src: portrait,
    alt: portraitAlt,
    placeholder: 'Portrait',
    objectPosition,
  };

  return (
    <figure>
      <div className="media-frame">
        <MediaContent item={item} ratio="3:4" />
      </div>
      <figcaption>{name}<span>{club} · {role}</span></figcaption>
    </figure>
  );
}

export default function PICInterviews() {
  return (
    <section className="pic-interviews" aria-labelledby="pic-title">
      <header>
        <div className="kicker">Exclusive Interview</div>
        <h2 id="pic-title">From the PICs' Desk.</h2>
        <p>Three clubs. Three perspectives. One shared vision.</p>
      </header>
      {interviews.map(interview => (
        <article key={interview.name}>
          <Portrait interview={interview} />
          <div className="pic-copy">
            <h3>{interview.headline}</h3>
            <p className="pic-question"><strong>{interview.question}</strong></p>
            <div className="prose">
              {interview.response.map(paragraph => <p key={paragraph}>{paragraph}</p>)}
            </div>
          </div>
        </article>
      ))}
      <p className="pic-note">Responses have been lightly edited for length and clarity.</p>
    </section>
  );
}
