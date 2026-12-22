import express from 'express';
import http from 'http';
import path from 'path';
import os from 'os';
import { fileURLToPath } from 'url';
import { Server as SocketIOServer } from 'socket.io';
import { getPublicGameConfig } from './constants.js';
import { FirestoreStore } from './firestore.js';
import { RoomManager, normalizeRoomCode } from './roomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const PORT = Number(process.env.PORT) || 3000;

const app = express();
const server = http.createServer(app);
const io = new SocketIOServer(server, {
  cors: {
    origin: true,
    methods: ['GET', 'POST'],
    credentials: true,
  },
  pingInterval: 10000,
  pingTimeout: 8000,
});

// Enable CORS for Capacitor Android APK (`https://localhost` / `capacitor://localhost`)
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
  }
  if (req.method === 'OPTIONS') {
    res.sendStatus(204);
    return;
  }
  next();
});

app.use(express.json());
app.use(express.static(PUBLIC_DIR, { maxAge: process.env.NODE_ENV === 'production' ? '1h' : 0 }));

const store = new FirestoreStore();
await store.init();
const rooms = new RoomManager(io, store);

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    mode: 'ar-camera',
    uptimeSec: Math.floor(process.uptime()),
    firestore: store.getStatus(),
    ...rooms.getStats(),
  });
});

app.get('/api/config', (_req, res) => {
  res.json({
    ...getPublicGameConfig(),
    firestore: store.getStatus(),
  });
});

app.get('/api/leaderboard', async (_req, res) => {
  const players = await store.getLeaderboard(20);
  res.json({
    ok: true,
    source: store.mode,
    players,
  });
});

app.get('/api/matches', async (_req, res) => {
  const matches = await store.getRecentMatches(15);
  res.json({
    ok: true,
    source: store.mode,
    matches,
  });
});

app.get('*', (_req, res) => {
  res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
});

io.on('connection', (socket) => {
  socket.on('room:create', (payload = {}, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    const scoreLimit = Number(payload.scoreLimit) || 20;
    const preferredTeam = payload.team === 'cyan' || payload.team === 'magenta' ? payload.team : 'auto';
    const room = rooms.createRoom(scoreLimit);
    const result = rooms.joinSocketToRoom(socket, room, payload.nickname, preferredTeam);

    if (result.error) {
      room.dispose();
      respond({ ok: false, error: result.error });
      return;
    }

    respond({
      ok: true,
      code: room.code,
      playerId: result.player.id,
      team: result.player.team,
      nickname: result.player.nickname,
      config: getPublicGameConfig(),
      state: room.buildState(),
      firestore: store.getStatus(),
    });
  });

  socket.on('room:join', (payload = {}, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    const code = normalizeRoomCode(payload.code);
    if (!code) {
      respond({ ok: false, error: 'Enter a valid 5-character room code.' });
      return;
    }
    const room = rooms.getRoom(code);
    if (!room) {
      respond({ ok: false, error: `Room "${code}" not found. Check the code and try again.` });
      return;
    }

    const preferredTeam = payload.team === 'cyan' || payload.team === 'magenta' ? payload.team : 'auto';
    const result = rooms.joinSocketToRoom(socket, room, payload.nickname, preferredTeam);
    if (result.error) {
      respond({ ok: false, error: result.error });
      return;
    }

    respond({
      ok: true,
      code: room.code,
      playerId: result.player.id,
      team: result.player.team,
      nickname: result.player.nickname,
      config: getPublicGameConfig(),
      state: room.buildState(),
      firestore: store.getStatus(),
    });
  });

  socket.on('room:leave', () => {
    rooms.leaveCurrentRoom(socket);
  });

  socket.on('room:switchTeam', (payload = {}, ack) => {
    const room = rooms.getRoomForSocket(socket.id);
    if (!room) return;
    const ok = room.switchTeam(socket.id, payload.team);
    if (typeof ack === 'function') {
      const p = room.players.get(socket.id);
      ack({ ok, team: p ? p.team : null });
    }
  });

  socket.on('room:addBot', (_payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    const room = rooms.getRoomForSocket(socket.id);
    if (!room || room.hostId !== socket.id) {
      respond({ ok: false, error: 'Only the room host can add bots.' });
      return;
    }
    const res = room.addBot();
    if (res.error) {
      respond({ ok: false, error: res.error });
      return;
    }
    respond({ ok: true });
  });

  socket.on('room:clearBots', (_payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    const room = rooms.getRoomForSocket(socket.id);
    if (!room || room.hostId !== socket.id) {
      respond({ ok: false, error: 'Only the room host can remove bots.' });
      return;
    }
    room.clearBots();
    respond({ ok: true });
  });

  socket.on('room:rematch', () => {
    const room = rooms.getRoomForSocket(socket.id);
    if (room && room.hostId === socket.id && room.phase === 'ended') {
      room.restartMatch();
    }
  });

  socket.on('ar:weapon', (weaponId) => {
    const room = rooms.getRoomForSocket(socket.id);
    if (room) room.switchWeapon(socket.id, weaponId);
  });

  socket.on('ar:reload', () => {
    const room = rooms.getRoomForSocket(socket.id);
    if (room) room.startReload(socket.id);
  });

  socket.on('ar:shield', (_payload, ack) => {
    const respond = typeof ack === 'function' ? ack : () => {};
    const room = rooms.getRoomForSocket(socket.id);
    if (!room) {
      respond({ ok: false, error: 'Not in a room.' });
      return;
    }
    respond(room.activateShieldBoost(socket.id));
  });

  socket.on('ar:shoot', (payload, ack) => {
    const room = rooms.getRoomForSocket(socket.id);
    if (!room) return;
    const res = room.handleShot(socket.id, payload);
    if (typeof ack === 'function') ack(res);
  });

  socket.on('net:ping', (sentAt, ack) => {
    if (typeof ack === 'function') ack(sentAt);
  });

  socket.on('disconnect', () => {
    rooms.leaveCurrentRoom(socket);
  });
});

function getLanUrls(port) {
  const urls = [];
  for (const list of Object.values(os.networkInterfaces())) {
    if (!list) continue;
    for (const info of list) {
      if (info.family === 'IPv4' && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    }
  }
  return urls;
}

server.listen(PORT, '0.0.0.0', () => {
  console.log('\n⚡ Light Wars: Zero-G AR server is live!');
  console.log(`   Local:     http://localhost:${PORT}`);
  for (const u of getLanUrls(PORT)) console.log(`   Wi-Fi:     ${u}`);
  console.log(`   Database:  ${store.mode.toUpperCase()} (${store.enabled ? 'Firestore connected' : 'in-memory fallback'})`);
  console.log('');
});

function shutdown() {
  for (const room of rooms.rooms.values()) room.dispose();
  io.close(() => {
    server.close(() => process.exit(0));
  });
  setTimeout(() => process.exit(0), 2000).unref();
}

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
