// Zero-lag Light Wars: Zero-G AR coordinator.
// Unites adaptive Android 7+ performance presets, optimized 3D AK-47 (with 2D Lite toggle),
// Gyro + Touch-Drag aiming, Scope/ADS zoom, Free Fire–style Custom HUD Drag Editor,
// MediaPipe CPU-friendly person detection, Solo AR Practice, and Socket.io multiplayer.

import { SoundEngine } from './audio.js';
import { CameraController, vibrate } from './camera.js';
import { WEAPONS, WEAPON_ORDER, getEffectiveServerUrl, saveServerUrl } from './config.js';
import { PersonDetector } from './detector.js';
import { HudLayoutManager } from './layout.js';
import { MotionController } from './motion.js';
import { NetworkClient } from './network.js';
import { ARRenderer } from './renderer.js';
import { SoloEngine } from './solo.js';
import { UIController } from './ui.js';

const SETTINGS_KEY = 'lw_ar_settings_v1';

function detectDefaultQuality() {
  const ua = navigator.userAgent || '';
  const oldAndroid = /Android\s+[4-8]\./i.test(ua);
  const lowCores = (navigator.hardwareConcurrency || 4) <= 4;
  return oldAndroid || lowCores ? 'smooth' : 'balanced';
}

function loadSettings() {
  const defaultQuality = detectDefaultQuality();
  const defaults = {
    quality: defaultQuality,
    gunMode: '3d',
    aiEnabled: true,
    aiModel: defaultQuality === 'smooth' ? 'lite0' : 'lite2',
    aiThreshold: 0.40,
    gyroSens: 1.2,
    scopeGyroSens: 0.7,
    reloadMode: 'normal',
  };
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

function saveSettings(s) {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  } catch {
    // Ignore storage errors
  }
}

const settings = loadSettings();
const videoEl = document.getElementById('cameraVideo');
const canvasEl = document.getElementById('arCanvas');

const audio = new SoundEngine();
const camera = new CameraController(videoEl, {
  onFailure: (msg, code) => {
    ui.showCameraError(`${code}: ${msg}`);
  },
});
const renderer = new ARRenderer(canvasEl, settings.quality);
renderer.setGunMode(settings.gunMode);
const solo = new SoloEngine();

let mode = 'lobby';
let myId = null;
let myTeam = 'cyan';
let selectedEnemyId = null;
let latestMpState = null;
let currentTargets = [];
let lockedTarget = null;
let lockedZone = null;
let firing = false;
let scoped = false;
let shotInFlight = false;
let lastShotAt = 0;
let activeWeapon = 'ak47';
let editingHud = false;
let dragPointer = null;

const motion = new MotionController({
  onReloadGesture: () => {
    if (mode !== 'lobby' && !editingHud) triggerReload({ fromMotion: true });
  },
});
motion.configure({
  gyroSens: settings.gyroSens,
  scopeGyroSens: settings.scopeGyroSens,
  reloadMode: settings.reloadMode,
});

const hudLayout = new HudLayoutManager({
  onEditModeChange: (isEditing) => {
    editingHud = isEditing;
    if (isEditing) firing = false;
  },
});

const detector = new PersonDetector({
  onStatus: (text) => ui.setAiStatus(text),
});
detector.setQuality(settings.quality);
detector.modelKey = settings.aiModel || 'lite0';
detector.scoreThreshold = Number(settings.aiThreshold) || 0.40;
detector.enabled = settings.aiEnabled;

window.addEventListener('resize', () => ui.updateRotatePrompt());

function toggleMute() {
  audio.unlock();
  ui.setMuted(audio.toggleMute());
}

function applySettingsPatch(patch) {
  Object.assign(settings, patch);
  saveSettings(settings);

  if (patch.quality) {
    renderer.applyQuality(settings.quality);
    detector.setQuality(settings.quality);
    if (mode !== 'lobby' && camera.active) {
      camera.start(camera.facingMode, settings.quality);
    }
  }
  if (patch.gunMode) {
    renderer.setGunMode(settings.gunMode);
  }
  if (patch.aiEnabled !== undefined) {
    detector.setEnabled(settings.aiEnabled);
  }
  if (patch.aiModel) {
    detector.setModel(settings.aiModel);
    ui.toast(`AI Model: ${patch.aiModel === 'lite2' ? 'Lite2 Accurate' : 'Lite0 Fast'}`);
  }
  if (patch.aiThreshold !== undefined) {
    detector.setThreshold(settings.aiThreshold);
  }
  if (patch.gyroSens !== undefined || patch.scopeGyroSens !== undefined || patch.reloadMode !== undefined) {
    motion.configure(settings);
  }
}

const ui = new UIController({
  onStartSolo: async () => {
    audio.unlock();
    mode = 'solo';
    myTeam = 'cyan';
    scoped = false;
    activeWeapon = 'ak47';
    solo.reset();
    ui.setScopeActive(false);
    ui.enterSolo();
    await startARVision();
  },
  onCreateRoom: async (payload) => {
    audio.unlock();
    ui.setBusy(true);
    const res = await network.createRoom(payload);
    ui.setBusy(false);
    if (!res?.ok) { ui.showError(res?.error || 'Could not create room.'); return; }
    await enterMultiplayerRoom(res);
    ui.toast(`Room ${res.code} created!`);
  },
  onJoinRoom: async (payload) => {
    audio.unlock();
    ui.setBusy(true);
    const res = await network.joinRoom(payload);
    ui.setBusy(false);
    if (!res?.ok) { ui.showError(res?.error || 'Could not join room.'); return; }
    await enterMultiplayerRoom(res);
  },
  onLeave: () => {
    firing = false;
    scoped = false;
    camera.setZoom(1);
    motion.setScoped(false);
    motion.disable();
    if (mode === 'mp') network.leaveRoom();
    mode = 'lobby';
    myId = null;
    latestMpState = null;
    selectedEnemyId = null;
    detector.setHoloEnabled(false);
    ui.setHoloActive(false);
    hudLayout.setEditMode(false);
    camera.stop();
    ui.leaveToLobby();
  },
  onSwitchTeam: async () => {
    const res = await network.switchTeam();
    if (res?.ok) { myTeam = res.team; ui.toast(`Team ${myTeam === 'cyan' ? 'Cyan' : 'Magenta'}`); }
  },
  onAddBot: async () => {
    const res = await network.addBot();
    ui.toast(res?.ok ? 'Bot added!' : (res?.error || 'Full'), { error: !res?.ok });
  },
  onClearBots: async () => { await network.clearBots(); ui.toast('Bots cleared.'); },
  onResetSolo: () => { solo.reset(); ui.toast('Score reset.'); },
  onRematch: () => network.rematch(),
  onToggleMute: toggleMute,
  onFlipCamera: async () => {
    audio.unlock();
    const res = await camera.flip();
    if (res.ok) ui.hideCameraError();
    else ui.showCameraError(res.error);
  },
  onRetryCamera: async () => {
    audio.unlock();
    const res = await camera.start(camera.facingMode, settings.quality);
    if (res.ok) { ui.hideCameraError(); if (settings.aiEnabled) detector.load(); }
    else ui.showCameraError(res.error);
  },
  onToggleHolo: () => {
    const next = !detector.holoEnabled;
    detector.setHoloEnabled(next);
    ui.setHoloActive(next);
  },
  onEnableHoloFallback: () => {
    detector.setHoloEnabled(true);
    ui.setHoloActive(true);
    ui.hideCameraError();
  },
  onSelectWeapon: (wid) => {
    audio.unlock();
    if (!WEAPONS[wid]) return;
    activeWeapon = wid;
    audio.playSwitch();
    if (mode === 'solo') solo.switchWeapon(wid);
    else if (mode === 'mp') network.switchWeapon(wid);
  },
  onToggleScope: () => {
    scoped = !scoped;
    motion.setScoped(scoped);
    camera.setZoom(scoped ? 1.8 : 1.0);
    ui.setScopeActive(scoped);
    audio.playSwitch();
  },
  onReload: () => triggerReload({ fromMotion: false }),
  onShieldBoost: async () => {
    audio.unlock();
    if (mode === 'solo') {
      if (solo.shieldBoost(Date.now())) { audio.playShieldBoost(); vibrate(22); ui.toast('Shield +35!'); }
      else ui.toast('Shield full / recharging');
    } else if (mode === 'mp') {
      const res = await network.shieldBoost();
      if (res?.ok) { audio.playShieldBoost(); vibrate(22); ui.toast('Shield +35!'); }
      else if (res?.error) ui.toast(res.error);
    }
  },
  onFireChange: (isDown) => {
    audio.unlock();
    firing = isDown;
    if (isDown) tryFire();
  },
  onSelectEnemy: (tid) => { selectedEnemyId = tid; },
  onRetryAI: () => {
    detector.enabled = true;
    settings.aiEnabled = true;
    saveSettings(settings);
    detector.retry();
    ui.toast('Retrying AI detection...');
  },
  onCustomizeHud: () => hudLayout.setEditMode(true),
  onFetchLeaderboard: async () => { ui.renderLeaderboard(await network.fetchLeaderboard()); },
  getSettings: () => ({ ...settings, serverUrl: getEffectiveServerUrl() }),
  onSettingChange: (patch) => applySettingsPatch(patch),
  onSaveServerUrl: (url) => {
    const prev = getEffectiveServerUrl();
    const saved = saveServerUrl(url);
    const next = saved || getEffectiveServerUrl();
    if (next !== prev) connectBackend(next);
    ui.toast('Settings saved!');
  },
});

ui.setMuted(audio.isMuted());

const network = new NetworkClient({
  onConnection: async (ok, note) => {
    ui.setConnection(ok, note);
    if (ok) {
      const h = await network.fetchHealth();
      ui.setDbStatus(h?.firestore || null);
    } else ui.setDbStatus(null);
  },
  onPing: (ms) => ui.setPing(ms),
  onState: (state) => {
    latestMpState = state;
    if (mode === 'mp') {
      const me = state.players?.find((p) => p.id === myId);
      if (me) { myTeam = me.team; activeWeapon = me.weapon; }
      ui.updateMultiplayerState(state);
    }
  },
  onHit: (d) => {
    if (mode === 'mp' && d.targetId === myId) {
      audio.playDamageTaken();
      renderer.triggerDamageFlash();
      vibrate([25, 25]);
    }
  },
  onKill: (d) => { if (mode === 'mp') ui.pushKillFeed(d.entry); },
  onMatchEnd: (d) => { if (mode === 'mp') { audio.playMatchEnd(d.winner === myTeam); ui.showMatchEnd(d); } },
  onMatchReset: (s) => { if (mode === 'mp') { latestMpState = s; ui.hideMatchEnd(); ui.updateMultiplayerState(s); } },
});

function connectBackend(url) {
  if (!url) { ui.setConnection(false); ui.setDbStatus(null); return; }
  network.connect(url);
}
connectBackend(getEffectiveServerUrl());

async function enterMultiplayerRoom(res) {
  mode = 'mp';
  myId = res.playerId;
  myTeam = res.team;
  latestMpState = res.state;
  activeWeapon = 'ak47';
  scoped = false;
  ui.setDbStatus(res.firestore);
  ui.enterMultiplayer({ code: res.code, playerId: res.playerId, team: res.team, state: res.state });
  await startARVision();
}

async function startARVision() {
  // Ask mobile browsers to rotate into landscape (Capacitor APK is locked to sensorLandscape!)
  try {
    if (screen.orientation && typeof screen.orientation.lock === 'function') {
      screen.orientation.lock('landscape').catch(() => {});
    }
  } catch { /* ignore */ }
  ui.updateRotatePrompt();

  motion.enable();
  const res = await camera.start('environment', settings.quality);
  if (res.ok) ui.hideCameraError();
  else ui.showCameraError(res.error);

  if (settings.aiEnabled) detector.load();
  else ui.setAiStatus('AI: OFF (MAX FPS)');
}

// Live FPS & Failure Diagnostics updater (runs cleanly once per second, zero lag!)
let fpsFrames = 0;
let fpsLastAt = performance.now();
let currentFps = 0;
setInterval(() => {
  const d = detector.getDiagnostics();
  const errTail = d.lastError ? ` | Err: ${d.lastError.slice(0, 26)}` : '';
  ui.setDiagnostics(
    `FPS:${currentFps} | AI:${d.aiState}(${d.avgMs}ms/${d.failures}f) | Cam:${camera.status} | Gyro:${motion.active ? 'OK' : 'OFF'}${errTail}`
  );
}, 1000);

function triggerReload({ fromMotion = false } = {}) {
  if (mode === 'lobby') return;
  audio.unlock();
  const spec = WEAPONS[activeWeapon];
  if (!spec) return;

  if (mode === 'solo') {
    if (solo.startReload(Date.now())) {
      audio.playReload(activeWeapon);
      vibrate([18, 25, 18]);
      if (fromMotion) ui.toast(`Reloading ${spec.shortName}!`);
    }
  } else if (mode === 'mp' && latestMpState) {
    const me = latestMpState.players?.find((p) => p.id === myId);
    if (!me || !me.alive || me.reloadLeftMs > 0) return;
    if ((me.ammo?.[activeWeapon] ?? spec.magSize) >= spec.magSize) return;
    network.reload();
    audio.playReload(activeWeapon);
    vibrate([18, 25, 18]);
    if (fromMotion) ui.toast(`Reloading ${spec.shortName}!`);
  }
}

function computeHitsAtReticle(weaponId) {
  const { x: rx, y: ry } = renderer.getReticle();
  const spec = WEAPONS[weaponId];
  const pad = weaponId === 'scatter' ? 38 : 14;
  const now = Date.now();
  const hits = [];

  for (const t of currentTargets) {
    if (mode === 'solo') {
      const v = solo.targetVitals.get(t.id);
      if (v && v.downUntil > now) continue;
    }
    if (rx >= t.x - pad && rx <= t.x + t.w + pad && ry >= t.y - pad && ry <= t.y + t.h + pad) {
      const hitZone = ry <= t.y + t.headH ? 'head' : 'body';
      const pelletsHit = spec.pellets > 1 ? Math.max(2, Math.min(5, Math.round(5 - Math.max(0, t.distM - 1.5) * 0.55))) : 1;
      hits.push({ targetId: t.id, label: t.label, x: rx, y: ry, hitZone, pelletsHit });
      if (!spec.pierce) break;
    }
  }
  return hits;
}

async function tryFire() {
  if (mode === 'lobby' || editingHud) return;
  const now = Date.now();
  const spec = WEAPONS[activeWeapon];
  if (!spec || now - lastShotAt < spec.fireRateMs) return;
  const { x: rx, y: ry } = renderer.getReticle();

  if (mode === 'solo') {
    const ws = solo.weaponState[activeWeapon];
    if (ws.reloading) return;
    if (ws.ammo <= 0) { audio.playEmpty(); solo.startReload(now); return; }
    lastShotAt = now;
    const res = solo.fire(computeHitsAtReticle(activeWeapon), now);
    if (!res.ok) return;

    audio.playShot(activeWeapon);
    renderer.triggerShotFX(activeWeapon, myTeam, rx, ry, res.results.length);
    vibrate(activeWeapon === 'railgun' ? 36 : activeWeapon === 'scatter' ? 24 : 10);
    for (const r of res.results) {
      renderer.flashTarget(r.targetId);
      renderer.triggerHitFX(r.x, r.y, {
        headshot: r.hitZone === 'head', shield: r.shieldHit, kill: r.killed, damage: r.damage,
        label: r.killed ? (r.hitZone === 'head' ? 'HEAD KO!' : 'KO!') : '',
      });
      audio.playHit({ headshot: r.hitZone === 'head', shield: r.shieldHit, kill: r.killed });
      if (r.killed && r.feedEntry) { vibrate([22, 30, 42]); ui.pushKillFeed(r.feedEntry); }
    }
    ui.updateSoloHUD(solo.getHudSnapshot(now));
    return;
  }

  if (shotInFlight || !latestMpState) return;
  const me = latestMpState.players?.find((p) => p.id === myId);
  if (!me || !me.alive || me.reloadLeftMs > 0) return;

  lastShotAt = now;
  const detectedHits = computeHitsAtReticle(activeWeapon);
  const payloadHits = detectedHits.map((h) => ({ targetId: selectedEnemyId || undefined, hitZone: h.hitZone, pelletsHit: h.pelletsHit }));

  audio.playShot(activeWeapon);
  renderer.triggerShotFX(activeWeapon, myTeam, rx, ry, payloadHits.length);
  vibrate(activeWeapon === 'railgun' ? 36 : activeWeapon === 'scatter' ? 24 : 10);

  shotInFlight = true;
  const ack = await network.shoot({ weapon: activeWeapon, hits: payloadHits });
  shotInFlight = false;
  if (ack?.ok && Array.isArray(ack.results)) {
    for (let i = 0; i < ack.results.length; i++) {
      const r = ack.results[i];
      const d = detectedHits[i];
      if (d) renderer.flashTarget(d.targetId);
      renderer.triggerHitFX(d ? d.x : rx, d ? d.y : ry, {
        headshot: r.hitZone === 'head', shield: r.shieldHit, kill: r.killed, damage: r.damage,
        label: r.blocked ? 'SHIELD' : r.killed ? `KO ${r.targetName}!` : '',
      });
      if (!r.blocked) {
        audio.playHit({ headshot: r.hitZone === 'head', shield: r.shieldHit, kill: r.killed });
        if (r.killed) vibrate([22, 30, 42]);
      }
    }
  }
}

// Smooth touch-drag aim on camera view + tap-on-AK-47 to reload!
canvasEl.addEventListener('pointerdown', (e) => {
  if (mode === 'lobby' || editingHud) return;
  audio.unlock();
  dragPointer = { id: e.pointerId, x: e.clientX, y: e.clientY, startX: e.clientX, startY: e.clientY, moved: false };
});
canvasEl.addEventListener('pointermove', (e) => {
  if (!dragPointer || e.pointerId !== dragPointer.id || mode === 'lobby' || editingHud) return;
  const dx = e.clientX - dragPointer.x;
  const dy = e.clientY - dragPointer.y;
  dragPointer.x = e.clientX;
  dragPointer.y = e.clientY;
  if (Math.hypot(e.clientX - dragPointer.startX, e.clientY - dragPointer.startY) > 6) {
    dragPointer.moved = true;
  }
  motion.addTouchDrag(dx, dy, renderer.width, renderer.height, scoped);
});
canvasEl.addEventListener('pointerup', (e) => {
  if (!dragPointer || e.pointerId !== dragPointer.id) return;
  const wasTap = !dragPointer.moved;
  dragPointer = null;
  if (wasTap && mode !== 'lobby' && !editingHud) {
    if (renderer.isPointOnWeapon(e.clientX, e.clientY)) triggerReload();
    else tryFire();
  }
});

// Desktop hotkeys
window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.code === 'KeyM') { toggleMute(); return; }
  if (mode === 'lobby') return;
  if (e.code === 'Digit1') ui.cb.onSelectWeapon(WEAPON_ORDER[0]);
  else if (e.code === 'Digit2') ui.cb.onSelectWeapon(WEAPON_ORDER[1]);
  else if (e.code === 'Digit3') ui.cb.onSelectWeapon(WEAPON_ORDER[2]);
  else if (e.code === 'Digit4') ui.cb.onSelectWeapon(WEAPON_ORDER[3]);
  else if (e.code === 'Digit5') ui.cb.onSelectWeapon(WEAPON_ORDER[4]);
  else if (e.code === 'KeyR') triggerReload();
  else if (e.code === 'KeyQ') ui.cb.onToggleScope();
  else if (e.code === 'Space') { e.preventDefault(); firing = true; tryFire(); }
});
window.addEventListener('keyup', (e) => { if (e.code === 'Space') firing = false; });

// Main lean 60 FPS loop (dirty-checked UI, zero GC churn!)
let lastFrameMs = performance.now();
function loop(nowMs) {
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  const timeSec = nowMs * 0.001;
  fpsFrames += 1;
  if (nowMs - fpsLastAt >= 1000) {
    currentFps = Math.round((fpsFrames * 1000) / (nowMs - fpsLastAt));
    fpsFrames = 0;
    fpsLastAt = nowMs;
  }

  if (mode !== 'lobby') {
    const mSample = motion.sample(dt, scoped);
    currentTargets = detector.update(videoEl, renderer.width, renderer.height, camera.isMirrored, camera.zoom, nowMs, dt);

    const { x: rx, y: ry } = renderer.getReticle();
    lockedTarget = null;
    lockedZone = null;
    for (const t of currentTargets) {
      if (mode === 'solo') {
        const v = solo.targetVitals.get(t.id);
        if (v && v.downUntil > Date.now()) continue;
      }
      if (rx >= t.x - 14 && rx <= t.x + t.w + 14 && ry >= t.y - 14 && ry <= t.y + t.h + 14) {
        lockedTarget = t;
        lockedZone = ry <= t.y + t.headH ? 'head' : 'body';
        break;
      }
    }

    if (firing && !editingHud && WEAPONS[activeWeapon]?.auto) tryFire();

    let reloadFrac = 0;
    let isReloading = false;
    if (mode === 'solo') {
      const now = Date.now();
      solo.tick(now);
      const snap = solo.getHudSnapshot(now);
      ui.updateSoloHUD(snap);
      if (snap.reloadLeftMs > 0) {
        isReloading = true;
        reloadFrac = 1 - snap.reloadLeftMs / WEAPONS[activeWeapon].reloadMs;
      }
    } else if (latestMpState) {
      const me = latestMpState.players?.find((p) => p.id === myId);
      if (me && me.reloadLeftMs > 0) {
        isReloading = true;
        reloadFrac = 1 - me.reloadLeftMs / WEAPONS[activeWeapon].reloadMs;
      }
    }

    renderer.render({
      targets: currentTargets,
      lockedTarget,
      lockedZone,
      vitalsMap: mode === 'solo' ? solo.targetVitals : null,
      weapon: activeWeapon,
      team: myTeam,
      reloadFrac,
      reloading: isReloading,
      scoped,
      motion: mSample,
      isPlaying: true,
      cameraActive: camera.active,
      timeSec,
      dt,
    });
  } else {
    renderer.render({ targets: [], isPlaying: false, cameraActive: false, timeSec, dt });
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
