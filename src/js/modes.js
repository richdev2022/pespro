/* ============================================================
   PRO FOOTBALL 2026 — modes.js
   App controller: loop, match lifecycle, quick match, cup,
   season league, penalty shootout, persistence.
   ============================================================ */
'use strict';

const App = {
  renderer: null, match: null, controls: null, shootout: null,
  mode: null, // 'quick' | 'cup' | 'season' | 'penalties'
  cup: null, season: null,
  onMatchEnd: null,
  paused: false,
  acc: 0, lastTs: 0, raf: null,
  _htShown: false, _ftShown: false, _replayTimer: 0, _soAutoT: 0, _soEndT: 0,

  _input: null,
  input() {
    if (!this._input) this._input = { mx: 0, my: 0, sprint: false, pass: false, shoot: false, through: false, switchReq: false };
    return this._input;
  },

  /* ---------- boot ---------- */
  init() {
    PFAds.init();
    Commentator.init();
    this.renderer = new Renderer3D(document.getElementById('gl'));
    this.controls = new TouchControls(document.getElementById('touchLayer'), this.input());
    window.__pfPause = () => this.pauseToggle();
    this._wireMenus();
    this.lastTs = performance.now();
    const loop = (ts) => { this.loop(ts); this.raf = requestAnimationFrame(loop); };
    this.raf = requestAnimationFrame(loop);
  },

  _wireMenus() {
    const $ = (id) => document.getElementById(id);
    $('btnQuick').onclick = () => { SFX.resume(); SFX.click(); UI.showTeamSelect('quick'); };
    $('btnCup').onclick = () => { SFX.resume(); SFX.click(); this.mode = 'cup';
      const saved = Store.get('pf26_cup', null);
      if (saved && saved.champion === null) { this.cup = saved; UI.renderCup(this.cup); UI.show('screen-cup'); }
      else UI.showTeamSelect('cup');
    };
    $('btnSeason').onclick = () => { SFX.resume(); SFX.click(); this.mode = 'season';
      const saved = Store.get('pf26_season', null);
      if (saved && !saved.complete) { this.season = saved; UI.renderSeason(this.season); UI.show('screen-season'); }
      else UI.showTeamSelect('season');
    };
    $('btnPens').onclick = () => { SFX.resume(); SFX.click(); UI.showTeamSelect('penalties'); };
    $('btnSettings').onclick = () => { SFX.click(); UI.renderSettings(); UI.show('screen-settings'); };
    $('btnReset').onclick = () => { Store.remove('pf26_cup'); Store.remove('pf26_season'); UI.toast('Saved cup & season data cleared'); };
    $('tsBack').onclick = () => { SFX.click(); UI.renderMenu(); UI.show('screen-menu'); };
    $('tsRandom').onclick = () => UI.teamSelectRandom();
    $('tsStart').onclick = () => {
      if (UI.el('tsStart').classList.contains('disabled')) return;
      SFX.click();
      const [p0, p1] = UI.sel.picked;
      const mode = UI.sel.mode;
      if (mode === 'quick') this.startQuick(p0, p1);
      else if (mode === 'cup') this.newCup(p0);
      else if (mode === 'season') this.newSeason(p0);
      else if (mode === 'penalties') this.startPenalties(p0, p1 === null ? (p0 + 1) % 24 : p1);
    };
    $('cupBack').onclick = () => { SFX.click(); UI.renderMenu(); UI.show('screen-menu'); };
    $('cupPlay').onclick = () => { SFX.click(); this.cupPlayUserTie(); };
    $('cupSimOthers').onclick = () => { SFX.click(); this.cupSimRound(); UI.renderCup(this.cup); };
    $('cupAbandon').onclick = () => { SFX.click(); Store.remove('pf26_cup'); this.cup = null; UI.renderMenu(); UI.show('screen-menu'); };
    $('seasonBack').onclick = () => { SFX.click(); UI.renderMenu(); UI.show('screen-menu'); };
    $('seasonPlay').onclick = () => { SFX.click(); this.seasonPlayNext(); };
    $('seasonSim').onclick = () => { SFX.click(); this.seasonSimUserMatch(); };
    $('seasonAbandon').onclick = () => { SFX.click(); Store.remove('pf26_season'); this.season = null; UI.renderMenu(); UI.show('screen-menu'); };
    $('settingsBack').onclick = () => { SFX.click(); UI.renderMenu(); UI.show('screen-menu'); };
    $('btnPause').onclick = () => this.pauseToggle();
    $('pauseResume').onclick = () => this.pauseToggle();
    $('pauseQuit').onclick = () => { UI.hidePause(); this.quitMatch(); };
    $('pauseCam').onclick = () => {
      const modes = ['dynamic', 'broadcast', 'far', 'vertical'];
      const next = modes[(modes.indexOf(SETTINGS.camera) + 1) % modes.length];
      SETTINGS.camera = next; saveSettings();
      this.renderer.setCameraMode(next);
      UI.toast('CAMERA: ' + next.toUpperCase());
    };
    $('htContinue').onclick = () => { SFX.click(); UI.el('htOverlay').classList.remove('show'); this.match.startSecondHalf(); this._htShown = false; };
    $('htSubs').onclick = () => {
      const sp = UI.el('subsPanel');
      const show = sp.style.display === 'none';
      sp.style.display = show ? 'block' : 'none';
      if (show) UI.renderSubs(this.match);
      SFX.click();
    };
    // keeper buttons
    ['soL', 'soC', 'soR'].forEach((id, i) => {
      $(id).onclick = () => UI.shootoutKeeperPick(this.shootout, ['L', 'C', 'R'][i]);
    });
    $('soQuit').onclick = () => { SFX.click(); this.shootout = null; this.match = null; this.mode = null; this.renderer.showAllPlayers(); UI.endShootoutUI(); UI.renderMenu(); UI.show('screen-menu'); };
  },

  /* ---------- main loop ---------- */
  loop(ts) {
    const dt = clamp((ts - this.lastTs) / 1000, 0.001, 0.05);
    this.lastTs = ts;
    SFX.tickCrowd(dt);
    if (this.mode === 'penalties' && this.shootout) {
      this.stepShootout(dt);
    } else if (this.match) {
      if (!this.paused && !this.match.finished) {
        this.acc += dt;
        let n = 0;
        while (this.acc >= 1 / 60 && n < 5) { this.match.step(1 / 60); this.acc -= 1 / 60; n++; }
        if (n >= 5) this.acc = 0;
        this.processMatchEvents(dt);
      }
      this.renderer.sync(dt, this.match);
      UI.updateHUD(this.match, dt);
      const rtag = UI.el('replayTag');
      if (this.renderer.replay) rtag.classList.add('show'); else rtag.classList.remove('show');
      if (this.match.phase === 'halftime' && !this._htShown) {
        this._htShown = true;
        PFAds.showInterstitial('halftime', () => { if (this.match && this.match.phase === 'halftime') UI.showHalftime(this.match); });
      }
      if (this.match.finished && !this._ftShown) {
        this._ftShown = true;
        SFX.whistle('end');
        UI.showFulltime(this.match, () => this._afterMatch(), this._ftLabel || 'CONTINUE');
      }
    } else {
      // idle: slow camera drift around empty stadium
      this.renderer.sync(dt, { ball: { x: Math.sin(ts / 9000) * 20, y: 0.32, z: Math.cos(ts / 7000) * 10, vx: 0, vy: 0, vz: 0 }, phase: 'idle', cameraYaw: Math.PI, teams: [{ dir: 1 }, { dir: -1 }], players: [], controlled: null, userTeam: -1, _goalScorer: null });
    }
  },

  processMatchEvents(dt) {
    const evs = this.match.takeEvents();
    for (const e of evs) {
      switch (e.t) {
        case 'whistle': SFX.whistle(e.kind); break;
        case 'goal':
          UI.goalBanner(e.team, e.name, e.minute);
          UI.pushComment('⚽ GOAL! ' + e.name + " · " + e.minute + "'");
          this._replayTimer = 1.5;
          break;
        case 'save': UI.pushComment('🧤 ' + (e.catch ? 'Caught! ' : 'Big save! ') + e.name); break;
        case 'post': UI.pushComment('😱 Off the woodwork!'); break;
        case 'tackle': if (e.win) UI.pushComment('💪 Ball won by ' + e.name); break;
        case 'foul': UI.pushComment('🟨 Foul by ' + e.name + ' — free kick'); break;
        case 'out': if (e.kind === 'corner') UI.pushComment('Corner kick!'); break;
        case 'card': UI.cardToast(e.color, e.name); break;
        case 'sentoff': UI.pushComment('🟥 ' + e.name + ' IS SENT OFF!'); break;
        case 'harshcall': UI.pushComment('😬 That looks harsh on the fouled side!'); break;
        case 'offside': UI.pushComment('🚩 Offside — ' + e.name); break;
        case 'sub': UI.pushComment('🔄 ' + e.name + ' replaces ' + e.outName); break;
        case 'fight':
          UI.pushComment(e.refFight ? '🥊 HE GOES FOR THE REFEREE!!' : '🥊 BRAWL! The players pile in!');
          break;
        case 'fightend': {
          const cs = e.cards;
          if (cs.length) UI.pushComment('📋 ' + cs.length + ' card' + (cs.length > 1 ? 's' : '') + ' shown after the brawl');
          else UI.pushComment('👮 The referee separates them');
          break;
        }
        case 'var':
          if (e.result === 'checking') UI.showVAR('checking');
          if (e.result === 'disallowed') { UI.showVAR('result', '❌ GOAL DISALLOWED — OFFSIDE'); UI.pushComment('📺 VAR: goal disallowed!'); }
          if (e.result === 'confirmed') { UI.showVAR('result', '✅ GOAL CONFIRMED'); UI.pushComment('📺 VAR: goal stands!'); }
          break;
        case 'phase': break;
      }
      Commentator.event(e, this.match);
    }
    Commentator.quip(this.match);
    if (this._replayTimer > 0) {
      this._replayTimer -= dt;
      if (this._replayTimer <= 0) {
        this.renderer.startReplay(this.match, 5.5);
        this._replayTimer = 0;
      }
    }
  },

  /* ---------- match lifecycle ---------- */
  startMatchCore(homeId, awayId, opts, onEnd) {
    const userTeam = opts.userTeam !== undefined ? opts.userTeam : -1;
    this.match = new Match(homeId, awayId, {
      halfLen: SETTINGS.halfLen, difficulty: SETTINGS.difficulty, userTeam,
    });
    this.renderer.buildTeams(this.match);
    this.renderer.setCameraMode(SETTINGS.camera);
    this.renderer.skipReplay && this.renderer.replay && this.renderer.skipReplay();
    this._htShown = false; this._ftShown = false; this._replayTimer = 0;
    this.paused = false; this.acc = 0;
    this.mode = opts.mode || 'quick';
    this.onMatchEnd = onEnd || null;
    this._ftLabel = opts.ftLabel;
    UI.beginMatchUI(this.match);
    if (this.controls.fightBtn) this.controls.fightBtn.style.display = 'none';
    UI.show('screen-match');
    SFX.resume();
  },

  _afterMatch() {
    const cb = this.onMatchEnd;
    const m = this.match;
    this.match = null;
    this.onMatchEnd = null;
    if (cb) cb(m);
    else { UI.renderMenu(); UI.show('screen-menu'); }
  },

  startQuick(homeId, awayId) {
    this.startMatchCore(homeId, awayId, { userTeam: 0, mode: 'quick', ftLabel: 'MAIN MENU' }, null);
  },

  quitMatch() {
    if (this.match) { this.match.abandon(); this.match = null; }
    this.renderer.showAllPlayers();
    UI.renderMenu();
    UI.show('screen-menu');
  },

  pauseToggle() {
    if (!this.match || this.match.finished) return;
    this.paused = !this.paused;
    if (this.paused) {
      UI.showPause();
      if (PFAds.shouldShowOnPause()) {
        PFAds.showInterstitial('pause', () => { /* back to pause menu */ });
      }
    } else UI.hidePause();
    SFX.click();
  },

  /* ---------- CUP ---------- */
  newCup(userTeamId) {
    const others = TEAMS.map(t => t.id).filter(id => id !== userTeamId);
    for (let i = others.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [others[i], others[j]] = [others[j], others[i]]; }
    const field = [userTeamId].concat(others.slice(0, 7));
    for (let i = field.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [field[i], field[j]] = [field[j], field[i]]; }
    const ties = [[], [], []];
    for (let i = 0; i < 4; i++) ties[0].push({ a: field[i * 2], b: field[i * 2 + 1], ga: null, gb: null, done: false, pens: null });
    this.cup = { userTeam: userTeamId, ties, champion: null };
    Store.set('pf26_cup', this.cup);
    UI.renderCup(this.cup);
    UI.show('screen-cup');
    UI.toast('Cup draw complete — good luck!');
  },

  cupUserTie(round) {
    const r = round !== undefined ? round : this._cupRound();
    return this.cup.ties[r].find(t => !t.done && (t.a === this.cup.userTeam || t.b === this.cup.userTeam)) || null;
  },
  _cupRound() {
    for (let r = 0; r < 3; r++) if (this.cup.ties[r].length && this.cup.ties[r].some(t => !t.done)) return r;
    for (let r = 2; r >= 0; r--) if (this.cup.ties[r].length) return r;
    return 0;
  },
  cupNextUserTie() {
    if (this.cup.champion !== null) return null;
    const r = this._cupRound();
    return this.cupUserTie(r);
  },

  cupPlayUserTie() {
    const tie = this.cupNextUserTie();
    if (!tie) return;
    const userIsHome = tie.a === this.cup.userTeam;
    const homeId = tie.a, awayId = tie.b;
    this.startMatchCore(homeId, awayId, {
      userTeam: userIsHome ? 0 : 1, mode: 'cup', ftLabel: 'BACK TO BRACKET',
    }, (m) => {
      tie.ga = m.score[0]; tie.gb = m.score[1];
      tie.scorers = m.scorers;
      if (tie.ga === tie.gb) {
        this._pendingTie = tie;
        this._startShootoutForTie(homeId, awayId, userIsHome ? 0 : 1);
        return;
      }
      this._cupAfterUserTie();
    });
  },

  _startShootoutForTie(homeId, awayId, userTeamIdx) {
    UI.el('ftOverlay').classList.remove('show');
    this.startPenalties(homeId, awayId, userTeamIdx, () => {
      const so = this.shootout;
      const g0 = so.kicks[0].filter(r => r === 'goal').length;
      const g1 = so.kicks[1].filter(r => r === 'goal').length;
      const tie = this._pendingTie;
      tie.pens = [g0, g1];
      this.shootout = null;
      this.match = null;
      this.mode = 'cup';
      this._cupAfterUserTie();
    });
  },

  _cupAfterUserTie() {
    const tie = this._pendingTie;
    this._pendingTie = null;
    if (tie) {
      tie.done = true;
      const userLost = (tie.a === this.cup.userTeam && (tie.gb > tie.ga || (tie.pens && tie.pens[1] > tie.pens[0]))) ||
        (tie.b === this.cup.userTeam && (tie.ga > tie.gb || (tie.pens && tie.pens[0] > tie.pens[1])));
      // simulate the rest of the round, then advance
      this.cupSimRound();
      if (userLost) {
        Store.set('pf26_cup', this.cup);
        const champ = this.cupChampion();
        UI.renderCup(this.cup);
        UI.show('screen-cup');
        if (champ !== null) { Store.set('pf26_cup', this.cup); UI.showTrophy(champ, 'CUP TOURNAMENT — you were knocked out earlier', () => { this.cup = null; }); }
        else UI.toast('You are out of the cup — rest of the bracket simulated');
        return;
      }
    }
    this.cupAdvanceIfRoundDone();
    const champ = this.cupChampion();
    Store.set('pf26_cup', this.cup);
    UI.renderCup(this.cup);
    UI.show('screen-cup');
    if (champ !== null) {
      if (champ === this.cup.userTeam) {
        Store.remove('pf26_cup');
        UI.showTrophy(champ, 'CUP WINNERS 🏆 — UNDEFEATED RUN COMPLETE', () => { this.cup = null; });
      } else {
        UI.toast(TEAMS[champ].name + ' won the cup');
      }
    }
  },

  cupSimRound() {
    const r = this._cupRound();
    for (const tie of this.cup.ties[r]) {
      if (tie.done) continue;
      const res = simulateResult(tie.a, tie.b, Math.floor(Math.random() * 1000));
      tie.ga = res.gh; tie.gb = res.ga;
      if (tie.ga === tie.gb) {
        // shootout sim: team with higher rating slightly favoured
        const pa = 3 + Math.floor(Math.random() * 3), pb = 3 + Math.floor(Math.random() * 3);
        tie.pens = pa === pb ? [pa + 1, pb] : [pa, pb];
        const edge = TEAMS[tie.a].rating - TEAMS[tie.b].rating;
        if (edge > 4 && Math.random() < 0.6) tie.pens = [tie.pens[0] + 1, tie.pens[1]];
        if (edge < -4 && Math.random() < 0.6) tie.pens = [tie.pens[0], tie.pens[1] + 1];
      }
      tie.done = true;
    }
  },

  cupAdvanceIfRoundDone() {
    const r = this._cupRound();
    const round = this.cup.ties[r];
    if (round.some(t => !t.done)) return;
    const winners = round.map(t => {
      if (t.ga > t.gb) return t.a;
      if (t.gb > t.ga) return t.b;
      return (t.pens[0] > t.pens[1]) ? t.a : t.b;
    });
    if (r === 2) { this.cup.champion = winners[0]; return; }
    const next = [];
    for (let i = 0; i < winners.length; i += 2) next.push({ a: winners[i], b: winners[i + 1], ga: null, gb: null, done: false, pens: null });
    this.cup.ties[r + 1] = next;
  },

  cupChampion() {
    return (this.cup.champion !== null && this.cup.champion !== undefined) ? this.cup.champion : null;
  },

  /* ---------- SEASON ---------- */
  newSeason(userTeamId) {
    const ids = TEAMS.map(t => t.id);
    const single = roundRobin(ids);
    const all = single.concat(single.map(round => round.map(p => ({ h: p.a, a: p.h }))));
    const fixtures = all.map((round, ri) => round.map(p => ({ round: ri, h: p.h, a: p.a, gh: null, ga: null, played: false, scorers: [] })));
    this.season = { userTeam: userTeamId, fixtures, round: 0, complete: false };
    Store.set('pf26_season', this.season);
    UI.renderSeason(this.season);
    UI.show('screen-season');
    UI.toast('Season started — 46 rounds. Good luck!');
  },

  seasonNextFixture(season) {
    for (let r = season.round; r < 46; r++) {
      const f = season.fixtures[r].find(x => !x.played && (x.h === season.userTeam || x.a === season.userTeam));
      if (f) return f;
    }
    return null;
  },

  seasonPlayNext() {
    const f = this.seasonNextFixture(this.season);
    if (!f) { UI.toast('Season complete!'); return; }
    const userIsHome = f.h === this.season.userTeam;
    this.startMatchCore(f.h, f.a, {
      userTeam: userIsHome ? 0 : 1, mode: 'season', ftLabel: 'BACK TO LEAGUE',
    }, (m) => {
      f.gh = m.score[0]; f.ga = m.score[1]; f.played = true;
      f.scorers = m.scorers;
      this._seasonAfterRound();
    });
  },

  seasonSimUserMatch() {
    const f = this.seasonNextFixture(this.season);
    if (!f) { UI.toast('Season complete!'); return; }
    const res = simulateResult(f.h, f.a, this.season.round * 13 + f.h);
    f.gh = res.gh; f.ga = res.ga; f.played = true; f.scorers = res.scorers;
    UI.toast('Result: ' + TEAMS[f.h].short + ' ' + res.gh + ' - ' + res.ga + ' ' + TEAMS[f.a].short);
    this._seasonAfterRound();
  },

  _seasonAfterRound() {
    // simulate all unplayed matches of the current round
    const r = this.season.round;
    for (const f of this.season.fixtures[r]) {
      if (f.played) continue;
      const res = simulateResult(f.h, f.a, r * 31 + f.h * 7 + f.a);
      f.gh = res.gh; f.ga = res.ga; f.played = true; f.scorers = res.scorers;
    }
    this.season.round = r + 1;
    if (this.season.round >= 46) this.season.complete = true;
    Store.set('pf26_season', this.season);
    const table = this.seasonTable(this.season);
    if (this.season.complete) {
      const champ = table[0].id;
      UI.renderSeason(this.season);
      UI.show('screen-season');
      if (champ === this.season.userTeam) {
        Store.remove('pf26_season');
        UI.showTrophy(champ, 'LEAGUE CHAMPIONS 🏆 — 46 GAMES DONE', () => { this.season = null; });
      } else {
        UI.toast(TEAMS[champ].name + ' won the league');
      }
    } else {
      UI.renderSeason(this.season);
      UI.show('screen-season');
    }
  },

  seasonTable(season) {
    const rows = {};
    for (const t of TEAMS) rows[t.id] = { id: t.id, p: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0 };
    for (const round of season.fixtures) {
      for (const f of round) {
        if (!f.played) continue;
        const H = rows[f.h], A = rows[f.a];
        H.p++; A.p++; H.gf += f.gh; H.ga += f.ga; A.gf += f.ga; A.ga += f.gh;
        if (f.gh > f.ga) { H.w++; H.pts += 3; A.l++; }
        else if (f.gh < f.ga) { A.w++; A.pts += 3; H.l++; }
        else { H.d++; A.d++; H.pts++; A.pts++; }
      }
    }
    return Object.values(rows).sort((a, b) => b.pts - a.pts || (b.gf - b.ga) - (a.gf - a.ga) || b.gf - a.gf);
  },

  seasonScorers(season) {
    const map = {};
    for (const round of season.fixtures) {
      for (const f of round) {
        if (!f.played) continue;
        for (const s of f.scorers) {
          const teamId = s.team === 0 ? f.h : f.a;
          const key = teamId + '|' + s.name;
          if (!map[key]) map[key] = { teamId, name: s.name, goals: 0 };
          map[key].goals++;
        }
      }
    }
    return Object.values(map).sort((a, b) => b.goals - a.goals);
  },

  /* ---------- PENALTIES ---------- */
  startPenalties(homeId, awayId, userTeamIdx, onEnd) {
    this.mode = 'penalties';
    this._soOnEnd = onEnd || null;
    this._soEndT = 0;
    // build meshes via a stub match (never stepped)
    this.match = new Match(homeId, awayId, { halfLen: 9999, difficulty: SETTINGS.difficulty, userTeam: -1 });
    this.renderer.buildTeams(this.match);
    this.renderer.setCameraMode(SETTINGS.camera);
    this.shootout = new Shootout(homeId, awayId, {
      userTeam: userTeamIdx !== undefined ? userTeamIdx : 0,
      difficulty: SETTINGS.difficulty,
    });
    UI.beginShootoutUI(this.shootout);
    UI.bindShootoutAim(this.shootout);
    UI.show('screen-match');
    SFX.resume();
  },

  stepShootout(dt) {
    const so = this.shootout;
    if (!so) return;
    // AI turn pacing
    if (so.state === 'aim' && !so.isUserShooting() && !so.isUserKeeping()) {
      this._soAutoT -= dt;
      if (this._soAutoT <= 0) { so.beginShot(); this._soAutoT = 1.2 + Math.random(); }
    } else if (so.state !== 'aim') {
      this._soAutoT = 1.4 + Math.random();
    }
    // fallback: user keeping but never picked → random dive
    if (so.state === 'aim' && so.isUserKeeping()) {
      this._soKeepT = (this._soKeepT || 5) - dt;
      if (this._soKeepT <= 0) { UI.shootoutKeeperPick(so, pickR(['L', 'C', 'R'])); }
    } else this._soKeepT = 5;
    so.step(dt);
    for (const e of so.takeEvents()) {
      switch (e.t) {
        case 'aimstart': UI.updateShootoutDots(so); break;
        case 'shot': UI.updateShootoutDots(so); break;
        case 'goal': UI.pushComment('⚽ CONVERTED — ' + e.name); UI.updateShootoutDots(so); break;
        case 'save': UI.pushComment('🧤 SAVED! ' + e.name); UI.updateShootoutDots(so); break;
        case 'miss': UI.pushComment('😅 MISSED! ' + e.name); UI.updateShootoutDots(so); break;
        case 'result':
          UI.showShootoutResult(so);
          this._soEndT = 2.6;
          break;
      }
    }
    this.renderer.syncShootout(dt, so, this.match);
    if (this._soEndT > 0) {
      this._soEndT -= dt;
      if (this._soEndT <= 0) {
        UI.el('soResult').classList.remove('show');
        this.renderer.showAllPlayers();
        UI.endShootoutUI();
        const cb = this._soOnEnd;
        if (cb) cb();
        else {
          // standalone: back to menu
          this.shootout = null; this.match = null; this.mode = null;
          UI.renderMenu(); UI.show('screen-menu');
        }
      }
    }
  },
};

/* round-robin (circle method, team 0 fixed) */
function roundRobin(ids) {
  const n = ids.length;
  const list = ids.slice();
  const rounds = [];
  for (let r = 0; r < n - 1; r++) {
    const pairs = [];
    for (let i = 0; i < n / 2; i++) {
      const h = list[i], a = list[n - 1 - i];
      if (r % 2 === 0) pairs.push({ h, a }); else pairs.push({ h: a, a: h });
    }
    rounds.push(pairs);
    const rest = list.slice(1);
    rest.unshift(rest.pop());
    for (let i = 0; i < n - 1; i++) list[i + 1] = rest[i];
  }
  return rounds;
}
