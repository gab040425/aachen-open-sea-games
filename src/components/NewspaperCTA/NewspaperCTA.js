import { Link } from 'react-router-dom';
import './NewspaperCTA.css';

export default function NewspaperCTA() {
  return (
    <Link className="newspaper-cta" to="/memories" aria-label="The Aachen Open Paper — Collect your copy!">
      <span className="newspaper-cta__invitation">
        Collect your copy!
        <svg viewBox="0 0 94 44" aria-hidden="true" fill="none" stroke="currentColor"
          strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
          <path d="M3 5C13 35 55 53 89 12M72 16Q81 15 90 10L87 29" />
        </svg>
      </span>
      <span className="newspaper-cta__paper">
        {__NEWSPAPER_IMAGE__ ? (
          <img src={__NEWSPAPER_IMAGE__} alt="The Aachen Open Paper" />
        ) : (
          <span className="newspaper-cta__edition">
            <strong>The Aachen Open Paper</strong>
            <span>SEA GAMES · 5–6 DECEMBER 2026</span>
            <b>The Games Ended.<br />The Memories Didn’t.</b>
          </span>
        )}
      </span>
    </Link>
  );
}
