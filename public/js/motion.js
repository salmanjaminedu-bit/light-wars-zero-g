// Smooth Gyroscope Motion Aim Controller + Configurable Tilt/Shake-to-Reload.
// Separating gentle aiming from brisk reload gestures prevents accidental reloads while aiming!

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function wrapDelta(curr, prev) {
  let d = curr - prev;
  if (d > 180) d -= 360;
  if (d < -180) d += 360;
  return d;
}

const RELOAD_THRESHOLDS = {
  off: Infinity,
  soft: 12.5,
  normal: 16.5,
  hard: 22.0,
};

export class MotionController {
  constructor({ onReloadGesture } = {}) {
    this.onReloadGesture = onReloadGesture || (() => {});
    this.active = false;

    // Configurable user sensitivity settings
    this.gyroSens = 1.2;        // 0.0 .. 3.0 hipfire gyro aim sensitivity
    this.scopeGyroSens = 0.7;   // 0.0 .. 3.0 ADS scope gyro sensitivity
    this.reloadMode = 'normal'; // 'off' | 'soft' | 'normal' | 'hard'

    // Smoothed aim velocity / offset driven by moving/tilting the phone
    this.aimOffsetX = 0;
    this.aimOffsetY = 0;
    this.gunParallaxX = 0;
    this.gunParallaxY = 0;

    this.lastAlpha = null;
    this.lastBeta = null;
    this.lastGamma = null;
    this.lastAcc = null;
    this.lastReloadAt = 0;
  }

  configure({ gyroSens, scopeGyroSens, reloadMode } = {}) {
    if (Number.isFinite(gyroSens)) this.gyroSens = clamp(gyroSens, 0, 3);
    if (Number.isFinite(scopeGyroSens)) this.scopeGyroSens = clamp(scopeGyroSens, 0, 3);
    if (reloadMode && RELOAD_THRESHOLDS[reloadMode] !== undefined) {
      this.reloadMode = reloadMode;
    }
  }

  resetCenter() {
    this.aimOffsetX = 0;
    this.aimOffsetY = 0;
  }

  async enable() {
    if (this.active) return true;
    try {
      if (typeof DeviceMotionEvent !== 'undefined' && typeof DeviceMotionEvent.requestPermission === 'function') {
        await DeviceMotionEvent.requestPermission().catch(() => {});
      }
      if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
        await DeviceOrientationEvent.requestPermission().catch(() => {});
      }
    } catch {
      return false;
    }

    window.addEventListener('deviceorientation', this.handleOrientation, { passive: true });
    window.addEventListener('devicemotion', this.handleMotion, { passive: true });
    this.active = true;
    return true;
  }

  disable() {
    if (!this.active) return;
    window.removeEventListener('deviceorientation', this.handleOrientation);
    window.removeEventListener('devicemotion', this.handleMotion);
    this.active = false;
    this.lastAlpha = this.lastBeta = this.lastGamma = null;
    this.lastAcc = null;
    this.aimOffsetX = 0;
    this.aimOffsetY = 0;
  }

  /**
   * Called each frame to smoothly recenter tiny drift and expose gun/reticle offsets.
   */
  sample(dt, isScoped = false) {
    const returnRate = isScoped ? 1.8 : 2.6;
    const damp = Math.exp(-returnRate * dt);
    this.aimOffsetX *= damp;
    this.aimOffsetY *= damp;
    return {
      offsetX: this.aimOffsetX,
      offsetY: this.aimOffsetY,
      parallaxX: this.gunParallaxX,
      parallaxY: this.gunParallaxY,
    };
  }

  addTouchDrag(dx, dy, viewW, viewH, isScoped = false) {
    const maxX = viewW * 0.34;
    const maxY = viewH * 0.28;
    const gain = isScoped ? 0.65 : 1.0;
    this.aimOffsetX = clamp(this.aimOffsetX + dx * gain, -maxX, maxX);
    this.aimOffsetY = clamp(this.aimOffsetY + dy * gain, -maxY, maxY);
  }

  handleOrientation = (e) => {
    const alpha = Number.isFinite(e.alpha) ? e.alpha : null;
    const beta = Number.isFinite(e.beta) ? e.beta : null;
    const gamma = Number.isFinite(e.gamma) ? e.gamma : null;
    if (beta === null || gamma === null) return;

    // Gentle gun parallax follows phone orientation directly
    this.gunParallaxX = clamp(gamma / 38, -1, 1);
    this.gunParallaxY = clamp((beta - 62) / 38, -1, 1);

    const sens = this._scoped ? this.scopeGyroSens : this.gyroSens;
    if (sens > 0.01 && this.lastBeta !== null && this.lastGamma !== null) {
      let dYaw = 0;
      if (alpha !== null && this.lastAlpha !== null) {
        dYaw = -wrapDelta(alpha, this.lastAlpha);
      } else {
        dYaw = wrapDelta(gamma, this.lastGamma);
      }
      const dPitch = -(beta - this.lastBeta);

      // Tiny deadzone stops hand-tremor jitter while keeping responsive aiming!
      if (Math.abs(dYaw) < 0.14) dYaw = 0;
      if (Math.abs(dPitch) < 0.14) dPitch = 0;

      const scale = 3.8 * sens;
      const maxX = window.innerWidth * 0.32;
      const maxY = window.innerHeight * 0.25;
      this.aimOffsetX = clamp(this.aimOffsetX + dYaw * scale, -maxX, maxX);
      this.aimOffsetY = clamp(this.aimOffsetY + dPitch * scale, -maxY, maxY);
    }

    this.lastAlpha = alpha;
    this.lastBeta = beta;
    this.lastGamma = gamma;
  };

  setScoped(scoped) {
    this._scoped = Boolean(scoped);
  }

  handleMotion = (e) => {
    const thresh = RELOAD_THRESHOLDS[this.reloadMode];
    if (!Number.isFinite(thresh)) return;

    const a = e.accelerationIncludingGravity || e.acceleration;
    if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.z)) return;

    if (this.lastAcc) {
      const dx = a.x - this.lastAcc.x;
      const dy = a.y - this.lastAcc.y;
      const dz = a.z - this.lastAcc.z;
      const delta = Math.hypot(dx, dy, dz);
      if (delta > thresh) {
        const now = Date.now();
        if (now - this.lastReloadAt >= 950) {
          this.lastReloadAt = now;
          this.onReloadGesture();
        }
      }
    }
    this.lastAcc = { x: a.x, y: a.y, z: a.z };
  };
}
