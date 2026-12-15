import { useState } from 'react';
import { SHOWCASE_ENTRIES } from './heroShowcaseData';

interface HeroShowcaseProps {
  compact?: boolean;
}

export default function HeroShowcase({ compact }: HeroShowcaseProps) {
  const [index, setIndex] = useState(0);
  const entry = SHOWCASE_ENTRIES[index];

  const nextHero = () => {
    setIndex((prev) => (prev + 1) % SHOWCASE_ENTRIES.length);
  };

  return (
    <div
      className={`sg-hero-card-container ${compact ? 'compact' : ''}`}
      data-showcase-kind={entry.kind}
      data-showcase-id={entry.kind === 'general' ? entry.generalId : entry.id}
    >
      <div className={`sg-hero-frame sg-hero-tone-${entry.factionTone}`}>
        <div className={`sg-hero-faction-badge sg-faction-tone-${entry.factionTone}`}>
          {entry.factionLabel}
        </div>
        <div className="sg-hero-name-ribbon">
          <span className="sg-hero-title-tag">{entry.badgeTitle}</span>
        </div>
        <img src={entry.img} alt={entry.name} className="sg-hero-img" loading="eager" />
      </div>

      <div className="sg-hero-name-vn">{entry.name}</div>
      <div className="sg-hero-meta-caption">{entry.subtitle}</div>
      <div className="sg-hero-quote-box">{entry.quote}</div>

      <button type="button" className="sg-hero-switch-btn" onClick={nextHero}>
        <span>Đổi Võ Tướng</span>
        <span className="sg-hero-counter" aria-hidden="true">
          {index + 1}/{SHOWCASE_ENTRIES.length}
        </span>
      </button>
    </div>
  );
}
