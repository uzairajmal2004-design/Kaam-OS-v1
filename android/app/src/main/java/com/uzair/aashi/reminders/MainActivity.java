package com.uzair.aashi.reminders;

import android.Manifest;
import android.app.Activity;
import android.app.AlertDialog;
import android.app.DownloadManager;
import android.content.ActivityNotFoundException;
import android.content.ClipData;
import android.content.ContentValues;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.Typeface;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Environment;
import android.provider.MediaStore;
import android.text.TextUtils;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.webkit.CookieManager;
import android.webkit.DownloadListener;
import android.webkit.PermissionRequest;
import android.webkit.URLUtil;
import android.webkit.ValueCallback;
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
import android.widget.Toast;

import org.json.JSONObject;

import java.io.File;
import java.lang.ref.WeakReference;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Date;
import java.util.List;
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
    private static final int REQUEST_FILE_CHOOSER = 1004;
    private static final int REQUEST_STORAGE_CAMERA = 1005;
    private static final int REQUEST_STORAGE_DOWNLOAD = 1006;
    private static final int REQUEST_WAKE_PERMISSIONS = 1007;
    private static final int MEDIA_SOURCE_PICK = 1;
    private static final int MEDIA_SOURCE_CAMERA_PHOTO = 2;
    private static final int MEDIA_SOURCE_CAMERA_VIDEO = 3;
    private static final int CAMERA_ACTION_NONE = 0;
    private static final int CAMERA_ACTION_PHOTO = 1;
    private static final int CAMERA_ACTION_VIDEO = 2;
    private static volatile WeakReference<MainActivity> activeActivity = new WeakReference<>(null);

    private WebView webView;
    private View errorView;
    private boolean pageError = false;
    private PermissionRequest pendingWebPermission;
    private AndroidVoiceBridge voiceBridge;
    private ValueCallback<Uri[]> filePathCallback;
    private boolean fileChooserMultiple = false;
    private Intent filePickerIntent;
    private AlertDialog fileSourceDialog;
    private Uri pendingCameraUri;
    private int pendingCameraAction = CAMERA_ACTION_NONE;
    private String pendingDownloadUrl;
    private String pendingDownloadUserAgent;
    private String pendingDownloadFileName;
    private String pendingDownloadMimeType;
    private boolean activityVisible = false;
    private boolean permissionRequestInFlight = false;
    private boolean pendingWakeEnable = false;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        activeActivity = new WeakReference<>(this);
        WakeWordService.setAppVisible(this, true);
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
        activityVisible = true;
        WakeWordService.setAppVisible(this, true);
        if (webView != null) {
            webView.onResume();
        }
        if (Prefs.hasValidToken(this) && Prefs.isEnabled(this)) {
            BackgroundSync.schedule(this);
            ReminderService.start(this);
        }
        syncWakeOnResume();
    }

    @Override
    protected void onPause() {
        if (!permissionRequestInFlight) {
            activityVisible = false;
            if (voiceBridge != null) {
                voiceBridge.pauseForBackground();
            }
            WakeWordService.setAppVisible(this, false);
        }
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
        MainActivity current = activeActivity.get();
        if (current == this) {
            activeActivity = new WeakReference<>(null);
        }
        cancelFileChooser();
        pendingDownloadUrl = null;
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
        if (Prefs.getWakeError(this).startsWith("Session khatam")) {
            Prefs.clearWakeError(this);
            WakeWordService.notifyStateChanged(this);
        }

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

    boolean isAppVisible() {
        return activityVisible;
    }

    void requestPermissionsTracked(String[] permissions, int requestCode) {
        permissionRequestInFlight = true;
        requestPermissions(permissions, requestCode);
    }

    void setBackgroundListeningEnabled(boolean enabled) {
        if (!enabled) {
            pendingWakeEnable = false;
            Prefs.setWakeEnabled(this, false);
            Prefs.clearWakeError(this);
            WakeWordService.stop(this);
            WakeWordService.notifyStateChanged(this);
            return;
        }
        String message = null;
        if (!Prefs.hasValidToken(this)) {
            message = "Session khatam ho gaya. Dobara login karein.";
        } else if (!WakeWordService.isSupported(this)) {
            message = "Is device par background voice input support nahi hai.";
        }
        if (message != null) {
            Prefs.setWakeEnabled(this, false);
            Prefs.setWakeError(this, message);
            WakeWordService.notifyStateChanged(this);
            return;
        }
        List<String> missing = new ArrayList<>();
        if (!WakeWordService.hasMicPermission(this)) {
            missing.add(Manifest.permission.RECORD_AUDIO);
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU
                && !WakeWordService.hasNotificationPermission(this)) {
            missing.add(Manifest.permission.POST_NOTIFICATIONS);
        }
        if (!missing.isEmpty()) {
            pendingWakeEnable = true;
            Prefs.clearWakeError(this);
            requestPermissionsTracked(missing.toArray(new String[0]), REQUEST_WAKE_PERMISSIONS);
            return;
        }
        enableBackgroundListeningNow();
    }

    private void enableBackgroundListeningNow() {
        pendingWakeEnable = false;
        Prefs.setWakeEnabled(this, true);
        Prefs.clearWakeError(this);
        WakeWordService.setAppVisible(this, true);
        WakeWordService.start(this);
        WakeWordService.notifyStateChanged(this);
    }

    private void syncWakeOnResume() {
        if (!Prefs.isWakeEnabled(this)) {
            WakeWordService.notifyStateChanged(this);
            return;
        }
        String message = null;
        if (!Prefs.hasValidToken(this)) {
            message = "Session khatam ho gaya. Dobara login karein.";
        } else if (!WakeWordService.isSupported(this)) {
            message = "Is device par background voice input support nahi hai.";
        } else if (!WakeWordService.hasMicPermission(this)) {
            message = "Microphone permission nahi mili. Background listening ke liye microphone allow karein.";
        } else if (!WakeWordService.hasNotificationPermission(this)) {
            message = "Notifications permission nahi mili. Background listening ke liye notifications allow karein.";
        }
        if (message != null) {
            Prefs.setWakeEnabled(this, false);
            Prefs.setWakeError(this, message);
            WakeWordService.stop(this);
            WakeWordService.notifyStateChanged(this);
            return;
        }
        WakeWordService.start(this);
        WakeWordService.notifyStateChanged(this);
    }

    static void notifyBackgroundListeningChanged(Context context) {
        MainActivity activity = activeActivity == null ? null : activeActivity.get();
        if (activity == null) {
            return;
        }
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) {
                activity.dispatchBackgroundListeningChanged();
            }
        });
    }

    private void dispatchBackgroundListeningChanged() {
        WebView view = webView;
        if (view == null) {
            return;
        }
        String state = WakeWordService.getStateJson(this);
        String script = "(function(){var s=JSON.parse(" + JSONObject.quote(state) + ");"
                + "window.__aashiBackgroundListeningState=s;"
                + "try{window.dispatchEvent(new CustomEvent('aashi-background-listening-change',{detail:s}));}catch(e){}})();";
        view.evaluateJavascript(script, null);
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
        settings.setAllowContentAccess(true);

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
                dispatchBackgroundListeningChanged();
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

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                openFileChooser(callback, params);
                return true;
            }
        });

        webView.setDownloadListener(new DownloadListener() {
            @Override
            public void onDownloadStart(String url, String userAgent, String contentDisposition, String mimetype, long contentLength) {
                handleDownloadStart(url, userAgent, contentDisposition, mimetype);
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
        requestPermissionsTracked(new String[]{Manifest.permission.RECORD_AUDIO}, REQUEST_WEB_MIC);
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        permissionRequestInFlight = false;
        boolean granted = grantResults.length > 0 && grantResults[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQUEST_WAKE_PERMISSIONS) {
            boolean shouldEnable = pendingWakeEnable;
            pendingWakeEnable = false;
            if (!shouldEnable) {
                return;
            }
            if (WakeWordService.hasMicPermission(this)
                    && WakeWordService.hasNotificationPermission(this)) {
                enableBackgroundListeningNow();
            } else {
                String message = !WakeWordService.hasMicPermission(this)
                        ? "Microphone permission nahi mili. Background listening ke liye microphone allow karein."
                        : "Notifications permission nahi mili. Background listening ke liye notifications allow karein.";
                Prefs.setWakeEnabled(this, false);
                Prefs.setWakeError(this, message);
                WakeWordService.notifyStateChanged(this);
            }
            return;
        }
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
        if (requestCode == REQUEST_STORAGE_CAMERA) {
            int action = pendingCameraAction;
            pendingCameraAction = CAMERA_ACTION_NONE;
            if (!granted) {
                Toast.makeText(this, "Camera se save karne ke liye storage permission chahiye.", Toast.LENGTH_LONG).show();
                cancelFileChooser();
                return;
            }
            if (action == CAMERA_ACTION_PHOTO) {
                launchCameraPhoto();
            } else if (action == CAMERA_ACTION_VIDEO) {
                launchCameraVideo();
            }
            return;
        }
        if (requestCode == REQUEST_STORAGE_DOWNLOAD) {
            String url = pendingDownloadUrl;
            String userAgent = pendingDownloadUserAgent;
            String fileName = pendingDownloadFileName;
            String mimeType = pendingDownloadMimeType;
            clearPendingDownload();
            if (url != null) {
                startDownload(url, userAgent, fileName, mimeType, granted);
            }
        }
    }

    @Override
    protected void onActivityResult(int requestCode, int resultCode, Intent data) {
        super.onActivityResult(requestCode, resultCode, data);
        if (requestCode != REQUEST_FILE_CHOOSER) {
            return;
        }
        ValueCallback<Uri[]> callback = filePathCallback;
        filePathCallback = null;
        filePickerIntent = null;
        if (callback == null) {
            cleanupPendingCameraUri();
            return;
        }
        boolean fromCamera = pendingCameraUri != null;
        if (resultCode != RESULT_OK) {
            cleanupPendingCameraUri();
            callback.onReceiveValue(null);
            return;
        }
        if (fromCamera) {
            Uri cameraUri = finalizePendingCameraUri();
            callback.onReceiveValue(cameraUri == null ? null : new Uri[]{cameraUri});
            return;
        }
        if (data == null) {
            callback.onReceiveValue(null);
            return;
        }
        ArrayList<Uri> selected = new ArrayList<>();
        ClipData clip = data.getClipData();
        if (clip != null) {
            for (int i = 0; i < clip.getItemCount(); i++) {
                ClipData.Item item = clip.getItemAt(i);
                Uri uri = item == null ? null : item.getUri();
                if (uri != null && !selected.contains(uri)) {
                    selected.add(uri);
                }
            }
        }
        if (selected.isEmpty() && data.getData() != null) {
            selected.add(data.getData());
        }
        if (!fileChooserMultiple && selected.size() > 1) {
            ArrayList<Uri> firstOnly = new ArrayList<>();
            firstOnly.add(selected.get(0));
            selected = firstOnly;
        }
        callback.onReceiveValue(selected.isEmpty() ? null : selected.toArray(new Uri[0]));
    }

    private void openFileChooser(ValueCallback<Uri[]> callback, WebChromeClient.FileChooserParams params) {
        cancelFileChooser();
        filePathCallback = callback;
        fileChooserMultiple = params != null && params.getMode() == WebChromeClient.FileChooserParams.MODE_OPEN_MULTIPLE;
        String[] acceptTypes = params != null ? params.getAcceptTypes() : null;

        boolean allowImages = false;
        boolean allowVideos = false;
        boolean acceptsAny = false;
        boolean acceptsNonMedia = false;
        List<String> mimeTypes = new ArrayList<>();
        List<String> imageTypes = new ArrayList<>();
        List<String> videoTypes = new ArrayList<>();

        if (acceptTypes == null || acceptTypes.length == 0) {
            acceptsAny = true;
            allowImages = true;
            allowVideos = true;
        } else {
            for (String raw : acceptTypes) {
                if (raw == null) {
                    continue;
                }
                String value = raw.trim().toLowerCase(Locale.US);
                if (value.isEmpty()) {
                    continue;
                }
                if (value.startsWith(".")) {
                    String ext = value.substring(1);
                    if (ext.equals("jpg") || ext.equals("jpeg") || ext.equals("png") || ext.equals("webp")
                            || ext.equals("gif") || ext.equals("heic") || ext.equals("heif") || ext.equals("bmp")) {
                        allowImages = true;
                        addUnique(imageTypes, "image/" + (ext.equals("jpg") ? "jpeg" : ext));
                    } else if (ext.equals("mp4") || ext.equals("mov") || ext.equals("quicktime")
                            || ext.equals("webm") || ext.equals("mkv") || ext.equals("3gp")) {
                        allowVideos = true;
                        addUnique(videoTypes, ext.equals("mov") || ext.equals("quicktime") ? "video/quicktime" : "video/" + ext);
                    } else {
                        acceptsNonMedia = true;
                    }
                    continue;
                }
                if (value.contains("/")) {
                    if (value.equals("*/*")) {
                        acceptsAny = true;
                        allowImages = true;
                        allowVideos = true;
                    } else if (value.startsWith("image/")) {
                        allowImages = true;
                        addUnique(imageTypes, value.endsWith("/*") ? "image/*" : value);
                    } else if (value.startsWith("video/")) {
                        allowVideos = true;
                        addUnique(videoTypes, value.endsWith("/*") ? "video/*" : value);
                    } else {
                        acceptsNonMedia = true;
                    }
                } else {
                    acceptsNonMedia = true;
                }
            }
        }

        Intent pick = new Intent(Intent.ACTION_OPEN_DOCUMENT);
        pick.addCategory(Intent.CATEGORY_OPENABLE);
        pick.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        if (acceptsAny || acceptsNonMedia) {
            pick.setType("*/*");
        } else if (allowImages && !allowVideos) {
            pick.setType("image/*");
            if (!imageTypes.isEmpty()) {
                pick.putExtra(Intent.EXTRA_MIME_TYPES, imageTypes.toArray(new String[0]));
            }
        } else if (allowVideos && !allowImages) {
            pick.setType("video/*");
            if (!videoTypes.isEmpty()) {
                pick.putExtra(Intent.EXTRA_MIME_TYPES, videoTypes.toArray(new String[0]));
            }
        } else if (allowImages && allowVideos) {
            pick.setType("*/*");
            mimeTypes.addAll(imageTypes);
            mimeTypes.addAll(videoTypes);
            if (mimeTypes.isEmpty()) {
                addUnique(mimeTypes, "image/*");
                addUnique(mimeTypes, "video/*");
            }
            pick.putExtra(Intent.EXTRA_MIME_TYPES, mimeTypes.toArray(new String[0]));
        } else {
            pick.setType("*/*");
        }
        if (fileChooserMultiple) {
            pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
        }
        filePickerIntent = pick;

        boolean mediaInput = allowImages || allowVideos;
        if (!mediaInput) {
            launchFilePicker();
            return;
        }
        List<String> labels = new ArrayList<>();
        List<Integer> actions = new ArrayList<>();
        labels.add("Gallery / files se chunein");
        actions.add(MEDIA_SOURCE_PICK);
        if (allowImages) {
            labels.add("Camera se photo khinchein");
            actions.add(MEDIA_SOURCE_CAMERA_PHOTO);
        }
        if (allowVideos) {
            labels.add("Camera se video banayein");
            actions.add(MEDIA_SOURCE_CAMERA_VIDEO);
        }
        fileSourceDialog = new AlertDialog.Builder(this)
                .setTitle("File chunein")
                .setItems(labels.toArray(new CharSequence[0]), (dialog, which) -> {
                    fileSourceDialog = null;
                    int action = actions.get(which);
                    if (action == MEDIA_SOURCE_PICK) {
                        launchFilePicker();
                    } else if (action == MEDIA_SOURCE_CAMERA_PHOTO) {
                        launchCamera(CAMERA_ACTION_PHOTO);
                    } else if (action == MEDIA_SOURCE_CAMERA_VIDEO) {
                        launchCamera(CAMERA_ACTION_VIDEO);
                    }
                })
                .setNegativeButton("Cancel", (dialog, which) -> cancelFileChooser())
                .setOnCancelListener(dialog -> cancelFileChooser())
                .show();
    }

    private void launchFilePicker() {
        Intent pick = filePickerIntent != null ? filePickerIntent : new Intent(Intent.ACTION_OPEN_DOCUMENT);
        try {
            startActivityForResult(pick, REQUEST_FILE_CHOOSER);
            return;
        } catch (ActivityNotFoundException ignored) {
        }
        try {
            Intent fallback = new Intent(Intent.ACTION_GET_CONTENT);
            fallback.addCategory(Intent.CATEGORY_OPENABLE);
            fallback.setType("*/*");
            fallback.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
            if (fileChooserMultiple) {
                fallback.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
            }
            startActivityForResult(fallback, REQUEST_FILE_CHOOSER);
        } catch (ActivityNotFoundException e) {
            Toast.makeText(this, "Phone par file picker nahi mila.", Toast.LENGTH_LONG).show();
            cancelFileChooser();
        }
    }

    private void launchCamera(int action) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            pendingCameraAction = action;
            requestPermissionsTracked(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQUEST_STORAGE_CAMERA);
            return;
        }
        if (action == CAMERA_ACTION_PHOTO) {
            launchCameraPhoto();
        } else {
            launchCameraVideo();
        }
    }

    private void launchCameraPhoto() {
        Uri uri = createCameraOutput(false);
        if (uri == null) {
            Toast.makeText(this, "Camera file save karne ki jagah nahi mili.", Toast.LENGTH_LONG).show();
            cancelFileChooser();
            return;
        }
        pendingCameraUri = uri;
        Intent intent = new Intent(MediaStore.ACTION_IMAGE_CAPTURE);
        intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
        intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri("camera-output", uri));
        try {
            startActivityForResult(intent, REQUEST_FILE_CHOOSER);
        } catch (ActivityNotFoundException e) {
            cleanupPendingCameraUri();
            Toast.makeText(this, "Camera app nahi mili.", Toast.LENGTH_LONG).show();
            cancelFileChooser();
        }
    }

    private void launchCameraVideo() {
        Uri uri = createCameraOutput(true);
        if (uri == null) {
            Toast.makeText(this, "Camera video save karne ki jagah nahi mili.", Toast.LENGTH_LONG).show();
            cancelFileChooser();
            return;
        }
        pendingCameraUri = uri;
        Intent intent = new Intent(MediaStore.ACTION_VIDEO_CAPTURE);
        intent.putExtra(MediaStore.EXTRA_OUTPUT, uri);
        intent.putExtra(MediaStore.EXTRA_VIDEO_QUALITY, 1);
        intent.addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        intent.setClipData(ClipData.newRawUri("camera-output", uri));
        try {
            startActivityForResult(intent, REQUEST_FILE_CHOOSER);
        } catch (ActivityNotFoundException e) {
            cleanupPendingCameraUri();
            Toast.makeText(this, "Video camera app nahi mili.", Toast.LENGTH_LONG).show();
            cancelFileChooser();
        }
    }

    private Uri createCameraOutput(boolean video) {
        String timestamp = new SimpleDateFormat("yyyyMMdd_HHmmss", Locale.US).format(new Date());
        try {
            ContentValues values = new ContentValues();
            if (!video) {
                String name = "IMG_" + timestamp + ".jpg";
                values.put(MediaStore.Images.Media.DISPLAY_NAME, name);
                values.put(MediaStore.Images.Media.MIME_TYPE, "image/jpeg");
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                    values.put(MediaStore.Images.Media.RELATIVE_PATH, Environment.DIRECTORY_PICTURES + "/Kaam OS");
                    values.put(MediaStore.Images.Media.IS_PENDING, 1);
                } else {
                    File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_PICTURES), "Kaam OS");
                    if (!dir.exists() && !dir.mkdirs()) {
                        return null;
                    }
                    values.put(MediaStore.Images.Media.DATA, new File(dir, name).getAbsolutePath());
                }
                return getContentResolver().insert(MediaStore.Images.Media.EXTERNAL_CONTENT_URI, values);
            }
            String name = "VID_" + timestamp + ".mp4";
            values.put(MediaStore.Video.Media.DISPLAY_NAME, name);
            values.put(MediaStore.Video.Media.MIME_TYPE, "video/mp4");
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                values.put(MediaStore.Video.Media.RELATIVE_PATH, Environment.DIRECTORY_MOVIES + "/Kaam OS");
                values.put(MediaStore.Video.Media.IS_PENDING, 1);
            } else {
                File dir = new File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_MOVIES), "Kaam OS");
                if (!dir.exists() && !dir.mkdirs()) {
                    return null;
                }
                values.put(MediaStore.Video.Media.DATA, new File(dir, name).getAbsolutePath());
            }
            return getContentResolver().insert(MediaStore.Video.Media.EXTERNAL_CONTENT_URI, values);
        } catch (Exception e) {
            return null;
        }
    }

    private Uri finalizePendingCameraUri() {
        Uri uri = pendingCameraUri;
        pendingCameraUri = null;
        if (uri == null) {
            return null;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            ContentValues values = new ContentValues();
            values.put(MediaStore.MediaColumns.IS_PENDING, 0);
            try {
                getContentResolver().update(uri, values, null, null);
            } catch (Exception ignored) {
            }
        }
        return uri;
    }

    private void cleanupPendingCameraUri() {
        Uri uri = pendingCameraUri;
        pendingCameraUri = null;
        if (uri != null) {
            try {
                getContentResolver().delete(uri, null, null);
            } catch (Exception ignored) {
            }
        }
    }

    private void cancelFileChooser() {
        if (fileSourceDialog != null) {
            try {
                fileSourceDialog.dismiss();
            } catch (Exception ignored) {
            }
            fileSourceDialog = null;
        }
        cleanupPendingCameraUri();
        filePickerIntent = null;
        pendingCameraAction = CAMERA_ACTION_NONE;
        ValueCallback<Uri[]> callback = filePathCallback;
        filePathCallback = null;
        if (callback != null) {
            callback.onReceiveValue(null);
        }
    }

    private static void addUnique(List<String> values, String value) {
        if (value != null && !value.isEmpty() && !values.contains(value)) {
            values.add(value);
        }
    }

    private void handleDownloadStart(String url, String userAgent, String contentDisposition, String mimetype) {
        if (TextUtils.isEmpty(url)) {
            return;
        }
        String mimeType = TextUtils.isEmpty(mimetype) ? "application/octet-stream" : mimetype;
        String fileName = URLUtil.guessFileName(url, contentDisposition, mimeType);
        if (TextUtils.isEmpty(fileName)) {
            fileName = "kaam-os-download";
            if (mimeType.contains("json")) {
                fileName += ".json";
            } else if (mimeType.contains("csv")) {
                fileName += ".csv";
            }
        }
        fileName = fileName.replaceAll("[\\\\/:*?\"<>|\\x00-\\x1F]", "_").trim();
        if (fileName.isEmpty()) {
            fileName = "kaam-os-download";
        }
        try {
            CookieManager.getInstance().flush();
        } catch (Exception ignored) {
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q
                && checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) != PackageManager.PERMISSION_GRANTED) {
            pendingDownloadUrl = url;
            pendingDownloadUserAgent = userAgent;
            pendingDownloadFileName = fileName;
            pendingDownloadMimeType = mimeType;
            requestPermissionsTracked(new String[]{Manifest.permission.WRITE_EXTERNAL_STORAGE}, REQUEST_STORAGE_DOWNLOAD);
            return;
        }
        startDownload(url, userAgent, fileName, mimeType, true);
    }

    private void startDownload(String url, String userAgent, String fileName, String mimeType, boolean preferPublicDownloads) {
        if (TextUtils.isEmpty(url)) {
            return;
        }
        try {
            DownloadManager manager = (DownloadManager) getSystemService(DOWNLOAD_SERVICE);
            if (manager == null) {
                Toast.makeText(this, "Download manager nahi mila.", Toast.LENGTH_LONG).show();
                return;
            }
            DownloadManager.Request request = new DownloadManager.Request(Uri.parse(url));
            request.setMimeType(mimeType);
            String cookies = CookieManager.getInstance().getCookie(url);
            if (!TextUtils.isEmpty(cookies)) {
                request.addRequestHeader("Cookie", cookies);
            }
            if (!TextUtils.isEmpty(userAgent)) {
                request.addRequestHeader("User-Agent", userAgent);
            }
            request.setTitle(fileName);
            request.setDescription("Kaam OS download");
            request.setNotificationVisibility(DownloadManager.Request.VISIBILITY_VISIBLE_NOTIFY_COMPLETED);
            request.setAllowedOverMetered(true);
            request.setAllowedOverRoaming(true);
            boolean storageGranted = Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q
                    || checkSelfPermission(Manifest.permission.WRITE_EXTERNAL_STORAGE) == PackageManager.PERMISSION_GRANTED;
            boolean usePublicDownloads = preferPublicDownloads && storageGranted;
            if (usePublicDownloads) {
                request.setDestinationInExternalPublicDir(Environment.DIRECTORY_DOWNLOADS, fileName);
            } else {
                request.setDestinationInExternalFilesDir(this, Environment.DIRECTORY_DOWNLOADS, fileName);
            }
            manager.enqueue(request);
            String location = usePublicDownloads ? "Downloads" : "app ke Download folder";
            Toast.makeText(this, "Download shuru: " + fileName + " (" + location + ")", Toast.LENGTH_LONG).show();
        } catch (Exception e) {
            Toast.makeText(this, "Download shuru nahi ho saka. Dobara try karein.", Toast.LENGTH_LONG).show();
        }
    }

    private void clearPendingDownload() {
        pendingDownloadUrl = null;
        pendingDownloadUserAgent = null;
        pendingDownloadFileName = null;
        pendingDownloadMimeType = null;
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
