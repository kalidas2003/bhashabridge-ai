package com.bhashabridge.ai;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Color;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final int REQ_MIC = 101;
    private static final String PREFS = "bhashabridge_prefs";
    private static final String KEY_URL = "server_url";
    private static final String DEFAULT_URL = "https://bhashabridge-ai.onrender.com";

    private WebView webView;
    private SharedPreferences prefs;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        prefs = getSharedPreferences(PREFS, MODE_PRIVATE);

        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M &&
            checkSelfPermission(Manifest.permission.RECORD_AUDIO) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQ_MIC);
        }

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(Color.parseColor("#080c17"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#080c17"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setDatabaseEnabled(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> request.grant(request.getResources()));
            }
        });

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleExternalUrl(request.getUrl().toString());
            }

            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                return handleExternalUrl(url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showUrlDialog("Could not reach server. Enter your live BhashaBridge URL:");
                }
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Tiny floating gear button to change server URL anytime
        Button gearBtn = new Button(this);
        gearBtn.setText("⚙");
        gearBtn.setTextColor(Color.WHITE);
        gearBtn.setBackgroundColor(Color.argb(140, 30, 41, 59));
        gearBtn.setTextSize(14);
        FrameLayout.LayoutParams gearLp = new FrameLayout.LayoutParams(104, 104);
        gearLp.gravity = Gravity.BOTTOM | Gravity.START;
        gearLp.setMargins(20, 20, 20, 20);
        gearBtn.setOnClickListener(v -> showUrlDialog("Server URL (Render HTTPS or PC IP):"));
        root.addView(gearBtn, gearLp);

        setContentView(root);
        loadSavedUrl();
    }

    private boolean handleExternalUrl(String url) {
        if (url.startsWith("https://wa.me/") || url.startsWith("whatsapp://") ||
            url.startsWith("https://api.whatsapp.com/")) {
            try {
                Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse(url));
                startActivity(i);
            } catch (Exception e) {
                Toast.makeText(this, "WhatsApp not found", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
        return false;
    }

    private void loadSavedUrl() {
        String url = prefs.getString(KEY_URL, DEFAULT_URL);
        webView.loadUrl(url);
    }

    private void showUrlDialog(String title) {
        final EditText input = new EditText(this);
        input.setText(prefs.getString(KEY_URL, DEFAULT_URL));
        input.setSingleLine(true);

        new AlertDialog.Builder(this)
                .setTitle(title)
                .setView(input)
                .setPositiveButton("Connect", (d, w) -> {
                    String next = input.getText().toString().trim();
                    if (!next.startsWith("http://") && !next.startsWith("https://")) {
                        next = "https://" + next;
                    }
                    prefs.edit().putString(KEY_URL, next).apply();
                    webView.loadUrl(next);
                })
                .setNegativeButton("Cancel", null)
                .show();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
