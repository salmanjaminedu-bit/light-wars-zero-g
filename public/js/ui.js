// Manages Lobby, AR HUD, Kill Feed, Target Selector Strip, Scoreboard,
// Firestore Leaderboard, Server URL Settings, Match Over, and Toasts.
// Always uses safe textContent rendering (zero innerHTML with user data).

import { NICK_KEY, WEAPON_ORDER, WEAPONS } from './config.js';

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
    this.mode = 'lobby'; // 'lobby' | 'solo' | 'mp'
    this.myId = null;
    this.hostId = null;
    this.roomCode = '';
    this.scoreLimit = 20;
    this.feedIds = new Set();
    this.cacheDOM();
    this.restorePrefs();
    this.bindEvents();
  }

  cacheDOM() {
    this.lobbyOverlay = document.getElementById('lobbyOverlay');
    this.hud = document.getElementById('hud');
    this.nicknameInput = document.getElementById('nicknameInput');
    this.teamPicker = document.getElementById('teamPicker');
    this.scorePicker = document.getElementById('scorePicker');
    this.soloArBtn = document.getElementById('soloArBtn');
    this.createRoomBtn = document.getElementById('createRoomBtn');
    this.joinForm = document.getElementById('joinForm');
    this.roomCodeInput = document.getElementById('roomCodeInput');
    this.joinRoomBtn = document.getElementById('joinRoomBtn');
    this.lobbyError = document.getElementById('lobbyError');
    this.openLeaderboardBtn = document.getElementById('openLeaderboardBtn');
    this.openSettingsBtn = document.getElementById('openSettingsBtn');
    this.lobbyMuteBtn = document.getElementById('lobbyMuteBtn');
    this.connStatus = document.getElementById('connStatus');
    this.dbStatus = document.getElementById('dbStatus');

    this.roomBadge = document.getElementById('roomBadge');
    this.hudModeLabel = document.getElementById('hudModeLabel');
    this.hudRoomCode = document.getElementById('hudRoomCode');
    this.aiStatusChip = document.getElementById('aiStatusChip');
    this.pingBadge = document.getElementById('pingBadge');
    this.scoreCyan = document.getElementById('scoreCyan');
    this.scoreMagenta = document.getElementById('scoreMagenta');
    this.scoreLimitLabel = document.getElementById('scoreLimitLabel');
    this.scoreBars = document.getElementById('scoreBars');
    this.barCyan = document.getElementById('barCyan');
    this.barMagenta = document.getElementById('barMagenta');

    this.flipCamBtn = document.getElementById('flipCamBtn');
    this.holoBtn = document.getElementById('holoBtn');
    this.muteBtn = document.getElementById('muteBtn');
    this.muteLabel = document.getElementById('muteLabel');
    this.menuBtn = document.getElementById('menuBtn');

    this.cameraErrorBanner = document.getElementById('cameraErrorBanner');
    this.cameraErrorText = document.getElementById('cameraErrorText');
    this.retryCamBtn = document.getElementById('retryCamBtn');
    this.enableHoloFallbackBtn = document.getElementById('enableHoloFallbackBtn');

    this.killFeed = document.getElementById('killFeed');
    this.topReloadPill = document.getElementById('topReloadPill');
    this.topReloadText = document.getElementById('topReloadText');
    this.topReloadFill = document.getElementById('topReloadFill');
    this.targetStrip = document.getElementById('targetStrip');
    this.respawnBanner = document.getElementById('respawnBanner');
    this.respawnSeconds = document.getElementById('respawnSeconds');

    this.shieldText = document.getElementById('shieldText');
    this.shieldBar = document.getElementById('shieldBar');
    this.hpText = document.getElementById('hpText');
    this.hpBar = document.getElementById('hpBar');
    this.weaponBar = document.getElementById('weaponBar');
    this.shieldBtn = document.getElementById('shieldBtn');
    this.reloadBtn = document.getElementById('reloadBtn');
    this.fireBtn = document.getElementById('fireBtn');

    this.scoreboardModal = document.getElementById('scoreboardModal');
    this.sbRoomCode = document.getElementById('sbRoomCode');
    this.sbTitle = document.getElementById('sbTitle');
    this.sbTeams = document.getElementById('sbTeams');
    this.sbScoreCyan = document.getElementById('sbScoreCyan');
    this.sbScoreMagenta = document.getElementById('sbScoreMagenta');
    this.sbListCyan = document.getElementById('sbListCyan');
    this.sbListMagenta = document.getElementById('sbListMagenta');
    this.sbSoloSummary = document.getElementById('sbSoloSummary');
    this.soloKillsVal = document.getElementById('soloKillsVal');
    this.soloHeadshotsVal = document.getElementById('soloHeadshotsVal');
    this.soloStreakVal = document.getElementById('soloStreakVal');
    this.closeScoreboardBtn = document.getElementById('closeScoreboardBtn');
    this.copyInviteBtn = document.getElementById('copyInviteBtn');
    this.switchTeamBtn = document.getElementById('switchTeamBtn');
    this.addBotBtn = document.getElementById('addBotBtn');
    this.clearBotsBtn = document.getElementById('clearBotsBtn');
    this.resetSoloBtn = document.getElementById('resetSoloBtn');
    this.leaveBtn = document.getElementById('leaveBtn');

    this.leaderboardModal = document.getElementById('leaderboardModal');
    this.lbSourceTag = document.getElementById('lbSourceTag');
    this.lbList = document.getElementById('lbList');
    this.closeLeaderboardBtn = document.getElementById('closeLeaderboardBtn');
    this.refreshLbBtn = document.getElementById('refreshLbBtn');

    this.settingsModal = document.getElementById('settingsModal');
    this.serverUrlInput = document.getElementById('serverUrlInput');
    this.closeSettingsBtn = document.getElementById('closeSettingsBtn');
    this.clearServerUrlBtn = document.getElementById('clearServerUrlBtn');
    this.saveServerUrlBtn = document.getElementById('saveServerUrlBtn');

    this.matchEndOverlay = document.getElementById('matchEndOverlay');
    this.matchEndTitle = document.getElementById('matchEndTitle');
    this.meScoreCyan = document.getElementById('meScoreCyan');
    this.meScoreMagenta = document.getElementById('meScoreMagenta');
    this.meMvp = document.getElementById('meMvp');
    this.rematchBtn = document.getElementById('rematchBtn');
    this.rematchCountdown = document.getElementById('rematchCountdown');
    this.meLeaveBtn = document.getElementById('meLeaveBtn');

    this.toastStack = document.getElementById('toastStack');
  }

  restorePrefs() {
    const nick = localStorage.getItem(NICK_KEY);
    if (nick) this.nicknameInput.value = nick;

    const params = new URLSearchParams(window.location.search);
    const code = params.get('room');
    if (code) {
      this.roomCodeInput.value = code.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    }
  }

  bindEvents() {
    this.teamPicker.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-team]');
      if (!btn) return;
      this.selectedTeam = btn.dataset.team;
      this.teamPicker.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    });

    this.scorePicker.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-score]');
      if (!btn) return;
      this.selectedScoreLimit = Number(btn.dataset.score);
      this.scorePicker.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    });

    this.roomCodeInput.addEventListener('input', () => {
      this.roomCodeInput.value = this.roomCodeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);
    });

    this.soloArBtn.addEventListener('click', () => {
      this.clearError();
      this.cb.onStartSolo?.();
    });

    this.createRoomBtn.addEventListener('click', () => {
      this.clearError();
      this.cb.onCreateRoom?.({
        nickname: this.getNickname(),
        team: this.selectedTeam,
        scoreLimit: this.selectedScoreLimit,
      });
    });

    this.joinForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const code = this.roomCodeInput.value.trim().toUpperCase();
      if (!code) {
        this.showError('Enter a 5-character room code.');
        return;
      }
      this.clearError();
      this.cb.onJoinRoom?.({
        nickname: this.getNickname(),
        code,
        team: this.selectedTeam,
      });
    });

    this.lobbyMuteBtn.addEventListener('click', () => this.cb.onToggleMute?.());
    this.muteBtn.addEventListener('click', () => this.cb.onToggleMute?.());
    this.flipCamBtn.addEventListener('click', () => this.cb.onFlipCamera?.());
    this.holoBtn.addEventListener('click', () => this.cb.onToggleHolo?.());
    this.retryCamBtn.addEventListener('click', () => this.cb.onRetryCamera?.());
    this.enableHoloFallbackBtn.addEventListener('click', () => this.cb.onEnableHoloFallback?.());

    this.roomBadge.addEventListener('click', () => {
      if (this.mode === 'mp') this.copyInvite();
    });

    this.menuBtn.addEventListener('click', () => this.setScoreboardOpen(true));
    this.closeScoreboardBtn.addEventListener('click', () => this.setScoreboardOpen(false));
    this.scoreboardModal.addEventListener('click', (e) => {
      if (e.target === this.scoreboardModal) this.setScoreboardOpen(false);
    });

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

    this.openSettingsBtn.addEventListener('click', () => {
      this.serverUrlInput.value = this.cb.getServerUrl?.() || '';
      this.settingsModal.classList.remove('hidden');
    });
    this.closeSettingsBtn.addEventListener('click', () => this.settingsModal.classList.add('hidden'));
    this.clearServerUrlBtn.addEventListener('click', () => {
      this.serverUrlInput.value = '';
      this.cb.onSaveServerUrl?.('');
      this.settingsModal.classList.add('hidden');
    });
    this.saveServerUrlBtn.addEventListener('click', () => {
      this.cb.onSaveServerUrl?.(this.serverUrlInput.value.trim());
      this.settingsModal.classList.add('hidden');
    });

    this.weaponBar.addEventListener('click', (e) => {
      const btn = e.target.closest('button[data-weapon]');
      if (btn) this.cb.onSelectWeapon?.(btn.dataset.weapon);
    });

    // Ergonomic Fire hold button (works smoothly with both touch & mouse!)
    const startFire = (e) => {
      e.preventDefault();
      this.fireBtn.classList.add('pressed');
      this.cb.onFireChange?.(true);
    };
    const endFire = (e) => {
      if (e) e.preventDefault();
      this.fireBtn.classList.remove('pressed');
      this.cb.onFireChange?.(false);
    };
    this.fireBtn.addEventListener('touchstart', startFire, { passive: false });
    this.fireBtn.addEventListener('touchend', endFire, { passive: false });
    this.fireBtn.addEventListener('touchcancel', endFire, { passive: false });
    this.fireBtn.addEventListener('mousedown', startFire);
    window.addEventListener('mouseup', () => {
      this.fireBtn.classList.remove('pressed');
      this.cb.onFireChange?.(false);
    });

    this.reloadBtn.addEventListener('click', () => this.cb.onReload?.());
    this.topReloadPill?.addEventListener('click', () => this.cb.onReload?.());
    this.shieldBtn.addEventListener('click', () => this.cb.onShieldBoost?.());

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

  setBusy(busy) {
    this.createRoomBtn.disabled = busy;
    this.joinRoomBtn.disabled = busy;
  }

  setConnection(connected, note = '') {
    this.connStatus.textContent = connected
      ? 'Server Online'
      : note || 'Offline (Solo AR still works!)';
    this.connStatus.classList.toggle('online', connected);
    this.connStatus.classList.toggle('offline', !connected);
  }

  setDbStatus(firestore) {
    if (!firestore) {
      this.dbStatus.textContent = 'DB: Local Solo';
      return;
    }
    this.dbStatus.textContent = firestore.enabled
      ? 'DB: Firestore LIVE'
      : 'DB: Memory Fallback';
  }

  setPing(ms) {
    this.pingBadge.textContent = `${ms} ms`;
  }

  setAiStatus(text) {
    this.aiStatusChip.textContent = text;
  }

  setHoloActive(active) {
    this.holoBtn.classList.toggle('active', active);
  }

  setMuted(muted) {
    this.lobbyMuteBtn.textContent = muted ? 'SFX: OFF' : 'SFX: ON';
    this.muteLabel.textContent = muted ? 'OFF' : 'SFX';
    this.muteBtn.classList.toggle('active', !muted);
  }

  showCameraError(msg) {
    this.cameraErrorText.textContent = msg;
    this.cameraErrorBanner.classList.remove('hidden');
  }

  hideCameraError() {
    this.cameraErrorBanner.classList.add('hidden');
  }

  showError(msg) {
    this.lobbyError.textContent = msg;
    this.lobbyError.classList.remove('hidden');
  }

  clearError() {
    this.lobbyError.textContent = '';
    this.lobbyError.classList.add('hidden');
  }

  enterSolo() {
    this.mode = 'solo';
    this.roomCode = '';
    this.myId = null;
    this.feedIds.clear();
    this.killFeed.replaceChildren();
    this.lobbyOverlay.classList.add('hidden');
    this.matchEndOverlay.classList.add('hidden');
    this.hud.classList.remove('hidden');

    this.hudModeLabel.textContent = 'SOLO';
    this.hudRoomCode.textContent = 'AR';
    this.scoreLimitLabel.textContent = 'AR PRACTICE';
    this.scoreBars.classList.add('hidden');
    this.pingBadge.classList.add('hidden');
    this.targetStrip.classList.add('hidden');
    this.respawnBanner.classList.add('hidden');

    this.sbRoomCode.textContent = 'SOLO';
    this.sbTitle.textContent = 'AR PRACTICE';
    this.sbTeams.classList.add('hidden');
    this.sbSoloSummary.classList.remove('hidden');
    document.querySelectorAll('.mp-only').forEach((el) => el.classList.add('hidden'));
    document.querySelectorAll('.host-only').forEach((el) => el.classList.add('hidden'));
    document.querySelectorAll('.solo-only').forEach((el) => el.classList.remove('hidden'));
    document.body.classList.remove('team-magenta');
    this.setScoreboardOpen(false);
  }

  enterMultiplayer({ code, playerId, team, state }) {
    this.mode = 'mp';
    this.roomCode = code;
    this.myId = playerId;
    this.selectedEnemyId = null;
    this.feedIds.clear();
    this.killFeed.replaceChildren();

    this.lobbyOverlay.classList.add('hidden');
    this.matchEndOverlay.classList.add('hidden');
    this.hud.classList.remove('hidden');

    this.hudModeLabel.textContent = 'ROOM';
    this.hudRoomCode.textContent = code;
    this.sbRoomCode.textContent = code;
    this.sbTitle.textContent = 'TEAM SCOREBOARD';
    this.scoreBars.classList.remove('hidden');
    this.pingBadge.classList.remove('hidden');
    this.targetStrip.classList.remove('hidden');

    this.sbTeams.classList.remove('hidden');
    this.sbSoloSummary.classList.add('hidden');
    document.querySelectorAll('.mp-only').forEach((el) => el.classList.remove('hidden'));
    document.querySelectorAll('.solo-only').forEach((el) => el.classList.add('hidden'));
    this.setTeamTheme(team);
    this.setScoreboardOpen(false);
    this.updateMultiplayerState(state);
  }

  leaveToLobby() {
    this.mode = 'lobby';
    this.myId = null;
    this.roomCode = '';
    this.selectedEnemyId = null;
    this.hud.classList.add('hidden');
    this.scoreboardModal.classList.add('hidden');
    this.matchEndOverlay.classList.add('hidden');
    this.respawnBanner.classList.add('hidden');
    this.cameraErrorBanner.classList.add('hidden');
    this.lobbyOverlay.classList.remove('hidden');
    document.body.classList.remove('team-magenta');
  }

  setTeamTheme(team) {
    document.body.classList.toggle('team-magenta', team === 'magenta');
  }

  setScoreboardOpen(open) {
    this.scoreboardModal.classList.toggle('hidden', !open);
  }

  updateSoloHUD(snap) {
    this.scoreCyan.textContent = String(snap.kills);
    this.scoreMagenta.textContent = String(snap.headshots);
    this.soloKillsVal.textContent = String(snap.kills);
    this.soloHeadshotsVal.textContent = String(snap.headshots);
    this.soloStreakVal.textContent = String(snap.streak);
    this.applyVitalsAndWeapons(snap);
  }

  updateMultiplayerState(state) {
    if (!state) return;
    this.hostId = state.hostId;
    this.scoreLimit = state.scoreLimit || 20;
    this.scoreLimitLabel.textContent = `FIRST TO ${this.scoreLimit}`;

    const c = state.teamScores?.cyan || 0;
    const m = state.teamScores?.magenta || 0;
    this.scoreCyan.textContent = String(c);
    this.scoreMagenta.textContent = String(m);
    this.sbScoreCyan.textContent = String(c);
    this.sbScoreMagenta.textContent = String(m);
    this.barCyan.style.width = `${Math.min(100, (c / this.scoreLimit) * 100)}%`;
    this.barMagenta.style.width = `${Math.min(100, (m / this.scoreLimit) * 100)}%`;

    const isHost = Boolean(this.myId && this.myId === this.hostId);
    document.querySelectorAll('.host-only').forEach((el) => el.classList.toggle('hidden', !isHost));

    const me = (state.players || []).find((p) => p.id === this.myId);
    if (me) {
      this.setTeamTheme(me.team);
      this.applyVitalsAndWeapons(me);
      if (me.alive) {
        this.respawnBanner.classList.add('hidden');
      } else {
        this.respawnBanner.classList.remove('hidden');
        this.respawnSeconds.textContent = (Math.max(0, me.respawnLeftMs) / 1000).toFixed(1);
      }

      // Populate enemy lock-on selector chips
      const enemies = (state.players || []).filter((p) => p.team !== me.team && p.alive);
      if (this.selectedEnemyId && !enemies.some((e) => e.id === this.selectedEnemyId)) {
        this.selectedEnemyId = null;
        this.cb.onSelectEnemy?.(null);
      }
      this.renderTargetStrip(enemies);
    }

    this.renderScoreboard(state.scoreboard || []);

    if (Array.isArray(state.killFeed)) {
      const rev = [...state.killFeed].reverse();
      for (const entry of rev) {
        if (!this.feedIds.has(entry.id)) {
          this.pushKillFeed(entry);
        }
      }
    }
  }

  applyVitalsAndWeapons(snap) {
    const hp = Math.max(0, Math.round(snap.hp || 0));
    const sh = Math.max(0, Math.round(snap.shield || 0));
    this.hpText.textContent = String(hp);
    this.hpBar.style.width = `${Math.min(100, hp)}%`;
    this.shieldText.textContent = String(sh);
    this.shieldBar.style.width = `${Math.min(100, (sh / 50) * 100)}%`;

    const boostLeft = Math.max(0, snap.shieldBoostLeftMs || 0);
    this.shieldBtn.textContent = boostLeft > 0 ? `${Math.ceil(boostLeft / 1000)}s` : 'SHD';
    this.shieldBtn.style.opacity = boostLeft > 0 ? '0.55' : '1';

    this.weaponBar.querySelectorAll('.weapon-slot').forEach((slot) => {
      const wid = slot.dataset.weapon;
      const isActive = wid === snap.weapon;
      slot.classList.toggle('active', isActive);
      const ammoEl = slot.querySelector('.slot-ammo');
      if (ammoEl && snap.ammo && snap.ammo[wid] !== undefined) {
        ammoEl.textContent = String(snap.ammo[wid]);
      }
      const rBar = slot.querySelector('.slot-reload');
      if (rBar) {
        if (isActive && snap.reloadLeftMs > 0) {
          const total = WEAPONS[wid]?.reloadMs || 1000;
          rBar.style.width = `${Math.min(100, (1 - snap.reloadLeftMs / total) * 100)}%`;
        } else {
          rBar.style.width = '0%';
        }
      }
    });

    // Update top TAP / TILT UP TO RELOAD pill
    if (this.topReloadPill && snap.weapon && WEAPONS[snap.weapon]) {
      const spec = WEAPONS[snap.weapon];
      const curAmmo = snap.ammo ? (snap.ammo[snap.weapon] ?? spec.magSize) : spec.magSize;
      const reloading = (snap.reloadLeftMs || 0) > 0;
      const lowAmmo = curAmmo <= Math.max(1, Math.floor(spec.magSize * 0.25));
      if (reloading) {
        const pct = Math.min(100, (1 - snap.reloadLeftMs / spec.reloadMs) * 100);
        this.topReloadPill.classList.remove('hidden', 'empty');
        this.topReloadPill.classList.add('reloading');
        this.topReloadText.textContent = `RELOADING ${spec.shortName}...`;
        this.topReloadFill.style.width = `${pct}%`;
      } else if (curAmmo === 0) {
        this.topReloadPill.classList.remove('hidden', 'reloading');
        this.topReloadPill.classList.add('empty');
        this.topReloadText.textContent = 'EMPTY! TAP / TILT UP TO RELOAD';
        this.topReloadFill.style.width = '0%';
      } else if (lowAmmo) {
        this.topReloadPill.classList.remove('hidden', 'reloading', 'empty');
        this.topReloadText.textContent = `LOW AMMO (${curAmmo}) · TAP / TILT UP TO RELOAD`;
        this.topReloadFill.style.width = '0%';
      } else {
        this.topReloadPill.classList.add('hidden');
        this.topReloadFill.style.width = '0%';
      }
    }
  }

  renderTargetStrip(enemies) {
    this.targetStrip.replaceChildren();
    if (enemies.length === 0) return;

    for (const e of enemies.slice(0, 4)) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `target-chip${e.id === this.selectedEnemyId ? ' selected' : ''}`;
      btn.dataset.targetId = e.id;

      const name = document.createElement('span');
      name.textContent = e.nickname;
      const hp = document.createElement('span');
      hp.textContent = `${e.hp + e.shield}`;

      btn.append(name, hp);
      this.targetStrip.appendChild(btn);
    }
  }

  renderScoreboard(list) {
    const cyan = [];
    const magenta = [];
    for (const p of list) {
      if (p.team === 'cyan') cyan.push(p);
      else magenta.push(p);
    }
    this.fillTeamList(this.sbListCyan, cyan);
    this.fillTeamList(this.sbListMagenta, magenta);
  }

  fillTeamList(container, players) {
    container.replaceChildren();
    if (players.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sb-empty';
      empty.textContent = 'No pilots yet';
      container.appendChild(empty);
      return;
    }
    for (const p of players) {
      const row = document.createElement('div');
      row.className = `sb-row${p.id === this.myId ? ' is-me' : ''}`;

      const nm = document.createElement('span');
      nm.className = 'sb-name';
      nm.textContent = p.nickname;
      if (p.isHost) {
        const tag = document.createElement('span');
        tag.className = 'sb-tag';
        tag.textContent = 'HOST';
        nm.appendChild(tag);
      } else if (p.isBot) {
        const tag = document.createElement('span');
        tag.className = 'sb-tag';
        tag.textContent = 'BOT';
        nm.appendChild(tag);
      }

      const k = document.createElement('span');
      k.className = 'sb-num';
      k.textContent = String(p.kills);
      const d = document.createElement('span');
      d.className = 'sb-num';
      d.textContent = String(p.deaths);
      const hs = document.createElement('span');
      hs.className = 'sb-num';
      hs.textContent = String(p.headshots || 0);

      row.append(nm, k, d, hs);
      container.appendChild(row);
    }
  }

  pushKillFeed(entry) {
    if (!entry || this.feedIds.has(entry.id)) return;
    this.feedIds.add(entry.id);

    const item = document.createElement('div');
    item.className = 'feed-item';

    const killer = document.createElement('span');
    killer.className = entry.killerTeam === 'cyan' ? 'feed-cyan' : 'feed-magenta';
    killer.textContent = entry.killerName;

    const tag = document.createElement('span');
    tag.className = `feed-tag${entry.hitZone === 'head' ? ' head' : ''}`;
    tag.textContent = `${WEAPON_LABELS[entry.weapon] || 'LASER'}${entry.hitZone === 'head' ? ' ★' : ''}`;

    const victim = document.createElement('span');
    victim.className = entry.victimTeam === 'cyan' ? 'feed-cyan' : 'feed-magenta';
    victim.textContent = entry.victimName;

    item.append(killer, tag, victim);
    this.killFeed.prepend(item);

    while (this.killFeed.children.length > 5) {
      this.killFeed.lastChild.remove();
    }
    setTimeout(() => {
      item.classList.add('fade-out');
      setTimeout(() => item.remove(), 350);
    }, 4800);
  }

  renderLeaderboard(data) {
    this.lbSourceTag.textContent = data?.source === 'firestore'
      ? 'FIREBASE FIRESTORE (LIVE)'
      : 'IN-MEMORY FALLBACK (SET FIREBASE ENV FOR PERSISTENCE)';
    this.lbList.replaceChildren();
    const players = data?.players || [];
    if (players.length === 0) {
      const empty = document.createElement('div');
      empty.className = 'sb-empty';
      empty.textContent = 'No completed matches recorded yet.';
      this.lbList.appendChild(empty);
      return;
    }
    players.forEach((p, idx) => {
      const row = document.createElement('div');
      row.className = 'lb-row';
      const rank = document.createElement('span');
      rank.className = 'sb-num';
      rank.textContent = `#${idx + 1}`;
      const nm = document.createElement('span');
      nm.className = 'sb-name';
      nm.textContent = p.nickname;
      const k = document.createElement('span');
      k.className = 'sb-num';
      k.textContent = String(p.totalKills || 0);
      const hs = document.createElement('span');
      hs.className = 'sb-num';
      hs.textContent = String(p.headshots || 0);
      const w = document.createElement('span');
      w.className = 'sb-num';
      w.textContent = String(p.wins || 0);
      row.append(rank, nm, k, hs, w);
      this.lbList.appendChild(row);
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
    this.meMvp.textContent = data.mvp
      ? `MVP: ${data.mvp.nickname} (${data.mvp.kills}K · ${data.mvp.headshots || 0}HS)`
      : '';
  }

  hideMatchEnd() {
    this.matchEndOverlay.classList.add('hidden');
    this.feedIds.clear();
    this.killFeed.replaceChildren();
  }

  async copyInvite() {
    if (!this.roomCode) return;
    const base = window.location.protocol.startsWith('http') && !window.location.hostname.includes('localhost')
      ? `${window.location.origin}${window.location.pathname}`
      : '';
    const text = base ? `${base}?room=${this.roomCode}` : this.roomCode;
    try {
      await navigator.clipboard.writeText(text);
      this.toast(`Copied! Room code: ${this.roomCode}`);
    } catch {
      this.toast(`Room Code: ${this.roomCode}`);
    }
  }

  toast(msg, { error = false } = {}) {
    const el = document.createElement('div');
    el.className = `toast${error ? ' error' : ''}`;
    el.textContent = msg;
    this.toastStack.appendChild(el);
    setTimeout(() => el.remove(), 2600);
  }
}
