/* ============================================================
   PRO FOOTBALL 2026 — boot.js
   ============================================================ */
'use strict';

window.addEventListener('DOMContentLoaded', () => {
  UI.renderMenu();
  UI.show('screen-menu');
  App.init();
  // unlock audio on first interaction
  const unlock = () => { SFX.resume(); SFX.applySettings(); };
  window.addEventListener('pointerdown', unlock, { once: true });
  window.addEventListener('touchstart', unlock, { once: true });
  window.addEventListener('keydown', unlock, { once: true });
  // prevent double-tap zoom & pull-refresh during play
  document.addEventListener('touchmove', (e) => { if (e.touches.length > 1) e.preventDefault(); }, { passive: false });
  let lastTouchEnd = 0;
  document.addEventListener('touchend', (e) => {
    const now = Date.now();
    if (now - lastTouchEnd <= 300) e.preventDefault();
    lastTouchEnd = now;
  }, false);
});
