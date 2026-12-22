/* ============================================================
   PRO FOOTBALL 2026 — ui.js
   Screens, HUD, radar, overlays, shootout UI, trophy.
   ============================================================ */
'use strict';

const UI = {
  sel: { picked: [null, null], stage: 0, mode: 'quick' },
  comments: [],
  confettiRAF: null,

  el(id) { return document.getElementById(id); },

  show(id) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    const sc = this.el(id);
    if (sc) sc.classList.add('active');
  },

  toast(msg, ms) {
    const t = this.el('toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(this._toastT);
    this._toastT = setTimeout(() => t.classList.remove('show'), ms || 2200);
  },

  /* ================= MAIN MENU ================= */
  renderMenu() {
    const user = TEAMS[SETTINGS.userTeamId] || TEAMS[0];
    this.el('menuFav').textContent = 'FAVOURITE CLUB: ' + user.name.toUpperCase();
  },

  /* ================= SETTINGS ================= */
  renderSettings() {
    const s = SETTINGS;
    const seg = (id, options, current, label) => {
      return `<div class="setrow"><div class="setlabel">${label}</div><div class="seg" data-set="${id}">` +
        options.map(o => `<div class="segopt ${o.v === current ? 'on' : ''}" data-v="${o.v}">${o.t}</div>`).join('') +
        `</div></div>`;
    };
    this.el('settingsBody').innerHTML =
      seg('sound', [{ t: 'OFF', v: false }, { t: 'ON', v: true }], s.sound, 'SOUND') +
      seg('volume', [{ t: '30%', v: 0.3 }, { t: '60%', v: 0.6 }, { t: '80%', v: 0.8 }, { t: '100%', v: 1 }], s.volume, 'VOLUME') +
      seg('difficulty', [{ t: 'AMATEUR', v: 0 }, { t: 'PRO', v: 1 }, { t: 'LEGEND', v: 2 }], s.difficulty, 'DIFFICULTY') +
      seg('halfLen', [{ t: '2 MIN', v: 120 }, { t: '3 MIN', v: 180 }, { t: '4 MIN', v: 240 }, { t: '5 MIN', v: 300 }], s.halfLen, 'MATCH LENGTH') +
      seg('camera', [{ t: 'DYNAMIC', v: 'dynamic' }, { t: 'BROADCAST', v: 'broadcast' }, { t: 'SIDE', v: 'far' }, { t: 'VERTICAL', v: 'vertical' }], s.camera, 'CAMERA') +
      seg('radar', [{ t: 'OFF', v: false }, { t: 'ON', v: true }], s.radar, 'RADAR') +
      seg('autoSwitch', [{ t: 'OFF', v: false }, { t: 'ON', v: true }], s.autoSwitch, 'AUTO SWITCH') +
      seg('commentary', [{ t: 'OFF', v: false }, { t: 'ON', v: true }], s.commentary, 'COMMENTATOR') +
      seg('offside', [{ t: 'OFF', v: false }, { t: 'ON', v: true }], s.offside, 'OFFSIDE RULE') +
      seg('var', [{ t: 'OFF', v: false }, { t: 'ON', v: true }], s.var, 'VAR CHECKS') +
      seg('fightsOff', [{ t: 'ON', v: false }, { t: 'OFF', v: true }], s.fightsOff, 'BRAWLS') +
      seg('quality', [{ t: 'AUTO', v: 'auto' }, { t: 'HIGH', v: 'high' }], s.quality, 'QUALITY');
    this.el('settingsBody').querySelectorAll('.segopt').forEach(opt => {
      opt.addEventListener('click', () => {
        const key = opt.parentElement.dataset.set;
        let v = opt.dataset.v;
        if (v === 'true') v = true; else if (v === 'false') v = false; else if (!isNaN(parseFloat(v)) && key !== 'camera') v = parseFloat(v);
        SETTINGS[key] = v;
        saveSettings();
        SFX.applySettings();
        Commentator.applySettings();
        if (App.renderer && App.renderer.setCameraMode) App.renderer.setCameraMode(SETTINGS.camera);
        SFX.click();
        this.renderSettings();
      });
    });
  },

  /* ================= TEAM SELECT ================= */
  showTeamSelect(mode) {
    this.sel = { picked: [null, null], stage: 0, mode };
    const titles = { quick: 'QUICK MATCH', cup: 'CUP TOURNAMENT', season: 'SEASON LEAGUE', penalties: 'SHOOTOUT' };
    this.el('tsTitle').textContent = titles[mode];
    this.el('tsAutoNote').textContent = (mode === 'cup' || mode === 'season')
      ? 'Your opponents are drawn automatically from all 24 clubs.' : '';
    this.renderTeamGrid();
    this.el('tsOppRow').style.display = (mode === 'cup' || mode === 'season') ? 'none' : 'flex';
    this.updateTeamSelectPanel();
    this.show('screen-teamselect');
  },

  renderTeamGrid() {
    const grid = this.el('tsGrid');
    grid.innerHTML = '';
    TEAMS.forEach(t => {
      const d = document.createElement('div');
      d.className = 'teamcard' + (this.sel.picked[0] === t.id || this.sel.picked[1] === t.id ? ' picked' : '');
      d.innerHTML = `<div class="kit" style="background:linear-gradient(135deg, ${t.kit} 55%, ${t.kit2} 55%)"></div>
        <div class="tc-info"><div class="tc-name">${t.name}</div><div class="tc-sub">${t.country} · ${t.form}</div></div>
        <div class="tc-rating">${t.rating}</div>
        <div class="tc-stars">${'★'.repeat(Math.floor(teamStars(t.rating)))}${teamStars(t.rating) % 1 ? '⯨' : ''}</div>`;
      d.addEventListener('click', () => {
        SFX.click();
        const stage = this.sel.stage;
        if (this.sel.picked[1 - stage] === t.id) return;
        this.sel.picked[stage] = t.id;
        if (this.sel.stage === 0 && this.sel.mode === 'quick' && this.sel.picked[1] === null) this.sel.stage = 1;
        SETTINGS.userTeamId = this.sel.picked[0] !== null ? this.sel.picked[0] : SETTINGS.userTeamId;
        saveSettings();
        this.updateTeamSelectPanel();
        this.renderTeamGrid();
      });
      grid.appendChild(d);
    });
  },

  updateTeamSelectPanel() {
    const p0 = this.sel.picked[0], p1 = this.sel.picked[1];
    const fill = (elId, teamId, label) => {
      const el = this.el(elId);
      if (teamId === null) { el.innerHTML = `<div class="vs-kit empty"></div><div class="vs-name">${label}</div><div class="vs-sub">— pick a club —</div>`; return; }
      const t = TEAMS[teamId];
      el.innerHTML = `<div class="vs-kit" style="background:linear-gradient(135deg, ${t.kit} 55%, ${t.kit2} 55%)"></div>
        <div class="vs-name">${t.name}</div><div class="vs-sub">${t.country} · OVR ${t.rating}</div>`;
    };
    fill('tsHome', p0, 'YOUR TEAM');
    fill('tsAway', p1, 'OPPONENT');
    this.el('tsStage').textContent = p0 === null ? 'SELECT YOUR TEAM' : (this.sel.mode === 'quick' && p1 === null ? 'SELECT OPPONENT' : 'READY');
    const canStart = p0 !== null && (this.sel.mode !== 'quick' || p1 !== null);
    this.el('tsStart').classList.toggle('disabled', !canStart);
  },

  teamSelectRandom() {
    const r1 = Math.floor(Math.random() * 24);
    let r2 = Math.floor(Math.random() * 24);
    if (this.sel.mode === 'quick') { while (r2 === r1) r2 = Math.floor(Math.random() * 24); }
    this.sel.picked = [r1, this.sel.mode === 'quick' ? r2 : null];
    SETTINGS.userTeamId = r1; saveSettings();
    this.sel.stage = 1;
    this.updateTeamSelectPanel();
    this.renderTeamGrid();
    SFX.click();
  },

  /* ================= MATCH HUD ================= */
  beginMatchUI(match) {
    document.getElementById('touchLayer').style.display = '';
    this.el('soAimZone').classList.remove('active');
    this.el('shootoutUI').classList.remove('show');
    const h = this.el('hudHome'), a = this.el('hudAway');
    const T0 = match.teams[0].data, T1 = match.teams[1].data;
    this.el('hudHomeName').textContent = T0.short;
    this.el('hudAwayName').textContent = T1.short;
    this.el('hudHomeChip').style.background = T0.kit;
    this.el('hudAwayChip').style.background = T1.kit;
    this.el('hudScore').textContent = '0 - 0';
    this.el('hudClock').textContent = '00:00';
    this.el('hudHalf').textContent = '1ST';
    this.el('ticker').textContent = '';
    this.el('radar').style.display = SETTINGS.radar ? 'block' : 'none';
    this.el('goalBanner').classList.remove('show');
    this.el('replayTag').classList.remove('show');
    this.el('matchIntro').classList.add('show');
    const names = (t) => getSquad(t.id).filter(p => p.pos !== 'GK').sort((a, b) => b.rating - a.rating).slice(0, 3).map(p => p.name).join(', ');
    this.el('introHome').innerHTML = `<div class="intro-kit" style="background:linear-gradient(135deg, ${T0.kit} 55%, ${T0.kit2} 55%)"></div>
      <div class="intro-name">${T0.name}</div><div class="intro-sub">★ ${teamStars(T0.rating)} · ${T0.form}</div><div class="intro-key">${names(match.teams[0])}</div>`;
    this.el('introAway').innerHTML = `<div class="intro-kit" style="background:linear-gradient(135deg, ${T1.kit} 55%, ${T1.kit2} 55%)"></div>
      <div class="intro-name">${T1.name}</div><div class="intro-sub">★ ${teamStars(T1.rating)} · ${T1.form}</div><div class="intro-key">${names(match.teams[1])}</div>`;
    setTimeout(() => this.el('matchIntro').classList.remove('show'), 2400);
    this.el('shootoutUI').classList.remove('show');
    this.el('matchUI').classList.remove('hidden');
  },

  pushComment(text) {
    const t = this.el('ticker');
    t.textContent = text;
    t.classList.remove('pop'); void t.offsetWidth; t.classList.add('pop');
  },

  updateHUD(match, dt) {
    this.el('hudScore').textContent = match.score[0] + ' - ' + match.score[1];
    this.el('hudClock').textContent = fmtClock(match.gameMinute());
    this.el('hudHalf').textContent = match.half === 1 ? '1ST' : '2ND';
    if (match.shootCharge >= 0 && App.controls) App.controls.setPower(match.shootCharge);
    else if (App.controls) App.controls.setPower(0);
    if (SETTINGS.radar) this.drawRadar(match);
    if (match.controlled) {
      this.el('hudPlayer').textContent = match.controlled.d.name.toUpperCase();
      this.el('hudPlayerBar').style.width = Math.round(match.controlled.stamina * 100) + '%';
      this.el('hudAngerBar').style.width = Math.round(match.controlled.anger * 100) + '%';
    }
    if (App.controls && App.controls.fightBtn) {
      const avail = match.fightAvailable();
      App.controls.fightBtn.style.display = avail ? 'flex' : 'none';
    }
  },

  drawRadar(match) {
    const cv = this.el('radar');
    const g = cv.getContext('2d');
    const W = cv.width, H = cv.height;
    g.clearRect(0, 0, W, H);
    g.fillStyle = 'rgba(8,14,26,0.72)';
    g.fillRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,0.5)';
    g.lineWidth = 1;
    g.strokeRect(4, 4, W - 8, H - 8);
    g.beginPath(); g.moveTo(W / 2, 4); g.lineTo(W / 2, H - 4); g.stroke();
    const px = (x) => 4 + (x + FIELD.hL) / 105 * (W - 8);
    const pz = (z) => 4 + (z + FIELD.hW) / 68 * (H - 8);
    for (const p of match.players) {
      const T = match.teams[p.team].data;
      g.fillStyle = p === match.controlled ? '#00e676' : (p.isGK ? '#c9a227' : T.kit);
      g.beginPath(); g.arc(px(p.x), pz(p.z), p === match.controlled ? 3.2 : 2.3, 0, Math.PI * 2); g.fill();
    }
    const b = match.ball;
    g.fillStyle = '#fff';
    g.beginPath(); g.arc(px(b.x), pz(b.z), 2.6, 0, Math.PI * 2); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.8)';
    g.beginPath(); g.arc(px(b.x), pz(b.z), 4.4, 0, Math.PI * 2); g.stroke();
  },

  goalBanner(teamIdx, name, minute) {
    const gb = this.el('goalBanner');
    const T = App.match.teams[teamIdx].data;
    gb.innerHTML = `<div class="goal-word">GOAL!</div><div class="goal-who">${name.toUpperCase()} · ${minute}'</div><div class="goal-team">${T.name.toUpperCase()}</div>`;
    gb.classList.add('show');
    setTimeout(() => gb.classList.remove('show'), 2600);
  },

  statsRows(match) {
    const st = match.stats;
    const row = (label, a, b) => `<div class="statrow"><div class="statv">${a}</div><div class="statl">${label}</div><div class="statv">${b}</div></div>`;
    const poss0 = Math.round(st.poss[0] / (st.poss[0] + st.poss[1]) * 100);
    return row('POSSESSION', poss0 + '%', (100 - poss0) + '%') +
      row('SHOTS', st.shots[0], st.shots[1]) +
      row('ON TARGET', st.onTarget[0], st.onTarget[1]) +
      row('CORNERS', st.corners[0], st.corners[1]) +
      row('FOULS', st.fouls[0], st.fouls[1]);
  },

  showHalftime(match) {
    const sc = this.el('htScore');
    sc.textContent = match.score[0] + ' - ' + match.score[1];
    this.el('htStats').innerHTML = this.statsRows(match);
    this.el('htScorers').innerHTML = match.scorers.map(s => `${s.minute}' ${s.name} (${s.team === 0 ? match.teams[0].data.short : match.teams[1].data.short})`).join('<br>') || 'No goals yet';
    PFAds.fillBanner(this.el('htAd'), 'halftime-banner');
    this.renderSubs(match);
    this.el('subsPanel').style.display = 'none';
    this.el('htSubs').style.display = match.userTeam >= 0 && match.subsUsed[match.userTeam] > 0 ? 'block' : 'none';
    this.el('htOverlay').classList.add('show');
  },

  /* ---------- substitutions panel ---------- */
  renderSubs(match) {
    const teamIdx = match.userTeam;
    const wrap = this.el('subsPanel');
    if (teamIdx < 0) { wrap.innerHTML = ''; return; }
    const xi = match.players.filter(p => p.team === teamIdx && !p.isGK && !p.sentOff)
      .sort((a, b) => a.stamina - b.stamina);
    const bench = match.bench[teamIdx];
    wrap.innerHTML = `<div class="subs-title">SUBSTITUTIONS (${match.subsUsed[teamIdx]} LEFT) — tap a player, then a bench player</div>
      <div class="subs-cols">
        <div class="subs-col" id="subXI">${xi.map((p, i) =>
          `<div class="subrow ${p.anger > 0.6 ? 'sub-angry' : ''}" data-xi="${match.players.indexOf(p)}">
             <span class="subname">${p.d.name}</span><span class="subpos">${p.role}</span>
             <div class="subbar"><div style="width:${Math.round(p.stamina * 100)}%"></div></div></div>`).join('')}</div>
        <div class="subs-col" id="subBench">${bench.map((b, i) =>
          `<div class="subrow bench ${b._used ? 'sub-used' : ''}" data-bench="${i}">
             <span class="subname">${b.name}</span><span class="subpos">${b.pos}</span>
             <span class="subrating">${b.rating}</span></div>`).join('')}</div>
      </div>`;
    let pickedXI = null;
    wrap.querySelectorAll('[data-xi]').forEach(el => {
      el.addEventListener('click', () => {
        wrap.querySelectorAll('[data-xi]').forEach(x => x.classList.remove('sel'));
        el.classList.add('sel');
        pickedXI = parseInt(el.dataset.xi, 10);
      });
    });
    wrap.querySelectorAll('[data-bench]').forEach(el => {
      el.addEventListener('click', () => {
        if (pickedXI === null) { UI.toast('Tap a player on the pitch first'); return; }
        const benchIdx2 = parseInt(el.dataset.bench, 10);
        const inName = match.bench[teamIdx][benchIdx2] ? match.bench[teamIdx][benchIdx2].name : '';
        const ok = match.substitute(match.players[pickedXI], benchIdx2);
        if (ok) { SFX.click(); UI.toast(inName + ' is ON — fresh legs');
          UI.renderSubs(match); }
        else UI.toast('Substitution not possible (wrong position or none left)');
      });
    });
  },

  showFulltime(match, onContinue, continueLabel) {
    const T0 = match.teams[0].data, T1 = match.teams[1].data;
    this.el('ftTitle').textContent = 'FULL TIME';
    this.el('ftScore').innerHTML = `<span class="ft-team">${T0.short}</span> <b>${match.score[0]} - ${match.score[1]}</b> <span class="ft-team">${T1.short}</span>`;
    this.el('ftStats').innerHTML = this.statsRows(match);
    const scorers = match.scorers.map(s => `${s.minute}' ${s.name} (${s.team === 0 ? T0.short : T1.short})`).join('<br>') || 'No goals';
    this.el('ftScorers').innerHTML = scorers;
    const btn = this.el('ftContinue');
    btn.textContent = continueLabel || 'CONTINUE';
    btn.onclick = () => { SFX.click(); this.el('ftOverlay').classList.remove('show'); onContinue(); };
    this.el('ftOverlay').classList.add('show');
  },

  showPause() {
    PFAds.fillBanner(this.el('pauseAd'), 'pause-banner');
    this.el('pauseOverlay').classList.add('show');
  },
  hidePause() { this.el('pauseOverlay').classList.remove('show'); },

  /* ---------- card toast ---------- */
  cardToast(color, name) {
    const t = this.el('cardToast');
    const rect = t.querySelector('.cardrect');
    rect.style.background = color === 'red' ? '#e11d48' : '#fbbf24';
    t.querySelector('.cardname').textContent = name.toUpperCase() + (color === 'red' ? ' — RED CARD' : ' — YELLOW CARD');
    t.classList.add('show');
    clearTimeout(this._cardT);
    this._cardT = setTimeout(() => t.classList.remove('show'), 2600);
  },

  /* ---------- VAR overlay ---------- */
  showVAR(state, detail) {
    const v = this.el('varOverlay');
    if (state === 'checking') {
      this.el('varStatus').textContent = 'REVIEWING INCIDENT…';
      v.classList.add('show');
    } else if (state === 'result') {
      this.el('varStatus').textContent = detail;
      setTimeout(() => v.classList.remove('show'), 1400);
    } else v.classList.remove('show');
  },

  /* ---------- sponsored interstitial ---------- */
  showSponsored(context, onDone) {
    const so = this.el('sponsoredOverlay');
    this.el('spNote').textContent = context === 'halftime'
      ? 'Half-time break brought to you by METRICOREX.'
      : 'Break brought to you by METRICOREX.';
    so.classList.add('show');
    const btn = this.el('spContinue');
    btn.onclick = () => { SFX.click(); so.classList.remove('show'); onDone && onDone(); };
  },

  /* ================= SHOOTOUT UI ================= */
  beginShootoutUI(so) {
    this.el('matchUI').classList.add('hidden');
    document.getElementById('touchLayer').style.display = 'none';
    this.el('soAimZone').classList.add('active');
    const su = this.el('shootoutUI');
    su.classList.add('show');
    this.el('soHomeChip').style.background = TEAMS[so.homeId].kit;
    this.el('soAwayChip').style.background = TEAMS[so.awayId].kit;
    this.el('soHomeName').textContent = TEAMS[so.homeId].short;
    this.el('soAwayName').textContent = TEAMS[so.awayId].short;
    this.updateShootoutDots(so, []);
    this.el('soResult').classList.remove('show');
    this._soAim = { nx: 0, ny: 0.5, power: 0, active: false };
    this._soAimBound = false;
  },

  endShootoutUI() {
    document.getElementById('touchLayer').style.display = '';
    this.el('soAimZone').classList.remove('active');
    this.el('shootoutUI').classList.remove('show');
    this.el('matchUI').classList.remove('hidden');
  },

  updateShootoutDots(so, pending) {
    // dots: up to current needed rounds + sudden death
    const maxRounds = Math.max(5, so.kicks[0].length, so.kicks[1].length);
    const dotRow = (arr, extra) => {
      let html = '';
      for (let i = 0; i < Math.max(5, arr.length + (extra ? 1 : 0)); i++) {
        const r = arr[i];
        const cls = r === 'goal' ? 'd-goal' : r === 'save' || r === 'miss' ? 'd-miss' : (i === arr.length ? 'd-next' : 'd-todo');
        html += `<div class="sodot ${cls}">${r === 'goal' ? '●' : r ? '✕' : '·'}</div>`;
      }
      return html;
    };
    this.el('soDotsHome').innerHTML = dotRow(so.kicks[0]);
    this.el('soDotsAway').innerHTML = dotRow(so.kicks[1]);
    this.el('soScore').textContent = so.kicks[0].filter(r => r === 'goal').length + ' - ' + so.kicks[1].filter(r => r === 'goal').length;
    const shooting = so.isUserShooting();
    const keeping = so.isUserKeeping();
    const inf = this.el('soInfo');
    if (so.state === 'aim') {
      if (shooting) inf.textContent = 'DRAG ON SCREEN TO AIM · HOLD TO CHARGE · RELEASE TO SHOOT';
      else if (keeping) inf.textContent = 'PICK YOUR DIVE BEFORE THE SHOT!';
      else inf.textContent = TEAMS[so.turn === 0 ? so.homeId : so.awayId].name + ' are shooting...';
    } else if (so.state === 'shot') {
      inf.textContent = keeping ? 'KEEPER DIVES...' : '...';
    }
    this.el('soKeeperBtns').style.display = keeping && so.state === 'aim' ? 'flex' : 'none';
    const kickerTeam = so.turn === 0 ? TEAMS[so.homeId] : TEAMS[so.awayId];
    this.el('soKicker').textContent = 'KICK ' + (so.kicks[so.turn].length + 1) + ' — ' + so.kickerName().toUpperCase() + ' (' + kickerTeam.short + ')';
  },

  /* reticle overlay handled via touch on the whole match screen */
  bindShootoutAim(so) {
    const zone = this.el('soAimZone');
    const ret = this.el('soReticle');
    this._soAim = { nx: 0, ny: 0.5, power: 0, active: false, t0: 0 };
    const move = (x, y) => {
      const r = zone.getBoundingClientRect();
      this._soAim.nx = clamp(((x - r.left) / r.width) * 2 - 1, -1, 1);
      this._soAim.ny = clamp(1 - (y - r.top) / r.height, 0.05, 1);
      ret.style.left = (this._soAim.nx * 0.5 + 0.5) * 100 + '%';
      ret.style.top = (1 - this._soAim.ny) * 78 + '%';
      ret.style.display = 'block';
    };
    const down = (e) => {
      if (!so.isUserShooting() || so.state !== 'aim') return;
      e.preventDefault();
      this._soAim.active = true;
      this._soAim.t0 = performance.now();
      const t = e.touches ? e.touches[0] : e;
      move(t.clientX, t.clientY);
    };
    const mv = (e) => {
      if (!this._soAim.active) return;
      e.preventDefault();
      const t = e.touches ? e.touches[0] : e;
      move(t.clientX, t.clientY);
    };
    const up = (e) => {
      if (!this._soAim.active) return;
      e.preventDefault();
      this._soAim.active = false;
      const power = clamp((performance.now() - this._soAim.t0) / 1100, 0.2, 1);
      ret.style.display = 'none';
      if (so.isUserShooting() && so.state === 'aim') {
        so.setAim(this._soAim.nx, this._soAim.ny, power);
        so.beginShot();
      }
    };
    zone.addEventListener('touchstart', down, { passive: false });
    zone.addEventListener('touchmove', mv, { passive: false });
    zone.addEventListener('touchend', up, { passive: false });
    zone.addEventListener('mousedown', down);
    if (!this._soAimBound) {
      this._soAimBound = true;
      window.addEventListener('mousemove', mv);
      window.addEventListener('mouseup', up);
    }
  },

  shootoutKeeperPick(so, choice) {
    so.setKeeperChoice(choice);
    SFX.click();
    // AI shooter goes shortly after
    if (so.state === 'aim' && !so.isUserShooting()) setTimeout(() => { if (so.state === 'aim' && !so.isUserShooting()) so.beginShot(); }, 500 + Math.random() * 900);
  },

  showShootoutResult(so) {
    const win = so.winner;
    const userWin = win === so.userTeam;
    const el = this.el('soResult');
    const T = win === 0 ? TEAMS[so.homeId] : TEAMS[so.awayId];
    el.innerHTML = `<div class="so-res-title">${T.name.toUpperCase()} WIN!</div>
      <div class="so-res-score">${so.kicks[0].filter(r => r === 'goal').length} - ${so.kicks[1].filter(r => r === 'goal').length}</div>`;
    el.classList.add('show');
  },

  /* ================= CUP ================= */
  renderCup(cup) {
    const wrap = this.el('cupBody');
    const roundNames = ['QUARTER-FINALS', 'SEMI-FINALS', 'FINAL'];
    let html = '';
    cup.ties.forEach((round, ri) => {
      html += `<div class="cup-round"><div class="cup-roundname">${roundNames[ri]}</div>`;
      round.forEach((tie, ti) => {
        const A = TEAMS[tie.a], B = TEAMS[tie.b];
        const userTie = tie.a === cup.userTeam || tie.b === cup.userTeam;
        const done = tie.done;
        const winnerA = done && tie.ga > tie.gb, winnerB = done && tie.gb > tie.ga;
        html += `<div class="tie ${done ? 'tie-done' : ''} ${userTie && !done ? 'tie-user' : ''}">
          <div class="tie-team ${winnerA ? 'w' : ''}"><span class="tie-chip" style="background:${A.kit}"></span>${A.name}</div>
          <div class="tie-score">${done ? tie.ga + ' - ' + tie.gb + (tie.pens ? ' (' + tie.pens[0] + '-' + tie.pens[1] + 'p)' : '') : 'vs'}</div>
          <div class="tie-team ${winnerB ? 'w' : ''}"><span class="tie-chip" style="background:${B.kit}"></span>${B.name}</div>
        </div>`;
      });
      html += '</div>';
    });
    if (cup.champion !== null && cup.champion !== undefined) {
      const C = TEAMS[cup.champion];
      html += `<div class="cup-champ">🏆 CHAMPION: <b>${C.name.toUpperCase()}</b></div>`;
    }
    wrap.innerHTML = html;
    const next = App.cupNextUserTie();
    const btnPlay = this.el('cupPlay');
    const btnSim = this.el('cupSimOthers');
    if (cup.champion !== null && cup.champion !== undefined) {
      btnPlay.style.display = 'none'; btnSim.style.display = 'none';
    } else if (next) {
      btnPlay.style.display = 'block';
      const A = TEAMS[next.a], B = TEAMS[next.b];
      btnPlay.textContent = 'PLAY: ' + A.short + ' v ' + B.short;
      btnSim.style.display = 'block';
    } else {
      btnPlay.style.display = 'none';
      btnSim.style.display = 'none';
    }
  },

  /* ================= SEASON ================= */
  renderSeason(season) {
    const table = App.seasonTable(season);
    const rows = table.map((row, i) => {
      const T = TEAMS[row.id];
      const isUser = row.id === season.userTeam;
      return `<div class="trow ${i === 0 ? 'trow-first' : ''} ${isUser ? 'trow-user' : ''}">
        <div class="tpos">${i + 1}</div>
        <div class="tchip" style="background:${T.kit}"></div>
        <div class="tname">${T.name}</div>
        <div class="tstat">${row.p}</div><div class="tstat">${row.w}</div><div class="tstat">${row.d}</div><div class="tstat">${row.l}</div>
        <div class="tstat">${row.gf}:${row.ga}</div><div class="tstat tpts">${row.pts}</div></div>`;
    }).join('');
    this.el('seasonTable').innerHTML =
      `<div class="trow thead"><div class="tpos">#</div><div class="tchip"></div><div class="tname">CLUB</div>
       <div class="tstat">P</div><div class="tstat">W</div><div class="tstat">D</div><div class="tstat">L</div><div class="tstat">GD</div><div class="tstat tpts">PTS</div></div>` + rows;
    // next fixture
    const fx = App.seasonNextFixture(season);
    const nextEl = this.el('seasonNext');
    if (!fx) {
      nextEl.innerHTML = `<div class="season-complete">SEASON COMPLETE — check the final table!</div>`;
      this.el('seasonPlay').style.display = 'none';
      this.el('seasonSim').style.display = 'none';
    } else {
      const A = TEAMS[fx.h], B = TEAMS[fx.a];
      const homeAway = fx.h === season.userTeam ? '(H)' : '(A)';
      nextEl.innerHTML = `<div class="season-next">ROUND ${fx.round + 1}/46 — YOUR NEXT MATCH: <b>${A.short} v ${B.short}</b> ${homeAway}</div>`;
      this.el('seasonPlay').style.display = 'block';
      this.el('seasonSim').style.display = 'block';
      this.el('seasonPlay').textContent = 'PLAY MATCH';
    }
    // scorers
    const scorers = App.seasonScorers(season).slice(0, 10);
    this.el('seasonScorers').innerHTML = scorers.length
      ? scorers.map((s, i) => `<div class="scorerow"><span class="spos">${i + 1}</span> ${s.name} <span class="steam">${TEAMS[s.teamId].short}</span> <b>${s.goals}</b></div>`).join('')
      : '<div class="scorerow">No goals yet</div>';
    this.el('seasonRoundInfo').textContent = 'ROUND ' + (season.round + 1) + ' OF 46';
  },

  /* ================= TROPHY ================= */
  showTrophy(teamId, subtitle, onDone) {
    const T = TEAMS[teamId];
    this.el('trophyTitle').textContent = T.name.toUpperCase();
    this.el('trophySub').textContent = subtitle;
    const btn = this.el('trophyBtn');
    btn.onclick = () => { SFX.click(); this.stopConfetti(); this.show('screen-menu'); this.renderMenu(); onDone && onDone(); };
    this.show('screen-trophy');
    this.startConfetti(T.kit, T.kit2);
    SFX.roar(true);
  },

  startConfetti(color1, color2) {
    const cv = this.el('confetti');
    cv.width = window.innerWidth; cv.height = window.innerHeight;
    const g = cv.getContext('2d');
    const parts = [];
    for (let i = 0; i < 160; i++) {
      parts.push({ x: Math.random() * cv.width, y: -Math.random() * cv.height, vy: 60 + Math.random() * 160, vx: (Math.random() - 0.5) * 60, s: 4 + Math.random() * 7, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 4, c: Math.random() < 0.5 ? color1 : (Math.random() < 0.5 ? color2 : '#c9a227') });
    }
    let last = performance.now();
    const step = (ts) => {
      const dt = Math.min(0.05, (ts - last) / 1000); last = ts;
      g.clearRect(0, 0, cv.width, cv.height);
      for (const p of parts) {
        p.y += p.vy * dt; p.x += p.vx * dt; p.r += p.vr * dt;
        if (p.y > cv.height + 20) { p.y = -20; p.x = Math.random() * cv.width; }
        g.save(); g.translate(p.x, p.y); g.rotate(p.r);
        g.fillStyle = p.c; g.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * 0.6);
        g.restore();
      }
      this.confettiRAF = requestAnimationFrame(step);
    };
    this.confettiRAF = requestAnimationFrame(step);
  },
  stopConfetti() { if (this.confettiRAF) cancelAnimationFrame(this.confettiRAF); this.confettiRAF = null; },
};
