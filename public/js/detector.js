// Real-time MediaPipe Tasks Vision Person Detector (EfficientDet-Lite0)
// with GPU->CPU fallback, object-fit: cover coordinate mapping, smooth box tracking,
// head/body hit zone segmentation, and optional indoor Holo-Drone test targets.

const MP_BUNDLE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const MP_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const iw = Math.max(0, x2 - x1);
  const ih = Math.max(0, y2 - y1);
  const inter = iw * ih;
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export class PersonDetector {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.detector = null;
    this.loading = false;
    this.ready = false;
    this.delegate = 'NONE';
    this.error = null;

    this.lastVideoTime = -1;
    this.lastDetectAt = 0;
    this.minIntervalMs = 55; // ~18 detections/sec, buttery smooth on Android WebView
    this.tracked = [];
    this.nextTrackId = 1;

    // Optional indoor Holo-Drones so users can also practice aiming at empty walls
    this.holoEnabled = false;
    this.holoDrones = [];
    this.nextHoloId = 1;
  }

  async load() {
    if (this.ready || this.loading) return this.ready;
    this.loading = true;
    this.onStatus('AI: Loading MediaPipe...');

    try {
      const visionPkg = await import(MP_BUNDLE_URL);
      const { FilesetResolver, ObjectDetector } = visionPkg;
      const vision = await FilesetResolver.forVisionTasks(MP_WASM_URL);

      // Prefer GPU delegate for high FPS, fall back cleanly to CPU on older WebViews.
      for (const delegate of ['GPU', 'CPU']) {
        try {
          this.detector = await ObjectDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate,
            },
            scoreThreshold: 0.42,
            maxResults: 8,
            categoryAllowlist: ['person'],
            runningMode: 'VIDEO',
          });
          this.delegate = delegate;
          this.ready = true;
          this.loading = false;
          this.onStatus(`AI: PERSON LOCK (${delegate})`);
          return true;
        } catch (delegateErr) {
          console.warn(`[Detector] ${delegate} delegate failed:`, delegateErr?.message || delegateErr);
        }
      }

      throw new Error('Both GPU and CPU MediaPipe delegates failed.');
    } catch (err) {
      this.error = err?.message || 'Could not load AI person detector.';
      this.ready = false;
      this.loading = false;
      this.onStatus('AI: Offline (Use Holo Targets)');
      return false;
    }
  }

  setHoloEnabled(enabled) {
    this.holoEnabled = Boolean(enabled);
    if (!this.holoEnabled) {
      this.holoDrones = [];
    } else if (this.holoDrones.length === 0) {
      this.spawnHoloDrones(3);
    }
  }

  spawnHoloDrones(count = 3) {
    for (let i = 0; i < count; i++) {
      this.holoDrones.push({
        id: `holo_${this.nextHoloId++}`,
        cxNorm: 0.22 + Math.random() * 0.56,
        cyNorm: 0.28 + Math.random() * 0.34,
        vxNorm: (Math.random() < 0.5 ? 1 : -1) * (0.06 + Math.random() * 0.08),
        vyNorm: (Math.random() < 0.5 ? 1 : -1) * (0.02 + Math.random() * 0.04),
        phase: Math.random() * Math.PI * 2,
        scale: 0.8 + Math.random() * 0.45,
        label: `HOLO-0${(i % 9) + 1}`,
      });
    }
  }

  /**
   * Convert a video-intrinsic bounding box into viewport CSS pixels matching `object-fit: cover`.
   */
  mapBoxToViewport(originX, originY, width, height, vidW, vidH, viewW, viewH, mirrored) {
    const scale = Math.max(viewW / vidW, viewH / vidH);
    const offsetX = (viewW - vidW * scale) * 0.5;
    const offsetY = (viewH - vidH * scale) * 0.5;

    let x = originX * scale + offsetX;
    const y = originY * scale + offsetY;
    const w = width * scale;
    const h = height * scale;

    if (mirrored) {
      x = viewW - (x + w);
    }
    return { x, y, w, h };
  }

  update(video, viewW, viewH, mirrored, nowMs, dtSec) {
    // 1. Run MediaPipe person detection at throttled cadence
    if (
      this.ready &&
      this.detector &&
      video &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      const shouldRun =
        video.currentTime !== this.lastVideoTime &&
        nowMs - this.lastDetectAt >= this.minIntervalMs;

      if (shouldRun) {
        this.lastVideoTime = video.currentTime;
        this.lastDetectAt = nowMs;

        try {
          const result = this.detector.detectForVideo(video, nowMs);
          const rawBoxes = [];
          const detections = result?.detections || [];
          for (const d of detections) {
            const cat = d.categories?.[0];
            if (!cat) continue;
            const bb = d.boundingBox;
            if (!bb || bb.width < 22 || bb.height < 36) continue;
            const mapped = this.mapBoxToViewport(
              bb.originX,
              bb.originY,
              bb.width,
              bb.height,
              video.videoWidth,
              video.videoHeight,
              viewW,
              viewH,
              mirrored
            );
            // Rough distance estimate assuming ~1.7m standing person height inside ~62deg vertical FOV
            const fracH = clamp(mapped.h / Math.max(1, viewH), 0.08, 1.4);
            const estDistM = clamp(1.75 / fracH, 0.8, 18);
            rawBoxes.push({
              x: mapped.x,
              y: mapped.y,
              w: mapped.w,
              h: mapped.h,
              score: cat.score || 0.5,
              distM: estDistM,
            });
          }
          this.reconcileTracks(rawBoxes, nowMs);
        } catch (err) {
          console.warn('[Detector] detectForVideo error:', err?.message || err);
        }
      }
    }

    // Expire stale tracks smoothly (~420ms grace period avoids flicker!)
    for (let i = this.tracked.length - 1; i >= 0; i--) {
      if (nowMs - this.tracked[i].lastSeenAt > 420) {
        this.tracked.splice(i, 1);
      }
    }

    // 2. Build unified render target list (real detected people + optional Holo-Drones)
    const targets = this.tracked.map((t) => ({
      id: t.id,
      kind: 'person',
      label: `PERSON ${t.shortNum}`,
      x: t.x,
      y: t.y,
      w: t.w,
      h: t.h,
      headH: t.h * 0.27,
      score: t.score,
      distM: t.distM,
      cx: t.x + t.w * 0.5,
      cy: t.y + t.h * 0.5,
    }));

    if (this.holoEnabled) {
      for (const d of this.holoDrones) {
        d.phase += dtSec * 2.2;
        d.cxNorm += d.vxNorm * dtSec;
        d.cyNorm += d.vyNorm * dtSec;
        if (d.cxNorm < 0.14 || d.cxNorm > 0.86) d.vxNorm *= -1;
        if (d.cyNorm < 0.22 || d.cyNorm > 0.64) d.vyNorm *= -1;
        d.cxNorm = clamp(d.cxNorm, 0.14, 0.86);
        d.cyNorm = clamp(d.cyNorm, 0.22, 0.64);

        const baseH = Math.min(viewW, viewH) * 0.34 * d.scale;
        const w = baseH * 0.52;
        const h = baseH;
        const cx = d.cxNorm * viewW;
        const cy = d.cyNorm * viewH + Math.sin(d.phase) * 10;

        targets.push({
          id: d.id,
          kind: 'holo',
          label: d.label,
          x: cx - w * 0.5,
          y: cy - h * 0.5,
          w,
          h,
          headH: h * 0.28,
          score: 0.99,
          distM: clamp(2.8 / d.scale, 1.4, 8),
          cx,
          cy,
        });
      }
    }

    return targets;
  }

  reconcileTracks(rawBoxes, nowMs) {
    const usedTrackIdx = new Set();
    const smooth = 0.48;

    for (const box of rawBoxes) {
      let bestIdx = -1;
      let bestScore = 0.2;
      for (let i = 0; i < this.tracked.length; i++) {
        if (usedTrackIdx.has(i)) continue;
        const score = iou(box, this.tracked[i]);
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }

      if (bestIdx >= 0) {
        const t = this.tracked[bestIdx];
        t.x = t.x + (box.x - t.x) * smooth;
        t.y = t.y + (box.y - t.y) * smooth;
        t.w = t.w + (box.w - t.w) * smooth;
        t.h = t.h + (box.h - t.h) * smooth;
        t.score = box.score;
        t.distM = t.distM + (box.distM - t.distM) * 0.35;
        t.lastSeenAt = nowMs;
        usedTrackIdx.add(bestIdx);
      } else {
        const num = this.nextTrackId++;
        this.tracked.push({
          id: `person_${num}`,
          shortNum: num,
          x: box.x,
          y: box.y,
          w: box.w,
          h: box.h,
          score: box.score,
          distM: box.distM,
          lastSeenAt: nowMs,
        });
      }
    }
  }

  dispose() {
    if (this.detector && typeof this.detector.close === 'function') {
      try {
        this.detector.close();
      } catch {
        // Ignore cleanup errors
      }
    }
    this.detector = null;
    this.ready = false;
  }
}
