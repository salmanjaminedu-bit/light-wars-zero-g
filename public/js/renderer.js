// Transparent 60 FPS AR HUD Canvas overlay drawn directly on top of the live camera feed.
// Renders MediaPipe person lock-on boxes, head/body zones, tracer beams originating from
// the actual first-person weapon muzzle tip, AK-47 viewmodel, particles, rings, and reticle.

import { Gun3DViewmodel } from './gun3d.js';
import { WeaponViewmodel } from './viewmodel.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class ARRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.gun3d = new Gun3DViewmodel(document.getElementById('gun3dCanvas'));
    this.viewmodel = new WeaponViewmodel();
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.beams = [];
    this.particles = [];
    this.rings = [];
    this.floatTexts = [];
    this.flashTargets = new Map();

    this.shakeMag = 0;
    this.bloom = 0;
    this.hitMarkerTimer = 0;
    this.hitMarkerMode = 'body';
    this.damageFlash = 0;

    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  getReticle() {
    return { x: this.width * 0.5, y: this.height * 0.42 };
  }

  isPointOnWeapon(sx, sy) {
    if (this.gun3d.ready) return this.gun3d.isPointOnWeapon(sx, sy);
    return this.viewmodel.containsPoint(sx, sy);
  }

  triggerShotFX(weapon, team, targetX, targetY, hitCount = 1) {
    if (this.gun3d.ready) this.gun3d.triggerShot(weapon);
    else this.viewmodel.triggerShot(weapon);
    const muzzle = this.gun3d.ready
      ? this.gun3d.getMuzzleScreenPos()
      : this.viewmodel.getMuzzleScreenPos(this.width, this.height);
    const startX = muzzle.x;
    const startY = muzzle.y;
    const teamColor = team === 'magenta' ? '#ff2bd6' : '#00f0ff';

    if (weapon === 'ak47') {
      const ox = (Math.random() - 0.5) * 14;
      const oy = (Math.random() - 0.5) * 12;
      this.beams.push({
        x1: startX,
        y1: startY,
        x2: targetX + ox,
        y2: targetY + oy,
        color: '#fff4c2',
        outer: '#ff8e24',
        width: 4.2,
        life: 0.085,
        maxLife: 0.085,
      });
      this.shakeMag = Math.max(this.shakeMag, 5.2);
      this.bloom = Math.min(22, this.bloom + 7);
      if (hitCount > 0) this.spawnSparks(targetX + ox, targetY + oy, '#ffae3d', 6, 210);
      return;
    }

    if (weapon === 'scatter') {
      for (let i = 0; i < 5; i++) {
        const ox = (Math.random() - 0.5) * 90;
        const oy = (Math.random() - 0.5) * 70;
        this.beams.push({
          x1: startX,
          y1: startY,
          x2: targetX + ox,
          y2: targetY + oy,
          color: '#ff9d42',
          outer: teamColor,
          width: 4.5,
          life: 0.16,
          maxLife: 0.16,
        });
      }
      this.shakeMag = Math.max(this.shakeMag, 8.5);
      this.bloom = Math.min(24, this.bloom + 14);
      return;
    }

    if (weapon === 'railgun') {
      this.beams.push({
        x1: startX,
        y1: startY,
        x2: targetX,
        y2: targetY,
        color: '#ffffff',
        outer: teamColor,
        width: 12,
        life: 0.38,
        maxLife: 0.38,
      });
      this.rings.push({ x: targetX, y: targetY, color: '#ffffff', r0: 8, r1: 72, life: 0.3, maxLife: 0.3, w: 3.5 });
      this.shakeMag = Math.max(this.shakeMag, 12);
      this.bloom = Math.min(26, this.bloom + 18);
      return;
    }

    const ox = (Math.random() - 0.5) * (weapon === 'smg' ? 24 : 8);
    const oy = (Math.random() - 0.5) * (weapon === 'smg' ? 20 : 6);
    this.beams.push({
      x1: startX,
      y1: startY,
      x2: targetX + ox,
      y2: targetY + oy,
      color: weapon === 'smg' ? '#b6ff6e' : '#e8ffff',
      outer: teamColor,
      width: weapon === 'smg' ? 3.5 : 5.5,
      life: weapon === 'smg' ? 0.08 : 0.13,
      maxLife: weapon === 'smg' ? 0.08 : 0.13,
    });
    this.shakeMag = Math.max(this.shakeMag, weapon === 'smg' ? 2.5 : 4.2);
    this.bloom = Math.min(20, this.bloom + (weapon === 'smg' ? 4 : 6.5));
    if (hitCount > 0) this.spawnSparks(targetX + ox, targetY + oy, weapon === 'smg' ? '#a8ff60' : teamColor, 5, 190);
  }

  triggerHitFX(x, y, { headshot = false, shield = false, kill = false, damage = 0, label = '' } = {}) {
    this.hitMarkerTimer = kill ? 0.3 : 0.17;
    this.hitMarkerMode = kill ? 'kill' : headshot ? 'head' : shield ? 'shield' : 'body';
    const color = kill ? '#ff4d6d' : headshot ? '#ffcb3b' : shield ? '#55d8ff' : '#ffffff';
    this.spawnSparks(x, y, color, kill ? 22 : headshot ? 14 : 9, kill ? 320 : 220);

    if (kill) {
      this.rings.push({ x, y, color: '#ff2bd6', r0: 10, r1: 96, life: 0.42, maxLife: 0.42, w: 4 });
      this.rings.push({ x, y, color: '#ffffff', r0: 6, r1: 58, life: 0.28, maxLife: 0.28, w: 2.8 });
    } else if (headshot) {
      this.rings.push({ x, y, color: '#ffcb3b', r0: 8, r1: 50, life: 0.25, maxLife: 0.25, w: 3 });
    }

    if (label) {
      this.floatTexts.push({ x, y: y - 18, text: label, color, vy: -64, life: 0.9, maxLife: 0.9, big: kill || headshot });
    } else if (damage > 0) {
      const txt = headshot ? `HEADSHOT -${damage}` : `-${damage}`;
      this.floatTexts.push({ x, y: y - 14, text: txt, color, vy: -58, life: 0.78, maxLife: 0.78, big: headshot });
    }
  }

  flashTarget(targetId) {
    this.flashTargets.set(targetId, 0.11);
  }

  triggerDamageFlash() {
    this.damageFlash = 0.85;
    this.shakeMag = Math.max(this.shakeMag, 8);
  }

  spawnSparks(x, y, color, count = 8, speed = 220) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.8);
      const life = 0.22 + Math.random() * 0.25;
      this.particles.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        color,
        life,
        maxLife: life,
        size: 2 + Math.random() * 2.2,
      });
    }
    if (this.particles.length > 220) {
      this.particles.splice(0, this.particles.length - 220);
    }
  }

  update(dt) {
    this.viewmodel.update(dt);
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life -= dt;
      if (this.beams[i].life <= 0) this.beams.splice(i, 1);
    }
    const drag = Math.exp(-4.2 * dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= drag;
      p.vy *= drag;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life -= dt;
      if (this.rings[i].life <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      f.life -= dt;
      if (f.life <= 0) {
        this.floatTexts.splice(i, 1);
        continue;
      }
      f.y += f.vy * dt;
      f.vy *= Math.exp(-2.8 * dt);
    }
    for (const [id, left] of this.flashTargets.entries()) {
      if (left - dt <= 0) this.flashTargets.delete(id);
      else this.flashTargets.set(id, left - dt);
    }

    this.shakeMag = Math.max(0, this.shakeMag - dt * 36);
    this.bloom = Math.max(0, this.bloom - dt * 42);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.4);
  }

  render({
    targets = [],
    lockedTarget = null,
    lockedZone = null,
    vitalsMap = null,
    weapon = 'ak47',
    team = 'cyan',
    reloadFrac = 0,
    reloading = false,
    isPlaying = false,
    cameraActive = false,
    timeSec = 0,
    dt = 0.016,
  }) {
    this.update(dt);
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    if (!cameraActive) {
      this.drawFallbackGrid(ctx, timeSec);
    }

    const sx = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 1.8 : 0;
    const sy = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 1.8 : 0;

    ctx.save();
    ctx.translate(sx, sy);

    for (const t of targets) {
      const isLocked = lockedTarget && lockedTarget.id === t.id;
      const vitals = vitalsMap ? vitalsMap.get(t.id) : null;
      this.drawTargetBox(ctx, t, { isLocked, lockedZone: isLocked ? lockedZone : null, vitals, team, timeSec });
    }

    this.drawBeams(ctx);
    this.drawRings(ctx);
    this.drawParticles(ctx);
    this.drawFloatTexts(ctx);
    ctx.restore();

    if (isPlaying) {
      this.drawVisorCorners(ctx, team);
      this.drawReticle(ctx, team, lockedTarget, lockedZone, reloadFrac, timeSec);
    }

    if (this.gun3d.ready) {
      this.gun3d.render({
        weapon,
        team,
        reloading,
        reloadFrac,
        isPlaying,
        dt,
      });
    } else if (isPlaying) {
      this.viewmodel.render(ctx, this.width, this.height, {
        weapon,
        team,
        reloadFrac,
        reloading,
        timeSec,
      });
    } else {
      ctx.save();
      ctx.globalAlpha = 0.45;
      this.viewmodel.render(ctx, this.width, this.height, {
        weapon: 'ak47',
        team: 'cyan',
        reloadFrac: 0,
        reloading: false,
        timeSec,
      });
      ctx.restore();
    }

    if (this.damageFlash > 0.01) {
      const grad = ctx.createRadialGradient(
        this.width * 0.5,
        this.height * 0.5,
        Math.min(this.width, this.height) * 0.28,
        this.width * 0.5,
        this.height * 0.5,
        Math.max(this.width, this.height) * 0.72
      );
      grad.addColorStop(0, 'rgba(255, 45, 95, 0)');
      grad.addColorStop(1, `rgba(255, 45, 95, ${(this.damageFlash * 0.48).toFixed(3)})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.width, this.height);
    }
  }

  drawFallbackGrid(ctx, timeSec) {
    const grad = ctx.createRadialGradient(
      this.width * 0.5,
      this.height * 0.45,
      40,
      this.width * 0.5,
      this.height * 0.5,
      Math.max(this.width, this.height) * 0.75
    );
    grad.addColorStop(0, '#0f1b38');
    grad.addColorStop(1, '#04070f');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, this.width, this.height);

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.08)';
    ctx.lineWidth = 1;
    const step = 52;
    const drift = (timeSec * 14) % step;
    ctx.beginPath();
    for (let x = -step + drift; x < this.width + step; x += step) {
      ctx.moveTo(x, 0); ctx.lineTo(x, this.height);
    }
    for (let y = -step + drift; y < this.height + step; y += step) {
      ctx.moveTo(0, y); ctx.lineTo(this.width, y);
    }
    ctx.stroke();
  }

  drawTargetBox(ctx, t, { isLocked, lockedZone, vitals, team, timeSec }) {
    const downed = vitals && vitals.downUntil && vitals.downUntil > Date.now();
    const flashed = this.flashTargets.has(t.id);
    const enemyColor = team === 'cyan' ? '#ff2bd6' : '#00f0ff';
    const baseColor = downed
      ? 'rgba(140, 160, 190, 0.45)'
      : flashed
        ? '#ffffff'
        : isLocked && lockedZone === 'head'
          ? '#ffcb3b'
          : isLocked
            ? enemyColor
            : t.kind === 'holo'
              ? '#00f0ff'
              : 'rgba(255, 92, 224, 0.78)';

    if (t.kind === 'holo' && !downed) {
      const cx = t.x + t.w * 0.5;
      const headR = t.w * 0.24;
      const headY = t.y + headR + 8;
      ctx.save();
      ctx.fillStyle = flashed ? 'rgba(255,255,255,0.45)' : 'rgba(0, 240, 255, 0.16)';
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(cx, headY, headR, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.beginPath();
      ctx.moveTo(cx, headY + headR + 6);
      ctx.lineTo(t.x + t.w * 0.88, t.y + t.h * 0.46);
      ctx.lineTo(cx, t.y + t.h * 0.92);
      ctx.lineTo(t.x + t.w * 0.12, t.y + t.h * 0.46);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      const p = 0.5 + 0.5 * Math.sin(timeSec * 6);
      ctx.fillStyle = `rgba(255, 43, 214, ${(0.55 + p * 0.35).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(cx, t.y + t.h * 0.52, Math.max(5, t.w * 0.1), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    if (flashed || (isLocked && !downed)) {
      ctx.fillStyle = flashed ? 'rgba(255,255,255,0.16)' : 'rgba(255, 43, 214, 0.08)';
      ctx.fillRect(t.x, t.y, t.w, t.h);
    }

    const cLen = clamp(Math.min(t.w, t.h) * 0.22, 12, 34);
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = isLocked ? 3.2 : 2;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y + cLen); ctx.lineTo(t.x, t.y); ctx.lineTo(t.x + cLen, t.y);
    ctx.moveTo(t.x + t.w - cLen, t.y); ctx.lineTo(t.x + t.w, t.y); ctx.lineTo(t.x + t.w, t.y + cLen);
    ctx.moveTo(t.x, t.y + t.h - cLen); ctx.lineTo(t.x, t.y + t.h); ctx.lineTo(t.x + cLen, t.y + t.h);
    ctx.moveTo(t.x + t.w - cLen, t.y + t.h); ctx.lineTo(t.x + t.w, t.y + t.h); ctx.lineTo(t.x + t.w, t.y + t.h - cLen);
    ctx.stroke();

    if (!downed && t.h > 80) {
      ctx.save();
      ctx.strokeStyle = isLocked && lockedZone === 'head' ? '#ffcb3b' : 'rgba(255, 203, 59, 0.45)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.moveTo(t.x + 6, t.y + t.headH);
      ctx.lineTo(t.x + t.w - 6, t.y + t.headH);
      ctx.stroke();
      ctx.restore();
    }

    const labelY = Math.max(24, t.y - 10);
    ctx.font = '800 11px ui-monospace, Menlo, monospace';
    ctx.textAlign = 'center';
    const tagText = downed
      ? 'REBOOTING...'
      : `${t.label} · ${t.distM.toFixed(1)}m${isLocked ? (lockedZone === 'head' ? ' [HEAD]' : ' [LOCK]') : ''}`;

    ctx.fillStyle = 'rgba(4, 7, 15, 0.78)';
    const tw = ctx.measureText(tagText).width + 12;
    ctx.fillRect(t.cx - tw * 0.5, labelY - 13, tw, 17);
    ctx.fillStyle = baseColor;
    ctx.fillText(tagText, t.cx, labelY - 1);

    if (vitals && !downed) {
      const bw = clamp(t.w * 0.8, 50, 120);
      const bx = t.cx - bw * 0.5;
      const by = labelY + 6;
      ctx.fillStyle = 'rgba(4, 7, 15, 0.82)';
      ctx.fillRect(bx - 1, by - 1, bw + 2, 7);
      ctx.fillStyle = '#2dff9b';
      ctx.fillRect(bx, by, bw * clamp(vitals.hp / 100, 0, 1), 5);
      if (vitals.shield > 0) {
        ctx.fillStyle = '#ffcb3b';
        ctx.fillRect(bx, by - 3, bw * clamp(vitals.shield / 50, 0, 1), 2.5);
      }
    }
  }

  drawVisorCorners(ctx, team) {
    const color = team === 'magenta' ? 'rgba(255, 43, 214, 0.36)' : 'rgba(0, 240, 255, 0.36)';
    const pad = 12;
    const len = 26;
    ctx.strokeStyle = color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(pad, pad + len); ctx.lineTo(pad, pad); ctx.lineTo(pad + len, pad);
    ctx.moveTo(this.width - pad - len, pad); ctx.lineTo(this.width - pad, pad); ctx.lineTo(this.width - pad, pad + len);
    ctx.moveTo(pad, this.height - pad - len); ctx.lineTo(pad, this.height - pad); ctx.lineTo(pad + len, this.height - pad);
    ctx.moveTo(this.width - pad - len, this.height - pad); ctx.lineTo(this.width - pad, this.height - pad); ctx.lineTo(this.width - pad, this.height - pad - len);
    ctx.stroke();
  }

  drawReticle(ctx, team, lockedTarget, lockedZone, reloadFrac, timeSec) {
    const { x, y } = this.getReticle();
    const isHead = Boolean(lockedTarget && lockedZone === 'head');
    const color = isHead
      ? '#ffcb3b'
      : lockedTarget
        ? '#ff4d6d'
        : team === 'magenta'
          ? '#ff7ae5'
          : '#00f0ff';

    const gap = 10 + this.bloom;
    const len = 11;

    ctx.save();
    ctx.translate(x, y);

    if (lockedTarget) {
      ctx.save();
      ctx.rotate(timeSec * 3.2);
      ctx.strokeStyle = color;
      ctx.lineWidth = 2;
      ctx.setLineDash([12, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, 28 + this.bloom * 0.4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = color;
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
    ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap); ctx.lineTo(0, gap + len);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 2.3, 0, Math.PI * 2);
    ctx.fill();

    if (reloadFrac > 0 && reloadFrac < 1) {
      ctx.strokeStyle = '#ffcb3b';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(0, 0, 34, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * reloadFrac);
      ctx.stroke();
    }

    if (this.hitMarkerTimer > 0) {
      const hmColor = this.hitMarkerMode === 'kill'
        ? '#ff4d6d'
        : this.hitMarkerMode === 'head'
          ? '#ffcb3b'
          : this.hitMarkerMode === 'shield'
            ? '#55d8ff'
            : '#ffffff';
      ctx.strokeStyle = hmColor;
      ctx.lineWidth = this.hitMarkerMode === 'kill' ? 3.2 : 2.5;
      const r1 = 6;
      const r2 = this.hitMarkerMode === 'kill' ? 19 : 14;
      ctx.beginPath();
      ctx.moveTo(-r2, -r2); ctx.lineTo(-r1, -r1);
      ctx.moveTo(r2, -r2); ctx.lineTo(r1, -r1);
      ctx.moveTo(-r2, r2); ctx.lineTo(-r1, r1);
      ctx.moveTo(r2, r2); ctx.lineTo(r1, r1);
      ctx.stroke();
    }

    ctx.restore();
  }

  drawBeams(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.lineCap = 'round';
    for (const b of this.beams) {
      const r = clamp(b.life / b.maxLife, 0, 1);
      ctx.strokeStyle = b.outer;
      ctx.globalAlpha = r * 0.65;
      ctx.lineWidth = b.width * 3.1 * r + 2;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2);
      ctx.stroke();

      ctx.strokeStyle = b.color;
      ctx.globalAlpha = r;
      ctx.lineWidth = b.width * r + 1;
      ctx.beginPath();
      ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawRings(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const r of this.rings) {
      const p = 1 - r.life / r.maxLife;
      const rad = r.r0 + (r.r1 - r.r0) * (1 - (1 - p) * (1 - p));
      ctx.strokeStyle = r.color;
      ctx.globalAlpha = clamp(1 - p, 0, 1) * 0.9;
      ctx.lineWidth = r.w * (1 - p * 0.6);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawParticles(ctx) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of this.particles) {
      const r = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = r;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = p.size * r + 0.8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y);
      ctx.lineTo(p.x - p.vx * 0.032, p.y - p.vy * 0.032);
      ctx.stroke();
    }
    ctx.restore();
  }

  drawFloatTexts(ctx) {
    ctx.save();
    ctx.textAlign = 'center';
    for (const f of this.floatTexts) {
      const r = clamp(f.life / f.maxLife, 0, 1);
      ctx.globalAlpha = r;
      ctx.font = f.big
        ? '900 17px ui-monospace, Menlo, monospace'
        : '800 14px ui-monospace, Menlo, monospace';
      ctx.fillStyle = '#04070f';
      ctx.fillText(f.text, f.x + 1.5, f.y + 1.5);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.restore();
  }
}
