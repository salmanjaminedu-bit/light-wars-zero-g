// First-person 2.5D illustrated weapon viewmodel renderer drawn over the AR camera feed.
// Features a detailed classic wooden AK-47 (default) with bolt recoil, fiery muzzle flash,
// ejecting brass shell casings, and a full curved banana magazine reload animation!
// Also renders distinct silhouettes for Pulse Rifle, Scatter Shotgun, Railgun, and Rapid SMG.

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function roundRect(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w * 0.5, h * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

export class WeaponViewmodel {
  constructor() {
    this.recoil = 0;        // 0..1 kickback
    this.boltPull = 0;      // 0..1 charging handle movement
    this.muzzleTimer = 0;   // seconds left for muzzle flash
    this.flashRot = 0;
    this.swayPhase = 0;
    this.shells = [];
    this.lastPivot = { x: 0, y: 0, scale: 1 };
    this.lastMuzzle = { x: 0, y: 0 };
    this.hitBox = { x: 0, y: 0, w: 0, h: 0 };
  }

  triggerShot(weapon) {
    this.recoil = weapon === 'railgun' ? 1.0 : weapon === 'scatter' ? 0.95 : weapon === 'ak47' ? 0.72 : 0.45;
    this.boltPull = 1.0;
    this.muzzleTimer = weapon === 'railgun' ? 0.16 : weapon === 'scatter' ? 0.12 : 0.068;
    this.flashRot = Math.random() * Math.PI * 2;

    if (weapon === 'ak47' || weapon === 'smg') {
      // Eject spinning brass shell casing out the right ejection port (up-right arc)
      const origin = this.lastPivot;
      this.shells.push({
        x: origin.x + (weapon === 'ak47' ? 12 : 4) * origin.scale,
        y: origin.y - 38 * origin.scale,
        vx: (210 + Math.random() * 140) * origin.scale,
        vy: -(280 + Math.random() * 130) * origin.scale,
        rot: Math.random() * Math.PI,
        vRot: (Math.random() < 0.5 ? 1 : -1) * (10 + Math.random() * 10),
        life: 0.75,
        w: weapon === 'ak47' ? 12 : 8,
        h: weapon === 'ak47' ? 5 : 3.5,
      });
      if (this.shells.length > 24) this.shells.shift();
    }
  }

  update(dt) {
    this.swayPhase += dt * 2.2;
    this.recoil = Math.max(0, this.recoil - dt * 6.8);
    this.boltPull = Math.max(0, this.boltPull - dt * 11.5);
    this.muzzleTimer = Math.max(0, this.muzzleTimer - dt);

    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.life -= dt;
      if (s.life <= 0) {
        this.shells.splice(i, 1);
        continue;
      }
      s.vy += 980 * dt;
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.rot += s.vRot * dt;
    }
  }

  getMuzzleScreenPos(viewW, viewH) {
    if (this.lastMuzzle.x > 0 && this.lastMuzzle.y > 0) return this.lastMuzzle;
    return { x: viewW * 0.5, y: viewH * 0.76 };
  }

  /**
   * Returns true if a screen tap falls directly on the drawn weapon / magazine (tap-to-reload!).
   */
  containsPoint(sx, sy) {
    const b = this.hitBox;
    return sx >= b.x && sx <= b.x + b.w && sy >= b.y && sy <= b.y + b.h;
  }

  render(ctx, viewW, viewH, { weapon = 'ak47', team = 'cyan', reloadFrac = 0, reloading = false, timeSec = 0 }) {
    const isPortrait = viewH > viewW;
    // Scale generously so the AK-47 is bold, sharp & unmistakable on every screen size.
    const scale = clamp(Math.min(viewW / 440, viewH / 520), 0.72, 1.38);

    const swayX = Math.sin(this.swayPhase * 0.9) * 4 * scale;
    const swayY = Math.cos(this.swayPhase * 1.6) * 3 * scale;

    // Reload choreography (0 -> 1): tilt rifle UP to showcase magazine, drop mag, insert fresh mag, rack bolt!
    let reloadTilt = 0;
    let reloadLift = 0;
    let magDropY = 0;
    let magTilt = 0;
    let reloadBolt = 0;

    if (reloading) {
      const p = clamp(reloadFrac, 0, 1);
      if (p < 0.2) {
        const k = p / 0.2;
        reloadTilt = 0.30 * k;
        reloadLift = -22 * k;
      } else if (p < 0.8) {
        reloadTilt = 0.30;
        reloadLift = -22;
      } else {
        const k = (p - 0.8) / 0.2;
        reloadTilt = 0.30 * (1 - k);
        reloadLift = -22 * (1 - k);
      }

      // Magazine drop (0.14..0.44) & fresh magazine insert (0.48..0.72)
      if (p >= 0.14 && p < 0.44) {
        const k = (p - 0.14) / 0.30;
        magDropY = k * k * 155;
        magTilt = k * 0.48;
      } else if (p >= 0.44 && p < 0.48) {
        magDropY = 165;
        magTilt = 0.5;
      } else if (p >= 0.48 && p < 0.72) {
        const k = (p - 0.48) / 0.24;
        magDropY = (1 - k) * (1 - k) * 155;
        magTilt = (1 - k) * 0.4;
      }

      // Rack charging handle back & forward (0.74..0.92)
      if (p >= 0.74 && p <= 0.92) {
        const k = (p - 0.74) / 0.18;
        reloadBolt = Math.sin(k * Math.PI);
      }
    }

    // Classic FPS right-hand stance: barrel points diagonally UP-LEFT straight toward the center reticle!
    // (Local -X is muzzle, so POSITIVE rotation tilts barrel UP.)
    const anchorX = isPortrait ? viewW * 0.78 : viewW * 0.72;
    const anchorY = isPortrait ? viewH * 0.67 : viewH * 0.76;
    const kickX = this.recoil * 15 * scale;
    const kickY = this.recoil * 16 * scale;
    const kickRot = this.recoil * 0.11;

    const pivotX = anchorX + swayX + kickX;
    const pivotY = anchorY + swayY + kickY + reloadLift * scale;
    this.lastPivot = { x: pivotX, y: pivotY, scale };

    // Generous tap-on-gun hitbox for tap-to-reload!
    this.hitBox = {
      x: pivotX - 235 * scale,
      y: pivotY - 145 * scale,
      w: 355 * scale,
      h: 245 * scale,
    };

    const baseAngle = isPortrait ? 0.58 : 0.34;
    const angle = baseAngle + kickRot + reloadTilt;

    ctx.save();
    ctx.translate(pivotX, pivotY);
    ctx.rotate(angle);
    ctx.scale(scale, scale);

    // Subtle ground glow shadow so the weapon stands out vividly over bright or dark cameras
    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.75)';
    ctx.shadowBlur = 18;
    ctx.shadowOffsetY = 8;

    let muzzleLocal = { x: -245, y: -32 };
    if (weapon === 'ak47') {
      muzzleLocal = this.drawAK47(ctx, {
        bolt: Math.max(this.boltPull, reloadBolt),
        magDropY,
        magTilt,
        timeSec,
      });
    } else if (weapon === 'scatter') {
      muzzleLocal = this.drawScatter(ctx, { magDropY, team });
    } else if (weapon === 'railgun') {
      muzzleLocal = this.drawRailgun(ctx, { team, timeSec });
    } else if (weapon === 'smg') {
      muzzleLocal = this.drawSMG(ctx, { magDropY, magTilt, team });
    } else {
      muzzleLocal = this.drawPulse(ctx, { magDropY, team });
    }
    ctx.restore();

    // Draw fiery muzzle flash right at barrel tip!
    if (this.muzzleTimer > 0) {
      this.drawMuzzleFlash(ctx, muzzleLocal.x, muzzleLocal.y, weapon, team);
    }

    ctx.restore();

    // Compute exact muzzle screen position for laser/tracer alignment
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    this.lastMuzzle = {
      x: pivotX + (muzzleLocal.x * cos - muzzleLocal.y * sin) * scale,
      y: pivotY + (muzzleLocal.x * sin + muzzleLocal.y * cos) * scale,
    };

    // Draw spinning brass shell casings ejected from AK-47 / SMG
    for (const s of this.shells) {
      ctx.save();
      ctx.translate(s.x, s.y);
      ctx.rotate(s.rot);
      ctx.globalAlpha = clamp(s.life / 0.35, 0, 1);
      ctx.fillStyle = '#f5c242';
      ctx.strokeStyle = '#6e4c0b';
      ctx.lineWidth = 1;
      ctx.fillRect(-s.w * 0.5, -s.h * 0.5, s.w, s.h);
      ctx.strokeRect(-s.w * 0.5, -s.h * 0.5, s.w, s.h);
      ctx.restore();
    }
  }

  /**
   * Classic wooden AK-47 pointing LEFT (-X is barrel/muzzle, +X is buttstock).
   */
  drawAK47(ctx, { bolt = 0, magDropY = 0, magTilt = 0 }) {
    const woodGrad = ctx.createLinearGradient(0, -45, 0, 30);
    woodGrad.addColorStop(0, '#a85f2c');
    woodGrad.addColorStop(0.45, '#7e401a');
    woodGrad.addColorStop(1, '#47210d');

    const steelGrad = ctx.createLinearGradient(0, -56, 0, -10);
    steelGrad.addColorStop(0, '#5a6575');
    steelGrad.addColorStop(0.42, '#2d3540');
    steelGrad.addColorStop(1, '#151920');

    // 1. Curved Steel 30-Round Banana Magazine (animated during reload!)
    ctx.save();
    ctx.translate(-38, -10 + magDropY);
    ctx.rotate(magTilt);
    const magGrad = ctx.createLinearGradient(-35, 0, 10, 95);
    magGrad.addColorStop(0, '#3e4756');
    magGrad.addColorStop(0.5, '#1f252e');
    magGrad.addColorStop(1, '#12161c');
    ctx.fillStyle = magGrad;
    ctx.strokeStyle = '#6f7c91';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-16, 0);
    ctx.quadraticCurveTo(-28, 42, -52, 82);
    ctx.lineTo(-22, 92);
    ctx.quadraticCurveTo(4, 48, 12, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Rib lines on stamped steel magazine
    ctx.strokeStyle = 'rgba(255,255,255,0.16)';
    ctx.lineWidth = 1.4;
    for (let r = 0; r < 3; r++) {
      ctx.beginPath();
      ctx.moveTo(-10 + r * 7, 14);
      ctx.quadraticCurveTo(-18 + r * 7, 45, -42 + r * 8, 76 + r * 3);
      ctx.stroke();
    }
    ctx.restore();

    // 2. Wooden Buttstock (right side)
    ctx.fillStyle = woodGrad;
    ctx.strokeStyle = '#2d1508';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(52, -32);
    ctx.lineTo(156, -24);
    ctx.lineTo(164, 24);
    ctx.lineTo(126, 20);
    ctx.lineTo(52, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Buttplate steel cap
    ctx.fillStyle = '#1b2028';
    ctx.fillRect(156, -24, 9, 49);
    // Subtle wood grain streaks
    ctx.strokeStyle = 'rgba(255, 195, 130, 0.2)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(64, -22); ctx.lineTo(150, -14);
    ctx.moveTo(64, -14); ctx.lineTo(148, 0);
    ctx.stroke();

    // 3. Textured Pistol Grip
    ctx.fillStyle = '#4e2612';
    ctx.strokeStyle = '#221007';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(28, -4);
    ctx.lineTo(48, -4);
    ctx.lineTo(66, 56);
    ctx.lineTo(40, 62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Trigger guard loop
    ctx.strokeStyle = '#4b5566';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-4, -2);
    ctx.lineTo(2, 18);
    ctx.lineTo(30, 18);
    ctx.lineTo(32, -2);
    ctx.stroke();
    // Trigger
    ctx.strokeStyle = '#8b99ad';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.moveTo(16, 0);
    ctx.quadraticCurveTo(14, 10, 21, 14);
    ctx.stroke();

    // 4. Long Barrel & Gas Tube (pointing left)
    ctx.fillStyle = steelGrad;
    ctx.strokeStyle = '#11151a';
    ctx.lineWidth = 1.5;
    // Main barrel
    ctx.fillRect(-236, -34, 180, 11);
    ctx.strokeRect(-236, -34, 180, 11);
    // Upper gas tube
    ctx.fillRect(-190, -47, 130, 11);
    ctx.strokeRect(-190, -47, 130, 11);
    // Gas block bridge
    ctx.beginPath();
    ctx.moveTo(-194, -47);
    ctx.lineTo(-176, -47);
    ctx.lineTo(-168, -24);
    ctx.lineTo(-188, -24);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Cleaning rod underneath barrel
    ctx.fillStyle = '#4a5464';
    ctx.fillRect(-218, -21, 128, 3.5);
    // Iconic hooded front sight post
    ctx.fillStyle = '#252c36';
    ctx.strokeStyle = '#6f7d91';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-224, -34);
    ctx.lineTo(-214, -56);
    ctx.lineTo(-206, -56);
    ctx.lineTo(-198, -34);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Slanted AKM muzzle brake
    ctx.fillStyle = '#1c2129';
    ctx.beginPath();
    ctx.moveTo(-252, -37);
    ctx.lineTo(-234, -36);
    ctx.lineTo(-234, -22);
    ctx.lineTo(-246, -22);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 5. Ribbed Walnut Handguard (upper & lower wooden furniture)
    ctx.fillStyle = woodGrad;
    ctx.strokeStyle = '#2d1508';
    ctx.lineWidth = 1.8;
    roundRect(ctx, -146, -34, 88, 22, 5);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, -138, -48, 72, 13, 4);
    ctx.fill();
    ctx.stroke();
    // Handguard cooling vent slots
    ctx.fillStyle = '#160b04';
    for (let i = 0; i < 3; i++) {
      roundRect(ctx, -128 + i * 20, -44, 12, 4.5, 2);
      ctx.fill();
    }
    // Steel retainer ferrule
    ctx.fillStyle = '#3a4352';
    ctx.fillRect(-150, -37, 8, 26);

    // 6. Receiver Body & Top Dust Cover
    ctx.fillStyle = steelGrad;
    ctx.strokeStyle = '#75859c';
    ctx.lineWidth = 1.6;
    roundRect(ctx, -60, -41, 118, 37, 4);
    ctx.fill();
    ctx.stroke();
    // Dust cover top ridge
    ctx.fillStyle = '#3c4554';
    roundRect(ctx, -56, -48, 108, 13, 5);
    ctx.fill();
    ctx.strokeStyle = 'rgba(255,255,255,0.2)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-48, -43);
    ctx.lineTo(44, -43);
    ctx.stroke();

    // Rear sight block
    ctx.fillStyle = '#232a34';
    ctx.fillRect(-68, -50, 20, 12);

    // Selector lever & rivets
    ctx.strokeStyle = '#627085';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(-10, -24);
    ctx.lineTo(38, -28);
    ctx.stroke();
    ctx.fillStyle = '#8b99ad';
    for (const rx of [-48, -28, 32, 46]) {
      ctx.beginPath();
      ctx.arc(rx, -14, 2.1, 0, Math.PI * 2);
      ctx.fill();
    }

    // 7. Animated Steel Bolt Carrier & Charging Handle
    const boltShift = bolt * 36;
    ctx.fillStyle = '#c2ccd9';
    ctx.strokeStyle = '#1b212a';
    ctx.lineWidth = 1.4;
    roundRect(ctx, -38 + boltShift, -39, 44, 10, 2);
    ctx.fill();
    ctx.stroke();
    // Charging handle knob
    ctx.fillStyle = '#d8e2ef';
    roundRect(ctx, -36 + boltShift, -44, 8, 9, 2);
    ctx.fill();

    // Subtle crisp metallic highlight edge along receiver
    ctx.strokeStyle = 'rgba(255, 195, 120, 0.35)';
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.moveTo(-228, -32);
    ctx.lineTo(-150, -32);
    ctx.stroke();

    return { x: -254, y: -30 };
  }

  drawPulse(ctx, { magDropY = 0, team }) {
    const glow = team === 'magenta' ? '#ff2bd6' : '#00f0ff';
    ctx.fillStyle = '#121d33';
    ctx.strokeStyle = glow;
    ctx.lineWidth = 2.4;
    roundRect(ctx, -195, -42, 270, 38, 9);
    ctx.fill();
    ctx.stroke();
    // Energy cell magazine
    ctx.fillStyle = glow;
    roundRect(ctx, -56, -4 + magDropY, 26, 56, 5);
    ctx.fill();
    // Barrel plasma strip
    ctx.fillStyle = '#e8ffff';
    ctx.fillRect(-186, -28, 120, 6);
    // Stock
    ctx.fillStyle = '#0d1526';
    roundRect(ctx, 68, -36, 92, 34, 6);
    ctx.fill();
    ctx.stroke();
    return { x: -202, y: -25 };
  }

  drawScatter(ctx, { magDropY = 0 }) {
    ctx.fillStyle = '#1e2430';
    ctx.strokeStyle = '#ff9d42';
    ctx.lineWidth = 2.4;
    roundRect(ctx, -185, -46, 260, 44, 8);
    ctx.fill();
    ctx.stroke();
    // Twin plasma barrels
    ctx.fillStyle = '#2d3544';
    ctx.fillRect(-220, -44, 65, 14);
    ctx.fillRect(-220, -24, 65, 14);
    // Glowing orange coils
    ctx.fillStyle = '#ff9d42';
    for (let i = 0; i < 3; i++) {
      ctx.fillRect(-170 + i * 24, -39, 10, 28);
    }
    // Ammo drum
    ctx.fillStyle = '#ff9d42';
    roundRect(ctx, -40, -2 + magDropY * 0.8, 34, 42, 6);
    ctx.fill();
    return { x: -226, y: -27 };
  }

  drawRailgun(ctx, { team, timeSec }) {
    const glow = team === 'magenta' ? '#ff2bd6' : '#00f0ff';
    const pulse = 0.7 + 0.3 * Math.sin(timeSec * 10);
    // Twin long rails
    ctx.fillStyle = '#162238';
    ctx.strokeStyle = glow;
    ctx.lineWidth = 2.2;
    roundRect(ctx, -268, -48, 220, 12, 4);
    ctx.fill();
    ctx.stroke();
    roundRect(ctx, -268, -22, 220, 12, 4);
    ctx.fill();
    ctx.stroke();
    // Supercharged core beam between rails
    ctx.fillStyle = `rgba(255,255,255,${pulse.toFixed(2)})`;
    ctx.fillRect(-260, -34, 196, 10);
    // Chassis
    ctx.fillStyle = '#101829';
    roundRect(ctx, -56, -46, 150, 44, 7);
    ctx.fill();
    ctx.stroke();
    // Scope
    roundRect(ctx, -48, -68, 72, 18, 5);
    ctx.fill();
    ctx.stroke();
    return { x: -274, y: -29 };
  }

  drawSMG(ctx, { magDropY = 0, magTilt = 0 }) {
    ctx.save();
    ctx.translate(-22, -6 + magDropY);
    ctx.rotate(magTilt * 0.5);
    ctx.fillStyle = '#202b38';
    ctx.strokeStyle = '#a8ff60';
    ctx.lineWidth = 2;
    ctx.fillRect(-10, 0, 20, 62);
    ctx.strokeRect(-10, 0, 20, 62);
    ctx.restore();

    ctx.fillStyle = '#1a232e';
    ctx.strokeStyle = '#a8ff60';
    ctx.lineWidth = 2.2;
    roundRect(ctx, -138, -40, 196, 36, 7);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#a8ff60';
    ctx.fillRect(-124, -26, 70, 5);
    return { x: -146, y: -24 };
  }

  drawMuzzleFlash(ctx, mx, my, weapon, team) {
    ctx.save();
    ctx.translate(mx, my);
    ctx.rotate(this.flashRot);
    ctx.globalCompositeOperation = 'lighter';

    const outer = weapon === 'ak47'
      ? '#ff841f'
      : weapon === 'scatter'
        ? '#ff9d42'
        : weapon === 'smg'
          ? '#a8ff60'
          : weapon === 'railgun'
            ? '#ffffff'
            : team === 'magenta'
              ? '#ff2bd6'
              : '#00f0ff';

    const spikes = weapon === 'scatter' ? 10 : 7;
    const rOuter = weapon === 'railgun' ? 68 : weapon === 'scatter' ? 62 : weapon === 'ak47' ? 54 : 36;
    const rInner = rOuter * 0.36;

    ctx.fillStyle = outer;
    ctx.beginPath();
    for (let i = 0; i < spikes * 2; i++) {
      const a = (i * Math.PI) / spikes;
      const r = i % 2 === 0 ? rOuter * (0.85 + Math.random() * 0.3) : rInner;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();

    // Hot white-yellow inner core
    ctx.fillStyle = '#fff9d6';
    ctx.beginPath();
    ctx.arc(0, 0, rInner * 0.85, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}
