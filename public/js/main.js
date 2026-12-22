// Entry point orchestrating Live Back Camera, MediaPipe Person Detection,
// AR Neon HUD Renderer, Solo AR Practice, Socket.io Multiplayer, Firestore Leaderboard, and Audio.

import { SoundEngine } from './audio.js';
import { CameraController, vibrate } from './camera.js';
import {
  WEAPONS,
  WEAPON_ORDER,
  getEffectiveServerUrl,
  saveServerUrl,
} from './config.js';
import { PersonDetector } from './detector.js';
import { MotionReloadController } from './motion.js';
import { NetworkClient } from './network.js';
import { ARRenderer } from './renderer.js';
import { SoloEngine } from './solo.js';
import { UIController } from './ui.js';

const videoEl = document.getElementById('cameraVideo');
const canvasEl = document.getElementById('arCanvas');

const audio = new SoundEngine();
const camera = new CameraController(videoEl);
const renderer = new ARRenderer(canvasEl);
const solo = new SoloEngine();

let mode = 'lobby'; // 'lobby' | 'solo' | 'mp'
let myId = null;
let myTeam = 'cyan';
let selectedEnemyId = null;
let latestMpState = null;
let currentTargets = [];
let lockedTarget = null;
let lockedZone = null;
let firing = false;
let shotInFlight = false;
let lastShotAt = 0;
let activeWeapon = 'ak47';

const motionReload = new MotionReloadController({
  onReloadGesture: () => {
    if (mode !== 'lobby') {
      triggerReload({ fromMotion: true });
    }
  },
});

const detector = new PersonDetector({
  onStatus: (text) => ui.setAiStatus(text),
});

function toggleMute() {
  audio.unlock();
  ui.setMuted(audio.toggleMute());
}

const ui = new UIController({
  onStartSolo: async () => {
    audio.unlock();
    mode = 'solo';
    myTeam = 'cyan';
    activeWeapon = solo.weapon;
    solo.reset();
    ui.enterSolo();
    await startARVision();
  },
  onCreateRoom: async (payload) => {
    audio.unlock();
    ui.setBusy(true);
    const res = await network.createRoom(payload);
    ui.setBusy(false);
    if (!res?.ok) {
      ui.showError(res?.error || 'Failed to create room.');
      return;
    }
    await enterMultiplayerRoom(res);
    ui.toast(`Room ${res.code} created — share code with friends!`);
  },
  onJoinRoom: async (payload) => {
    audio.unlock();
    ui.setBusy(true);
    const res = await network.joinRoom(payload);
    ui.setBusy(false);
    if (!res?.ok) {
      ui.showError(res?.error || 'Failed to join room.');
      return;
    }
    await enterMultiplayerRoom(res);
  },
  onLeave: () => {
    firing = false;
    if (mode === 'mp') network.leaveRoom();
    mode = 'lobby';
    myId = null;
    latestMpState = null;
    selectedEnemyId = null;
    detector.setHoloEnabled(false);
    ui.setHoloActive(false);
    motionReload.disable();
    camera.stop();
    ui.leaveToLobby();
  },
  onSwitchTeam: async () => {
    const res = await network.switchTeam();
    if (res?.ok) {
      myTeam = res.team;
      ui.setTeamTheme(myTeam);
      ui.toast(`Switched to Team ${myTeam === 'cyan' ? 'Cyan' : 'Magenta'}`);
    }
  },
  onAddBot: async () => {
    const res = await network.addBot();
    if (!res?.ok) ui.toast(res?.error || 'Could not add bot', { error: true });
    else ui.toast('AI pilot added!');
  },
  onClearBots: async () => {
    const res = await network.clearBots();
    if (res?.ok) ui.toast('AI pilots cleared.');
  },
  onResetSolo: () => {
    solo.reset();
    ui.toast('Solo AR stats reset.');
  },
  onRematch: () => network.rematch(),
  onToggleMute: toggleMute,
  onFlipCamera: async () => {
    audio.unlock();
    const res = await camera.flip();
    if (res.ok) {
      ui.hideCameraError();
      ui.toast(res.facingMode === 'environment' ? 'Back Camera' : 'Front Camera');
    } else {
      ui.showCameraError(res.error);
    }
  },
  onRetryCamera: async () => {
    audio.unlock();
    const res = await camera.start();
    if (res.ok) {
      ui.hideCameraError();
      detector.load();
    } else {
      ui.showCameraError(res.error);
    }
  },
  onToggleHolo: () => {
    const next = !detector.holoEnabled;
    detector.setHoloEnabled(next);
    ui.setHoloActive(next);
    ui.toast(next ? 'Holo test targets ON' : 'Holo test targets OFF');
  },
  onEnableHoloFallback: () => {
    detector.setHoloEnabled(true);
    ui.setHoloActive(true);
    ui.hideCameraError();
    ui.toast('Holo test targets enabled!');
  },
  onSelectWeapon: (wid) => {
    audio.unlock();
    if (!WEAPONS[wid]) return;
    activeWeapon = wid;
    audio.playSwitch();
    if (mode === 'solo') solo.switchWeapon(wid);
    else if (mode === 'mp') network.switchWeapon(wid);
  },
  onReload: () => triggerReload({ fromMotion: false }),
  onShieldBoost: async () => {
    audio.unlock();
    if (mode === 'solo') {
      if (solo.shieldBoost(Date.now())) {
        audio.playShieldBoost();
        vibrate(25);
        ui.toast('Shield +35!');
      } else {
        ui.toast('Shield recharging or full.');
      }
    } else if (mode === 'mp') {
      const res = await network.shieldBoost();
      if (res?.ok) {
        audio.playShieldBoost();
        vibrate(25);
        ui.toast('Shield +35!');
      } else if (res?.error) {
        ui.toast(res.error);
      }
    }
  },
  onFireChange: (isDown) => {
    audio.unlock();
    firing = isDown;
    if (isDown) tryFire();
  },
  onSelectEnemy: (tid) => {
    selectedEnemyId = tid;
  },
  onFetchLeaderboard: async () => {
    const data = await network.fetchLeaderboard();
    ui.renderLeaderboard(data);
  },
  getServerUrl: () => getEffectiveServerUrl(),
  onSaveServerUrl: (url) => {
    const saved = saveServerUrl(url);
    connectBackend(saved || getEffectiveServerUrl());
    ui.toast(saved ? 'Connecting to custom server...' : 'Reset to default server.');
  },
});

ui.setMuted(audio.isMuted());

const network = new NetworkClient({
  onConnection: async (connected, note) => {
    ui.setConnection(connected, note);
    if (connected) {
      const health = await network.fetchHealth();
      ui.setDbStatus(health?.firestore || null);
    } else {
      ui.setDbStatus(null);
    }
  },
  onPing: (ms) => ui.setPing(ms),
  onState: (state) => {
    latestMpState = state;
    if (mode === 'mp') {
      const me = state.players?.find((p) => p.id === myId);
      if (me) {
        myTeam = me.team;
        activeWeapon = me.weapon;
      }
      ui.updateMultiplayerState(state);
    }
  },
  onHit: (data) => {
    if (mode !== 'mp') return;
    if (data.targetId === myId) {
      audio.playDamageTaken();
      renderer.triggerDamageFlash();
      vibrate([30, 30, 40]);
    }
  },
  onKill: (data) => {
    if (mode !== 'mp') return;
    ui.pushKillFeed(data.entry);
  },
  onMatchEnd: (data) => {
    if (mode !== 'mp') return;
    audio.playMatchEnd(data.winner === myTeam);
    ui.showMatchEnd(data);
  },
  onMatchReset: (state) => {
    if (mode !== 'mp') return;
    latestMpState = state;
    ui.hideMatchEnd();
    ui.updateMultiplayerState(state);
    ui.toast('New match started!');
  },
});

function connectBackend(url) {
  if (!url) {
    ui.setConnection(false, 'Set Server URL for Multiplayer (Solo AR ready!)');
    ui.setDbStatus(null);
    return;
  }
  network.connect(url);
}

connectBackend(getEffectiveServerUrl());

async function enterMultiplayerRoom(res) {
  mode = 'mp';
  myId = res.playerId;
  myTeam = res.team;
  latestMpState = res.state;
  activeWeapon = 'ak47';
  ui.setDbStatus(res.firestore);
  ui.enterMultiplayer({
    code: res.code,
    playerId: res.playerId,
    team: res.team,
    state: res.state,
  });
  await startARVision();
}

async function startARVision() {
  motionReload.enable();
  const camRes = await camera.start('environment');
  if (camRes.ok) {
    ui.hideCameraError();
  } else {
    ui.showCameraError(camRes.error);
  }
  detector.load();
}

function triggerReload({ fromMotion = false } = {}) {
  if (mode === 'lobby') return;
  audio.unlock();
  const spec = WEAPONS[activeWeapon];
  if (!spec) return;

  if (mode === 'solo') {
    const started = solo.startReload(Date.now());
    if (started) {
      audio.playReload(activeWeapon);
      vibrate([20, 30, 20]);
      if (fromMotion) ui.toast(`Reloading ${spec.shortName}!`);
    }
  } else if (mode === 'mp' && latestMpState) {
    const me = latestMpState.players?.find((p) => p.id === myId);
    if (!me || !me.alive || me.reloadLeftMs > 0) return;
    if ((me.ammo?.[activeWeapon] ?? spec.magSize) >= spec.magSize) return;
    network.reload();
    audio.playReload(activeWeapon);
    vibrate([20, 30, 20]);
    if (fromMotion) ui.toast(`Reloading ${spec.shortName}!`);
  }
}

// Compute which detected person(s) sit under the AR crosshair reticle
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

    const inside =
      rx >= t.x - pad &&
      rx <= t.x + t.w + pad &&
      ry >= t.y - pad &&
      ry <= t.y + t.h + pad;

    if (!inside) continue;

    const hitZone = ry <= t.y + t.headH ? 'head' : 'body';
    let pelletsHit = 1;
    if (spec.pellets > 1) {
      // Closer targets absorb more scatter pellets!
      pelletsHit = Math.max(2, Math.min(5, Math.round(5 - Math.max(0, t.distM - 1.5) * 0.55)));
    }
    hits.push({
      targetId: t.id,
      label: t.label,
      x: rx,
      y: ry,
      hitZone,
      pelletsHit,
    });

    if (!spec.pierce) break;
  }

  return hits;
}

async function tryFire() {
  if (mode === 'lobby') return;
  const now = Date.now();
  const spec = WEAPONS[activeWeapon];
  if (!spec || now - lastShotAt < spec.fireRateMs) return;

  const { x: rx, y: ry } = renderer.getReticle();

  if (mode === 'solo') {
    const ws = solo.weaponState[activeWeapon];
    if (ws.reloading) return;
    if (ws.ammo <= 0) {
      audio.playEmpty();
      solo.startReload(now);
      return;
    }
    lastShotAt = now;
    const hitList = computeHitsAtReticle(activeWeapon);
    const res = solo.fire(hitList, now);
    if (!res.ok) return;

    audio.playShot(activeWeapon);
    renderer.triggerShotFX(activeWeapon, myTeam, rx, ry, res.results.length);
    vibrate(activeWeapon === 'railgun' ? 40 : activeWeapon === 'scatter' ? 28 : 12);

    for (const r of res.results) {
      renderer.flashTarget(r.targetId);
      renderer.triggerHitFX(r.x, r.y, {
        headshot: r.hitZone === 'head',
        shield: r.shieldHit,
        kill: r.killed,
        damage: r.damage,
        label: r.killed ? (r.hitZone === 'head' ? 'HEADSHOT KO!' : 'ELIMINATED!') : '',
      });
      audio.playHit({ headshot: r.hitZone === 'head', shield: r.shieldHit, kill: r.killed });
      if (r.killed) {
        vibrate([25, 35, 50]);
        if (r.feedEntry) ui.pushKillFeed(r.feedEntry);
      }
    }
    ui.updateSoloHUD(solo.getHudSnapshot(now));
    return;
  }

  // Online Multiplayer mode
  if (shotInFlight || !latestMpState) return;
  const me = latestMpState.players?.find((p) => p.id === myId);
  if (!me || !me.alive || me.reloadLeftMs > 0) return;

  lastShotAt = now;
  const detectedHits = computeHitsAtReticle(activeWeapon);
  const payloadHits = detectedHits.map((h) => ({
    targetId: selectedEnemyId || undefined,
    hitZone: h.hitZone,
    pelletsHit: h.pelletsHit,
  }));

  audio.playShot(activeWeapon);
  renderer.triggerShotFX(activeWeapon, myTeam, rx, ry, payloadHits.length);
  vibrate(activeWeapon === 'railgun' ? 40 : activeWeapon === 'scatter' ? 28 : 12);

  shotInFlight = true;
  const ack = await network.shoot({ weapon: activeWeapon, hits: payloadHits });
  shotInFlight = false;

  if (ack?.ok && Array.isArray(ack.results)) {
    for (let i = 0; i < ack.results.length; i++) {
      const r = ack.results[i];
      const d = detectedHits[i];
      if (d) renderer.flashTarget(d.targetId);
      renderer.triggerHitFX(d ? d.x : rx, d ? d.y : ry, {
        headshot: r.hitZone === 'head',
        shield: r.shieldHit,
        kill: r.killed,
        damage: r.damage,
        label: r.blocked ? 'SHIELDED' : r.killed ? `KO ${r.targetName}!` : '',
      });
      if (!r.blocked) {
        audio.playHit({ headshot: r.hitZone === 'head', shield: r.shieldHit, kill: r.killed });
        if (r.killed) vibrate([25, 35, 50]);
      }
    }
  }
}

// Desktop convenience hotkeys (1-4 switch weapons, R reload, Space fire, M mute)
window.addEventListener('keydown', (e) => {
  const tag = e.target && e.target.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA') return;
  if (e.code === 'KeyM') {
    toggleMute();
    return;
  }
  if (mode === 'lobby') return;
  if (e.code === 'Digit1') ui.cb.onSelectWeapon(WEAPON_ORDER[0]);
  else if (e.code === 'Digit2') ui.cb.onSelectWeapon(WEAPON_ORDER[1]);
  else if (e.code === 'Digit3') ui.cb.onSelectWeapon(WEAPON_ORDER[2]);
  else if (e.code === 'Digit4') ui.cb.onSelectWeapon(WEAPON_ORDER[3]);
  else if (e.code === 'Digit5') ui.cb.onSelectWeapon(WEAPON_ORDER[4]);
  else if (e.code === 'KeyR') triggerReload();
  else if (e.code === 'Space') {
    e.preventDefault();
    firing = true;
    tryFire();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Space') firing = false;
});

// Tapping directly on the AK-47 gun/magazine reloads it; tapping the upper camera shoots!
canvasEl.addEventListener('pointerdown', (e) => {
  if (mode === 'lobby') return;
  audio.unlock();
  if (renderer.isPointOnWeapon(e.clientX, e.clientY)) {
    triggerReload();
    return;
  }
  firing = true;
  tryFire();
});
window.addEventListener('pointerup', () => {
  firing = false;
});

// Main 60 FPS animation loop
let lastFrameMs = performance.now();
function loop(nowMs) {
  const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastFrameMs) / 1000));
  lastFrameMs = nowMs;
  const timeSec = nowMs * 0.001;

  if (mode !== 'lobby') {
    currentTargets = detector.update(
      videoEl,
      renderer.width,
      renderer.height,
      camera.isMirrored,
      nowMs,
      dt
    );

    // Determine which detected person is currently locked by the center reticle
    const { x: rx, y: ry } = renderer.getReticle();
    lockedTarget = null;
    lockedZone = null;
    const lockPad = 14;
    for (const t of currentTargets) {
      if (mode === 'solo') {
        const v = solo.targetVitals.get(t.id);
        if (v && v.downUntil > Date.now()) continue;
      }
      if (
        rx >= t.x - lockPad &&
        rx <= t.x + t.w + lockPad &&
        ry >= t.y - lockPad &&
        ry <= t.y + t.h + lockPad
      ) {
        lockedTarget = t;
        lockedZone = ry <= t.y + t.headH ? 'head' : 'body';
        break;
      }
    }

    if (firing && WEAPONS[activeWeapon]?.auto) {
      tryFire();
    }

    let reloadFrac = 0;
    let isReloading = false;
    if (mode === 'solo') {
      const snap = solo.getHudSnapshot(Date.now());
      solo.tick(Date.now());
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
      isPlaying: true,
      cameraActive: camera.active,
      timeSec,
      dt,
    });
  } else {
    renderer.render({
      targets: [],
      isPlaying: false,
      cameraActive: false,
      timeSec,
      dt,
    });
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
