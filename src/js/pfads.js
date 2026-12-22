/* ============================================================
   PRO FOOTBALL 2026 — pfads.js
   Ad system: "Metricorex" house ads everywhere + an AdMob-ready
   bridge. When the Android wrapper exposes window.PFAdsNative,
   real Google ads can be shown; otherwise the game renders its
   own sponsored panels so ad slots exist in BOTH builds.
   Slots: stadium LED boards (renderer), half-time, pause.
   See AD_INTEGRATION.md for wiring real AdMob unit IDs.
   ============================================================ */
'use strict';

const PFAds = {
  native: null,
  interstitialCount: 0,
  PAUSE_EVERY: 3, // show an interstitial every Nth pause

  init() {
    this.native = (typeof window !== 'undefined' && window.PFAdsNative) || null;
  },

  /* ---------- banner slots ---------- */
  fillBanner(el, label) {
    if (!el) return;
    el.dataset.adslot = label || 'banner';
    // Native path (Android + AdMob): the wrapper can attach a real
    // banner view into this slot — see AD_INTEGRATION.md §3.
    if (this.native && this.native.fillBanner) {
      try { this.native.fillBanner(label || 'banner'); } catch (e) { /* noop */ }
    }
    // House ad fallback / default creative
    el.innerHTML =
      '<div class="housead">' +
      '<span class="housead-brand">METRICOREX</span>' +
      '<span class="housead-tag">OFFICIAL SPORTS PARTNER</span>' +
      '<span class="housead-cta">metricorex.com</span>' +
      '</div>';
  },

  /* ---------- interstitials (half-time & pause) ---------- */
  showInterstitial(context, onDone) {
    this.interstitialCount++;
    // Native path: real AdMob interstitial when the wrapper provides it
    if (this.native && this.native.showInterstitial) {
      try {
        // cbName is invoked by the wrapper when the ad closes
        const cbName = '__pfad_' + Date.now();
        window[cbName] = () => { delete window[cbName]; onDone && onDone(); };
        this.native.showInterstitial(cbName);
        return;
      } catch (e) { /* fall through to house ad */ }
    }
    // House interstitial (also used in the web build)
    UI.showSponsored(context, onDone);
  },

  shouldShowOnPause() {
    return this.interstitialCount % this.PAUSE_EVERY === this.PAUSE_EVERY - 1;
  },
};
