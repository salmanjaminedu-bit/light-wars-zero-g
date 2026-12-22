import {
  ALLOWED_SCORE_LIMITS,
  DEFAULT_SCORE_LIMIT,
  ROOM_CODE_ALPHABET,
  ROOM_CODE_LENGTH,
} from './constants.js';
import { GameRoom } from './gameRoom.js';

export function sanitizeNickname(raw) {
  if (typeof raw !== 'string') {
    return `Pilot-${Math.floor(1000 + Math.random() * 9000)}`;
  }
  const cleaned = raw.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16);
  return cleaned.length > 0 ? cleaned : `Pilot-${Math.floor(1000 + Math.random() * 9000)}`;
}

export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return '';
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, ROOM_CODE_LENGTH);
}

export class RoomManager {
  constructor(io, store) {
    this.io = io;
    this.store = store;
    this.rooms = new Map();
    this.socketToRoom = new Map();
  }

  generateCode() {
    for (let i = 0; i < 60; i++) {
      let code = '';
      for (let j = 0; j < ROOM_CODE_LENGTH; j++) {
        code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return Date.now().toString(36).toUpperCase().slice(-ROOM_CODE_LENGTH);
  }

  createRoom(scoreLimit = DEFAULT_SCORE_LIMIT) {
    const safeLimit = ALLOWED_SCORE_LIMITS.includes(scoreLimit) ? scoreLimit : DEFAULT_SCORE_LIMIT;
    const code = this.generateCode();
    const room = new GameRoom(code, this.io, {
      scoreLimit: safeLimit,
      store: this.store,
      onEmpty: (emptyCode) => this.rooms.delete(emptyCode),
    });
    this.rooms.set(code, room);
    return room;
  }

  getRoom(code) {
    return this.rooms.get(normalizeRoomCode(code)) || null;
  }

  getRoomForSocket(socketId) {
    const code = this.socketToRoom.get(socketId);
    if (!code) return null;
    return this.rooms.get(code) || null;
  }

  joinSocketToRoom(socket, room, nickname, preferredTeam = 'auto') {
    this.leaveCurrentRoom(socket);
    const safeName = sanitizeNickname(nickname);
    const res = room.addPlayer(socket.id, safeName, preferredTeam);
    if (res.error) return res;

    this.socketToRoom.set(socket.id, room.code);
    socket.join(room.code);
    return { room, player: res.player };
  }

  leaveCurrentRoom(socket) {
    const code = this.socketToRoom.get(socket.id);
    if (!code) return;
    this.socketToRoom.delete(socket.id);
    socket.leave(code);
    const room = this.rooms.get(code);
    if (room) room.removePlayer(socket.id);
  }

  getStats() {
    let players = 0;
    for (const r of this.rooms.values()) {
      players += r.humanCount;
    }
    return {
      rooms: this.rooms.size,
      players,
    };
  }
}
