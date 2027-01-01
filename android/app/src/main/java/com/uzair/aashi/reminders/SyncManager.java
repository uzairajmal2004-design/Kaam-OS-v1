package com.uzair.aashi.reminders;

import android.content.Context;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public final class SyncManager {
    public static class SyncResult {
        public boolean ok;
        public boolean authExpired;
        public String error = "";
        public int count;
    }

    private static final Object LOCK = new Object();

    private SyncManager() {
    }

    public static SyncResult sync(Context context) {
        Context app = context.getApplicationContext();
        synchronized (LOCK) {
            SyncResult result = new SyncResult();
            if (!Prefs.hasValidToken(app)) {
                if (!Prefs.getToken(app).isEmpty()) {
                    logout(app);
                }
                result.authExpired = true;
                result.error = "Session khatam ho gaya. Dobara login karein.";
                return result;
            }
            String token = Prefs.getToken(app);
            try {
                List<Reminder> remote = ApiClient.fetchReminders(token);
                List<Reminder> deliverable = new ArrayList<>();
                for (Reminder r : remote) {
                    if (Prefs.isDelivered(app, r)) {
                        try {
                            ApiClient.patchReminder(token, r.id, new JSONObject().put("notified", true));
                        } catch (ApiClient.ApiException e) {
                            if (e.authExpired) {
                                throw e;
                            }
                        } catch (Exception ignored) {
                        }
                    } else {
                        deliverable.add(r);
                    }
                }
                Prefs.saveCachedReminders(app, deliverable);
                Prefs.setLastSync(app, System.currentTimeMillis());
                if (Prefs.isEnabled(app)) {
                    AlarmScheduler.scheduleAll(app, deliverable);
                }
                result.ok = true;
                result.count = deliverable.size();
                return result;
            } catch (ApiClient.ApiException e) {
                if (e.authExpired) {
                    logout(app);
                    result.authExpired = true;
                    result.error = "Session khatam ho gaya. Dobara login karein.";
                    return result;
                }
                result.error = e.getMessage();
                return result;
            } catch (Exception e) {
                result.error = e.getMessage() != null && !e.getMessage().isEmpty()
                        ? e.getMessage()
                        : "Sync nahi ho paya. Internet check karein.";
                return result;
            }
        }
    }

    public static void markNotifiedAsync(Context context, long id) {
        Context app = context.getApplicationContext();
        Thread t = new Thread(() -> {
            String token = Prefs.getToken(app);
            if (token == null || token.isEmpty() || !Prefs.hasValidToken(app)) {
                return;
            }
            try {
                ApiClient.patchReminder(token, id, new JSONObject().put("notified", true));
            } catch (ApiClient.ApiException e) {
                if (e.authExpired) {
                    logout(app);
                }
            } catch (Exception ignored) {
            }
        });
        t.setDaemon(true);
        t.start();
    }

    public static boolean markDone(Context context, long id) {
        Context app = context.getApplicationContext();
        boolean ok = false;
        String token = Prefs.getToken(app);
        if (token != null && !token.isEmpty() && Prefs.hasValidToken(app)) {
            try {
                ApiClient.patchReminder(token, id, new JSONObject().put("status", "done"));
                ok = true;
            } catch (ApiClient.ApiException e) {
                if (e.authExpired) {
                    logout(app);
                }
            } catch (Exception ignored) {
            }
        }
        Prefs.clearDeliveredForId(app, id);
        AlarmScheduler.cancelAlarm(app, id);
        List<Reminder> cached = Prefs.getCachedReminders(app);
        List<Reminder> remaining = new ArrayList<>();
        for (Reminder r : cached) {
            if (r.id != id) {
                remaining.add(r);
            }
        }
        Prefs.saveCachedReminders(app, remaining);
        return ok;
    }

    public static void logout(Context context) {
        Context app = context.getApplicationContext();
        List<Reminder> cached = Prefs.getCachedReminders(app);
        for (Reminder r : cached) {
            AlarmScheduler.cancelAlarm(app, r.id);
        }
        ReminderService.stop(app);
        WakeWordService.stop(app);
        BackgroundSync.cancel(app);
        NotificationHelper.cancelAll(app);
        Prefs.clearSession(app);
        WakeWordService.notifyStateChanged(app);
    }
}
