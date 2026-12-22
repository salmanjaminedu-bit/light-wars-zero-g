// Tilt-up & quick-flick phone motion sensor for tactile AR weapon reloading.
// Handles both Android WebView (no prompt needed) and iOS 13+ requestPermission().

export class MotionReloadController {
  constructor({ onReloadGesture } = {}) {
    this.onReloadGesture = onReloadGesture || (() => {});
    this.active = false;
    this.lastTriggerAt = 0;
    this.lastAcc = null;
    this.lastBeta = null;
    this.lastBetaAt = 0;
  }

  async enable() {
    if (this.active) return true;

    try {
      if (
        typeof DeviceMotionEvent !== 'undefined' &&
        typeof DeviceMotionEvent.requestPermission === 'function'
      ) {
        const res = await DeviceMotionEvent.requestPermission();
        if (res !== 'granted') return false;
      }
      if (
        typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function'
      ) {
        await DeviceOrientationEvent.requestPermission().catch(() => {});
      }
    } catch {
      return false;
    }

    window.addEventListener('devicemotion', this.handleMotion, { passive: true });
    window.addEventListener('deviceorientation', this.handleOrientation, { passive: true });
    this.active = true;
    return true;
  }

  disable() {
    if (!this.active) return;
    window.removeEventListener('devicemotion', this.handleMotion);
    window.removeEventListener('deviceorientation', this.handleOrientation);
    this.active = false;
    this.lastAcc = null;
    this.lastBeta = null;
  }

  tryTrigger() {
    const now = Date.now();
    if (now - this.lastTriggerAt < 900) return;
    this.lastTriggerAt = now;
    this.onReloadGesture();
  }

  handleMotion = (e) => {
    const a = e.accelerationIncludingGravity || e.acceleration;
    if (!a || !Number.isFinite(a.x) || !Number.isFinite(a.y) || !Number.isFinite(a.z)) return;

    if (this.lastAcc) {
      const dx = a.x - this.lastAcc.x;
      const dy = a.y - this.lastAcc.y;
      const dz = a.z - this.lastAcc.z;
      const delta = Math.hypot(dx, dy, dz);
      // Crisp vertical flick or shake triggers reload!
      if (delta > 13.5 || Math.abs(dy) > 12) {
        this.tryTrigger();
      }
    }
    this.lastAcc = { x: a.x, y: a.y, z: a.z };
  };

  handleOrientation = (e) => {
    if (!Number.isFinite(e.beta)) return;
    const now = Date.now();
    if (this.lastBeta !== null) {
      const dt = now - this.lastBetaAt;
      const dBeta = e.beta - this.lastBeta;
      // Quick upward tilt of the phone (> 28 deg upward in < 350ms) triggers reload.
      if (dt > 40 && dt < 350 && dBeta > 28) {
        this.tryTrigger();
      }
    }
    this.lastBeta = e.beta;
    this.lastBetaAt = now;
  };
}
