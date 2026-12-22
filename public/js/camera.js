// Adaptive back/front camera controller with Android 7+ low-lag presets,
// Scope/ADS zoom, and automatic frozen-frame / disconnect failure detection!

export function vibrate(pattern) {
  if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
    try {
      navigator.vibrate(pattern);
    } catch {
      // Ignore on unsupported devices
    }
  }
}

export class CameraController {
  constructor(videoEl, { onFailure } = {}) {
    this.video = videoEl;
    this.onFailure = onFailure || (() => {});
    this.stream = null;
    this.facingMode = 'environment';
    this.active = false;
    this.status = 'IDLE'; // 'IDLE' | 'OK' | 'FROZEN' | 'DISCONNECTED' | 'ERROR'
    this.error = null;
    this.zoom = 1;
    this.quality = 'smooth';

    // Frozen-frame watchdog
    this.watchdogHandle = null;
    this.lastVideoTime = -1;
    this.stalledSince = 0;
  }

  get isMirrored() {
    return this.facingMode === 'user';
  }

  setZoom(zoom = 1) {
    const z = Math.max(1, Math.min(2.6, zoom));
    this.zoom = z;
    const mirror = this.isMirrored ? 'scaleX(-1) ' : '';
    this.video.style.transform = `${mirror}scale(${z.toFixed(3)})`;
  }

  getConstraintsForQuality(facingMode, quality) {
    if (quality === 'high') {
      return [
        { video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } }, audio: false },
        { video: { facingMode: { ideal: facingMode }, width: { ideal: 960 }, height: { ideal: 540 } }, audio: false },
        { video: true, audio: false },
      ];
    }
    if (quality === 'balanced') {
      return [
        { video: { facingMode: { ideal: facingMode }, width: { ideal: 960 }, height: { ideal: 540 }, frameRate: { ideal: 30, max: 30 } }, audio: false },
        { video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 } }, audio: false },
        { video: true, audio: false },
      ];
    }
    return [
      { video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }, audio: false },
      { video: { facingMode: { ideal: facingMode }, width: { ideal: 480 }, height: { ideal: 360 } }, audio: false },
      { video: { facingMode }, audio: false },
      { video: true, audio: false },
    ];
  }

  startWatchdog() {
    this.stopWatchdog();
    this.lastVideoTime = -1;
    this.stalledSince = 0;

    this.watchdogHandle = setInterval(() => {
      if (!this.active || !this.stream) return;
      const track = this.stream.getVideoTracks()[0];
      if (!track || track.readyState === 'ended') {
        this.status = 'DISCONNECTED';
        this.error = 'Camera stream stopped. Tap Retry to reconnect.';
        this.active = false;
        this.onFailure(this.error, 'DISCONNECTED');
        return;
      }

      const ct = this.video.currentTime;
      if (ct === this.lastVideoTime) {
        if (!this.stalledSince) this.stalledSince = Date.now();
        else if (Date.now() - this.stalledSince > 3200) {
          this.status = 'FROZEN';
          this.error = 'Camera feed froze. Tap Retry to restart.';
          this.onFailure(this.error, 'FROZEN');
        }
      } else {
        this.lastVideoTime = ct;
        this.stalledSince = 0;
        this.status = 'OK';
      }
    }, 1200);
  }

  stopWatchdog() {
    if (this.watchdogHandle) {
      clearInterval(this.watchdogHandle);
      this.watchdogHandle = null;
    }
  }

  async start(facingMode = this.facingMode, quality = this.quality) {
    this.stop();
    this.facingMode = facingMode;
    this.quality = quality;
    this.error = null;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      this.status = 'ERROR';
      this.error = window.isSecureContext
        ? 'Camera API is unavailable on this browser.'
        : 'Camera requires HTTPS or the Android APK.';
      return { ok: false, error: this.error };
    }

    const attempts = this.getConstraintsForQuality(facingMode, quality);
    let lastErr = null;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        this.stream = stream;
        const track = stream.getVideoTracks()[0];
        if (track) {
          track.addEventListener('ended', () => {
            if (this.active) {
              this.status = 'DISCONNECTED';
              this.active = false;
              this.error = 'Camera disconnected. Tap Retry.';
              this.onFailure(this.error, 'DISCONNECTED');
            }
          });
        }
        this.video.srcObject = stream;
        this.video.classList.toggle('mirror', this.isMirrored);
        this.setZoom(this.zoom);
        await this.video.play();
        this.active = true;
        this.status = 'OK';
        this.startWatchdog();
        return { ok: true, facingMode: this.facingMode };
      } catch (err) {
        lastErr = err;
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) break;
      }
    }

    this.status = 'ERROR';
    let message = 'Could not access camera.';
    if (lastErr) {
      if (lastErr.name === 'NotAllowedError' || lastErr.name === 'PermissionDeniedError') {
        message = 'Camera permission denied. Allow Camera in Android App Settings and tap Retry.';
      } else if (lastErr.name === 'NotFoundError' || lastErr.name === 'DevicesNotFoundError') {
        message = 'No camera detected on this device.';
      } else if (lastErr.name === 'NotReadableError') {
        message = 'Camera is currently busy in another app.';
      } else if (lastErr.message) {
        message = lastErr.message;
      }
    }
    this.error = message;
    this.active = false;
    return { ok: false, error: message };
  }

  async flip() {
    const next = this.facingMode === 'environment' ? 'user' : 'environment';
    return this.start(next, this.quality);
  }

  stop() {
    this.stopWatchdog();
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    this.video.srcObject = null;
    this.active = false;
    this.status = 'IDLE';
    this.zoom = 1;
    this.video.style.transform = this.isMirrored ? 'scaleX(-1)' : '';
  }
}
