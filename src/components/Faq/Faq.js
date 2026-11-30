import SectionLabel from '../SectionLabel/SectionLabel';
import ImageSlot from '../ImageSlot/ImageSlot';
import Icon from '../Icon/Icon';
import './Faq.css';

const directionsUrl = 'https://maps.app.goo.gl/sh8gV6wL4fiMbrB96';


// Add `open: true` to start an item expanded.
const questions = [
  { q: 'Who can participate in the Games?', a: 'The Games are open to all nationalities but athletes representing Vietnam, Malaysia and Indonesia are prioritised. Refer to player handbook for more information. You can also join as a vendor or supporter.', open: true },
  { q: 'How do I get to the event?', a: <VenueDirections /> },
  { q: 'How do I register my team?', a: 'Registration opens on 1st November 2026, 18:00 CET. Click on the register button to sign up.' },
  { q: 'Can I compete in more than one sport?', a: 'Participants may compete in more than one sport, but if there is a schedule conflict, they must choose only one category before the match begins.' },
  { q: 'What should I bring on the day?', a: 'As spectators, bring money to enjoy the food bazaar and most importantly, bring your happiest self for a day of sports, food and friendship!' },
  { q: 'Will there be pictures of me taken?', a: 'Yes. By attending Aachen Hackenberg Open: SEA Games, you consent to being photographed and filmed.' },
  { q: 'Can I wear my outside shoes into the sport hall?', a: 'Strictly no outside shoes allowed in the sport hall, kindly bring a clean hall shoes, house slipper or remove your shoes before entering the sport hall. This rule applies to everyone including the spectators.'},
];

function VenueDirections() {
  return (
    <div className="faq-venue">
      <span className="faq-venue__pin"><Icon name="pin" /></span>
      <div className="faq-venue__location">
        <strong>Berufskolleg Nord · Herzogenrath</strong>
        <address>Bardenberger Straße 72<br />52134 Herzogenrath, Germany</address>
      </div>
      <a className="btn btn-primary faq-venue__directions" href={directionsUrl} target="_blank" rel="noopener noreferrer">
        <Icon name="navigation" />
        <span>Get directions on Google Maps</span>
        <Icon name="external-link" />
      </a>
    </div>
  );
}

export default function Faq() {
  return (
    <section className="container section" id="faq">
      <SectionLabel>FAQ</SectionLabel>
      <div className="split">
        <div className="split-text">
          <h2 className="title">FAQ</h2>
          <p className="muted">Got questions? We've got answers.<br />Find everything you need to prepare for the Games.</p>
        </div>
        <ImageSlot file="Faq.jpg" alt="Organising team" className="photo photo-faq" sizes="(max-width: 860px) 100vw, 465px" />
      </div>

      <div className="faq-list">
        {questions.map((item) => (
          <details key={item.q} open={item.open}>
            <summary>{item.q}</summary>
            {typeof item.a === 'string' ? <p>{item.a}</p> : item.a}
          </details>
        ))}
      </div>
    </section>
  );
}
