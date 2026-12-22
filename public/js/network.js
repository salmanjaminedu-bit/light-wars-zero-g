// Socket.io multiplayer client supporting custom HTTPS backend URLs (needed for Capacitor APK)
// plus REST helpers for Firebase Firestore leaderboard & match history.

export class NetworkClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.serverUrl = '';
    this.socket = null;
    this.connected = false;
    this.pingMs = null;
    this.pingLoop = null;
  }

  connect(serverUrl) {
    const cleaned = String(serverUrl || '').trim().replace(/\/+$/, '');
    this.serverUrl = cleaned;

    if (this.socket) {
      this.socket.disconnect();
      this.socket = null;
    }
    if (this.pingLoop) {
      clearInterval(this.pingLoop);
      this.pingLoop = null;
    }

    if (!cleaned || typeof window.io !== 'function') {
      this.connected = false;
      this.handlers.onConnection?.(false, 'No server URL');
      return;
    }

    this.socket = window.io(cleaned, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 8,
      reconnectionDelay: 1200,
      timeout: 8000,
    });

    this.socket.on('connect', () => {
      this.connected = true;
      this.measurePing();
      this.handlers.onConnection?.(true);
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this.handlers.onConnection?.(false);
    });

    this.socket.on('connect_error', () => {
      this.connected = false;
      this.handlers.onConnection?.(false, 'Cannot reach server');
    });

    this.socket.on('room:state', (state) => this.handlers.onState?.(state));
    this.socket.on('fx:shot', (d) => this.handlers.onShot?.(d));
    this.socket.on('fx:hit', (d) => this.handlers.onHit?.(d));
    this.socket.on('fx:kill', (d) => this.handlers.onKill?.(d));
    this.socket.on('fx:shield', (d) => this.handlers.onShield?.(d));
    this.socket.on('fx:respawn', (d) => this.handlers.onRespawn?.(d));
    this.socket.on('fx:matchEnd', (d) => this.handlers.onMatchEnd?.(d));
    this.socket.on('fx:matchReset', (s) => this.handlers.onMatchReset?.(s));

    this.pingLoop = setInterval(() => this.measurePing(), 3000);
  }

  measurePing() {
    if (!this.socket || !this.connected) return;
    const t0 = performance.now();
    this.socket.emit('net:ping', t0, (echo) => {
      this.pingMs = Math.round(performance.now() - echo);
      this.handlers.onPing?.(this.pingMs);
    });
  }

  emitAck(event, payload = {}) {
    return new Promise((resolve) => {
      if (!this.socket || !this.connected) {
        resolve({ ok: false, error: 'Not connected to multiplayer server. Check Server URL or play Solo AR.' });
        return;
      }
      this.socket.emit(event, payload, (res) => resolve(res || { ok: false }));
    });
  }

  createRoom(payload) { return this.emitAck('room:create', payload); }
  joinRoom(payload) { return this.emitAck('room:join', payload); }
  switchTeam(team) { return this.emitAck('room:switchTeam', { team }); }
  addBot() { return this.emitAck('room:addBot'); }
  clearBots() { return this.emitAck('room:clearBots'); }
  shieldBoost() { return this.emitAck('ar:shield'); }
  shoot(payload) { return this.emitAck('ar:shoot', payload); }

  leaveRoom() {
    this.socket?.emit('room:leave');
  }

  switchWeapon(weaponId) {
    this.socket?.emit('ar:weapon', weaponId);
  }

  reload() {
    this.socket?.emit('ar:reload');
  }

  rematch() {
    this.socket?.emit('room:rematch');
  }

  async fetchHealth() {
    if (!this.serverUrl) return null;
    try {
      const r = await fetch(`${this.serverUrl}/api/health`);
      return r.ok ? r.json() : null;
    } catch {
      return null;
    }
  }

  async fetchLeaderboard() {
    if (!this.serverUrl) return { ok: false, players: [] };
    try {
      const r = await fetch(`${this.serverUrl}/api/leaderboard`);
      return r.ok ? r.json() : { ok: false, players: [] };
    } catch {
      return { ok: false, players: [] };
    }
  }

  async fetchRecentMatches() {
    if (!this.serverUrl) return { ok: false, matches: [] };
    try {
      const r = await fetch(`${this.serverUrl}/api/matches`);
      return r.ok ? r.json() : { ok: false, matches: [] };
    } catch {
      return { ok: false, matches: [] };
    }
  }
}
