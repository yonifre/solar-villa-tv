package io.github.solarvillatv;

import android.app.admin.DevicePolicyManager;
import android.content.ComponentName;
import android.content.Context;
import android.media.AudioManager;
import android.os.Handler;
import android.os.Looper;
import android.service.dreams.DreamService;
import android.webkit.WebView;

/**
 * Screensaver that shows the energy page. It decides when the TV may switch the screen off:
 * - no music for NO_MUSIC_MS  -> screen off
 * - music playing             -> stays on, but at most MUSIC_MAX_MS after the screensaver started
 * (the TV's own sleep timer is set longer than MUSIC_MAX_MS so that it does not interfere).
 */
public class EnergyDream extends DreamService {
    private static final long NO_MUSIC_MS = 10L * 60 * 1000;      // + ~10 min idle before the dream = 20 min
    private static final long MUSIC_MAX_MS = 110L * 60 * 1000;    // + ~10 min idle = 2 h
    private static final long TICK_MS = 30_000;

    private WebView web;
    private final Handler h = new Handler(Looper.getMainLooper());
    private long started, lastMusic;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            long now = System.currentTimeMillis();
            AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
            boolean music = am != null && am.isMusicActive();
            if (music) lastMusic = now;
            boolean off = music ? now - started > MUSIC_MAX_MS : now - lastMusic > NO_MUSIC_MS;
            if (off) {
                try {
                    DevicePolicyManager dpm = (DevicePolicyManager) getSystemService(Context.DEVICE_POLICY_SERVICE);
                    if (dpm.isAdminActive(new ComponentName(EnergyDream.this, Admin.class))) { dpm.lockNow(); return; }
                } catch (Exception ignored) {}
            }
            h.postDelayed(this, TICK_MS);
        }
    };

    @Override public void onAttachedToWindow() {
        super.onAttachedToWindow();
        setInteractive(false);
        setFullscreen(true);
        web = Page.create(this, null);
        if (!Page.url(this).isEmpty()) web.loadUrl(Page.url(this));
        setContentView(web);
        started = lastMusic = System.currentTimeMillis();
        h.postDelayed(tick, TICK_MS);
    }

    @Override public void onDetachedFromWindow() {
        h.removeCallbacks(tick);
        if (web != null) { web.destroy(); web = null; }
        super.onDetachedFromWindow();
    }
}
