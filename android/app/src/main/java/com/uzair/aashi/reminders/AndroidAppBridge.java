package com.uzair.aashi.reminders;

import android.webkit.JavascriptInterface;

public class AndroidAppBridge {
    private final MainActivity activity;

    public AndroidAppBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public void setSessionToken(String token, long expiresInSeconds) {
        if (token == null || token.isEmpty()) {
            return;
        }
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) {
                activity.onNativeSessionToken(token, expiresInSeconds);
            }
        });
    }

    @JavascriptInterface
    public void openReminderSettings() {
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) {
                activity.openReminderSettings();
            }
        });
    }

    @JavascriptInterface
    public boolean isRemindersEnabled() {
        return activity.isRemindersEnabled();
    }

    @JavascriptInterface
    public boolean isBackgroundListeningSupported() {
        return WakeWordService.isSupported(activity);
    }

    @JavascriptInterface
    public String getBackgroundListeningState() {
        return WakeWordService.getStateJson(activity);
    }

    @JavascriptInterface
    public void setBackgroundListeningEnabled(boolean enabled) {
        activity.runOnUiThread(() -> {
            if (!activity.isFinishing() && !activity.isDestroyed()) {
                activity.setBackgroundListeningEnabled(enabled);
            }
        });
    }
}
