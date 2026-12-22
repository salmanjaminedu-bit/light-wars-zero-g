// Ultra-smooth 60 FPS transparent AR HUD Canvas overlay.
// Adaptive DPR & particle caps eliminate lag on Android 7 / budget phones.
// Supports dynamic Free Fire–style Scope/ADS red-dot reticle + Gyro/Drag aim offset
// + 3D WebGL AK-47 (default) with seamless 2D Lite AK-47 toggle!

import { Gun3DViewmodel } from './gun3d.js';
import { WeaponViewmodel } from './viewmodel.js';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

export class ARRenderer {
  constructor(canvas, quality = 'smooth') {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d', { alpha: true });
    this.quality = quality;
    this.gunMode = '3d'; // '3d' | '2d'
    this.gun3d = new Gun3DViewmodel(document.getElementById('gun3dCanvas'), quality);
    this.viewmodel = new WeaponViewmodel();

    this.width = window.innerWidth;
    this.height = window.innerHeight;
    this.dpr = 1;
    this.maxParticles = 48;

    this.beams = [];
    this.particles = [];
    this.rings = [];
    this.floatTexts = [];
    this.flashTargets = new Map();

    this.reticleOffsetX = 0;
    this.reticleOffsetY = 0;
    this.shakeMag = 0;
    this.bloom = 0;
    this.hitMarkerTimer = 0;
    this.hitMarkerMode = 'body';
    this.damageFlash = 0;

    this.applyQuality(quality);
    window.addEventListener('resize', () => this.resize());
  }

  applyQuality(quality) {
    this.quality = quality || 'smooth';
    this.maxParticles = quality === 'high' ? 140 : quality === 'balanced' ? 80 : 42;
    this.gun3d.applyQuality(this.quality);
    this.resize();
  }

  setGunMode(mode) {
    this.gunMode = mode === '2d' ? '2d' : '3d';
    this.gun3d.setEnabled(this.gunMode === '3d');
  }

  use3DGun() {
    return this.gunMode === '3d' && this.gun3d.ready;
  }

  resize() {
    this.width = window.innerWidth;
    this.height = Math.max(1, window.innerHeight);
    const maxDpr = this.quality === 'high' ? 1.5 : this.quality === 'balanced' ? 1.25 : 1.0;
    this.dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
  }

  getReticle() {
    return {
      x: clamp(this.width * 0.5 + this.reticleOffsetX, this.width * 0.14, this.width * 0.86),
      y: clamp(this.height * 0.44 + this.reticleOffsetY, this.height * 0.14, this.height * 0.78),
    };
  }

  isPointOnWeapon(sx, sy) {
    if (this.use3DGun()) return this.gun3d.isPointOnWeapon(sx, sy);
    return this.viewmodel.containsPoint(sx, sy);
  }

  triggerShotFX(weapon, team, targetX, targetY, hitCount = 1) {
    const is3d = this.use3DGun();
    if (is3d) this.gun3d.triggerShot(weapon);
    else this.viewmodel.triggerShot(weapon);

    const muzzle = is3d
      ? this.gun3d.getMuzzleScreenPos()
      : this.viewmodel.getMuzzleScreenPos(this.width, this.height);
    const teamColor = team === 'magenta' ? '#ff2bd6' : '#00f0ff';

    if (weapon === 'ak47') {
      const ox = (Math.random() - 0.5) * 10;
      const oy = (Math.random() - 0.5) * 10;
      if (!is3d) {
        this.beams.push({ x1: muzzle.x, y1: muzzle.y, x2: targetX + ox, y2: targetY + oy, color: '#fff3be', outer: '#ff8e24', width: 4, life: 0.08, maxLife: 0.08 });
      }
      this.shakeMag = Math.max(this.shakeMag, 4.5);
      this.bloom = Math.min(20, this.bloom + 6);
      if (hitCount > 0) this.spawnSparks(targetX + ox, targetY + oy, '#ffae3d', 5, 200);
      return;
    }

    if (weapon === 'scatter') {
      for (let i = 0; i < (is3d ? 3 : 5); i++) {
        this.beams.push({
          x1: muzzle.x, y1: muzzle.y,
          x2: targetX + (Math.random() - 0.5) * 80, y2: targetY + (Math.random() - 0.5) * 65,
          color: '#ff9d42', outer: teamColor, width: 4, life: 0.14, maxLife: 0.14,
        });
      }
      this.shakeMag = Math.max(this.shakeMag, 7.5);
      this.bloom = Math.min(22, this.bloom + 12);
      return;
    }

    if (weapon === 'railgun') {
      this.beams.push({ x1: muzzle.x, y1: muzzle.y, x2: targetX, y2: targetY, color: '#ffffff', outer: teamColor, width: 10, life: 0.34, maxLife: 0.34 });
      this.rings.push({ x: targetX, y: targetY, color: '#ffffff', r0: 8, r1: 68, life: 0.28, maxLife: 0.28, w: 3.2 });
      this.shakeMag = Math.max(this.shakeMag, 10);
      this.bloom = Math.min(24, this.bloom + 16);
      return;
    }

    this.beams.push({
      x1: muzzle.x, y1: muzzle.y, x2: targetX, y2: targetY,
      color: weapon === 'smg' ? '#b6ff6e' : '#e8ffff', outer: teamColor,
      width: weapon === 'smg' ? 3.2 : 5, life: 0.09, maxLife: 0.09,
    });
    this.shakeMag = Math.max(this.shakeMag, weapon === 'smg' ? 2.2 : 3.6);
    this.bloom = Math.min(18, this.bloom + (weapon === 'smg' ? 3.5 : 5.5));
  }

  triggerHitFX(x, y, { headshot = false, shield = false, kill = false, damage = 0, label = '' } = {}) {
    this.hitMarkerTimer = kill ? 0.28 : 0.16;
    this.hitMarkerMode = kill ? 'kill' : headshot ? 'head' : shield ? 'shield' : 'body';
    const color = kill ? '#ff4d6d' : headshot ? '#ffcb3b' : shield ? '#55d8ff' : '#ffffff';
    this.spawnSparks(x, y, color, kill ? 14 : headshot ? 9 : 6, kill ? 280 : 200);

    if (kill) {
      this.rings.push({ x, y, color: '#ff2bd6', r0: 10, r1: 86, life: 0.38, maxLife: 0.38, w: 3.5 });
    } else if (headshot) {
      this.rings.push({ x, y, color: '#ffcb3b', r0: 8, r1: 46, life: 0.24, maxLife: 0.24, w: 2.8 });
    }

    const txt = label || (damage > 0 ? (headshot ? `HEAD -${damage}` : `-${damage}`) : '');
    if (txt) {
      this.floatTexts.push({ x, y: y - 16, text: txt, color, vy: -58, life: 0.72, maxLife: 0.72, big: kill || headshot });
      if (this.floatTexts.length > 12) this.floatTexts.shift();
    }
  }

  flashTarget(id) { this.flashTargets.set(id, 0.1); }
  triggerDamageFlash() { this.damageFlash = 0.8; this.shakeMag = Math.max(this.shakeMag, 7); }

  spawnSparks(x, y, color, count = 6, speed = 200) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = speed * (0.4 + Math.random() * 0.75);
      const life = 0.2 + Math.random() * 0.2;
      this.particles.push({ x, y, vx: Math.cos(a) * spd, vy: Math.sin(a) * spd, color, life, maxLife: life, size: 2.2 });
    }
    if (this.particles.length > this.maxParticles) {
      this.particles.splice(0, this.particles.length - this.maxParticles);
    }
  }

  update(dt) {
    if (!this.use3DGun()) this.viewmodel.update(dt);
    for (let i = this.beams.length - 1; i >= 0; i--) {
      if ((this.beams[i].life -= dt) <= 0) this.beams.splice(i, 1);
    }
    const drag = Math.exp(-4.2 * dt);
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      if ((p.life -= dt) <= 0) { this.particles.splice(i, 1); continue; }
      p.x += p.vx * dt; p.y += p.vy * dt; p.vx *= drag; p.vy *= drag;
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      if ((this.rings[i].life -= dt) <= 0) this.rings.splice(i, 1);
    }
    for (let i = this.floatTexts.length - 1; i >= 0; i--) {
      const f = this.floatTexts[i];
      if ((f.life -= dt) <= 0) { this.floatTexts.splice(i, 1); continue; }
      f.y += f.vy * dt;
    }
    for (const [id, left] of this.flashTargets.entries()) {
      if (left - dt <= 0) this.flashTargets.delete(id);
      else this.flashTargets.set(id, left - dt);
    }
    this.shakeMag = Math.max(0, this.shakeMag - dt * 36);
    this.bloom = Math.max(0, this.bloom - dt * 42);
    this.hitMarkerTimer = Math.max(0, this.hitMarkerTimer - dt);
    this.damageFlash = Math.max(0, this.damageFlash - dt * 2.5);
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
    scoped = false,
    motion = null,
    isPlaying = false,
    cameraActive = false,
    timeSec = 0,
    dt = 0.016,
  }) {
    if (motion) {
      this.reticleOffsetX = motion.offsetX || 0;
      this.reticleOffsetY = motion.offsetY || 0;
    } else {
      this.reticleOffsetX = 0;
      this.reticleOffsetY = 0;
    }

    this.update(dt);
    const ctx = this.ctx;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.width, this.height);

    if (!cameraActive) {
      ctx.fillStyle = '#060c1a';
      ctx.fillRect(0, 0, this.width, this.height);
    }

    const sx = this.shakeMag > 0.3 ? (Math.random() - 0.5) * this.shakeMag * 1.4 : 0;
    const sy = this.shakeMag > 0.3 ? (Math.random() - 0.5) * this.shakeMag * 1.4 : 0;

    ctx.save();
    ctx.translate(sx, sy);

    for (const t of targets) {
      const isLocked = lockedTarget && lockedTarget.id === t.id;
      const vitals = vitalsMap ? vitalsMap.get(t.id) : null;
      this.drawTargetBox(ctx, t, { isLocked, lockedZone: isLocked ? lockedZone : null, vitals, team, timeSec });
    }

    if (this.beams.length > 0) this.drawBeams(ctx);
    if (this.rings.length > 0) this.drawRings(ctx);
    if (this.particles.length > 0) this.drawParticles(ctx);
    if (this.floatTexts.length > 0) this.drawFloatTexts(ctx);
    ctx.restore();

    if (isPlaying) {
      if (scoped) this.drawScopeOverlay(ctx);
      this.drawReticle(ctx, team, lockedTarget, lockedZone, reloadFrac, scoped);
    }

    if (this.use3DGun()) {
      this.gun3d.render({
        weapon,
        reloading,
        reloadFrac,
        isPlaying,
        scoped,
        parallaxX: motion?.parallaxX || 0,
        parallaxY: motion?.parallaxY || 0,
        dt,
      });
    } else if (isPlaying) {
      this.viewmodel.render(ctx, this.width, this.height, { weapon, team, reloadFrac, reloading, timeSec });
    }

    if (this.damageFlash > 0.02) {
      ctx.strokeStyle = `rgba(255,45,95,${(this.damageFlash * 0.65).toFixed(2)})`;
      ctx.lineWidth = 18;
      ctx.strokeRect(0, 0, this.width, this.height);
    }
  }

  drawScopeOverlay(ctx) {
    const { x, y } = this.getReticle();
    const r = Math.min(this.width, this.height) * 0.34;
    ctx.save();
    ctx.fillStyle = 'rgba(2, 5, 12, 0.52)';
    ctx.beginPath();
    ctx.rect(0, 0, this.width, this.height);
    ctx.arc(x, y, r, 0, Math.PI * 2, true);
    ctx.fill();

    ctx.strokeStyle = 'rgba(0, 240, 255, 0.72)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.stroke();

    // Fine mil-dot lines
    ctx.strokeStyle = 'rgba(0, 240, 255, 0.35)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(x - r, y); ctx.lineTo(x - 18, y);
    ctx.moveTo(x + 18, y); ctx.lineTo(x + r, y);
    ctx.moveTo(x, y - r); ctx.lineTo(x, y - 18);
    ctx.moveTo(x, y + 18); ctx.lineTo(x, y + r);
    ctx.stroke();
    ctx.restore();
  }

  drawTargetBox(ctx, t, { isLocked, lockedZone, vitals, team, timeSec }) {
    const downed = vitals && vitals.downUntil && vitals.downUntil > Date.now();
    const flashed = this.flashTargets.has(t.id);
    const baseColor = downed
      ? 'rgba(140,160,190,0.4)'
      : flashed
        ? '#ffffff'
        : isLocked && lockedZone === 'head'
          ? '#ffcb3b'
          : isLocked
            ? (team === 'cyan' ? '#ff3870' : '#00f0ff')
            : t.kind === 'holo'
              ? '#00f0ff'
              : 'rgba(255,95,215,0.8)';

    if (t.kind === 'holo' && !downed) {
      const cx = t.x + t.w * 0.5;
      const hr = t.w * 0.22;
      const hy = t.y + hr + 6;
      ctx.fillStyle = flashed ? 'rgba(255,255,255,0.4)' : 'rgba(0,240,255,0.16)';
      ctx.strokeStyle = baseColor;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(cx, hy, hr, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, hy + hr + 4); ctx.lineTo(t.x + t.w * 0.88, t.y + t.h * 0.45);
      ctx.lineTo(cx, t.y + t.h * 0.9); ctx.lineTo(t.x + t.w * 0.12, t.y + t.h * 0.45);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }

    const cl = clamp(Math.min(t.w, t.h) * 0.2, 10, 28);
    ctx.strokeStyle = baseColor;
    ctx.lineWidth = isLocked ? 3 : 2;
    ctx.beginPath();
    ctx.moveTo(t.x, t.y + cl); ctx.lineTo(t.x, t.y); ctx.lineTo(t.x + cl, t.y);
    ctx.moveTo(t.x + t.w - cl, t.y); ctx.lineTo(t.x + t.w, t.y); ctx.lineTo(t.x + t.w, t.y + cl);
    ctx.moveTo(t.x, t.y + t.h - cl); ctx.lineTo(t.x, t.y + t.h); ctx.lineTo(t.x + cl, t.y + t.h);
    ctx.moveTo(t.x + t.w - cl, t.y + t.h); ctx.lineTo(t.x + t.w, t.y + t.h); ctx.lineTo(t.x + t.w, t.y + t.h - cl);
    ctx.stroke();

    if (vitals && !downed) {
      const bw = clamp(t.w * 0.72, 46, 100);
      const bx = t.cx - bw * 0.5;
      const by = Math.max(12, t.y - 10);
      ctx.fillStyle = 'rgba(0,0,0,0.7)';
      ctx.fillRect(bx, by, bw, 5);
      ctx.fillStyle = '#2dff9b';
      ctx.fillRect(bx, by, bw * clamp(vitals.hp / 100, 0, 1), 5);
      if (vitals.shield > 0) {
        ctx.fillStyle = '#ffcb3b';
        ctx.fillRect(bx, by - 3, bw * clamp(vitals.shield / 50, 0, 1), 2.5);
      }
    }
    if (isLocked && !downed && timeSec >= 0) {
      ctx.font = '800 10px ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.fillStyle = baseColor;
      ctx.fillText(lockedZone === 'head' ? 'HEAD' : `${t.distM.toFixed(1)}m`, t.cx, Math.max(10, t.y - 15));
    }
  }

  drawReticle(ctx, team, lockedTarget, lockedZone, reloadFrac, scoped) {
    const { x, y } = this.getReticle();
    const isHead = Boolean(lockedTarget && lockedZone === 'head');
    const color = isHead ? '#ffcb3b' : lockedTarget ? '#ff3b6b' : scoped ? '#ff4444' : team === 'magenta' ? '#ff7ae5' : '#00f0ff';
    const gap = (scoped ? 4 : 9) + this.bloom * (scoped ? 0.5 : 1);
    const len = scoped ? 7 : 10;

    ctx.save();
    ctx.translate(x, y);
    ctx.strokeStyle = color;
    ctx.lineWidth = scoped ? 2 : 2.4;
    ctx.beginPath();
    ctx.moveTo(-gap - len, 0); ctx.lineTo(-gap, 0);
    ctx.moveTo(gap, 0); ctx.lineTo(gap + len, 0);
    ctx.moveTo(0, -gap - len); ctx.lineTo(0, -gap);
    ctx.moveTo(0, gap); ctx.lineTo(0, gap + len);
    ctx.stroke();

    ctx.fillStyle = scoped ? '#ff3344' : '#ffffff';
    ctx.beginPath(); ctx.arc(0, 0, scoped ? 3 : 2.2, 0, Math.PI * 2); ctx.fill();

    if (reloadFrac > 0 && reloadFrac < 1) {
      ctx.strokeStyle = '#ffcb3b';
      ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(0, 0, 28, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * reloadFrac); ctx.stroke();
    }

    if (this.hitMarkerTimer > 0) {
      ctx.strokeStyle = this.hitMarkerMode === 'kill' ? '#ff4d6d' : this.hitMarkerMode === 'head' ? '#ffcb3b' : '#ffffff';
      ctx.lineWidth = 2.6;
      const r1 = 5, r2 = this.hitMarkerMode === 'kill' ? 16 : 12;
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
    ctx.lineCap = 'round';
    for (const b of this.beams) {
      const r = clamp(b.life / b.maxLife, 0, 1);
      ctx.globalAlpha = r * 0.7;
      ctx.strokeStyle = b.outer;
      ctx.lineWidth = b.width * 2.2 * r + 1.5;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
      ctx.globalAlpha = r;
      ctx.strokeStyle = b.color;
      ctx.lineWidth = b.width * r + 1;
      ctx.beginPath(); ctx.moveTo(b.x1, b.y1); ctx.lineTo(b.x2, b.y2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawRings(ctx) {
    for (const r of this.rings) {
      const p = 1 - r.life / r.maxLife;
      ctx.globalAlpha = clamp(1 - p, 0, 1) * 0.9;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = r.w;
      ctx.beginPath(); ctx.arc(r.x, r.y, r.r0 + (r.r1 - r.r0) * p, 0, Math.PI * 2); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  drawParticles(ctx) {
    for (const p of this.particles) {
      const r = clamp(p.life / p.maxLife, 0, 1);
      ctx.globalAlpha = r;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawFloatTexts(ctx) {
    ctx.textAlign = 'center';
    for (const f of this.floatTexts) {
      ctx.globalAlpha = clamp(f.life / f.maxLife, 0, 1);
      ctx.font = f.big ? '900 16px ui-monospace, monospace' : '800 13px ui-monospace, monospace';
      ctx.fillStyle = '#000';
      ctx.fillText(f.text, f.x + 1, f.y + 1);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }
}
