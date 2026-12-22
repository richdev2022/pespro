/* ============================================================
   PRO FOOTBALL 2026 — controls.js
   Touch: floating joystick (left) + action cluster (right).
   Keyboard fallback for desktop testing.
   ============================================================ */
'use strict';

class TouchControls {
  constructor(layer, input) {
    this.layer = layer;
    this.input = input; // shared input object fed to engine
    this.stickId = null;
    this.stickBase = { x: 0, y: 0 };
    this.stickVec = { x: 0, y: 0 };
    this.radius = 58;
    this._buildDom();
    this._bindTouch();
    this._bindKeys();
  }

  _buildDom() {
    this.layer.innerHTML = `
      <div id="stickBase"><div id="stickNub"></div></div>
      <div id="btnCluster">
        <div class="abtn small" id="btnSwitch">SWITCH</div>
        <div class="abtn fight" id="btnFight">FIGHT!</div>
        <div class="abtn small" id="btnSprint">SPRINT</div>
        <div class="abtn" id="btnThrough">THRU</div>
        <div class="abtn" id="btnPass">PASS</div>
        <div class="abtn big" id="btnShoot">SHOOT</div>
      </div>
      <div id="powerWrap"><div id="powerBar"></div></div>`;
    this.stickBase = document.getElementById('stickBase');
    this.stickNub = document.getElementById('stickNub');
    this.powerBar = document.getElementById('powerBar');
    this.fightBtn = document.getElementById('btnFight');
    this.stickBase.style.display = 'none';
  }

  _bindTouch() {
    const L = this.layer;
    L.style.touchAction = 'none';
    const joyStart = (e) => {
      for (const t of e.changedTouches) {
        if (this.stickId !== null) continue;
        if (t.clientX > window.innerWidth * 0.55) continue; // left zone only
        this.stickId = t.identifier;
        this.stickBase.x = t.clientX; this.stickBase.y = t.clientY;
        this.stickBase.style.display = 'block';
        this.stickBase.style.left = (t.clientX - 62) + 'px';
        this.stickBase.style.top = (t.clientY - 62) + 'px';
        this._moveStick(t.clientX, t.clientY);
      }
      e.preventDefault();
    };
    const joyMove = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stickId) this._moveStick(t.clientX, t.clientY);
      }
      e.preventDefault();
    };
    const joyEnd = (e) => {
      for (const t of e.changedTouches) {
        if (t.identifier === this.stickId) {
          this.stickId = null;
          this.stickVec.x = 0; this.stickVec.y = 0;
          this.stickBase.style.display = 'none';
          this._applyStick();
        }
      }
    };
    L.addEventListener('touchstart', joyStart, { passive: false });
    L.addEventListener('touchmove', joyMove, { passive: false });
    L.addEventListener('touchend', joyEnd, { passive: false });
    L.addEventListener('touchcancel', joyEnd, { passive: false });

    // buttons
    const bindBtn = (id, onDown, onUp) => {
      const el = document.getElementById(id);
      el.addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); el.classList.add('on'); onDown && onDown(); }, { passive: false });
      const up = (e) => { e.preventDefault(); el.classList.remove('on'); onUp && onUp(); };
      el.addEventListener('touchend', up, { passive: false });
      el.addEventListener('touchcancel', up, { passive: false });
      // mouse for desktop
      el.addEventListener('mousedown', (e) => { e.preventDefault(); el.classList.add('on'); onDown && onDown(); });
      el.addEventListener('mouseup', (e) => { el.classList.remove('on'); onUp && onUp(); });
      el.addEventListener('mouseleave', () => { el.classList.remove('on'); onUp && onUp(); });
    };
    bindBtn('btnPass', () => { this.input.pass = true; });
    bindBtn('btnThrough', () => { this.input.through = true; });
    bindBtn('btnShoot', () => { this.input.shoot = true; }, () => { this.input.shoot = false; });
    bindBtn('btnSprint', () => { this.input.sprint = true; }, () => { this.input.sprint = false; });
    bindBtn('btnSwitch', () => { this.input.switchReq = true; });
    bindBtn('btnFight', () => { this.input.fightReq = true; });
  }

  _moveStick(cx, cy) {
    let dx = cx - this.stickBase.x, dy = cy - this.stickBase.y;
    const d = Math.hypot(dx, dy);
    const cl = Math.min(d, this.radius);
    if (d > 0) { dx /= d; dy /= d; }
    this.stickVec.x = dx * (cl / this.radius);
    this.stickVec.y = -dy * (cl / this.radius); // up = +1
    this.stickNub.style.transform = `translate(${dx * cl}px, ${dy * cl}px)`;
    this._applyStick();
  }

  _applyStick() {
    this.input.mx = this.stickVec.x;
    this.input.my = this.stickVec.y;
  }

  setPower(v) {
    if (this.powerBar) {
      const pct = Math.round(clamp(v, 0, 1) * 100);
      this.powerBar.style.height = pct + '%';
      this.powerBar.style.background = pct > 78 ? '#ff5252' : pct > 45 ? '#ffd23f' : '#00e676';
    }
  }

  _bindKeys() {
    const keys = {};
    const apply = () => {
      const mx = (keys.ArrowRight || keys.d ? 1 : 0) - (keys.ArrowLeft || keys.a ? 1 : 0);
      const my = (keys.ArrowUp || keys.w ? 1 : 0) - (keys.ArrowDown || keys.s ? 1 : 0);
      const l = Math.hypot(mx, my) || 1;
      this.input.mx = mx / l; this.input.my = my / l;
      this.input.sprint = !!(keys.Shift);
    };
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'p') { window.__pfPause && window.__pfPause(); return; }
      keys[e.key] = true;
      if (e.key === ' ' || e.key.startsWith('Arrow')) e.preventDefault();
      if (e.key === 'j' || e.key === 'x') this.input.pass = true;
      if (e.key === 'k') this.input.shoot = true;
      if (e.key === 'l' || e.key === 'c') this.input.through = true;
      if (e.key === 'q' || e.key === 'Tab') { e.preventDefault(); this.input.switchReq = true; }
      if (e.key === 'f') this.input.fightReq = true;
      apply();
    });
    window.addEventListener('keyup', (e) => {
      keys[e.key] = false;
      if (e.key === 'k') this.input.shoot = false;
      apply();
    });
  }
}
