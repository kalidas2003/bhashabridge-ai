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
import android.os.Handler;
import android.os.Looper;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.WindowManager;
import android.webkit.JavascriptInterface;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.EditText;
import android.widget.FrameLayout;
import android.widget.TextView;
import android.widget.Toast;

public class MainActivity extends Activity {
    private static final int REQ_MIC = 101;
    private static final String PREFS = "bhashabridge_prefs";
    private static final String KEY_URL = "server_url";
    private static final String DEFAULT_URL = "https://bhashabridge-ai-zfah.onrender.com";

    private WebView webView;
    private TextView loadingOverlay;
    private SharedPreferences prefs;
    private boolean showingErrorPage = false;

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
        root.setBackgroundColor(Color.parseColor("#050814"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#050814"));
        WebSettings ws = webView.getSettings();
        ws.setJavaScriptEnabled(true);
        ws.setDomStorageEnabled(true);
        ws.setMediaPlaybackRequiresUserGesture(false);
        ws.setDatabaseEnabled(true);
        ws.setUseWideViewPort(true);
        ws.setLoadWithOverviewMode(true);
        ws.setCacheMode(WebSettings.LOAD_DEFAULT);
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP) {
            ws.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW);
        }
        webView.addJavascriptInterface(new Bridge(), "AndroidBridge");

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
            public void onPageCommitVisible(WebView view, String url) {
                if (!showingErrorPage) loadingOverlay.setVisibility(View.GONE);
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!showingErrorPage) loadingOverlay.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showSetupPage("Cannot reach server (" + error.getDescription() + "). Check internet or tap Connect:");
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request.isForMainFrame() && errorResponse.getStatusCode() >= 400) {
                    showSetupPage("Server returned HTTP " + errorResponse.getStatusCode() + ". Retry in 10s:");
                }
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        loadingOverlay = new TextView(this);
        loadingOverlay.setText("🌐 BhashaBridge AI\nAny Language to Speak AI\n\nFOUNDER: KALIDAS\n\nConnecting...");
        loadingOverlay.setTextColor(Color.WHITE);
        loadingOverlay.setTextSize(16);
        loadingOverlay.setGravity(Gravity.CENTER);
        loadingOverlay.setBackgroundColor(Color.parseColor("#050814"));
        loadingOverlay.setPadding(48, 48, 48, 48);
        root.addView(loadingOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        Button gearBtn = new Button(this);
        gearBtn.setText("⚙");
        gearBtn.setTextColor(Color.WHITE);
        gearBtn.setBackgroundColor(Color.argb(170, 99, 102, 241));
        gearBtn.setTextSize(14);
        FrameLayout.LayoutParams gearLp = new FrameLayout.LayoutParams(96, 96);
        gearLp.gravity = Gravity.BOTTOM | Gravity.START;
        gearLp.setMargins(20, 20, 20, 20);
        gearBtn.setOnClickListener(v -> showUrlDialog("Server URL:"));
        root.addView(gearBtn, gearLp);

        setContentView(root);
        connectToSavedUrl();
    }

    private class Bridge {
        @JavascriptInterface
        public void connect(String url) {
            runOnUiThread(() -> saveAndLoad(url));
        }
    }

    private void connectToSavedUrl() {
        showingErrorPage = false;
        loadingOverlay.setVisibility(View.VISIBLE);
        webView.loadUrl(prefs.getString(KEY_URL, DEFAULT_URL));
        new Handler(Looper.getMainLooper()).postDelayed(() -> {
            if (!showingErrorPage) loadingOverlay.setVisibility(View.GONE);
        }, 3000);
    }

    private void saveAndLoad(String raw) {
        String next = (raw == null ? "" : raw).trim();
        if (next.isEmpty()) next = DEFAULT_URL;
        if (!next.startsWith("http://") && !next.startsWith("https://")) next = "https://" + next;
        prefs.edit().putString(KEY_URL, next).apply();
        showingErrorPage = false;
        loadingOverlay.setVisibility(View.VISIBLE);
        webView.loadUrl(next);
    }

    private void showSetupPage(String reason) {
        showingErrorPage = true;
        loadingOverlay.setVisibility(View.GONE);
        String saved = prefs.getString(KEY_URL, DEFAULT_URL)
                .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
        String safeReason = reason.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");

        String html = "<!DOCTYPE html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>body{margin:0;padding:22px;font-family:sans-serif;background:#050814;color:#f8fafc;min-height:100vh;display:flex;flex-direction:column;justify-content:center;}"
                + ".card{background:#0f172a;border:1px solid #334155;border-radius:20px;padding:20px;display:flex;flex-direction:column;gap:12px;}"
                + "h1{margin:0;font-size:1.3rem;text-align:center;} input{width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #475569;background:#020617;color:#fff;}"
                + "button{width:100%;padding:13px;border:none;border-radius:12px;font-weight:700;color:#fff;background:linear-gradient(135deg,#6366f1,#06b6d4);}</style></head>"
                + "<body><div class='card'><h1>BhashaBridge AI</h1><p style='font-size:0.84rem;color:#fde68a;text-align:center;'>" + safeReason + "</p>"
                + "<input id='u' value=\"" + saved + "\"/><button onclick=\"AndroidBridge.connect(document.getElementById('u').value)\">Connect Now</button>"
                + "<p style='font-size:0.74rem;color:#94a3b8;text-align:center;'>Founder: Kalidas</p></div></body></html>";
        webView.loadDataWithBaseURL("https://local.bhashabridge/", html, "text/html", "utf-8", null);
    }

    private boolean handleExternalUrl(String url) {
        if (url.startsWith("https://wa.me/") || url.startsWith("whatsapp://") ||
            url.startsWith("https://api.whatsapp.com/")) {
            try {
                startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse(url)));
            } catch (Exception e) {
                Toast.makeText(this, "WhatsApp not found", Toast.LENGTH_SHORT).show();
            }
            return true;
        }
        return false;
    }

    private void showUrlDialog(String title) {
        final EditText input = new EditText(this);
        input.setText(prefs.getString(KEY_URL, DEFAULT_URL));
        input.setSingleLine(true);
        new AlertDialog.Builder(this)
                .setTitle(title)
                .setView(input)
                .setPositiveButton("Connect", (d, w) -> saveAndLoad(input.getText().toString()))
                .setNegativeButton("Cancel", null)
                .show();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack() && !showingErrorPage) {
            webView.goBack();
        } else {
            super.onBackPressed();
        }
    }
}
