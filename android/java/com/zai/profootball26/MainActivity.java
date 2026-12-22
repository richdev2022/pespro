package com.zai.profootball26;

import android.annotation.SuppressLint;
import android.app.Activity;
import android.os.Bundle;
import android.view.View;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.WebChromeClient;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

public class MainActivity extends Activity {
    private WebView web;

    @SuppressLint("SetJavaScriptEnabled")
    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);

        getWindow().setFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON,
                WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);

        web = new WebView(this);
        web.setBackgroundColor(0xFF05080F);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);
        s.setCacheMode(WebSettings.LOAD_NO_CACHE);
        s.setAllowFileAccess(true);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setBuiltInZoomControls(false);
        s.setLoadWithOverviewMode(true);
        s.setUseWideViewPort(true);
        s.setUserAgentString(s.getUserAgentString() + " ProFootball26/1.0");

        web.setWebViewClient(new WebViewClient());
        web.setWebChromeClient(new WebChromeClient());
        web.setLayerType(View.LAYER_TYPE_HARDWARE, null);

        // AdMob-ready bridge: JS calls window.PFAdsNative.showInterstitial(cbName)
        // Real Google ads are enabled by following AD_INTEGRATION.md.
        web.addJavascriptInterface(new AdBridge(), "PFAdsNative");

        setContentView(web);
        immersive();
        web.loadUrl("file:///android_asset/index.html");
    }

    /**
     * Bridge surfaced to JavaScript as window.PFAdsNative.
     * The game already routes half-time and every 3rd pause through
     * PFAds.showInterstitial(); with the Google Mobile Ads SDK added
     * (see AD_INTEGRATION.md) the two TODOs below become live AdMob calls.
     */
    public class AdBridge {
        @JavascriptInterface
        public void showInterstitial(final String cbName) {
            runOnUiThread(new Runnable() {
                @Override
                public void run() {
                    // TODO (AdMob): load + show an interstitial here, e.g.
                    //   if (mInterstitialAd != null) mInterstitialAd.show(MainActivity.this);
                    //   set FullScreenContentCallback → invokeCallback(cbName) on dismiss.
                    invokeCallback(cbName);
                }
            });
        }

        @JavascriptInterface
        public void fillBanner(final String slot) {
            // TODO (AdMob): attach a banner AdView to the slot identified by `slot`
            //  ('pause-banner' | 'halftime-banner'). The game renders its own
            //  Metricorex house creative underneath, so nothing is required for now.
        }

        private void invokeCallback(final String cbName) {
            if (cbName == null) return;
            web.evaluateJavascript("if(window['" + cbName + "'])window['" + cbName + "']();", null);
        }
    }

    private void immersive() {
        View decor = getWindow().getDecorView();
        decor.setSystemUiVisibility(
                View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY
                        | View.SYSTEM_UI_FLAG_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION
                        | View.SYSTEM_UI_FLAG_LAYOUT_STABLE
                        | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN
                        | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION);
    }

    @Override
    public void onWindowFocusChanged(boolean hasFocus) {
        super.onWindowFocusChanged(hasFocus);
        if (hasFocus) immersive();
    }

    @Override
    protected void onPause() {
        super.onPause();
        if (web != null) web.onPause();
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (web != null) web.onResume();
        immersive();
    }

    @Override
    public void onBackPressed() {
        // let the game UI handle pauses; do not exit instantly
        if (web != null && web.canGoBack()) web.goBack();
    }
}
