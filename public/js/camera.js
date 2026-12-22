// Adaptive back/front camera controller tuned for low-lag Android 7+ performance
// and smooth Scope/ADS zoom magnification.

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
  constructor(videoEl) {
    this.video = videoEl;
    this.stream = null;
    this.facingMode = 'environment';
    this.active = false;
    this.error = null;
    this.zoom = 1;
    this.quality = 'smooth';
  }

  get isMirrored() {
    return this.facingMode === 'user';
  }

  setZoom(zoom = 1) {
    const z = Math.max(1, Math.min(2.6, zoom));
    if (Math.abs(z - this.zoom) < 0.01) return;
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
    // Smooth / Android 7 mode: 640x480 has 4x fewer pixels than 720p -> dramatically less lag!
    return [
      { video: { facingMode: { ideal: facingMode }, width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 24, max: 30 } }, audio: false },
      { video: { facingMode: { ideal: facingMode }, width: { ideal: 480 }, height: { ideal: 360 } }, audio: false },
      { video: { facingMode }, audio: false },
      { video: true, audio: false },
    ];
  }

  async start(facingMode = this.facingMode, quality = this.quality) {
    this.stop();
    this.facingMode = facingMode;
    this.quality = quality;
    this.error = null;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const msg = window.isSecureContext
        ? 'Camera API is unavailable on this browser.'
        : 'Camera requires HTTPS or the Android APK.';
      this.error = msg;
      return { ok: false, error: msg };
    }

    const attempts = this.getConstraintsForQuality(facingMode, quality);
    let lastErr = null;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        this.stream = stream;
        this.video.srcObject = stream;
        this.video.classList.toggle('mirror', this.isMirrored);
        const mirror = this.isMirrored ? 'scaleX(-1) ' : '';
        this.video.style.transform = `${mirror}scale(${this.zoom.toFixed(3)})`;
        await this.video.play();
        this.active = true;
        return { ok: true, facingMode: this.facingMode };
      } catch (err) {
        lastErr = err;
        if (err && (err.name === 'NotAllowedError' || err.name === 'PermissionDeniedError')) {
          break;
        }
      }
    }

    let message = 'Could not access camera.';
    if (lastErr) {
      if (lastErr.name === 'NotAllowedError' || lastErr.name === 'PermissionDeniedError') {
        message = 'Camera permission denied. Allow camera access and tap Retry.';
      } else if (lastErr.name === 'NotFoundError' || lastErr.name === 'DevicesNotFoundError') {
        message = 'No camera detected on this device.';
      } else if (lastErr.name === 'NotReadableError') {
        message = 'Camera is in use by another app.';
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
    if (this.stream) {
      for (const track of this.stream.getTracks()) track.stop();
      this.stream = null;
    }
    this.video.srcObject = null;
    this.active = false;
    this.zoom = 1;
    this.video.style.transform = this.isMirrored ? 'scaleX(-1)' : '';
  }
}
