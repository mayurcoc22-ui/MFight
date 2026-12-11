import type { CareerStats } from './types';

const STORAGE_KEY = 'ashen_blade_career_v1';

const DEFAULT_STATS: CareerStats = {
  totalWins: 0,
  currentStreak: 0,
  bestStreak: 0,
  highestCombo: 0,
  totalParries: 0,
  fastestWinSec: null,
};

export function loadCareerStats(): CareerStats {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATS };
    const parsed = JSON.parse(raw) as Partial<CareerStats>;
    return {
      totalWins: typeof parsed.totalWins === 'number' ? parsed.totalWins : 0,
      currentStreak: typeof parsed.currentStreak === 'number' ? parsed.currentStreak : 0,
      bestStreak: typeof parsed.bestStreak === 'number' ? parsed.bestStreak : 0,
      highestCombo: typeof parsed.highestCombo === 'number' ? parsed.highestCombo : 0,
      totalParries: typeof parsed.totalParries === 'number' ? parsed.totalParries : 0,
      fastestWinSec: typeof parsed.fastestWinSec === 'number' ? parsed.fastestWinSec : null,
    };
  } catch {
    return { ...DEFAULT_STATS };
  }
}

export function recordMatchResult(params: {
  p1Won: boolean;
  p1MaxCombo: number;
  p1Parries: number;
  durationSec: number;
  isArcade: boolean;
}): CareerStats {
  const prev = loadCareerStats();
  const next: CareerStats = {
    totalWins: prev.totalWins + (params.p1Won && params.isArcade ? 1 : 0),
    currentStreak: params.isArcade ? (params.p1Won ? prev.currentStreak + 1 : 0) : prev.currentStreak,
    bestStreak: prev.bestStreak,
    highestCombo: Math.max(prev.highestCombo, params.p1MaxCombo),
    totalParries: prev.totalParries + params.p1Parries,
    fastestWinSec: prev.fastestWinSec,
  };

  if (next.currentStreak > next.bestStreak) {
    next.bestStreak = next.currentStreak;
  }

  if (params.p1Won && params.isArcade) {
    if (next.fastestWinSec === null || params.durationSec < next.fastestWinSec) {
      next.fastestWinSec = Math.max(1, Math.round(params.durationSec));
    }
  }

  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota issues
  }
  return next;
}
