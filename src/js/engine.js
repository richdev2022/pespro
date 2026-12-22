/* ============================================================
   PRO FOOTBALL 2026 — engine.js
   Match simulation: physics, AI, keeper, restarts, fouls,
   replay buffer + penalty shootout. Pure JS (no THREE).
   ============================================================ */
'use strict';

const FIELD = {
  L: 105, W: 68, hL: 52.5, hW: 34,
  goalHalf: 3.66, goalH: 2.44, boxD: 16.5, boxHalf: 20.15,
  ballR: 0.32,
};

const DIFFS = [
  { name: 'AMATEUR', cpuSpeed: 0.90, react: 0.45, passErr: 1.7, shotErr: 1.6, press: 0.70, gk: 0.82 },
  { name: 'PRO',     cpuSpeed: 0.97, react: 0.28, passErr: 1.0, shotErr: 1.0, press: 1.00, gk: 1.00 },
  { name: 'LEGEND',  cpuSpeed: 1.06, react: 0.16, passErr: 0.55, shotErr: 0.65, press: 1.30, gk: 1.18 },
];

let PLAYER_ID = 0;

class MatchPlayer {
  constructor(squadEntry, team, slot) {
    this.id = PLAYER_ID++;
    this.d = squadEntry;            // squad data (name, pace, ratings...)
    this.team = team;               // 0 | 1
    this.slot = slot;               // formation slot [x, y] attack-relative
    this.role = squadEntry.pos;     // GK/DF/MF/FW
    this.isGK = squadEntry.pos === 'GK';
    this.x = 0; this.z = 0; this.vx = 0; this.vz = 0;
    this.face = 0;                  // yaw: dir = (sin(face), cos(face))
    this.tx = 0; this.tz = 0;       // AI target
    this.stamina = 1;
    this.kickCd = 0; this.tackleCd = 0; this.stumbleT = 0;
    this.diveT = 0; this.diveZ = 0;
    this.thinkT = Math.random() * 0.3;
    this.holdT = 0;                 // keeper holding ball
    this.runPhase = Math.random() * Math.PI * 2; // renderer anim
    this.pressRole = 0;             // 0 none, 1 first presser, 2 second
    this.support = 0;               // 1/2 = support runner for owner
    this.anger = 0;                 // 0..1 — builds when fouled / harsh calls; enables FIGHT
    this.yellows = 0;               // bookings; 2 yellows → red
    this.sentOff = false;           // red-carded: removed from play
  }
  get speedMax() {
    const pace = this.d.pace;
    const base = 5.6 + (pace / 100) * 2.6;
    const st = 0.72 + 0.28 * this.stamina;
    return base * st;
  }
}

class Match {
  /* opts: { halfLen: sec, difficulty: 0|1|2, userTeam: -1|0|1 } */
  constructor(homeId, awayId, opts) {
    const o = opts || {};
    this.homeId = homeId; this.awayId = awayId;
    this.diff = DIFFS[clamp(o.difficulty !== undefined ? o.difficulty : 1, 0, 2)];
    this.userTeam = (o.userTeam === 0 || o.userTeam === 1) ? o.userTeam : -1;
    this.halfLen = (o.halfLen || 180); // real seconds per half
    this.teams = [this._mkTeam(homeId, 0, +1), this._mkTeam(awayId, 1, -1)];
    this.players = [];
    this.reds = [0, 0];
    this.cards = { yellow: [0, 0], red: [0, 0] };
    this.subsUsed = [3, 3];
    this.bench = [[], []];
    this.buildTeams();
    this.ball = { x: 0, y: FIELD.ballR, z: 0, vx: 0, vy: 0, vz: 0, owner: null, lastTouch: null, lastTouchTeam: 0 };
    this.score = [0, 0];
    this.clock = 0; this.half = 1;
    this.phase = 'kickoff'; this.phaseT = 0;
    this.kickoffTeam = 0;
    this.stats = { poss: [0.01, 0.01], shots: [0, 0], onTarget: [0, 0], corners: [0, 0], fouls: [0, 0] };
    this.scorers = [];
    this.events = [];
    this.input = { mx: 0, my: 0, sprint: false, pass: false, shoot: false, through: false, switchReq: false };
    this.shootCharge = -1; // -1 idle, else 0..1
    this.autoSwitchT = 0;
    this.pendingRestart = null;
    this.gkAttemptDone = false;
    this.cameraYaw = Math.PI; // default side cam looks -z
    this.records = []; this.recTick = 0;
    this.finished = false;
    this.commentary = '';
    // referee entity (runs loose around play)
    this.ref = { x: -14, z: 10, vx: 0, vz: 0, face: 0, runPhase: 0 };
    // discipline & drama
    this.fightData = null;              // active brawl
    this.varT = 0; this.varOutcome = null;
    this._lastPass = null;              // for offside: {team, x, z, line, passer}
    this.input.fightReq = false;
    this._setupKickoff(0);
  }

  _mkTeam(id, idx, dir) {
    const T = TEAMS[id];
    return { id, idx, dir, data: T, squad: getSquad(id), formation: T.form, color: T.kit };
  }

  buildTeams() {
    PLAYER_ID = 0;
    for (const T of this.teams) {
      const slots = FORMATIONS[T.formation];
      const need = { DF: 0, MF: 0, FW: 0 };
      for (let i = 1; i < slots.length; i++) need[['DF', 'MF', 'FW'][i <= 4 ? 0 : i <= 8 ? 1 : 2]]++;
      // formation slot->role map by index (GK=0, then DF..., MF..., FW...)
      const roleByIdx = slots.map((s, i) => i === 0 ? 'GK' : i <= 4 ? 'DF' : i <= 8 ? 'MF' : 'FW');
      const avail = T.squad.slice().sort((a, b) => b.rating - a.rating);
      const used = new Set();
      const pickBest = (role) => {
        for (const p of avail) if (!used.has(p) && p.pos === role) { used.add(p); return p; }
        for (const p of avail) if (!used.has(p)) { used.add(p); return p; }
      };
      slots.forEach((slot, i) => {
        const sq = pickBest(roleByIdx[i]);
        this.players.push(new MatchPlayer(sq, T.idx, slot));
      });
      // bench = squad entries that did not make the XI (clear per-match flags)
      for (const e of T.squad) e._used = false;
      this.bench[T.idx] = T.squad.filter(p => !used.has(p)).slice(0, 7);
    }
    if (this.userTeam >= 0) this.controlled = this.players.find(p => p.team === this.userTeam && p.role === 'FW') ||
      this.players.find(p => p.team === this.userTeam && !p.isGK);
  }

  /* ---------- helpers ---------- */
  teamOf(idx) { return this.teams[idx]; }
  goalX(teamIdx) { return FIELD.hL * this.teams[teamIdx].dir; }   // attacking goal
  ownGoalX(teamIdx) { return -FIELD.hL * this.teams[teamIdx].dir; }
  gameMinute() { return this.half === 1 ? this.clock : 45 + this.clock; }
  emit(t, data) { this.events.push(Object.assign({ t, minute: this.gameMinute() }, data)); }

  playerHome(p) {
    const T = this.teams[p.team];
    const adv = clamp(T.dir * this.ball.x, -18, 22);
    const defending = (this.ball.owner ? this.ball.owner.team : this.ball.lastTouchTeam) !== p.team;
    const lineFactor = p.role === 'DF' ? (defending ? 0.30 : 0.42) : p.role === 'MF' ? (defending ? 0.45 : 0.60) : 0.50;
    const compress = defending ? 0.86 : 1;
    const bx = T.dir * (p.slot[0] * 46 + adv * lineFactor);
    const bz = p.slot[1] * 30 * compress + this.ball.z * 0.22;
    const gx = clamp(bx, -FIELD.hL + 2, FIELD.hL - 2);
    return { x: gx, z: clamp(bz, -FIELD.hW + 1.5, FIELD.hW - 1.5) };
  }

  nearestToBall(teamIdx, excludeGK, exclude) {
    let best = null, bd = 1e9;
    for (const p of this.players) {
      if (p.team !== teamIdx || p.isGK && excludeGK || p.sentOff) continue;
      if (exclude && exclude.has(p)) continue;
      const d = dist2d(p.x, p.z, this.ball.x, this.ball.z);
      if (d < bd) { bd = d; best = p; }
    }
    return best;
  }

  /* ---------- input (user) ---------- */
  setInput(i) { this.input = i; }

  _stickWorld() {
    // map screen stick (mx right+1, my up+1) to world via camera yaw
    const sy = Math.sin(this.cameraYaw), cy = Math.cos(this.cameraYaw);
    // forward f=(sy, cy); right r=(-cy, sy)
    const wx = sy * this.input.my + (-cy) * this.input.mx;
    const wz = cy * this.input.my + (sy) * this.input.mx;
    return { x: wx, z: wz };
  }

  /* ---------- main step ---------- */
  step(dt) {
    SFXtick && 0; // no-op guard
    if (this.finished) return;
    this.phaseT += dt;
    switch (this.phase) {
      case 'kickoff': this._stepKickoff(dt); break;
      case 'play': this._stepPlay(dt); break;
      case 'restart': this._stepRestart(dt); break;
      case 'goal': this._stepGoal(dt); break;
      case 'fight': this._stepFight(dt); break;
      case 'var': this._stepVar(dt); break;
      case 'halftime': case 'fulltime': return; // wait for UI
    }
    this._record();
  }

  _record() {
    this.recTick++;
    if (this.recTick % 3 !== 0 || this.phase === 'goal') return;
    const arr = new Float32Array(22 * 2 + 3);
    for (let i = 0; i < this.players.length; i++) { const p = this.players[i]; arr[i * 2] = p.x; arr[i * 2 + 1] = p.z; }
    const n = this.players.length;
    arr[n * 2] = this.ball.x; arr[n * 2 + 1] = this.ball.y; arr[n * 2 + 2] = this.ball.z;
    this.records.push(arr);
    if (this.records.length > 260) this.records.shift();
  }

  takeEvents() { const e = this.events; this.events = []; return e; }

  /* ---------- kickoff ---------- */
  _setupKickoff(kickingTeam) {
    this.kickoffTeam = kickingTeam;
    for (const p of this.players) {
      if (p.sentOff) continue;
      const h = this.playerHome(p);
      // keep everyone in own half at kickoff
      const T = this.teams[p.team];
      p.x = T.dir > 0 ? Math.min(h.x, -2) : Math.max(h.x, 2);
      p.z = h.z; p.vx = 0; p.vz = 0;
      p.face = T.dir > 0 ? Math.PI / 2 : -Math.PI / 2;
      p.face = Math.atan2(T.dir, 0);
      p.diveT = 0; p.stumbleT = 0; p.holdT = 0;
    }
    const starters = this.players.filter(p => p.team === kickingTeam && !p.isGK && !p.sentOff)
      .sort((a, b) => (b.slot[0] - a.slot[0]));
    const starter = starters[0] || this.players.find(p => p.team === kickingTeam && !p.sentOff);
    starter.x = -this.teams[kickingTeam].dir * 0.9; starter.z = 0;
    const b = this.ball;
    b.x = 0; b.y = FIELD.ballR; b.z = 0; b.vx = 0; b.vy = 0; b.vz = 0; b.owner = starter; b.lastTouch = starter; b.lastTouchTeam = kickingTeam;
    this._lastPass = null;
    // referee to a neutral spot
    this.ref.x = clamp(b.x - this.teams[kickingTeam].dir * 12, -45, 45); this.ref.z = 8;
    this.phase = 'kickoff'; this.phaseT = 0;
    if (this.userTeam === kickingTeam && (!this.controlled || this.controlled.sentOff)) {
      this.controlled = starters[1] || starter;
    }
  }

  _stepKickoff(dt) {
    this._updateControlled(dt);
    if (this.phaseT > 1.0) {
      this.emit('whistle', { kind: 'start' });
      this.phase = 'play'; this.phaseT = 0;
      // CPU kickoff: quick tap back
      const owner = this.ball.owner;
      if (owner && owner.team !== this.userTeam) this._aiPass(owner, true);
    }
  }

  /* ---------- play ---------- */
  _stepPlay(dt) {
    // clock
    this.clock += (45 / this.halfLen) * dt;
    if (this.half === 1 && this.clock >= 45) { this.clock = 45; return this._endHalf(); }
    if (this.half === 2 && this.clock >= 45) { this.clock = 45; return this._endMatch(); }

    // possession stat
    const possTeam = this.ball.owner ? this.ball.owner.team : this.ball.lastTouchTeam;
    this.stats.poss[possTeam] += dt;

    this._think(dt);
    this._updateRef(dt);
    this._updateControlled(dt);
    this._updatePlayers(dt);
    this._updateBall(dt);
    this._checkBounds();
    this._autoSwitch(dt);
    this._userFightCheck();
  }

  /* ---------- referee ---------- */
  _updateRef(dt) {
    const b = this.ball, R = this.ref;
    // shadow the ball from ~11m at a slight offset, never inside the ball radius
    const side = b.z >= 0 ? -1 : 1;
    const tx = clamp(b.x - Math.sign(b.x || 1) * 6, -FIELD.hL + 3, FIELD.hL - 3);
    const tz = clamp(b.z + side * 9, -FIELD.hW + 3, FIELD.hW - 3);
    const dx = tx - R.x, dz = tz - R.z;
    const d = Math.hypot(dx, dz) || 1;
    const sp = d > 2 ? Math.min(6.4, d * 0.9) : 0;
    R.vx += ((dx / d) * sp - R.vx) * Math.min(1, 6 * dt);
    R.vz += ((dz / d) * sp - R.vz) * Math.min(1, 6 * dt);
    R.x = clamp(R.x + R.vx * dt, -FIELD.hL - 1, FIELD.hL + 1);
    R.z = clamp(R.z + R.vz * dt, -FIELD.hW - 1, FIELD.hW + 1);
    const s = Math.hypot(R.vx, R.vz);
    if (s > 0.4) R.face = Math.atan2(R.vx, R.vz);
    R.runPhase += s * dt * 2.4;
    // keep out of the ball's path (he's not a defender)
    if (dist2d(R.x, R.z, b.x, b.z) < 1.6 && !b.owner) {
      R.z += (R.z >= 0 ? 1.4 : -1.4);
    }
  }

  _endHalf() {
    this.emit('whistle', { kind: 'end' });
    this.phase = 'halftime'; this.phaseT = 0;
    this.emit('phase', { phase: 'halftime' });
  }

  _endMatch() {
    this.emit('whistle', { kind: 'end' });
    this.phase = 'fulltime'; this.phaseT = 0; this.finished = true;
    this.emit('phase', { phase: 'fulltime' });
  }

  startSecondHalf() {
    this.half = 2; this.clock = 0;
    for (const T of this.teams) T.dir *= -1;
    for (const p of this.players) p.stamina = clamp(p.stamina + 0.35, 0, 1);
    this._cpuAutoSubs(0);
    this._cpuAutoSubs(1);
    this._setupKickoff(1);
    this.emit('phase', { phase: 'secondhalf' });
  }

  /* ---------- substitutions ---------- */
  substitute(outPlayer, benchIdx) {
    const teamIdx = outPlayer.team;
    if (this.subsUsed[teamIdx] <= 0) return false;
    const bench = this.bench[teamIdx];
    const inEntry = bench[benchIdx];
    if (!inEntry || inEntry._used) return false;
    if (outPlayer.isGK !== (inEntry.pos === 'GK')) return false; // like-for-like
    const outName = outPlayer.d.name;
    inEntry._used = true;
    // swap the squad entry in place — formation slot & renderer mesh stay
    outPlayer.d = inEntry;
    outPlayer.role = inEntry.pos;
    outPlayer.stamina = 1;
    outPlayer.yellows = 0;
    this.subsUsed[teamIdx]--;
    this.emit('sub', { team: teamIdx, outName, name: inEntry.name });
    return true;
  }

  _cpuAutoSubs(teamIdx) {
    if (this.userTeam === teamIdx) return; // user manages their own bench
    const onPitch = this.players.filter(p => p.team === teamIdx && !p.isGK && !p.sentOff)
      .sort((a, b) => a.stamina - b.stamina);
    let n = 0;
    for (const p of onPitch) {
      if (this.subsUsed[teamIdx] <= 0 || n >= 2) break;
      const benchIdx = this.bench[teamIdx].findIndex(e => !e._used && e.pos === p.role);
      if (benchIdx >= 0 && p.stamina < 0.72) { this.substitute(p, benchIdx); n++; }
    }
  }

  /* ---------- AI think (team assignments + carrier decisions) ---------- */
  _think(dt) {
    const b = this.ball;
    // press assignments
    for (const T of this.teams) {
      const defending = (b.owner ? b.owner.team : b.lastTouchTeam) !== T.idx;
      const mates = this.players.filter(p => p.team === T.idx && !p.isGK && !p.sentOff);
      mates.sort((a, c) => dist2d(a.x, a.z, b.x, b.z) - dist2d(c.x, c.z, b.x, b.z));
      mates.forEach((p, i) => { p.pressRole = defending && i < (this.diff.press > 1.1 ? 2 : 1) ? i + 1 : 0; p.support = 0; });
      if (!defending && b.owner) {
        // two nearest support runners
        const others = mates.filter(p => p !== b.owner && !p.sentOff);
        others.sort((a, c) => dist2d(a.x, a.z, b.owner.x, b.owner.z) - dist2d(c.x, c.z, b.owner.x, b.owner.z));
        if (others[0]) others[0].support = 1;
        if (others[1]) others[1].support = 2;
      }
    }
    // tempers cool down slowly
    for (const p of this.players) p.anger = Math.max(0, p.anger - dt * 0.012);
    // carrier AI decision
    const owner = b.owner;
    if (owner && owner.team !== this.userTeam) {
      owner.thinkT -= dt;
      if (owner.thinkT <= 0) { owner.thinkT = 0.30 + Math.random() * 0.2; this._aiDecide(owner); }
    }
    // GK think
    for (const p of this.players) {
      if (!p.isGK || p.sentOff) continue;
      p.thinkT -= dt;
      if (p.thinkT <= 0) { p.thinkT = 0.25; this._gkThink(p); }
    }
  }

  _pressureOn(p) {
    let d = 1e9;
    for (const q of this.players) if (q.team !== p.team && !q.isGK) d = Math.min(d, dist2d(q.x, q.z, p.x, p.z));
    return d;
  }

  _aiDecide(owner) {
    const T = this.teams[owner.team];
    const gx = this.goalX(owner.team);
    const dGoal = dist2d(owner.x, owner.z, gx, 0);
    const press = this._pressureOn(owner);
    const isCPU = owner.team !== this.userTeam;
    const speedMul = isCPU ? this.diff.cpuSpeed : 1;

    // shoot?
    if (dGoal < 30 && Math.abs(owner.z) < 20) {
      const blocked = this._laneBlocked(owner.x, owner.z, gx, 0, 0.75);
      const itch = Math.random() < (dGoal < 16 ? 0.85 : 0.45);
      const forced = press < 2.2 && dGoal < 24;
      const speculative = Math.random() < 0.12 && dGoal < 30;
      if ((press < 3.0 && itch) || (!blocked && dGoal < 26 && itch) || forced || dGoal < 14 || speculative) {
        this._aiShoot(owner); return;
      }
    }
    // pass?
    const options = this._passOptions(owner);
    const best = options[0];
    const wantPass = best && best.score > 4.2 && (press < 2.9 || best.score > 9);
    if (wantPass) { this._aiPass(owner); return; }
    // clear if deep & pressed
    if (owner.role === 'DF' && T.dir * owner.x < -25 && press < 2.5) { this._aiClear(owner); return; }
    // dribble
    this._aiDribble(owner, speedMul);
  }

  _passOptions(owner) {
    const T = this.teams[owner.team];
    const out = [];
    for (const m of this.players) {
      if (m.team !== owner.team || m === owner || m.isGK || m.sentOff) continue;
      const d = dist2d(owner.x, owner.z, m.x, m.z);
      if (d < 3 || d > 34) continue;
      const forward = T.dir * (m.x - owner.x);
      const openness = this._minOppDistToLane(owner.x, owner.z, m.x, m.z);
      const mark = this._nearestOppDist(m.x, m.z);
      let score = forward * 0.35 + Math.min(openness, 6) * 1.2 + Math.min(mark, 6) * 0.8 - d * 0.08;
      if (forward < -8) score -= 8;
      if (forward < 0) score -= 2;
      if (m.role === 'FW' && T.dir * m.x > 20) score += 3;
      const err = (owner.d.pass / 100);
      score *= 0.85 + err * 0.3;
      out.push({ m, score, d });
    }
    out.sort((a, b) => b.score - a.score);
    return out;
  }

  _minOppDistToLane(ax, az, bx, bz) {
    let best = 1e9;
    for (const q of this.players) {
      if (q.team === this.ball.owner.team || q.isGK || q.sentOff) continue;
      const vx = bx - ax, vz = bz - az;
      const len2 = vx * vx + vz * vz || 1;
      let t = ((q.x - ax) * vx + (q.z - az) * vz) / len2;
      t = clamp(t, 0, 1);
      const px = ax + vx * t, pz = az + vz * t;
      best = Math.min(best, dist2d(q.x, q.z, px, pz));
    }
    return best;
  }

  _nearestOppDist(x, z, teamIdx) {
    let d = 1e9;
    for (const q of this.players) {
      if (q.team === (teamIdx !== undefined ? teamIdx : this.ball.owner.team) || q.isGK || q.sentOff) continue;
      d = Math.min(d, dist2d(q.x, q.z, x, z));
    }
    return d;
  }

  _laneBlocked(ax, az, bx, bz, radius) {
    return this._minOppDistToLane(ax, az, bx, bz) < radius;
  }

  _aiPass(owner, safe) {
    let target;
    if (safe) {
      const mates = this.players.filter(p => p.team === owner.team && p !== owner && !p.isGK);
      target = mates.sort((a, b) => dist2d(a.x, a.z, owner.x, owner.z) - dist2d(b.x, b.z, owner.x, owner.z))[0];
    } else {
      const opts = this._passOptions(owner);
      target = opts.length ? opts[0].m : null;
    }
    if (!target) { this._aiDribble(owner); return; }
    const T = this.teams[owner.team];
    const press = this._nearestOppDist(owner.x, owner.z, owner.team);
    const errBase = (owner.team === this.userTeam ? 1.0 : this.diff.passErr);
    const lead = clamp(dist2d(owner.x, owner.z, target.x, target.z) / 14, 0.2, 1.4);
    const tx = target.x + target.vx * lead + T.dir * 1.2;
    const tz = target.z + target.vz * lead;
    const err = (1.1 - owner.d.pass / 100) * 3.4 * errBase * (press < 2 ? 1.6 : 1);
    this.kickBallTo(owner, tx + (Math.random() - 0.5) * err, tz + (Math.random() - 0.5) * err, { speed: 13 + dist2d(owner.x, owner.z, tx, tz) * 0.42, loft: false });
    target.tx = tx; target.tz = tz;
  }

  _aiShoot(owner) {
    const gx = this.goalX(owner.team);
    const d = dist2d(owner.x, owner.z, gx, 0);
    const errBase = owner.team === this.userTeam ? 1.0 : this.diff.shotErr;
    const acc = (1 - owner.d.shoot / 110);
    const aimZ = (Math.random() - 0.5) * 5.4 + (Math.random() - 0.5) * acc * 7 * errBase;
    const wild = Math.random() < 0.15 ? 2.6 : 1; // occasional wild attempt → misses, corners
    const power = clamp(0.55 + d / 40 + Math.random() * 0.25, 0.5, 1);
    this._doShoot(owner, power, aimZ, d, false, wild);    this.stats.shots[owner.team]++;
  }

  _aiClear(owner) {
    const T = this.teams[owner.team];
    const tz = (Math.random() - 0.5) * 40;
    this.kickBallTo(owner, owner.x + T.dir * 40, tz, { speed: 24, loft: true });
  }

  _aiDribble(owner, speedMul) {
    const T = this.teams[owner.team];
    const gx = this.goalX(owner.team);
    let dx = gx - owner.x, dz = -owner.z * 0.35;
    const len = Math.hypot(dx, dz) || 1;
    // avoid nearest opponent
    const opp = this.players.filter(q => q.team !== owner.team && !q.isGK && !q.sentOff)
      .sort((a, b) => dist2d(a.x, a.z, owner.x, owner.z) - dist2d(b.x, b.z, owner.x, owner.z))[0];
    if (opp && dist2d(opp.x, opp.z, owner.x, owner.z) < 4.5) {
      const ox = owner.x - opp.x, oz = owner.z - opp.z;
      const side = (owner.z - 0) > 0 ? 1 : -1;
      dx += (-oz) * side * 0.9; dz += (ox) * side * 0.9;
      const l2 = Math.hypot(dx, dz) || 1; dx /= l2; dz /= l2;
    }
    owner.tx = clamp(owner.x + (dx / len) * 10, -FIELD.hL + 1, FIELD.hL - 1);
    owner.tz = clamp(owner.z + (dz / len) * 10, -FIELD.hW + 1, FIELD.hW - 1);
    if (speedMul) owner._cpuSpeedMul = speedMul; else owner._cpuSpeedMul = 1;
  }

  /* ---------- keeper ---------- */
  _gkThink(gk) {
    const T = this.teams[gk.team];
    const ogx = this.ownGoalX(gk.team);
    const b = this.ball;
    if (b.owner === gk) { gk.holdT -= 0.25; if (gk.holdT <= 0) this._gkDistribute(gk); return; }
    // claim loose ball in box
    const inBox = Math.abs(b.x - ogx) < FIELD.boxD + 1 && Math.abs(b.z) < FIELD.boxHalf;
    const free = !b.owner;
    if (free && inBox && b.y < 1.6) {
      const oppNear = this._nearestOppDist(b.x, b.z, gk.team);
      if (oppNear > 2.2 || dist2d(gk.x, gk.z, b.x, b.z) < 3) { gk.tx = b.x; gk.tz = b.z; return; }
    }
    // position on line between ball & goal
    const lineX = ogx + T.dir * clamp(1.2 + Math.max(0, (FIELD.hL - Math.abs(b.x - ogx)) * 0.02), 0, 4);
    const tz = clamp(b.z * 0.42, -FIELD.goalHalf + 0.4, FIELD.goalHalf - 0.4);
    gk.tx = lineX; gk.tz = tz;
    // dive decision
    const towardGoal = (b.vx * T.dir) < -6;
    const dBall = dist2d(gk.x, gk.z, b.x, b.z);
    if (free && towardGoal && dBall < 20 && Math.abs(b.x - ogx) < 18 && Math.abs(b.z) < 8) {
      const tToLine = Math.abs((ogx - b.x) / (b.vx || 0.01));
      const zAt = clamp(b.z + b.vz * tToLine, -7, 7);
      if (Math.abs(zAt) > 1.2 && Math.abs(zAt) < 6.5 && gk.diveT <= 0) {
        gk.diveT = 0.55; gk.diveZ = zAt;
        gk.tx = ogx + T.dir * 0.8; gk.tz = zAt * 0.82;
      }
    }
  }

  _gkDistribute(gk) {
    const T = this.teams[gk.team];
    const mates = this.players.filter(p => p.team === gk.team && p !== gk);
    const pressured = mates.some(m => this._nearestOppDist(m.x, m.z, gk.team) < 3);
    if (pressured || Math.random() < 0.55) {
      // long punt to a forward
      const fws = mates.filter(m => m.role === 'FW' || m.role === 'MF');
      const target = fws[Math.floor(Math.random() * fws.length)] || mates[0];
      this.kickBallTo(gk, target.x + T.dir * 6, target.z, { speed: 23, loft: true });
    } else {
      const cb = mates.filter(m => m.role === 'DF').sort((a, b) => a.slot[0] - b.slot[0])[0] || mates[0];
      this.kickBallTo(gk, cb.x, cb.z, { speed: 14, loft: false });
    }
    gk.holdT = 0;
  }

  /* ---------- user control ---------- */
  _updateControlled(dt) {
    if (this.userTeam < 0 || !this.controlled) return;
    const p = this.controlled;
    const b = this.ball;
    const stick = this._stickWorld();
    const moving = Math.hypot(this.input.mx, this.input.my) > 0.18;
    if (p.stumbleT <= 0) {
      if (moving) {
        p.tx = p.x + stick.x * 10; p.tz = p.z + stick.z * 10;
        p._userSprint = this.input.sprint;
      } else {
        p.tx = p.x; p.tz = p.z; p._userSprint = false;
        if (b.owner === p) { /* shield */ }
      }
    }
    // shooting charge
    if (this.input.shoot && b.owner === p) {
      if (this.shootCharge < 0) this.shootCharge = 0;
      this.shootCharge = Math.min(1, this.shootCharge + dt / 0.85);
    } else if (this.shootCharge >= 0) {
      const power = Math.max(0.25, this.shootCharge);
      this.shootCharge = -1;
      if (b.owner === p) this._userShoot(p, power);
    }
    // instant actions
    if (this.input.pass) { this.input.pass = false; if (b.owner === p) this._userPass(p, false); else this._switchPlayer(); }
    if (this.input.through) { this.input.through = false; if (b.owner === p) this._userPass(p, true); }
    if (this.input.switchReq) { this.input.switchReq = false; if (b.owner !== p) this._switchPlayer(); }
    // defensive tackle
    if (this.input.shoot && b.owner !== p && b.owner && b.owner.team !== p.team && p.tackleCd <= 0) {
      const d = dist2d(p.x, p.z, b.x, b.z);
      if (d < 2.2) this._tackleAttempt(p, b.owner, true);
    }
    // volley / header
    if (this.input.shoot && !b.owner && dist2d(p.x, p.z, b.x, b.z) < 1.9 && b.y > 0.5 && b.y < 2.5 && p.kickCd <= 0) {
      const power = 0.85;
      this._userShoot(p, power); // volley
    }
  }

  _userPass(p, through) {
    const stick = this._stickWorld();
    const T = this.teams[p.team];
    let candidates = this.players.filter(q => q.team === p.team && q !== p && !q.isGK);
    let target = null;
    const hasDir = Math.hypot(this.input.mx, this.input.my) > 0.25;
    if (through) {
      // most advanced teammate in stick direction
      let bestScore = -1e9;
      for (const q of candidates) {
        const dx = q.x - p.x, dz = q.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 3 || d > 45) continue;
        const align = hasDir ? (dx / d) * stick.x + (dz / d) * stick.z : 1;
        if (!hasDir || align > 0.25) {
          const score = align * 10 + T.dir * (q.x - p.x) * 0.25 - d * 0.05;
          if (score > bestScore) { bestScore = score; target = q; }
        }
      }
      if (!target) target = candidates.sort((a, b) => T.dir * (b.x - a.x))[0];
      if (target) {
        const lead = clamp(6 + dist2d(p.x, p.z, target.x, target.z) * 0.25, 6, 14);
        const dirx = (target.x - p.x), dirz = (target.z - p.z);
        const l = Math.hypot(dirx, dirz) || 1;
        const tx = clamp(target.x + (dirx / l) * lead + T.dir * 2, -FIELD.hL + 2, FIELD.hL - 2);
        const tz = clamp(target.z + (dirz / l) * lead, -FIELD.hW + 1, FIELD.hW - 1);
        const d = dist2d(p.x, p.z, tx, tz);
        const loft = d > 26;
        this.kickBallTo(p, tx, tz, { speed: 14 + d * 0.4, loft, leadRun: target });
        target.tx = tx; target.tz = tz;
      }
    } else {
      let bestScore = -1e9;
      for (const q of candidates) {
        const dx = q.x - p.x, dz = q.z - p.z;
        const d = Math.hypot(dx, dz);
        if (d < 1.5 || d > 32) continue;
        const align = hasDir ? (dx / d) * stick.x + (dz / d) * stick.z : (T.dir * dx) / (d || 1);
        const score = align * 12 - d * 0.15 + (hasDir ? 0 : Math.max(0, T.dir * dx) * 0.2);
        if (score > bestScore) { bestScore = score; target = q; }
      }
      if (!target) target = this.nearestToBall(p.team, true, new Set([p]));
      if (target) {
        const d = dist2d(p.x, p.z, target.x, target.z);
        const err = (1.1 - p.d.pass / 100) * 1.6;
        const tx = target.x + target.vx * 0.4 + (Math.random() - 0.5) * err;
        const tz = target.z + target.vz * 0.4 + (Math.random() - 0.5) * err;
        this.kickBallTo(p, tx, tz, { speed: 12 + d * 0.45, loft: false });
        target.tx = tx; target.tz = tz;
      }
    }
  }

  _userShoot(p, power) {
    const gx = this.goalX(p.team);
    const stick = this._stickWorld();
    const d = dist2d(p.x, p.z, gx, 0);
    let aimZ = 0;
    if (Math.hypot(this.input.mx, this.input.my) > 0.2) aimZ = clamp(stick.x * 6.5, -6.5, 6.5);
    const airborne = !this.ball.owner;
    if (airborne) { this.stats.shots[p.team]++; }
    else { this.stats.shots[p.team]++; }
    this._doShoot(p, power, aimZ, d, airborne);
  }

  _doShoot(p, power, aimZ, d, airborne, wild) {
    const gx = this.goalX(p.team);
    const errBase = p.team === this.userTeam ? 1.0 : this.diff.shotErr;
    const acc = (1 - p.d.shoot / 115);
    const err = acc * (0.5 + power * 0.9) * 3.4 * errBase * (1 + d / 45) * (wild || 1);
    const tz = clamp(aimZ + (Math.random() - 0.5) * err, -8, 8);
    const speed = clamp(15 + power * 15 + (airborne ? 2 : 0), 14, 31);
    const b = this.ball;
    b.owner = null; b.lastTouch = p; b.lastTouchTeam = p.team;
    const dx = gx - p.x, dz = tz - p.z;
    const l = Math.hypot(dx, dz) || 1;
    b.vx = (dx / l) * speed; b.vz = (dz / l) * speed;
    let vy = 0.4 + power * 3.4;
    if (d > 18) vy += (d - 18) * 0.10;
    if (power > 0.92 && Math.random() < 0.35) vy += 3.2; // blazed over
    b.vy = clamp(vy, 0.2, 9.5);
    p.kickCd = 0.45; p.face = Math.atan2(dx, dz);
    this.emit('kick', { power });
    SFX.kick && SFX.kick(clamp(speed / 28, 0.2, 1));
    this.gkAttemptDone = false;
    if (Math.abs(tz) < FIELD.goalHalf && d < 30) this.stats.onTarget[p.team]++;
    SFX.setCrowdExcite && SFX.setCrowdExcite(0.4);
  }

  _switchPlayer() {
    if (this.userTeam < 0) return;
    const b = this.ball;
    let targetX = b.x, targetZ = b.z;
    if (!b.owner && Math.abs(b.vy) + Math.abs(b.vx) + Math.abs(b.vz) > 2) {
      targetX = b.x + b.vx * 0.4; targetZ = b.z + b.vz * 0.4;
    }
    let best = null, bd = 1e9;
    for (const q of this.players) {
      if (q.team !== this.userTeam || q === this.controlled) continue;
      if (q.isGK && dist2d(q.x, q.z, b.x, b.z) > 8) continue;
      const d = dist2d(q.x, q.z, targetX, targetZ);
      if (d < bd) { bd = d; best = q; }
    }
    if (best) this.controlled = best;
  }

  _autoSwitch(dt) {
    if (this.userTeam < 0 || !SETTINGS.autoSwitch || !this.controlled) return;
    this.autoSwitchT -= dt;
    if (this.autoSwitchT > 0) return;
    const b = this.ball;
    if (b.owner && b.owner.team === this.userTeam && b.owner !== this.controlled && !b.owner.isGK) {
      this.controlled = b.owner; this.autoSwitchT = 0.3; return;
    }
    if (!b.owner || b.owner.team !== this.userTeam) {
      const near = this.nearestToBall(this.userTeam, true, new Set([this.controlled]));
      if (near && dist2d(near.x, near.z, b.x, b.z) + 3.5 < dist2d(this.controlled.x, this.controlled.z, b.x, b.z)) {
        this.controlled = near; this.autoSwitchT = 0.5;
      }
    }
  }

  /* ---------- players update ---------- */
  _updatePlayers(dt) {
    const b = this.ball;
    for (const p of this.players) {
      if (p.sentOff) continue;
      p.kickCd = Math.max(0, p.kickCd - dt);
      p.tackleCd = Math.max(0, p.tackleCd - dt);
      p.diveT = Math.max(0, p.diveT - dt);
      if (p.stumbleT > 0) { p.stumbleT -= dt; p.vx *= 0.85; p.vz *= 0.85; this._integratePlayer(p, dt); continue; }

      let target = { x: p.tx, z: p.tz };
      if (p !== this.controlled || b.owner !== p) {
        // AI target assignment
        if (p === this.controlled) { /* user-set target above */ }
        else if (p.isGK) { /* set in gkThink */ }
        else if (b.owner === p) { /* carrier drifts to its tx/tz set by aiDecide */ }
        else if (p.pressRole === 1) {
          const T = this.teams[p.team];
          // press ball, goal-side
          const ogx = this.ownGoalX(p.team);
          const gsx = (b.x - ogx) * 0.12;
          target = { x: b.x + b.vx * 0.25 - gsx * 0.2, z: b.z + b.vz * 0.25 };
          if (b.owner && b.owner.team !== p.team && dist2d(p.x, p.z, b.owner.x, b.owner.z) < 2.0 && p.tackleCd <= 0 && p.kickCd <= 0) {
            this._tackleAttempt(p, b.owner, false);
          }
        } else if (p.pressRole === 2) {
          const ogx = this.ownGoalX(p.team);
          target = { x: (b.x + ogx) / 2, z: b.z * 0.6 };
        } else if (b.owner && b.owner.team === p.team && p.support) {
          const o = b.owner;
          const T = this.teams[p.team];
          const side = p.support === 1 ? -1 : 1;
          target = { x: clamp(o.x + T.dir * 8 + Math.abs(o.z) * 0.1, -50, 50), z: clamp(o.z + side * 9, -31, 31) };
        } else {
          target = this.playerHome(p);
          // free ball: nearest unassigned also chase
          if (!b.owner && p === this.nearestToBall(p.team, true, null) && dist2d(p.x, p.z, b.x, b.z) < 20) {
            target = { x: b.x + b.vx * 0.3, z: b.z + b.vz * 0.3 };
          }
        }
      }
      p.tx = target.x; p.tz = target.z;
      this._movePlayer(p, dt);
      this._integratePlayer(p, dt);
    }
  }

  _movePlayer(p, dt) {
    const dx = p.tx - p.x, dz = p.tz - p.z;
    const d = Math.hypot(dx, dz);
    let want = 0, wx = 0, wz = 0;
    if (d > 0.25) {
      wx = dx / d; wz = dz / d;
      want = p.speedMax;
      const sprint = (p === this.controlled && p._userSprint) || (p !== this.controlled && d > 4 && (p.pressRole || b_ownerCheck(this, p)));
      if (sprint) want *= 1.30;
      if (p._cpuSpeedMul && p !== this.controlled) want *= p._cpuSpeedMul;
      if (p === this.controlled && p.team === this.userTeam) { /* user team normal */ }
      else if (p.team !== this.userTeam) want *= this.diff.cpuSpeed;
    }
    const accel = 18;
    p.vx += (wx * want - p.vx) * Math.min(1, accel * dt / Math.max(want, 6));
    p.vz += (wz * want - p.vz) * Math.min(1, accel * dt / Math.max(want, 6));
    // stamina
    const spd = Math.hypot(p.vx, p.vz);
    if (spd > p.speedMax * 1.15) p.stamina = Math.max(0, p.stamina - dt * 0.045);
    else p.stamina = Math.min(1, p.stamina + dt * 0.012);
  }

  _integratePlayer(p, dt) {
    p.x = clamp(p.x + p.vx * dt, -FIELD.hL - 2.5, FIELD.hL + 2.5);
    p.z = clamp(p.z + p.vz * dt, -FIELD.hW - 2.5, FIELD.hW + 2.5);
    const sp = Math.hypot(p.vx, p.vz);
    if (sp > 0.5) p.face = Math.atan2(p.vx, p.vz);
    p.runPhase += sp * dt * 2.4;
  }

  /* ---------- ball ---------- */
  _updateBall(dt) {
    const b = this.ball;
    if (b.owner) {
      const o = b.owner;
      if (o.isGK && o.holdT > 0) { b.x = o.x + Math.sin(o.face) * 0.5; b.z = o.z + Math.cos(o.face) * 0.5; b.y = 1.0; b.vx = b.vy = b.vz = 0; return; }
      const sprinting = (o === this.controlled && o._userSprint) || (o !== this.controlled && o.pressRole !== undefined && Math.hypot(o.vx, o.vz) > o.speedMax);
      const lead = sprinting ? 1.25 : 0.72;
      const k = Math.min(1, dt * 14);
      const bx = o.x + Math.sin(o.face) * lead, bz = o.z + Math.cos(o.face) * lead;
      b.vx = (bx - b.x) / dt * k; b.vz = (bz - b.z) / dt * k;
      b.x += (bx - b.x) * k; b.z += (bz - b.z) * k; b.y = FIELD.ballR;
      // GK catch timing
      if (o.isGK && o.holdT <= 0 && o !== this.controlled) { o.holdT = 1.1; }
      if (o.isGK && o === this.controlled && o.holdT <= 0) { o.holdT = 2.5; } // user GK waits for input, auto after 2.5s
      return;
    }
    // free flight
    b.vy -= 21 * dt;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
    if (b.y <= FIELD.ballR) {
      b.y = FIELD.ballR;
      if (Math.abs(b.vy) > 2.2) { b.vy = -b.vy * 0.52; this.emit('bounce', {}); }
      else b.vy = 0;
      const fr = 1 - 2.0 * dt;
      b.vx *= fr; b.vz *= fr;
    }
    const drag = 1 - 0.10 * dt;
    b.vx *= drag; b.vz *= drag;
    const sp = Math.hypot(b.vx, b.vy, b.vz);
    if (sp > 33) { const s = 33 / sp; b.vx *= s; b.vy *= s; b.vz *= s; }

    this._gkSaveCheck(dt);
    this._pickupCheck(dt);
    this._goalCheck();
  }

  _gkSaveCheck(dt) {
    const b = this.ball;
    if (b.owner || this.gkAttemptDone) return;
    for (const gk of this.players) {
      if (!gk.isGK) continue;
      const T = this.teams[gk.team];
      const towardGoal = (b.vx * T.dir) < -4;
      if (!towardGoal) continue;
      const reach = gk.diveT > 0 ? 3.0 : 1.5;
      const d = dist2d(gk.x, gk.z, b.x, b.z);
      if (d < reach && b.y < 2.6) {
        this.gkAttemptDone = true;
        const speed = Math.hypot(b.vx, b.vy, b.vz);
        const skill = (gk.d.keep / 100) * (gk.team === this.userTeam ? 1 : this.diff.gk);
        const distFactor = clamp(1.2 - d / 3.4, 0.15, 1);
        const saveP = clamp(skill * 0.85 * distFactor - speed / 80, 0.10, 0.86);
        if (Math.random() < saveP) {
          if (speed < 17) { b.owner = gk; gk.holdT = 1.2; b.lastTouch = gk; b.lastTouchTeam = gk.team; this.emit('save', { name: gk.d.name, catch: true }); SFX.chantHit(); }
          else { // parry
            if (Math.random() < 0.45) { // fisted behind → corner
              b.vx *= 0.35; b.vz += Math.sign(b.z || 1) * 8; b.vy = Math.abs(b.vy) * 0.3 + 1.5;
            } else {
              b.vx = -b.vx * 0.45 + T.dir * 4; b.vz += (Math.random() - 0.5) * 10; b.vy = Math.abs(b.vy) * 0.4 + 2;
            }
            b.lastTouch = gk; b.lastTouchTeam = gk.team; this.emit('save', { name: gk.d.name, catch: false }); SFX.chantHit();
          }
        } else if (d < 1.2 && Math.random() < 0.5) {
          // clean hands even if roll failed and very close
          b.owner = gk; gk.holdT = 1.2; b.lastTouch = gk; b.lastTouchTeam = gk.team;
        }
        return;
      }
    }
  }

  _pickupCheck(dt) {
    const b = this.ball;
    if (b.owner) return;
    if (b.y > 1.7) return;
    let best = null, bd = 1e9;
    for (const p of this.players) {
      if (p.kickCd > 0 || p.stumbleT > 0 || p.sentOff) continue;
      if (p.isGK && p.holdT > 0) continue;
      const d = dist2d(p.x, p.z, b.x, b.z);
      const r = p.isGK ? 1.4 : 1.05;
      if (d < r && d < bd) { bd = d; best = p; }
    }
    if (best) {
      const speed = Math.hypot(b.vx, b.vz);
      if (speed > 24 && Math.random() < 0.45) {
        // too hot to control: deflect
        b.vx *= -0.3; b.vz *= 0.4; b.vy = Math.abs(b.vy) * 0.5 + 1.5;
        b.lastTouch = best; b.lastTouchTeam = best.team; best.kickCd = 0.3;
        return;
      }
      b.owner = best; b.lastTouch = best; b.lastTouchTeam = best.team;
      b.vx = b.vy = b.vz = 0;
      if (best.isGK && !best.d.keep) best.holdT = 1.0;
      if (best.isGK) best.holdT = best === this.controlled ? 2.5 : 1.1;
      if (this.userTeam >= 0 && best.team === this.userTeam && !best.isGK) this.controlled = best;
      this._offsideCheck(best);
      this.emit('touch', {});
    }
  }

  /* ---------- offside ---------- */
  _offsideLine(teamIdx) {
    // second-most-advanced opposing defender counts the offside line
    const def = this.players.filter(p => p.team !== teamIdx && !p.sentOff)
      .sort((a, b) => this.teams[teamIdx].dir * (b.x - a.x));
    return def.length >= 2 ? def[1].x : def.length ? def[0].x : 0;
  }

  _offsideCheck(receiver) {
    const lp = this._lastPass;
    this._lastPass = null; // any touch ends the pass phase
    if (!SETTINGS.offside || !lp || receiver.team !== lp.team || receiver === lp.passer) return;
    const T = this.teams[lp.team];
    const aheadOfBall = T.dir * (receiver.x - lp.x) > 0.3;
    const aheadOfLine = T.dir * (receiver.x - lp.line) > 0.3;
    if (aheadOfBall && aheadOfLine) {
      this.emit('whistle', { kind: 'foul' });
      this.emit('offside', { name: receiver.d.name, team: lp.team });
      this._beginRestart('freekick', 1 - lp.team, receiver.x, receiver.z);
    }
  }

  _goalCheck() {
    const b = this.ball;
    // posts / crossbar
    for (const side of [-1, 1]) {
      const gx = side * FIELD.hL;
      if (Math.abs(b.x) > FIELD.hL - 0.3 && Math.abs(b.x) < FIELD.hL + 0.5) {
        const postZ = FIELD.goalHalf;
        for (const pz of [-postZ, postZ]) {
          if (Math.abs(b.z - pz) < 0.35 && b.y < FIELD.goalH) {
            b.vx = -b.vx * 0.55; b.x = side * (FIELD.hL - 0.4);
            this.emit('post', {}); SFX.post(); return;
          }
        }
        if (Math.abs(b.z) < FIELD.goalHalf && b.y > FIELD.goalH - 0.25 && b.y < FIELD.goalH + 0.3) {
          b.vy = -Math.abs(b.vy) * 0.5; b.vx = -b.vx * 0.3;
          this.emit('post', {}); SFX.post(); return;
        }
      }
      // GOAL
      if (side * b.x > FIELD.hL + FIELD.ballR && Math.abs(b.z) < FIELD.goalHalf - 0.05 && b.y < FIELD.goalH - 0.05) {
        const scoringTeam = this.teams[0].dir === side ? 0 : 1;
        this._onGoal(scoringTeam); return;
      }
    }
  }

  _onGoal(teamIdx) {
    const b = this.ball;
    const scorer = b.lastTouch && b.lastTouch.team === teamIdx ? b.lastTouch : null;
    this.score[teamIdx]++;
    const name = scorer ? scorer.d.name : 'Own goal';
    if (scorer) scorer.d.goals++;
    this.scorers.push({ team: teamIdx, name, minute: Math.floor(this.gameMinute()) + 1 });
    this.emit('goal', { team: teamIdx, name, minute: Math.floor(this.gameMinute()) + 1, x: b.x, z: b.z });
    SFX.roar(true);
    // frustration after conceding
    for (const p of this.players) if (p.team === 1 - teamIdx && !p.sentOff) p.anger = Math.min(1, p.anger + 0.12);
    this._goalScorer = scorer;
    this._goalConcede = 1 - teamIdx;
    // VAR check gate
    if (SETTINGS.var && Math.random() < 0.12) {
      this.phase = 'var'; this.phaseT = 0; this.varT = 0;
      this.varOutcome = Math.random() < 0.35 ? 'disallowed' : 'confirmed';
      this._varTeam = teamIdx;
      this.emit('var', { result: 'checking', team: teamIdx, name });
      return;
    }
    // celebration targets
    if (scorer) {
      const T = this.teams[teamIdx];
      scorer.tx = clamp(scorer.x + T.dir * 8, -50, 50); scorer.tz = clamp(scorer.z * 0.5 + (scorer.z > 0 ? 12 : -12), -30, 30);
    }
    SFX.whistle('goal');
    this.phase = 'goal'; this.phaseT = 0;
  }

  _stepGoal(dt) {
    // celebration jog
    for (const p of this.players) this._integratePlayer(p, dt);
    if (this._goalScorer) {
      const p = this._goalScorer;
      p.vx += ((p.tx - p.x) * 2 - p.vx) * dt * 3; p.vz += ((p.tz - p.z) * 2 - p.vz) * dt * 3;
      const T = this.teams[p.team];
      for (const q of this.players) {
        if (q.team === p.team && q !== p && !q.isGK) {
          q.vx += ((p.x - q.x) * 0.6 - q.vx) * dt * 2; q.vz += ((p.z - q.z) * 0.6 - q.vz) * dt * 2;
        }
      }
    }
    if (this.phaseT > 3.4) this._setupKickoff(this._goalConcede);
  }

  /* ---------- tackles & fouls ---------- */
  _tackleAttempt(defender, carrier, isUser) {
    defender.tackleCd = 1.0; defender.kickCd = 0.35;
    const d = dist2d(defender.x, defender.z, carrier.x, carrier.z);
    const skill = (defender.d.tackle - carrier.d.drib) / 160;
    let p = 0.42 + skill + (isUser ? 0.08 : 0);
    if (defender.team !== this.userTeam) p *= (0.8 + this.diff.press * 0.25);
    p = clamp(p, 0.10, 0.80);
    // lunge
    const dx = carrier.x - defender.x, dz = carrier.z - defender.z;
    const l = Math.hypot(dx, dz) || 1;
    defender.vx = (dx / l) * 9; defender.vz = (dz / l) * 9;
    if (Math.random() < p) {
      const b = this.ball;
      b.owner = null; b.lastTouch = defender; b.lastTouchTeam = defender.team;
      b.vx = (dx / l) * 4 + (Math.random() - 0.5) * 5; b.vz = (dz / l) * 4 + (Math.random() - 0.5) * 5;
      b.vy = 1.2;
      carrier.stumbleT = 0.5;
      this.emit('tackle', { name: defender.d.name, win: true });
      SFX.setCrowdExcite(0.3);
    } else {
      defender.stumbleT = 0.8;
      this.emit('tackle', { name: defender.d.name, win: false });
      // foul chance
      if (Math.random() < 0.16) this._callFoul(defender, carrier);
    }
  }

  _callFoul(defender, carrier) {
    this.stats.fouls[defender.team]++;
    carrier.anger = Math.min(1, carrier.anger + 0.55);
    for (const p of this.players) if (p.team === carrier.team && p !== carrier && !p.sentOff) p.anger = Math.min(1, p.anger + 0.18);
    defender.anger = Math.min(1, defender.anger + 0.25);
    this.emit('whistle', { kind: 'foul' });
    this.emit('foul', { name: defender.d.name, x: carrier.x, z: carrier.z });
    // discipline: severity roll
    const sev = Math.random();
    if (sev < 0.045 && !defender.isGK) this._book(defender, 'red');
    else if (sev < 0.36) this._book(defender, 'yellow');
    // occasional harsh call against the fouled side → anger fuel
    if (Math.random() < 0.08) {
      for (const p of this.players) if (p.team === carrier.team && !p.sentOff) p.anger = Math.min(1, p.anger + 0.22);
      this.emit('harshcall', { team: carrier.team });
    }
    // CPU teams can snap and start a brawl
    const cpuFights = defender.team !== this.userTeam || carrier.team !== this.userTeam;
    if (cpuFights && !SETTINGS.fightsOff) {
      const instigator = carrier.anger >= defender.anger ? carrier : defender;
      const cp = instigator.team !== this.userTeam ? instigator : (instigator.team === this.userTeam ? null : instigator);
      const prob = this.diff.press > 1.2 ? 0.10 : 0.055;
      if (cp && cp.anger > 0.8 && Math.random() < prob) {
        const victim = cp === carrier ? defender : carrier;
        setTimeout(() => { if (this.phase === 'play') this._beginFight(cp, victim, false); }, 500);
      }
    }
    this._beginRestart('freekick', carrier.team, carrier.x, carrier.z);
  }

  /* ---------- discipline ---------- */
  _book(p, color) {
    if (p.sentOff || p.isGK && color === 'red') return; // keepers only get yellows (arcade guard)
    if (this.reds[p.team] >= 4 && color === 'red') color = 'yellow'; // never below 7-a-side
    this.emit('card', { color, name: p.d.name, team: p.team, minute: this.gameMinute() });
    SFX.whistle('foul');
    if (color === 'yellow') {
      this.cards.yellow[p.team]++;
      p.yellows++;
      if (p.yellows >= 2) return this._book(p, 'red');
    } else {
      this.cards.red[p.team]++;
      this.reds[p.team]++;
      p.sentOff = true;
      if (this.ball.owner === p) this.ball.owner = null;
      if (this.controlled === p) {
        const alt = this.players.find(q => q.team === p.team && !q.sentOff && !q.isGK);
        if (alt) this.controlled = alt;
      }
      this.emit('sentoff', { name: p.d.name, team: p.team });
    }
  }

  /* ---------- fights ---------- */
  fightAvailable() {
    if (SETTINGS.fightsOff || this.phase !== 'play' || this.userTeam < 0 || !this.controlled) return false;
    const p = this.controlled;
    if (p.anger < 0.65 || p.isGK) return false;
    const nearOpp = this.players.some(q => q.team !== p.team && !q.sentOff && dist2d(q.x, q.z, p.x, p.z) < 6);
    const nearRef = dist2d(this.ref.x, this.ref.z, p.x, p.z) < 6;
    return nearOpp || nearRef;
  }

  _userFightCheck() {
    if (this.input.fightReq) {
      this.input.fightReq = false;
      if (this.fightAvailable()) {
        const p = this.controlled;
        // prefer the nearest opponent, but the referee is a valid (costly) target
        let target = null, bd = 1e9, refD = dist2d(this.ref.x, this.ref.z, p.x, p.z);
        for (const q of this.players) {
          if (q.team !== p.team && !q.sentOff) {
            const d = dist2d(q.x, q.z, p.x, p.z);
            if (d < bd) { bd = d; target = q; }
          }
        }
        if (target && bd <= refD) this._beginFight(p, target, false);
        else this._beginFight(p, null, true); // go after the referee
      }
    }
  }

  _beginFight(instigator, target, refFight) {
    if (this.phase !== 'play' || this.fightData) return;
    const cx = instigator.x, cz = instigator.z;
    const participants = [];
    for (const p of this.players) {
      if (p.sentOff || p.isGK) continue;
      if (p === instigator || p === target) { participants.push(p); continue; }
      if (dist2d(p.x, p.z, cx, cz) < 11 && participants.length < 9) participants.push(p);
    }
    this.fightData = {
      t: 0, refFight, instigator, target: target || null,
      cx, cz: refFight ? (this.ref.z * 0.5 + cz * 0.5) : cz,
      participants,
    };
    // everyone converges
    for (const p of participants) { p.tx = cx; p.tz = this.fightData.cz; p._userSprint = false; }
    this.ball.owner = null;
    this.phase = 'fight'; this.phaseT = 0;
    this.emit('fight', { refFight, name: instigator.d.name, team: instigator.team, x: cx, z: this.fightData.cz });
    SFX.setCrowdExcite(1);
    SFX.roar(false);
  }

  _stepFight(dt) {
    const F = this.fightData;
    if (!F) { this.phase = 'play'; return; }
    F.t += dt;
    // converge & shuffle in the dust cloud
    for (const p of F.participants) {
      const wob = Math.sin(F.t * 9 + p.id) * 1.3;
      p.tx = F.cx + wob; p.tz = F.cz + Math.cos(F.t * 8 + p.id * 1.7) * 1.1;
      this._movePlayer(p, dt);
      this._integratePlayer(p, dt);
    }
    if (F.refFight) {
      this.ref.tx = F.cx + 1.5; this.ref.tz = F.cz + 1.5;
      const dx = F.cx - this.ref.x, dz = F.cz - this.ref.z;
      const d = Math.hypot(dx, dz) || 1;
      this.ref.vx = (dx / d) * 5; this.ref.vz = (dz / d) * 5;
      this.ref.x += this.ref.vx * dt; this.ref.z += this.ref.vz * dt;
    }
    if (F.t > 2.7) this._resolveFight();
  }

  _resolveFight() {
    const F = this.fightData;
    this.fightData = null;
    const inst = F.instigator;
    inst.anger = 0;
    for (const p of F.participants) p.anger = Math.max(0, p.anger - 0.55);
    if (F.refFight) {
      // attacking the referee: instant red, opponents get the free kick
      this._book(inst, 'red');
      this.emit('fightend', { refFight: true, cards: ['red'], name: inst.d.name });
      const victimTeam = 1 - inst.team;
      this._beginRestart('freekick', victimTeam, clamp(F.cx, -FIELD.hL + 3, FIELD.hL - 3), F.cz);
      return;
    }
    const r = Math.random();
    const cards = [];
    const victim = F.target && F.target.team !== inst.team ? F.target : F.participants.find(p => p.team !== inst.team);
    if (r < 0.40) { this._book(inst, 'yellow'); this._book(victim, 'yellow'); cards.push('yellow', 'yellow'); }
    else if (r < 0.62) { this._book(inst, 'yellow'); cards.push('yellow'); }
    else if (r < 0.78) { this._book(inst, 'red'); cards.push('red'); }
    else if (r < 0.88) { /* referee separates them — no cards */ }
    else { this._book(inst, 'red'); this._book(victim, 'red'); cards.push('red', 'red'); }
    this.emit('fightend', { refFight: false, cards, name: inst.d.name });
    const victimTeam = victim ? victim.team : 1 - inst.team;
    this._beginRestart('freekick', victimTeam, clamp(F.cx, -FIELD.hL + 3, FIELD.hL - 3), F.cz);
  }

  /* ---------- VAR ---------- */
  _stepVar(dt) {
    this.varT += dt;
    if (this.varT > 2.8) {
      const disallowed = this.varOutcome === 'disallowed';
      const team = this._varTeam;
      this.varOutcome = null;
      if (disallowed) {
        this.score[team] = Math.max(0, this.score[team] - 1);
        if (this.scorers.length && this.scorers[this.scorers.length - 1].team === team) this.scorers.pop();
        this.emit('var', { result: 'disallowed', team });
        SFX.whistle('foul');
        this._setupKickoff(1 - team);
      } else {
        this.emit('var', { result: 'confirmed', team });
        SFX.whistle('goal');
        this.phase = 'goal'; this.phaseT = 0;
      }
    }
  }

  /* ---------- out of bounds & restarts ---------- */
  _checkBounds() {
    const b = this.ball;
    if (b.owner) return;
    if (Math.abs(b.z) > FIELD.hW + FIELD.ballR) {
      const team = 1 - b.lastTouchTeam;
      const x = clamp(b.x, -FIELD.hL + 2, FIELD.hL - 2);
      const z = Math.sign(b.z) * (FIELD.hW - 0.4);
      this.stats.corners[0] += 0; // placeholder
      this.emit('out', { kind: 'throw', team, x, z });
      this._beginRestart('throw', team, x, z);
      return;
    }
    if (Math.abs(b.x) > FIELD.hL + FIELD.ballR) {
      const side = Math.sign(b.x); // 1 = +x goal line
      const scoringTeam = this.teams[0].dir === side ? 0 : 1;
      const defTeam = 1 - scoringTeam; // team defending that goal
      if (b.lastTouchTeam === defTeam) {
        // corner for attacking team
        const z = Math.sign(b.z || 1) * (FIELD.hW - 0.5);
        this.stats.corners[scoringTeam]++;
        this.emit('out', { kind: 'corner', team: scoringTeam, x: side * (FIELD.hL - 0.5), z });
        this._beginRestart('corner', scoringTeam, side * (FIELD.hL - 0.5), z);
      } else {
        const x = defTeam === 0 ? -this.teams[0].dir * 0 : 0;
        const gx = side * (FIELD.hL - 5);
        this.emit('out', { kind: 'goalkick', team: defTeam, x: gx, z: side * 9 });
        this._beginRestart('goalkick', defTeam, gx, side * 9);
      }
    }
  }

  _beginRestart(kind, team, x, z) {
    this.pendingRestart = { kind, team, x, z };
    this.phase = 'restart'; this.phaseT = 0;
    this._lastPass = null;
    const b = this.ball;
    b.owner = null; b.vx = 0; b.vy = 0; b.vz = 0;
    b.x = clamp(x, -FIELD.hL + 0.5, FIELD.hL - 0.5); b.z = clamp(z, -FIELD.hW + 0.4, FIELD.hW - 0.4); b.y = FIELD.ballR;
    // choose taker
    let taker;
    if (kind === 'goalkick') taker = this.players.find(p => p.team === team && p.isGK);
    else {
      taker = this.players.filter(p => p.team === team && !p.isGK && p !== this.controlled)
        .sort((a, c) => dist2d(a.x, a.z, b.x, b.z) - dist2d(c.x, c.z, b.x, b.z))[0];
      if (!taker) taker = this.nearestToBall(team, true, null);
    }
    this._restartTaker = taker;
    if (taker) { taker.x = b.x - Math.sign(b.x || 1) * 0.8 * (kind === 'corner' ? Math.sign(b.x) : 1); taker.z = b.z + (kind === 'throw' ? Math.sign(b.z) * 0.8 : 0); taker.vx = taker.vz = 0; }
    if (kind === 'corner') {
      // push attackers into box
      const T = this.teams[team];
      let n = 0;
      for (const p of this.players) {
        if (p.team === team && !p.isGK && p !== taker && n < 4) {
          p.x = T.dir * (FIELD.hL - 8 - (n % 2) * 3); p.z = (n < 2 ? -6 : 6) + n * 1.5; n++;
        } else if (p.team !== team && !p.isGK && n >= 0) {
          // defenders mark in box
        }
      }
      n = 0;
      const DT = this.teams[1 - team];
      for (const p of this.players) {
        if (p.team !== team && !p.isGK && n < 5) { p.x = DT.dir * (FIELD.hL - 6 - (n % 3) * 2.5); p.z = -8 + n * 4; n++; }
      }
    }
    if (kind === 'throw') {
      // keep others nearby
    }
    if (kind === 'freekick') {
      // defensive wall when the kick is in shooting range
      const T = this.teams[team];
      const gx = FIELD.hL * T.dir;
      const dGoal = dist2d(b.x, b.z, gx, 0);
      if (dGoal < 32 && Math.abs(b.z) < 22) {
        const toward = { x: gx - b.x, z: 0 - b.z };
        const l = Math.hypot(toward.x, toward.z) || 1;
        const ux = toward.x / l, uz = toward.z / l;   // unit toward goal
        const px = -uz, pz = ux;                       // perpendicular
        const wx = b.x + ux * 9.15, wz = b.z + uz * 9.15;
        const defs = this.players.filter(p => p.team !== team && !p.isGK && !p.sentOff)
          .sort((a, c) => dist2d(a.x, a.z, wx, wz) - dist2d(c.x, c.z, wx, wz)).slice(0, 3);
        defs.forEach((p, i) => {
          p.x = clamp(wx + px * (i - 1) * 0.75, -FIELD.hL + 1, FIELD.hL - 1);
          p.z = clamp(wz + pz * (i - 1) * 0.75, -FIELD.hW + 1, FIELD.hW - 1);
          p.vx = p.vz = 0; p.tx = p.x; p.tz = p.z;
        });
      }
    }
    this.emit('restart', { kind, team, x: b.x, z: b.z });
  }

  _stepRestart(dt) {
    const b = this.ball;
    const R = this.pendingRestart;
    const taker = this._restartTaker;
    // others hold position (mild drift to homes)
    for (const p of this.players) {
      if (p === taker) continue;
      if (p.isGK) this._gkThink(p);
      const h = this.playerHome(p);
      if (R.kind === 'corner') {
        // hold box positions
      } else {
        p.tx = lerp(p.x, h.x, 0.5); p.tz = lerp(p.z, h.z, 0.5);
        this._movePlayer(p, dt);
      }
      this._integratePlayer(p, dt);
    }
    // restart trigger
    let go = false;
    if (R.kind === 'goalkick') {
      if (this.phaseT > 0.9) { this._gkDistribute(taker); go = true; }
    } else if (R.kind === 'corner') {
      if (taker.team === this.userTeam && this.userTeam >= 0) {
        if (this.phaseT > 0.6 && (this.input.pass || this.input.shoot || this.input.through)) {
          this.input.pass = this.input.shoot = this.input.through = false;
          this._doCornerCross(taker); go = true;
        }
      } else if (this.phaseT > 1.2) { this._doCornerCross(taker); go = true; }
    } else {
      // throw-in or free kick
      const T = this.teams[taker.team];
      const gx = FIELD.hL * T.dir;
      const dGoal = R.kind === 'freekick' ? dist2d(b.x, b.z, gx, 0) : 999;
      if (taker.team === this.userTeam && this.userTeam >= 0) {
        if (this.phaseT > 0.4 && (this.input.pass || this.input.shoot || this.input.through)) {
          const wantShot = this.input.shoot && R.kind === 'freekick' && dGoal < 30;
          this.input.pass = this.input.shoot = this.input.through = false;
          this._resumePlay(taker);
          if (wantShot) {
            const stick = this._stickWorld();
            const aimZ = Math.hypot(this.input.mx, this.input.my) > 0.2 ? clamp(stick.x * 6, -6, 6) : 0;
            this._doShoot(taker, 0.8, aimZ, dGoal, false);
            this.stats.shots[taker.team]++;
          } else if (R.kind === 'freekick' && dGoal < 32) {
            this._userPass(taker, true); // ball into the box
          } else {
            this._userPass(taker, false);
          }
          go = true;
        }
        if (this.phaseT > 3.5) { this._resumePlay(taker); go = true; }
      } else {
        if (this.phaseT > 0.9) {
          this._resumePlay(taker);
          if (R.kind === 'freekick' && dGoal < 26 && Math.random() < 0.55) {
            this._doShoot(taker, 0.8, (Math.random() - 0.5) * 5, dGoal, false);
            this.stats.shots[taker.team]++;
          } else this._aiPass(taker, true);
          go = true;
        }
      }
    }
    if (go) {
      b.owner = taker; b.lastTouch = taker; b.lastTouchTeam = taker.team;
      this.phase = 'play'; this.phaseT = 0;
      if (this.userTeam >= 0 && taker.team === this.userTeam) this.controlled = taker;
      this.pendingRestart = null;
    } else {
      // keep ball attached to taker visually
      if (taker) { b.x = taker.x; b.z = taker.z; b.y = FIELD.ballR; }
    }
  }

  _resumePlay(taker) {
    const b = this.ball;
    b.owner = taker; b.lastTouch = taker; b.lastTouchTeam = taker.team;
    this.phase = 'play'; this.phaseT = 0;
    this.pendingRestart = null;
    if (this.userTeam >= 0 && taker.team === this.userTeam && !taker.isGK) this.controlled = taker;
  }

  _doCornerCross(taker) {
    const T = this.teams[taker.team];
    const gx = this.goalX(taker.team);
    const tz = (Math.random() - 0.5) * 8;
    const tx = gx - T.dir * 9;
    this.kickBallTo(taker, tx, tz, { speed: 17, loft: true, height: 6.5 });
    // send a runner to meet it
    const runners = this.players.filter(p => p.team === taker.team && !p.isGK && p !== taker);
    const r = runners.sort((a, b) => dist2d(b.x, b.z, tx, tz) - dist2d(a.x, a.z, tx, tz))[0];
    if (r) { r.tx = tx; r.tz = tz; }
  }

  /* shared kick: set ball in flight toward point */
  kickBallTo(p, tx, tz, opts) {
    const b = this.ball;
    const o = opts || {};
    const dx = tx - p.x, dz = tz - p.z;
    const d = Math.hypot(dx, dz) || 1;
    const speed = o.speed || 15;
    b.owner = null;
    b.lastTouch = p; b.lastTouchTeam = p.team;
    b.vx = (dx / d) * speed; b.vz = (dz / d) * speed;
    if (o.loft) {
      const t = d / speed;
      b.vy = clamp(0.5 * 21 * t * (o.height ? (1 - 0.5) : 0.55) + 3.2, 3, 10.5);
    } else b.vy = 0.35;
    b.x = p.x + (dx / d) * 0.6; b.z = p.z + (dz / d) * 0.6;
    p.kickCd = 0.4; p.face = Math.atan2(dx, dz);
    // record for the offside flag
    if (SETTINGS.offside) this._lastPass = { team: p.team, x: b.x, z: b.z, line: this._offsideLine(p.team), passer: p };
    else this._lastPass = null;
    this.emit('kick', { power: speed / 30 });
    this.gkAttemptDone = false;
    SFX.kick && SFX.kick(clamp(speed / 28, 0.2, 1));
    if (o.leadRun) { o.leadRun.tx = tx; o.leadRun.tz = tz; }
  }

  /* goal replay access: returns [{ball, players}] interpolated later by renderer */
  getReplayFrames(seconds) {
    const n = Math.min(this.records.length, Math.round(seconds / (1 / 20)));
    return this.records.slice(this.records.length - n);
  }

  /* quit mid-match (forfeit) */
  abandon() { this.finished = true; this.phase = 'fulltime'; this.emit('phase', { phase: 'abandoned' }); }
}

function b_ownerCheck(match, p) {
  const b = match.ball;
  return (b.owner && b.owner.team === p.team) || !b.owner ? true : false;
}

/* ---------- SFX hook shim so engine works headless ---------- */
function SFXtick() {}

/* ============================================================
   PENALTY SHOOTOUT (best of 5 + sudden death)
   ============================================================ */
class Shootout {
  constructor(homeId, awayId, opts) {
    const o = opts || {};
    this.homeId = homeId; this.awayId = awayId;
    this.userTeam = (o.userTeam === 0 || o.userTeam === 1) ? o.userTeam : -1;
    this.diff = DIFFS[clamp(o.difficulty !== undefined ? o.difficulty : 1, 0, 2)];
    this.squads = [getSquad(homeId), getSquad(awayId)];
    this.takers = [this._pickTakers(homeId), this._pickTakers(awayId)];
    this.kicks = [[], []]; // results: 'goal' | 'miss' | 'save'
    this.round = 0; this.turn = 0; // turn 0 = home
    this.state = 'pre'; this.stateT = 0;
    this.events = [];
    this.winner = null;
    this.keeperChoice = null;   // user keeper: 'L','C','R'
    this.aim = { nx: 0, ny: 0.5, power: 0.6 };
    this.shotAnim = null; // {from, to, t, dur, result}
    this.emit('start', {});
  }
  emit(t, d) { this.events.push(Object.assign({ t }, d || {})); }
  takeEvents() { const e = this.events; this.events = []; return e; }

  _pickTakers(teamId) {
    const sq = getSquad(teamId).slice().sort((a, b) => (b.shoot + b.rating) - (a.shoot + a.rating));
    return sq.filter(p => p.pos !== 'GK').slice(0, 7);
  }

  kickerName() { return this.takers[this.turn][this.kicks[this.turn].length % this.takers[this.turn].length].name; }
  keeperName(teamIdx) { return this.squads[teamIdx].find(p => p.pos === 'GK').name; }

  isUserShooting() { return this.userTeam === this.turn; }
  isUserKeeping() { return this.userTeam === (1 - this.turn); }

  setAim(nx, ny, power) { this.aim = { nx: clamp(nx, -1, 1), ny: clamp(ny, 0.05, 1), power: clamp(power, 0.15, 1) }; }
  setKeeperChoice(c) { this.keeperChoice = c; }

  beginShot() { // user released aim OR AI turn auto
    this.state = 'shot'; this.stateT = 0;
    const shooting = this.isUserShooting();
    let result, target;
    if (shooting) {
      const a = this.aim;
      const extreme = Math.abs(a.nx) > 0.78;
      const wild = a.power > 0.88 && Math.random() < 0.35;
      const err = (Math.random() - 0.5) * (0.12 + a.power * 0.22);
      const nx = clamp(a.nx + err, -1.25, 1.25);
      target = { nx, ny: clamp(a.ny + (Math.random() - 0.5) * a.power * 0.35, 0, 1.25) };
      const offTarget = Math.abs(nx) > 1.02 || target.ny > 1.02 || wild;
      // keeper AI guess
      const diveSide = Math.random() < 0.12 ? 'C' : (nx < 0 ? 'L' : 'R');
      const correct = (Math.abs(nx) < 0.28 ? diveSide === 'C' : diveSide !== 'C' && Math.sign(nx) === (diveSide === 'L' ? -1 : 1));
      let saveP = offTarget ? 0 : (correct ? clamp(0.72 - Math.abs(nx) * 0.55 - a.power * 0.18, 0.05, 0.8) : 0.06);
      if (extreme && correct) saveP = clamp(saveP * 0.6, 0.03, 0.5);
      const roll = Math.random();
      result = offTarget ? 'miss' : roll < saveP ? 'save' : 'goal';
      this.shotAnim = { nx, ny: target.ny, power: a.power, keeper: diveSide, result };
    } else {
      // AI shoots against user keeper
      const difficultyBias = this.diff.gk;
      const nx = (Math.random() < 0.5 ? -1 : 1) * (0.35 + Math.random() * 0.72);
      const ny = 0.15 + Math.random() * 0.75;
      const offTarget = Math.random() < 0.16 || Math.abs(nx) > 1.02;
      const choice = this.keeperChoice || (Math.random() < 0.14 ? 'C' : (nx < 0 ? 'L' : 'R'));
      const correct = (Math.abs(nx) < 0.28 ? choice === 'C' : Math.sign(nx) === (choice === 'L' ? -1 : 1));
      let saveP = offTarget ? 0 : (correct ? clamp(0.68 - Math.abs(nx) * 0.45, 0.1, 0.75) * difficultyBias : 0.05);
      const roll = Math.random();
      result = offTarget ? 'miss' : roll < saveP ? 'save' : 'goal';
      this.shotAnim = { nx, ny, power: 0.7 + Math.random() * 0.25, keeper: choice, result };
      this.keeperChoice = null;
    }
    this._pendingResult = result;
    this.emit('shot', { turn: this.turn, anim: this.shotAnim });
  }

  step(dt) {
    this.stateT += dt;
    if (this.state === 'pre' && this.stateT > 1.2) { this.state = 'aim'; this.stateT = 0; this.emit('aimstart', { turn: this.turn }); }
    else if (this.state === 'shot' && this.stateT > 1.5) { this._resolveKick(); }
    else if (this.state === 'result' && this.stateT > 1.6) { this._next(); }
  }

  _resolveKick() {
    const r = this._pendingResult;
    this.kicks[this.turn].push(r);
    const name = this.kickerName();
    this.emit(r === 'goal' ? 'goal' : r === 'save' ? 'save' : 'miss', { turn: this.turn, name });
    if (r === 'goal') SFX.roar(true); else SFX.chantHit();
    this.state = 'result'; this.stateT = 0;
  }

  _next() {
    if (this.winner !== null) return;
    // check decided
    const k0 = this.kicks[0], k1 = this.kicks[1];
    const g = (arr) => arr.filter(r => r === 'goal').length;
    const rem0 = Math.max(0, 5 - k0.length), rem1 = Math.max(0, 5 - k1.length);
    if (k0.length >= 5 && k1.length >= 5) {
      if (g(k0) !== g(k1)) this.winner = g(k0) > g(k1) ? 0 : 1;
      else if (k0.length === k1.length && k0.length >= 5) {
        // sudden death continues pairwise
        if (k0.length === k1.length && g(k0) !== g(k1)) this.winner = g(k0) > g(k1) ? 0 : 1;
      }
    } else {
      if (g(k0) > g(k1) + rem1) this.winner = 0;
      if (g(k1) > g(k0) + rem0) this.winner = 1;
    }
    if (this.winner !== null) { this.emit('result', { winner: this.winner }); return; }
    // alternate
    if (k0.length === k1.length) this.turn = 0; else this.turn = 1;
    this.state = 'aim'; this.stateT = 0;
    this.emit('aimstart', { turn: this.turn });
  }

  /* auto-play AI turn after UI delay */
  autoTurn() {
    if (!this.isUserShooting() && this.state === 'aim') {
      // small think delay handled by UI
      this.beginShot();
    }
  }
}
