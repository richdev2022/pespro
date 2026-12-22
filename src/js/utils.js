/* ============================================================
   PRO FOOTBALL 2026 — utils.js
   ============================================================ */
'use strict';

const clamp = (v, a, b) => v < a ? a : (v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);
const angleTo = (ax, az, bx, bz) => Math.atan2(bx - ax, bz - az); // yaw where +z = 0
const rand = (a, b) => a + Math.random() * (b - a);
const pickR = (arr) => arr[Math.floor(Math.random() * arr.length)];

function smoothDamp(current, target, velRef, smoothTime, dt, maxSpeed) {
  smoothTime = Math.max(0.0001, smoothTime);
  const omega = 2 / smoothTime;
  let x = current - target;
  const maxDelta = maxSpeed !== undefined ? maxSpeed * smoothTime : Infinity;
  x = clamp(x, -maxDelta, maxDelta);
  const vel = velRef.v || 0;
  const temp = (vel + omega * x) * dt;
  let newVel = (vel - omega * temp) * 0.5;
  let newVal = target + (x + newVel) * omega * dt;
  velRef.v = (newVel = (vel - omega * temp) * 0.5) * -1;
  if (Math.abs(newVel) < maxSpeed || maxSpeed === undefined) return newVal;
  return target + (Math.abs(x) > 0.0001 ? (newVal - target) / Math.abs(newVal - target) * Math.abs(x) : 0);
}

/* storage wrapper (localStorage may be unavailable in some contexts) */
const Store = {
  ok: (function () { try { localStorage.setItem('__t', '1'); localStorage.removeItem('__t'); return true; } catch (e) { return false; } })(),
  get(key, fallback) {
    if (!this.ok) return fallback;
    try { const v = localStorage.getItem(key); return v === null ? fallback : JSON.parse(v); } catch (e) { return fallback; }
  },
  set(key, val) {
    if (!this.ok) return;
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* quota */ }
  },
  remove(key) { if (this.ok) { try { localStorage.removeItem(key); } catch (e) {} } },
};

/* settings */
const DEFAULT_SETTINGS = {
  sound: true, volume: 0.8, difficulty: 1, halfLen: 180, // seconds per half (real time)
  camera: 'dynamic', radar: true, autoSwitch: true, quality: 'auto', userTeamId: 0,
  commentary: true,   // voice commentator (speech synthesis)
  offside: false,     // offside rule (arcade default: off)
  var: true,          // occasional VAR checks on goals
  fightsOff: false,   // allow players to brawl when wronged
};
let SETTINGS = Object.assign({}, DEFAULT_SETTINGS, Store.get('pf26_settings', {}));

function saveSettings() { Store.set('pf26_settings', SETTINGS); }

function fmtClock(gameMinute) {
  const m = Math.min(90, Math.floor(gameMinute));
  const s = Math.floor((gameMinute - Math.floor(gameMinute)) * 60);
  return (m < 10 ? '0' : '') + m + ':' + (s < 10 ? '0' : '') + s;
}

function fmtHalfLen(sec) { return Math.round(sec * 2 / 60) + ' min match'; }
