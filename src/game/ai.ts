import type { Difficulty, FighterRuntime, InputActionState } from './types';

interface AiTuning {
  decisionInterval: number;
  blockChance: number;
  parryChance: number;
  antiAirChance: number;
  comboContinueChance: number;
  specialChance: number;
  superChance: number;
  aggressiveness: number;
}

const AI_TUNING: Record<Difficulty | 'attract', AiTuning> = {
  normal: {
    decisionInterval: 0.2,
    blockChance: 0.36,
    parryChance: 0.07,
    antiAirChance: 0.25,
    comboContinueChance: 0.52,
    specialChance: 0.22,
    superChance: 0.45,
    aggressiveness: 0.56,
  },
  hard: {
    decisionInterval: 0.13,
    blockChance: 0.6,
    parryChance: 0.16,
    antiAirChance: 0.55,
    comboContinueChance: 0.78,
    specialChance: 0.36,
    superChance: 0.72,
    aggressiveness: 0.74,
  },
  brutal: {
    decisionInterval: 0.085,
    blockChance: 0.78,
    parryChance: 0.28,
    antiAirChance: 0.8,
    comboContinueChance: 0.92,
    specialChance: 0.48,
    superChance: 0.9,
    aggressiveness: 0.88,
  },
  attract: {
    decisionInterval: 0.14,
    blockChance: 0.55,
    parryChance: 0.2,
    antiAirChance: 0.45,
    comboContinueChance: 0.76,
    specialChance: 0.4,
    superChance: 0.65,
    aggressiveness: 0.82,
  },
};

export interface AiCommand {
  held: InputActionState;
  pressed: Partial<Record<keyof InputActionState, boolean>>;
}

export class FighterAiController {
  private thinkTimer = 0;
  private intent: 'approach' | 'retreat' | 'block' | 'idle' = 'approach';
  private blockHoldTimer = 0;

  public reset(): void {
    this.thinkTimer = 0.08;
    this.intent = 'approach';
    this.blockHoldTimer = 0;
  }

  public update(
    dt: number,
    self: FighterRuntime,
    opponent: FighterRuntime,
    mode: Difficulty | 'attract'
  ): AiCommand {
    const tuning = AI_TUNING[mode];
    const held: InputActionState = {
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
    const pressed: Partial<Record<keyof InputActionState, boolean>> = {};

    const dx = opponent.x - self.x;
    const dist = Math.abs(dx);
    const towardLeft = dx < 0;

    if (this.blockHoldTimer > 0) {
      this.blockHoldTimer -= dt;
      held.block = true;
      held.down = true;
    }

    this.thinkTimer -= dt;

    // Reactive defense when opponent is attacking nearby
    const oppAttacking = opponent.state === 'attack' && opponent.currentMove !== null;
    if (oppAttacking && dist < 195 && self.grounded && self.state !== 'attack') {
      if (this.thinkTimer <= 0) {
        const roll = Math.random();
        if (roll < tuning.parryChance && self.parryCooldown <= 0) {
          held.block = true;
          pressed.block = true;
          this.blockHoldTimer = 0.16;
          this.thinkTimer = tuning.decisionInterval;
        } else if (roll < tuning.blockChance) {
          held.block = true;
          this.blockHoldTimer = 0.24;
          this.thinkTimer = tuning.decisionInterval;
        }
      }
    }

    // Combo chaining mid-attack
    if (self.state === 'attack' && self.currentMove && self.moveHitIds > 0) {
      if (this.thinkTimer <= 0) {
        this.thinkTimer = tuning.decisionInterval * 0.7;
        if (Math.random() < tuning.comboContinueChance) {
          if (self.currentMove === 'light1') {
            pressed.light = true;
          } else if (self.currentMove === 'light2') {
            pressed[Math.random() < 0.55 ? 'heavy' : 'light'] = true;
          } else if (self.currentMove === 'light3' || self.currentMove === 'heavy') {
            if (self.meter >= 100 && Math.random() < tuning.superChance) {
              pressed.superArt = true;
            } else if (Math.random() < tuning.specialChance + 0.25) {
              pressed.special = true;
            }
          }
        }
      }
      return { held, pressed };
    }

    // Air combat
    if (!self.grounded) {
      if (dist < 145 && opponent.y >= self.y - 30 && Math.random() < 0.15) {
        pressed[Math.random() < 0.6 ? 'heavy' : 'light'] = true;
      }
      if (towardLeft) held.left = true;
      else held.right = true;
      return { held, pressed };
    }

    if (this.thinkTimer <= 0) {
      this.thinkTimer = tuning.decisionInterval * (0.75 + Math.random() * 0.5);

      // Anti-air check when opponent jumps close
      if (!opponent.grounded && dist < 170 && Math.random() < tuning.antiAirChance) {
        held.up = true;
        pressed.special = true;
        return { held, pressed };
      }

      // Super art punish / finish
      if (self.meter >= 100 && dist < 290 && dist > 60 && Math.random() < tuning.superChance * 0.5) {
        pressed.superArt = true;
        return { held, pressed };
      }

      if (dist < 95) {
        // Close range brawl
        const r = Math.random();
        if (opponent.state === 'block' && r < 0.45) {
          pressed.throwBtn = true;
        } else if (r < 0.45) {
          pressed.light = true;
        } else if (r < 0.72) {
          pressed.heavy = true;
        } else if (r < 0.85) {
          this.intent = 'retreat';
          pressed.dash = true;
        } else {
          pressed.special = true;
        }
      } else if (dist < 220) {
        // Mid-range footsies
        const r = Math.random();
        if (r < 0.26 * tuning.aggressiveness) {
          this.intent = 'approach';
          pressed.dash = true;
        } else if (r < 0.5) {
          pressed.heavy = true;
        } else if (r < 0.68) {
          pressed.light = true;
        } else if (r < 0.82 && Math.random() < tuning.specialChance + 0.25) {
          pressed.special = true;
        } else if (r < 0.92) {
          pressed.up = true;
          this.intent = 'approach';
        } else {
          this.intent = 'retreat';
        }
      } else {
        // Long range: close distance or fire projectile/blink
        const r = Math.random();
        if (r < tuning.specialChance) {
          pressed.special = true;
        } else if (r < 0.65) {
          this.intent = 'approach';
          pressed.dash = true;
        } else if (r < 0.85) {
          this.intent = 'approach';
        } else {
          this.intent = 'approach';
          pressed.up = true;
        }
      }
    }

    if (this.blockHoldTimer <= 0) {
      if (this.intent === 'approach') {
        if (towardLeft) held.left = true;
        else held.right = true;
      } else if (this.intent === 'retreat') {
        if (towardLeft) held.right = true;
        else held.left = true;
      }
    }

    return { held, pressed };
  }
}
