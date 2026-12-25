package io.github.solarvillatv;

import android.content.Context;
import android.net.Uri;
import android.os.Handler;
import android.os.Looper;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;

/** Full-screen WebView that shows the villa's page and reloads itself if the network was down. */
class Page {
    static String url(Context c) { return c.getSharedPreferences("tv", Context.MODE_PRIVATE).getString("url", ""); }

    static void saveUrl(Context c, String url) { c.getSharedPreferences("tv", Context.MODE_PRIVATE).edit().putString("url", url).apply(); }

    /** Accepts only a full https address; returns null for anything else. */
    static String clean(String text) {
        String t = text == null ? "" : text.trim();
        Uri u = Uri.parse(t);
        return "https".equalsIgnoreCase(u.getScheme()) && u.getHost() != null && !u.getHost().isEmpty() ? t : null;
    }

    static WebView create(Context c, Runnable onRefused) {
        final WebView w = new WebView(c);
        final Handler h = new Handler(Looper.getMainLooper());
        WebSettings s = w.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        w.setBackgroundColor(0xFF17110C);
        w.setWebViewClient(new WebViewClient() {
            @Override public void onReceivedError(WebView v, WebResourceRequest r, WebResourceError e) {
                if (r.isForMainFrame()) h.postDelayed(() -> v.loadUrl(url(v.getContext())), 15000);
            }
            @Override public void onReceivedHttpError(WebView v, WebResourceRequest r, WebResourceResponse e) {
                if (!r.isForMainFrame()) return;
                if (e.getStatusCode() == 401 && onRefused != null) onRefused.run();   // wrong or old link
                else h.postDelayed(() -> v.loadUrl(url(v.getContext())), 60000);
            }
        });
        return w;
    }
}
