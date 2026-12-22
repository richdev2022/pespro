/* ============================================================
   PRO FOOTBALL 2026 — audio.js
   Fully synthesized WebAudio (no asset files): crowd ambience,
   whistle, kicks, goal roar, post ping, UI clicks.
   ============================================================ */
'use strict';

const SFX = {
  ctx: null, master: null, crowdGain: null, crowdExcite: 0, enabled: true, volume: 0.8, started: false,

  init() {
    if (this.ctx || typeof AudioContext === 'undefined') return;
    try {
      this.ctx = new AudioContext();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.volume;
      this.master.connect(this.ctx.destination);
    } catch (e) { this.ctx = null; }
  },

  resume() {
    this.init();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
    if (!this.started && this.ctx) { this.startCrowd(); this.started = true; }
  },

  applySettings() {
    if (this.master) this.master.gain.value = SETTINGS.sound ? SETTINGS.volume : 0;
  },

  _noiseBuffer(seconds) {
    const sr = this.ctx.sampleRate, buf = this.ctx.createBuffer(1, sr * seconds, sr);
    const d = buf.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      d[i] = last * 3.5;
    }
    return buf;
  },

  startCrowd() {
    if (!this.ctx) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this._noiseBuffer(4); src.loop = true;
    const bp = this.ctx.createBiquadFilter();
    bp.type = 'bandpass'; bp.frequency.value = 420; bp.Q.value = 0.6;
    const lp = this.ctx.createBiquadFilter();
    lp.type = 'lowpass'; lp.frequency.value = 1200;
    this.crowdGain = this.ctx.createGain();
    this.crowdGain.gain.value = 0.05;
    src.connect(bp); bp.connect(lp); lp.connect(this.crowdGain); this.crowdGain.connect(this.master);
    src.start();
    // slow natural swell
    const lfo = this.ctx.createOscillator(), lfoGain = this.ctx.createGain();
    lfo.frequency.value = 0.11; lfoGain.gain.value = 0.02;
    lfo.connect(lfoGain); lfoGain.connect(this.crowdGain.gain); lfo.start();
    this._crowdBase = 0.05;
  },

  setCrowdExcite(level) { this.crowdExcite = level; }, // 0..1, engine calls per event

  tickCrowd(dt) {
    if (!this.ctx || !this.crowdGain) return;
    const target = this._crowdBase + this.crowdExcite * 0.28;
    const cur = this.crowdGain.gain.value;
    this.crowdGain.gain.value = cur + (target - cur) * Math.min(1, dt * 1.5);
    this.crowdExcite = Math.max(0, this.crowdExcite - dt * 0.12);
  },

  whistle(kind) { // 'start' short, 'goal' long, 'end' triple, 'foul' double
    if (!this.ctx) return;
    const t0 = this.ctx.currentTime;
    const blow = (t, dur) => {
      const o = this.ctx.createOscillator(), g = this.ctx.createGain(), vib = this.ctx.createOscillator(), vg = this.ctx.createGain();
      o.type = 'square'; o.frequency.value = 2090;
      vib.frequency.value = 38; vg.gain.value = 130;
      vib.connect(vg); vg.connect(o.frequency);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(0.22, t + 0.012);
      g.gain.setValueAtTime(0.22, t + dur - 0.03);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); g.connect(this.master);
      o.start(t); vib.start(t); o.stop(t + dur + 0.05); vib.stop(t + dur + 0.05);
    };
    if (kind === 'start') blow(t0, 0.55);
    else if (kind === 'goal') blow(t0, 0.9);
    else if (kind === 'foul') { blow(t0, 0.22); blow(t0 + 0.3, 0.22); }
    else if (kind === 'end') { blow(t0, 0.22); blow(t0 + 0.3, 0.22); blow(t0 + 0.6, 0.8); }
  },

  kick(power) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuffer(0.12);
    const f = this.ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 300 + power * 900;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.28 * (0.4 + power * 0.6), t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
    const o = this.ctx.createOscillator(), og = this.ctx.createGain();
    o.frequency.setValueAtTime(90, t); o.frequency.exponentialRampToValueAtTime(45, t + 0.08);
    og.gain.setValueAtTime(0.3 * power, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    o.connect(og); og.connect(this.master); o.start(t); o.stop(t + 0.1);
  },

  post() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(760, t);
    g.gain.setValueAtTime(0.3, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.55);
  },

  roar(big) {
    if (!this.ctx) return;
    this.setCrowdExcite(big ? 1 : 0.55);
    const t = this.ctx.currentTime;
    const src = this.ctx.createBufferSource(); src.buffer = this._noiseBuffer(big ? 2.4 : 1.2);
    const f = this.ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.5;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(big ? 0.5 : 0.22, t + 0.15);
    g.gain.exponentialRampToValueAtTime(0.001, t + (big ? 2.2 : 1.0));
    src.connect(f); f.connect(g); g.connect(this.master); src.start(t);
  },

  click() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.frequency.value = 1800; g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.06);
  },

  chantHit() { // short crowd pulse used on big saves
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = 'sawtooth'; o.frequency.setValueAtTime(220, t);
    o.frequency.exponentialRampToValueAtTime(440, t + 0.18);
    g.gain.setValueAtTime(0.06, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g); g.connect(this.master); o.start(t); o.stop(t + 0.32);
    this.setCrowdExcite(0.7);
  },
};
