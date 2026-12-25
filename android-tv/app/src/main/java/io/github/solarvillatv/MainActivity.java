package io.github.solarvillatv;

import android.app.Activity;
import android.app.AlertDialog;
import android.os.Bundle;
import android.text.InputType;
import android.view.View;
import android.view.WindowManager;
import android.webkit.WebView;
import android.widget.EditText;

public class MainActivity extends Activity {
    private WebView web;
    private AlertDialog dialog;

    @Override protected void onCreate(Bundle b) {
        super.onCreate(b);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // Optional shortcut for the first setup from a computer: adb shell am start -n .../.MainActivity -e url "https://..."
        // Ignored once a link is saved, so another app on the TV cannot replace it.
        String given = Page.clean(getIntent().getStringExtra("url"));
        if (given != null && Page.url(this).isEmpty()) Page.saveUrl(this, given);
        web = Page.create(this, () -> askForLink("This link was not accepted"));
        setContentView(web);
    }

    @Override protected void onResume() {
        super.onResume();
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
            | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY | View.SYSTEM_UI_FLAG_LAYOUT_STABLE);
        if (Page.url(this).isEmpty()) askForLink("Paste your private TV link");
        else web.loadUrl(Page.url(this));   // fresh page whenever the app is opened
    }

    private void askForLink(String title) {
        if (isFinishing() || (dialog != null && dialog.isShowing())) return;
        EditText in = new EditText(this);
        in.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_URI);
        in.setHint("https://.../tv?k=...");
        in.setSingleLine(true);
        dialog = new AlertDialog.Builder(this, android.R.style.Theme_DeviceDefault_Dialog_Alert).setTitle(title)
            .setMessage("It is in private-links.txt on the computer where you set up the project.")
            .setView(in).setPositiveButton("Save", null).setNegativeButton("Close", null).create();
        dialog.show();
        dialog.getButton(AlertDialog.BUTTON_POSITIVE).setOnClickListener(v -> {
            String url = Page.clean(in.getText().toString());
            if (url == null) { in.setError("The link must start with https://"); return; }
            Page.saveUrl(this, url);
            dialog.dismiss();
            web.loadUrl(url);
        });
    }

    /** Back closes an open sheet (Energy, House rules, Local tips) first; otherwise it leaves the app as usual. */
    @Override public void onBackPressed() {
        web.evaluateJavascript("(function(){var o=document.getElementById('ov');if(o&&o.classList.contains('on')){history.back();return 1}return 0})()",
            v -> { if (!"1".equals(v)) MainActivity.super.onBackPressed(); });
    }

    @Override protected void onDestroy() {
        if (dialog != null) dialog.dismiss();
        web.destroy();
        super.onDestroy();
    }
}
