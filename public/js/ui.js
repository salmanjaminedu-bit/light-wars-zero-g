// Zero-thrash dirty-checked UI controller for Free Fire–style HUD,
// Settings (Quality / Android 7, Gun 3D/2D, AI Toggle, Gyro Sensitivity, Reload Sens, Server URL),
// Custom HUD editing entry, Scoreboard, Leaderboard, and Toasts.

import { NICK_KEY, WEAPONS } from './config.js';

const WEAPON_LABELS = {
  ak47: 'AK-47',
  pulse: 'PULSE',
  scatter: 'SCAT',
  railgun: 'RAIL',
  smg: 'SMG',
};

export class UIController {
  constructor(cb = {}) {
    this.cb = cb;
    this.selectedTeam = 'auto';
    this.selectedScoreLimit = 20;
    this.selectedEnemyId = null;
    this.mode = 'lobby';
    this.myId = null;
    this.hostId = null;
    this.roomCode = '';
    this.scoreLimit = 20;
    this.feedIds = new Set();

    // Dirty-check cache eliminates 60 Hz DOM layout thrashing on Android 7!
    this.lastHudKey = '';
    this.lastEnemiesKey = '';

    this.cacheDOM();
    this.restorePrefs();
    this.bindEvents();
  }

  cacheDOM() {
    const $ = (id) => document.getElementById(id);
    this.lobbyOverlay = $('lobbyOverlay');
    this.hud = $('hud');
    this.nicknameInput = $('nicknameInput');
    this.teamPicker = $('teamPicker');
    this.scorePicker = $('scorePicker');
    this.soloArBtn = $('soloArBtn');
    this.createRoomBtn = $('createRoomBtn');
    this.joinForm = $('joinForm');
    this.roomCodeInput = $('roomCodeInput');
    this.joinRoomBtn = $('joinRoomBtn');
    this.lobbyError = $('lobbyError');
    this.openLeaderboardBtn = $('openLeaderboardBtn');
    this.openSettingsBtn = $('openSettingsBtn');
    this.lobbyMuteBtn = $('lobbyMuteBtn');
    this.connStatus = $('connStatus');
    this.dbStatus = $('dbStatus');

    this.roomBadge = $('roomBadge');
    this.hudModeLabel = $('hudModeLabel');
    this.hudRoomCode = $('hudRoomCode');
    this.aiStatusChip = $('aiStatusChip');
    this.pingBadge = $('pingBadge');
    this.scoreCyan = $('scoreCyan');
    this.scoreMagenta = $('scoreMagenta');
    this.hudSettingsBtn = $('hudSettingsBtn');
    this.flipCamBtn = $('flipCamBtn');
    this.holoBtn = $('holoBtn');
    this.menuBtn = $('menuBtn');

    this.topReloadPill = $('topReloadPill');
    this.topReloadText = $('topReloadText');
    this.topReloadFill = $('topReloadFill');
    this.killFeed = $('killFeed');
    this.targetStrip = $('targetStrip');
    this.cameraErrorBanner = $('cameraErrorBanner');
    this.cameraErrorText = $('cameraErrorText');
    this.retryCamBtn = $('retryCamBtn');
    this.enableHoloFallbackBtn = $('enableHoloFallbackBtn');
    this.respawnBanner = $('respawnBanner');
    this.respawnSeconds = $('respawnSeconds');

    this.scopeBtn = $('scopeBtn');
    this.reloadBtn = $('reloadBtn');
    this.shieldBtn = $('shieldBtn');
    this.fireBtn = $('fireBtn');
    this.weaponBar = $('weaponBar');
    this.hpBar = $('hpBar');
    this.shieldBar = $('shieldBar');
    this.hpText = $('hpText');
    this.shieldText = $('shieldText');

    this.scoreboardModal = $('scoreboardModal');
    this.sbRoomCode = $('sbRoomCode');
    this.sbTitle = $('sbTitle');
    this.sbTeams = $('sbTeams');
    this.sbScoreCyan = $('sbScoreCyan');
    this.sbScoreMagenta = $('sbScoreMagenta');
    this.sbListCyan = $('sbListCyan');
    this.sbListMagenta = $('sbListMagenta');
    this.sbSoloSummary = $('sbSoloSummary');
    this.soloKillsVal = $('soloKillsVal');
    this.soloHeadshotsVal = $('soloHeadshotsVal');
    this.soloStreakVal = $('soloStreakVal');
    this.closeScoreboardBtn = $('closeScoreboardBtn');
    this.customizeHudBtn = $('customizeHudBtn');
    this.menuSettingsBtn = $('menuSettingsBtn');
    this.copyInviteBtn = $('copyInviteBtn');
    this.switchTeamBtn = $('switchTeamBtn');
    this.addBotBtn = $('addBotBtn');
    this.clearBotsBtn = $('clearBotsBtn');
    this.resetSoloBtn = $('resetSoloBtn');
    this.leaveBtn = $('leaveBtn');

    this.settingsModal = $('settingsModal');
    this.closeSettingsBtn = $('closeSettingsBtn');
    this.qualityPicker = $('qualityPicker');
    this.gunModePicker = $('gunModePicker');
    this.aiTogglePicker = $('aiTogglePicker');
    this.aiModelPicker = $('aiModelPicker');
    this.aiSensPicker = $('aiSensPicker');
    this.diagText = $('diagText');
    this.retryAiBtn = $('retryAiBtn');
    this.rotateOverlay = $('rotateOverlay');
    this.gyroSensSlider = $('gyroSensSlider');
    this.gyroSensVal = $('gyroSensVal');
    this.scopeSensSlider = $('scopeSensSlider');
    this.scopeSensVal = $('scopeSensVal');
    this.reloadSensPicker = $('reloadSensPicker');
    this.serverUrlInput = $('serverUrlInput');
    this.openHudEditFromSettingsBtn = $('openHudEditFromSettingsBtn');
    this.muteToggleSettingsBtn = $('muteToggleSettingsBtn');
    this.saveSettingsBtn = $('saveSettingsBtn');

    this.leaderboardModal = $('leaderboardModal');
    this.lbSourceTag = $('lbSourceTag');
    this.lbList = $('lbList');
    this.closeLeaderboardBtn = $('closeLeaderboardBtn');
    this.refreshLbBtn = $('refreshLbBtn');

    this.matchEndOverlay = $('matchEndOverlay');
    this.matchEndTitle = $('matchEndTitle');
    this.meScoreCyan = $('meScoreCyan');
    this.meScoreMagenta = $('meScoreMagenta');
    this.meMvp = $('meMvp');
    this.rematchBtn = $('rematchBtn');
    this.rematchCountdown = $('rematchCountdown');
    this.meLeaveBtn = $('meLeaveBtn');
    this.toastStack = $('toastStack');

    this.weaponChips = Array.from(this.weaponBar.querySelectorAll('.w-chip'));
  }

  restorePrefs() {
    const nick = localStorage.getItem(NICK_KEY);
    if (nick) this.nicknameInput.value = nick;
    const code = new URLSearchParams(window.location.search).get('room');
    if (code) this.roomCodeInput.value = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
  }

  syncSettingsUI(s) {
    this.setSegActive(this.qualityPicker, 'quality', s.quality);
    this.setSegActive(this.gunModePicker, 'gunmode', s.gunMode);
    this.setSegActive(this.aiTogglePicker, 'ai', s.aiEnabled ? '1' : '0');
    this.setSegActive(this.aiModelPicker, 'aimodel', s.aiModel || 'lite0');
    this.setSegActive(this.aiSensPicker, 'aisens', Number(s.aiThreshold || 0.4).toFixed(2));
    this.setSegActive(this.reloadSensPicker, 'rsens', s.reloadMode);
    this.gyroSensSlider.value = String(Math.round(s.gyroSens * 10));
    this.gyroSensVal.textContent = `${s.gyroSens.toFixed(1)}x`;
    this.scopeSensSlider.value = String(Math.round(s.scopeGyroSens * 10));
    this.scopeSensVal.textContent = `${s.scopeGyroSens.toFixed(1)}x`;
    this.serverUrlInput.value = s.serverUrl || '';
    this.openHudEditFromSettingsBtn.classList.toggle('hidden', this.mode === 'lobby');
  }

  setSegActive(container, key, val) {
    if (!container) return;
    container.querySelectorAll('.seg-btn').forEach((b) => {
      b.classList.toggle('active', b.dataset[key] === String(val));
    });
  }

  bindEvents() {
    this.teamPicker.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-team]');
      if (!btn) return;
      this.selectedTeam = btn.dataset.team;
      this.setSegActive(this.teamPicker, 'team', this.selectedTeam);
    });
    this.scorePicker.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-score]');
      if (!btn) return;
      this.selectedScoreLimit = Number(btn.dataset.score);
      this.setSegActive(this.scorePicker, 'score', this.selectedScoreLimit);
    });
    this.roomCodeInput.addEventListener('input', () => {
      this.roomCodeInput.value = this.roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    });

    this.soloArBtn.addEventListener('click', () => { this.clearError(); this.cb.onStartSolo?.(); });
    this.createRoomBtn.addEventListener('click', () => {
      this.clearError();
      this.cb.onCreateRoom?.({ nickname: this.getNickname(), team: this.selectedTeam, scoreLimit: this.selectedScoreLimit });
    });
    this.joinForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = this.roomCodeInput.value.trim().toUpperCase();
      if (!code) { this.showError('Enter 5-char room code.'); return; }
      this.clearError();
      this.cb.onJoinRoom?.({ nickname: this.getNickname(), code, team: this.selectedTeam });
    });

    const openSettings = () => {
      this.setScoreboardOpen(false);
      this.syncSettingsUI(this.cb.getSettings?.() || {});
      this.settingsModal.classList.remove('hidden');
    };
    this.openSettingsBtn.addEventListener('click', openSettings);
    this.hudSettingsBtn.addEventListener('click', openSettings);
    this.menuSettingsBtn.addEventListener('click', openSettings);
    this.closeSettingsBtn.addEventListener('click', () => this.settingsModal.classList.add('hidden'));

    this.qualityPicker.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-quality]');
      if (b) { this.setSegActive(this.qualityPicker, 'quality', b.dataset.quality); this.cb.onSettingChange?.({ quality: b.dataset.quality }); }
    });
    this.gunModePicker.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-gunmode]');
      if (b) { this.setSegActive(this.gunModePicker, 'gunmode', b.dataset.gunmode); this.cb.onSettingChange?.({ gunMode: b.dataset.gunmode }); }
    });
    this.aiTogglePicker.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-ai]');
      if (b) { this.setSegActive(this.aiTogglePicker, 'ai', b.dataset.ai); this.cb.onSettingChange?.({ aiEnabled: b.dataset.ai === '1' }); }
    });
    this.aiModelPicker?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-aimodel]');
      if (b) { this.setSegActive(this.aiModelPicker, 'aimodel', b.dataset.aimodel); this.cb.onSettingChange?.({ aiModel: b.dataset.aimodel }); }
    });
    this.aiSensPicker?.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-aisens]');
      if (b) { this.setSegActive(this.aiSensPicker, 'aisens', b.dataset.aisens); this.cb.onSettingChange?.({ aiThreshold: Number(b.dataset.aisens) }); }
    });
    this.retryAiBtn?.addEventListener('click', () => this.cb.onRetryAI?.());
    this.reloadSensPicker.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-rsens]');
      if (b) { this.setSegActive(this.reloadSensPicker, 'rsens', b.dataset.rsens); this.cb.onSettingChange?.({ reloadMode: b.dataset.rsens }); }
    });
    this.gyroSensSlider.addEventListener('input', () => {
      const v = Number(this.gyroSensSlider.value) / 10;
      this.gyroSensVal.textContent = `${v.toFixed(1)}x`;
      this.cb.onSettingChange?.({ gyroSens: v });
    });
    this.scopeSensSlider.addEventListener('input', () => {
      const v = Number(this.scopeSensSlider.value) / 10;
      this.scopeSensVal.textContent = `${v.toFixed(1)}x`;
      this.cb.onSettingChange?.({ scopeGyroSens: v });
    });
    this.saveSettingsBtn.addEventListener('click', () => {
      this.cb.onSaveServerUrl?.(this.serverUrlInput.value.trim());
      this.settingsModal.classList.add('hidden');
    });

    this.muteToggleSettingsBtn.addEventListener('click', () => this.cb.onToggleMute?.());
    this.lobbyMuteBtn.addEventListener('click', () => this.cb.onToggleMute?.());
    this.flipCamBtn.addEventListener('click', () => this.cb.onFlipCamera?.());
    this.holoBtn.addEventListener('click', () => this.cb.onToggleHolo?.());
    this.retryCamBtn.addEventListener('click', () => this.cb.onRetryCamera?.());
    this.enableHoloFallbackBtn.addEventListener('click', () => this.cb.onEnableHoloFallback?.());

    const startHudEdit = () => {
      this.setScoreboardOpen(false);
      this.settingsModal.classList.add('hidden');
      this.cb.onCustomizeHud?.();
    };
    this.customizeHudBtn.addEventListener('click', startHudEdit);
    this.openHudEditFromSettingsBtn.addEventListener('click', startHudEdit);

    this.roomBadge.addEventListener('click', () => { if (this.mode === 'mp') this.copyInvite(); });
    this.menuBtn.addEventListener('click', () => this.setScoreboardOpen(true));
    this.closeScoreboardBtn.addEventListener('click', () => this.setScoreboardOpen(false));
    this.scoreboardModal.addEventListener('click', (e) => { if (e.target === this.scoreboardModal) this.setScoreboardOpen(false); });

    this.copyInviteBtn.addEventListener('click', () => this.copyInvite());
    this.switchTeamBtn.addEventListener('click', () => this.cb.onSwitchTeam?.());
    this.addBotBtn.addEventListener('click', () => this.cb.onAddBot?.());
    this.clearBotsBtn.addEventListener('click', () => this.cb.onClearBots?.());
    this.resetSoloBtn.addEventListener('click', () => this.cb.onResetSolo?.());
    this.leaveBtn.addEventListener('click', () => this.cb.onLeave?.());
    this.meLeaveBtn.addEventListener('click', () => this.cb.onLeave?.());
    this.rematchBtn.addEventListener('click', () => this.cb.onRematch?.());

    this.openLeaderboardBtn.addEventListener('click', () => {
      this.leaderboardModal.classList.remove('hidden');
      this.cb.onFetchLeaderboard?.();
    });
    this.refreshLbBtn.addEventListener('click', () => this.cb.onFetchLeaderboard?.());
    this.closeLeaderboardBtn.addEventListener('click', () => this.leaderboardModal.classList.add('hidden'));

    this.weaponBar.addEventListener('click', (e) => {
      if (document.body.classList.contains('hud-editing')) return;
      const btn = e.target.closest('button[data-weapon]');
      if (btn) this.cb.onSelectWeapon?.(btn.dataset.weapon);
    });

    const startFire = (e) => {
      if (document.body.classList.contains('hud-editing')) return;
      e.preventDefault();
      this.fireBtn.classList.add('pressed');
      this.cb.onFireChange?.(true);
    };
    const endFire = (e) => {
      if (e && document.body.classList.contains('hud-editing')) return;
      this.fireBtn.classList.remove('pressed');
      this.cb.onFireChange?.(false);
    };
    this.fireBtn.addEventListener('touchstart', startFire, { passive: false });
    this.fireBtn.addEventListener('touchend', endFire, { passive: false });
    this.fireBtn.addEventListener('touchcancel', endFire, { passive: false });
    this.fireBtn.addEventListener('mousedown', startFire);
    window.addEventListener('mouseup', () => endFire());

    this.scopeBtn.addEventListener('click', () => {
      if (!document.body.classList.contains('hud-editing')) this.cb.onToggleScope?.();
    });
    this.reloadBtn.addEventListener('click', () => {
      if (!document.body.classList.contains('hud-editing')) this.cb.onReload?.();
    });
    this.topReloadPill.addEventListener('click', () => this.cb.onReload?.());
    this.shieldBtn.addEventListener('click', () => {
      if (!document.body.classList.contains('hud-editing')) this.cb.onShieldBoost?.();
    });

    this.targetStrip.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-target-id]');
      if (!btn) return;
      const tid = btn.dataset.targetId;
      this.selectedEnemyId = this.selectedEnemyId === tid ? null : tid;
      this.cb.onSelectEnemy?.(this.selectedEnemyId);
      this.targetStrip.querySelectorAll('.target-chip').forEach((c) => {
        c.classList.toggle('selected', c.dataset.targetId === this.selectedEnemyId);
      });
    });
  }

  getNickname() {
    const v = this.nicknameInput.value.trim().slice(0, 16);
    if (v) localStorage.setItem(NICK_KEY, v);
    return v;
  }

  setBusy(b) { this.createRoomBtn.disabled = b; this.joinRoomBtn.disabled = b; }
  setConnection(ok, note = '') {
    this.connStatus.textContent = ok ? 'Server Online' : note || 'Offline (Solo ready)';
    this.connStatus.classList.toggle('online', ok);
    this.connStatus.classList.toggle('offline', !ok);
  }
  setDbStatus(fs) {
    this.dbStatus.textContent = !fs ? 'DB: Local Solo' : fs.enabled ? 'DB: Firestore LIVE' : 'DB: Memory Mode';
  }
  setDiagnostics(text) {
    if (this.diagText) this.diagText.textContent = text;
  }
  updateRotatePrompt() {
    if (!this.rotateOverlay) return;
    const isPortraitMobile = window.innerHeight > window.innerWidth && window.innerWidth < 720;
    this.rotateOverlay.classList.toggle('hidden', !(isPortraitMobile && this.mode !== 'lobby'));
  }
  setPing(ms) { this.pingBadge.textContent = `${ms}ms`; }
  setAiStatus(txt) { this.aiStatusChip.textContent = txt; }
  setHoloActive(a) { this.holoBtn.classList.toggle('active', a); }
  setScopeActive(a) { this.scopeBtn.classList.toggle('active', a); }
  setMuted(m) {
    const lbl = m ? 'SFX: OFF' : 'SFX: ON';
    this.lobbyMuteBtn.textContent = lbl;
    this.muteToggleSettingsBtn.textContent = lbl;
  }
  showCameraError(msg) { this.cameraErrorText.textContent = msg; this.cameraErrorBanner.classList.remove('hidden'); }
  hideCameraError() { this.cameraErrorBanner.classList.add('hidden'); }
  showError(msg) { this.lobbyError.textContent = msg; this.lobbyError.classList.remove('hidden'); }
  clearError() { this.lobbyError.textContent = ''; this.lobbyError.classList.add('hidden'); }

  enterSolo() {
    this.mode = 'solo';
    this.myId = null;
    this.roomCode = '';
    this.lastHudKey = '';
    this.feedIds.clear();
    this.killFeed.replaceChildren();
    this.lobbyOverlay.classList.add('hidden');
    this.matchEndOverlay.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.hudModeLabel.textContent = 'SOLO';
    this.hudRoomCode.textContent = 'AR';
    this.pingBadge.classList.add('hidden');
    this.targetStrip.classList.add('hidden');
    this.respawnBanner.classList.add('hidden');
    this.sbRoomCode.textContent = 'SOLO';
    this.sbTitle.textContent = 'MENU';
    this.sbTeams.classList.add('hidden');
    this.sbSoloSummary.classList.remove('hidden');
    document.querySelectorAll('.mp-only,.host-only').forEach((el) => el.classList.add('hidden'));
    document.querySelectorAll('.solo-only').forEach((el) => el.classList.remove('hidden'));
    this.setScoreboardOpen(false);
    this.updateRotatePrompt();
  }

  enterMultiplayer({ code, playerId, team, state }) {
    this.mode = 'mp';
    this.roomCode = code;
    this.myId = playerId;
    this.selectedEnemyId = null;
    this.lastHudKey = '';
    this.lastEnemiesKey = '';
    this.feedIds.clear();
    this.killFeed.replaceChildren();
    this.lobbyOverlay.classList.add('hidden');
    this.matchEndOverlay.classList.add('hidden');
    this.hud.classList.remove('hidden');
    this.hudModeLabel.textContent = 'ROOM';
    this.hudRoomCode.textContent = code;
    this.sbRoomCode.textContent = code;
    this.sbTitle.textContent = 'SCOREBOARD';
    this.pingBadge.classList.remove('hidden');
    this.targetStrip.classList.remove('hidden');
    this.sbTeams.classList.remove('hidden');
    this.sbSoloSummary.classList.add('hidden');
    document.querySelectorAll('.mp-only').forEach((el) => el.classList.remove('hidden'));
    document.querySelectorAll('.solo-only').forEach((el) => el.classList.add('hidden'));
    this.setScopeActive(false);
    this.setScoreboardOpen(false);
    this.updateMultiplayerState(state);
    this.updateRotatePrompt();
  }

  leaveToLobby() {
    this.mode = 'lobby';
    this.myId = null;
    this.roomCode = '';
    this.hud.classList.add('hidden');
    this.scoreboardModal.classList.add('hidden');
    this.matchEndOverlay.classList.add('hidden');
    this.respawnBanner.classList.add('hidden');
    this.cameraErrorBanner.classList.add('hidden');
    this.lobbyOverlay.classList.remove('hidden');
    this.setScopeActive(false);
    this.updateRotatePrompt();
  }

  setScoreboardOpen(o) { this.scoreboardModal.classList.toggle('hidden', !o); }

  updateSoloHUD(snap) {
    this.applyVitalsAndWeapons(snap, snap.kills, snap.headshots, snap.streak);
  }

  updateMultiplayerState(state) {
    if (!state) return;
    this.hostId = state.hostId;
    this.scoreLimit = state.scoreLimit || 20;
    const isHost = Boolean(this.myId && this.myId === this.hostId);
    document.querySelectorAll('.host-only').forEach((el) => el.classList.toggle('hidden', !isHost));

    const c = state.teamScores?.cyan || 0;
    const m = state.teamScores?.magenta || 0;
    this.sbScoreCyan.textContent = String(c);
    this.sbScoreMagenta.textContent = String(m);

    const me = (state.players || []).find((p) => p.id === this.myId);
    if (me) {
      this.applyVitalsAndWeapons(me, c, m, 0);
      if (me.alive) this.respawnBanner.classList.add('hidden');
      else {
        this.respawnBanner.classList.remove('hidden');
        this.respawnSeconds.textContent = (Math.max(0, me.respawnLeftMs) / 1000).toFixed(1);
      }

      const enemies = (state.players || []).filter((p) => p.team !== me.team && p.alive);
      if (this.selectedEnemyId && !enemies.some((e) => e.id === this.selectedEnemyId)) {
        this.selectedEnemyId = null;
        this.cb.onSelectEnemy?.(null);
      }
      const eKey = enemies.map((e) => `${e.id}:${e.hp + e.shield}`).join(',') + `|${this.selectedEnemyId}`;
      if (eKey !== this.lastEnemiesKey) {
        this.lastEnemiesKey = eKey;
        this.renderTargetStrip(enemies);
      }
    }

    this.renderScoreboard(state.scoreboard || []);
    if (Array.isArray(state.killFeed)) {
      for (const entry of [...state.killFeed].reverse()) {
        if (!this.feedIds.has(entry.id)) this.pushKillFeed(entry);
      }
    }
  }

  applyVitalsAndWeapons(snap, scL, scR, streak) {
    const curAmmo = snap.ammo ? (snap.ammo[snap.weapon] ?? 0) : 0;
    const reloadBucket = Math.ceil((snap.reloadLeftMs || 0) / 80);
    const boostSec = Math.ceil((snap.shieldBoostLeftMs || 0) / 1000);
    const key = `${scL}|${scR}|${streak}|${snap.hp}|${snap.shield}|${snap.weapon}|${curAmmo}|${reloadBucket}|${boostSec}`;
    if (key === this.lastHudKey) return;
    this.lastHudKey = key;

    this.scoreCyan.textContent = String(scL);
    this.scoreMagenta.textContent = String(scR);
    if (this.mode === 'solo') {
      this.soloKillsVal.textContent = String(scL);
      this.soloHeadshotsVal.textContent = String(scR);
      this.soloStreakVal.textContent = String(streak);
    }

    const hp = Math.max(0, Math.round(snap.hp || 0));
    const sh = Math.max(0, Math.round(snap.shield || 0));
    this.hpText.textContent = String(hp);
    this.hpBar.style.width = `${Math.min(100, hp)}%`;
    this.shieldText.textContent = String(sh);
    this.shieldBar.style.width = `${Math.min(100, (sh / 50) * 100)}%`;

    this.shieldBtn.textContent = boostSec > 0 ? `${boostSec}s` : 'SHD';
    this.shieldBtn.style.opacity = boostSec > 0 ? '0.55' : '1';

    for (const chip of this.weaponChips) {
      const wid = chip.dataset.weapon;
      chip.classList.toggle('active', wid === snap.weapon);
      const aEl = chip.querySelector('strong');
      if (aEl && snap.ammo && snap.ammo[wid] !== undefined) aEl.textContent = String(snap.ammo[wid]);
    }

    const spec = WEAPONS[snap.weapon];
    if (spec) {
      const reloading = (snap.reloadLeftMs || 0) > 0;
      const low = curAmmo <= Math.max(1, Math.floor(spec.magSize * 0.25));
      if (reloading) {
        const pct = Math.min(100, (1 - snap.reloadLeftMs / spec.reloadMs) * 100);
        this.topReloadPill.classList.remove('hidden', 'empty');
        this.topReloadPill.classList.add('reloading');
        this.topReloadText.textContent = `RELOADING ${spec.shortName}...`;
        this.topReloadFill.style.width = `${pct}%`;
      } else if (curAmmo === 0) {
        this.topReloadPill.classList.remove('hidden', 'reloading');
        this.topReloadPill.classList.add('empty');
        this.topReloadText.textContent = 'EMPTY · TAP / TILT TO RELOAD';
        this.topReloadFill.style.width = '0%';
      } else if (low) {
        this.topReloadPill.classList.remove('hidden', 'reloading', 'empty');
        this.topReloadText.textContent = `LOW (${curAmmo}) · TAP / TILT RELOAD`;
        this.topReloadFill.style.width = '0%';
      } else {
        this.topReloadPill.classList.add('hidden');
        this.topReloadFill.style.width = '0%';
      }
    }
  }

  renderTargetStrip(enemies) {
    this.targetStrip.replaceChildren();
    for (const e of enemies.slice(0, 4)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `target-chip${e.id === this.selectedEnemyId ? ' selected' : ''}`;
      btn.dataset.targetId = e.id;
      const nm = document.createElement('span'); nm.textContent = e.nickname;
      const hp = document.createElement('span'); hp.textContent = String(e.hp + e.shield);
      btn.append(nm, hp);
      this.targetStrip.appendChild(btn);
    }
  }

  renderScoreboard(list) {
    const cyan = list.filter((p) => p.team === 'cyan');
    const mag = list.filter((p) => p.team !== 'cyan');
    this.fillTeam(this.sbListCyan, cyan);
    this.fillTeam(this.sbListMagenta, mag);
  }

  fillTeam(container, arr) {
    container.replaceChildren();
    if (arr.length === 0) {
      const e = document.createElement('div'); e.className = 'sb-empty'; e.textContent = 'Empty';
      container.appendChild(e); return;
    }
    for (const p of arr) {
      const row = document.createElement('div'); row.className = `sb-row${p.id === this.myId ? ' is-me' : ''}`;
      const nm = document.createElement('span'); nm.className = 'sb-name'; nm.textContent = p.nickname;
      if (p.isHost || p.isBot) {
        const tag = document.createElement('span'); tag.className = 'sb-tag'; tag.textContent = p.isHost ? 'HOST' : 'BOT';
        nm.appendChild(tag);
      }
      const k = document.createElement('span'); k.className = 'sb-num'; k.textContent = String(p.kills);
      const d = document.createElement('span'); d.className = 'sb-num'; d.textContent = String(p.deaths);
      const h = document.createElement('span'); h.className = 'sb-num'; h.textContent = String(p.headshots || 0);
      row.append(nm, k, d, h);
      container.appendChild(row);
    }
  }

  pushKillFeed(entry) {
    if (!entry || this.feedIds.has(entry.id)) return;
    this.feedIds.add(entry.id);
    const el = document.createElement('div'); el.className = 'feed-item';
    const k = document.createElement('span'); k.className = entry.killerTeam === 'cyan' ? 'feed-cyan' : 'feed-magenta'; k.textContent = entry.killerName;
    const t = document.createElement('span'); t.className = `feed-tag${entry.hitZone === 'head' ? ' head' : ''}`;
    t.textContent = `${WEAPON_LABELS[entry.weapon] || 'GUN'}${entry.hitZone === 'head' ? '★' : ''}`;
    const v = document.createElement('span'); v.className = entry.victimTeam === 'cyan' ? 'feed-cyan' : 'feed-magenta'; v.textContent = entry.victimName;
    el.append(k, t, v);
    this.killFeed.prepend(el);
    while (this.killFeed.children.length > 4) this.killFeed.lastChild.remove();
    setTimeout(() => { el.classList.add('fade-out'); setTimeout(() => el.remove(), 300); }, 4200);
  }

  renderLeaderboard(data) {
    this.lbSourceTag.textContent = data?.source === 'firestore' ? 'FIRESTORE LIVE' : 'MEMORY FALLBACK';
    this.lbList.replaceChildren();
    const list = data?.players || [];
    if (list.length === 0) {
      const e = document.createElement('div'); e.className = 'sb-empty'; e.textContent = 'No matches yet.';
      this.lbList.appendChild(e); return;
    }
    list.forEach((p, i) => {
      const r = document.createElement('div'); r.className = 'lb-row';
      const rk = document.createElement('span'); rk.className = 'sb-num'; rk.textContent = `#${i + 1}`;
      const nm = document.createElement('span'); nm.className = 'sb-name'; nm.textContent = p.nickname;
      const k = document.createElement('span'); k.className = 'sb-num'; k.textContent = String(p.totalKills || 0);
      const hs = document.createElement('span'); hs.className = 'sb-num'; hs.textContent = String(p.headshots || 0);
      const w = document.createElement('span'); w.className = 'sb-num'; w.textContent = String(p.wins || 0);
      r.append(rk, nm, k, hs, w);
      this.lbList.appendChild(r);
    });
  }

  showMatchEnd(data) {
    this.setScoreboardOpen(false);
    this.matchEndOverlay.classList.remove('hidden');
    const winCyan = data.winner === 'cyan';
    this.matchEndTitle.textContent = winCyan ? 'TEAM CYAN WINS' : 'TEAM MAGENTA WINS';
    this.matchEndTitle.className = `me-title ${winCyan ? 'win-cyan' : 'win-magenta'}`;
    this.meScoreCyan.textContent = String(data.teamScores?.cyan ?? 0);
    this.meScoreMagenta.textContent = String(data.teamScores?.magenta ?? 0);
    this.rematchCountdown.textContent = String(Math.ceil((data.rematchLeftMs || 9000) / 1000));
    this.meMvp.textContent = data.mvp ? `MVP: ${data.mvp.nickname} (${data.mvp.kills}K)` : '';
  }

  hideMatchEnd() {
    this.matchEndOverlay.classList.add('hidden');
    this.feedIds.clear();
    this.killFeed.replaceChildren();
  }

  async copyInvite() {
    if (!this.roomCode) return;
    try {
      await navigator.clipboard.writeText(this.roomCode);
      this.toast(`Copied code: ${this.roomCode}`);
    } catch {
      this.toast(`Code: ${this.roomCode}`);
    }
  }

  toast(msg, { error = false } = {}) {
    const el = document.createElement('div');
    el.className = `toast${error ? ' error' : ''}`;
    el.textContent = msg;
    this.toastStack.appendChild(el);
    setTimeout(() => el.remove(), 2200);
  }
}
