import crypto from 'node:crypto';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocket, WebSocketServer } from 'ws';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const IS_PROD = process.env.NODE_ENV === 'production';

const VALID_FIGHTERS = new Set(['ren', 'kaede', 'tetsuo']);
const VALID_STAGES = new Set(['temple', 'bridge']);
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^[A-Z0-9]{4,6}$/;
const MAX_ROOMS = 400;
const MAX_PAYLOAD_BYTES = 32 * 1024;

type FighterId = 'ren' | 'kaede' | 'tetsuo';
type StageId = 'temple' | 'bridge';

interface PlayerSeat {
  ws: WebSocket;
  slot: 0 | 1;
  fighterId: FighterId;
  ready: boolean;
  rematchVote: boolean;
}

interface DuelRoom {
  code: string;
  stageId: StageId;
  inMatch: boolean;
  createdAt: number;
  lastActivityAt: number;
  seats: [PlayerSeat | null, PlayerSeat | null];
}

interface SocketMeta {
  roomCode: string | null;
  slot: 0 | 1 | null;
  msgWindowStart: number;
  msgCount: number;
}

const rooms = new Map<string, DuelRoom>();
const socketMeta = new WeakMap<WebSocket, SocketMeta>();

function generateRoomCode(): string {
  for (let attempt = 0; attempt < 24; attempt++) {
    const bytes = crypto.randomBytes(4);
    let code = '';
    for (let i = 0; i < 4; i++) {
      code += ROOM_CODE_ALPHABET[bytes[i] % ROOM_CODE_ALPHABET.length];
    }
    if (!rooms.has(code)) return code;
  }
  return crypto.randomBytes(3).toString('hex').toUpperCase();
}

function sendJson(ws: WebSocket | null | undefined, payload: unknown): void {
  if (!ws || ws.readyState !== WebSocket.OPEN) return;
  try {
    ws.send(JSON.stringify(payload));
  } catch {
    // Ignore transient closed-socket send errors
  }
}

function serializeRoom(room: DuelRoom) {
  return {
    code: room.code,
    stageId: room.stageId,
    inMatch: room.inMatch,
    players: [
      room.seats[0]
        ? {
            connected: true,
            fighterId: room.seats[0].fighterId,
            ready: room.seats[0].ready,
            rematchVote: room.seats[0].rematchVote,
          }
        : { connected: false, fighterId: 'ren' as FighterId, ready: false, rematchVote: false },
      room.seats[1]
        ? {
            connected: true,
            fighterId: room.seats[1].fighterId,
            ready: room.seats[1].ready,
            rematchVote: room.seats[1].rematchVote,
          }
        : { connected: false, fighterId: 'kaede' as FighterId, ready: false, rematchVote: false },
    ],
  };
}

function broadcastRoomState(room: DuelRoom): void {
  const state = serializeRoom(room);
  sendJson(room.seats[0]?.ws, { type: 'room_state', room: state });
  sendJson(room.seats[1]?.ws, { type: 'room_state', room: state });
}

function sanitizeInputMap(raw: unknown): Record<string, boolean> {
  const keys = [
    'left',
    'right',
    'up',
    'down',
    'block',
    'light',
    'heavy',
    'dash',
    'special',
    'superArt',
    'throwBtn',
  ];
  const out: Record<string, boolean> = {};
  const obj = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  for (const key of keys) {
    out[key] = obj[key] === true;
  }
  return out;
}

function leaveCurrentRoom(ws: WebSocket): void {
  const meta = socketMeta.get(ws);
  if (!meta || !meta.roomCode || meta.slot === null) return;

  const room = rooms.get(meta.roomCode);
  const leavingSlot = meta.slot;
  meta.roomCode = null;
  meta.slot = null;

  if (!room) return;

  if (room.seats[leavingSlot]?.ws === ws) {
    room.seats[leavingSlot] = null;
  }

  const otherSlot: 0 | 1 = leavingSlot === 0 ? 1 : 0;
  const remaining = room.seats[otherSlot];

  if (!remaining) {
    rooms.delete(room.code);
    return;
  }

  // Promote remaining player to host if host left while in lobby, or notify match aborted
  if (room.inMatch) {
    room.inMatch = false;
    remaining.ready = false;
    remaining.rematchVote = false;
    sendJson(remaining.ws, {
      type: 'opponent_left',
      reason: 'Opponent disconnected from the duel.',
    });
  }

  if (leavingSlot === 0 && room.seats[1]) {
    const promoted = room.seats[1];
    promoted.slot = 0;
    room.seats[0] = promoted;
    room.seats[1] = null;
    const pMeta = socketMeta.get(promoted.ws);
    if (pMeta) pMeta.slot = 0;
    sendJson(promoted.ws, {
      type: 'room_joined',
      roomCode: room.code,
      slot: 0,
      room: serializeRoom(room),
    });
  } else {
    broadcastRoomState(room);
  }
}

function checkRateLimit(meta: SocketMeta): boolean {
  const now = Date.now();
  if (now - meta.msgWindowStart > 1000) {
    meta.msgWindowStart = now;
    meta.msgCount = 1;
    return true;
  }
  meta.msgCount += 1;
  return meta.msgCount <= 140;
}

// Periodically evict stale idle rooms (> 20 minutes)
const cleanupInterval = setInterval(() => {
  const cutoff = Date.now() - 20 * 60 * 1000;
  for (const [code, room] of rooms.entries()) {
    if (room.lastActivityAt < cutoff) {
      sendJson(room.seats[0]?.ws, { type: 'error', message: 'Room expired due to inactivity.' });
      sendJson(room.seats[1]?.ws, { type: 'error', message: 'Room expired due to inactivity.' });
      rooms.delete(code);
    }
  }
}, 60_000);
cleanupInterval.unref();

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '16kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  const server = http.createServer(app);

  // Attach real-time 1v1 WebSocket server on dedicated path /ws/duel
  const wss = new WebSocketServer({
    server,
    path: '/ws/duel',
    maxPayload: MAX_PAYLOAD_BYTES,
  });

  wss.on('connection', (ws) => {
    const meta: SocketMeta = {
      roomCode: null,
      slot: null,
      msgWindowStart: Date.now(),
      msgCount: 0,
    };
    socketMeta.set(ws, meta);

    ws.on('message', (rawBuf) => {
      if (!checkRateLimit(meta)) {
        return;
      }

      let msg: Record<string, unknown>;
      try {
        const parsed = JSON.parse(rawBuf.toString('utf8'));
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
        msg = parsed as Record<string, unknown>;
      } catch {
        return;
      }

      const type = typeof msg.type === 'string' ? msg.type : '';

      if (type === 'ping') {
        const ts = typeof msg.ts === 'number' ? msg.ts : Date.now();
        sendJson(ws, { type: 'pong', ts });
        return;
      }

      if (type === 'create_room') {
        leaveCurrentRoom(ws);
        if (rooms.size >= MAX_ROOMS) {
          sendJson(ws, { type: 'error', message: 'Server rooms are currently full. Try again soon.' });
          return;
        }
        const fighterId =
          typeof msg.fighterId === 'string' && VALID_FIGHTERS.has(msg.fighterId)
            ? (msg.fighterId as FighterId)
            : 'ren';
        const stageId =
          typeof msg.stageId === 'string' && VALID_STAGES.has(msg.stageId)
            ? (msg.stageId as StageId)
            : 'temple';

        const code = generateRoomCode();
        const now = Date.now();
        const room: DuelRoom = {
          code,
          stageId,
          inMatch: false,
          createdAt: now,
          lastActivityAt: now,
          seats: [
            { ws, slot: 0, fighterId, ready: true, rematchVote: false },
            null,
          ],
        };
        rooms.set(code, room);
        meta.roomCode = code;
        meta.slot = 0;

        sendJson(ws, {
          type: 'room_joined',
          roomCode: code,
          slot: 0,
          room: serializeRoom(room),
        });
        return;
      }

      if (type === 'join_room') {
        const rawCode = typeof msg.roomCode === 'string' ? msg.roomCode.trim().toUpperCase() : '';
        if (!ROOM_CODE_REGEX.test(rawCode)) {
          sendJson(ws, { type: 'error', message: 'Enter a valid 4-character room code.' });
          return;
        }
        const room = rooms.get(rawCode);
        if (!room) {
          sendJson(ws, { type: 'error', message: `Room ${rawCode} was not found.` });
          return;
        }
        if (room.seats[1] !== null && room.seats[1].ws !== ws) {
          sendJson(ws, { type: 'error', message: `Room ${rawCode} is already full.` });
          return;
        }

        leaveCurrentRoom(ws);
        const fighterId =
          typeof msg.fighterId === 'string' && VALID_FIGHTERS.has(msg.fighterId)
            ? (msg.fighterId as FighterId)
            : 'kaede';

        room.seats[1] = { ws, slot: 1, fighterId, ready: true, rematchVote: false };
        room.lastActivityAt = Date.now();
        meta.roomCode = room.code;
        meta.slot = 1;

        sendJson(ws, {
          type: 'room_joined',
          roomCode: room.code,
          slot: 1,
          room: serializeRoom(room),
        });
        broadcastRoomState(room);
        return;
      }

      if (type === 'leave_room') {
        leaveCurrentRoom(ws);
        return;
      }

      // All following events require an active room
      if (!meta.roomCode || meta.slot === null) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;
      const seat = room.seats[meta.slot];
      if (!seat || seat.ws !== ws) return;

      room.lastActivityAt = Date.now();

      if (type === 'select_fighter') {
        if (typeof msg.fighterId === 'string' && VALID_FIGHTERS.has(msg.fighterId)) {
          seat.fighterId = msg.fighterId as FighterId;
          broadcastRoomState(room);
        }
        return;
      }

      if (type === 'select_stage' && meta.slot === 0) {
        if (typeof msg.stageId === 'string' && VALID_STAGES.has(msg.stageId)) {
          room.stageId = msg.stageId as StageId;
          broadcastRoomState(room);
        }
        return;
      }

      if (type === 'start_match' && meta.slot === 0) {
        if (!room.seats[0] || !room.seats[1]) {
          sendJson(ws, { type: 'error', message: 'Waiting for Player 2 to join the room.' });
          return;
        }
        room.inMatch = true;
        room.seats[0].rematchVote = false;
        room.seats[1].rematchVote = false;
        const startPayload = {
          type: 'match_start',
          p1Id: room.seats[0].fighterId,
          p2Id: room.seats[1].fighterId,
          stageId: room.stageId,
        };
        sendJson(room.seats[0].ws, startPayload);
        sendJson(room.seats[1].ws, startPayload);
        broadcastRoomState(room);
        return;
      }

      if (type === 'rematch_vote') {
        seat.rematchVote = true;
        broadcastRoomState(room);
        if (room.seats[0]?.rematchVote && room.seats[1]?.rematchVote) {
          room.inMatch = true;
          room.seats[0].rematchVote = false;
          room.seats[1].rematchVote = false;
          const startPayload = {
            type: 'match_start',
            p1Id: room.seats[0].fighterId,
            p2Id: room.seats[1].fighterId,
            stageId: room.stageId,
          };
          sendJson(room.seats[0].ws, startPayload);
          sendJson(room.seats[1].ws, startPayload);
          broadcastRoomState(room);
        }
        return;
      }

      if (type === 'return_lobby') {
        room.inMatch = false;
        if (room.seats[0]) room.seats[0].rematchVote = false;
        if (room.seats[1]) room.seats[1].rematchVote = false;
        sendJson(room.seats[0]?.ws, { type: 'back_to_lobby' });
        sendJson(room.seats[1]?.ws, { type: 'back_to_lobby' });
        broadcastRoomState(room);
        return;
      }

      const isPlainObject = (v: unknown): v is Record<string, unknown> =>
        Boolean(v) && typeof v === 'object' && !Array.isArray(v);

      // Guest (slot 1) -> Host (slot 0) low-latency input packet
      if (type === 'player_input' && meta.slot === 1 && room.inMatch && room.seats[0]) {
        sendJson(room.seats[0].ws, {
          type: 'remote_input',
          held: sanitizeInputMap(msg.held),
          pressed: sanitizeInputMap(msg.pressed),
        });
        return;
      }

      // Host (slot 0) -> Guest (slot 1) authoritative state sync & FX bursts
      if (type === 'state_sync' && meta.slot === 0 && room.inMatch && room.seats[1] && isPlainObject(msg.state)) {
        sendJson(room.seats[1].ws, {
          type: 'state_sync',
          state: msg.state,
        });
        return;
      }

      if (type === 'fx_event' && meta.slot === 0 && room.inMatch && room.seats[1] && isPlainObject(msg.event)) {
        sendJson(room.seats[1].ws, {
          type: 'fx_event',
          event: msg.event,
        });
        return;
      }

      if (type === 'match_over' && meta.slot === 0 && room.seats[1] && isPlainObject(msg.summary)) {
        room.inMatch = false;
        sendJson(room.seats[1].ws, {
          type: 'match_over',
          summary: msg.summary,
        });
        broadcastRoomState(room);
      }
    });

    ws.on('close', () => {
      leaveCurrentRoom(ws);
    });

    ws.on('error', () => {
      leaveCurrentRoom(ws);
    });
  });

  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Ashen Blade server listening on http://0.0.0.0:${PORT}`);
  });
}

void startServer();
