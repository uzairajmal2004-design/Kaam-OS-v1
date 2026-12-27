package com.uzair.aashi.reminders;

import android.content.Context;
import android.content.SharedPreferences;

import org.json.JSONArray;

import java.util.ArrayList;
import java.util.List;
import java.util.Map;

public final class Prefs {
    private static final String FILE = "aashi_reminders_prefs";
    private static final String KEY_TOKEN = "token";
    private static final String KEY_TOKEN_EXPIRES_AT = "token_expires_at";
    private static final String KEY_ENABLED = "enabled";
    private static final String KEY_SETUP_PROMPTED = "setup_prompted";
    private static final String KEY_LAST_SYNC = "last_sync";
    private static final String KEY_REMINDERS = "reminders_json";
    private static final String DELIVERED_PREFIX = "delivered_";

    private Prefs() {
    }

    private static SharedPreferences sp(Context c) {
        return c.getApplicationContext().getSharedPreferences(FILE, Context.MODE_PRIVATE);
    }

    public static String getToken(Context c) {
        return sp(c).getString(KEY_TOKEN, "");
    }

    public static boolean hasValidToken(Context c) {
        SharedPreferences p = sp(c);
        String token = p.getString(KEY_TOKEN, "");
        if (token == null || token.isEmpty()) {
            return false;
        }
        long expiresAt = p.getLong(KEY_TOKEN_EXPIRES_AT, 0L);
        return expiresAt == 0L || expiresAt > System.currentTimeMillis() / 1000L;
    }

    public static void saveToken(Context c, String token, long expiresInSeconds) {
        long seconds = expiresInSeconds > 0 ? expiresInSeconds : 30L * 24L * 60L * 60L;
        long expiresAt = System.currentTimeMillis() / 1000L + seconds;
        sp(c).edit()
                .putString(KEY_TOKEN, token)
                .putLong(KEY_TOKEN_EXPIRES_AT, expiresAt)
                .apply();
    }

    public static void clearToken(Context c) {
        sp(c).edit().remove(KEY_TOKEN).remove(KEY_TOKEN_EXPIRES_AT).apply();
    }

    public static boolean isEnabled(Context c) {
        return sp(c).getBoolean(KEY_ENABLED, false);
    }

    public static void setEnabled(Context c, boolean enabled) {
        sp(c).edit().putBoolean(KEY_ENABLED, enabled).apply();
    }

    public static boolean isSetupPrompted(Context c) {
        return sp(c).getBoolean(KEY_SETUP_PROMPTED, false);
    }

    public static void markSetupPrompted(Context c) {
        sp(c).edit().putBoolean(KEY_SETUP_PROMPTED, true).apply();
    }

    public static long getLastSync(Context c) {
        return sp(c).getLong(KEY_LAST_SYNC, 0L);
    }

    public static void setLastSync(Context c, long millis) {
        sp(c).edit().putLong(KEY_LAST_SYNC, millis).apply();
    }

    public static List<Reminder> getCachedReminders(Context c) {
        List<Reminder> out = new ArrayList<>();
        String raw = sp(c).getString(KEY_REMINDERS, "[]");
        try {
            JSONArray arr = new JSONArray(raw);
            for (int i = 0; i < arr.length(); i++) {
                Reminder r = Reminder.fromJson(arr.optJSONObject(i));
                if (r.id > 0) {
                    out.add(r);
                }
            }
        } catch (Exception ignored) {
        }
        return out;
    }

    public static void saveCachedReminders(Context c, List<Reminder> reminders) {
        JSONArray arr = new JSONArray();
        if (reminders != null) {
            for (Reminder r : reminders) {
                try {
                    arr.put(r.toJson());
                } catch (Exception ignored) {
                }
            }
        }
        sp(c).edit().putString(KEY_REMINDERS, arr.toString()).apply();
    }

    private static String deliveredKey(Reminder r) {
        return DELIVERED_PREFIX + r.id + "_" + r.dueAt;
    }

    public static boolean isDelivered(Context c, Reminder r) {
        return sp(c).getBoolean(deliveredKey(r), false);
    }

    public static void markDelivered(Context c, Reminder r) {
        sp(c).edit().putBoolean(deliveredKey(r), true).apply();
    }

    public static void clearDeliveredForId(Context c, long id) {
        SharedPreferences p = sp(c);
        SharedPreferences.Editor editor = p.edit();
        String prefix = DELIVERED_PREFIX + id + "_";
        Map<String, ?> all = p.getAll();
        for (String key : all.keySet()) {
            if (key != null && key.startsWith(prefix)) {
                editor.remove(key);
            }
        }
        editor.apply();
    }

    public static void clearSession(Context c) {
        SharedPreferences p = sp(c);
        SharedPreferences.Editor editor = p.edit();
        editor.remove(KEY_TOKEN);
        editor.remove(KEY_TOKEN_EXPIRES_AT);
        editor.remove(KEY_LAST_SYNC);
        editor.remove(KEY_REMINDERS);
        for (String key : p.getAll().keySet()) {
            if (key != null && key.startsWith(DELIVERED_PREFIX)) {
                editor.remove(key);
            }
        }
        editor.apply();
    }

    public static void clearAll(Context c) {
        sp(c).edit().clear().apply();
    }
}
