// Low-lag MediaPipe Tasks Vision Person Detector (EfficientDet-Lite0).
// Key anti-lag upgrades for Android 7 & budget phones:
//   1. Draws video onto a tiny 320x240 scratch canvas instead of scanning 1280x720 frames.
//   2. Uses CPU delegate on low-end/Android 7 devices so it NEVER fights Three.js WebGL for the GPU!
//   3. Adaptive interval (smooth: 220ms, balanced: 130ms, high: 75ms) + smooth 60 FPS box interpolation.
//   4. Instant AI ON/OFF toggle for zero-overhead gameplay whenever desired.

const MP_BUNDLE_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const MP_WASM_URL = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

const DETECT_W = 320;
const DETECT_H = 240;

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function iou(a, b) {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.w, b.x + b.w);
  const y2 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = a.w * a.h + b.w * b.h - inter;
  return union > 0 ? inter / union : 0;
}

export class PersonDetector {
  constructor({ onStatus } = {}) {
    this.onStatus = onStatus || (() => {});
    this.detector = null;
    this.loading = false;
    this.ready = false;
    this.enabled = true;
    this.delegate = 'NONE';
    this.quality = 'smooth';
    this.minIntervalMs = 220;
    this.lastVideoTime = -1;
    this.lastDetectAt = 0;

    // Small offscreen canvas drastically cuts inference memory & pixel copies
    this.scratch = document.createElement('canvas');
    this.scratch.width = DETECT_W;
    this.scratch.height = DETECT_H;
    this.sctx = this.scratch.getContext('2d', { alpha: false, willReadFrequently: false });

    this.tracked = [];
    this.nextTrackId = 1;
    this.holoEnabled = false;
    this.holoDrones = [];
    this.nextHoloId = 1;
  }

  setQuality(quality) {
    this.quality = quality || 'smooth';
    this.minIntervalMs = quality === 'high' ? 80 : quality === 'balanced' ? 140 : 230;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.tracked = [];
      this.onStatus('AI: OFF (MAX FPS)');
    } else if (this.ready) {
      this.onStatus(`AI: ON (${this.delegate})`);
    } else {
      this.load();
    }
  }

  async load() {
    if (!this.enabled || this.ready || this.loading) return this.ready;
    this.loading = true;
    this.onStatus('AI: Loading...');

    // Avoid dual-WebGL context fighting on Android 7 / low-end GPUs!
    const ua = navigator.userAgent || '';
    const isOldAndroid = /Android\s+[4-8]\./i.test(ua);
    const lowCores = (navigator.hardwareConcurrency || 4) <= 4;
    const preferCpuFirst = this.quality === 'smooth' || isOldAndroid || lowCores;
    const delegateOrder = preferCpuFirst ? ['CPU'] : ['CPU', 'GPU'];

    try {
      const visionPkg = await import(MP_BUNDLE_URL);
      const { FilesetResolver, ObjectDetector } = visionPkg;
      const vision = await FilesetResolver.forVisionTasks(MP_WASM_URL);

      for (const delegate of delegateOrder) {
        try {
          this.detector = await ObjectDetector.createFromOptions(vision, {
            baseOptions: {
              modelAssetPath: MODEL_URL,
              delegate,
            },
            scoreThreshold: 0.44,
            maxResults: 6,
            categoryAllowlist: ['person'],
            runningMode: 'VIDEO',
          });
          this.delegate = delegate;
          this.ready = true;
          this.loading = false;
          this.onStatus(`AI: ON (${delegate})`);
          return true;
        } catch (err) {
          console.warn(`[Detector] ${delegate} failed:`, err?.message || err);
        }
      }
      throw new Error('MediaPipe init failed');
    } catch {
      this.ready = false;
      this.loading = false;
      this.onStatus('AI: Offline (Use HOLO)');
      return false;
    }
  }

  setHoloEnabled(enabled) {
    this.holoEnabled = Boolean(enabled);
    if (!this.holoEnabled) this.holoDrones = [];
    else if (this.holoDrones.length === 0) this.spawnHoloDrones(3);
  }

  spawnHoloDrones(count = 3) {
    for (let i = 0; i < count; i++) {
      this.holoDrones.push({
        id: `holo_${this.nextHoloId++}`,
        cxNorm: 0.22 + Math.random() * 0.56,
        cyNorm: 0.26 + Math.random() * 0.30,
        vxNorm: (Math.random() < 0.5 ? 1 : -1) * (0.05 + Math.random() * 0.06),
        vyNorm: (Math.random() < 0.5 ? 1 : -1) * (0.02 + Math.random() * 0.03),
        phase: Math.random() * Math.PI * 2,
        scale: 0.8 + Math.random() * 0.4,
        label: `HOLO-0${(i % 9) + 1}`,
      });
    }
  }

  mapBoxToViewport(originX, originY, width, height, srcW, srcH, viewW, viewH, mirrored, zoom = 1) {
    const scale = Math.max(viewW / srcW, viewH / srcH) * zoom;
    const offsetX = (viewW - srcW * scale) * 0.5;
    const offsetY = (viewH - srcH * scale) * 0.5;

    let x = originX * scale + offsetX;
    const y = originY * scale + offsetY;
    const w = width * scale;
    const h = height * scale;
    if (mirrored) x = viewW - (x + w);
    return { x, y, w, h };
  }

  update(video, viewW, viewH, mirrored, zoom, nowMs, dtSec) {
    if (
      this.enabled &&
      this.ready &&
      this.detector &&
      video &&
      video.readyState >= 2 &&
      video.videoWidth > 0 &&
      video.videoHeight > 0
    ) {
      if (video.currentTime !== this.lastVideoTime && nowMs - this.lastDetectAt >= this.minIntervalMs) {
        this.lastVideoTime = video.currentTime;
        this.lastDetectAt = nowMs;

        try {
          // Copy downscaled 320x240 frame for ultra-fast inference
          this.sctx.drawImage(video, 0, 0, DETECT_W, DETECT_H);
          const result = this.detector.detectForVideo(this.scratch, nowMs);
          const rawBoxes = [];
          for (const d of result?.detections || []) {
            const cat = d.categories?.[0];
            const bb = d.boundingBox;
            if (!cat || !bb || bb.width < 12 || bb.height < 18) continue;
            const mapped = this.mapBoxToViewport(
              bb.originX,
              bb.originY,
              bb.width,
              bb.height,
              DETECT_W,
              DETECT_H,
              viewW,
              viewH,
              mirrored,
              zoom
            );
            const fracH = clamp(mapped.h / Math.max(1, viewH * zoom), 0.08, 1.4);
            rawBoxes.push({
              x: mapped.x,
              y: mapped.y,
              w: mapped.w,
              h: mapped.h,
              score: cat.score || 0.5,
              distM: clamp(1.75 / fracH, 0.8, 18),
            });
          }
          this.reconcileTracks(rawBoxes, nowMs);
        } catch {
          // Skip transient frame hiccups cleanly
        }
      }
    }

    // Smoothly interpolate tracked boxes every 60 FPS frame so motion stays silky!
    const lerpK = clamp(dtSec * 12, 0, 1);
    for (let i = this.tracked.length - 1; i >= 0; i--) {
      const t = this.tracked[i];
      if (nowMs - t.lastSeenAt > 560) {
        this.tracked.splice(i, 1);
        continue;
      }
      t.x += (t.tx - t.x) * lerpK;
      t.y += (t.ty - t.y) * lerpK;
      t.w += (t.tw - t.w) * lerpK;
      t.h += (t.th - t.h) * lerpK;
    }

    const targets = this.tracked.map((t) => ({
      id: t.id,
      kind: 'person',
      label: `P${t.shortNum}`,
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
        d.phase += dtSec * 2.0;
        d.cxNorm += d.vxNorm * dtSec;
        d.cyNorm += d.vyNorm * dtSec;
        if (d.cxNorm < 0.14 || d.cxNorm > 0.86) d.vxNorm *= -1;
        if (d.cyNorm < 0.22 || d.cyNorm > 0.62) d.vyNorm *= -1;

        const baseH = Math.min(viewW, viewH) * 0.34 * d.scale * (zoom > 1 ? 1 + (zoom - 1) * 0.55 : 1);
        const w = baseH * 0.5;
        const h = baseH;
        const cx = d.cxNorm * viewW;
        const cy = d.cyNorm * viewH + Math.sin(d.phase) * 8;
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
    const used = new Set();
    for (const box of rawBoxes) {
      let bestIdx = -1;
      let bestScore = 0.18;
      for (let i = 0; i < this.tracked.length; i++) {
        if (used.has(i)) continue;
        const score = iou(box, { x: this.tracked[i].tx, y: this.tracked[i].ty, w: this.tracked[i].tw, h: this.tracked[i].th });
        if (score > bestScore) {
          bestScore = score;
          bestIdx = i;
        }
      }
      if (bestIdx >= 0) {
        const t = this.tracked[bestIdx];
        t.tx = box.x; t.ty = box.y; t.tw = box.w; t.th = box.h;
        t.score = box.score;
        t.distM = t.distM * 0.65 + box.distM * 0.35;
        t.lastSeenAt = nowMs;
        used.add(bestIdx);
      } else {
        const num = this.nextTrackId++;
        this.tracked.push({
          id: `person_${num}`,
          shortNum: num,
          x: box.x, y: box.y, w: box.w, h: box.h,
          tx: box.x, ty: box.y, tw: box.w, th: box.h,
          score: box.score,
          distM: box.distM,
          lastSeenAt: nowMs,
        });
      }
    }
  }
}
