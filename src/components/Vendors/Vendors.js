import { useEffect, useRef, useState } from 'react';
import Icon from '../Icon/Icon';
import SectionLabel from '../SectionLabel/SectionLabel';
import vendors, { vendorSection } from '../../data/vendors';
import './Vendors.css';

function MenuPoster({ vendor, source, onError }) {
  return source
    ? <img src={source} alt={vendor.alt} onError={() => onError(source)} />
    : <span className="vendors-menu__placeholder">{vendorSection.menuPlaceholder}</span>;
}

function MenuCarousel({ slide: { index, previous, direction }, move }) {
  const vendor = vendors[index];
  const [unavailable, setUnavailable] = useState([]);
  const sourceFor = ({ menuImage }) => unavailable.includes(menuImage) ? null : menuImage;
  const source = sourceFor(vendor);
  const dialog = useRef(null);
  const previousOverflow = useRef(null);

  function markUnavailable(image) {
    setUnavailable(images => images.includes(image) ? images : [...images, image]);
  }

  function unlockPage() {
    if (previousOverflow.current === null) return;
    document.documentElement.style.overflow = previousOverflow.current;
    previousOverflow.current = null;
  }

  useEffect(() => unlockPage, []);

  function enlargeMenu() {
    dialog.current.showModal();
    previousOverflow.current = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
  }

  return (
    <div className="vendors-menu" role="group" aria-label="Vendor menus">
      <button
        type="button"
        className="vendors-menu__viewport"
        aria-label={`Enlarge menu for ${vendor.name}`}
        disabled={!source}
        onClick={enlargeMenu}
        style={{ '--vendors-slide-offset': `${direction * 100 || 0}%` }}
      >
        {previous !== undefined && (
          <span key={vendors[previous].id} className="vendors-menu__slide vendors-menu__slide--out" aria-hidden="true">
            <MenuPoster
              vendor={vendors[previous]}
              source={sourceFor(vendors[previous])}
              onError={markUnavailable}
            />
          </span>
        )}
        <span key={vendor.id} className={`vendors-menu__slide${direction ? ' vendors-menu__slide--in' : ''}`}>
          <MenuPoster vendor={vendor} source={source} onError={markUnavailable} />
        </span>
      </button>
      <span className="vendors-menu__counter" aria-live="polite" aria-atomic="true">{index + 1} / {vendors.length}</span>
      <div className="vendors-menu__controls">
        <button type="button" className="vendors-menu__previous" aria-label="Previous menu" onClick={() => move(-1)}>
          <Icon name="chevron-right" />
        </button>
        <button type="button" className="vendors-menu__next" aria-label="Next menu" onClick={() => move(1)}>
          <Icon name="chevron-right" />
        </button>
      </div>
      <dialog
        ref={dialog}
        className="vendors-menu__dialog"
        aria-label={`Enlarged menu for ${vendor.name}`}
        onClose={unlockPage}
        onClick={event => {
          if (event.target === event.currentTarget) dialog.current.close();
        }}
      >
        <button type="button" aria-label="Close menu" onClick={() => dialog.current.close()} autoFocus>×</button>
        {source && <img src={source} alt={vendor.alt} loading="lazy" />}
      </dialog>
    </div>
  );
}

export default function Vendors() {
  const [slide, setSlide] = useState({ index: 0 });
  const vendor = vendors[slide.index];
  const paragraphs = vendor.description ? [vendor.description] : vendorSection.fallbackParagraphs;

  function move(step) {
    setSlide(({ index }) => ({
      index: (index + step + vendors.length) % vendors.length,
      previous: index,
      direction: step,
    }));
  }

  return (
    <section className="container section" id="vendors">
      <SectionLabel>{vendorSection.label}</SectionLabel>
      <h2 className="title vendors-title">{vendorSection.heading}</h2>
      <p className="muted">{vendorSection.intro}</p>
      <div className="vendors-layout">
        <MenuCarousel slide={slide} move={move} />
        <div className="vendors-promotion">
          <h3>{vendor.headline || vendorSection.fallbackHeadline}</h3>
          <p className="muted">{vendor.name}</p>
          {paragraphs.map((paragraph, index) => <p className="muted" key={index}>{paragraph}</p>)}
        </div>
      </div>
    </section>
  );
}
