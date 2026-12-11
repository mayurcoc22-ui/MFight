import { Gamepad2, Maximize, Volume2, VolumeX } from 'lucide-react';
import { FIGHTER_LIST, STAGE_LIST } from '../game/roster';
import type { CareerStats, Difficulty, FighterId, GameMode, StageId } from '../game/types';
import { FighterPortrait } from './FighterPortrait';
import { PWAInstallButton } from './PWAInstallButton';

interface TitleOverlayProps {
  mode: GameMode;
  difficulty: Difficulty;
  p1Id: FighterId;
  p2Id: FighterId;
  stageId: StageId;
  muted: boolean;
  touchEnabled: boolean;
  stats: CareerStats;
  onModeChange: (mode: GameMode) => void;
  onDifficultyChange: (diff: Difficulty) => void;
  onP1Change: (id: FighterId) => void;
  onP2Change: (id: FighterId) => void;
  onStageChange: (id: StageId) => void;
  onToggleMute: () => void;
  onToggleTouch: () => void;
  onRequestFullscreen: () => void;
  onOpenLanLobby: () => void;
  onStartFight: () => void;
}

function StatTicks({ value, accent }: { value: number; accent: string }) {
  return (
    <div className="flex items-center gap-1" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <span
          key={n}
          className="h-1.5 w-3.5 rounded-[1px]"
          style={{
            backgroundColor: n <= value ? accent : 'rgba(245, 239, 230, 0.14)',
          }}
        />
      ))}
    </div>
  );
}

export function TitleOverlay({
  mode,
  difficulty,
  p1Id,
  p2Id,
  stageId,
  muted,
  touchEnabled,
  stats,
  onModeChange,
  onDifficultyChange,
  onP1Change,
  onP2Change,
  onStageChange,
  onToggleMute,
  onToggleTouch,
  onRequestFullscreen,
  onOpenLanLobby,
  onStartFight,
}: TitleOverlayProps) {
  const selectedP1 = FIGHTER_LIST.find((f) => f.id === p1Id) ?? FIGHTER_LIST[0];

  return (
    <div
      className="absolute inset-0 z-20 flex flex-col justify-between overflow-y-auto"
      style={{
        paddingLeft: 'max(0px, env(safe-area-inset-left))',
        paddingRight: 'max(0px, env(safe-area-inset-right))',
      }}
    >
      {/* Measured left-to-right scrim preserving calm negative space while keeping live sparring visible */}
      <div
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            'linear-gradient(95deg, rgba(10, 11, 16, 0.94) 0%, rgba(12, 13, 19, 0.78) 44%, rgba(12, 13, 19, 0.24) 76%, rgba(10, 11, 16, 0.56) 100%)',
        }}
      />

      {/* Top utility row: Career summary + Android PWA Install + Touch Pad + Sound */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2 px-4 sm:px-8 pt-3 sm:pt-5 short:px-5 short:pt-2 short:pb-0">
        <div className="flex items-center gap-2 sm:gap-3 text-[11px] sm:text-xs short:text-[11px] tracking-wide text-[#f5efe6]/70 font-mono-num">
          <span>Wins {stats.totalWins}</span>
          <span aria-hidden="true">·</span>
          <span>Best Streak {stats.bestStreak}</span>
          <span aria-hidden="true">·</span>
          <span>Top Combo {stats.highestCombo}</span>
          {stats.totalParries > 0 && (
            <>
              <span className="hidden sm:inline short:hidden" aria-hidden="true">
                ·
              </span>
              <span className="hidden sm:inline short:hidden">Parries {stats.totalParries}</span>
            </>
          )}
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 pointer-events-auto">
          <PWAInstallButton compact />

          <button
            type="button"
            onClick={onToggleTouch}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-2 short:py-1 short:px-2.5 text-xs short:text-[11px] font-medium border rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#e63946] ${
              touchEnabled
                ? 'bg-[#e63946]/20 border-[#e63946]/60 text-white'
                : 'bg-[#13151e]/85 border-[#f5efe6]/15 text-[#f5efe6]/75 hover:text-white'
            }`}
            aria-label={touchEnabled ? 'Disable touch controls' : 'Enable touch controls'}
          >
            <Gamepad2 className="w-3.5 h-3.5 shrink-0" />
            <span>{touchEnabled ? 'Touch Pad On' : 'Touch Pad'}</span>
          </button>

          <button
            type="button"
            onClick={onRequestFullscreen}
            className="flex items-center gap-1.5 px-2.5 py-2 short:py-1 short:px-2 text-xs font-medium text-[#f5efe6]/80 hover:text-white bg-[#13151e]/85 border border-[#f5efe6]/15 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0"
            aria-label="Enter fullscreen"
            title="Fullscreen"
          >
            <Maximize className="w-3.5 h-3.5 shrink-0" />
          </button>

          <button
            type="button"
            onClick={onToggleMute}
            className="flex items-center gap-1.5 px-2.5 sm:px-3 py-2 short:py-1 short:px-2.5 text-xs short:text-[11px] font-medium text-[#f5efe6]/85 hover:text-white bg-[#13151e]/85 border border-[#f5efe6]/15 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-[#e63946]"
            aria-label={muted ? 'Unmute audio' : 'Mute audio'}
          >
            {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{muted ? 'Audio Off' : 'Audio On'}</span>
          </button>
        </div>
      </div>

      {/* Main Content Area: Fits 100% cleanly on both 1440px desktop and 360px-tall Android phone landscape */}
      <div className="relative z-10 flex flex-1 items-center px-4 sm:px-8 lg:px-14 py-2 sm:py-4 short:px-5 short:py-1.5">
        <div className="w-full max-w-[540px] short:max-w-[520px] flex flex-col gap-3 sm:gap-5 short:gap-1.5 pointer-events-auto">
          {/* Bespoke Inline SVG Title Lockup */}
          <div>
            <svg
              viewBox="0 0 560 108"
              className="w-full max-w-[300px] sm:max-w-[460px] short:max-w-[220px] h-auto overflow-visible"
              role="img"
              aria-label="Ashen Blade"
            >
              <defs>
                <linearGradient id="bladeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#f5efe6" />
                  <stop offset="55%" stopColor="#ffffff" />
                  <stop offset="100%" stopColor="#e63946" />
                </linearGradient>
                <linearGradient id="slashAccent" x1="0%" y1="0%" x2="100%" y2="0%">
                  <stop offset="0%" stopColor="#e63946" stopOpacity="0" />
                  <stop offset="22%" stopColor="#e63946" stopOpacity="1" />
                  <stop offset="75%" stopColor="#f59e0b" stopOpacity="1" />
                  <stop offset="100%" stopColor="#ffffff" stopOpacity="0.95" />
                </linearGradient>
              </defs>
              <path
                d="M 4 72 Q 240 58 546 34 L 522 43 Q 235 65 16 77 Z"
                fill="url(#slashAccent)"
              />
              <text
                x="2"
                y="66"
                fill="url(#bladeGrad)"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontStyle="italic"
                fontSize="76"
                letterSpacing="4"
              >
                ASHEN BLADE
              </text>
              <rect x="4" y="86" width="10" height="10" fill="#e63946" />
              <text
                x="22"
                y="96"
                fill="#f5efe6"
                fillOpacity="0.72"
                fontFamily="Plus Jakarta Sans, sans-serif"
                fontWeight="600"
                fontSize="13"
                letterSpacing="3.4"
              >
                CRIMSON DUSK DUEL
              </text>
            </svg>
          </div>

          {/* Match Mode & Difficulty Row */}
          <div className="flex flex-wrap items-center gap-2 sm:gap-3 short:gap-2">
            <div className="flex items-center p-1 short:p-0.5 bg-[#141620] border border-[#f5efe6]/12 rounded">
              <button
                type="button"
                onClick={() => onModeChange('arcade')}
                className={`px-3 py-1.5 short:px-2.5 short:py-1 text-xs short:text-[11px] font-semibold rounded-[3px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === 'arcade'
                    ? 'bg-[#e63946] text-white'
                    : 'text-[#f5efe6]/70 hover:text-white'
                }`}
              >
                Arcade vs CPU
              </button>
              <button
                type="button"
                onClick={() => onModeChange('versus')}
                className={`px-3 py-1.5 short:px-2.5 short:py-1 text-xs short:text-[11px] font-semibold rounded-[3px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === 'versus'
                    ? 'bg-[#e63946] text-white'
                    : 'text-[#f5efe6]/70 hover:text-white'
                }`}
              >
                Local 2P
              </button>
              <button
                type="button"
                onClick={() => {
                  onModeChange('lan');
                  onOpenLanLobby();
                }}
                className={`px-3 py-1.5 short:px-2.5 short:py-1 text-xs short:text-[11px] font-semibold rounded-[3px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  mode === 'lan'
                    ? 'bg-[#e63946] text-white'
                    : 'text-[#fbbf24] hover:text-white'
                }`}
              >
                1v1 Wi-Fi / LAN
              </button>
            </div>

            {mode === 'arcade' && (
              <div className="flex items-center p-1 short:p-0.5 bg-[#141620] border border-[#f5efe6]/12 rounded">
                {(['normal', 'hard', 'brutal'] as Difficulty[]).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => onDifficultyChange(d)}
                    className={`px-2.5 sm:px-3 py-1.5 short:px-2 short:py-1 text-xs short:text-[11px] font-semibold capitalize rounded-[3px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                      difficulty === d
                        ? 'bg-[#f5efe6] text-[#0d0e14]'
                        : 'text-[#f5efe6]/65 hover:text-white'
                    }`}
                  >
                    {d}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Fighter Selection */}
          <div className="flex flex-col gap-2 short:gap-1">
            <div className="flex items-baseline justify-between text-xs short:text-[11px] text-[#f5efe6]/70">
              <span className="font-semibold text-[#f5efe6]">
                P1 · {selectedP1.name} ({selectedP1.archetype})
              </span>
              <span className="text-[#f5efe6]/60">
                {mode === 'arcade' ? 'CPU' : 'P2'}:{' '}
                <strong className="text-[#f5efe6] font-semibold">
                  {FIGHTER_LIST.find((f) => f.id === p2Id)?.name}
                </strong>
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2 sm:gap-2.5 short:gap-2">
              {FIGHTER_LIST.map((f) => {
                const isP1 = f.id === p1Id;
                const isP2 = f.id === p2Id;
                return (
                  <div
                    key={f.id}
                    className={`group relative flex flex-col bg-[#13151e] border rounded overflow-hidden transition-transform duration-150 ${
                      isP1
                        ? 'border-[#e63946] ring-1 ring-[#e63946]/50'
                        : isP2
                          ? 'border-[#f59e0b]/80'
                          : 'border-[#f5efe6]/12 hover:border-[#f5efe6]/30'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onP1Change(f.id)}
                      className="relative aspect-[16/10] sm:aspect-[4/3] short:aspect-auto short:h-[82px] w-full overflow-hidden text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-[#e63946]"
                      aria-label={`Select ${f.name} for Player 1`}
                    >
                      <FighterPortrait
                        src={f.portrait}
                        name={f.name}
                        accent={f.palette.accent}
                        className="w-full h-full transition-transform duration-200 group-hover:scale-105"
                      />
                      <div
                        className="absolute inset-0"
                        style={{
                          background:
                            'linear-gradient(to top, rgba(13,14,20,0.92) 8%, rgba(13,14,20,0.12) 60%, transparent 100%)',
                        }}
                      />
                      <div className="absolute top-1 left-1.5 flex items-center gap-1 text-[10px] sm:text-[11px] font-bold tracking-wider">
                        {isP1 && <span className="text-[#ff5964]">P1</span>}
                        {isP1 && isP2 && <span className="text-[#f5efe6]/50">/</span>}
                        {isP2 && (
                          <span className="text-[#fbbf24]">
                            {mode === 'arcade' ? 'CPU' : 'P2'}
                          </span>
                        )}
                      </div>
                      <div className="absolute bottom-1 left-2 right-1.5">
                        <div className="font-display text-base sm:text-lg short:text-base font-extrabold leading-none tracking-wide text-white">
                          {f.name}
                        </div>
                        <div className="hidden sm:block short:hidden text-[11px] text-[#f5efe6]/70 truncate">
                          {f.title}
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center justify-between px-1.5 sm:px-2 py-1 short:py-0.5 bg-[#0e1017] border-t border-[#f5efe6]/8">
                      <span className="text-[10px] sm:text-[11px] short:text-[10px] text-[#f5efe6]/55 truncate">
                        {f.specialName}
                      </span>
                      <button
                        type="button"
                        onClick={() => onP2Change(f.id)}
                        className={`text-[10px] sm:text-[11px] short:text-[10px] font-semibold px-1.5 py-0.5 rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                          isP2
                            ? 'text-[#fbbf24]'
                            : 'text-[#f5efe6]/55 hover:text-[#f5efe6]'
                        }`}
                      >
                        {isP2
                          ? mode === 'arcade'
                            ? 'CPU'
                            : 'P2'
                          : mode === 'arcade'
                            ? 'Set CPU'
                            : 'Set P2'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Selected P1 Compact Attribute Readout (hidden on short phone landscape to keep Start Fight visible) */}
            <div className="hidden sm:flex short:hidden flex-wrap items-center gap-x-6 gap-y-1 pt-0.5 text-xs text-[#f5efe6]/70">
              <div className="flex items-center gap-2">
                <span>Power</span>
                <StatTicks value={selectedP1.stats.power} accent={selectedP1.palette.accent} />
              </div>
              <div className="flex items-center gap-2">
                <span>Speed</span>
                <StatTicks value={selectedP1.stats.speed} accent={selectedP1.palette.accent} />
              </div>
              <div className="flex items-center gap-2">
                <span>Reach</span>
                <StatTicks value={selectedP1.stats.reach} accent={selectedP1.palette.accent} />
              </div>
            </div>
          </div>

          {/* Stage Selector + Primary Start CTA */}
          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 short:gap-2 pt-0.5 short:pt-0">
            <button
              type="button"
              onClick={mode === 'lan' ? onOpenLanLobby : onStartFight}
              className="px-7 sm:px-8 py-2.5 sm:py-3.5 short:px-6 short:py-1.5 bg-[#e63946] hover:bg-[#f24653] active:scale-[0.98] text-white font-display text-xl sm:text-2xl short:text-xl font-extrabold italic tracking-wider rounded transition-all duration-150 cursor-pointer whitespace-nowrap shrink-0 shadow-[0_8px_30px_rgba(230,57,70,0.35)] focus-visible:outline-2 focus-visible:outline-white"
            >
              {mode === 'lan' ? 'OPEN 1v1 LOBBY' : 'START FIGHT'}
            </button>

            <div className="flex items-center p-1 short:p-0.5 bg-[#141620] border border-[#f5efe6]/12 rounded">
              {STAGE_LIST.map((stage) => (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => onStageChange(stage.id)}
                  className={`px-2.5 sm:px-3 py-1.5 sm:py-2 short:px-2.5 short:py-1 text-xs short:text-[11px] font-medium rounded-[3px] transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                    stageId === stage.id
                      ? 'bg-[#262938] text-white'
                      : 'text-[#f5efe6]/60 hover:text-white'
                  }`}
                >
                  {stage.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Single flat control-hint line at bottom edge (hidden on compact phone landscape height) */}
      <div className="relative z-10 px-4 sm:px-8 pb-3 sm:pb-5 short:hidden flex flex-wrap items-center justify-between gap-2 text-[11px] sm:text-xs text-[#f5efe6]/65">
        <p className="truncate">
          {touchEnabled
            ? 'Left Stick Move/Jump · Parry Shield Tap · Light/Heavy Combos · Special · Dash · Super Art at 100%'
            : mode === 'arcade'
              ? 'A/D Move · W Jump · S Block/Parry · J Light · K Heavy · L Dash · I Special · U Super · O Throw · Esc Pause'
              : 'P1: WASD + J/K/L/I/U · P2: Arrows + / . , ; \' (or Numpad 1–5) · Esc Pause'}
        </p>
        <span className="hidden md:inline text-[#f5efe6]/50 whitespace-nowrap shrink-0">
          Press Enter or Space to start
        </span>
      </div>
    </div>
  );
}
