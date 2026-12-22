/* ============================================================
   PRO FOOTBALL 2026 — commentary.js
   Live voice commentator via SpeechSynthesis (works in Android
   WebView + desktop browsers). Falls back silently to the text
   ticker when no TTS engine is available.
   ============================================================ */
'use strict';

const Commentator = {
  enabled: true,
  voice: null,
  ready: false,
  _lastSpeak: 0,
  _lastQuip: 0,
  _cooldown: 3.0,

  init() {
    this.enabled = SETTINGS.commentary !== false;
    if (typeof speechSynthesis === 'undefined') { this.ready = false; return; }
    const pick = () => {
      const vs = speechSynthesis.getVoices();
      if (!vs.length) return;
      this.voice =
        vs.find(v => /en-GB/i.test(v.lang) && /male|daniel|george|arthur/i.test(v.name)) ||
        vs.find(v => /en-GB/i.test(v.lang)) ||
        vs.find(v => /en[-_]/i.test(v.lang)) ||
        vs[0];
      this.ready = true;
    };
    pick();
    speechSynthesis.onvoiceschanged = pick;
  },

  applySettings() { this.enabled = SETTINGS.commentary !== false; },

  say(text, priority) {
    // priority 1 = flavour (heavy cooldown) · 2 = event · 3 = big moment (interrupt)
    if (!this.enabled || !this.ready || typeof speechSynthesis === 'undefined') return;
    const now = performance.now() / 1000;
    if (priority === 3) speechSynthesis.cancel();
    else {
      if (now - this._lastSpeak < this._cooldown) return;
      if (speechSynthesis.speaking && priority === 1) return;
    }
    this._lastSpeak = now;
    try {
      const u = new SpeechSynthesisUtterance(text);
      if (this.voice) u.voice = this.voice;
      u.rate = priority === 3 ? 1.08 : 1.02;
      u.pitch = 0.88;
      u.volume = clamp(SETTINGS.volume, 0.1, 1);
      speechSynthesis.speak(u);
    } catch (e) { /* TTS hiccup — ignore */ }
  },

  pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; },

  /* ---------- event wiring ---------- */
  event(e, match) {
    const A = match ? match.teams[0].data.short : 'HOM';
    switch (e.t) {
      case 'kickoff': case 'whistle':
        if (e.kind === 'start') this.say(this.pick([
          'And we are underway here!',
          'The referee gets us started — here we go!',
          'The ball is rolling. Game on!',
        ]), 2);
        if (e.kind === 'end') this.say(this.pick([
          'And that is the whistle!',
          'The referee brings it to an end!',
        ]), 2);
        break;
      case 'goal':
        this.say(this.pick([
          'GOAL! A brilliant finish from ' + e.name + '!',
          'It is in! ' + e.name + ' finds the net — what a moment!',
          e.name + ' scores! The crowd is on its feet!',
          'GOAL! Clinical. Absolutely clinical from ' + e.name + '!',
        ]), 3);
        break;
      case 'save':
        this.say(this.pick([
          'Great save by ' + e.name + '!',
          'The keeper says no! Superb stop from ' + e.name + '!',
          'Kept out! ' + e.name + ' gets there!',
        ]), 2);
        break;
      case 'post':
        this.say(this.pick([
          'Off the woodwork! So close!',
          'He hits the frame of the goal — inches away!',
        ]), 2);
        break;
      case 'foul':
        this.say(this.pick([
          'The whistle goes — foul by ' + e.name + '.',
          'Free kick! ' + e.name + ' caught his man.',
        ]), 1);
        break;
      case 'card':
        if (e.color === 'yellow') this.say(this.pick([
          'A yellow card for ' + e.name + '. He will need to be careful now.',
          'The referee books ' + e.name + '.',
        ]), 2);
        else this.say(this.pick([
          'RED CARD! ' + e.name + ' is off — his day is done!',
          'He is sent off! Down to ten men — huge moment!',
        ]), 3);
        break;
      case 'fight':
        if (e.refFight) this.say(this.pick([
          'He has gone for the REFEREE! This is outrageous!',
          'Total scenes — he is squaring up to the official!',
        ]), 3);
        else this.say(this.pick([
          'It all kicks off here! The players are at each other!',
          'Tempers boil over — a brawl in the middle of the pitch!',
        ]), 3);
        break;
      case 'sentoff':
        this.say(e.name + ' leaves the field. They are a man down.', 2);
        break;
      case 'offside':
        this.say(this.pick([
          'The flag is up — ' + e.name + ' was offside.',
          'Offside against ' + e.name + '. Good officiating.',
        ]), 2);
        break;
      case 'var':
        if (e.result === 'checking') this.say('The referee is going to the video screen — VAR check in progress!', 3);
        if (e.result === 'disallowed') this.say(this.pick([
          'The goal is DISALLOWED! VAR rules it out!',
          'No goal! The video review says no!',
        ]), 3);
        if (e.result === 'confirmed') this.say('VAR says the goal stands!', 2);
        break;
      case 'sub':
        this.say('A change: ' + e.name + ' comes on for ' + e.outName + '.', 1);
        break;
      case 'out':
        if (e.kind === 'corner') this.say(this.pick([
          'Corner kick — a chance to load the box!',
          'They will swing this one into the box.',
        ]), 1);
        break;
    }
  },

  /* idle colour commentary every ~40s of play */
  quip(match) {
    if (!this.enabled || !this.ready) return;
    const now = performance.now() / 1000;
    if (now - this._lastQuip < 38) return;
    this._lastQuip = now;
    if (Math.random() < 0.5) this.say(this.pick([
      'Lovely bit of football, this.',
      'The tempo is really rising out there.',
      'Both benches are living every kick.',
      'You can feel the crowd lifting the players.',
    ]), 1);
  },
};
