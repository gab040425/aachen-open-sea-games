import { useEffect, useRef, useState } from 'react';
import { memoriesMedia } from '../../data/memories/media';
import Icon from '../Icon/Icon';
import ResponsivePhoto from '../ImageSlot/ResponsivePhoto';
import photos from '../../data/memories/image-manifest.json';

const COVER_SIZES = '(max-width: 800px) 94vw, (max-width: 1280px) calc(54vw + 256px), min(74vw, 1328px)';
const PHOTO_SIZES = '(max-width: 800px) 94vw, min(46vw, 800px)';

const DEFAULT_ASPECT_RATIO = '4:3';
const MIN_SWIPE_DISTANCE_PX = 40;
const HORIZONTAL_SWIPE_BIAS = 1.5;

export function MediaContent({ item, ratio, eager }) {
  const { type = 'image', src, poster, objectFit = 'cover', objectPosition = 'center' } = item;
  const alt = item.alt || item.caption || item.placeholder || type;
  const [failed, setFailed] = useState(false);
  const videoRef = useRef(null);
  useEffect(() => {
    const player = videoRef.current;
    return () => {
      if (player && !player.paused) player.pause();
    };
  }, []);

  if (!src || failed) {
    return (
      <div className="media-placeholder">
        <svg className="icon" viewBox="0 0 24 24" aria-hidden="true">
          {type === 'video' ? <path d="M3 5h13v14H3z M16 10l6-4v12l-6-4" /> : <>
            <rect x="2" y="3" width="20" height="18" rx="2" />
            <circle cx="8" cy="9" r="2" />
            <path d="M3 19l6-6 3 3 5-6 5 6" />
          </>}
        </svg>
        {item.placeholder || alt}
        <small>{type} · {ratio}</small>
      </div>
    );
  }

  const mediaProps = { src, style: { objectFit, objectPosition }, onError: () => setFailed(true) };
  return type === 'video' ? (
    <video {...mediaProps} ref={videoRef} aria-label={alt} controls playsInline
      poster={poster || undefined} preload="none" />
  ) : (
    <ResponsivePhoto {...mediaProps} variants={photos[src]} alt={alt}
      sizes={eager ? COVER_SIZES : PHOTO_SIZES}
      loading={eager ? 'eager' : 'lazy'} fetchpriority={eager ? 'high' : undefined} />
  );
}

function MediaFrame({ item, ratio, active = true, eager }) {
  const { caption, credit } = item;
  return (
    <figure aria-hidden={!active || undefined}>
      <div className="media-frame" style={{ aspectRatio: String(ratio).replace(':', '/') }}>
        {active && <MediaContent key={item.src} item={item} ratio={ratio} eager={eager} />}
      </div>
      {(caption || credit) && (
        <figcaption>
          {caption && !item.src && 'Sample caption · '}{caption}
          {credit && <span>{caption && ' · '}{credit}</span>}
        </figcaption>
      )}
    </figure>
  );
}

function MediaCarousel({ items, ratio, label, eager }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const touchStart = useRef(null);
  const slideCount = items.length;
  const currentIndex = activeIndex % slideCount;
  const moveSlide = step => setActiveIndex(i => (i + step + slideCount) % slideCount);

  function onKeyDown(event) {
    // Leave arrow keys available to native video controls.
    if (event.target.tagName === 'VIDEO' || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    moveSlide(event.key === 'ArrowLeft' ? -1 : 1);
  }

  function onTouchEnd(event) {
    if (!touchStart.current) return;
    const touch = event.changedTouches[0];
    const deltaX = touch.clientX - touchStart.current.clientX;
    const deltaY = touch.clientY - touchStart.current.clientY;
    touchStart.current = null;
    if (Math.abs(deltaX) > MIN_SWIPE_DISTANCE_PX && Math.abs(deltaX) > Math.abs(deltaY) * HORIZONTAL_SWIPE_BIAS) {
      moveSlide(deltaX < 0 ? 1 : -1);
    }
  }

  return (
    <div className="spread media-carousel" data-count="1" role="group" aria-roledescription="carousel"
      aria-label={label} tabIndex={0} onKeyDown={onKeyDown}>
      {/* Stack captions to reserve the tallest one. Only the active slide mounts media. */}
      <div className="media-slides"
        onTouchStart={event => { touchStart.current = event.touches.length === 1 ? event.touches[0] : null; }}
        onTouchCancel={() => { touchStart.current = null; }} onTouchEnd={onTouchEnd}>
        {items.map((item, i) => (
          <MediaFrame key={i} item={item} ratio={ratio} active={i === currentIndex} eager={eager} />
        ))}
      </div>
      <div className="media-controls">
        <button type="button" onClick={() => moveSlide(-1)} aria-label="Previous slide"><Icon name="chevron-left" /></button>
        <div className="media-dots">
          {items.map((item, i) => (
            <button type="button" key={i} aria-label={'Show slide ' + (i + 1)}
              aria-current={i === currentIndex ? 'true' : undefined} onClick={() => setActiveIndex(i)} />
          ))}
        </div>
        <span aria-live="polite" aria-atomic="true">{currentIndex + 1} / {slideCount}</span>
        <button type="button" onClick={() => moveSlide(1)} aria-label="Next slide"><Icon name="chevron-right" /></button>
      </div>
    </div>
  );
}

export default function EditorialMedia({ section, label, eager = false }) {
  const { items = [], mediaLayout = 'single', aspectRatio } = memoriesMedia[section] || {};
  if (!items.length) return null;
  if (mediaLayout === 'carousel' && items.length > 1) {
    // All slides share one frame. Prefer the section ratio, then the first slide.
    const slideRatio = aspectRatio || items[0].aspectRatio || DEFAULT_ASPECT_RATIO;
    return <MediaCarousel key={section} items={items} label={label} eager={eager}
      ratio={slideRatio} />;
  }
  // Standalone images and collage items can override the section ratio individually.
  const visibleItems = mediaLayout === 'collage' ? items : [items[0]];
  return (
    <div className="spread" data-count={visibleItems.length}>
      {visibleItems.map((item, i) => (
        <MediaFrame key={i} item={item} ratio={item.aspectRatio || aspectRatio || DEFAULT_ASPECT_RATIO} eager={eager} />
      ))}
    </div>
  );
}
