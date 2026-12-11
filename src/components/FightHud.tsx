import { Gamepad2, Maximize, Pause, Volume2, VolumeX } from 'lucide-react';
import type { GameMode, HudFighterSnapshot, HudSnapshot } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

interface FightHudProps {
  hud: HudSnapshot;
  mode: GameMode;
  muted: boolean;
  touchEnabled: boolean;
  localSlot?: 0 | 1;
  pingMs?: number | null;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  onRequestFullscreen: () => void;
  onPause: () => void;
}

function getComboRating(hits: number): string {
  if (hits >= 10) return 'UNSTOPPABLE';
  if (hits >= 7) return 'RELENTLESS';
  if (hits >= 4) return 'BRUTAL';
  return 'RUSH';
}

function HealthCluster({
  fighter,
  align,
  roleLabel,
  compactSpirit,
}: {
  fighter: HudFighterSnapshot;
  align: 'left' | 'right';
  roleLabel: string;
  compactSpirit: boolean;
}) {
  const hpPct = Math.max(0, Math.min(100, (fighter.hp / fighter.maxHp) * 100));
  const trailPct = Math.max(0, Math.min(100, (fighter.displayHp / fighter.maxHp) * 100));
  const lowHp = hpPct <= 25;
  const isRight = align === 'right';
  const superReady = fighter.meter >= 100;

  return (
    <div className={`flex items-start gap-2 sm:gap-3 flex-1 min-w-0 ${isRight ? 'flex-row-reverse' : ''}`}>
      {/* Fighter Portrait Frame */}
      <div
        className="relative w-11 h-11 sm:w-16 sm:h-16 short:w-10 short:h-10 shrink-0 border-2 bg-[#12141c] overflow-hidden"
        style={{ borderColor: superReady ? '#fbbf24' : fighter.accent }}
      >
        <FighterPortrait
          src={fighter.portrait}
          name={fighter.name}
          accent={fighter.accent}
          flipped={isRight}
          className="w-full h-full"
        />
      </div>

      {/* Name, Health Bar, Optional Compact Spirit Bar & Round Diamonds */}
      <div className={`flex flex-col flex-1 min-w-0 ${isRight ? 'items-end' : 'items-start'}`}>
        <div
          className={`w-full flex items-baseline justify-between gap-2 mb-0.5 sm:mb-1 ${
            isRight ? 'flex-row-reverse' : ''
          }`}
        >
          <div className={`flex items-baseline gap-1.5 min-w-0 ${isRight ? 'flex-row-reverse' : ''}`}>
            <span className="font-display text-lg sm:text-2xl font-extrabold italic leading-none tracking-wide text-white truncate">
              {fighter.name}
            </span>
            <span className="text-[10px] sm:text-[11px] font-semibold tracking-wider text-[#f5efe6]/60 whitespace-nowrap shrink-0">
              {roleLabel}
            </span>
          </div>
          <span className="font-mono-num text-[11px] sm:text-xs font-bold text-[#f5efe6]/85 whitespace-nowrap shrink-0">
            {fighter.hp}/{fighter.maxHp}
          </span>
        </div>

        {/* Crisp Beveled Health Bar */}
        <div className="relative w-full h-3.5 sm:h-5 short:h-3 bg-[#0e1017]/90 border border-[#f5efe6]/25 overflow-hidden">
          <div
            className={`absolute top-0 bottom-0 transition-[width] duration-75 ${
              isRight ? 'right-0' : 'left-0'
            }`}
            style={{
              width: `${trailPct}%`,
              backgroundColor: '#fbbf24',
            }}
          />
          <div
            className={`absolute top-0 bottom-0 ${isRight ? 'right-0' : 'left-0'}`}
            style={{
              width: `${hpPct}%`,
              background: lowHp
                ? 'linear-gradient(90deg, #b91c1c, #ef4444)'
                : isRight
                  ? `linear-gradient(270deg, ${fighter.accent}, #f97316)`
                  : `linear-gradient(90deg, ${fighter.accent}, #f43f5e)`,
            }}
          />
          <div className="absolute inset-x-0 top-0 h-[35%] bg-white/15 pointer-events-none" />
        </div>

        {/* When Android Touch Controls are active, dock Spirit gauge right under Health so bottom corners stay 100% open for thumbs */}
        {compactSpirit && (
          <div className="relative w-full h-1.5 mt-1 bg-[#0e1017]/90 border border-[#f5efe6]/18 overflow-hidden">
            <div
              className={`absolute top-0 bottom-0 ${isRight ? 'right-0' : 'left-0'}`}
              style={{
                width: `${fighter.meter}%`,
                background: superReady
                  ? 'linear-gradient(90deg, #f59e0b, #fef08a)'
                  : 'linear-gradient(90deg, #3b82f6, #38bdf8)',
              }}
            />
          </div>
        )}

        {/* Round Win Diamonds & Guard Stress Indicator */}
        <div
          className={`w-full flex items-center justify-between mt-1 ${
            isRight ? 'flex-row-reverse' : ''
          }`}
        >
          <div className={`flex items-center gap-1.5 ${isRight ? 'flex-row-reverse' : ''}`}>
            {[0, 1].map((idx) => {
              const won = fighter.roundWins > idx;
              return (
                <span
                  key={idx}
                  className="w-2.5 h-2.5 sm:w-3 sm:h-3 rotate-45 border transition-colors"
                  style={{
                    backgroundColor: won ? '#fbbf24' : 'rgba(15, 17, 24, 0.8)',
                    borderColor: won ? '#fef08a' : 'rgba(245, 239, 230, 0.35)',
                  }}
                  aria-label={won ? 'Round won' : 'Round pending'}
                />
              );
            })}
            <span className="text-[10px] font-semibold text-[#fbbf24] ml-1">
              {lowHp ? 'CRITICAL' : compactSpirit && superReady ? 'SUPER READY' : ''}
            </span>
          </div>

          {fighter.guardMeter > 5 && (
            <div className={`flex items-center gap-1.5 ${isRight ? 'flex-row-reverse' : ''}`}>
              <span className="text-[10px] font-semibold tracking-wider text-[#93c5fd]">
                GUARD
              </span>
              <div className="w-12 sm:w-16 h-1.5 bg-[#0e1017]/90 border border-[#60a5fa]/35 overflow-hidden">
                <div
                  className="h-full bg-[#60a5fa]"
                  style={{ width: `${Math.min(100, fighter.guardMeter)}%` }}
                />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function SpiritMeter({
  fighter,
  align,
  keyHint,
}: {
  fighter: HudFighterSnapshot;
  align: 'left' | 'right';
  keyHint: string;
}) {
  const ready = fighter.meter >= 100;
  const isRight = align === 'right';

  return (
    <div className={`flex flex-col gap-1 w-52 sm:w-64 ${isRight ? 'items-end' : 'items-start'}`}>
      <div
        className={`w-full flex items-baseline justify-between text-[11px] font-semibold tracking-wider ${
          isRight ? 'flex-row-reverse' : ''
        }`}
      >
        <span className={ready ? 'text-[#fbbf24]' : 'text-[#f5efe6]/70'}>
          {ready ? `SUPER READY · ${keyHint}` : 'SPIRIT'}
        </span>
        <span className="font-mono-num text-[#f5efe6]/85">{fighter.meter}%</span>
      </div>
      <div
        className="relative w-full h-2.5 bg-[#0e1017]/90 border overflow-hidden"
        style={{
          borderColor: ready ? '#fbbf24' : 'rgba(245, 239, 230, 0.22)',
        }}
      >
        <div
          className={`absolute top-0 bottom-0 ${isRight ? 'right-0' : 'left-0'}`}
          style={{
            width: `${fighter.meter}%`,
            background: ready
              ? 'linear-gradient(90deg, #f59e0b, #fef08a)'
              : 'linear-gradient(90deg, #3b82f6, #38bdf8)',
          }}
        />
      </div>
    </div>
  );
}

export function FightHud({
  hud,
  mode,
  muted,
  touchEnabled,
  localSlot = 0,
  pingMs = null,
  onToggleMute,
  onToggleTouch,
  onRequestFullscreen,
  onPause,
}: FightHudProps) {
  const [p1, p2] = hud.fighters;
  const p1Role = mode === 'lan' ? (localSlot === 0 ? 'P1 · YOU' : 'P1 · HOST') : 'P1';
  const p2Role =
    mode === 'arcade' ? 'CPU' : mode === 'lan' ? (localSlot === 1 ? 'P2 · YOU' : 'P2 · GUEST') : 'P2';

  return (
    <div
      className="absolute inset-0 z-20 pointer-events-none flex flex-col justify-between p-3 sm:p-5 short:p-2"
      style={{
        paddingLeft: 'max(12px, env(safe-area-inset-left))',
        paddingRight: 'max(12px, env(safe-area-inset-right))',
      }}
    >
      {/* TOP PERIMETER CLUSTER */}
      <div className="w-full max-w-[1360px] mx-auto flex items-start gap-2.5 sm:gap-5 short:gap-2.5">
        <HealthCluster
          fighter={p1}
          align="left"
          roleLabel={p1Role}
          compactSpirit={touchEnabled}
        />

        {/* Center Clock + Round Number + Compact Utility Triggers */}
        <div className="flex flex-col items-center shrink-0">
          <div className="px-3 sm:px-4 py-0.5 sm:py-1 short:px-2.5 short:py-0.5 bg-[#11131b]/95 border border-[#f5efe6]/20 min-w-[58px] sm:min-w-[74px] short:min-w-[52px] text-center">
            <div
              className={`font-display font-mono-num text-2xl sm:text-4xl short:text-2xl font-extrabold leading-none ${
                hud.timer <= 15 ? 'text-[#ef4444]' : 'text-[#f5efe6]'
              }`}
            >
              {String(hud.timer).padStart(2, '0')}
            </div>
          </div>
          <div className="text-[10px] sm:text-[11px] font-semibold tracking-widest text-[#f5efe6]/70 mt-0.5 font-mono-num">
            ROUND {hud.roundNumber}
            {mode === 'lan' && pingMs !== null ? ` · ${pingMs}ms` : ''}
          </div>
          <div className="flex items-center gap-1 mt-1 pointer-events-auto">
            <button
              type="button"
              onClick={onToggleTouch}
              className={`p-1.5 border rounded cursor-pointer transition-colors ${
                touchEnabled
                  ? 'bg-[#e63946]/25 border-[#e63946]/60 text-white'
                  : 'bg-[#12141c]/90 border-[#f5efe6]/15 text-[#f5efe6]/75 hover:text-white'
              }`}
              aria-label={touchEnabled ? 'Hide touch controls' : 'Show touch controls'}
              title="Toggle Touch Controls"
            >
              <Gamepad2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onRequestFullscreen}
              className="p-1.5 bg-[#12141c]/90 hover:bg-[#1f2230] border border-[#f5efe6]/15 text-[#f5efe6]/80 hover:text-white rounded cursor-pointer transition-colors"
              aria-label="Toggle fullscreen"
              title="Fullscreen"
            >
              <Maximize className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onToggleMute}
              className="p-1.5 bg-[#12141c]/90 hover:bg-[#1f2230] border border-[#f5efe6]/15 text-[#f5efe6]/80 hover:text-white rounded cursor-pointer transition-colors"
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              title="Toggle Audio (M)"
            >
              {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            </button>
            <button
              type="button"
              onClick={onPause}
              className="p-1.5 bg-[#12141c]/90 hover:bg-[#1f2230] border border-[#f5efe6]/15 text-[#f5efe6]/80 hover:text-white rounded cursor-pointer transition-colors"
              aria-label="Pause match"
              title="Pause (Esc)"
            >
              <Pause className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <HealthCluster
          fighter={p2}
          align="right"
          roleLabel={p2Role}
          compactSpirit={touchEnabled}
        />
      </div>

      {/* FLOATING COMBO COUNTERS & CALLOUTS */}
      <div className="relative flex-1 w-full max-w-[1360px] mx-auto">
        {p1.comboHits >= 2 && (
          <div
            key={`p1-combo-${p1.comboHits}`}
            className="animate-combo-pop absolute left-2 sm:left-4 top-4 sm:top-8 flex flex-col items-start"
          >
            <div className="flex items-baseline gap-1.5">
              <span className="font-display font-mono-num text-4xl sm:text-6xl font-extrabold italic leading-none text-[#fbbf24] drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]">
                {p1.comboHits}
              </span>
              <span className="font-display text-lg sm:text-xl font-extrabold italic tracking-wider text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                HITS
              </span>
            </div>
            <div className="text-[11px] sm:text-xs font-semibold tracking-widest text-[#f5efe6]/90 font-mono-num drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              {getComboRating(p1.comboHits)} · {p1.comboDamage} DMG
            </div>
          </div>
        )}

        {p2.comboHits >= 2 && (
          <div
            key={`p2-combo-${p2.comboHits}`}
            className="animate-combo-pop absolute right-2 sm:right-4 top-4 sm:top-8 flex flex-col items-end"
          >
            <div className="flex items-baseline gap-1.5">
              <span className="font-display text-lg sm:text-xl font-extrabold italic tracking-wider text-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
                HITS
              </span>
              <span className="font-display font-mono-num text-4xl sm:text-6xl font-extrabold italic leading-none text-[#ff5964] drop-shadow-[0_4px_12px_rgba(0,0,0,0.85)]">
                {p2.comboHits}
              </span>
            </div>
            <div className="text-[11px] sm:text-xs font-semibold tracking-widest text-[#f5efe6]/90 font-mono-num drop-shadow-[0_2px_4px_rgba(0,0,0,0.9)]">
              {p2.comboDamage} DMG · {getComboRating(p2.comboHits)}
            </div>
          </div>
        )}

        {/* SUPER ART DRAMATIC CUT-IN BANNER */}
        {hud.superFlash?.active && (
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 flex justify-center">
            <div
              className="animate-super-cutin flex items-center gap-4 sm:gap-5 px-5 sm:px-8 py-2.5 sm:py-3 bg-[#0d0e14]/95 border-y-2 shadow-[0_12px_48px_rgba(0,0,0,0.8)]"
              style={{ borderColor: hud.superFlash.accent }}
            >
              <div
                className="w-14 h-14 sm:w-20 sm:h-20 border-2 overflow-hidden shrink-0"
                style={{ borderColor: hud.superFlash.accent }}
              >
                <FighterPortrait
                  src={hud.superFlash.portrait}
                  name={hud.superFlash.fighterName}
                  accent={hud.superFlash.accent}
                  className="w-full h-full"
                />
              </div>
              <div className="flex flex-col">
                <span className="text-[10px] sm:text-xs font-bold tracking-[0.25em] text-[#fbbf24]">
                  SUPER ART · {hud.superFlash.fighterName}
                </span>
                <span className="font-display text-3xl sm:text-5xl font-extrabold italic tracking-wider text-white leading-none mt-0.5">
                  {hud.superFlash.moveName}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* CENTER ROUND / FIGHT / KO CALLOUT */}
        {hud.announcement && !hud.superFlash?.active && (
          <div
            key={hud.announcement}
            className="animate-banner-slam absolute inset-0 flex flex-col items-center justify-center text-center"
          >
            <div
              className="font-display text-5xl sm:text-8xl font-extrabold italic tracking-wider leading-none drop-shadow-[0_6px_24px_rgba(0,0,0,0.92)]"
              style={{
                color:
                  hud.announcement === 'FIGHT!'
                    ? '#fbbf24'
                    : hud.announcement.includes('K.O.')
                      ? '#e63946'
                      : '#f5efe6',
              }}
            >
              {hud.announcement}
            </div>
            {hud.announcementSub && (
              <div className="mt-1.5 sm:mt-2 font-display text-lg sm:text-2xl font-bold tracking-[0.22em] text-[#f5efe6]/90 drop-shadow-[0_2px_10px_rgba(0,0,0,0.95)]">
                {hud.announcementSub}
              </div>
            )}
          </div>
        )}
      </div>

      {/* BOTTOM PERIMETER SPIRIT GAUGES (Desktop / Keyboard mode only; hidden when Touch Controls occupy bottom thumb zones) */}
      {!touchEnabled && (
        <div className="w-full max-w-[1360px] mx-auto flex items-end justify-between gap-4">
          <SpiritMeter fighter={p1} align="left" keyHint="U" />

          <div className="hidden md:block text-[11px] text-[#f5efe6]/45 tracking-wide whitespace-nowrap">
            J Light · K Heavy · L Dash · I Special · W+I Anti-Air · S Block/Parry · O Throw · U Super
          </div>

          <SpiritMeter
            fighter={p2}
            align="right"
            keyHint={mode === 'versus' ? "'" : 'CPU'}
          />
        </div>
      )}
    </div>
  );
}
