import { FighterAiController } from './ai';
import { soundEngine } from './audio';
import { InputManager } from './input';
import type { NetFxEvent, NetStateSync } from './net';
import { CameraState, FightingRenderer, WORLD_HEIGHT, WORLD_WIDTH } from './renderer';
import { FIGHTER_ROSTER, STAGE_CONFIGS } from './roster';
import type {
  Afterimage,
  Callout,
  ClothNode,
  Difficulty,
  FighterId,
  FighterRuntime,
  GameMode,
  HudSnapshot,
  InputActionState,
  MatchPhase,
  MatchSummary,
  MoveId,
  Particle,
  Projectile,
  StageConfig,
  StageId,
} from './types';

const GRAVITY = 2250;
const ARENA_LEFT = 76;
const ARENA_RIGHT = WORLD_WIDTH - 76;
const ROUND_TIME_SEC = 99;
const ROUNDS_TO_WIN = 2;

export interface MatchConfig {
  mode: GameMode;
  difficulty: Difficulty;
  p1Id: FighterId;
  p2Id: FighterId;
  stageId: StageId;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onMatchOver: (summary: MatchSummary) => void;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number
): boolean {
  return ax < bx + bw && ax + aw > bx && ay < by + bh && ay + ah > by;
}

export class FightingEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private renderer = new FightingRenderer();
  private input = new InputManager();
  private aiControllers: [FighterAiController, FighterAiController] = [
    new FighterAiController(),
    new FighterAiController(),
  ];
  private callbacks: EngineCallbacks;

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsedTime = 0;
  private paused = false;

  private config: MatchConfig = {
    mode: 'arcade',
    difficulty: 'hard',
    p1Id: 'ren',
    p2Id: 'kaede',
    stageId: 'temple',
  };

  private stage: StageConfig = STAGE_CONFIGS.temple;
  private phase: MatchPhase = 'ATTRACT';
  private phaseTimer = 0;
  private roundNumber = 1;
  private roundTimer = ROUND_TIME_SEC;
  private matchDuration = 0;
  private announcement: string | null = null;
  private announcementSub: string | null = null;
  private winnerSlot: 0 | 1 | null = null;
  private isPerfectRound = false;
  private firstStrikeAwarded = false;

  private fighters!: [FighterRuntime, FighterRuntime];
  private projectiles: Projectile[] = [];
  private particles: Particle[] = [];
  private afterimages: Afterimage[] = [];
  private callouts: Callout[] = [];
  private nextId = 1;

  // Juice & Timing
  private hitstopTimer = 0;
  private slowMoTimer = 0;
  private superFlashTimer = 0;
  private superFlashSlot: 0 | 1 | null = null;
  private superFlashMoveName = '';
  private shakeTrauma = 0;
  private ambientSpawnAcc = 0;
  private hudEmitAcc = 0;

  private camera: CameraState = {
    x: WORLD_WIDTH * 0.5,
    y: WORLD_HEIGHT * 0.5,
    zoom: 1.05,
    shakeX: 0,
    shakeY: 0,
    flashAlpha: 0,
    flashColor: '#ffffff',
  };

  private resizeObserver: ResizeObserver | null = null;

  // Real-time 1v1 Multiplayer State
  private netRole: 'offline' | 'host' | 'guest' = 'offline';
  private netSyncAcc = 0;
  private guestInputAcc = 0;
  private lastGuestHeldKey = '';
  private remoteHeld: InputActionState = {
    left: false,
    right: false,
    up: false,
    down: false,
    block: false,
    light: false,
    heavy: false,
    dash: false,
    special: false,
    superArt: false,
    throwBtn: false,
  };
  private remotePressed: Partial<Record<keyof InputActionState, boolean>> = {};
  private netHandlers: {
    onHostState?: (state: NetStateSync) => void;
    onHostFx?: (event: NetFxEvent) => void;
    onGuestInput?: (
      held: InputActionState,
      pressed: Partial<Record<keyof InputActionState, boolean>>
    ) => void;
  } = {};

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = ctx;
    this.callbacks = callbacks;

    this.initAttractMode();
  }

  public start(): void {
    this.input.attach();
    this.handleResize();
    this.resizeObserver = new ResizeObserver(() => this.handleResize());
    if (this.canvas.parentElement) {
      this.resizeObserver.observe(this.canvas.parentElement);
    }
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  public destroy(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.detach();
    if (this.resizeObserver) {
      this.resizeObserver.disconnect();
      this.resizeObserver = null;
    }
  }

  public handleResize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(320, parent.clientWidth);
    const h = Math.max(240, parent.clientHeight);
    if (this.canvas.width !== Math.floor(w * dpr) || this.canvas.height !== Math.floor(h * dpr)) {
      this.canvas.width = Math.floor(w * dpr);
      this.canvas.height = Math.floor(h * dpr);
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.input.clearAll();
    } else {
      this.lastTime = performance.now();
    }
  }

  public setVirtualAction(slot: 0 | 1, action: keyof InputActionState, active: boolean): void {
    this.input.setVirtualAction(slot, action, active);
  }

  public setVirtualStick(
    slot: 0 | 1,
    dirs: { left: boolean; right: boolean; up: boolean; down: boolean }
  ): void {
    this.input.setVirtualStick(slot, dirs);
  }

  public previewSelection(p1Id: FighterId, p2Id: FighterId, stageId: StageId): void {
    this.config.p1Id = p1Id;
    this.config.p2Id = p2Id;
    this.config.stageId = stageId;
    this.stage = STAGE_CONFIGS[stageId];
    this.renderer.preloadStage(this.stage.backgroundUrl);
    if (this.phase === 'ATTRACT') {
      this.spawnFighters(true);
    }
  }

  public initAttractMode(): void {
    this.netRole = 'offline';
    this.netHandlers = {};
    this.phase = 'ATTRACT';
    this.paused = false;
    this.stage = STAGE_CONFIGS[this.config.stageId];
    this.renderer.preloadStage(this.stage.backgroundUrl);
    this.announcement = null;
    this.announcementSub = null;
    this.winnerSlot = null;
    this.superFlashTimer = 0;
    this.slowMoTimer = 0;
    this.hitstopTimer = 0;
    this.spawnFighters(true);
    this.emitHud();
  }

  public startMatch(config: MatchConfig): void {
    soundEngine.unlock();
    this.netRole = 'offline';
    this.netHandlers = {};
    this.config = { ...config };
    this.input.setMode(config.mode);
    this.stage = STAGE_CONFIGS[config.stageId];
    this.renderer.preloadStage(this.stage.backgroundUrl);

    this.paused = false;
    this.roundNumber = 1;
    this.matchDuration = 0;
    this.winnerSlot = null;
    this.isPerfectRound = false;
    this.spawnFighters(true);
    this.beginRoundIntro();
  }

  public startNetworkMatch(params: {
    role: 'host' | 'guest';
    p1Id: FighterId;
    p2Id: FighterId;
    stageId: StageId;
    onHostState?: (state: NetStateSync) => void;
    onHostFx?: (event: NetFxEvent) => void;
    onGuestInput?: (
      held: InputActionState,
      pressed: Partial<Record<keyof InputActionState, boolean>>
    ) => void;
  }): void {
    soundEngine.unlock();
    this.netRole = params.role;
    this.netHandlers = {
      onHostState: params.onHostState,
      onHostFx: params.onHostFx,
      onGuestInput: params.onGuestInput,
    };
    this.config = {
      mode: 'lan',
      difficulty: 'hard',
      p1Id: params.p1Id,
      p2Id: params.p2Id,
      stageId: params.stageId,
    };
    this.input.setMode('arcade'); // Local device always uses P1 keys / Touch Pad!
    this.stage = STAGE_CONFIGS[params.stageId];
    this.renderer.preloadStage(this.stage.backgroundUrl);
    this.remotePressed = {};
    this.lastGuestHeldKey = '';
    this.netSyncAcc = 0;
    this.guestInputAcc = 0;

    this.paused = false;
    this.roundNumber = 1;
    this.matchDuration = 0;
    this.winnerSlot = null;
    this.isPerfectRound = false;
    this.spawnFighters(true);
    if (params.role === 'host') {
      this.beginRoundIntro();
      this.broadcastHostState();
    } else {
      this.phase = 'ROUND_INTRO';
      this.announcement = 'ROUND 1';
      this.announcementSub = this.stage.name;
      this.emitHud();
    }
  }

  public applyRemoteInput(
    held: InputActionState,
    pressed: Partial<Record<keyof InputActionState, boolean>>
  ): void {
    this.remoteHeld = { ...held };
    for (const [k, v] of Object.entries(pressed)) {
      if (v) {
        this.remotePressed[k as keyof InputActionState] = true;
      }
    }
  }

  public applyNetworkState(state: NetStateSync): void {
    if (this.netRole !== 'guest') return;
    this.phase = state.phase;
    this.roundNumber = state.roundNumber;
    this.roundTimer = state.roundTimer;
    this.announcement = state.announcement;
    this.announcementSub = state.announcementSub;
    this.superFlashTimer = state.superFlashTimer;
    this.superFlashSlot = state.superFlashSlot;
    this.superFlashMoveName = state.superFlashMoveName;
    this.winnerSlot = state.winnerSlot;
    this.isPerfectRound = state.isPerfectRound;

    for (let i = 0; i < 2; i++) {
      const f = this.fighters[i as 0 | 1];
      const nf = state.fighters[i as 0 | 1];
      const prevState = f.state;
      // Smooth snap or gentle lerp if small delta
      if (Math.hypot(nf.x - f.x, nf.y - f.y) > 140) {
        f.x = nf.x;
        f.y = nf.y;
      } else {
        f.x += (nf.x - f.x) * 0.72;
        f.y += (nf.y - f.y) * 0.72;
      }
      f.vx = nf.vx;
      f.vy = nf.vy;
      f.facing = nf.facing;
      f.hp = nf.hp;
      f.displayHp = nf.displayHp;
      f.meter = nf.meter;
      f.guardMeter = nf.guardMeter;
      f.state = nf.state;
      f.stateTime = nf.stateTime;
      f.grounded = nf.grounded;
      f.currentMove = nf.currentMove;
      f.moveTime = nf.moveTime;
      f.hitFlashTime = nf.hitFlashTime;
      f.parryWindow = nf.parryWindow;
      f.scaleX = nf.scaleX;
      f.scaleY = nf.scaleY;
      f.comboHits = nf.comboHits;
      f.comboDamage = nf.comboDamage;
      f.roundWins = nf.roundWins;
      f.maxCombo = nf.maxCombo;
      f.parriesLanded = nf.parriesLanded;
      f.totalDamageDealt = nf.totalDamageDealt;

      if (f.state === 'dash' && prevState !== 'dash') {
        this.spawnAfterimage(f, f.profile.palette.accent);
      }
    }

    this.projectiles = state.projectiles.map((p) => ({
      ...p,
      damage: 0,
      chipDamage: 0,
      hitstun: 0,
      blockstun: 0,
      knockbackX: 0,
      knockbackY: 0,
    }));

    this.emitHud();
  }

  public applyNetworkFx(event: NetFxEvent): void {
    if (this.netRole !== 'guest') return;
    switch (event.kind) {
      case 'whoosh':
        soundEngine.playWhoosh(event.weight);
        break;
      case 'hit': {
        soundEngine.playHit(event.weight, event.isCounter);
        const traumaMap = { light: 0.2, medium: 0.35, heavy: 0.56, super: 0.72 };
        this.addTrauma(traumaMap[event.weight] + (event.isCounter ? 0.16 : 0));
        const sparkCount = event.weight === 'light' ? 10 : event.weight === 'medium' ? 15 : 22;
        this.spawnSparks(event.x, event.y, event.color, sparkCount, event.weight === 'heavy' ? 620 : 420);
        this.spawnSlashBurst(
          event.x,
          event.y,
          event.weight === 'heavy' || event.weight === 'super' ? '#fef08a' : '#ffffff',
          event.weight
        );
        if (event.weight === 'heavy' || event.weight === 'super') {
          this.spawnRing(event.x, event.y, event.color, 48);
        }
        break;
      }
      case 'block':
        soundEngine.playBlock();
        this.addTrauma(0.18);
        this.spawnRing(event.x, event.y, '#60a5fa', 30);
        this.spawnSparks(event.x, event.y, '#93c5fd', 10, 320);
        break;
      case 'parry':
        soundEngine.playParry();
        this.camera.flashColor = '#fbbf24';
        this.camera.flashAlpha = 0.32;
        this.addTrauma(0.45);
        this.spawnRing(event.x, event.y, '#fbbf24', 52);
        this.spawnSparks(event.x, event.y, '#fef08a', 18, 520);
        this.spawnCallout('PERFECT PARRY!', '+25 SPIRIT', event.textX, event.textY, '#fbbf24', 1.15);
        break;
      case 'guard_crush':
        soundEngine.playHit('heavy', true);
        this.addTrauma(0.6);
        this.spawnRing(event.x, event.y, '#f97316', 56);
        this.spawnSparks(event.x, event.y, '#f97316', 20, 480);
        this.spawnCallout('GUARD CRUSH!', 'STAGGERED', event.textX, event.textY, '#f97316', 1.15);
        break;
      case 'dash':
        soundEngine.playDash();
        this.spawnDustBurst(event.x, event.y, '#e2e8f0', 8);
        break;
      case 'jump':
        soundEngine.playJump();
        this.spawnDustBurst(event.x, event.y, '#cbd5e1', 7);
        break;
      case 'special':
        soundEngine.playSpecial(event.fighterId);
        break;
      case 'super_flash':
        soundEngine.playSuperFlash();
        this.camera.flashColor = event.accent;
        this.camera.flashAlpha = 0.42;
        this.addTrauma(0.55);
        break;
      case 'round_call':
        soundEngine.playRoundCall(event.call);
        if (event.call === 'ko') {
          this.camera.flashColor = '#ffffff';
          this.camera.flashAlpha = 0.55;
          this.addTrauma(1.0);
        }
        break;
      case 'callout':
        this.spawnCallout(event.text, event.subtext, event.x, event.y, event.color, event.scale);
        break;
    }
  }

  private emitNetFx(event: NetFxEvent): void {
    if (this.netRole === 'host') {
      this.netHandlers.onHostFx?.(event);
    }
  }

  private broadcastHostState(): void {
    if (this.netRole !== 'host' || !this.netHandlers.onHostState) return;
    const serializeFighter = (f: FighterRuntime) => ({
      x: Math.round(f.x * 10) / 10,
      y: Math.round(f.y * 10) / 10,
      vx: Math.round(f.vx),
      vy: Math.round(f.vy),
      facing: f.facing,
      hp: Math.ceil(f.hp),
      displayHp: Math.ceil(f.displayHp),
      meter: Math.floor(f.meter),
      guardMeter: Math.floor(f.guardMeter),
      state: f.state,
      stateTime: Math.round(f.stateTime * 1000) / 1000,
      grounded: f.grounded,
      currentMove: f.currentMove,
      moveTime: Math.round(f.moveTime * 1000) / 1000,
      hitFlashTime: f.hitFlashTime,
      parryWindow: f.parryWindow,
      scaleX: f.scaleX,
      scaleY: f.scaleY,
      comboHits: f.comboHits,
      comboDamage: f.comboDamage,
      roundWins: f.roundWins,
      maxCombo: f.maxCombo,
      parriesLanded: f.parriesLanded,
      totalDamageDealt: Math.round(f.totalDamageDealt),
    });

    this.netHandlers.onHostState({
      phase: this.phase,
      roundNumber: this.roundNumber,
      roundTimer: this.roundTimer,
      announcement: this.announcement,
      announcementSub: this.announcementSub,
      superFlashTimer: this.superFlashTimer,
      superFlashSlot: this.superFlashSlot,
      superFlashMoveName: this.superFlashMoveName,
      winnerSlot: this.winnerSlot,
      isPerfectRound: this.isPerfectRound,
      fighters: [serializeFighter(this.fighters[0]), serializeFighter(this.fighters[1])],
      projectiles: this.projectiles.map((p) => ({
        id: p.id,
        ownerSlot: p.ownerSlot,
        x: Math.round(p.x),
        y: Math.round(p.y),
        vx: Math.round(p.vx),
        vy: Math.round(p.vy),
        width: p.width,
        height: p.height,
        color: p.color,
        glow: p.glow,
        life: p.life,
        maxLife: p.maxLife,
        kind: p.kind,
      })),
    });
  }

  private createFighter(slot: 0 | 1, id: FighterId, preserveStats?: FighterRuntime): FighterRuntime {
    const baseProfile = FIGHTER_ROSTER[id];
    const isMirrorP2 = slot === 1 && this.config.p1Id === this.config.p2Id;
    const profile = isMirrorP2
      ? {
          ...baseProfile,
          palette: {
            ...baseProfile.palette,
            primary: '#1e293b',
            accent: '#38bdf8',
            cloth: '#0284c7',
            glow: '#7dd3fc',
          },
        }
      : baseProfile;
    const startX = slot === 0 ? WORLD_WIDTH * 0.31 : WORLD_WIDTH * 0.69;
    const startY = this.stage.floorY;
    const facing: 1 | -1 = slot === 0 ? 1 : -1;

    const cloth: ClothNode[] = [];
    for (let i = 0; i < 6; i++) {
      cloth.push({
        x: startX - facing * i * 11,
        y: startY - profile.height * 0.72,
        vx: 0,
        vy: 0,
      });
    }

    return {
      slot,
      profile,
      x: startX,
      y: startY,
      vx: 0,
      vy: 0,
      facing,
      hp: profile.maxHp,
      displayHp: profile.maxHp,
      meter: preserveStats ? Math.min(100, preserveStats.meter + 15) : 25,
      guardMeter: 0,
      state: 'idle',
      stateTime: 0,
      grounded: true,
      airJumpsLeft: profile.maxAirJumps,
      currentMove: null,
      moveTime: 0,
      moveHitIds: 0,
      nextMultiHitAt: 0,
      hitstunTime: 0,
      blockstunTime: 0,
      invulnTime: 0,
      hitFlashTime: 0,
      parryWindow: 0,
      parryCooldown: 0,
      dashCooldown: 0,
      dashDir: facing,
      canDashCancel: false,
      scaleX: 1,
      scaleY: 1,
      animPhase: 0,
      cloth,
      weaponTrail: [],
      comboHits: 0,
      comboDamage: 0,
      comboTimer: 0,
      roundWins: preserveStats ? preserveStats.roundWins : 0,
      maxCombo: preserveStats ? preserveStats.maxCombo : 0,
      parriesLanded: preserveStats ? preserveStats.parriesLanded : 0,
      totalDamageDealt: preserveStats ? preserveStats.totalDamageDealt : 0,
    };
  }

  private spawnFighters(resetMatchTotals: boolean): void {
    const prev0 = !resetMatchTotals && this.fighters ? this.fighters[0] : undefined;
    const prev1 = !resetMatchTotals && this.fighters ? this.fighters[1] : undefined;
    this.fighters = [
      this.createFighter(0, this.config.p1Id, prev0),
      this.createFighter(1, this.config.p2Id, prev1),
    ];
    this.projectiles = [];
    this.afterimages = [];
    this.callouts = [];
    this.aiControllers[0].reset();
    this.aiControllers[1].reset();
    this.firstStrikeAwarded = false;
  }

  private beginRoundIntro(): void {
    this.phase = 'ROUND_INTRO';
    this.phaseTimer = 1.65;
    this.roundTimer = ROUND_TIME_SEC;
    this.isPerfectRound = false;
    this.hitstopTimer = 0;
    this.slowMoTimer = 0;
    this.superFlashTimer = 0;
    this.announcement = this.roundNumber === 3 ? 'FINAL ROUND' : `ROUND ${this.roundNumber}`;
    this.announcementSub = this.stage.name;
    soundEngine.playRoundCall('round');
    this.emitNetFx({ kind: 'round_call', call: 'round' });
    this.emitHud();
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (!this.paused) {
      this.update(dt);
    }

    this.renderer.render(this.ctx, this.canvas.width, this.canvas.height, {
      stage: this.stage,
      fighters: this.fighters,
      projectiles: this.projectiles,
      particles: this.particles,
      afterimages: this.afterimages,
      callouts: this.callouts,
      camera: this.camera,
      superFlashTimer: this.superFlashTimer,
      superFlashSlot: this.superFlashSlot,
      time: this.elapsedTime,
      isAttract: this.phase === 'ATTRACT',
    });

    this.input.endFrame();
  };

  private update(dt: number): void {
    this.elapsedTime += dt;

    // Update ambient weather even during hitstop/flash
    this.updateAmbientParticles(dt);

    // Camera flash decay
    if (this.camera.flashAlpha > 0) {
      this.camera.flashAlpha = Math.max(0, this.camera.flashAlpha - dt * 2.8);
    }

    // Guest client mode: stream local inputs to Host and run local cloth/particles/camera interpolation
    if (this.netRole === 'guest') {
      this.pumpGuestInputs(dt);
      for (const f of this.fighters) {
        f.animPhase += dt;
        this.updateCloth(f, dt);
        if (f.hitFlashTime > 0) f.hitFlashTime = Math.max(0, f.hitFlashTime - dt);
        for (let i = f.weaponTrail.length - 1; i >= 0; i--) {
          f.weaponTrail[i].life -= dt;
          if (f.weaponTrail[i].life <= 0) f.weaponTrail.splice(i, 1);
        }
      }
      if (this.superFlashTimer > 0) {
        this.superFlashTimer = Math.max(0, this.superFlashTimer - dt);
      }
      this.updateParticles(dt);
      this.updateAfterimages(dt);
      this.updateCallouts(dt);
      this.updateCamera(dt);
      return;
    }

    // Super Flash cinematic pause
    if (this.superFlashTimer > 0) {
      this.superFlashTimer = Math.max(0, this.superFlashTimer - dt);
      this.updateCamera(dt);
      this.hudEmitAcc += dt;
      if (this.hudEmitAcc >= 0.03) {
        this.hudEmitAcc = 0;
        this.emitHud();
      }
      return;
    }

    // Hitstop impact freeze (camera still shakes for juicy crunch!)
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - dt);
      this.updateCamera(dt);
      return;
    }

    // Slow-motion KO finish
    let simDt = dt;
    if (this.slowMoTimer > 0) {
      this.slowMoTimer = Math.max(0, this.slowMoTimer - dt);
      simDt = dt * 0.24;
    }

    // Phase state machine
    if (this.phase === 'ROUND_INTRO') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0.55 && this.announcement !== 'FIGHT!') {
        this.announcement = 'FIGHT!';
        this.announcementSub = null;
        soundEngine.playRoundCall('fight');
        this.emitNetFx({ kind: 'round_call', call: 'fight' });
        this.emitHud();
      }
      if (this.phaseTimer <= 0) {
        this.phase = 'FIGHTING';
        this.announcement = null;
        this.announcementSub = null;
        this.emitHud();
      }
    } else if (this.phase === 'FIGHTING') {
      this.matchDuration += dt;
      this.roundTimer = Math.max(0, this.roundTimer - dt);
      if (this.roundTimer <= 0) {
        this.resolveTimeOver();
      }
    } else if (this.phase === 'ROUND_END') {
      this.phaseTimer -= dt;
      if (this.phaseTimer <= 0) {
        const p1WonMatch = this.fighters[0].roundWins >= ROUNDS_TO_WIN;
        const p2WonMatch = this.fighters[1].roundWins >= ROUNDS_TO_WIN;
        if (p1WonMatch || p2WonMatch) {
          this.phase = 'MATCH_END';
          this.winnerSlot = p1WonMatch ? 0 : 1;
          this.announcement = `${this.fighters[this.winnerSlot].profile.name} WINS`;
          this.announcementSub = null;
          soundEngine.playRoundCall('victory');
          this.emitHud();
          this.callbacks.onMatchOver({
            winnerSlot: this.winnerSlot,
            winnerName: this.fighters[this.winnerSlot].profile.name,
            p1Wins: this.fighters[0].roundWins,
            p2Wins: this.fighters[1].roundWins,
            p1MaxCombo: this.fighters[0].maxCombo,
            p1Parries: this.fighters[0].parriesLanded,
            p1Damage: Math.round(this.fighters[0].totalDamageDealt),
            p2MaxCombo: this.fighters[1].maxCombo,
            p2Parries: this.fighters[1].parriesLanded,
            durationSec: this.matchDuration,
            mode: this.config.mode,
            difficulty: this.config.difficulty,
          });
        } else {
          this.roundNumber += 1;
          this.spawnFighters(false);
          this.beginRoundIntro();
        }
      }
    }

    // Update fighters
    const canAct = this.phase === 'FIGHTING' || this.phase === 'ATTRACT';
    this.updateFighter(simDt, this.fighters[0], this.fighters[1], canAct);
    this.updateFighter(simDt, this.fighters[1], this.fighters[0], canAct);

    // Pushbox separation so fighters never overlap awkwardly
    this.resolvePushboxes();

    // Combat collision detection
    if (canAct) {
      this.resolveMeleeHit(this.fighters[0], this.fighters[1]);
      this.resolveMeleeHit(this.fighters[1], this.fighters[0]);
    }

    // Projectiles
    this.updateProjectiles(simDt, canAct);

    // In attract mode, softly heal fighters so live background sparring never stops!
    if (this.phase === 'ATTRACT') {
      for (const f of this.fighters) {
        if (f.hp < f.profile.maxHp * 0.25) {
          f.hp = f.profile.maxHp;
          f.displayHp = f.profile.maxHp;
        }
      }
    }

    // Particles, afterimages, callouts, camera
    this.updateParticles(simDt);
    this.updateAfterimages(simDt);
    this.updateCallouts(simDt);
    this.updateCamera(dt);

    // Emit HUD at ~30fps for silky smooth meters without React spam
    this.hudEmitAcc += dt;
    if (this.hudEmitAcc >= 0.032) {
      this.hudEmitAcc = 0;
      this.emitHud();
    }

    // Stream authoritative state snapshots to Guest at ~30Hz
    if (this.netRole === 'host') {
      this.netSyncAcc += dt;
      if (this.netSyncAcc >= 0.033) {
        this.netSyncAcc = 0;
        this.broadcastHostState();
      }
    }
  }

  private pumpGuestInputs(dt: number): void {
    const held = this.input.getHeld(0);
    const pressed: Partial<Record<keyof InputActionState, boolean>> = {
      up: this.input.justPressed(0, 'up') || this.input.consumeBuffered(0, 'up'),
      block: this.input.justPressed(0, 'block'),
      light: this.input.consumeBuffered(0, 'light'),
      heavy: this.input.consumeBuffered(0, 'heavy'),
      dash: this.input.consumeBuffered(0, 'dash'),
      special: this.input.consumeBuffered(0, 'special'),
      superArt: this.input.consumeBuffered(0, 'superArt'),
      throwBtn: this.input.consumeBuffered(0, 'throwBtn'),
    };
    const hasPress = Object.values(pressed).some(Boolean);
    const heldKey = `${held.left ? 1 : 0}${held.right ? 1 : 0}${held.up ? 1 : 0}${held.down ? 1 : 0}${held.block ? 1 : 0}`;
    this.guestInputAcc += dt;

    if (hasPress || heldKey !== this.lastGuestHeldKey || this.guestInputAcc >= 0.05) {
      this.lastGuestHeldKey = heldKey;
      this.guestInputAcc = 0;
      this.netHandlers.onGuestInput?.({ ...held }, pressed);
    }
  }

  private getFighterCommands(
    dt: number,
    f: FighterRuntime,
    opp: FighterRuntime
  ): { held: InputActionState; pressed: Partial<Record<keyof InputActionState, boolean>>; dashDirHint: -1 | 0 | 1 } {
    if (this.netRole === 'host' && f.slot === 1) {
      const pressed = { ...this.remotePressed };
      this.remotePressed = {};
      return { held: { ...this.remoteHeld }, pressed, dashDirHint: 0 };
    }

    const isAi =
      this.phase === 'ATTRACT' || (this.config.mode === 'arcade' && f.slot === 1);

    if (isAi) {
      const aiMode = this.phase === 'ATTRACT' ? 'attract' : this.config.difficulty;
      const cmd = this.aiControllers[f.slot].update(dt, f, opp, aiMode);
      return { held: cmd.held, pressed: cmd.pressed, dashDirHint: 0 };
    }

    const held = this.input.getHeld(f.slot);
    const pressed: Partial<Record<keyof InputActionState, boolean>> = {
      up: this.input.justPressed(f.slot, 'up') || this.input.consumeBuffered(f.slot, 'up'),
      block: this.input.justPressed(f.slot, 'block'),
      light: this.input.consumeBuffered(f.slot, 'light'),
      heavy: this.input.consumeBuffered(f.slot, 'heavy'),
      dash: this.input.consumeBuffered(f.slot, 'dash'),
      special: this.input.consumeBuffered(f.slot, 'special'),
      superArt: this.input.consumeBuffered(f.slot, 'superArt'),
      throwBtn: this.input.consumeBuffered(f.slot, 'throwBtn'),
    };
    const dashDirHint = this.input.consumeDoubleTapDashDir(f.slot);
    return { held, pressed, dashDirHint };
  }

  private updateFighter(dt: number, f: FighterRuntime, opp: FighterRuntime, canAct: boolean): void {
    f.stateTime += dt;
    f.animPhase += dt;

    // Smoothly recover squash & stretch toward 1,1
    f.scaleX += (1 - f.scaleX) * Math.min(1, dt * 16);
    f.scaleY += (1 - f.scaleY) * Math.min(1, dt * 16);

    // Delayed white/amber damage bar catch-up
    if (f.displayHp > f.hp) {
      const catchSpeed = f.hitstunTime > 0 ? 110 : 380;
      f.displayHp = Math.max(f.hp, f.displayHp - catchSpeed * dt);
    } else {
      f.displayHp = f.hp;
    }

    // Cooldowns & timers
    if (f.hitFlashTime > 0) f.hitFlashTime = Math.max(0, f.hitFlashTime - dt);
    if (f.invulnTime > 0) f.invulnTime = Math.max(0, f.invulnTime - dt);
    if (f.parryWindow > 0) f.parryWindow = Math.max(0, f.parryWindow - dt);
    if (f.parryCooldown > 0) f.parryCooldown = Math.max(0, f.parryCooldown - dt);
    if (f.dashCooldown > 0) f.dashCooldown = Math.max(0, f.dashCooldown - dt);

    // Guard meter natural recovery when not blocking
    if (f.state !== 'block' && f.state !== 'blockstun' && f.guardMeter > 0) {
      f.guardMeter = Math.max(0, f.guardMeter - 22 * dt);
    }

    // Combo timeout check
    if (f.comboHits > 0) {
      f.comboTimer -= dt;
      if (f.comboTimer <= 0 && opp.state !== 'hitstun' && opp.state !== 'knockdown') {
        f.comboHits = 0;
        f.comboDamage = 0;
      }
    }

    // Auto-face opponent when neutral
    if (
      f.grounded &&
      (f.state === 'idle' || f.state === 'walk' || f.state === 'block') &&
      Math.abs(opp.x - f.x) > 8
    ) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }

    // Passive spirit trickle in active combat
    if (canAct && f.state !== 'ko') {
      f.meter = Math.min(100, f.meter + 1.8 * dt);
    }

    const cmd = canAct ? this.getFighterCommands(dt, f, opp) : null;

    // State-specific logic
    if (f.state === 'ko') {
      f.vx *= Math.pow(0.06, dt);
    } else if (f.state === 'victory') {
      f.vx *= Math.pow(0.04, dt);
    } else if (f.state === 'hitstun') {
      f.hitstunTime -= dt;
      if (f.grounded) {
        f.vx *= Math.pow(0.05, dt);
      }
      if (f.hitstunTime <= 0 && f.grounded) {
        f.state = 'idle';
        f.stateTime = 0;
      }
    } else if (f.state === 'blockstun') {
      f.blockstunTime -= dt;
      f.vx *= Math.pow(0.05, dt);
      if (f.blockstunTime <= 0) {
        f.state = cmd?.held.block ? 'block' : 'idle';
        f.stateTime = 0;
      }
    } else if (f.state === 'knockdown') {
      if (f.grounded) {
        f.vx *= Math.pow(0.03, dt);
        if (f.stateTime >= 0.45) {
          f.state = 'wakeup';
          f.stateTime = 0;
          f.invulnTime = 0.28;
        }
      }
    } else if (f.state === 'wakeup') {
      f.vx *= Math.pow(0.05, dt);
      if (f.stateTime >= 0.24) {
        f.state = 'idle';
        f.stateTime = 0;
      }
    } else if (f.state === 'dash') {
      f.vx = f.dashDir * f.profile.dashSpeed;
      if (Math.random() < 0.65) {
        this.spawnAfterimage(f, f.profile.palette.accent);
      }
      // Allow attacking right out of a forward dash for snappy rushdown!
      if (cmd && f.stateTime > 0.05) {
        if (this.tryStartAttack(f, opp, cmd.held, cmd.pressed)) {
          // Attack started
        }
      }
      if (f.state === 'dash' && f.stateTime >= f.profile.dashDuration) {
        f.state = f.grounded ? 'idle' : 'jump';
        f.stateTime = 0;
        f.vx *= 0.45;
      }
    } else if (f.state === 'attack' && f.currentMove) {
      const move = f.profile.moves[f.currentMove];
      const prevTime = f.moveTime;
      f.moveTime += dt;

      // Teleport behind opponent at end of startup (Kaede's Shadow Blink!)
      if (move.teleportBehind && prevTime < move.startup && f.moveTime >= move.startup) {
        this.spawnAfterimage(f, f.profile.palette.glow);
        this.spawnDustBurst(f.x, f.y, '#38bdf8', 8);
        const destX = clamp(opp.x + opp.facing * -88, ARENA_LEFT + 16, ARENA_RIGHT - 16);
        f.x = destX;
        f.facing = opp.x >= f.x ? 1 : -1;
        this.spawnAfterimage(f, '#ffffff');
      }

      // Apply forward/upward lunge on active frame transition
      if (prevTime < move.startup && f.moveTime >= move.startup) {
        f.vx = f.facing * move.lungeX;
        if (move.lungeY) {
          f.vy = move.lungeY;
          if (move.lungeY < 0) f.grounded = false;
        }
        soundEngine.playWhoosh(move.weight);
        if (move.isProjectile) {
          this.spawnProjectile(f, move);
        }
      }

      // Spawn afterimages during supers
      if (f.currentMove === 'super' && f.moveTime >= move.startup && f.moveTime <= move.startup + move.active) {
        f.vx = f.facing * move.lungeX * 0.72;
        if (Math.random() < 0.7) {
          this.spawnAfterimage(f, f.profile.palette.accent);
        }
      } else if (f.grounded) {
        f.vx *= Math.pow(0.015, dt);
      }

      // Record glowing blade ribbon tip during active frames
      if (f.moveTime >= move.startup * 0.6 && f.moveTime <= move.startup + move.active + 0.05) {
        const progress = clamp((f.moveTime - move.startup) / Math.max(0.02, move.active), 0, 1);
        const arc = move.slashArc;
        if (arc) {
          const ang = arc.startAngle + (arc.endAngle - arc.startAngle) * progress;
          const tipX = f.x + f.facing * Math.cos(ang) * arc.radius;
          const tipY = f.y - 102 + Math.sin(ang) * arc.radius * 0.82;
          f.weaponTrail.push({
            x: tipX,
            y: tipY,
            life: 0.14,
            maxLife: 0.14,
            width: arc.width * 0.6,
            color: arc.color,
          });
        }
      }

      // Cancel window on hit (combo chaining & dash cancel!)
      if (cmd && f.moveHitIds > 0 && move.cancelInto) {
        if (cmd.pressed.dash && f.canDashCancel && f.dashCooldown <= 0) {
          const dir = cmd.held.left ? -1 : cmd.held.right ? 1 : f.facing;
          this.startDash(f, dir);
        } else {
          this.tryCancelAttack(f, opp, move.cancelInto, cmd.held, cmd.pressed);
        }
      }

      // End of move
      const totalDur = move.startup + move.active + move.recovery;
      if (f.state === 'attack' && f.moveTime >= totalDur) {
        f.currentMove = null;
        f.moveTime = 0;
        f.state = f.grounded ? 'idle' : 'jump';
        f.stateTime = 0;
      }
    } else if (cmd) {
      // Actionable neutral / walk / block / jump states
      // 1. Trigger just-parry window on fresh block press
      if (cmd.pressed.block && f.grounded && f.parryCooldown <= 0) {
        f.parryWindow = 0.145;
        f.parryCooldown = 0.34;
      }

      // 2. Check attacks first (highest priority)
      const attacked = this.tryStartAttack(f, opp, cmd.held, cmd.pressed);

      // 3. Dash
      if (!attacked && cmd.pressed.dash && f.dashCooldown <= 0) {
        const dir: 1 | -1 =
          cmd.dashDirHint !== 0
            ? cmd.dashDirHint
            : cmd.held.left
              ? -1
              : cmd.held.right
                ? 1
                : f.facing;
        this.startDash(f, dir);
      } else if (!attacked) {
        // 4. Jump / Double-Jump
        if (cmd.pressed.up) {
          if (f.grounded) {
            f.vy = f.profile.jumpVelocity;
            f.grounded = false;
            f.state = 'jump';
            f.stateTime = 0;
            f.scaleX = 0.84;
            f.scaleY = 1.22;
            soundEngine.playJump();
            this.spawnDustBurst(f.x, this.stage.floorY, '#cbd5e1', 7);
          } else if (f.airJumpsLeft > 0) {
            f.airJumpsLeft -= 1;
            f.vy = f.profile.jumpVelocity * 0.88;
            f.state = 'jump';
            f.scaleX = 0.86;
            f.scaleY = 1.18;
            soundEngine.playJump();
            this.spawnRing(f.x, f.y - 20, '#38bdf8', 24);
          }
        }

        // 5. Block / Walk / Idle
        const moveDir = (cmd.held.right ? 1 : 0) - (cmd.held.left ? 1 : 0);
        const holdingBack = moveDir !== 0 && moveDir === -f.facing;
        const oppThreat = opp.state === 'attack' || this.projectiles.some((p) => p.ownerSlot !== f.slot);

        if (f.grounded) {
          if (cmd.held.block || (holdingBack && oppThreat)) {
            f.state = 'block';
            f.vx *= Math.pow(0.02, dt);
          } else if (moveDir !== 0) {
            f.state = 'walk';
            const backMult = moveDir === f.facing ? 1 : 0.82;
            f.vx = moveDir * f.profile.walkSpeed * backMult;
          } else {
            f.state = 'idle';
            f.vx *= Math.pow(0.008, dt);
          }
        } else {
          // Crisp air drift
          if (moveDir !== 0) {
            f.vx = clamp(f.vx + moveDir * 1400 * dt, -f.profile.walkSpeed * 1.15, f.profile.walkSpeed * 1.15);
          }
        }
      }
    } else {
      // Round intro / end idle settle
      f.vx *= Math.pow(0.01, dt);
    }

    // Physics integration
    if (!f.grounded) {
      f.vy += GRAVITY * dt;
    }

    f.x += f.vx * dt;
    f.y += f.vy * dt;

    // Arena walls
    const halfW = f.profile.width * 0.5;
    if (f.x < ARENA_LEFT + halfW) {
      f.x = ARENA_LEFT + halfW;
      if (f.state === 'hitstun' && Math.abs(f.vx) > 360) {
        // Wall bounce on heavy corner hit!
        f.vx = Math.abs(f.vx) * 0.42;
        f.vy = Math.min(f.vy, -240);
        this.addTrauma(0.45);
        this.spawnRing(ARENA_LEFT + 10, f.y - 80, '#f59e0b', 36);
      } else {
        f.vx = Math.max(0, f.vx);
      }
    } else if (f.x > ARENA_RIGHT - halfW) {
      f.x = ARENA_RIGHT - halfW;
      if (f.state === 'hitstun' && Math.abs(f.vx) > 360) {
        f.vx = -Math.abs(f.vx) * 0.42;
        f.vy = Math.min(f.vy, -240);
        this.addTrauma(0.45);
        this.spawnRing(ARENA_RIGHT - 10, f.y - 80, '#f59e0b', 36);
      } else {
        f.vx = Math.min(0, f.vx);
      }
    }

    // Floor landing
    if (f.y >= this.stage.floorY) {
      const wasAirborne = !f.grounded;
      const impactVy = f.vy;
      f.y = this.stage.floorY;
      f.vy = 0;
      f.grounded = true;
      f.airJumpsLeft = f.profile.maxAirJumps;

      if (wasAirborne) {
        f.scaleX = 1.18;
        f.scaleY = 0.84;
        if (impactVy > 220) {
          soundEngine.playLand();
          this.spawnDustBurst(f.x, this.stage.floorY, '#94a3b8', 6);
        }
        if (f.state === 'jump' || (f.state === 'attack' && (f.currentMove === 'airLight' || f.currentMove === 'airHeavy'))) {
          f.state = 'idle';
          f.currentMove = null;
          f.stateTime = 0;
        }
        if (f.state === 'knockdown' && impactVy > 260) {
          this.addTrauma(0.35);
          this.spawnDustBurst(f.x, this.stage.floorY, '#cbd5e1', 10);
        }
      }
    }

    // Update cloth scarf/sash physics
    this.updateCloth(f, dt);

    // Decay weapon trail
    for (let i = f.weaponTrail.length - 1; i >= 0; i--) {
      f.weaponTrail[i].life -= dt;
      if (f.weaponTrail[i].life <= 0) {
        f.weaponTrail.splice(i, 1);
      }
    }
  }

  private startDash(f: FighterRuntime, dir: 1 | -1): void {
    f.state = 'dash';
    f.stateTime = 0;
    f.currentMove = null;
    f.dashDir = dir;
    f.dashCooldown = 0.34;
    f.invulnTime = 0.085; // crisp startup i-frames
    f.canDashCancel = false;
    f.scaleX = 1.2;
    f.scaleY = 0.86;
    soundEngine.playDash();
    this.spawnDustBurst(f.x, f.y, '#e2e8f0', 8);
  }

  private tryStartAttack(
    f: FighterRuntime,
    opp: FighterRuntime,
    held: InputActionState,
    pressed: Partial<Record<keyof InputActionState, boolean>>
  ): boolean {
    if (pressed.superArt && f.meter >= 100 && f.grounded) {
      this.initiateMove(f, opp, 'super');
      return true;
    }
    if (!f.grounded) {
      if (pressed.heavy) {
        this.initiateMove(f, opp, 'airHeavy');
        return true;
      }
      if (pressed.light) {
        this.initiateMove(f, opp, 'airLight');
        return true;
      }
      return false;
    }

    if (pressed.throwBtn) {
      this.initiateMove(f, opp, 'throw');
      return true;
    }
    if (pressed.special) {
      if (held.up || held.down) {
        this.initiateMove(f, opp, 'antiAir');
      } else {
        this.initiateMove(f, opp, 'special');
      }
      return true;
    }
    if (pressed.heavy) {
      this.initiateMove(f, opp, 'heavy');
      return true;
    }
    if (pressed.light) {
      this.initiateMove(f, opp, 'light1');
      return true;
    }
    return false;
  }

  private tryCancelAttack(
    f: FighterRuntime,
    opp: FighterRuntime,
    allowed: MoveId[],
    held: InputActionState,
    pressed: Partial<Record<keyof InputActionState, boolean>>
  ): void {
    if (pressed.superArt && f.meter >= 100 && allowed.includes('super')) {
      this.initiateMove(f, opp, 'super');
      return;
    }
    if (pressed.special) {
      const target: MoveId = held.up || held.down ? 'antiAir' : 'special';
      if (allowed.includes(target)) {
        this.initiateMove(f, opp, target);
        return;
      }
    }
    if (pressed.heavy) {
      const target: MoveId = f.grounded ? 'heavy' : 'airHeavy';
      if (allowed.includes(target)) {
        this.initiateMove(f, opp, target);
        return;
      }
    }
    if (pressed.light) {
      if (allowed.includes('light2')) {
        this.initiateMove(f, opp, 'light2');
      } else if (allowed.includes('light3')) {
        this.initiateMove(f, opp, 'light3');
      }
    }
  }

  private initiateMove(f: FighterRuntime, opp: FighterRuntime, moveId: MoveId): void {
    const move = f.profile.moves[moveId];
    if (Math.abs(opp.x - f.x) > 4) {
      f.facing = opp.x >= f.x ? 1 : -1;
    }
    f.state = 'attack';
    f.stateTime = 0;
    f.currentMove = moveId;
    f.moveTime = 0;
    f.moveHitIds = 0;
    f.nextMultiHitAt = move.startup;
    f.canDashCancel = moveId === 'light1' || moveId === 'light2' || moveId === 'heavy';

    if (moveId === 'special' || moveId === 'antiAir') {
      soundEngine.playSpecial(f.profile.id);
      this.emitNetFx({ kind: 'special', fighterId: f.profile.id });
    }

    if (moveId === 'super') {
      f.meter = Math.max(0, f.meter - (move.meterCost ?? 100));
      f.invulnTime = 0.28;
      this.superFlashTimer = 0.34;
      this.superFlashSlot = f.slot;
      this.superFlashMoveName = move.name;
      this.camera.flashColor = f.profile.palette.accent;
      this.camera.flashAlpha = 0.42;
      this.addTrauma(0.55);
      soundEngine.playSuperFlash();
      this.emitNetFx({ kind: 'super_flash', accent: f.profile.palette.accent });
      this.broadcastHostState();
      this.emitHud();
    }
  }

  private resolvePushboxes(): void {
    const [a, b] = this.fighters;
    if (a.state === 'ko' || b.state === 'ko') return;

    const minDist = (a.profile.width + b.profile.width) * 0.46;
    const dx = b.x - a.x;
    const dy = Math.abs(b.y - a.y);

    if (dy < 115 && Math.abs(dx) < minDist) {
      const overlap = (minDist - Math.abs(dx)) * 0.5;
      const dir = dx === 0 ? (a.slot === 0 ? 1 : -1) : Math.sign(dx);
      a.x = clamp(a.x - dir * overlap, ARENA_LEFT + a.profile.width * 0.5, ARENA_RIGHT - a.profile.width * 0.5);
      b.x = clamp(b.x + dir * overlap, ARENA_LEFT + b.profile.width * 0.5, ARENA_RIGHT - b.profile.width * 0.5);
    }
  }

  private resolveMeleeHit(attacker: FighterRuntime, defender: FighterRuntime): void {
    if (attacker.state !== 'attack' || !attacker.currentMove) return;
    if (defender.state === 'ko' || defender.invulnTime > 0) return;

    const move = attacker.profile.moves[attacker.currentMove];
    const inActive =
      attacker.moveTime >= move.startup && attacker.moveTime <= move.startup + move.active;
    if (!inActive) return;

    const maxHits = move.multiHitCount ?? 1;
    if (attacker.moveHitIds >= maxHits) return;
    if (maxHits > 1 && attacker.moveTime < attacker.nextMultiHitAt) return;

    // World-space hitbox
    const hb = move.hitbox;
    const hx =
      attacker.facing === 1
        ? attacker.x + hb.offsetX
        : attacker.x - hb.offsetX - hb.width;
    const hy = attacker.y + hb.offsetY;

    // Defender hurtbox
    const dw = defender.profile.width;
    const dh = defender.state === 'block' ? defender.profile.height * 0.85 : defender.profile.height;
    const dx = defender.x - dw * 0.5;
    const dy = defender.y - dh;

    if (!rectsOverlap(hx, hy, hb.width, hb.height, dx, dy, dw, dh)) return;

    attacker.moveHitIds += 1;
    if (maxHits > 1) {
      attacker.nextMultiHitAt = attacker.moveTime + move.active / maxHits;
    }

    const hitX = clamp((hx + hb.width * 0.5 + defender.x) * 0.5, defender.x - 28, defender.x + 28);
    const hitY = clamp(hy + hb.height * 0.5, defender.y - dh + 16, defender.y - 24);

    const perHitDamage = maxHits > 1 ? Math.round(move.damage / maxHits) : move.damage;
    const perHitChip = maxHits > 1 ? Math.round(move.chipDamage / maxHits) : move.chipDamage;
    const isFinalMultiHit = attacker.moveHitIds >= maxHits;

    this.applyImpact({
      attacker,
      defender,
      damage: perHitDamage,
      chipDamage: perHitChip,
      hitstun: move.hitstun,
      blockstun: move.blockstun,
      knockbackX: isFinalMultiHit ? move.knockbackX : move.knockbackX * 0.25,
      knockbackY: isFinalMultiHit ? move.knockbackY : -65,
      hitstop: isFinalMultiHit ? move.hitstop : 0.04,
      weight: move.weight,
      guardDamage: maxHits > 1 ? move.guardDamage / maxHits : move.guardDamage,
      meterGain: move.meterGain,
      knockdown: Boolean(move.knockdown && isFinalMultiHit),
      unblockable: Boolean(move.unblockable),
      hitX,
      hitY,
      isThrow: attacker.currentMove === 'throw',
      fromProjectile: false,
    });
  }

  private applyImpact(params: {
    attacker: FighterRuntime;
    defender: FighterRuntime;
    damage: number;
    chipDamage: number;
    hitstun: number;
    blockstun: number;
    knockbackX: number;
    knockbackY: number;
    hitstop: number;
    weight: 'light' | 'medium' | 'heavy' | 'super';
    guardDamage: number;
    meterGain: number;
    knockdown: boolean;
    unblockable: boolean;
    hitX: number;
    hitY: number;
    isThrow: boolean;
    fromProjectile: boolean;
  }): void {
    const { attacker, defender, hitX, hitY } = params;
    const pushDir: 1 | -1 = defender.x >= attacker.x ? 1 : -1;

    // 1. Check PERFECT PARRY (block freshly pressed right before impact, non-throw)
    if (!params.unblockable && defender.parryWindow > 0 && defender.grounded) {
      defender.parryWindow = 0;
      defender.meter = Math.min(100, defender.meter + 25);
      defender.guardMeter = Math.max(0, defender.guardMeter - 35);
      defender.parriesLanded += 1;
      defender.hitFlashTime = 0.08;

      if (!params.fromProjectile) {
        attacker.state = 'hitstun';
        attacker.currentMove = null;
        attacker.hitstunTime = 0.34;
        attacker.vx = -pushDir * 240;
      }

      this.hitstopTimer = 0.095;
      this.camera.flashColor = '#fbbf24';
      this.camera.flashAlpha = 0.32;
      this.addTrauma(0.45);
      soundEngine.playParry();
      this.spawnRing(hitX, hitY, '#fbbf24', 52);
      this.spawnSparks(hitX, hitY, '#fef08a', 18, 520);
      this.spawnCallout('PERFECT PARRY!', '+25 SPIRIT', defender.x, defender.y - 165, '#fbbf24', 1.15);
      this.emitNetFx({ kind: 'parry', x: hitX, y: hitY, textX: defender.x, textY: defender.y - 165 });
      this.emitHud();
      return;
    }

    // 2. Check Guard Block
    const isBlocking =
      !params.unblockable &&
      defender.grounded &&
      (defender.state === 'block' || defender.state === 'blockstun');

    if (isBlocking) {
      defender.hp = Math.max(1, defender.hp - params.chipDamage);
      defender.meter = Math.min(100, defender.meter + 6);
      attacker.meter = Math.min(100, attacker.meter + params.meterGain * 0.45);
      defender.guardMeter = Math.min(100, defender.guardMeter + params.guardDamage);

      // Guard Crush!
      if (defender.guardMeter >= 100) {
        defender.guardMeter = 0;
        defender.state = 'hitstun';
        defender.hitstunTime = 0.65;
        defender.vx = pushDir * 360;
        this.hitstopTimer = 0.09;
        this.addTrauma(0.6);
        soundEngine.playHit('heavy', true);
        this.spawnRing(hitX, hitY, '#f97316', 56);
        this.spawnSparks(hitX, hitY, '#f97316', 20, 480);
        this.spawnCallout('GUARD CRUSH!', 'STAGGERED', defender.x, defender.y - 165, '#f97316', 1.15);
        this.emitNetFx({ kind: 'guard_crush', x: hitX, y: hitY, textX: defender.x, textY: defender.y - 165 });
      } else {
        defender.state = 'blockstun';
        defender.blockstunTime = params.blockstun;
        defender.vx = pushDir * params.knockbackX * 0.52;
        // Corner pushback: if defender is cornered, push attacker back cleanly
        if (
          !params.fromProjectile &&
          (defender.x <= ARENA_LEFT + defender.profile.width * 0.6 ||
            defender.x >= ARENA_RIGHT - defender.profile.width * 0.6)
        ) {
          attacker.vx = -pushDir * params.knockbackX * 0.48;
        }
        this.hitstopTimer = params.hitstop * 0.72;
        this.addTrauma(0.18);
        soundEngine.playBlock();
        this.spawnRing(hitX, hitY, '#60a5fa', 30);
        this.spawnSparks(hitX, hitY, '#93c5fd', 10, 320);
        this.emitNetFx({ kind: 'block', x: hitX, y: hitY });
      }
      this.emitHud();
      return;
    }

    // 3. Check Super Armor (Tetsuo heavy & iron ram charge absorb 1 non-super hit without flinching!)
    const defMove =
      defender.state === 'attack' && defender.currentMove
        ? defender.profile.moves[defender.currentMove]
        : null;
    const armorAbsorb = Boolean(defMove?.superArmor && params.weight !== 'super' && !params.unblockable);

    // 4. Counter Hit detection (hitting opponent during startup of an attack)
    const isCounter =
      !armorAbsorb &&
      defender.state === 'attack' &&
      defender.currentMove !== null &&
      defender.moveTime < defender.profile.moves[defender.currentMove].startup;

    // Combo damage scaling (prevents instant 1-touch infinite while keeping combos rewarding)
    const comboScale = Math.max(0.42, 1 - attacker.comboHits * 0.085);
    const counterMult = isCounter ? 1.18 : 1;
    const armorMult = armorAbsorb ? 0.6 : 1;
    const finalDamage = Math.max(10, Math.round(params.damage * comboScale * counterMult * armorMult));

    defender.hp = Math.max(0, defender.hp - finalDamage);
    defender.hitFlashTime = 0.095;
    attacker.totalDamageDealt += finalDamage;

    // First Strike bonus
    if (!this.firstStrikeAwarded && this.phase === 'FIGHTING') {
      this.firstStrikeAwarded = true;
      attacker.meter = Math.min(100, attacker.meter + 12);
      this.spawnCallout('FIRST STRIKE', '+12 SPIRIT', attacker.x, attacker.y - 170, '#f59e0b', 0.96);
    }

    // Meter gain
    attacker.meter = Math.min(100, attacker.meter + params.meterGain);
    defender.meter = Math.min(100, defender.meter + Math.round(finalDamage * 0.09));

    if (armorAbsorb) {
      this.hitstopTimer = params.hitstop * 0.7;
      this.addTrauma(0.28);
      soundEngine.playHit('medium', false);
      this.spawnSparks(hitX, hitY, '#fbbf24', 12, 340);
      this.spawnCallout('ARMORED', undefined, defender.x, defender.y - 165, '#fbbf24', 0.9);
      this.emitHud();
      return;
    }

    // Update combo counter
    attacker.comboHits += 1;
    attacker.comboDamage += finalDamage;
    attacker.comboTimer = 1.35;
    if (attacker.comboHits > attacker.maxCombo) {
      attacker.maxCombo = attacker.comboHits;
    }

    // Apply knockback & hitstun / knockdown
    defender.currentMove = null;
    defender.scaleX = 0.84;
    defender.scaleY = 1.16;

    const weightScale = 1 / defender.profile.weight;
    defender.vx = pushDir * params.knockbackX * weightScale;

    if (defender.hp <= 0 && this.phase === 'FIGHTING') {
      this.triggerKo(attacker, defender, pushDir, hitX, hitY);
      return;
    }

    if (params.knockdown || (!defender.grounded && params.knockbackY < -180)) {
      defender.state = 'knockdown';
      defender.stateTime = 0;
      defender.vy = Math.min(-260, params.knockbackY * weightScale);
      defender.grounded = false;
    } else {
      defender.state = 'hitstun';
      defender.stateTime = 0;
      defender.hitstunTime = params.hitstun * (isCounter ? 1.25 : 1);
      if (params.knockbackY < -120) {
        defender.vy = params.knockbackY * weightScale;
        defender.grounded = false;
      }
    }

    // Corner pushback on attacker
    if (
      !params.fromProjectile &&
      (defender.x <= ARENA_LEFT + defender.profile.width * 0.65 ||
        defender.x >= ARENA_RIGHT - defender.profile.width * 0.65)
    ) {
      attacker.vx = -pushDir * Math.min(260, params.knockbackX * 0.45);
    }

    // Impact juice (hitstop, trauma, sparks, slash star)
    this.hitstopTimer = params.hitstop + (isCounter ? 0.032 : 0);
    const traumaMap = { light: 0.2, medium: 0.35, heavy: 0.56, super: 0.72 };
    this.addTrauma(traumaMap[params.weight] + (isCounter ? 0.16 : 0));

    soundEngine.playHit(params.weight, isCounter);
    this.emitNetFx({
      kind: 'hit',
      x: hitX,
      y: hitY,
      color: attacker.profile.palette.accent,
      weight: params.weight,
      isCounter,
    });

    const sparkCount = params.weight === 'light' ? 10 : params.weight === 'medium' ? 15 : 22;
    this.spawnSparks(hitX, hitY, attacker.profile.palette.accent, sparkCount, params.weight === 'heavy' ? 620 : 420);
    this.spawnSlashBurst(hitX, hitY, params.weight === 'heavy' || params.weight === 'super' ? '#fef08a' : '#ffffff', params.weight);
    if (params.weight === 'heavy' || params.weight === 'super') {
      this.spawnRing(hitX, hitY, attacker.profile.palette.accent, 48);
    }

    if (params.isThrow) {
      this.spawnCallout('THROW!', undefined, hitX, hitY - 45, '#f59e0b', 1.0);
      this.emitNetFx({ kind: 'callout', text: 'THROW!', x: hitX, y: hitY - 45, color: '#f59e0b', scale: 1.0 });
    } else if (isCounter) {
      this.spawnCallout('COUNTER!', undefined, hitX, hitY - 52, '#f97316', 1.12);
      this.emitNetFx({ kind: 'callout', text: 'COUNTER!', x: hitX, y: hitY - 52, color: '#f97316', scale: 1.12 });
    }

    this.emitHud();
  }

  private triggerKo(
    winner: FighterRuntime,
    loser: FighterRuntime,
    pushDir: 1 | -1,
    hitX: number,
    hitY: number
  ): void {
    loser.hp = 0;
    loser.state = 'ko';
    loser.stateTime = 0;
    loser.currentMove = null;
    loser.vx = pushDir * 580;
    loser.vy = -440;
    loser.grounded = false;

    winner.roundWins += 1;
    winner.state = 'victory';
    winner.stateTime = 0;
    winner.currentMove = null;
    winner.vx = 0;

    this.isPerfectRound = winner.hp === winner.profile.maxHp;
    this.phase = 'ROUND_END';
    this.phaseTimer = 2.65;
    this.hitstopTimer = 0.14;
    this.slowMoTimer = 0.95;
    this.camera.flashColor = '#ffffff';
    this.camera.flashAlpha = 0.55;
    this.addTrauma(1.0);
    this.announcement = this.isPerfectRound ? 'PERFECT K.O.!' : 'K.O.!';
    this.announcementSub = `${winner.profile.name} TAKES THE ROUND`;

    soundEngine.playRoundCall('ko');
    this.emitNetFx({ kind: 'round_call', call: 'ko' });
    this.spawnSparks(hitX, hitY, '#fef08a', 36, 760);
    this.spawnRing(hitX, hitY, '#e63946', 92);
    this.spawnSlashBurst(hitX, hitY, '#ffffff', 'super');
    this.broadcastHostState();
    this.emitHud();
  }

  private resolveTimeOver(): void {
    const [p1, p2] = this.fighters;
    const p1Ratio = p1.hp / p1.profile.maxHp;
    const p2Ratio = p2.hp / p2.profile.maxHp;
    const winner = p1Ratio >= p2Ratio ? p1 : p2;
    const loser = winner === p1 ? p2 : p1;

    winner.roundWins += 1;
    winner.state = 'victory';
    winner.currentMove = null;
    loser.state = 'idle';
    loser.currentMove = null;

    this.phase = 'ROUND_END';
    this.phaseTimer = 2.4;
    this.announcement = 'TIME OVER';
    this.announcementSub = `${winner.profile.name} WINS BY DECISION`;
    soundEngine.playRoundCall('ko');
    this.emitHud();
  }

  private spawnProjectile(f: FighterRuntime, move: FighterRuntime['profile']['moves'][MoveId]): void {
    const kind: Projectile['kind'] =
      f.profile.id === 'ren' ? 'crescent' : f.profile.id === 'kaede' ? 'kunai' : 'shockwave';
    const speed = move.projectileSpeed ?? 720;
    const yPos = kind === 'shockwave' ? this.stage.floorY - 26 : f.y - 96;

    this.projectiles.push({
      id: this.nextId++,
      ownerSlot: f.slot,
      x: f.x + f.facing * 56,
      y: yPos,
      vx: f.facing * speed,
      vy: 0,
      width: kind === 'crescent' ? 56 : kind === 'kunai' ? 42 : 66,
      height: kind === 'crescent' ? 88 : kind === 'kunai' ? 24 : 58,
      damage: Math.round(move.damage * 0.85),
      chipDamage: move.chipDamage,
      hitstun: move.hitstun,
      blockstun: move.blockstun,
      knockbackX: move.knockbackX * 0.75,
      knockbackY: kind === 'shockwave' ? -290 : -110,
      color: move.projectileColor ?? f.profile.palette.accent,
      glow: f.profile.palette.glow,
      life: 1.35,
      maxLife: 1.35,
      kind,
    });
  }

  private updateProjectiles(dt: number, canAct: boolean): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;

      if (p.kind === 'shockwave' && Math.random() < 0.65) {
        this.spawnDustBurst(p.x, this.stage.floorY, '#f97316', 2);
      }

      if (p.life <= 0 || p.x < -80 || p.x > WORLD_WIDTH + 80) {
        this.projectiles.splice(i, 1);
        continue;
      }

      if (!canAct) continue;

      // Projectile vs Projectile clash
      let clashed = false;
      for (let j = i - 1; j >= 0; j--) {
        const other = this.projectiles[j];
        if (other.ownerSlot === p.ownerSlot) continue;
        if (
          rectsOverlap(
            p.x - p.width * 0.5,
            p.y - p.height * 0.5,
            p.width,
            p.height,
            other.x - other.width * 0.5,
            other.y - other.height * 0.5,
            other.width,
            other.height
          )
        ) {
          this.spawnRing((p.x + other.x) * 0.5, (p.y + other.y) * 0.5, '#fef08a', 42);
          this.spawnSparks((p.x + other.x) * 0.5, (p.y + other.y) * 0.5, '#ffffff', 16, 420);
          soundEngine.playParry();
          this.projectiles.splice(i, 1);
          this.projectiles.splice(j, 1);
          i -= 1;
          clashed = true;
          break;
        }
      }
      if (clashed) continue;

      // Projectile vs Opponent
      const defender = this.fighters[p.ownerSlot === 0 ? 1 : 0];
      const attacker = this.fighters[p.ownerSlot];
      if (defender.state === 'ko' || defender.invulnTime > 0) continue;

      const dw = defender.profile.width;
      const dh = defender.profile.height;
      if (
        rectsOverlap(
          p.x - p.width * 0.5,
          p.y - p.height * 0.5,
          p.width,
          p.height,
          defender.x - dw * 0.5,
          defender.y - dh,
          dw,
          dh
        )
      ) {
        this.applyImpact({
          attacker,
          defender,
          damage: p.damage,
          chipDamage: p.chipDamage,
          hitstun: p.hitstun,
          blockstun: p.blockstun,
          knockbackX: p.knockbackX,
          knockbackY: p.knockbackY,
          hitstop: 0.048,
          weight: 'medium',
          guardDamage: 16,
          meterGain: 9,
          knockdown: p.kind === 'shockwave',
          unblockable: false,
          hitX: p.x,
          hitY: p.y,
          isThrow: false,
          fromProjectile: true,
        });
        this.projectiles.splice(i, 1);
      }
    }
  }

  private updateCloth(f: FighterRuntime, dt: number): void {
    const anchorX = f.x - f.facing * 8;
    const anchorY = f.y - f.profile.height * 0.74 + (f.state === 'block' ? 14 : 0);
    f.cloth[0].x = anchorX;
    f.cloth[0].y = anchorY;

    const windX = -f.facing * 45 - f.vx * 0.16 + Math.sin(this.elapsedTime * 7 + f.slot) * 32;
    const segLen = 11.5;

    for (let i = 1; i < f.cloth.length; i++) {
      const prev = f.cloth[i - 1];
      const node = f.cloth[i];

      node.x += windX * dt;
      node.y += (85 + Math.cos(this.elapsedTime * 9 + i) * 18) * dt;

      const dx = node.x - prev.x;
      const dy = node.y - prev.y;
      const dist = Math.hypot(dx, dy) || 0.001;
      node.x = prev.x + (dx / dist) * segLen;
      node.y = prev.y + (dy / dist) * segLen;
    }
  }

  private updateCamera(dt: number): void {
    const [a, b] = this.fighters;
    const midX = (a.x + b.x) * 0.5;
    const midY = Math.min(a.y, b.y) - 95;
    const sep = Math.abs(a.x - b.x);

    let targetZoom = clamp(1.22 - (sep - 170) / 1450, 1.0, 1.22);
    let targetX = midX;
    let targetY = clamp(midY + 45, 290, 380);

    if (this.superFlashTimer > 0 && this.superFlashSlot !== null) {
      const focus = this.fighters[this.superFlashSlot];
      targetX = focus.x;
      targetY = focus.y - 100;
      targetZoom = 1.28;
    } else if (this.slowMoTimer > 0) {
      targetZoom = 1.26;
    }

    // Clamp camera so arena stays framed cleanly
    const halfViewW = (WORLD_WIDTH * 0.5) / targetZoom;
    targetX = clamp(targetX, halfViewW - 20, WORLD_WIDTH - halfViewW + 20);

    const smooth = Math.min(1, dt * 7.5);
    this.camera.x += (targetX - this.camera.x) * smooth;
    this.camera.y += (targetY - this.camera.y) * smooth;
    this.camera.zoom += (targetZoom - this.camera.zoom) * smooth;

    // Decaying trauma shake
    if (this.shakeTrauma > 0) {
      this.shakeTrauma = Math.max(0, this.shakeTrauma - dt * 2.9);
      const power = this.shakeTrauma * this.shakeTrauma * 22;
      this.camera.shakeX = (Math.random() * 2 - 1) * power;
      this.camera.shakeY = (Math.random() * 2 - 1) * power * 0.75;
    } else {
      this.camera.shakeX = 0;
      this.camera.shakeY = 0;
    }
  }

  private addTrauma(amount: number): void {
    this.shakeTrauma = clamp(this.shakeTrauma + amount, 0, 1);
  }

  private spawnAfterimage(f: FighterRuntime, color: string): void {
    if (this.afterimages.length > 26) {
      this.afterimages.shift();
    }
    this.afterimages.push({
      slot: f.slot,
      x: f.x,
      y: f.y,
      facing: f.facing,
      state: f.state,
      moveId: f.currentMove,
      moveTime: f.moveTime,
      alpha: 0.85,
      color,
      scaleX: f.scaleX,
      scaleY: f.scaleY,
    });
  }

  private spawnSparks(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 220) this.particles.shift();
      const ang = Math.random() * Math.PI * 2;
      const spd = speed * (0.35 + Math.random() * 0.85);
      this.particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 60,
        size: 2.5 + Math.random() * 3,
        color: i % 3 === 0 ? '#ffffff' : color,
        alpha: 1,
        life: 0.16 + Math.random() * 0.2,
        maxLife: 0.36,
        gravity: 900,
        kind: 'spark',
      });
    }
  }

  private spawnSlashBurst(x: number, y: number, color: string, weight: string): void {
    const count = weight === 'super' ? 4 : weight === 'heavy' ? 3 : 2;
    for (let i = 0; i < count; i++) {
      this.particles.push({
        x,
        y,
        vx: 0,
        vy: 0,
        size: weight === 'heavy' || weight === 'super' ? 11 : 6.5,
        length: weight === 'super' ? 125 : weight === 'heavy' ? 92 : 56,
        angle: (Math.PI / count) * i + (Math.random() - 0.5) * 0.5,
        color,
        alpha: 0.95,
        life: 0.14,
        maxLife: 0.14,
        gravity: 0,
        kind: 'slash',
      });
    }
  }

  private spawnRing(x: number, y: number, color: string, size: number): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size,
      color,
      alpha: 0.9,
      life: 0.22,
      maxLife: 0.22,
      gravity: 0,
      kind: 'ring',
    });
  }

  private spawnDustBurst(x: number, y: number, color: string, count: number): void {
    for (let i = 0; i < count; i++) {
      if (this.particles.length > 220) this.particles.shift();
      this.particles.push({
        x: x + (Math.random() - 0.5) * 26,
        y: y - 4,
        vx: (Math.random() - 0.5) * 190,
        vy: -35 - Math.random() * 110,
        size: 5 + Math.random() * 7,
        color,
        alpha: 0.45,
        life: 0.28 + Math.random() * 0.16,
        maxLife: 0.44,
        gravity: -40,
        kind: 'dust',
      });
    }
  }

  private spawnCallout(
    text: string,
    subtext: string | undefined,
    x: number,
    y: number,
    color: string,
    scale: number
  ): void {
    this.callouts.push({
      id: this.nextId++,
      text,
      subtext,
      x: clamp(x, 150, WORLD_WIDTH - 150),
      y: clamp(y, 130, 440),
      color,
      life: 0.9,
      maxLife: 0.9,
      scale,
    });
  }

  private updateAmbientParticles(dt: number): void {
    this.ambientSpawnAcc += dt;
    if (this.stage.ambientType === 'embers') {
      if (this.ambientSpawnAcc >= 0.1) {
        this.ambientSpawnAcc = 0;
        const isLeaf = Math.random() < 0.4;
        this.particles.push({
          x: Math.random() * (WORLD_WIDTH + 200) - 100,
          y: isLeaf ? -10 : this.stage.floorY + 20,
          vx: isLeaf ? -45 - Math.random() * 40 : (Math.random() - 0.35) * 55,
          vy: isLeaf ? 55 + Math.random() * 45 : -65 - Math.random() * 85,
          size: isLeaf ? 6 + Math.random() * 3 : 2 + Math.random() * 2.5,
          color: isLeaf ? '#c83e2b' : '#fbbf24',
          alpha: isLeaf ? 0.72 : 0.78,
          life: isLeaf ? 4.5 : 2.8,
          maxLife: isLeaf ? 4.5 : 2.8,
          gravity: 0,
          angle: Math.random() * Math.PI * 2,
          kind: isLeaf ? 'leaf' : 'ember',
        });
      }
    } else {
      // Storm Bridge silver rain
      while (this.ambientSpawnAcc >= 0.025) {
        this.ambientSpawnAcc -= 0.025;
        this.particles.push({
          x: Math.random() * (WORLD_WIDTH + 300) - 80,
          y: -20,
          vx: -175,
          vy: 820 + Math.random() * 180,
          size: 1.5,
          color: 'rgba(186, 230, 253, 0.55)',
          alpha: 0.55,
          life: 0.85,
          maxLife: 0.85,
          gravity: 0,
          kind: 'rain',
        });
      }
    }
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
  }

  private updateAfterimages(dt: number): void {
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].alpha -= dt * 4.4;
      if (this.afterimages[i].alpha <= 0) {
        this.afterimages.splice(i, 1);
      }
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      this.callouts[i].life -= dt;
      if (this.callouts[i].life <= 0) {
        this.callouts.splice(i, 1);
      }
    }
  }

  private emitHud(): void {
    const mapFighter = (f: FighterRuntime) => ({
      id: f.profile.id,
      name: f.profile.name,
      title: f.profile.title,
      portrait: f.profile.portrait,
      hp: Math.ceil(f.hp),
      displayHp: Math.ceil(f.displayHp),
      maxHp: f.profile.maxHp,
      meter: Math.floor(f.meter),
      guardMeter: Math.floor(f.guardMeter),
      roundWins: f.roundWins,
      comboHits: f.comboHits,
      comboDamage: f.comboDamage,
      accent: f.profile.palette.accent,
      superName: f.profile.superName,
      maxCombo: f.maxCombo,
      parriesLanded: f.parriesLanded,
      totalDamageDealt: Math.round(f.totalDamageDealt),
    });

    const superFighter = this.superFlashSlot !== null ? this.fighters[this.superFlashSlot] : null;

    this.callbacks.onHudUpdate({
      phase: this.phase,
      roundNumber: this.roundNumber,
      timer: Math.ceil(this.roundTimer),
      announcement: this.announcement,
      announcementSub: this.announcementSub,
      superFlash:
        this.superFlashTimer > 0 && superFighter
          ? {
              active: true,
              slot: superFighter.slot,
              fighterName: superFighter.profile.name,
              moveName: this.superFlashMoveName,
              portrait: superFighter.profile.portrait,
              accent: superFighter.profile.palette.accent,
            }
          : null,
      winnerSlot: this.winnerSlot,
      isPerfectRound: this.isPerfectRound,
      fighters: [mapFighter(this.fighters[0]), mapFighter(this.fighters[1])],
    });
  }
}
