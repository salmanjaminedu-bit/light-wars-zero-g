// Live back/front camera controller with secure-context checks and haptic feedback.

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
    this.facingMode = 'environment'; // Back camera default
    this.active = false;
    this.error = null;
  }

  get isMirrored() {
    return this.facingMode === 'user';
  }

  async start(facingMode = this.facingMode) {
    this.stop();
    this.facingMode = facingMode;
    this.error = null;

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      const msg = window.isSecureContext
        ? 'Camera API is unavailable on this browser.'
        : 'Camera requires HTTPS or the Android APK (HTTP Wi-Fi IP blocks camera access).';
      this.error = msg;
      return { ok: false, error: msg };
    }

    const attempts = [
      {
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      },
      {
        video: { facingMode },
        audio: false,
      },
      {
        video: true,
        audio: false,
      },
    ];

    let lastErr = null;
    for (const constraints of attempts) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia(constraints);
        this.stream = stream;
        this.video.srcObject = stream;
        this.video.classList.toggle('mirror', this.isMirrored);
        await this.video.play();
        this.active = true;
        return { ok: true, facingMode: this.facingMode };
      } catch (err) {
        lastErr = err;
        // Stop immediately if user explicitly denied permission.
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
        message = 'Camera is currently in use by another app.';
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
    return this.start(next);
  }

  stop() {
    if (this.stream) {
      for (const track of this.stream.getTracks()) {
        track.stop();
      }
      this.stream = null;
    }
    this.video.srcObject = null;
    this.active = false;
  }
}
