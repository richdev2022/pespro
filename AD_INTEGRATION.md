# Ad Integration Guide — PRO FOOTBALL 2026 × METRICOREX

The game ships with a complete ad **slot system** plus a Metricorex house-ad
fallback so every ad placement works out of the box, and becomes a real
Google AdMob placement the moment you connect unit IDs.

## 1. Where ads appear

| Placement | What you see today (house ad) | With AdMob |
| --- | --- | --- |
| Stadium LED perimeter boards | METRICOREX / METRICOREX SPORTS LED boards around the pitch, every match | unchanged (sponsor branding) |
| Half-time | `METRICOREX` house interstitial before the stats panel | **AdMob interstitial** |
| Pause menu (every 3rd pause) | `METRICOREX` house interstitial + banner strip in the pause panel | **AdMob interstitial** + banner |
| Web build (PWA) | House ads only | n/a — house ads are the web fallback |

## 2. How the bridge works

- JavaScript side: `src/js/pfads.js` exposes `PFAds.showInterstitial(ctx, cb)` and `PFAds.fillBanner(el, slot)`.
- Android side: `MainActivity.AdBridge` is injected as `window.PFAdsNative`.
- The game calls `window.PFAdsNative.showInterstitial(cbName)` at half-time and
  every 3rd pause; the wrapper invokes `window[cbName]()` when the ad closes.
- If no native bridge exists (browser/PWA), the Metricorex house panel is shown instead.

## 3. Enabling real Google ads (Android / Play Store)

1. Create an AdMob account → add app → note your **Application ID**
   (`ca-app-pub-XXXXXXXX~XXXXXXX`) and create **Interstitial** + **Banner**
   units (`ca-app-pub-XXXXXXXX/XXXXXXX`).
2. Because this project builds without Gradle, the cleanest way to add the
   Google Mobile Ads SDK is a one-time Gradle conversion:
   - In Android Studio: *New → Import Project* → select `football-app/android/`,
     let Studio wrap it, then add to `app/build.gradle`:
     ```gradle
     dependencies {
         implementation 'com.google.android.gms:play-services-ads:23.2.0'
     }
     ```
     and to `AndroidManifest.xml` inside `<application>`:
     ```xml
     <meta-data android:name="com.google.android.gms.ads.APPLICATION_ID"
                android:value="ca-app-pub-XXXXXXXX~XXXXXXX"/>
     <uses-permission android:name="com.google.android.gms.permission.AD_ID"/>
     ```
3. Fill the two `TODO (AdMob)` blocks in `MainActivity.AdBridge`:
   ```java
   private InterstitialAd mAd;

   public void loadAd(Context c) {
       InterstitialAd.load(c, "ca-app-pub-XXXX/XXXX",
           new AdRequest.Builder().build(), new InterstitialAdLoadCallback() {
               @Override public void onAdLoaded(@NonNull InterstitialAd ad) { mAd = ad; }
           });
   }

   @JavascriptInterface
   public void showInterstitial(final String cbName) {
       runOnUiThread(() -> {
           if (mAd != null) {
               mAd.setFullScreenContentCallback(new FullScreenContentCallback() {
                   @Override public void onAdDismissedFullScreenContent() {
                       mAd = null; loadAd(MainActivity.this); invokeCallback(cbName);
                   }
               });
               mAd.show(MainActivity.this);
           } else invokeCallback(cbName);
       });
   }
   ```
   Call `loadAd(this)` from `onCreate()`.
4. App Store (iOS): the web build shows the Metricorex house ads natively; for
   real ads wrap the HTML in an iOS WKWebView app and bridge
   `PFAdsNative` the same way (or use Google's iOS SDK with a GADBannerView).

## 4. Rules already implemented (Play-compliant)

- Ads never interrupt gameplay — only half-time and pause.
- A house creative always renders if an ad is not loaded (no dead screens).
- The game is fully playable with ads disabled in settings (`BRAWLS`, sound,
  etc. are user settings; ad frequency stays conservative at half-time + 1/3 pauses).
