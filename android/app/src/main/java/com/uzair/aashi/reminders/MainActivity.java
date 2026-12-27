package com.uzair.aashi.reminders;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.PermissionRequest;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.TextView;

import java.util.Locale;

public class MainActivity extends Activity {
    private static final String BASE_HOST = Uri.parse(AppConfig.BASE_URL).getHost().toLowerCase(Locale.US);
    private static final String START_URL = AppConfig.BASE_URL + "/";
    private static final int BG = 0xFFF4F8F6;
    private static final int CARD = 0xFFFFFFFF;
    private static final int INK = 0xFF10241F;
    private static final int MUTED = 0xFF5F746E;
    private static final int PRIMARY = 0xFF0F6B5C;
    private static final int BORDER = 0xFFDCE7E3;
    private static final int REQUEST_WEB_MIC = 1003;

    private WebView webView;
    private View errorView;
    private boolean pageError = false;
    private PermissionRequest pendingWebPermission;
    private AndroidVoiceBridge voiceBridge;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureWindow();

        FrameLayout container = new FrameLayout(this);
        container.setBackgroundColor(CARD);

        webView = new WebView(this);
        webView.setLayoutParams(new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));
        container.addView(webView);

        errorView = buildErrorView();
        errorView.setVisibility(View.GONE);
        container.addView(errorView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.MATCH_PARENT
        ));

        setContentView(container);
        setupWebView();

        if (savedInstanceState != null) {
            if (webView.restoreState(savedInstanceState) == null) {
                webView.loadUrl(START_URL);
            }
        } else {
            webView.loadUrl(START_URL);
        }

        if (Prefs.hasValidToken(this) && Prefs.isEnabled(this)) {
            BackgroundSync.schedule(this);
            ReminderService.start(this);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (webView != null) {
            webView.onResume();
        }
        if (Prefs.hasValidToken(this) && Prefs.isEnabled(this)) {
            BackgroundSync.schedule(this);
            ReminderService.start(this);
        }
    }

    @Override
    protected void onPause() {
        if (webView != null) {
            webView.onPause();
        }
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
        super.onPause();
    }

    @Override
    protected void onSaveInstanceState(Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) {
            webView.saveState(outState);
        }
    }

    @Override
    protected void onDestroy() {
        if (pendingWebPermission != null) {
            try {
                pendingWebPermission.deny();
            } catch (Exception ignored) {
            }
            pendingWebPermission = null;
        }
        if (voiceBridge != null) {
            voiceBridge.destroy();
            voiceBridge = null;
        }
        if (webView != null) {
            webView.stopLoading();
            webView.setWebViewClient(null);
            webView.setWebChromeClient(null);
            webView.loadUrl("about:blank");
            webView.destroy();
            webView = null;
        }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        if (webView != null && webView.canGoBack()) {
            webView.goBack();
            return;
        }
        super.onBackPressed();
    }

    WebView getWebView() {
        return webView;
    }

    void onNativeSessionToken(String token, long expiresInSeconds) {
        if (token == null || token.isEmpty()) {
            return;
        }
        Prefs.saveToken(this, token, expiresInSeconds);

        if (!Prefs.isSetupPrompted(this)) {
            Prefs.markSetupPrompted(this);
            Intent setup = new Intent(this, ReminderSetupActivity.class);
            setup.putExtra(ReminderSetupActivity.EXTRA_FIRST_RUN, true);
            startActivity(setup);
            return;
        }

        if (Prefs.isEnabled(this)) {
            BackgroundSync.schedule(this);
            ReminderService.start(this);
        }
    }

    void openReminderSettings() {
        startActivity(new Intent(this, ReminderSetupActivity.class));
    }

    boolean isRemindersEnabled() {
        return Prefs.isEnabled(this) && Prefs.hasValidToken(this);
    }

    private void configureWindow() {
        Window w = getWindow();
        w.setStatusBarColor(BG);
        w.setNavigationBarColor(CARD);
        View decor = w.getDecorView();
        int flags = decor.getSystemUiVisibility();
        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        decor.setSystemUiVisibility(flags);
    }

    private void setupWebView() {
        WebSettings settings = webView.getSettings();
        settings.setJavaScriptEnabled(true);
        settings.setDomStorageEnabled(true);
        settings.setDatabaseEnabled(true);
        settings.setLoadWithOverviewMode(true);
        settings.setUseWideViewPort(true);
        settings.setMediaPlaybackRequiresUserGesture(false);
        settings.setSupportZoom(false);
        settings.setAllowFileAccess(false);
        settings.setAllowContentAccess(false);

        try {
            CookieManager cookies = CookieManager.getInstance();
            cookies.setAcceptCookie(true);
            cookies.setAcceptThirdPartyCookies(webView, false);
        } catch (Exception ignored) {
        }

        voiceBridge = new AndroidVoiceBridge(this);
        webView.addJavascriptInterface(new AndroidAppBridge(this), "AndroidApp");
        webView.addJavascriptInterface(voiceBridge, "AndroidVoice");

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                return handleUrl(request.getUrl().toString());
            }

            @Override
            public void onPageStarted(WebView view, String url, Bitmap favicon) {
                pageError = false;
                hideError();
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (pageError) {
                    showError();
                    return;
                }
                hideError();
                handlePageFinished(url);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (request.isForMainFrame()) {
                    pageError = true;
                    showError();
                }
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onPermissionRequest(final PermissionRequest request) {
                runOnUiThread(() -> handleWebPermissionRequest(request));
            }

            @Override
            public void onPermissionRequestCanceled(PermissionRequest request) {
                if (pendingWebPermission == request) {
                    pendingWebPermission = null;
                }
            }
        });
    }

    private boolean handleUrl(String url) {
        if (url == null) {
            return true;
        }
        Uri uri = Uri.parse(url);
        String scheme = uri.getScheme() == null ? "" : uri.getScheme().toLowerCase(Locale.US);
        String host = uri.getHost() == null ? "" : uri.getHost().toLowerCase(Locale.US);

        if ("https".equals(scheme) || "http".equals(scheme)) {
            if (BASE_HOST.equals(host) || ("www." + BASE_HOST).equals(host)) {
                return false;
            }
            openExternal(uri);
            return true;
        }
        if ("intent".equals(scheme)) {
            try {
                Intent intent = Intent.parseUri(url, Intent.URI_INTENT_SCHEME);
                intent.addCategory(Intent.CATEGORY_BROWSABLE);
                startActivity(intent);
            } catch (Exception ignored) {
            }
            return true;
        }
        if ("mailto".equals(scheme) || "tel".equals(scheme) || "sms".equals(scheme)
                || "whatsapp".equals(scheme) || "upi".equals(scheme)) {
            openExternal(uri);
            return true;
        }
        return true;
    }

    private void openExternal(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (Exception ignored) {
        }
    }

    private void handlePageFinished(String url) {
        if (url == null) {
            return;
        }
        Uri uri = Uri.parse(url);
        String path = uri.getPath() == null ? "" : uri.getPath();
        if (path.equals("/login") || path.startsWith("/login/")) {
            if (!Prefs.getToken(this).isEmpty()) {
                SyncManager.logout(getApplicationContext());
            }
        }
    }

    private void handleWebPermissionRequest(PermissionRequest request) {
        boolean wantsAudio = false;
        for (String resource : request.getResources()) {
            if (PermissionRequest.RESOURCE_AUDIO_CAPTURE.equals(resource)) {
                wantsAudio = true;
                break;
            }
        }
        if (!wantsAudio) {
            request.deny();
            return;
        }
        if (checkSelfPermission(Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED) {
            request.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
            return;
        }
        pendingWebPermission = request;
        requestPermissions(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_WEB_MIC);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQUEST_WEB_MIC) {
            PermissionRequest pending = pendingWebPermission;
            pendingWebPermission = null;
            if (pending != null) {
                try {
                    if (granted) {
                        pending.grant(new String[]{PermissionRequest.RESOURCE_AUDIO_CAPTURE});
                    } else {
                        pending.deny();
                    }
                } catch (Exception ignored) {
                }
            }
            return;
        }
        if (requestCode == AndroidVoiceBridge.REQUEST_MIC && voiceBridge != null) {
            voiceBridge.onMicPermissionResult(granted);
        }
    }

    private View buildErrorView() {
        LinearLayout layout = new LinearLayout(this);
        layout.setOrientation(LinearLayout.VERTICAL);
        layout.setGravity(Gravity.CENTER);
        layout.setBackgroundColor(BG);
        layout.setPadding(dp(28), dp(28), dp(28), dp(28));

        TextView title = new TextView(this);
        title.setText("Internet connection nahi mil raha");
        title.setTextSize(20);
        title.setTextColor(INK);
        title.setTypeface(Typeface.DEFAULT_BOLD);
        title.setGravity(Gravity.CENTER);
        layout.addView(title);

        TextView body = new TextView(this);
        body.setText("Kaam OS load karne ke liye internet check karein.");
        body.setTextSize(14);
        body.setTextColor(MUTED);
        body.setGravity(Gravity.CENTER);
        body.setPadding(0, dp(8), 0, dp(18));
        layout.addView(body);

        Button retry = new Button(this);
        retry.setText("Dobara koshish karein");
        retry.setAllCaps(false);
        retry.setTextColor(0xFFFFFFFF);
        retry.setTypeface(Typeface.DEFAULT_BOLD);
        retry.setBackgroundColor(PRIMARY);
        retry.setPadding(dp(18), dp(10), dp(18), dp(10));
        retry.setOnClickListener(v -> {
            pageError = false;
            hideError();
            if (webView != null) {
                if (webView.getUrl() == null) {
                    webView.loadUrl(START_URL);
                } else {
                    webView.reload();
                }
            }
        });
        layout.addView(retry);
        return layout;
    }

    private void showError() {
        if (errorView != null) {
            errorView.setVisibility(View.VISIBLE);
        }
    }

    private void hideError() {
        if (errorView != null) {
            errorView.setVisibility(View.GONE);
        }
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }
}
