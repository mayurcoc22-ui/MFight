import type { BufferedInput, GameMode, InputActionState } from './types';

const BUFFER_WINDOW_MS = 135;
const DOUBLE_TAP_MS = 230;

function createEmptyState(): InputActionState {
  return {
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
}

export class InputManager {
  private mode: GameMode = 'arcade';
  private heldKeys = new Set<string>();
  private virtualHeld: [InputActionState, InputActionState] = [
    createEmptyState(),
    createEmptyState(),
  ];
  private state: [InputActionState, InputActionState] = [createEmptyState(), createEmptyState()];
  private prev: [InputActionState, InputActionState] = [createEmptyState(), createEmptyState()];
  private buffers: [BufferedInput[], BufferedInput[]] = [[], []];
  private lastTapDir: [{ dir: -1 | 1 | 0; time: number }, { dir: -1 | 1 | 0; time: number }] = [
    { dir: 0, time: 0 },
    { dir: 0, time: 0 },
  ];
  private doubleTapDashDir: [-1 | 0 | 1, -1 | 0 | 1] = [0, 0];

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onBlurBound: () => void;

  constructor() {
    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onBlurBound = this.clearAll.bind(this);
  }

  public attach(): void {
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('blur', this.onBlurBound);
    document.addEventListener('visibilitychange', this.onBlurBound);
  }

  public detach(): void {
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('blur', this.onBlurBound);
    document.removeEventListener('visibilitychange', this.onBlurBound);
  }

  public setMode(mode: GameMode): void {
    this.mode = mode;
    this.clearAll();
  }

  public clearAll(): void {
    this.heldKeys.clear();
    this.virtualHeld = [createEmptyState(), createEmptyState()];
    this.state = [createEmptyState(), createEmptyState()];
    this.prev = [createEmptyState(), createEmptyState()];
    this.buffers = [[], []];
    this.doubleTapDashDir = [0, 0];
  }

  /**
   * Direct virtual touch controller integration (multi-touch safe, uses same 135ms input buffer!)
   */
  public setVirtualAction(slot: 0 | 1, action: keyof InputActionState, active: boolean): void {
    const wasActive = this.virtualHeld[slot][action];
    this.virtualHeld[slot][action] = active;
    if (action === 'block') {
      this.virtualHeld[slot].down = active;
    }

    if (active && !wasActive) {
      const now = performance.now();
      this.buffers[slot].push({ action, timestamp: now });
    }

    this.recomputeHeldState();
  }

  public setVirtualStick(
    slot: 0 | 1,
    dirs: { left: boolean; right: boolean; up: boolean; down: boolean }
  ): void {
    const v = this.virtualHeld[slot];
    const now = performance.now();

    if (dirs.up && !v.up) {
      this.buffers[slot].push({ action: 'up', timestamp: now });
    }
    if (dirs.down && !v.down) {
      this.buffers[slot].push({ action: 'block', timestamp: now });
    }

    v.left = dirs.left;
    v.right = dirs.right;
    v.up = dirs.up;
    v.down = dirs.down;
    this.recomputeHeldState();
  }

  private mapCodeToAction(code: string): { slot: 0 | 1; action: keyof InputActionState } | null {
    switch (code) {
      case 'KeyA':
        return { slot: 0, action: 'left' };
      case 'KeyD':
        return { slot: 0, action: 'right' };
      case 'KeyW':
        return { slot: 0, action: 'up' };
      case 'KeyS':
        return { slot: 0, action: 'block' };
      case 'KeyJ':
      case 'KeyZ':
        return { slot: 0, action: 'light' };
      case 'KeyK':
      case 'KeyX':
        return { slot: 0, action: 'heavy' };
      case 'KeyL':
      case 'KeyC':
      case 'ShiftLeft':
        return { slot: 0, action: 'dash' };
      case 'KeyI':
      case 'KeyV':
        return { slot: 0, action: 'special' };
      case 'KeyU':
      case 'KeyB':
        return { slot: 0, action: 'superArt' };
      case 'KeyO':
      case 'KeyN':
        return { slot: 0, action: 'throwBtn' };
      default:
        break;
    }

    if (this.mode === 'arcade') {
      switch (code) {
        case 'ArrowLeft':
          return { slot: 0, action: 'left' };
        case 'ArrowRight':
          return { slot: 0, action: 'right' };
        case 'ArrowUp':
          return { slot: 0, action: 'up' };
        case 'ArrowDown':
          return { slot: 0, action: 'block' };
        default:
          return null;
      }
    }

    switch (code) {
      case 'ArrowLeft':
        return { slot: 1, action: 'left' };
      case 'ArrowRight':
        return { slot: 1, action: 'right' };
      case 'ArrowUp':
        return { slot: 1, action: 'up' };
      case 'ArrowDown':
        return { slot: 1, action: 'block' };
      case 'Numpad1':
      case 'Slash':
        return { slot: 1, action: 'light' };
      case 'Numpad2':
      case 'Period':
        return { slot: 1, action: 'heavy' };
      case 'Numpad3':
      case 'Comma':
      case 'ShiftRight':
        return { slot: 1, action: 'dash' };
      case 'Numpad5':
      case 'Semicolon':
        return { slot: 1, action: 'special' };
      case 'Numpad4':
      case 'Quote':
        return { slot: 1, action: 'superArt' };
      case 'Numpad6':
      case 'BracketRight':
        return { slot: 1, action: 'throwBtn' };
      default:
        return null;
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const mapped = this.mapCodeToAction(e.code);
    if (!mapped) return;

    if (
      e.code === 'ArrowUp' ||
      e.code === 'ArrowDown' ||
      e.code === 'ArrowLeft' ||
      e.code === 'ArrowRight' ||
      e.code === 'Space'
    ) {
      e.preventDefault();
    }

    if (this.heldKeys.has(e.code)) return;
    this.heldKeys.add(e.code);

    const now = performance.now();
    const { slot, action } = mapped;

    if (action === 'left' || action === 'right') {
      const dir: -1 | 1 = action === 'left' ? -1 : 1;
      const last = this.lastTapDir[slot];
      if (last.dir === dir && now - last.time <= DOUBLE_TAP_MS) {
        this.buffers[slot].push({ action: 'dash', timestamp: now });
        this.doubleTapDashDir[slot] = dir;
        last.dir = 0;
      } else {
        this.lastTapDir[slot] = { dir, time: now };
      }
    }

    this.buffers[slot].push({ action, timestamp: now });

    if (action === 'light' || action === 'heavy') {
      const other: keyof InputActionState = action === 'light' ? 'heavy' : 'light';
      const recentOther = this.buffers[slot].some(
        (b) => b.action === other && now - b.timestamp <= 55
      );
      if (recentOther) {
        this.buffers[slot].push({ action: 'throwBtn', timestamp: now });
      }
    }

    this.recomputeHeldState();
  }

  private handleKeyUp(e: KeyboardEvent): void {
    if (!this.heldKeys.has(e.code)) return;
    this.heldKeys.delete(e.code);
    this.recomputeHeldState();
  }

  private recomputeHeldState(): void {
    const next: [InputActionState, InputActionState] = [
      { ...this.virtualHeld[0] },
      { ...this.virtualHeld[1] },
    ];
    for (const slot of [0, 1] as const) {
      if (next[slot].down) {
        next[slot].block = true;
      }
    }
    for (const code of this.heldKeys) {
      const mapped = this.mapCodeToAction(code);
      if (mapped) {
        next[mapped.slot][mapped.action] = true;
        if (mapped.action === 'block') {
          next[mapped.slot].down = true;
        }
      }
    }
    this.state = next;
  }

  public getHeld(slot: 0 | 1): InputActionState {
    return this.state[slot];
  }

  public justPressed(slot: 0 | 1, action: keyof InputActionState): boolean {
    return this.state[slot][action] && !this.prev[slot][action];
  }

  public consumeBuffered(slot: 0 | 1, action: keyof InputActionState): boolean {
    const now = performance.now();
    const list = this.buffers[slot];
    for (let i = list.length - 1; i >= 0; i--) {
      if (now - list[i].timestamp > BUFFER_WINDOW_MS) {
        list.splice(i, 1);
      }
    }
    const idx = list.findIndex((item) => item.action === action);
    if (idx !== -1) {
      list.splice(idx, 1);
      return true;
    }
    return false;
  }

  public consumeDoubleTapDashDir(slot: 0 | 1): -1 | 0 | 1 {
    const dir = this.doubleTapDashDir[slot];
    this.doubleTapDashDir[slot] = 0;
    return dir;
  }

  public endFrame(): void {
    this.prev = [{ ...this.state[0] }, { ...this.state[1] }];
  }
}
