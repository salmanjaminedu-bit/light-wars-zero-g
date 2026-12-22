// Procedural Web Audio API synthesizer for Light Wars: Zero-G AR.
// Includes authentic punchy AK-47 gunshot and 3-stage mechanical AK-47 reload sounds.

const STORAGE_KEY = 'lw_ar_muted';

export class SoundEngine {
  constructor() {
    this.ctx = null;
    this.master = null;
    this.noiseBuffer = null;
    this.muted = localStorage.getItem(STORAGE_KEY) === '1';
  }

  unlock() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.5;
      this.master.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  createNoiseBuffer() {
    const length = Math.floor(this.ctx.sampleRate * 0.6);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) data[i] = Math.random() * 2 - 1;
    return buffer;
  }

  toggleMute() {
    this.muted = !this.muted;
    localStorage.setItem(STORAGE_KEY, this.muted ? '1' : '0');
    if (this.master && this.ctx) {
      this.master.gain.setTargetAtTime(this.muted ? 0 : 0.5, this.ctx.currentTime, 0.02);
    }
    return this.muted;
  }

  isMuted() {
    return this.muted;
  }

  ready() {
    return !this.muted && this.ctx && this.master && this.ctx.state === 'running';
  }

  playShot(weapon) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;

    if (weapon === 'ak47') {
      // Heavy low-end chest thump
      const punch = this.ctx.createOscillator();
      const pg = this.ctx.createGain();
      punch.type = 'triangle';
      punch.frequency.setValueAtTime(195 + Math.random() * 18, t);
      punch.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      pg.gain.setValueAtTime(0.55, t);
      pg.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
      punch.connect(pg).connect(this.master);
      punch.start(t);
      punch.stop(t + 0.16);

      // Sharp propellant crack + echoing tail
      if (this.noiseBuffer) {
        const crack = this.ctx.createBufferSource();
        crack.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1850 + Math.random() * 220, t);
        bp.frequency.exponentialRampToValueAtTime(340, t + 0.21);
        bp.Q.value = 0.7;
        const cg = this.ctx.createGain();
        cg.gain.setValueAtTime(0.52, t);
        cg.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
        crack.connect(bp).connect(cg).connect(this.master);
        crack.start(t);
        crack.stop(t + 0.24);
      }

      // Metallic bolt cycle clack
      const bolt = this.ctx.createOscillator();
      const bg = this.ctx.createGain();
      bolt.type = 'square';
      bolt.frequency.setValueAtTime(1180, t + 0.045);
      bolt.frequency.exponentialRampToValueAtTime(420, t + 0.075);
      bg.gain.setValueAtTime(0.09, t + 0.045);
      bg.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
      bolt.connect(bg).connect(this.master);
      bolt.start(t + 0.045);
      bolt.stop(t + 0.085);
      return;
    }

    if (weapon === 'pulse') {
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(920 + Math.random() * 60, t);
      osc.frequency.exponentialRampToValueAtTime(185, t + 0.11);
      gain.gain.setValueAtTime(0.2, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(gain).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.125);
      return;
    }

    if (weapon === 'scatter') {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, t);
      osc.frequency.exponentialRampToValueAtTime(48, t + 0.2);
      g.gain.setValueAtTime(0.38, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.23);
      if (this.noiseBuffer) {
        const src = this.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = this.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(1350, t);
        bp.frequency.exponentialRampToValueAtTime(260, t + 0.22);
        const ng = this.ctx.createGain();
        ng.gain.setValueAtTime(0.34, t);
        ng.gain.exponentialRampToValueAtTime(0.001, t + 0.23);
        src.connect(bp).connect(ng).connect(this.master);
        src.start(t);
        src.stop(t + 0.24);
      }
      return;
    }

    if (weapon === 'railgun') {
      const sub = this.ctx.createOscillator();
      const sg = this.ctx.createGain();
      sub.type = 'sine';
      sub.frequency.setValueAtTime(190, t);
      sub.frequency.exponentialRampToValueAtTime(34, t + 0.34);
      sg.gain.setValueAtTime(0.45, t);
      sg.gain.exponentialRampToValueAtTime(0.001, t + 0.36);
      sub.connect(sg).connect(this.master);
      sub.start(t);
      sub.stop(t + 0.38);

      const crack = this.ctx.createOscillator();
      const cg = this.ctx.createGain();
      crack.type = 'sawtooth';
      crack.frequency.setValueAtTime(2200, t);
      crack.frequency.exponentialRampToValueAtTime(210, t + 0.28);
      cg.gain.setValueAtTime(0.24, t);
      cg.gain.exponentialRampToValueAtTime(0.001, t + 0.32);
      crack.connect(cg).connect(this.master);
      crack.start(t);
      crack.stop(t + 0.34);
      return;
    }

    // Rapid SMG
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(1340 + Math.random() * 140, t);
    osc.frequency.exponentialRampToValueAtTime(380, t + 0.055);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  playReload(weapon = 'ak47') {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;

    if (weapon === 'ak47') {
      // 3-stage AK-47 mechanical reload: Mag out (clack), Mag in (chunk), Bolt rack (chk-CHK!)
      const metallicClick = (start, f0, f1, dur, vol) => {
        const osc = this.ctx.createOscillator();
        const g = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(f0, start);
        osc.frequency.exponentialRampToValueAtTime(f1, start + dur);
        g.gain.setValueAtTime(vol, start);
        g.gain.exponentialRampToValueAtTime(0.001, start + dur);
        osc.connect(g).connect(this.master);
        osc.start(start);
        osc.stop(start + dur + 0.01);
        if (this.noiseBuffer) {
          const n = this.ctx.createBufferSource();
          n.buffer = this.noiseBuffer;
          const hp = this.ctx.createBiquadFilter();
          hp.type = 'bandpass';
          hp.frequency.value = (f0 + f1) * 0.9;
          const ng = this.ctx.createGain();
          ng.gain.setValueAtTime(vol * 0.7, start);
          ng.gain.exponentialRampToValueAtTime(0.001, start + dur);
          n.connect(hp).connect(ng).connect(this.master);
          n.start(start);
          n.stop(start + dur + 0.01);
        }
      };

      // Stage 1: Mag release & slide out
      metallicClick(t + 0.14, 720, 260, 0.09, 0.24);
      // Stage 2: Fresh curved mag lock-in
      metallicClick(t + 0.76, 480, 190, 0.11, 0.34);
      // Stage 3: Charging handle pull back + slam forward
      metallicClick(t + 1.18, 1280, 620, 0.075, 0.26);
      metallicClick(t + 1.32, 960, 320, 0.095, 0.36);
      return;
    }

    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(340, t);
    osc.frequency.exponentialRampToValueAtTime(860, t + 0.18);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.22);
  }

  playHit({ headshot = false, shield = false, kill = false } = {}) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();

    if (kill) {
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(headshot ? 940 : 740, t);
      osc.frequency.setValueAtTime(headshot ? 1480 : 1120, t + 0.06);
      g.gain.setValueAtTime(0.28, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.24);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.26);
      return;
    }
    if (headshot) {
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1920, t);
      osc.frequency.setValueAtTime(2440, t + 0.04);
      g.gain.setValueAtTime(0.24, t);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
      osc.connect(g).connect(this.master);
      osc.start(t);
      osc.stop(t + 0.13);
      return;
    }
    osc.type = 'sine';
    osc.frequency.setValueAtTime(shield ? 1680 : 1240, t);
    osc.frequency.exponentialRampToValueAtTime(shield ? 960 : 620, t + 0.055);
    g.gain.setValueAtTime(0.18, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.065);
  }

  playDamageTaken() {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, t);
    osc.frequency.exponentialRampToValueAtTime(48, t + 0.16);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.19);
  }

  playShieldBoost() {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    [523.25, 659.25, 987.77].forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'sine';
      const st = t + i * 0.055;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.16, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.22);
      osc.connect(g).connect(this.master);
      osc.start(st);
      osc.stop(st + 0.24);
    });
  }

  playEmpty() {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(220, t);
    g.gain.setValueAtTime(0.07, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.05);
  }

  playSwitch() {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(840, t + 0.05);
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.055);
    osc.connect(g).connect(this.master);
    osc.start(t);
    osc.stop(t + 0.06);
  }

  playMatchEnd(didWin) {
    if (!this.ready()) return;
    const t = this.ctx.currentTime;
    const notes = didWin ? [523.25, 659.25, 783.99, 1046.5] : [392, 349.23, 311.13, 261.63];
    notes.forEach((freq, i) => {
      const osc = this.ctx.createOscillator();
      const g = this.ctx.createGain();
      osc.type = 'triangle';
      const st = t + i * 0.11;
      osc.frequency.setValueAtTime(freq, st);
      g.gain.setValueAtTime(0.2, st);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.4);
      osc.connect(g).connect(this.master);
      osc.start(st);
      osc.stop(st + 0.42);
    });
  }
}
