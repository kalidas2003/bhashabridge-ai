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
        root.setBackgroundColor(Color.parseColor("#0f172a"));

        webView = new WebView(this);
        webView.setBackgroundColor(Color.parseColor("#0f172a"));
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
            public void onPageFinished(WebView view, String url) {
                if (!showingErrorPage) {
                    loadingOverlay.setVisibility(View.GONE);
                }
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    showSetupPage("Cannot reach server (" + error.getDescription() + "). Enter your live Render HTTPS URL or local Wi-Fi PC URL below:");
                }
            }

            @Override
            public void onReceivedHttpError(WebView view, WebResourceRequest request, WebResourceResponse errorResponse) {
                if (request.isForMainFrame() && errorResponse.getStatusCode() >= 400) {
                    showSetupPage("Server returned HTTP " + errorResponse.getStatusCode() + ". Make sure Render.com deploy is live, or enter your server URL:");
                }
            }
        });

        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Visible loading banner (prevents black screen while connecting!)
        loadingOverlay = new TextView(this);
        loadingOverlay.setText("🌐 BhashaBridge AI\n\nConnecting to live server...\nIf first time, please wait 15–30s\nor tap ⚙ below to set URL.");
        loadingOverlay.setTextColor(Color.WHITE);
        loadingOverlay.setTextSize(16);
        loadingOverlay.setGravity(Gravity.CENTER);
        loadingOverlay.setBackgroundColor(Color.parseColor("#0f172a"));
        loadingOverlay.setPadding(48, 48, 48, 48);
        root.addView(loadingOverlay, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT));

        // Floating gear button to change server URL anytime
        Button gearBtn = new Button(this);
        gearBtn.setText("⚙ URL");
        gearBtn.setTextColor(Color.WHITE);
        gearBtn.setBackgroundColor(Color.argb(210, 99, 102, 241));
        gearBtn.setTextSize(12);
        FrameLayout.LayoutParams gearLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT,
                ViewGroup.LayoutParams.WRAP_CONTENT);
        gearLp.gravity = Gravity.BOTTOM | Gravity.START;
        gearLp.setMargins(24, 24, 24, 24);
        gearBtn.setOnClickListener(v -> showUrlDialog("Server URL (Render HTTPS or PC Wi-Fi IP):"));
        root.addView(gearBtn, gearLp);

        setContentView(root);
        connectToSavedUrl();
    }

    private class Bridge {
        @JavascriptInterface
        public void connect(String url) {
            runOnUiThread(() -> saveAndLoad(url));
        }

        @JavascriptInterface
        public void openRender() {
            runOnUiThread(() -> {
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://render.com")));
                } catch (Exception ignored) {}
            });
        }
    }

    private void connectToSavedUrl() {
        showingErrorPage = false;
        loadingOverlay.setVisibility(View.VISIBLE);
        String url = prefs.getString(KEY_URL, DEFAULT_URL);
        webView.loadUrl(url);
    }

    private void saveAndLoad(String raw) {
        String next = (raw == null ? "" : raw).trim();
        if (next.isEmpty()) next = DEFAULT_URL;
        if (!next.startsWith("http://") && !next.startsWith("https://")) {
            next = "https://" + next;
        }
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
        String safeReason = reason
                .replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;");

        String html = "<!DOCTYPE html><html><head><meta name='viewport' content='width=device-width,initial-scale=1'>"
                + "<style>"
                + "body{margin:0;padding:22px;font-family:sans-serif;background:linear-gradient(160deg,#1e1b4b,#0f172a);color:#f8fafc;min-height:100vh;box-sizing:border-box;display:flex;flex-direction:column;justify-content:center;gap:14px;}"
                + ".card{background:rgba(15,23,42,0.92);border:1px solid rgba(148,163,184,0.25);border-radius:20px;padding:20px;display:flex;flex-direction:column;gap:12px;}"
                + "h1{margin:0;font-size:1.35rem;text-align:center;} p{margin:0;font-size:0.86rem;color:#cbd5e1;line-height:1.45;text-align:center;}"
                + "input{width:100%;box-sizing:border-box;padding:12px;border-radius:12px;border:1px solid #475569;background:#020617;color:#fff;font-size:0.95rem;}"
                + "button{width:100%;padding:13px;border:none;border-radius:12px;font-weight:700;font-size:0.95rem;color:#fff;background:linear-gradient(135deg,#6366f1,#06b6d4);}"
                + "button.alt{background:#334155;} button.green{background:#059669;}"
                + ".warn{background:rgba(245,158,11,0.16);border:1px solid rgba(245,158,11,0.45);color:#fde68a;padding:10px;border-radius:12px;font-size:0.8rem;line-height:1.4;}"
                + "</style></head><body><div class='card'>"
                + "<h1>🌐 BhashaBridge AI</h1>"
                + "<div class='warn'>" + safeReason + "</div>"
                + "<label style='font-size:0.78rem;color:#94a3b8;font-weight:700;'>Server URL:</label>"
                + "<input id='u' value=\"" + saved + "\" placeholder='https://bhashabridge-ai.onrender.com'/>"
                + "<button onclick=\"AndroidBridge.connect(document.getElementById('u').value)\">🚀 Connect Now</button>"
                + "<button class='green' onclick=\"AndroidBridge.connect('http://10.31.124.251:3000')\">📶 Use Same Wi-Fi PC (10.31.124.251)</button>"
                + "<button class='alt' onclick=\"AndroidBridge.openRender()\">☁ Open Render.com (Free Deploy)</button>"
                + "<p style='font-size:0.74rem;color:#94a3b8;'>Render Free link deploy aana udane indha app-la Sender / Receiver live-ah open aagum!</p>"
                + "</div></body></html>";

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
