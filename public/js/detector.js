// High-level Offline-First MediaPipe Person Detector with Failure Detection & Auto-Recovery!
//   1. Loads bundled LOCAL MediaPipe WASM + INT8 models inside public/vendor/mediapipe/ first
//      (100% offline inside the APK — zero CDN failures, faster startup!).
//   2. Choice of models:
//        - lite0 (4.6 MB INT8): ultra-fast on Android 7 & budget phones
//        - lite2 (7.5 MB INT8): higher accuracy for distant / angled / low-light people
//   3. Built-in Failure Detection & Recovery:
//        - Local -> CDN fallback if a file fails to load
//        - Runtime error counter + auto-throttle watchdog if inference exceeds 280ms
//        - Smart aspect-ratio / false-positive filtering + close-up HEAD zone scaling
//        - Live diagnostics exported to Settings panel

const LOCAL_BUNDLE = '../vendor/mediapipe/vision_bundle.mjs';
const LOCAL_WASM = './vendor/mediapipe/wasm';
const LOCAL_MODELS = {
  lite0: './vendor/mediapipe/models/efficientdet_lite0_int8.tflite',
  lite2: './vendor/mediapipe/models/efficientdet_lite2_int8.tflite',
};

const CDN_BUNDLE = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/vision_bundle.mjs';
const CDN_WASM = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.18/wasm';
const CDN_MODELS = {
  lite0: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/int8/1/efficientdet_lite0.tflite',
  lite2: 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite2/int8/1/efficientdet_lite2.tflite',
};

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
    this.aiState = 'IDLE'; // 'IDLE' | 'LOADING' | 'READY' | 'FAILED' | 'OFF'
    this.modelKey = 'lite0';
    this.scoreThreshold = 0.36; // Sensitive high-recall default
    this.source = 'NONE';
    this.delegate = 'CPU';
    this.quality = 'smooth';
    this.minIntervalMs = 210;
    this.lastVideoTime = -1;
    this.lastDetectAt = 0;

    // Failure detection & performance watchdog telemetry
    this.failures = 0;
    this.consecutiveErrors = 0;
    this.lastError = '';
    this.avgInferenceMs = 0;
    this.slowStreak = 0;

    this.detectW = 320;
    this.detectH = 240;
    this.scratch = document.createElement('canvas');
    this.scratch.width = this.detectW;
    this.scratch.height = this.detectH;
    this.sctx = this.scratch.getContext('2d', { alpha: false });

    this.tracked = [];
    this.nextTrackId = 1;
    this.holoEnabled = false;
    this.holoDrones = [];
    this.nextHoloId = 1;
  }

  setQuality(quality) {
    this.quality = quality || 'smooth';
    if (quality === 'high') {
      this.detectW = 448;
      this.detectH = 336;
      this.minIntervalMs = 95;
    } else if (quality === 'balanced') {
      this.detectW = 384;
      this.detectH = 288;
      this.minIntervalMs = 150;
    } else {
      this.detectW = 320;
      this.detectH = 240;
      this.minIntervalMs = 210;
    }
    this.scratch.width = this.detectW;
    this.scratch.height = this.detectH;
  }

  setModel(modelKey) {
    const next = modelKey === 'lite2' ? 'lite2' : 'lite0';
    if (next === this.modelKey && this.ready) return;
    this.modelKey = next;
    this.closeDetector();
    if (this.enabled) this.load();
  }

  setThreshold(val) {
    this.scoreThreshold = clamp(Number(val) || 0.36, 0.25, 0.7);
    if (this.detector && typeof this.detector.setOptions === 'function') {
      try {
        this.detector.setOptions({ scoreThreshold: this.scoreThreshold });
      } catch {
        // Fallback: ignored if unsupported
      }
    }
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    if (!this.enabled) {
      this.tracked = [];
      this.aiState = 'OFF';
      this.onStatus('AI: OFF');
    } else if (this.ready) {
      this.aiState = 'READY';
      this.onStatus(`AI: ${this.modelKey.toUpperCase()} (${this.delegate})`);
    } else {
      this.load();
    }
  }

  closeDetector() {
    if (this.detector && typeof this.detector.close === 'function') {
      try { this.detector.close(); } catch { /* ignore */ }
    }
    this.detector = null;
    this.ready = false;
  }

  getDiagnostics() {
    return {
      aiState: this.aiState,
      model: this.modelKey,
      source: this.source,
      delegate: this.delegate,
      avgMs: Math.round(this.avgInferenceMs),
      failures: this.failures,
      lastError: this.lastError,
      trackedCount: this.tracked.length,
    };
  }

  async load() {
    if (!this.enabled || this.ready || this.loading) return this.ready;
    this.loading = true;
    this.aiState = 'LOADING';
    this.lastError = '';
    this.onStatus(`AI: Loading ${this.modelKey.toUpperCase()}...`);

    const ua = navigator.userAgent || '';
    const isOldAndroid = /Android\s+[4-8]\./i.test(ua);
    const lowCores = (navigator.hardwareConcurrency || 4) <= 4;
    const delegateOrder = (this.quality === 'smooth' || isOldAndroid || lowCores) ? ['CPU'] : ['CPU', 'GPU'];

    // Offline bundled local assets FIRST, CDN fallback SECOND!
    const sources = [
      { label: 'LOCAL', bundle: LOCAL_BUNDLE, wasm: LOCAL_WASM, model: LOCAL_MODELS[this.modelKey] },
      { label: 'CDN', bundle: CDN_BUNDLE, wasm: CDN_WASM, model: CDN_MODELS[this.modelKey] },
    ];

    // If Lite2 fails on low RAM, fall back automatically to Lite0!
    if (this.modelKey === 'lite2') {
      sources.push({ label: 'LOCAL-FB', bundle: LOCAL_BUNDLE, wasm: LOCAL_WASM, model: LOCAL_MODELS.lite0 });
    }

    for (const src of sources) {
      try {
        const visionPkg = await import(src.bundle);
        const { FilesetResolver, ObjectDetector } = visionPkg;
        const vision = await FilesetResolver.forVisionTasks(src.wasm);

        for (const delegate of delegateOrder) {
          try {
            this.detector = await ObjectDetector.createFromOptions(vision, {
              baseOptions: {
                modelAssetPath: src.model,
                delegate,
              },
              scoreThreshold: this.scoreThreshold,
              maxResults: 8,
              categoryAllowlist: ['person'],
              runningMode: 'VIDEO',
            });
            this.delegate = delegate;
            this.source = src.label;
            this.ready = true;
            this.loading = false;
            this.aiState = 'READY';
            this.consecutiveErrors = 0;
            this.onStatus(`AI: ${this.modelKey.toUpperCase()} ${src.label}`);
            return true;
          } catch (delErr) {
            this.failures += 1;
            this.lastError = `${src.label}/${delegate}: ${delErr?.message || delErr}`;
          }
        }
      } catch (err) {
        this.failures += 1;
        this.lastError = `${src.label}: ${err?.message || err}`;
      }
    }

    this.ready = false;
    this.loading = false;
    this.aiState = 'FAILED';
    this.onStatus('AI: FAILED (Retry/HOLO)');
    return false;
  }

  retry() {
    this.closeDetector();
    this.consecutiveErrors = 0;
    this.slowStreak = 0;
    return this.load();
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
        cxNorm: 0.24 + Math.random() * 0.52,
        cyNorm: 0.28 + Math.random() * 0.30,
        vxNorm: (Math.random() < 0.5 ? 1 : -1) * (0.05 + Math.random() * 0.06),
        vyNorm: (Math.random() < 0.5 ? 1 : -1) * (0.015 + Math.random() * 0.025),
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

        const t0 = performance.now();
        try {
          this.sctx.drawImage(video, 0, 0, this.detectW, this.detectH);
          const result = this.detector.detectForVideo(this.scratch, nowMs);
          const elapsed = performance.now() - t0;
          this.avgInferenceMs = this.avgInferenceMs === 0 ? elapsed : this.avgInferenceMs * 0.8 + elapsed * 0.2;
          this.consecutiveErrors = 0;

          // Auto-lag protection: if AI inference takes > 260ms repeatedly, gently widen interval
          if (elapsed > 260) {
            this.slowStreak += 1;
            if (this.slowStreak >= 3) {
              this.minIntervalMs = Math.min(420, this.minIntervalMs + 60);
              this.slowStreak = 0;
            }
          } else {
            this.slowStreak = 0;
          }

          const rawBoxes = [];
          for (const d of result?.detections || []) {
            const cat = d.categories?.[0];
            const bb = d.boundingBox;
            if (!cat || !bb) continue;
            // Smart false-positive rejection (tiny noise or absurdly flat horizontal blobs)
            if (bb.width < 12 || bb.height < 20) continue;
            const aspect = bb.height / Math.max(1, bb.width);
            if (aspect < 0.55) continue;

            const mapped = this.mapBoxToViewport(
              bb.originX, bb.originY, bb.width, bb.height,
              this.detectW, this.detectH, viewW, viewH, mirrored, zoom
            );
            const fracH = clamp(mapped.h / Math.max(1, viewH * zoom), 0.08, 1.4);
            // Better head-zone fraction when person is close up (upper-body shot vs full-body)
            const headRatio = fracH > 0.65 ? 0.36 : 0.27;
            rawBoxes.push({
              x: mapped.x, y: mapped.y, w: mapped.w, h: mapped.h,
              headRatio,
              score: cat.score || 0.5,
              distM: clamp(1.75 / fracH, 0.8, 18),
            });
          }
          this.reconcileTracks(rawBoxes, nowMs);
        } catch (err) {
          this.failures += 1;
          this.consecutiveErrors += 1;
          this.lastError = `Detect: ${err?.message || err}`;
          // Failure recovery: after 5 repeated errors, mark failed so user can tap Retry AI
          if (this.consecutiveErrors >= 5) {
            this.aiState = 'FAILED';
            this.ready = false;
            this.onStatus('AI: Error (Tap Retry)');
          }
        }
      }
    }

    const lerpK = clamp(dtSec * 12, 0, 1);
    for (let i = this.tracked.length - 1; i >= 0; i--) {
      const t = this.tracked[i];
      if (nowMs - t.lastSeenAt > 620) {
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
      x: t.x, y: t.y, w: t.w, h: t.h,
      headH: t.h * (t.headRatio || 0.27),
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
        if (d.cxNorm < 0.16 || d.cxNorm > 0.84) d.vxNorm *= -1;
        if (d.cyNorm < 0.24 || d.cyNorm > 0.62) d.vyNorm *= -1;

        const baseH = Math.min(viewW, viewH) * 0.42 * d.scale * (zoom > 1 ? 1 + (zoom - 1) * 0.5 : 1);
        const w = baseH * 0.5;
        const h = baseH;
        const cx = d.cxNorm * viewW;
        const cy = d.cyNorm * viewH + Math.sin(d.phase) * 8;
        targets.push({
          id: d.id, kind: 'holo', label: d.label,
          x: cx - w * 0.5, y: cy - h * 0.5, w, h,
          headH: h * 0.28, score: 0.99,
          distM: clamp(2.8 / d.scale, 1.4, 8), cx, cy,
        });
      }
    }

    return targets;
  }

  reconcileTracks(rawBoxes, nowMs) {
    const used = new Set();
    for (const box of rawBoxes) {
      let bestIdx = -1;
      let bestScore = 0.16;
      for (let i = 0; i < this.tracked.length; i++) {
        if (used.has(i)) continue;
        const score = iou(box, { x: this.tracked[i].tx, y: this.tracked[i].ty, w: this.tracked[i].tw, h: this.tracked[i].th });
        if (score > bestScore) { bestScore = score; bestIdx = i; }
      }
      if (bestIdx >= 0) {
        const t = this.tracked[bestIdx];
        t.tx = box.x; t.ty = box.y; t.tw = box.w; t.th = box.h;
        t.headRatio = box.headRatio;
        t.score = box.score;
        t.distM = t.distM * 0.65 + box.distM * 0.35;
        t.lastSeenAt = nowMs;
        used.add(bestIdx);
      } else {
        const num = this.nextTrackId++;
        this.tracked.push({
          id: `person_${num}`, shortNum: num,
          x: box.x, y: box.y, w: box.w, h: box.h,
          tx: box.x, ty: box.y, tw: box.w, th: box.h,
          headRatio: box.headRatio,
          score: box.score, distM: box.distM, lastSeenAt: nowMs,
        });
      }
    }
  }
}
