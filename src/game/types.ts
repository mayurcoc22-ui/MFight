export type FighterId = 'ren' | 'kaede' | 'tetsuo';
export type StageId = 'temple' | 'bridge';
export type GameMode = 'arcade' | 'versus' | 'lan';
export type Difficulty = 'normal' | 'hard' | 'brutal';
export type AppScreen = 'TITLE' | 'PLAYING' | 'PAUSED' | 'MATCH_OVER';

export type MatchPhase =
  | 'ATTRACT'
  | 'ROUND_INTRO'
  | 'FIGHTING'
  | 'ROUND_END'
  | 'MATCH_END';

export type FighterState =
  | 'idle'
  | 'walk'
  | 'block'
  | 'jump'
  | 'dash'
  | 'attack'
  | 'hitstun'
  | 'blockstun'
  | 'knockdown'
  | 'wakeup'
  | 'ko'
  | 'victory';

export type MoveId =
  | 'light1'
  | 'light2'
  | 'light3'
  | 'heavy'
  | 'airLight'
  | 'airHeavy'
  | 'special'
  | 'antiAir'
  | 'throw'
  | 'super';

export type HitWeight = 'light' | 'medium' | 'heavy' | 'super';

export interface HitboxSpec {
  offsetX: number;
  offsetY: number;
  width: number;
  height: number;
}

export interface MoveSpec {
  id: MoveId;
  name: string;
  startup: number; // seconds
  active: number; // seconds
  recovery: number; // seconds
  damage: number;
  chipDamage: number;
  hitstun: number;
  blockstun: number;
  knockbackX: number;
  knockbackY: number;
  hitstop: number;
  weight: HitWeight;
  hitbox: HitboxSpec;
  lungeX: number;
  lungeY?: number;
  meterGain: number;
  meterCost?: number;
  guardDamage: number;
  cancelInto?: MoveId[];
  knockdown?: boolean;
  unblockable?: boolean;
  isProjectile?: boolean;
  projectileSpeed?: number;
  projectileColor?: string;
  superArmor?: boolean;
  teleportBehind?: boolean;
  multiHitCount?: number;
  slashArc?: {
    radius: number;
    startAngle: number;
    endAngle: number;
    color: string;
    width: number;
  };
}

export interface FighterPalette {
  primary: string;
  secondary: string;
  accent: string;
  skin: string;
  hair: string;
  cloth: string;
  blade: string;
  glow: string;
}

export interface FighterProfile {
  id: FighterId;
  name: string;
  title: string;
  archetype: string;
  portrait: string;
  maxHp: number;
  walkSpeed: number;
  dashSpeed: number;
  dashDuration: number;
  jumpVelocity: number;
  maxAirJumps: number;
  width: number;
  height: number;
  weight: number;
  stats: {
    power: number; // 1-5
    speed: number; // 1-5
    reach: number; // 1-5
  };
  palette: FighterPalette;
  specialName: string;
  antiAirName: string;
  superName: string;
  moves: Record<MoveId, MoveSpec>;
}

export interface StageConfig {
  id: StageId;
  name: string;
  subtitle: string;
  backgroundUrl: string;
  floorY: number;
  skyTop: string;
  skyBottom: string;
  floorColor: string;
  floorLineColor: string;
  ambientType: 'embers' | 'rain';
  lightingTint: string;
}

export interface ClothNode {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

export interface Afterimage {
  slot: 0 | 1;
  x: number;
  y: number;
  facing: 1 | -1;
  state: FighterState;
  moveId: MoveId | null;
  moveTime: number;
  alpha: number;
  color: string;
  scaleX: number;
  scaleY: number;
}

export interface SlashTrailPoint {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  width: number;
  color: string;
}

export interface FighterRuntime {
  slot: 0 | 1;
  profile: FighterProfile;
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  displayHp: number; // trailing delayed damage bar
  meter: number; // 0..100
  guardMeter: number; // 0..100 (100 = guard crush!)
  state: FighterState;
  stateTime: number;
  grounded: boolean;
  airJumpsLeft: number;

  // Combat / Attack state
  currentMove: MoveId | null;
  moveTime: number;
  moveHitIds: number; // count of hits landed in current move
  nextMultiHitAt: number;
  hitstunTime: number;
  blockstunTime: number;
  invulnTime: number;
  hitFlashTime: number;
  parryWindow: number; // active just-parry window
  parryCooldown: number;
  dashCooldown: number;
  dashDir: 1 | -1;
  canDashCancel: boolean;

  // Squash & Stretch + Juice
  scaleX: number;
  scaleY: number;
  animPhase: number;
  cloth: ClothNode[];
  weaponTrail: SlashTrailPoint[];

  // Combo & Match Stats
  comboHits: number;
  comboDamage: number;
  comboTimer: number;
  roundWins: number;
  maxCombo: number;
  parriesLanded: number;
  totalDamageDealt: number;
}

export interface Projectile {
  id: number;
  ownerSlot: 0 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  damage: number;
  chipDamage: number;
  hitstun: number;
  blockstun: number;
  knockbackX: number;
  knockbackY: number;
  color: string;
  glow: string;
  life: number;
  maxLife: number;
  kind: 'crescent' | 'kunai' | 'shockwave';
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  gravity: number;
  kind: 'spark' | 'dust' | 'slash' | 'ring' | 'ember' | 'rain' | 'leaf';
  angle?: number;
  length?: number;
}

export interface Callout {
  id: number;
  text: string;
  subtext?: string;
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}

export interface InputActionState {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  block: boolean;
  light: boolean;
  heavy: boolean;
  dash: boolean;
  special: boolean;
  superArt: boolean;
  throwBtn: boolean;
}

export interface BufferedInput {
  action: keyof InputActionState;
  timestamp: number;
}

export interface HudFighterSnapshot {
  id: FighterId;
  name: string;
  title: string;
  portrait: string;
  hp: number;
  displayHp: number;
  maxHp: number;
  meter: number;
  guardMeter: number;
  roundWins: number;
  comboHits: number;
  comboDamage: number;
  accent: string;
  superName: string;
  maxCombo: number;
  parriesLanded: number;
  totalDamageDealt: number;
}

export interface HudSnapshot {
  phase: MatchPhase;
  roundNumber: number;
  timer: number;
  announcement: string | null;
  announcementSub: string | null;
  superFlash: {
    active: boolean;
    slot: 0 | 1;
    fighterName: string;
    moveName: string;
    portrait: string;
    accent: string;
  } | null;
  winnerSlot: 0 | 1 | null;
  isPerfectRound: boolean;
  fighters: [HudFighterSnapshot, HudFighterSnapshot];
}

export interface MatchSummary {
  winnerSlot: 0 | 1;
  winnerName: string;
  p1Wins: number;
  p2Wins: number;
  p1MaxCombo: number;
  p1Parries: number;
  p1Damage: number;
  p2MaxCombo: number;
  p2Parries: number;
  durationSec: number;
  mode: GameMode;
  difficulty: Difficulty;
}

export interface CareerStats {
  totalWins: number;
  currentStreak: number;
  bestStreak: number;
  highestCombo: number;
  totalParries: number;
  fastestWinSec: number | null;
}
