import { FIGHTER_ROSTER } from '../game/roster';
import type { FighterId, MatchSummary } from '../game/types';
import { FighterPortrait } from './FighterPortrait';

interface PauseModalProps {
  p1Id: FighterId;
  p2Id: FighterId;
  onResume: () => void;
  onRestart: () => void;
  onExitToTitle: () => void;
}

export function PauseModal({
  p1Id,
  p2Id,
  onResume,
  onRestart,
  onExitToTitle,
}: PauseModalProps) {
  const p1 = FIGHTER_ROSTER[p1Id];
  const p2 = FIGHTER_ROSTER[p2Id];

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090a0e]/82 p-4 short:p-2">
      <div className="w-full max-w-[600px] max-h-[94dvh] overflow-y-auto bg-[#13151e] border border-[#f5efe6]/18 rounded-md p-6 sm:p-8 short:p-4 shadow-2xl">
        <div className="flex items-baseline justify-between border-b border-[#f5efe6]/10 pb-4 short:pb-2">
          <h2 className="font-display text-4xl short:text-2xl font-extrabold italic tracking-wider text-white">
            MATCH PAUSED
          </h2>
          <span className="text-xs text-[#f5efe6]/55">Esc to resume</span>
        </div>

        {/* Concise Move & Mechanics Reference */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 short:gap-3 py-5 short:py-2.5 border-b border-[#f5efe6]/10 text-xs">
          <div className="flex flex-col gap-2">
            <div className="font-display text-base font-bold tracking-wide text-[#ff5964]">
              {p1.name} · {p1.title}
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>Light Chain</span>
              <span className="font-mono-num text-[#f5efe6]">J · J · J</span>
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>Heavy Strike</span>
              <span className="font-mono-num text-[#f5efe6]">K</span>
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>{p1.specialName}</span>
              <span className="font-mono-num text-[#f5efe6]">I</span>
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>{p1.antiAirName}</span>
              <span className="font-mono-num text-[#f5efe6]">W + I</span>
            </div>
            <div className="flex justify-between text-[#fbbf24]">
              <span>{p1.superName}</span>
              <span className="font-mono-num">U (100%)</span>
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <div className="font-display text-base font-bold tracking-wide text-[#fbbf24]">
              Combat Techniques ({p2.name} Facing)
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>Perfect Parry</span>
              <span className="font-mono-num text-[#f5efe6]">Tap S on Impact</span>
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>Dash / Dash-Cancel</span>
              <span className="font-mono-num text-[#f5efe6]">L or Double-Tap</span>
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>Guard-Break Throw</span>
              <span className="font-mono-num text-[#f5efe6]">O or J + K</span>
            </div>
            <div className="flex justify-between text-[#f5efe6]/80">
              <span>Air Combo</span>
              <span className="font-mono-num text-[#f5efe6]">W → J → K</span>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 short:gap-2 pt-5 short:pt-3">
          <button
            type="button"
            onClick={onExitToTitle}
            className="px-4 py-2.5 text-xs font-semibold text-[#f5efe6]/75 hover:text-white border border-[#f5efe6]/15 hover:border-[#f5efe6]/35 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Character Select
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="px-4 py-2.5 text-xs font-semibold text-[#f5efe6] bg-[#222534] hover:bg-[#2c3044] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Restart Match
          </button>
          <button
            type="button"
            onClick={onResume}
            className="px-6 py-2.5 text-xs font-bold text-white bg-[#e63946] hover:bg-[#f24653] rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            Resume Fight
          </button>
        </div>
      </div>
    </div>
  );
}

interface MatchOverModalProps {
  summary: MatchSummary;
  p1Id: FighterId;
  p2Id: FighterId;
  localSlot?: 0 | 1;
  rematchVoteCount?: number;
  hasVotedRematch?: boolean;
  onRematch: () => void;
  onReturnToTitle: () => void;
}

export function MatchOverModal({
  summary,
  p1Id,
  p2Id,
  localSlot = 0,
  rematchVoteCount = 0,
  hasVotedRematch = false,
  onRematch,
  onReturnToTitle,
}: MatchOverModalProps) {
  const winnerProfile = FIGHTER_ROSTER[summary.winnerSlot === 0 ? p1Id : p2Id];
  const localWon = summary.winnerSlot === localSlot;
  const heading =
    summary.mode === 'arcade' || summary.mode === 'lan'
      ? localWon
        ? 'VICTORY'
        : 'DEFEAT'
      : `PLAYER ${summary.winnerSlot + 1} WINS`;

  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center bg-[#090a0e]/84 p-4 short:p-2">
      <div className="w-full max-w-[560px] max-h-[94dvh] overflow-y-auto bg-[#13151e] border border-[#f5efe6]/20 rounded-md shadow-2xl">
        {/* Top Banner with Winner Portrait */}
        <div className="flex items-center gap-5 short:gap-3 p-6 short:p-3.5 bg-[#0f1119] border-b border-[#f5efe6]/10">
          <div
            className="w-20 h-20 short:w-14 short:h-14 shrink-0 border-2 overflow-hidden"
            style={{ borderColor: winnerProfile.palette.accent }}
          >
            <FighterPortrait
              src={winnerProfile.portrait}
              name={winnerProfile.name}
              accent={winnerProfile.palette.accent}
              className="w-full h-full"
            />
          </div>
          <div className="flex flex-col">
            <span
              className="font-display text-5xl short:text-3xl font-extrabold italic leading-none tracking-wider"
              style={{ color: localWon || summary.mode === 'versus' ? '#fbbf24' : '#e63946' }}
            >
              {heading}
            </span>
            <span className="text-sm short:text-xs text-[#f5efe6]/75 mt-1">
              {winnerProfile.name} · {winnerProfile.title} · Rounds{' '}
              <strong className="font-mono-num text-white">
                {summary.p1Wins} – {summary.p2Wins}
              </strong>
            </span>
          </div>
        </div>

        {/* Clean Tabular Match Breakdown */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 short:gap-2.5 p-6 short:p-3.5 border-b border-[#f5efe6]/10">
          <div>
            <div className="text-[11px] text-[#f5efe6]/55">P1 Max Combo</div>
            <div className="font-display font-mono-num text-2xl font-bold text-white mt-0.5">
              {summary.p1MaxCombo} Hits
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#f5efe6]/55">Perfect Parries</div>
            <div className="font-display font-mono-num text-2xl font-bold text-[#fbbf24] mt-0.5">
              {summary.p1Parries + summary.p2Parries}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#f5efe6]/55">Damage Dealt</div>
            <div className="font-display font-mono-num text-2xl font-bold text-white mt-0.5">
              {summary.p1Damage}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-[#f5efe6]/55">Match Time</div>
            <div className="font-display font-mono-num text-2xl font-bold text-white mt-0.5">
              {Math.max(1, Math.round(summary.durationSec))}s
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-4">
          <span className="text-xs text-[#f5efe6]/50">
            {summary.mode === 'lan'
              ? hasVotedRematch
                ? 'Waiting for opponent to accept rematch...'
                : 'Both players tap Rematch to fight again'
              : 'Enter or Space for instant rematch'}
          </span>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={onReturnToTitle}
              className="px-4 py-2.5 text-xs font-semibold text-[#f5efe6]/80 hover:text-white border border-[#f5efe6]/15 hover:border-[#f5efe6]/35 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {summary.mode === 'lan' ? 'Room Lobby' : 'Character Select'}
            </button>
            <button
              type="button"
              disabled={summary.mode === 'lan' && hasVotedRematch}
              onClick={onRematch}
              className="px-6 py-2.5 text-xs font-bold text-white bg-[#e63946] hover:bg-[#f24653] disabled:opacity-60 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {summary.mode === 'lan'
                ? hasVotedRematch
                  ? `Rematch (${rematchVoteCount}/2)`
                  : `Rematch${rematchVoteCount > 0 ? ` (${rematchVoteCount}/2)` : ''}`
                : 'Rematch'}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
