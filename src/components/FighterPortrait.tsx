import { useState } from 'react';

interface FighterPortraitProps {
  src: string;
  name: string;
  accent: string;
  className?: string;
  flipped?: boolean;
}

export function FighterPortrait({
  src,
  name,
  accent,
  className = '',
  flipped = false,
}: FighterPortraitProps) {
  const [failed, setFailed] = useState(false);

  if (failed || !src) {
    return (
      <div
        className={`relative flex items-center justify-center overflow-hidden bg-[#151720] ${className}`}
        style={{
          backgroundImage: `radial-gradient(circle at 30% 25%, ${accent}44, #11131a 72%)`,
        }}
        aria-label={`${name} portrait`}
      >
        <svg viewBox="0 0 64 64" className="w-2/3 h-2/3 opacity-80" aria-hidden="true">
          <circle cx="32" cy="24" r="12" fill={accent} fillOpacity="0.85" />
          <path d="M12 58 C14 40 50 40 52 58 Z" fill="#f5efe6" fillOpacity="0.22" />
          <path d="M10 52 L54 12" stroke={accent} strokeWidth="2.5" strokeLinecap="round" />
        </svg>
        <span className="absolute bottom-1 right-1.5 font-display text-xs font-bold tracking-wider text-[#f5efe6]/80">
          {name}
        </span>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={`${name} fighter portrait`}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`object-cover object-top ${flipped ? '-scale-x-100' : ''} ${className}`}
    />
  );
}
