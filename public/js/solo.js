// Offline Solo AR Practice engine.
// Lets players immediately open the camera, detect real people with MediaPipe,
// shoot all 4 weapons, land headshots, and track combos without needing a server URL yet.

import { COMBAT, WEAPONS, WEAPON_ORDER } from './config.js';

export class SoloEngine {
  constructor() {
    this.reset();
  }

  reset() {
    this.weapon = 'pulse';
    this.hp = COMBAT.maxHp;
    this.shield = COMBAT.spawnShield;
    this.kills = 0;
    this.headshots = 0;
    this.streak = 0;
    this.shieldBoostReadyAt = 0;
    this.weaponState = {};
    for (const id of WEAPON_ORDER) {
      this.weaponState[id] = {
        ammo: WEAPONS[id].magSize,
        reloading: false,
        reloadEndsAt: 0,
        nextFireAt: 0,
      };
    }
    this.targetVitals = new Map(); // trackId -> { hp, shield, downUntil }
    this.killFeed = [];
  }

  tick(now) {
    for (const id of WEAPON_ORDER) {
      const ws = this.weaponState[id];
      if (ws.reloading && now >= ws.reloadEndsAt) {
        ws.reloading = false;
        ws.reloadEndsAt = 0;
        ws.ammo = WEAPONS[id].magSize;
      }
    }

    for (const [tid, v] of this.targetVitals.entries()) {
      if (v.downUntil > 0 && now >= v.downUntil) {
        v.hp = 100;
        v.shield = 25;
        v.downUntil = 0;
      }
      if (now - v.lastTouched > 20000) {
        this.targetVitals.delete(tid);
      }
    }
  }

  getVitals(targetId, now) {
    let v = this.targetVitals.get(targetId);
    if (!v) {
      v = { hp: 100, shield: 25, downUntil: 0, lastTouched: now };
      this.targetVitals.set(targetId, v);
    }
    v.lastTouched = now;
    return v;
  }

  switchWeapon(id) {
    if (!WEAPONS[id] || this.weapon === id) return false;
    const prev = this.weaponState[this.weapon];
    if (prev && prev.reloading) {
      prev.reloading = false;
      prev.reloadEndsAt = 0;
    }
    this.weapon = id;
    return true;
  }

  startReload(now) {
    const ws = this.weaponState[this.weapon];
    const spec = WEAPONS[this.weapon];
    if (ws.reloading || ws.ammo >= spec.magSize) return false;
    ws.reloading = true;
    ws.reloadEndsAt = now + spec.reloadMs;
    return true;
  }

  shieldBoost(now) {
    if (now < this.shieldBoostReadyAt || this.shield >= COMBAT.maxShield) return false;
    this.shield = Math.min(COMBAT.maxShield, this.shield + COMBAT.shieldBoostAmount);
    this.shieldBoostReadyAt = now + COMBAT.shieldBoostCooldownMs;
    return true;
  }

  fire(hitList, now) {
    this.tick(now);
    const spec = WEAPONS[this.weapon];
    const ws = this.weaponState[this.weapon];
    if (ws.reloading || now < ws.nextFireAt) return { ok: false, reason: 'cooldown' };
    if (ws.ammo <= 0) {
      this.startReload(now);
      return { ok: false, reason: 'reloading' };
    }

    ws.ammo -= 1;
    ws.nextFireAt = now + spec.fireRateMs;

    const results = [];
    for (const h of hitList) {
      const v = this.getVitals(h.targetId, now);
      if (v.downUntil > 0) continue;

      const isHead = h.hitZone === 'head';
      const dmg = Math.round(spec.damage * (h.pelletsHit || 1) * (isHead ? COMBAT.headshotMult : 1));
      let rem = dmg;
      let shieldHit = false;
      if (v.shield > 0) {
        const abs = Math.min(v.shield, rem);
        v.shield -= abs;
        rem -= abs;
        shieldHit = abs > 0;
      }
      if (rem > 0) v.hp = Math.max(0, v.hp - rem);
      if (isHead) this.headshots += 1;

      const killed = v.hp <= 0;
      let feedEntry = null;
      if (killed) {
        v.downUntil = now + 2600;
        this.kills += 1;
        this.streak += 1;
        this.hp = Math.min(COMBAT.maxHp, this.hp + COMBAT.killSiphonHp);
        this.shield = Math.min(COMBAT.maxShield, this.shield + COMBAT.killSiphonShield);
        feedEntry = {
          id: `${now}_${Math.random().toString(36).slice(2, 6)}`,
          killerName: 'YOU',
          killerTeam: 'cyan',
          victimName: h.label || 'TARGET',
          victimTeam: 'magenta',
          weapon: this.weapon,
          hitZone: h.hitZone,
        };
        this.killFeed.unshift(feedEntry);
        if (this.killFeed.length > 6) this.killFeed.length = 6;
      }

      results.push({
        targetId: h.targetId,
        label: h.label,
        x: h.x,
        y: h.y,
        damage: dmg,
        shieldHit,
        hitZone: h.hitZone,
        killed,
        feedEntry,
      });
    }

    if (ws.ammo <= 0) this.startReload(now);
    return { ok: true, results, ammo: ws.ammo, reloading: ws.reloading };
  }

  getHudSnapshot(now) {
    const ws = this.weaponState[this.weapon];
    const ammoMap = {};
    for (const id of WEAPON_ORDER) ammoMap[id] = this.weaponState[id].ammo;
    return {
      hp: this.hp,
      shield: this.shield,
      kills: this.kills,
      headshots: this.headshots,
      streak: this.streak,
      weapon: this.weapon,
      ammo: ammoMap,
      reloadLeftMs: ws.reloading ? Math.max(0, ws.reloadEndsAt - now) : 0,
      shieldBoostLeftMs: Math.max(0, this.shieldBoostReadyAt - now),
    };
  }
}
