import { Link } from 'react-router-dom';
import Articles from '../../components/memories/EditorialArticle';
import EditorialMedia from '../../components/memories/EditorialMedia';
import PICInterviews from '../../components/memories/PICInterviews';
import { sport, community } from '../../data/memories/articles';
import champions from '../../data/memories/champions';
import './Memories.css';

function HallOfChampions() {
  return (
    <section className="honours">
      <header>
        <div className="kicker">The Class of 2026</div>
        <h2>Hall of Champions</h2>
      </header>
      <div className="roll">
        {champions.map(({ competition, name, opponent, result, note, id }) => (
          <article key={id}>
            <EditorialMedia section={id} label={name} />
            <div className="kicker">{competition}</div>
            <h3>{name}</h3>
            <Link to={'/matches/' + id}>{result} vs {opponent} ↗</Link>
            {note && <p className="note">{note}</p>}
          </article>
        ))}
      </div>
    </section>
  );
}

export default function Memories() {
  return (
    <div className="memories-page">
      <div className="container">
        <div className="paper-shadow" aria-hidden="true"><div className="paper-sheet" /></div>
        <header className="cover">
          <div className="masthead">The Aachen Open Paper</div>
          <div className="edition">
            <span>Aachen Hackenberg Open : SEA Games 2026</span>
            <span>5–6 December 2026</span>
          </div>
          <h1>The Games Ended. <em>The Memories Didn't.</em></h1>
          <p>Two days of competition, friendship and unforgettable moments.</p>
          <EditorialMedia section="hero" label="ACOP group" eager />
        </header>
        <Articles entries={sport} />
        <section>
          <header className="chapter">
            <div className="kicker">Part II</div>
            <h2>Beyond the Scoreboard.</h2>
            <p>Because the games were never just about winning.</p>
          </header>
          <Articles entries={community} Heading="h3" />
        </section>
        <HallOfChampions />
        <PICInterviews />
        <footer>
          <h2>Until We Meet Again.</h2>
          <p>Thank you for being part of our story.</p>
          <p className="edition">5–6 December 2026. A weekend worth remembering.</p>
          <span className="editorial-credit">Editorial Production: Gabriel Chung Yi Jie</span>
        </footer>
      </div>
    </div>
  );
}
