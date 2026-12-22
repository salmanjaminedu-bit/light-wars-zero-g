// Authoritative AR Camera Shooter multiplayer room.
// Validates shots, ammo, reloads, cooldowns, shield boosts, friendly fire rules,
// kills, match cycles, and persists rooms/kills/matches to Firebase Firestore.

import {
  COMBAT,
  DEFAULT_SCORE_LIMIT,
  MATCH_END_DELAY_MS,
  MAX_KILL_FEED,
  MAX_PLAYERS_PER_ROOM,
  RESPAWN_TIME_MS,
  WEAPONS,
  WEAPON_ORDER,
} from './constants.js';

const BOT_CALLSIGNS = ['NOVA', 'VEX', 'KESTREL', 'ION', 'PULSE', 'ORION', 'ECHO', 'STRYX'];

function createWeaponState() {
  const ws = {};
  for (const id of WEAPON_ORDER) {
    ws[id] = {
      ammo: WEAPONS[id].magSize,
      reloading: false,
      reloadEndsAt: 0,
      nextFireAt: 0,
    };
  }
  return ws;
}

export class GameRoom {
  constructor(code, io, { scoreLimit = DEFAULT_SCORE_LIMIT, store = null, onEmpty } = {}) {
    this.code = code;
    this.io = io;
    this.store = store;
    this.onEmpty = onEmpty || (() => {});
    this.scoreLimit = scoreLimit;
    this.hostId = null;

    this.players = new Map();
    this.teamScores = { cyan: 0, magenta: 0 };
    this.killFeed = [];
    this.phase = 'playing'; // 'playing' | 'ended'
    this.winner = null;
    this.matchStartedAt = Date.now();
    this.rematchEndsAt = 0;
    this.nextBotSeq = 1;
    this.disposed = false;

    this.timerHandle = setInterval(() => this.tick(), 200);
  }

  get humanCount() {
    let count = 0;
    for (const p of this.players.values()) {
      if (!p.isBot) count++;
    }
    return count;
  }

  getTeamCounts() {
    let cyan = 0;
    let magenta = 0;
    for (const p of this.players.values()) {
      if (p.team === 'cyan') cyan++;
      else magenta++;
    }
    return { cyan, magenta };
  }

  chooseTeam(preferred) {
    if (preferred === 'cyan' || preferred === 'magenta') return preferred;
    const c = this.getTeamCounts();
    if (c.cyan < c.magenta) return 'cyan';
    if (c.magenta < c.cyan) return 'magenta';
    return Math.random() < 0.5 ? 'cyan' : 'magenta';
  }

  addPlayer(id, nickname, preferredTeam = 'auto', { isBot = false } = {}) {
    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      return { error: `Room is full (max ${MAX_PLAYERS_PER_ROOM} players).` };
    }

    const now = Date.now();
    const team = this.chooseTeam(preferredTeam);
    const player = {
      id,
      nickname,
      team,
      isBot,
      hp: COMBAT.maxHp,
      shield: COMBAT.spawnShield,
      alive: true,
      respawnAt: 0,
      invulnUntil: now + COMBAT.spawnInvulnMs,
      shieldBoostReadyAt: 0,
      weapon: 'pulse',
      swapReadyAt: 0,
      weaponState: createWeaponState(),
      kills: 0,
      deaths: 0,
      headshots: 0,
      damageDealt: 0,
      streak: 0,
      lastBotShotAt: now + 1800,
    };

    const wasEmpty = this.players.size === 0;
    this.players.set(id, player);
    if (!isBot && !this.hostId) {
      this.hostId = id;
    }

    this.broadcastState();
    this.syncRoomToFirestore(wasEmpty);
    return { player };
  }

  removePlayer(id) {
    if (!this.players.has(id)) return;
    this.players.delete(id);

    if (this.hostId === id) {
      this.hostId = null;
      for (const p of this.players.values()) {
        if (!p.isBot) {
          this.hostId = p.id;
          break;
        }
      }
    }

    if (this.humanCount === 0) {
      this.dispose();
      this.onEmpty(this.code);
      return;
    }

    this.broadcastState();
    this.syncRoomToFirestore(false);
  }

  addBot() {
    if (this.players.size >= MAX_PLAYERS_PER_ROOM) {
      return { error: 'Room is full.' };
    }
    const idx = this.nextBotSeq++;
    const label = BOT_CALLSIGNS[(idx - 1) % BOT_CALLSIGNS.length];
    return this.addPlayer(`bot_${this.code}_${idx}`, `${label}-${idx}`, 'auto', { isBot: true });
  }

  clearBots() {
    let removed = 0;
    for (const [id, p] of this.players.entries()) {
      if (p.isBot) {
        this.players.delete(id);
        removed++;
      }
    }
    if (removed > 0) {
      this.broadcastState();
      this.syncRoomToFirestore(false);
    }
    return removed;
  }

  switchTeam(playerId, targetTeam) {
    const p = this.players.get(playerId);
    if (!p || p.isBot) return false;
    const nextTeam = targetTeam === 'cyan' || targetTeam === 'magenta'
      ? targetTeam
      : p.team === 'cyan' ? 'magenta' : 'cyan';
    if (nextTeam === p.team) return false;

    p.team = nextTeam;
    this.respawnPlayer(p, Date.now());
    this.broadcastState();
    return true;
  }

  switchWeapon(playerId, weaponId) {
    const p = this.players.get(playerId);
    if (!p || !WEAPONS[weaponId] || p.weapon === weaponId) return false;
    const prev = p.weaponState[p.weapon];
    if (prev && prev.reloading) {
      prev.reloading = false;
      prev.reloadEndsAt = 0;
    }
    p.weapon = weaponId;
    p.swapReadyAt = Date.now() + COMBAT.swapCooldownMs;
    this.broadcastState();
    return true;
  }

  startReload(playerId) {
    const p = this.players.get(playerId);
    if (!p || !p.alive) return false;
    const ws = p.weaponState[p.weapon];
    const spec = WEAPONS[p.weapon];
    if (!ws || ws.reloading || ws.ammo >= spec.magSize) return false;
    ws.reloading = true;
    ws.reloadEndsAt = Date.now() + spec.reloadMs;
    this.broadcastState();
    return true;
  }

  activateShieldBoost(playerId) {
    const p = this.players.get(playerId);
    const now = Date.now();
    if (!p || !p.alive || this.phase !== 'playing') return { ok: false, error: 'Cannot boost right now.' };
    if (now < p.shieldBoostReadyAt) return { ok: false, error: 'Shield boost recharging.' };
    if (p.shield >= COMBAT.maxShield) return { ok: false, error: 'Shield is already full.' };

    p.shield = Math.min(COMBAT.maxShield, p.shield + COMBAT.shieldBoostAmount);
    p.shieldBoostReadyAt = now + COMBAT.shieldBoostCooldownMs;
    this.io.to(this.code).emit('fx:shield', {
      playerId: p.id,
      nickname: p.nickname,
      team: p.team,
      shield: p.shield,
    });
    this.broadcastState();
    return { ok: true, shield: p.shield };
  }

  /**
   * Handle an AR camera shot reported by a client.
   * `hits` is an optional array of `{ targetId, hitZone, pelletsHit }` intersected in the camera view.
   */
  handleShot(playerId, payload = {}) {
    const shooter = this.players.get(playerId);
    const now = Date.now();
    if (!shooter || !shooter.alive || this.phase !== 'playing') {
      return { ok: false, reason: 'inactive' };
    }

    const weaponId = typeof payload.weapon === 'string' && WEAPONS[payload.weapon]
      ? payload.weapon
      : shooter.weapon;
    if (weaponId !== shooter.weapon) {
      this.switchWeapon(shooter.id, weaponId);
    }

    const spec = WEAPONS[shooter.weapon];
    const ws = shooter.weaponState[shooter.weapon];

    // Complete reload if timer elapsed before tick() ran
    if (ws.reloading && now >= ws.reloadEndsAt) {
      ws.reloading = false;
      ws.reloadEndsAt = 0;
      ws.ammo = spec.magSize;
    }

    if (ws.reloading || now < shooter.swapReadyAt || now < ws.nextFireAt) {
      return { ok: false, reason: 'cooldown' };
    }
    if (ws.ammo <= 0) {
      ws.reloading = true;
      ws.reloadEndsAt = now + spec.reloadMs;
      this.broadcastState();
      return { ok: false, reason: 'reloading' };
    }

    // Firing cancels spawn protection immediately
    shooter.invulnUntil = 0;
    ws.ammo -= 1;
    ws.nextFireAt = now + spec.fireRateMs;

    const hitReports = Array.isArray(payload.hits) ? payload.hits.slice(0, spec.pierce ? 4 : 1) : [];
    const results = [];

    for (const hr of hitReports) {
      if (this.phase === 'ended') break;
      const target = this.pickTarget(shooter, hr?.targetId);
      if (!target) continue;

      const hitZone = hr?.hitZone === 'head' ? 'head' : 'body';
      const maxPellets = spec.pellets;
      const rawPellets = Number.isInteger(hr?.pelletsHit) ? hr.pelletsHit : 1;
      const pelletsHit = Math.max(1, Math.min(maxPellets, rawPellets));

      const baseDmg = spec.damage * pelletsHit;
      const finalDmg = Math.round(baseDmg * (hitZone === 'head' ? COMBAT.headshotMult : 1));
      const outcome = this.applyDamage(target, shooter, finalDmg, shooter.weapon, hitZone, now);
      results.push({
        targetId: target.id,
        targetName: target.nickname,
        damage: outcome.appliedDamage,
        shieldHit: outcome.shieldHit,
        hitZone,
        killed: outcome.killed,
        blocked: outcome.blocked,
      });
    }

    if (ws.ammo <= 0) {
      ws.reloading = true;
      ws.reloadEndsAt = now + spec.reloadMs;
    }

    this.io.to(this.code).emit('fx:shot', {
      shooterId: shooter.id,
      shooterTeam: shooter.team,
      weapon: shooter.weapon,
      hits: results,
    });

    this.broadcastState();
    return { ok: true, results, ammo: ws.ammo, reloading: ws.reloading };
  }

  /**
   * Resolve a valid living enemy target (strictly disables friendly fire).
   */
  pickTarget(shooter, preferredId) {
    if (preferredId) {
      const candidate = this.players.get(preferredId);
      if (candidate && candidate.alive && candidate.team !== shooter.team && candidate.id !== shooter.id) {
        return candidate;
      }
      // Explicit target was invalid, dead, or a teammate (friendly fire disabled).
      return null;
    }

    // Auto-target mode: pick a living enemy when player shoots a real person without manual selection.
    const enemies = [];
    for (const p of this.players.values()) {
      if (p.alive && p.team !== shooter.team) {
        enemies.push(p);
      }
    }
    if (enemies.length === 0) return null;
    return enemies[Math.floor(Math.random() * enemies.length)];
  }

  applyDamage(target, attacker, amount, weapon, hitZone, now) {
    if (!target.alive) {
      return { appliedDamage: 0, shieldHit: false, killed: false, blocked: true };
    }
    if (now < target.invulnUntil) {
      return { appliedDamage: 0, shieldHit: true, killed: false, blocked: true };
    }

    let remaining = amount;
    let shieldHit = false;
    if (target.shield > 0) {
      const absorbed = Math.min(target.shield, remaining);
      target.shield -= absorbed;
      remaining -= absorbed;
      shieldHit = absorbed > 0;
    }
    if (remaining > 0) {
      target.hp = Math.max(0, target.hp - remaining);
    }

    attacker.damageDealt += amount;
    if (hitZone === 'head') attacker.headshots += 1;

    const killed = target.hp <= 0;
    this.io.to(this.code).emit('fx:hit', {
      attackerId: attacker.id,
      targetId: target.id,
      attackerTeam: attacker.team,
      targetTeam: target.team,
      damage: amount,
      shieldHit,
      hitZone,
      killed,
      weapon,
    });

    if (killed) {
      this.handleKill(target, attacker, weapon, hitZone, now);
    }

    return { appliedDamage: amount, shieldHit, killed, blocked: false };
  }

  handleKill(victim, attacker, weapon, hitZone, now) {
    victim.alive = false;
    victim.respawnAt = now + RESPAWN_TIME_MS;
    victim.deaths += 1;
    victim.streak = 0;

    attacker.kills += 1;
    attacker.streak += 1;
    // Zero-G Siphon reward on kill
    attacker.hp = Math.min(COMBAT.maxHp, attacker.hp + COMBAT.killSiphonHp);
    attacker.shield = Math.min(COMBAT.maxShield, attacker.shield + COMBAT.killSiphonShield);

    this.teamScores[attacker.team] += 1;

    const entry = {
      id: `${now}_${Math.random().toString(36).slice(2, 6)}`,
      killerName: attacker.nickname,
      killerTeam: attacker.team,
      victimName: victim.nickname,
      victimTeam: victim.team,
      weapon,
      hitZone,
      at: now,
    };
    this.killFeed.unshift(entry);
    if (this.killFeed.length > MAX_KILL_FEED) {
      this.killFeed.length = MAX_KILL_FEED;
    }

    this.store?.recordKill(this.code, entry);

    this.io.to(this.code).emit('fx:kill', {
      killerId: attacker.id,
      victimId: victim.id,
      entry,
      streak: attacker.streak,
      teamScores: { ...this.teamScores },
    });

    if (this.teamScores[attacker.team] >= this.scoreLimit) {
      this.finishMatch(attacker.team, now);
    }
  }

  finishMatch(winnerTeam, now) {
    this.phase = 'ended';
    this.winner = winnerTeam;
    this.rematchEndsAt = now + MATCH_END_DELAY_MS;

    const scoreboard = this.buildScoreboard();
    const durationSec = Math.max(1, Math.round((now - this.matchStartedAt) / 1000));
    const mvp = scoreboard.length > 0 ? scoreboard[0] : null;

    this.io.to(this.code).emit('fx:matchEnd', {
      winner: winnerTeam,
      teamScores: { ...this.teamScores },
      scoreLimit: this.scoreLimit,
      durationSec,
      mvp,
      rematchLeftMs: MATCH_END_DELAY_MS,
      scoreboard,
    });

    this.store?.recordMatchEnd({
      roomCode: this.code,
      winner: winnerTeam,
      teamScores: { ...this.teamScores },
      scoreLimit: this.scoreLimit,
      durationSec,
      mvp,
      scoreboard,
    });
  }

  respawnPlayer(p, now) {
    p.hp = COMBAT.maxHp;
    p.shield = COMBAT.spawnShield;
    p.alive = true;
    p.respawnAt = 0;
    p.invulnUntil = now + COMBAT.spawnInvulnMs;
    p.weaponState = createWeaponState();
  }

  restartMatch() {
    const now = Date.now();
    this.teamScores = { cyan: 0, magenta: 0 };
    this.killFeed = [];
    this.phase = 'playing';
    this.winner = null;
    this.matchStartedAt = now;
    this.rematchEndsAt = 0;

    for (const p of this.players.values()) {
      p.kills = 0;
      p.deaths = 0;
      p.headshots = 0;
      p.damageDealt = 0;
      p.streak = 0;
      p.shieldBoostReadyAt = 0;
      this.respawnPlayer(p, now);
    }

    this.io.to(this.code).emit('fx:matchReset', this.buildState());
    this.syncRoomToFirestore(false);
  }

  tick() {
    if (this.disposed) return;
    const now = Date.now();
    let changed = false;

    if (this.phase === 'ended') {
      if (now >= this.rematchEndsAt) {
        this.restartMatch();
      }
      return;
    }

    for (const p of this.players.values()) {
      if (!p.alive && now >= p.respawnAt) {
        this.respawnPlayer(p, now);
        changed = true;
        this.io.to(this.code).emit('fx:respawn', { id: p.id, team: p.team });
      }

      for (const wid of WEAPON_ORDER) {
        const ws = p.weaponState[wid];
        if (ws.reloading && now >= ws.reloadEndsAt) {
          ws.reloading = false;
          ws.reloadEndsAt = 0;
          ws.ammo = WEAPONS[wid].magSize;
          changed = true;
        }
      }

      // Gentle simulated bot return-fire so solo/duo testing feels alive
      if (p.isBot && p.alive && now >= p.lastBotShotAt) {
        p.lastBotShotAt = now + 2100 + Math.random() * 2400;
        const enemies = Array.from(this.players.values()).filter(
          (e) => e.alive && e.team !== p.team
        );
        if (enemies.length > 0 && Math.random() < 0.65) {
          const target = enemies[Math.floor(Math.random() * enemies.length)];
          const botWeapon = Math.random() < 0.2 ? 'railgun' : Math.random() < 0.45 ? 'scatter' : 'pulse';
          const hitZone = Math.random() < 0.16 ? 'head' : 'body';
          const dmg = Math.round((botWeapon === 'railgun' ? 38 : botWeapon === 'scatter' ? 22 : 14) * (hitZone === 'head' ? 1.3 : 1));
          this.applyDamage(target, p, dmg, botWeapon, hitZone, now);
          changed = true;
        }
      }
    }

    if (changed) {
      this.broadcastState();
    }
  }

  buildScoreboard() {
    const list = [];
    for (const p of this.players.values()) {
      list.push({
        id: p.id,
        nickname: p.nickname,
        team: p.team,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        damageDealt: Math.round(p.damageDealt),
        isBot: p.isBot,
        isHost: p.id === this.hostId,
      });
    }
    list.sort((a, b) => b.kills - a.kills || a.deaths - b.deaths || b.damageDealt - a.damageDealt);
    return list;
  }

  buildState() {
    const now = Date.now();
    const players = [];
    for (const p of this.players.values()) {
      const ws = p.weaponState[p.weapon];
      players.push({
        id: p.id,
        nickname: p.nickname,
        team: p.team,
        isBot: p.isBot,
        isHost: p.id === this.hostId,
        hp: Math.round(p.hp),
        shield: Math.round(p.shield),
        alive: p.alive,
        respawnLeftMs: p.alive ? 0 : Math.max(0, p.respawnAt - now),
        shieldBoostLeftMs: Math.max(0, p.shieldBoostReadyAt - now),
        weapon: p.weapon,
        ammo: WEAPON_ORDER.reduce((acc, wid) => {
          acc[wid] = p.weaponState[wid].ammo;
          return acc;
        }, {}),
        reloadLeftMs: ws.reloading ? Math.max(0, ws.reloadEndsAt - now) : 0,
        kills: p.kills,
        deaths: p.deaths,
        headshots: p.headshots,
        damageDealt: Math.round(p.damageDealt),
      });
    }

    return {
      code: this.code,
      hostId: this.hostId,
      scoreLimit: this.scoreLimit,
      phase: this.phase,
      winner: this.winner,
      rematchLeftMs: this.phase === 'ended' ? Math.max(0, this.rematchEndsAt - now) : 0,
      teamScores: { ...this.teamScores },
      teamCounts: this.getTeamCounts(),
      players,
      scoreboard: this.buildScoreboard(),
      killFeed: this.killFeed,
    };
  }

  broadcastState() {
    this.io.to(this.code).emit('room:state', this.buildState());
  }

  syncRoomToFirestore(created = false) {
    const host = this.players.get(this.hostId);
    this.store?.upsertRoom({
      code: this.code,
      hostName: host ? host.nickname : 'Host',
      scoreLimit: this.scoreLimit,
      status: this.phase,
      teamScores: { ...this.teamScores },
      playerCount: this.players.size,
      created,
    });
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    clearInterval(this.timerHandle);
  }
}
