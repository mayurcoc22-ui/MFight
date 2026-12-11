import type {
  Afterimage,
  Callout,
  FighterRuntime,
  MoveId,
  Particle,
  Projectile,
  StageConfig,
} from './types';

export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;

export interface CameraState {
  x: number;
  y: number;
  zoom: number;
  shakeX: number;
  shakeY: number;
  flashAlpha: number;
  flashColor: string;
}

export interface RenderContextState {
  stage: StageConfig;
  fighters: [FighterRuntime, FighterRuntime];
  projectiles: Projectile[];
  particles: Particle[];
  afterimages: Afterimage[];
  callouts: Callout[];
  camera: CameraState;
  superFlashTimer: number;
  superFlashSlot: 0 | 1 | null;
  time: number;
  isAttract: boolean;
}

interface JointPose {
  torsoLean: number;
  hipOffsetY: number;
  headTilt: number;
  leadShoulder: number;
  leadElbow: number;
  backShoulder: number;
  backElbow: number;
  leadHip: number;
  leadKnee: number;
  backHip: number;
  backKnee: number;
  weaponAngle: number;
  telegraphGlint?: boolean;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * clamp(t, 0, 1);
}

function easeOutCubic(t: number): number {
  const k = 1 - clamp(t, 0, 1);
  return 1 - k * k * k;
}

function computePose(f: FighterRuntime, time: number): JointPose {
  const breathe = Math.sin(time * 4.6 + f.slot * 2.1);

  const pose: JointPose = {
    torsoLean: 0.13,
    hipOffsetY: breathe * 2.8,
    headTilt: -0.05,
    leadShoulder: 0.48 + breathe * 0.05,
    leadElbow: -0.96,
    backShoulder: -0.56 - breathe * 0.04,
    backElbow: -1.12,
    leadHip: 0.36,
    leadKnee: 0.38,
    backHip: -0.44,
    backKnee: 0.44,
    weaponAngle: -0.52 + breathe * 0.05,
  };

  if (f.state === 'walk') {
    const stride = Math.sin(f.animPhase * 11.5);
    const movingFwd = Math.sign(f.vx) === f.facing;
    pose.torsoLean = movingFwd ? 0.26 : -0.05;
    pose.hipOffsetY = Math.abs(stride) * -5.5;
    pose.leadHip = stride * 0.56 + 0.12;
    pose.leadKnee = Math.max(0.1, -stride * 0.46 + 0.36);
    pose.backHip = -stride * 0.56 - 0.1;
    pose.backKnee = Math.max(0.1, stride * 0.46 + 0.36);
    pose.leadShoulder = 0.56 - stride * 0.24;
    pose.backShoulder = -0.5 + stride * 0.24;
    pose.weaponAngle = -0.35 - stride * 0.16;
    return pose;
  }

  if (f.state === 'dash') {
    const fwd = f.dashDir === f.facing;
    pose.torsoLean = fwd ? 0.6 : -0.36;
    pose.hipOffsetY = 14;
    pose.leadHip = fwd ? 0.76 : -0.46;
    pose.leadKnee = 0.78;
    pose.backHip = fwd ? -0.82 : 0.56;
    pose.backKnee = 0.44;
    pose.leadShoulder = fwd ? -0.95 : 0.82;
    pose.leadElbow = -0.35;
    pose.backShoulder = fwd ? -1.25 : 0.42;
    pose.weaponAngle = fwd ? -2.25 : 0.62;
    return pose;
  }

  if (f.state === 'block' || f.state === 'blockstun') {
    const push = f.state === 'blockstun' ? -0.15 : 0;
    pose.torsoLean = -0.08 + push;
    pose.hipOffsetY = 17;
    pose.leadHip = 0.48;
    pose.leadKnee = 0.74;
    pose.backHip = -0.58;
    pose.backKnee = 0.7;
    pose.leadShoulder = 0.94;
    pose.leadElbow = -1.68;
    pose.backShoulder = 0.4;
    pose.backElbow = -1.48;
    pose.weaponAngle = -1.35;
    return pose;
  }

  if (f.state === 'jump') {
    const rising = f.vy < 0;
    pose.torsoLean = rising ? 0.16 : 0.3;
    pose.hipOffsetY = rising ? -6 : 2;
    pose.leadHip = rising ? 0.88 : 0.44;
    pose.leadKnee = rising ? 1.18 : 0.7;
    pose.backHip = rising ? -0.36 : -0.56;
    pose.backKnee = rising ? 0.98 : 0.56;
    pose.leadShoulder = rising ? -0.56 : 0.52;
    pose.backShoulder = -0.92;
    pose.weaponAngle = rising ? -1.42 : -0.28;
    return pose;
  }

  if (f.state === 'hitstun') {
    pose.torsoLean = -0.46;
    pose.headTilt = -0.4;
    pose.hipOffsetY = 5;
    pose.leadShoulder = -0.78;
    pose.leadElbow = -0.3;
    pose.backShoulder = -1.12;
    pose.backElbow = -0.6;
    pose.leadHip = 0.22;
    pose.leadKnee = 0.32;
    pose.backHip = -0.52;
    pose.backKnee = 0.46;
    pose.weaponAngle = -2.15;
    return pose;
  }

  if (f.state === 'knockdown' || f.state === 'ko') {
    const t = easeOutCubic(f.stateTime / 0.25);
    pose.torsoLean = lerp(-0.4, -1.42, t);
    pose.hipOffsetY = lerp(8, 56, t);
    pose.headTilt = -0.46;
    pose.leadShoulder = lerp(-0.6, -1.5, t);
    pose.leadElbow = -0.2;
    pose.backShoulder = -1.2;
    pose.backElbow = -0.3;
    pose.leadHip = lerp(0.3, -1.1, t);
    pose.leadKnee = 0.3;
    pose.backHip = lerp(-0.4, -1.3, t);
    pose.backKnee = 0.25;
    pose.weaponAngle = -2.6;
    return pose;
  }

  if (f.state === 'wakeup') {
    const t = easeOutCubic(f.stateTime / 0.24);
    pose.torsoLean = lerp(-0.9, 0.14, t);
    pose.hipOffsetY = lerp(40, 0, t);
    pose.leadHip = lerp(-0.5, 0.34, t);
    pose.leadKnee = lerp(0.9, 0.36, t);
    return pose;
  }

  if (f.state === 'victory') {
    pose.torsoLean = -0.05;
    pose.hipOffsetY = breathe * 2;
    pose.leadShoulder = -1.18;
    pose.leadElbow = -0.32;
    pose.backShoulder = -0.52;
    pose.backElbow = -0.9;
    pose.weaponAngle = -1.55;
    return pose;
  }

  if (f.state === 'attack' && f.currentMove) {
    const move = f.profile.moves[f.currentMove];
    const t = f.moveTime;
    const isStartup = t < move.startup;
    const isActive = t >= move.startup && t <= move.startup + move.active;
    const startupP = clamp(t / Math.max(0.01, move.startup), 0, 1);
    const activeP = clamp((t - move.startup) / Math.max(0.01, move.active), 0, 1);
    const recP = clamp((t - move.startup - move.active) / Math.max(0.01, move.recovery), 0, 1);

    const m: MoveId = f.currentMove;

    if (m === 'light1') {
      if (isStartup) {
        pose.torsoLean = lerp(0.1, -0.06, startupP);
        pose.leadShoulder = lerp(0.45, -0.5, startupP);
        pose.leadElbow = -1.2;
        pose.weaponAngle = -1.32;
      } else if (isActive) {
        pose.torsoLean = 0.36;
        pose.leadShoulder = lerp(-0.4, 1.35, activeP);
        pose.leadElbow = -0.14;
        pose.weaponAngle = lerp(-1.2, 0.24, activeP);
      } else {
        pose.torsoLean = lerp(0.36, 0.13, recP);
        pose.leadShoulder = lerp(1.35, 0.48, recP);
        pose.leadElbow = lerp(-0.14, -0.96, recP);
        pose.weaponAngle = lerp(0.24, -0.52, recP);
      }
    } else if (m === 'light2') {
      if (isStartup) {
        pose.torsoLean = 0.26;
        pose.leadShoulder = 1.22;
        pose.leadElbow = -0.35;
        pose.weaponAngle = 0.72;
      } else if (isActive) {
        pose.torsoLean = 0.2;
        pose.leadShoulder = lerp(1.25, -0.72, activeP);
        pose.leadElbow = -0.25;
        pose.weaponAngle = lerp(0.88, -1.42, activeP);
      } else {
        pose.torsoLean = lerp(0.2, 0.13, recP);
        pose.leadShoulder = lerp(-0.72, 0.48, recP);
        pose.weaponAngle = lerp(-1.42, -0.52, recP);
      }
    } else if (m === 'light3') {
      if (isStartup) {
        pose.torsoLean = -0.22;
        pose.leadHip = 0.92;
        pose.leadKnee = 1.12;
      } else if (isActive) {
        pose.torsoLean = -0.34;
        pose.leadHip = lerp(0.92, 1.56, activeP);
        pose.leadKnee = 0.08;
        pose.leadShoulder = 0.94;
        pose.weaponAngle = 0.16;
      } else {
        pose.torsoLean = lerp(-0.34, 0.13, recP);
        pose.leadHip = lerp(1.56, 0.36, recP);
        pose.leadKnee = lerp(0.08, 0.38, recP);
      }
    } else if (m === 'heavy' || m === 'special') {
      if (isStartup) {
        pose.torsoLean = lerp(0.1, -0.38, startupP);
        pose.hipOffsetY = lerp(0, 15, startupP);
        pose.leadShoulder = lerp(0.4, -1.68, startupP);
        pose.leadElbow = -0.58;
        pose.backShoulder = -1.32;
        pose.weaponAngle = -2.28;
        pose.telegraphGlint = startupP > 0.32;
      } else if (isActive) {
        pose.torsoLean = lerp(-0.2, 0.56, activeP);
        pose.hipOffsetY = 11;
        pose.leadShoulder = lerp(-1.62, 1.4, easeOutCubic(activeP));
        pose.leadElbow = -0.1;
        pose.leadHip = 0.74;
        pose.leadKnee = 0.58;
        pose.backHip = -0.74;
        pose.weaponAngle = lerp(-2.12, 0.68, easeOutCubic(activeP));
      } else {
        pose.torsoLean = lerp(0.56, 0.13, recP);
        pose.hipOffsetY = lerp(11, 0, recP);
        pose.leadShoulder = lerp(1.4, 0.48, recP);
        pose.leadElbow = lerp(-0.1, -0.96, recP);
        pose.weaponAngle = lerp(0.68, -0.52, recP);
      }
    } else if (m === 'antiAir') {
      if (isStartup) {
        pose.torsoLean = 0.36;
        pose.hipOffsetY = 23;
        pose.leadShoulder = 1.12;
        pose.weaponAngle = 0.92;
        pose.telegraphGlint = true;
      } else if (isActive) {
        pose.torsoLean = -0.18;
        pose.hipOffsetY = -12;
        pose.leadShoulder = lerp(1.12, -1.68, activeP);
        pose.leadElbow = -0.1;
        pose.leadHip = 0.94;
        pose.leadKnee = 0.96;
        pose.weaponAngle = lerp(0.82, -1.88, activeP);
      } else {
        pose.torsoLean = lerp(-0.18, 0.13, recP);
        pose.leadShoulder = lerp(-1.68, 0.48, recP);
      }
    } else if (m === 'airLight' || m === 'airHeavy') {
      pose.torsoLean = 0.4;
      pose.leadHip = 0.82;
      pose.leadKnee = 0.92;
      pose.backHip = -0.52;
      pose.backKnee = 0.72;
      if (isStartup) {
        pose.leadShoulder = -1.32;
        pose.weaponAngle = -1.92;
      } else {
        pose.leadShoulder = lerp(-1.22, 1.38, activeP);
        pose.leadElbow = -0.14;
        pose.weaponAngle = lerp(-1.62, 0.86, activeP);
      }
    } else if (m === 'throw') {
      pose.torsoLean = isActive ? 0.44 : 0.2;
      pose.leadShoulder = isActive ? 1.48 : 0.92;
      pose.leadElbow = -0.24;
      pose.backShoulder = isActive ? 1.12 : 0.52;
      pose.backElbow = -0.4;
      pose.weaponAngle = -1.42;
    } else if (m === 'super') {
      const flurry = Math.sin(t * 48);
      pose.torsoLean = 0.5;
      pose.hipOffsetY = 12;
      pose.leadHip = 0.78;
      pose.leadKnee = 0.62;
      pose.backHip = -0.78;
      pose.leadShoulder = 0.42 + flurry * 1.18;
      pose.leadElbow = -0.24;
      pose.backShoulder = -0.32 - flurry * 0.92;
      pose.weaponAngle = flurry * 1.48;
      pose.telegraphGlint = isStartup;
    }
  }

  return pose;
}

export class FightingRenderer {
  private stageImages = new Map<string, HTMLImageElement>();

  public preloadStage(url: string): void {
    if (this.stageImages.has(url)) return;
    const img = new Image();
    img.src = url;
    this.stageImages.set(url, img);
  }

  public render(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    state: RenderContextState
  ): void {
    const scaleX = width / WORLD_WIDTH;
    const scaleY = height / WORLD_HEIGHT;
    const baseScale = Math.max(scaleX, scaleY);
    const offsetX = (width - WORLD_WIDTH * baseScale) * 0.5;
    const offsetY = (height - WORLD_HEIGHT * baseScale) * 0.5;

    ctx.save();
    ctx.fillStyle = '#090a0e';
    ctx.fillRect(0, 0, width, height);

    ctx.translate(offsetX, offsetY);
    ctx.scale(baseScale, baseScale);

    const { camera } = state;
    ctx.save();
    ctx.translate(WORLD_WIDTH * 0.5 + camera.shakeX, WORLD_HEIGHT * 0.5 + camera.shakeY);
    ctx.scale(camera.zoom, camera.zoom);
    ctx.translate(-camera.x, -camera.y);

    // 1. Stage Background
    this.drawStage(ctx, state.stage, state.camera, state.time);

    // 2. Super Flash dramatic dark backdrop + radial speedlines
    if (state.superFlashTimer > 0) {
      this.drawSuperBackdrop(ctx, state);
    }

    // 3. Fighter Shadows & Floor Reflections
    this.drawFighterShadows(ctx, state.fighters, state.stage);

    // 4. Afterimages
    for (const ghost of state.afterimages) {
      const f = state.fighters[ghost.slot];
      this.drawAfterimage(ctx, ghost, f);
    }

    // 5. Fighters (active attacker drawn on top)
    const [f0, f1] = state.fighters;
    const drawOrder: FighterRuntime[] =
      f0.state === 'attack' && f1.state !== 'attack' ? [f1, f0] : [f0, f1];
    const rimColor = state.stage.ambientType === 'embers' ? '#ffb06b' : '#93c5fd';
    for (const fighter of drawOrder) {
      this.drawFighter(ctx, fighter, state.time, rimColor, !state.isAttract);
    }

    // 6. Projectiles
    for (const proj of state.projectiles) {
      this.drawProjectile(ctx, proj, state.time);
    }

    // 7. Particles
    this.drawParticles(ctx, state.particles);

    // 8. World-space Callouts
    this.drawCallouts(ctx, state.callouts);

    ctx.restore();

    // 9. Fullscreen impact flash overlay
    if (camera.flashAlpha > 0.01) {
      ctx.fillStyle = camera.flashColor;
      ctx.globalAlpha = clamp(camera.flashAlpha, 0, 0.72);
      ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);
      ctx.globalAlpha = 1;
    }

    // 10. Subtle edge vignette
    const vig = ctx.createRadialGradient(
      WORLD_WIDTH * 0.5,
      WORLD_HEIGHT * 0.46,
      WORLD_WIDTH * 0.34,
      WORLD_WIDTH * 0.5,
      WORLD_HEIGHT * 0.5,
      WORLD_WIDTH * 0.72
    );
    vig.addColorStop(0, 'rgba(0,0,0,0)');
    vig.addColorStop(1, state.isAttract ? 'rgba(8,9,13,0.68)' : 'rgba(8,9,13,0.38)');
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, WORLD_WIDTH, WORLD_HEIGHT);

    ctx.restore();
  }

  private drawStage(
    ctx: CanvasRenderingContext2D,
    stage: StageConfig,
    camera: CameraState,
    time: number
  ): void {
    this.preloadStage(stage.backgroundUrl);
    const img = this.stageImages.get(stage.backgroundUrl);

    const padX = 220;
    const padY = 140;
    const drawW = WORLD_WIDTH + padX * 2;
    const drawH = WORLD_HEIGHT + padY * 2;
    const parallaxX = (camera.x - WORLD_WIDTH * 0.5) * 0.14;

    if (img && img.complete && img.naturalWidth > 0) {
      ctx.drawImage(img, -padX + parallaxX, -padY * 0.6, drawW, drawH * 0.94);
    } else {
      const grad = ctx.createLinearGradient(0, -padY, 0, WORLD_HEIGHT + padY);
      grad.addColorStop(0, stage.skyTop);
      grad.addColorStop(0.68, stage.skyBottom);
      grad.addColorStop(1, stage.floorColor);
      ctx.fillStyle = grad;
      ctx.fillRect(-padX, -padY, drawW, drawH);
    }

    const legibilityGrad = ctx.createLinearGradient(0, 140, 0, WORLD_HEIGHT + 80);
    legibilityGrad.addColorStop(0, 'rgba(10, 10, 16, 0.16)');
    legibilityGrad.addColorStop(0.62, 'rgba(10, 10, 16, 0.25)');
    legibilityGrad.addColorStop(0.8, 'rgba(12, 11, 16, 0.54)');
    legibilityGrad.addColorStop(1, 'rgba(8, 8, 12, 0.88)');
    ctx.fillStyle = legibilityGrad;
    ctx.fillRect(-padX, -padY, drawW, drawH);

    // Subtle ground horizon line
    const floorY = stage.floorY;
    ctx.save();
    ctx.strokeStyle =
      stage.ambientType === 'embers'
        ? 'rgba(255, 198, 142, 0.22)'
        : 'rgba(147, 197, 253, 0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(40, floorY);
    ctx.lineTo(WORLD_WIDTH - 40, floorY);
    ctx.stroke();

    // Corner pressure shimmer
    const pulse = 0.2 + Math.sin(time * 4) * 0.08;
    const leftGrad = ctx.createLinearGradient(45, 0, 130, 0);
    leftGrad.addColorStop(0, `rgba(230, 57, 70, ${pulse})`);
    leftGrad.addColorStop(1, 'rgba(230, 57, 70, 0)');
    ctx.fillStyle = leftGrad;
    ctx.fillRect(45, floorY - 190, 85, 190);

    const rightGrad = ctx.createLinearGradient(WORLD_WIDTH - 45, 0, WORLD_WIDTH - 130, 0);
    rightGrad.addColorStop(0, `rgba(230, 57, 70, ${pulse})`);
    rightGrad.addColorStop(1, 'rgba(230, 57, 70, 0)');
    ctx.fillStyle = rightGrad;
    ctx.fillRect(WORLD_WIDTH - 130, floorY - 190, 85, 190);
    ctx.restore();
  }

  private drawSuperBackdrop(ctx: CanvasRenderingContext2D, state: RenderContextState): void {
    const slot = state.superFlashSlot ?? 0;
    const f = state.fighters[slot];
    const alpha = clamp(state.superFlashTimer / 0.34, 0, 1);

    ctx.save();
    ctx.fillStyle = `rgba(6, 7, 12, ${0.82 * alpha})`;
    ctx.fillRect(-300, -200, WORLD_WIDTH + 600, WORLD_HEIGHT + 400);

    const cx = f.x;
    const cy = f.y - 90;
    ctx.strokeStyle = f.profile.palette.accent;
    ctx.globalAlpha = 0.6 * alpha;
    for (let i = 0; i < 32; i++) {
      const ang = (i / 32) * Math.PI * 2 + state.time * 2.5;
      const innerR = 90 + (i % 3) * 26;
      const outerR = 820;
      ctx.lineWidth = i % 2 === 0 ? 3.5 : 1.5;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(ang) * innerR, cy + Math.sin(ang) * innerR);
      ctx.lineTo(cx + Math.cos(ang) * outerR, cy + Math.sin(ang) * outerR);
      ctx.stroke();
    }

    ctx.globalAlpha = 0.78 * alpha;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(cx, cy, 85 + (1 - alpha) * 145, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawFighterShadows(
    ctx: CanvasRenderingContext2D,
    fighters: [FighterRuntime, FighterRuntime],
    stage: StageConfig
  ): void {
    const floorY = stage.floorY;
    for (const f of fighters) {
      const altitude = Math.max(0, floorY - f.y);
      const scale = clamp(1 - altitude / 420, 0.32, 1);
      ctx.save();

      // Subtle wet-stone or ember floor glow bounce
      const bounceGrad = ctx.createRadialGradient(
        f.x,
        floorY + 12,
        6,
        f.x,
        floorY + 12,
        f.profile.width * 1.15 * scale
      );
      bounceGrad.addColorStop(
        0,
        f.meter >= 100
          ? `${f.profile.palette.accent}55`
          : stage.ambientType === 'rain'
            ? 'rgba(147, 197, 253, 0.16)'
            : 'rgba(249, 115, 22, 0.14)'
      );
      bounceGrad.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = bounceGrad;
      ctx.fillRect(f.x - 100, floorY - 12, 200, 48);

      // Core dark contact shadow
      ctx.fillStyle = 'rgba(0, 0, 0, 0.62)';
      ctx.beginPath();
      ctx.ellipse(
        f.x,
        floorY + 6,
        f.profile.width * 0.78 * scale,
        12 * scale,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Super Ready radiant foot aura
      if (f.meter >= 100 && f.state !== 'ko') {
        ctx.strokeStyle = '#fbbf24';
        ctx.lineWidth = 2.6;
        ctx.globalAlpha = 0.75;
        ctx.beginPath();
        ctx.ellipse(
          f.x,
          floorY + 5,
          f.profile.width * 0.92 * scale,
          14 * scale,
          0,
          0,
          Math.PI * 2
        );
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private drawAfterimage(
    ctx: CanvasRenderingContext2D,
    ghost: Afterimage,
    refFighter: FighterRuntime
  ): void {
    ctx.save();
    ctx.globalAlpha = ghost.alpha * 0.4;
    ctx.translate(ghost.x, ghost.y);
    ctx.scale(ghost.facing * ghost.scaleX, ghost.scaleY);

    const h = refFighter.profile.height;
    const w = refFighter.profile.width;
    ctx.fillStyle = ghost.color;
    ctx.beginPath();
    ctx.moveTo(-w * 0.34, -h * 0.25);
    ctx.lineTo(-w * 0.42, -h * 0.78);
    ctx.lineTo(w * 0.4, -h * 0.78);
    ctx.lineTo(w * 0.32, -h * 0.25);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.arc(4, -h * 0.88, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.lineWidth = 11;
    ctx.strokeStyle = ghost.color;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-8, -h * 0.3);
    ctx.lineTo(-24, -4);
    ctx.moveTo(9, -h * 0.3);
    ctx.lineTo(24, -4);
    ctx.stroke();
    ctx.restore();
  }

  private drawTaperedSegment(
    ctx: CanvasRenderingContext2D,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    r1: number,
    r2: number,
    fillColor: string,
    shadeColor: string,
    rimColor: string | null,
    flash: boolean
  ): void {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(x1 + nx * r1, y1 + ny * r1);
    ctx.lineTo(x2 + nx * r2, y2 + ny * r2);
    ctx.arc(x2, y2, r2, Math.atan2(ny, nx), Math.atan2(-ny, -nx));
    ctx.lineTo(x1 - nx * r1, y1 - ny * r1);
    ctx.arc(x1, y1, r1, Math.atan2(-ny, -nx), Math.atan2(ny, nx));
    ctx.closePath();

    ctx.fillStyle = flash ? '#ffffff' : fillColor;
    ctx.fill();

    // Cel-shaded inner shadow band along back half
    if (!flash) {
      ctx.save();
      ctx.clip();
      ctx.fillStyle = shadeColor;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.lineTo(x2 - nx * (r2 + 4), y2 - ny * (r2 + 4));
      ctx.lineTo(x1 - nx * (r1 + 4), y1 - ny * (r1 + 4));
      ctx.closePath();
      ctx.fill();

      // Crisp specular rim highlight on forward edge
      if (rimColor) {
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 2;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(x1 + nx * (r1 - 1.2), y1 + ny * (r1 - 1.2));
        ctx.lineTo(x2 + nx * (r2 - 1.2), y2 + ny * (r2 - 1.2));
        ctx.stroke();
      }
      ctx.restore();
    }

    // Hand-inked outline
    ctx.strokeStyle = '#090a0f';
    ctx.lineWidth = 2.8;
    ctx.lineJoin = 'round';
    ctx.stroke();
    ctx.restore();
  }

  private drawFighter(
    ctx: CanvasRenderingContext2D,
    f: FighterRuntime,
    time: number,
    rimColor: string,
    showMarker: boolean
  ): void {
    const pose = computePose(f, time);
    const p = f.profile.palette;
    const isHeavyMonk = f.profile.id === 'tetsuo';
    const isShinobi = f.profile.id === 'kaede';
    const isRonin = f.profile.id === 'ren';
    const scaleFactor = f.profile.height / 146;
    const flash = f.hitFlashTime > 0;
    const ink = '#090a0f';

    // 1. Flowing scarf / braided silver ponytail / sash in world space
    if (f.cloth.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      if (isShinobi) {
        // Kaede's articulated silver-white shinobi braid with indigo ties!
        for (let i = 0; i < f.cloth.length - 1; i++) {
          const a = f.cloth[i];
          const b = f.cloth[i + 1];
          const r = Math.max(3.5, 9 - i * 1.1);
          this.drawTaperedSegment(
            ctx,
            a.x,
            a.y,
            b.x,
            b.y,
            r,
            r * 0.78,
            p.hair,
            '#94a3b8',
            '#ffffff',
            flash
          );
          if (!flash && i === f.cloth.length - 2) {
            // Amber ribbon tie at braid tip
            ctx.fillStyle = p.accent;
            ctx.beginPath();
            ctx.arc(b.x, b.y, 4, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        // Layered flowing scarf / cape ribbon with dark ink border & bright top fold
        ctx.beginPath();
        ctx.moveTo(f.cloth[0].x, f.cloth[0].y);
        for (let i = 1; i < f.cloth.length; i++) {
          ctx.lineTo(f.cloth[i].x, f.cloth[i].y);
        }
        ctx.strokeStyle = ink;
        ctx.lineWidth = isHeavyMonk ? 14 : 18;
        ctx.stroke();

        ctx.strokeStyle = flash ? '#ffffff' : p.cloth;
        ctx.lineWidth = isHeavyMonk ? 9 : 13;
        ctx.stroke();

        if (!flash) {
          ctx.strokeStyle = p.accent;
          ctx.lineWidth = 3.5;
          ctx.globalAlpha = 0.72;
          ctx.beginPath();
          ctx.moveTo(f.cloth[0].x, f.cloth[0].y - 2);
          for (let i = 1; i < f.cloth.length; i++) {
            ctx.lineTo(f.cloth[i].x, f.cloth[i].y - 2);
          }
          ctx.stroke();
        }
      }
      ctx.restore();
    }

    // 2. Glowing weapon motion-blur ribbon in world space
    if (f.weaponTrail.length > 1) {
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 0; i < f.weaponTrail.length - 1; i++) {
        const pt = f.weaponTrail[i];
        const next = f.weaponTrail[i + 1];
        const ratio = clamp(pt.life / pt.maxLife, 0, 1);
        ctx.strokeStyle = pt.color;
        ctx.globalAlpha = ratio * 0.82;
        ctx.lineWidth = Math.max(2.5, pt.width * ratio);
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(next.x, next.y);
        ctx.stroke();

        ctx.strokeStyle = '#ffffff';
        ctx.globalAlpha = ratio * 0.55;
        ctx.lineWidth = Math.max(1.2, pt.width * 0.3 * ratio);
        ctx.stroke();
      }
      ctx.restore();
    }

    ctx.save();
    ctx.translate(f.x, f.y);
    ctx.scale(f.facing * f.scaleX, f.scaleY);

    const hipX = 0;
    const hipY = -66 * scaleFactor + pose.hipOffsetY;
    const torsoLen = 49 * scaleFactor;
    const shoulderX = hipX + Math.sin(pose.torsoLean) * torsoLen;
    const shoulderY = hipY - Math.cos(pose.torsoLean) * torsoLen;
    const headX = shoulderX + Math.sin(pose.torsoLean + pose.headTilt) * 20 * scaleFactor;
    const headY = shoulderY - Math.cos(pose.torsoLean + pose.headTilt) * 20 * scaleFactor;

    const thighLen = 35 * scaleFactor;
    const shinLen = 34 * scaleFactor;
    const upperArmLen = 29 * scaleFactor;
    const foreArmLen = 27 * scaleFactor;

    const thighR1 = isHeavyMonk ? 14.5 : isShinobi ? 9.5 : 13;
    const thighR2 = isHeavyMonk ? 11 : isShinobi ? 7.2 : 10.5;
    const shinR1 = isHeavyMonk ? 10 : isShinobi ? 6.8 : 8;
    const shinR2 = isHeavyMonk ? 7.5 : isShinobi ? 5 : 6;
    const armR1 = isHeavyMonk ? 12.5 : isShinobi ? 6.8 : 8.5;
    const armR2 = isHeavyMonk ? 9.5 : isShinobi ? 5.2 : 6.4;

    // Super armor / Super Ready energy aura
    const activeMove =
      f.state === 'attack' && f.currentMove ? f.profile.moves[f.currentMove] : null;
    if (activeMove?.superArmor) {
      ctx.save();
      ctx.strokeStyle = '#f97316';
      ctx.lineWidth = 4.5;
      ctx.globalAlpha = 0.78;
      ctx.beginPath();
      ctx.ellipse(shoulderX, hipY - 22, 50 * scaleFactor, 78 * scaleFactor, 0, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // === BACK LEG ===
    const bKneeX = hipX + Math.sin(pose.backHip) * thighLen;
    const bKneeY = hipY + Math.cos(pose.backHip) * thighLen;
    const bFootX = bKneeX + Math.sin(pose.backHip - pose.backKnee) * shinLen;
    const bFootY = Math.min(0, bKneeY + Math.cos(pose.backHip - pose.backKnee) * shinLen);

    this.drawTaperedSegment(
      ctx,
      hipX - 4,
      hipY,
      bKneeX,
      bKneeY,
      thighR1,
      thighR2,
      p.secondary,
      '#0c0d14',
      null,
      flash
    );
    this.drawTaperedSegment(
      ctx,
      bKneeX,
      bKneeY,
      bFootX,
      bFootY,
      shinR1,
      shinR2,
      isShinobi ? '#1e293b' : '#26242f',
      '#0e1017',
      null,
      flash
    );
    this.drawBoot(ctx, bFootX, bFootY, isShinobi ? '#334155' : '#18181f', flash);

    // === BACK ARM ===
    const bElbowX = shoulderX + Math.sin(pose.backShoulder) * upperArmLen;
    const bElbowY = shoulderY + Math.cos(pose.backShoulder) * upperArmLen;
    const bHandX = bElbowX + Math.sin(pose.backShoulder + pose.backElbow) * foreArmLen;
    const bHandY = bElbowY + Math.cos(pose.backShoulder + pose.backElbow) * foreArmLen;

    this.drawTaperedSegment(
      ctx,
      shoulderX - 5,
      shoulderY + 3,
      bElbowX,
      bElbowY,
      armR1 * 0.92,
      armR2 * 0.92,
      isHeavyMonk ? p.skin : p.secondary,
      '#14151e',
      null,
      flash
    );
    this.drawTaperedSegment(
      ctx,
      bElbowX,
      bElbowY,
      bHandX,
      bHandY,
      armR2 * 0.95,
      armR2 * 0.75,
      isHeavyMonk ? '#475569' : isShinobi ? '#e2e8f0' : p.skin,
      '#1c1917',
      null,
      flash
    );

    // Kaede off-hand throwing kunai
    if (isShinobi) {
      this.drawKunai(ctx, bHandX, bHandY, pose.backShoulder + 0.45, flash);
    }

    // Tetsuo back iron gauntlet
    if (isHeavyMonk) {
      this.drawWarGauntlet(ctx, bHandX, bHandY, 12.5, false, flash);
    }

    // === LEAD LEG ===
    const lKneeX = hipX + Math.sin(pose.leadHip) * thighLen;
    const lKneeY = hipY + Math.cos(pose.leadHip) * thighLen;
    const lFootX = lKneeX + Math.sin(pose.leadHip - pose.leadKnee) * shinLen;
    const lFootY = Math.min(0, lKneeY + Math.cos(pose.leadHip - pose.leadKnee) * shinLen);

    this.drawTaperedSegment(
      ctx,
      hipX + 5,
      hipY,
      lKneeX,
      lKneeY,
      thighR1 + 1.5,
      thighR2 + 1,
      p.primary,
      p.secondary,
      rimColor,
      flash
    );
    // White wrapped shin kyahan for Ren, golden shin lacing for Kaede, iron greaves for Tetsuo
    this.drawTaperedSegment(
      ctx,
      lKneeX,
      lKneeY,
      lFootX,
      lFootY,
      shinR1 + 0.6,
      shinR2 + 0.4,
      isRonin ? '#cbd5e1' : isHeavyMonk ? '#475569' : '#243050',
      '#181c28',
      rimColor,
      flash
    );
    this.drawBoot(ctx, lFootX, lFootY, isShinobi ? '#38bdf8' : '#26232b', flash);

    // === TORSO / LAYERED KIMONO / ARMOR ===
    ctx.save();
    ctx.translate(hipX, hipY);
    ctx.rotate(pose.torsoLean);
    const torsoW = isHeavyMonk ? 48 : isShinobi ? 29 : 36;
    const torsoH = torsoLen + 10;

    // Flowing hakama waist skirt flap
    if (!flash) {
      ctx.fillStyle = p.secondary;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.moveTo(-torsoW * 0.56, -2);
      ctx.lineTo(-torsoW * 0.72, 18);
      ctx.lineTo(torsoW * 0.68, 16);
      ctx.lineTo(torsoW * 0.52, -2);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }

    // Main Torso Body with cel-shaded gradient
    const torsoGrad = ctx.createLinearGradient(-torsoW * 0.6, 0, torsoW * 0.6, 0);
    torsoGrad.addColorStop(0, p.secondary);
    torsoGrad.addColorStop(0.65, p.primary);
    torsoGrad.addColorStop(1, p.primary);

    ctx.fillStyle = flash ? '#ffffff' : torsoGrad;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-torsoW * 0.52, 4);
    ctx.quadraticCurveTo(-torsoW * 0.68, -torsoH * 0.5, -torsoW * 0.72, -torsoH + 5);
    ctx.lineTo(torsoW * 0.72, -torsoH + 5);
    ctx.quadraticCurveTo(torsoW * 0.64, -torsoH * 0.5, torsoW * 0.5, 4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Rim-light forward torso edge
      ctx.strokeStyle = rimColor;
      ctx.lineWidth = 2.2;
      ctx.globalAlpha = 0.52;
      ctx.beginPath();
      ctx.moveTo(torsoW * 0.68, -torsoH + 7);
      ctx.quadraticCurveTo(torsoW * 0.6, -torsoH * 0.5, torsoW * 0.48, 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      // Character-specific chest & belt craft
      if (isHeavyMonk) {
        // Exposed sculpted muscular chest V-opening
        ctx.fillStyle = p.skin;
        ctx.beginPath();
        ctx.moveTo(-10, -torsoH + 6);
        ctx.lineTo(14, -torsoH + 6);
        ctx.lineTo(4, -torsoH * 0.35);
        ctx.closePath();
        ctx.fill();

        // Heavy brass prayer beads (juzu) with specular gleam
        for (let b = -3; b <= 3; b++) {
          const bx = b * 7.2;
          const by = -torsoH + 15 + Math.abs(b) * 2.4;
          ctx.fillStyle = '#ca8a04';
          ctx.strokeStyle = ink;
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(bx, by, 5.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.fillStyle = '#fef08a';
          ctx.beginPath();
          ctx.arc(bx + 1.4, by - 1.4, 1.7, 0, Math.PI * 2);
          ctx.fill();
        }

        // Riveted iron shoulder pauldron
        ctx.fillStyle = '#475569';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(-torsoW * 0.54, -torsoH + 10, 16, 12, -0.35, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#94a3b8';
        ctx.beginPath();
        ctx.arc(-torsoW * 0.54, -torsoH + 7, 2.2, 0, Math.PI * 2);
        ctx.arc(-torsoW * 0.42, -torsoH + 11, 2.2, 0, Math.PI * 2);
        ctx.fill();
      } else if (isShinobi) {
        // Indigo vest golden trim & waist sash
        ctx.strokeStyle = '#f59e0b';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-torsoW * 0.38, -torsoH + 6);
        ctx.lineTo(torsoW * 0.14, -6);
        ctx.moveTo(torsoW * 0.36, -torsoH + 6);
        ctx.lineTo(-torsoW * 0.1, -6);
        ctx.stroke();
      } else {
        // Ren's crisp diagonal kimono lapel + white chest sarashi + crimson collar scarf
        ctx.fillStyle = '#e2e8f0';
        ctx.beginPath();
        ctx.moveTo(-7, -torsoH + 6);
        ctx.lineTo(9, -torsoH + 6);
        ctx.lineTo(3, -torsoH * 0.44);
        ctx.closePath();
        ctx.fill();

        ctx.strokeStyle = p.cloth;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(-torsoW * 0.42, -torsoH + 6);
        ctx.lineTo(torsoW * 0.28, -4);
        ctx.stroke();

        // Layered crimson collar scarf wrap
        ctx.fillStyle = p.cloth;
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.roundRect(-torsoW * 0.58, -torsoH + 1, torsoW * 1.16, 12, 5);
        ctx.fill();
        ctx.stroke();
      }

      // Sculpted Obi Waist Belt
      ctx.fillStyle = p.accent;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.fillRect(-torsoW * 0.55, -10, torsoW * 1.1, 11);
      ctx.strokeRect(-torsoW * 0.55, -10, torsoW * 1.1, 11);

      // Ren's katana scabbard (saya) slung at his hip
      if (isRonin) {
        ctx.strokeStyle = '#18181b';
        ctx.lineWidth = 5.5;
        ctx.beginPath();
        ctx.moveTo(-36, 4);
        ctx.lineTo(14, -10);
        ctx.stroke();
        ctx.strokeStyle = '#e63946';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(-34, 3);
        ctx.lineTo(-22, 0);
        ctx.stroke();
      }
    }
    ctx.restore();

    // === DETAILED ANIME HEAD & HAIR ===
    const headR = isHeavyMonk ? 17.5 : isShinobi ? 14.5 : 15.8;
    ctx.save();
    ctx.translate(headX, headY);
    ctx.rotate(pose.headTilt);

    // Sculpted jaw profile
    ctx.fillStyle = flash ? '#ffffff' : p.skin;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 2.8;
    ctx.beginPath();
    ctx.arc(0, -1, headR * 0.94, Math.PI * 0.55, Math.PI * 2.15);
    ctx.lineTo(headR * 0.98, 4);
    ctx.lineTo(headR * 0.35, headR * 0.98);
    ctx.lineTo(-headR * 0.38, headR * 0.85);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Subtle cheek shading
      ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
      ctx.beginPath();
      ctx.arc(-3, 2, headR * 0.72, Math.PI * 0.5, Math.PI * 1.6);
      ctx.fill();

      // Hair & Character Headgear
      ctx.fillStyle = p.hair;
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      if (isHeavyMonk) {
        // Weathered silver hair + topknot + full sculpted beard
        ctx.beginPath();
        ctx.arc(-2, -4, headR * 0.95, Math.PI * 0.88, Math.PI * 2.02);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Topknot bun
        ctx.beginPath();
        ctx.arc(-11, -headR + 1, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        // Sculpted warrior beard
        ctx.beginPath();
        ctx.moveTo(1, 4);
        ctx.lineTo(15, 7);
        ctx.lineTo(11, 18);
        ctx.lineTo(2, 22);
        ctx.lineTo(-8, 15);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      } else if (isShinobi) {
        // Swept silver shinobi hair + indigo forehead wrap
        ctx.beginPath();
        ctx.arc(-2, -3, headR + 1, Math.PI * 0.82, Math.PI * 2.12);
        ctx.lineTo(headR + 4, -5);
        ctx.lineTo(headR * 0.4, -10);
        ctx.lineTo(-headR - 8, -3);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Indigo headband + cyan edge
        ctx.fillStyle = '#1e293b';
        ctx.fillRect(-headR, -9, headR * 2, 5.5);
        ctx.fillStyle = '#38bdf8';
        ctx.fillRect(-headR, -9, headR * 2, 1.8);
      } else {
        // Ren's multi-spike windswept dark ronin hair with sunset rim highlight
        ctx.beginPath();
        ctx.moveTo(-headR - 10, -2);
        ctx.lineTo(-headR - 4, -13);
        ctx.lineTo(-4, -headR - 7);
        ctx.lineTo(6, -headR - 4);
        ctx.lineTo(headR + 5, -9);
        ctx.lineTo(headR * 0.72, -3);
        ctx.lineTo(headR * 0.25, -8);
        ctx.lineTo(-headR * 0.55, 2);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Hair rim highlight
        ctx.strokeStyle = rimColor;
        ctx.lineWidth = 1.8;
        ctx.globalAlpha = 0.65;
        ctx.beginPath();
        ctx.moveTo(-4, -headR - 5);
        ctx.lineTo(headR + 3, -9);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Subtle crimson cheek scar
        ctx.strokeStyle = '#991b1b';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(4, 3);
        ctx.lineTo(9, 7);
        ctx.stroke();
      }

      // Fierce furrowed brow + expressive glowing eye
      ctx.strokeStyle = ink;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(3, -5.5);
      ctx.lineTo(12, -3.5);
      ctx.stroke();

      ctx.fillStyle = f.meter >= 100 ? '#fbbf24' : '#fff7ed';
      ctx.beginPath();
      ctx.moveTo(5, -2.5);
      ctx.lineTo(11.5, -2.5);
      ctx.lineTo(10, 0.2);
      ctx.lineTo(5.5, 0.2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    // === LEAD ARM + PRIMARY WEAPON ===
    const lElbowX = shoulderX + Math.sin(pose.leadShoulder) * upperArmLen;
    const lElbowY = shoulderY + Math.cos(pose.leadShoulder) * upperArmLen;
    const lHandX = lElbowX + Math.sin(pose.leadShoulder + pose.leadElbow) * foreArmLen;
    const lHandY = lElbowY + Math.cos(pose.leadShoulder + pose.leadElbow) * foreArmLen;

    // Upper arm / flowing sleeve
    this.drawTaperedSegment(
      ctx,
      shoulderX + 4,
      shoulderY + 4,
      lElbowX,
      lElbowY,
      armR1 + (isRonin ? 2 : 0.5),
      armR2 + (isRonin ? 2.5 : 0.5),
      isHeavyMonk ? p.skin : p.primary,
      isHeavyMonk ? '#9a6b48' : p.secondary,
      rimColor,
      flash
    );
    // Forearm / bracer / bandage wrap
    this.drawTaperedSegment(
      ctx,
      lElbowX,
      lElbowY,
      lHandX,
      lHandY,
      armR2 + 0.5,
      armR2 * 0.78,
      isHeavyMonk ? '#475569' : isShinobi ? '#e2e8f0' : '#334155',
      '#1e293b',
      rimColor,
      flash
    );

    // Draw signature weapon
    if (isHeavyMonk) {
      const glowing =
        activeMove?.weight === 'heavy' ||
        activeMove?.weight === 'super' ||
        f.meter >= 100;
      this.drawWarGauntlet(ctx, lHandX, lHandY, 15.5, glowing, flash);
    } else if (isShinobi) {
      this.drawKatana(ctx, lHandX, lHandY, pose.weaponAngle, 64, p.blade, p.glow, flash, f.meter >= 100);
    } else {
      this.drawKatana(ctx, lHandX, lHandY, pose.weaponAngle, 92, p.blade, p.glow, flash, f.meter >= 100);
    }

    // Windup Telegraph Glint
    if (pose.telegraphGlint) {
      ctx.save();
      ctx.translate(lHandX, lHandY);
      const glintR = 20 + Math.sin(time * 42) * 5;
      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.moveTo(-glintR, 0);
      ctx.lineTo(glintR, 0);
      ctx.moveTo(0, -glintR);
      ctx.lineTo(0, glintR);
      ctx.stroke();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(0, 0, 6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Active Slash Arc Sweep Visual
    if (activeMove && activeMove.slashArc) {
      const t = f.moveTime;
      if (t >= activeMove.startup * 0.72 && t <= activeMove.startup + activeMove.active + 0.065) {
        const arc = activeMove.slashArc;
        const progress = clamp(
          (t - activeMove.startup * 0.72) / (activeMove.active + 0.085),
          0,
          1
        );
        const alpha = 1 - progress * 0.85;
        ctx.save();
        ctx.translate(shoulderX + 8, shoulderY + 4);
        ctx.globalAlpha = clamp(alpha, 0, 0.94);

        // Dark ink backing sweep for graphic fighting game pop
        const anticlockwise = arc.endAngle < arc.startAngle;
        ctx.strokeStyle = 'rgba(9, 10, 15, 0.65)';
        ctx.lineWidth = arc.width * 1.32 * (1 - progress * 0.35);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.arc(0, 0, arc.radius, arc.startAngle, arc.endAngle, anticlockwise);
        ctx.stroke();

        // Colored energy arc
        ctx.strokeStyle = arc.color;
        ctx.lineWidth = arc.width * (1 - progress * 0.35);
        ctx.beginPath();
        ctx.arc(0, 0, arc.radius, arc.startAngle, arc.endAngle, anticlockwise);
        ctx.stroke();

        // Razor white core line
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = Math.max(2.2, arc.width * 0.34 * (1 - progress * 0.35));
        ctx.beginPath();
        ctx.arc(0, 0, arc.radius, arc.startAngle, arc.endAngle, anticlockwise);
        ctx.stroke();
        ctx.restore();
      }
    }

    // Active Guard Shield Visual
    if (f.state === 'block' || f.state === 'blockstun') {
      const parryActive = f.parryWindow > 0;
      ctx.save();
      ctx.strokeStyle = parryActive ? '#fbbf24' : '#60a5fa';
      ctx.lineWidth = parryActive ? 5.5 : 3.5;
      ctx.globalAlpha = parryActive ? 0.95 : 0.7;
      ctx.beginPath();
      ctx.arc(30, -84 * scaleFactor, 50 * scaleFactor, -0.95, 0.95);
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore();

    // Subtle Crisp P1 / P2 Overhead Pointer Marker (keeps clarity on smaller Android screens!)
    if (showMarker && f.state !== 'ko') {
      const markerY = f.y - f.profile.height - 22;
      const markerColor = f.slot === 0 ? '#ff5964' : '#fbbf24';
      ctx.save();
      ctx.translate(f.x, markerY + Math.sin(time * 6 + f.slot) * 2.5);
      ctx.fillStyle = markerColor;
      ctx.strokeStyle = '#090a0f';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, 6);
      ctx.lineTo(-6, -3);
      ctx.lineTo(6, -3);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBoot(
    ctx: CanvasRenderingContext2D,
    fx: number,
    fy: number,
    color: string,
    flash: boolean
  ): void {
    ctx.save();
    ctx.fillStyle = flash ? '#ffffff' : color;
    ctx.strokeStyle = '#090a0f';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(fx - 7, fy - 4);
    ctx.lineTo(fx + 14, fy - 2);
    ctx.quadraticCurveTo(fx + 16, fy + 2, fx + 12, fy + 2);
    ctx.lineTo(fx - 9, fy + 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }

  private drawWarGauntlet(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    radius: number,
    glowing: boolean,
    flash: boolean
  ): void {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.fillStyle = flash ? '#ffffff' : glowing ? '#ea580c' : '#475569';
    ctx.strokeStyle = '#090a0f';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    if (!flash) {
      // Knuckle plates + molten rune
      ctx.fillStyle = glowing ? '#fef08a' : '#94a3b8';
      ctx.beginPath();
      ctx.arc(radius * 0.25, -radius * 0.2, radius * 0.34, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawKunai(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    angle: number,
    flash: boolean
  ): void {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);
    ctx.strokeStyle = '#090a0f';
    ctx.lineWidth = 2.2;
    ctx.fillStyle = flash ? '#ffffff' : '#bae6fd';
    ctx.beginPath();
    ctx.moveTo(30, 0);
    ctx.lineTo(4, -5.5);
    ctx.lineTo(-4, 0);
    ctx.lineTo(4, 5.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Ring pommel
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(-11, 0, 4, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawKatana(
    ctx: CanvasRenderingContext2D,
    hx: number,
    hy: number,
    angle: number,
    length: number,
    bladeColor: string,
    glowColor: string,
    flash: boolean,
    superCharged: boolean
  ): void {
    ctx.save();
    ctx.translate(hx, hy);
    ctx.rotate(angle);

    // Tsuka hilt
    ctx.strokeStyle = '#14151c';
    ctx.lineWidth = 6.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-18, 0);
    ctx.lineTo(1, 0);
    ctx.stroke();

    // Crimson/gold hilt wrap ticks
    ctx.strokeStyle = glowColor;
    ctx.lineWidth = 1.6;
    for (let x = -14; x <= -4; x += 5) {
      ctx.beginPath();
      ctx.moveTo(x, -2.5);
      ctx.lineTo(x + 2.5, 2.5);
      ctx.stroke();
    }

    // Ornate gold Tsuba guard
    ctx.fillStyle = '#fbbf24';
    ctx.strokeStyle = '#090a0f';
    ctx.lineWidth = 1.6;
    ctx.fillRect(0, -8, 4.5, 16);
    ctx.strokeRect(0, -8, 4.5, 16);

    // Subtle energy aura on blade when Super Ready
    if (superCharged && !flash) {
      ctx.strokeStyle = glowColor;
      ctx.lineWidth = 6;
      ctx.globalAlpha = 0.42;
      ctx.beginPath();
      ctx.moveTo(6, -1);
      ctx.quadraticCurveTo(length * 0.65, -3.5, length + 2, -1);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // Curved forged steel blade
    ctx.fillStyle = flash ? '#ffffff' : bladeColor;
    ctx.strokeStyle = '#090a0f';
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(4.5, -3.5);
    ctx.quadraticCurveTo(length * 0.65, -5.5, length, -1);
    ctx.lineTo(length - 9, 3.2);
    ctx.quadraticCurveTo(length * 0.55, 1.5, 4.5, 2.4);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Bright edge specular gleam
    if (!flash) {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(8, -2.4);
      ctx.quadraticCurveTo(length * 0.62, -4.1, length - 4, -1.2);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawProjectile(ctx: CanvasRenderingContext2D, proj: Projectile, time: number): void {
    ctx.save();
    ctx.translate(proj.x, proj.y);
    const dir = Math.sign(proj.vx) || 1;
    ctx.scale(dir, 1);

    if (proj.kind === 'crescent') {
      ctx.strokeStyle = 'rgba(9,10,15,0.6)';
      ctx.lineWidth = 20;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(-12, 0, 44, -1.12, 1.12);
      ctx.stroke();

      ctx.strokeStyle = proj.color;
      ctx.lineWidth = 14;
      ctx.beginPath();
      ctx.arc(-12, 0, 44, -1.1, 1.1);
      ctx.stroke();

      ctx.strokeStyle = '#fff5f5';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(-8, 0, 42, -0.95, 0.95);
      ctx.stroke();
    } else if (proj.kind === 'kunai') {
      ctx.rotate(Math.sin(time * 30) * 0.08);
      ctx.fillStyle = '#e0f2fe';
      ctx.strokeStyle = proj.color;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(28, 0);
      ctx.lineTo(-10, -8);
      ctx.lineTo(-22, 0);
      ctx.lineTo(-10, 8);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    } else {
      const pulse = 1 + Math.sin(time * 28) * 0.1;
      ctx.fillStyle = proj.color;
      ctx.beginPath();
      ctx.moveTo(-28, 26);
      ctx.lineTo(-12, -36 * pulse);
      ctx.lineTo(14, -20 * pulse);
      ctx.lineTo(30, 26);
      ctx.closePath();
      ctx.fill();

      ctx.strokeStyle = '#fef08a';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D, particles: Particle[]): void {
    for (const pt of particles) {
      const ratio = clamp(pt.life / pt.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = pt.alpha * ratio;

      if (pt.kind === 'ring') {
        const radius = pt.size * (1.85 - ratio * 0.9);
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = Math.max(1.5, 6 * ratio);
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
        ctx.stroke();
      } else if (pt.kind === 'slash') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate(pt.angle ?? 0);
        const len = (pt.length ?? 70) * (1.2 - ratio * 0.35);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.moveTo(-len, 0);
        ctx.lineTo(0, -pt.size * ratio);
        ctx.lineTo(len, 0);
        ctx.lineTo(0, pt.size * ratio);
        ctx.closePath();
        ctx.fill();
      } else if (pt.kind === 'rain') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x + pt.vx * 0.028, pt.y + pt.vy * 0.028);
        ctx.stroke();
      } else if (pt.kind === 'leaf') {
        ctx.translate(pt.x, pt.y);
        ctx.rotate((pt.angle ?? 0) + (1 - ratio) * 5);
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.ellipse(0, 0, pt.size, pt.size * 0.5, 0, 0, Math.PI * 2);
        ctx.fill();
      } else if (pt.kind === 'spark') {
        ctx.strokeStyle = pt.color;
        ctx.lineWidth = pt.size * ratio;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(pt.x, pt.y);
        ctx.lineTo(pt.x - pt.vx * 0.025, pt.y - pt.vy * 0.025);
        ctx.stroke();
      } else {
        ctx.fillStyle = pt.color;
        ctx.beginPath();
        ctx.arc(
          pt.x,
          pt.y,
          Math.max(1, pt.size * (pt.kind === 'dust' ? 1.3 - ratio * 0.4 : ratio)),
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
      ctx.restore();
    }
  }

  private drawCallouts(ctx: CanvasRenderingContext2D, callouts: Callout[]): void {
    for (const c of callouts) {
      const ratio = clamp(c.life / c.maxLife, 0, 1);
      const pop = ratio > 0.82 ? 1 + (ratio - 0.82) * 2.2 : 1;
      const yOffset = (1 - ratio) * -36;
      ctx.save();
      ctx.translate(c.x, c.y + yOffset);
      ctx.scale(c.scale * pop, c.scale * pop);
      ctx.globalAlpha = clamp(ratio * 1.4, 0, 1);

      ctx.font = '800 italic 28px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 6;
      ctx.strokeStyle = 'rgba(10, 10, 14, 0.92)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = '700 15px "Barlow Condensed", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(c.subtext, 0, 20);
        ctx.fillStyle = '#f5efe6';
        ctx.fillText(c.subtext, 0, 20);
      }

      ctx.restore();
    }
  }
}
