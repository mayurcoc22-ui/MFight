import type {
  FighterId,
  FighterState,
  HitWeight,
  InputActionState,
  MatchPhase,
  MatchSummary,
  MoveId,
  StageId,
} from './types';

export interface NetSeatState {
  connected: boolean;
  fighterId: FighterId;
  ready: boolean;
  rematchVote: boolean;
}

export interface NetRoomState {
  code: string;
  stageId: StageId;
  inMatch: boolean;
  players: [NetSeatState, NetSeatState];
}

export interface NetFighterFrame {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: 1 | -1;
  hp: number;
  displayHp: number;
  meter: number;
  guardMeter: number;
  state: FighterState;
  stateTime: number;
  grounded: boolean;
  currentMove: MoveId | null;
  moveTime: number;
  hitFlashTime: number;
  parryWindow: number;
  scaleX: number;
  scaleY: number;
  comboHits: number;
  comboDamage: number;
  roundWins: number;
  maxCombo: number;
  parriesLanded: number;
  totalDamageDealt: number;
}

export interface NetProjectileFrame {
  id: number;
  ownerSlot: 0 | 1;
  x: number;
  y: number;
  vx: number;
  vy: number;
  width: number;
  height: number;
  color: string;
  glow: string;
  life: number;
  maxLife: number;
  kind: 'crescent' | 'kunai' | 'shockwave';
}

export interface NetStateSync {
  phase: MatchPhase;
  roundNumber: number;
  roundTimer: number;
  announcement: string | null;
  announcementSub: string | null;
  superFlashTimer: number;
  superFlashSlot: 0 | 1 | null;
  superFlashMoveName: string;
  winnerSlot: 0 | 1 | null;
  isPerfectRound: boolean;
  fighters: [NetFighterFrame, NetFighterFrame];
  projectiles: NetProjectileFrame[];
}

export type NetFxEvent =
  | { kind: 'whoosh'; weight: HitWeight }
  | { kind: 'hit'; x: number; y: number; color: string; weight: HitWeight; isCounter: boolean }
  | { kind: 'block'; x: number; y: number }
  | { kind: 'parry'; x: number; y: number; textX: number; textY: number }
  | { kind: 'guard_crush'; x: number; y: number; textX: number; textY: number }
  | { kind: 'dash'; x: number; y: number }
  | { kind: 'jump'; x: number; y: number }
  | { kind: 'special'; fighterId: FighterId }
  | { kind: 'super_flash'; accent: string }
  | { kind: 'round_call'; call: 'round' | 'fight' | 'ko' | 'victory' }
  | { kind: 'callout'; text: string; subtext?: string; x: number; y: number; color: string; scale: number };

export interface DuelNetCallbacks {
  onStatusChange: (connected: boolean) => void;
  onPing: (ms: number) => void;
  onRoomJoined: (roomCode: string, slot: 0 | 1, room: NetRoomState) => void;
  onRoomState: (room: NetRoomState) => void;
  onMatchStart: (params: { p1Id: FighterId; p2Id: FighterId; stageId: StageId }) => void;
  onRemoteInput: (held: InputActionState, pressed: Partial<Record<keyof InputActionState, boolean>>) => void;
  onStateSync: (state: NetStateSync) => void;
  onFxEvent: (event: NetFxEvent) => void;
  onMatchOver: (summary: MatchSummary) => void;
  onOpponentLeft: (reason: string) => void;
  onBackToLobby: () => void;
  onError: (message: string) => void;
}

export class DuelNetClient {
  private ws: WebSocket | null = null;
  private callbacks: DuelNetCallbacks;
  private pingInterval: number | null = null;
  private pendingActions: unknown[] = [];

  constructor(callbacks: DuelNetCallbacks) {
    this.callbacks = callbacks;
  }

  public connect(): void {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${protocol}//${window.location.host}/ws/duel`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.callbacks.onStatusChange(true);
      while (this.pendingActions.length > 0) {
        const next = this.pendingActions.shift();
        this.sendRaw(next);
      }
      this.startPingLoop();
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data));
        if (!msg || typeof msg !== 'object') return;
        switch (msg.type) {
          case 'pong':
            if (typeof msg.ts === 'number') {
              this.callbacks.onPing(Math.max(1, Math.round(Date.now() - msg.ts)));
            }
            break;
          case 'room_joined':
            this.callbacks.onRoomJoined(msg.roomCode, msg.slot, msg.room);
            break;
          case 'room_state':
            this.callbacks.onRoomState(msg.room);
            break;
          case 'match_start':
            this.callbacks.onMatchStart({
              p1Id: msg.p1Id,
              p2Id: msg.p2Id,
              stageId: msg.stageId,
            });
            break;
          case 'remote_input':
            this.callbacks.onRemoteInput(msg.held, msg.pressed);
            break;
          case 'state_sync':
            this.callbacks.onStateSync(msg.state);
            break;
          case 'fx_event':
            this.callbacks.onFxEvent(msg.event);
            break;
          case 'match_over':
            this.callbacks.onMatchOver(msg.summary);
            break;
          case 'opponent_left':
            this.callbacks.onOpponentLeft(msg.reason || 'Opponent disconnected.');
            break;
          case 'back_to_lobby':
            this.callbacks.onBackToLobby();
            break;
          case 'error':
            this.callbacks.onError(msg.message || 'Connection error.');
            break;
          default:
            break;
        }
      } catch {
        // Ignore malformed packets
      }
    };

    ws.onclose = () => {
      this.stopPingLoop();
      this.callbacks.onStatusChange(false);
    };

    ws.onerror = () => {
      this.callbacks.onError('Could not connect to 1v1 duel server.');
    };
  }

  public disconnect(): void {
    this.stopPingLoop();
    this.pendingActions = [];
    if (this.ws) {
      try {
        this.sendRaw({ type: 'leave_room' });
        this.ws.close();
      } catch {
        // Ignore close errors
      }
      this.ws = null;
    }
    this.callbacks.onStatusChange(false);
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.sendRaw({ type: 'ping', ts: Date.now() });
    this.pingInterval = window.setInterval(() => {
      this.sendRaw({ type: 'ping', ts: Date.now() });
    }, 2200);
  }

  private stopPingLoop(): void {
    if (this.pingInterval !== null) {
      window.clearInterval(this.pingInterval);
      this.pingInterval = null;
    }
  }

  private sendRaw(payload: unknown): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
    } else {
      this.pendingActions.push(payload);
      this.connect();
    }
  }

  public createRoom(fighterId: FighterId, stageId: StageId): void {
    this.sendRaw({ type: 'create_room', fighterId, stageId });
  }

  public joinRoom(roomCode: string, fighterId: FighterId): void {
    this.sendRaw({ type: 'join_room', roomCode: roomCode.trim().toUpperCase(), fighterId });
  }

  public leaveRoom(): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'leave_room' }));
    }
  }

  public selectFighter(fighterId: FighterId): void {
    this.sendRaw({ type: 'select_fighter', fighterId });
  }

  public selectStage(stageId: StageId): void {
    this.sendRaw({ type: 'select_stage', stageId });
  }

  public startMatch(): void {
    this.sendRaw({ type: 'start_match' });
  }

  public voteRematch(): void {
    this.sendRaw({ type: 'rematch_vote' });
  }

  public returnToLobby(): void {
    this.sendRaw({ type: 'return_lobby' });
  }

  public sendGuestInput(
    held: InputActionState,
    pressed: Partial<Record<keyof InputActionState, boolean>>
  ): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'player_input', held, pressed }));
    }
  }

  public sendStateSync(state: NetStateSync): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'state_sync', state }));
    }
  }

  public sendFxEvent(event: NetFxEvent): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'fx_event', event }));
    }
  }

  public sendMatchOver(summary: MatchSummary): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type: 'match_over', summary }));
    }
  }
}
