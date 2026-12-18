package com.nullos.game;

import android.os.Bundle;
import android.webkit.WebSettings;
import com.getcapacitor.BridgeActivity;

/** NULL for Android: the mobile interface of the same game (portrait), in Capacitor's WebView. */
public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        WebSettings s = getBridge().getWebView().getSettings();
        s.setSupportZoom(false);
        s.setMediaPlaybackRequiresUserGesture(false);
        getWindow().setStatusBarColor(0xFF070B08);
        getWindow().setNavigationBarColor(0xFF0A0F0B);
    }
}
