import React, { useCallback, useEffect, useRef, useState } from 'react';
import type { InputActionState } from '../game/types';

interface TouchControlsProps {
  spiritMeter: number;
  fighterAccent: string;
  onStickChange: (dirs: { left: boolean; right: boolean; up: boolean; down: boolean }) => void;
  onActionChange: (action: keyof InputActionState, active: boolean) => void;
}

function hapticPulse(ms: number) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(ms);
    }
  } catch {
    // Ignore unsupported browsers
  }
}

interface ActionButtonConfig {
  action: keyof InputActionState;
  label: string;
  sizeClass: string;
  posClass: string;
  ringColor: string;
  fillTop: string;
  fillBottom: string;
  hapticMs: number;
  icon: React.ReactNode;
}

function ArcadeActionButton({
  config,
  pressed,
  disabled = false,
  badgeProgress,
  glowing = false,
  onPressChange,
}: {
  config: ActionButtonConfig;
  pressed: boolean;
  disabled?: boolean;
  badgeProgress?: number;
  glowing?: boolean;
  onPressChange: (action: keyof InputActionState, active: boolean) => void;
}) {
  const activePointerRef = useRef<number | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (disabled) return;
    activePointerRef.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
    hapticPulse(config.hapticMs);
    onPressChange(config.action, true);
  };

  const release = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (activePointerRef.current !== null && e.pointerId !== activePointerRef.current) return;
    activePointerRef.current = null;
    onPressChange(config.action, false);
  };

  const circumference = 2 * Math.PI * 29;
  const dashOffset =
    badgeProgress !== undefined
      ? circumference * (1 - Math.max(0, Math.min(100, badgeProgress)) / 100)
      : 0;

  return (
    <button
      type="button"
      onPointerDown={handlePointerDown}
      onPointerUp={release}
      onPointerCancel={release}
      onLostPointerCapture={release}
      onContextMenu={(e) => e.preventDefault()}
      aria-label={config.label}
      className={`touch-none select-none pointer-events-auto absolute flex flex-col items-center justify-center rounded-full transition-transform duration-75 cursor-pointer ${
        config.sizeClass
      } ${config.posClass} ${pressed ? 'scale-90' : 'scale-100'} ${
        disabled ? 'opacity-55' : 'opacity-95'
      }`}
      style={{
        background: `radial-gradient(circle at 35% 28%, ${config.fillTop}, ${config.fillBottom} 76%)`,
        boxShadow: pressed
          ? `0 0 0 2px ${config.ringColor}, inset 0 4px 12px rgba(0,0,0,0.85)`
          : glowing
            ? `0 0 22px ${config.ringColor}99, 0 6px 18px rgba(0,0,0,0.78), inset 0 1px 1px rgba(255,255,255,0.35)`
            : `0 6px 16px rgba(0,0,0,0.72), inset 0 1px 1px rgba(255,255,255,0.22)`,
      }}
    >
      {/* Sculpted Beveled Metallic Ring SVG */}
      <svg
        viewBox="0 0 64 64"
        className="absolute inset-0 w-full h-full pointer-events-none"
        aria-hidden="true"
      >
        <circle
          cx="32"
          cy="32"
          r="30.5"
          fill="none"
          stroke="rgba(10, 11, 16, 0.85)"
          strokeWidth="2.5"
        />
        <circle
          cx="32"
          cy="32"
          r="29"
          fill="none"
          stroke={badgeProgress !== undefined ? 'rgba(245, 239, 230, 0.16)' : config.ringColor}
          strokeOpacity={pressed ? 1 : 0.72}
          strokeWidth="2"
        />
        {badgeProgress !== undefined && (
          <circle
            cx="32"
            cy="32"
            r="29"
            fill="none"
            stroke={glowing ? '#fbbf24' : '#38bdf8'}
            strokeWidth="3.2"
            strokeLinecap="round"
            strokeDasharray={circumference}
            strokeDashoffset={dashOffset}
            transform="rotate(-90 32 32)"
          />
        )}
        {/* Inner engraved reticle notch */}
        <circle
          cx="32"
          cy="32"
          r="24.5"
          fill="none"
          stroke="rgba(255, 255, 255, 0.1)"
          strokeWidth="1"
          strokeDasharray="4 6"
        />
      </svg>

      {/* Glyph + Crisp Short Label */}
      <span className="relative z-10 flex items-center justify-center text-white drop-shadow-[0_1px_4px_rgba(0,0,0,0.9)]">
        {config.icon}
      </span>
      <span
        className={`relative z-10 font-display text-[10px] sm:text-[11px] font-extrabold tracking-wider leading-none mt-0.5 drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] ${
          glowing ? 'text-[#fef08a]' : 'text-[#f5efe6]/90'
        }`}
      >
        {config.label}
      </span>
    </button>
  );
}

export function TouchControls({
  spiritMeter,
  fighterAccent,
  onStickChange,
  onActionChange,
}: TouchControlsProps) {
  const stickRef = useRef<HTMLDivElement | null>(null);
  const stickPointerId = useRef<number | null>(null);
  const [knob, setKnob] = useState({ x: 0, y: 0 });
  const [stickDirs, setStickDirs] = useState({
    left: false,
    right: false,
    up: false,
    down: false,
  });
  const [pressedMap, setPressedMap] = useState<Partial<Record<keyof InputActionState, boolean>>>(
    {}
  );

  // Clean up any held virtual inputs on unmount
  useEffect(() => {
    return () => {
      onStickChange({ left: false, right: false, up: false, down: false });
      const actions: (keyof InputActionState)[] = [
        'light',
        'heavy',
        'special',
        'dash',
        'throwBtn',
        'superArt',
        'block',
      ];
      actions.forEach((a) => onActionChange(a, false));
    };
  }, [onActionChange, onStickChange]);

  const updateStickFromPoint = useCallback(
    (clientX: number, clientY: number) => {
      const el = stickRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width * 0.5;
      const cy = rect.top + rect.height * 0.5;
      const maxR = rect.width * 0.36;

      const rawDx = clientX - cx;
      const rawDy = clientY - cy;
      const dist = Math.hypot(rawDx, rawDy);
      const clampedDist = Math.min(dist, maxR);
      const angle = Math.atan2(rawDy, rawDx);

      const kx = dist > 0 ? Math.cos(angle) * clampedDist : 0;
      const ky = dist > 0 ? Math.sin(angle) * clampedDist : 0;
      setKnob({ x: kx, y: ky });

      const deadzone = rect.width * 0.13;
      const nextDirs = {
        left: rawDx < -deadzone,
        right: rawDx > deadzone,
        up: rawDy < -rect.height * 0.2,
        down: rawDy > rect.height * 0.22,
      };

      setStickDirs((prev) => {
        if (
          prev.left === nextDirs.left &&
          prev.right === nextDirs.right &&
          prev.up === nextDirs.up &&
          prev.down === nextDirs.down
        ) {
          return prev;
        }
        onStickChange(nextDirs);
        return nextDirs;
      });
    },
    [onStickChange]
  );

  const handleStickDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    stickPointerId.current = e.pointerId;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Ignore capture errors
    }
    hapticPulse(8);
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== e.pointerId) return;
    e.preventDefault();
    updateStickFromPoint(e.clientX, e.clientY);
  };

  const handleStickUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== null && stickPointerId.current !== e.pointerId) return;
    stickPointerId.current = null;
    setKnob({ x: 0, y: 0 });
    const neutral = { left: false, right: false, up: false, down: false };
    setStickDirs(neutral);
    onStickChange(neutral);
  };

  const handleActionPress = useCallback(
    (action: keyof InputActionState, active: boolean) => {
      setPressedMap((prev) => (prev[action] === active ? prev : { ...prev, [action]: active }));
      onActionChange(action, active);
    },
    [onActionChange]
  );

  const superReady = spiritMeter >= 100;

  const parryConfig: ActionButtonConfig = {
    action: 'block',
    label: 'PARRY',
    sizeClass: 'w-14 h-14',
    posClass: 'left-[138px] bottom-[88px]',
    ringColor: '#60a5fa',
    fillTop: '#1e3a5f',
    fillBottom: '#0d1526',
    hapticMs: 14,
    icon: (
      <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.1">
        <path d="M12 3 L19 6 V11.5 C19 16 15.8 19.6 12 21 C8.2 19.6 5 16 5 11.5 V6 L12 3 Z" />
        <path d="M12 7 V16" strokeOpacity="0.65" />
      </svg>
    ),
  };

  const rightButtons: ActionButtonConfig[] = [
    {
      action: 'light',
      label: 'LIGHT',
      sizeClass: 'w-[72px] h-[72px]',
      posClass: 'right-[64px] bottom-[6px]',
      ringColor: '#ff5964',
      fillTop: '#4a1720',
      fillBottom: '#160a0e',
      hapticMs: 10,
      icon: (
        <svg viewBox="0 0 24 24" className="w-6 h-6" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M4 20 L19 5" strokeLinecap="round" />
          <path d="M14 5 H19 V10" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M7 13 L11 17" strokeLinecap="round" />
        </svg>
      ),
    },
    {
      action: 'heavy',
      label: 'HEAVY',
      sizeClass: 'w-[62px] h-[62px]',
      posClass: 'right-[2px] bottom-[62px]',
      ringColor: '#f97316',
      fillTop: '#52220d',
      fillBottom: '#1a0c08',
      hapticMs: 18,
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M4 19 L18 5" strokeLinecap="round" />
          <path d="M20 19 L6 5" strokeLinecap="round" />
          <circle cx="12" cy="12" r="2.2" fill="currentColor" />
        </svg>
      ),
    },
    {
      action: 'special',
      label: 'SPECIAL',
      sizeClass: 'w-[58px] h-[58px]',
      posClass: 'right-[124px] bottom-[72px]',
      ringColor: fighterAccent,
      fillTop: '#262344',
      fillBottom: '#100f1e',
      hapticMs: 16,
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.1">
          <path d="M13 3 L5 13 H12 L11 21 L19 11 H12 L13 3 Z" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      action: 'dash',
      label: 'DASH',
      sizeClass: 'w-[54px] h-[54px]',
      posClass: 'right-[146px] bottom-[8px]',
      ringColor: '#94a3b8',
      fillTop: '#262d3d',
      fillBottom: '#0f121a',
      hapticMs: 10,
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.3">
          <path d="M5 7 L11 12 L5 17" strokeLinecap="round" strokeLinejoin="round" />
          <path d="M12 7 L18 12 L12 17" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      ),
    },
    {
      action: 'throwBtn',
      label: 'THROW',
      sizeClass: 'w-[48px] h-[48px]',
      posClass: 'right-[6px] bottom-[134px]',
      ringColor: '#d97706',
      fillTop: '#3a2713',
      fillBottom: '#16100a',
      hapticMs: 14,
      icon: (
        <svg viewBox="0 0 24 24" className="w-4 h-4" fill="none" stroke="currentColor" strokeWidth="2.2">
          <path d="M6 15 C6 9 10 6 15 6 H18" strokeLinecap="round" />
          <path d="M15 3 L19 6 L15 9" strokeLinecap="round" strokeLinejoin="round" />
          <circle cx="8" cy="17" r="2.2" />
        </svg>
      ),
    },
    {
      action: 'superArt',
      label: superReady ? 'SUPER!' : `${spiritMeter}%`,
      sizeClass: 'w-[62px] h-[62px]',
      posClass: 'right-[66px] bottom-[126px]',
      ringColor: superReady ? '#fbbf24' : '#38bdf8',
      fillTop: superReady ? '#7c3f08' : '#161b29',
      fillBottom: superReady ? '#291105' : '#0b0d14',
      hapticMs: 28,
      icon: (
        <svg viewBox="0 0 24 24" className="w-5 h-5" fill="none" stroke="currentColor" strokeWidth="2.1">
          <path
            d="M12 2 L14.6 8.6 L21.5 9.2 L16.2 13.7 L17.9 20.5 L12 16.8 L6.1 20.5 L7.8 13.7 L2.5 9.2 L9.4 8.6 Z"
            fill={superReady ? '#fbbf24' : 'none'}
            strokeLinejoin="round"
          />
        </svg>
      ),
    },
  ];

  return (
    <div
      className="absolute inset-0 z-25 pointer-events-none select-none"
      style={{
        paddingLeft: 'max(14px, env(safe-area-inset-left))',
        paddingRight: 'max(14px, env(safe-area-inset-right))',
        paddingBottom: 'max(12px, env(safe-area-inset-bottom))',
      }}
    >
      {/* LEFT THUMB ZONE: Octagonal-Gate Arcade Fightstick + Dedicated Parry Trigger */}
      <div className="absolute left-3 sm:left-5 bottom-3 sm:bottom-5 short:left-3 short:bottom-2 short:scale-[0.86] short:origin-bottom-left w-[210px] h-[160px] pointer-events-none">
        <div
          ref={stickRef}
          onPointerDown={handleStickDown}
          onPointerMove={handleStickMove}
          onPointerUp={handleStickUp}
          onPointerCancel={handleStickUp}
          onLostPointerCapture={handleStickUp}
          onContextMenu={(e) => e.preventDefault()}
          role="application"
          aria-label="Movement arcade stick"
          className="touch-none pointer-events-auto absolute left-0 bottom-0 w-[134px] h-[134px] rounded-full flex items-center justify-center cursor-pointer"
          style={{
            background:
              'radial-gradient(circle at 50% 50%, rgba(24, 26, 38, 0.72) 0%, rgba(11, 12, 18, 0.86) 76%, rgba(8, 9, 14, 0.92) 100%)',
            boxShadow: '0 8px 24px rgba(0,0,0,0.68), inset 0 1px 2px rgba(255,255,255,0.14)',
          }}
        >
          {/* Octagonal Fightstick Gate & Directional Chevrons */}
          <svg
            viewBox="0 0 134 134"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
            {/* Outer beveled bezel */}
            <circle
              cx="67"
              cy="67"
              r="64"
              fill="none"
              stroke="rgba(245, 239, 230, 0.22)"
              strokeWidth="2"
            />
            {/* Inner Japanese octagonal restrictor gate */}
            <polygon
              points="47,18 87,18 116,47 116,87 87,116 47,116 18,87 18,47"
              fill="none"
              stroke="rgba(245, 239, 230, 0.14)"
              strokeWidth="1.5"
            />
            {/* Up / Jump arrow */}
            <path
              d="M61 24 L67 16 L73 24"
              fill="none"
              stroke={stickDirs.up ? '#fbbf24' : 'rgba(245, 239, 230, 0.35)'}
              strokeWidth={stickDirs.up ? '3' : '2'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Down / Guard arrow */}
            <path
              d="M61 110 L67 118 L73 110"
              fill="none"
              stroke={stickDirs.down ? '#60a5fa' : 'rgba(245, 239, 230, 0.35)'}
              strokeWidth={stickDirs.down ? '3' : '2'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Left arrow */}
            <path
              d="M24 61 L16 67 L24 73"
              fill="none"
              stroke={stickDirs.left ? '#ff5964' : 'rgba(245, 239, 230, 0.35)'}
              strokeWidth={stickDirs.left ? '3' : '2'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            {/* Right arrow */}
            <path
              d="M110 61 L118 67 L110 73"
              fill="none"
              stroke={stickDirs.right ? '#ff5964' : 'rgba(245, 239, 230, 0.35)'}
              strokeWidth={stickDirs.right ? '3' : '2'}
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          </svg>

          {/* Sculpted Tactile Thumb Nub */}
          <div
            className="w-[52px] h-[52px] rounded-full pointer-events-none flex items-center justify-center"
            style={{
              transform: `translate3d(${knob.x}px, ${knob.y}px, 0)`,
              background:
                'radial-gradient(circle at 35% 30%, #4b5068 0%, #1c1e2a 58%, #0e1017 100%)',
              border: `2px solid ${
                stickDirs.up
                  ? '#fbbf24'
                  : stickDirs.down
                    ? '#60a5fa'
                    : stickDirs.left || stickDirs.right
                      ? '#ff5964'
                      : 'rgba(245, 239, 230, 0.4)'
              }`,
              boxShadow: '0 6px 14px rgba(0,0,0,0.82), inset 0 2px 4px rgba(255,255,255,0.22)',
            }}
          >
            <div
              className="w-3.5 h-3.5 rounded-full"
              style={{
                backgroundColor:
                  stickDirs.left || stickDirs.right || stickDirs.up || stickDirs.down
                    ? '#ff5964'
                    : 'rgba(245, 239, 230, 0.28)',
              }}
            />
          </div>
        </div>

        {/* Dedicated Left-Hand Tap-Parry / Block Trigger */}
        <ArcadeActionButton
          config={parryConfig}
          pressed={Boolean(pressedMap.block)}
          onPressChange={handleActionPress}
        />
      </div>

      {/* RIGHT THUMB ZONE: Sculpted Radial Arcade Combat Cluster */}
      <div className="absolute right-3 sm:right-5 bottom-3 sm:bottom-5 short:right-3 short:bottom-2 short:scale-[0.86] short:origin-bottom-right w-[212px] h-[196px] pointer-events-none">
        {rightButtons.map((btn) => (
          <ArcadeActionButton
            key={btn.action}
            config={btn}
            pressed={Boolean(pressedMap[btn.action])}
            disabled={btn.action === 'superArt' && !superReady}
            badgeProgress={btn.action === 'superArt' ? spiritMeter : undefined}
            glowing={btn.action === 'superArt' && superReady}
            onPressChange={handleActionPress}
          />
        ))}
      </div>
    </div>
  );
}
