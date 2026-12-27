package com.uzair.aashi.reminders;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;

import java.util.List;

public final class AlarmScheduler {
    public static final String ACTION_REMINDER = "com.uzair.aashi.reminders.ACTION_REMINDER";
    public static final String EXTRA_ID = "reminder_id";

    private AlarmScheduler() {
    }

    private static PendingIntent alarmIntent(Context c, long id) {
        Intent intent = new Intent(c, AlarmReceiver.class);
        intent.setAction(ACTION_REMINDER);
        intent.putExtra(EXTRA_ID, id);
        intent.setData(Uri.parse("aashi://reminder/" + id));
        int flags = PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getBroadcast(c, (int) (id % 2147483647L), intent, flags);
    }

    public static boolean canScheduleExact(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) {
            return false;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            return am.canScheduleExactAlarms();
        }
        return true;
    }

    public static void scheduleAll(Context c, List<Reminder> reminders) {
        if (reminders == null) {
            return;
        }
        for (Reminder r : reminders) {
            if (r.id > 0 && !Prefs.isDelivered(c, r)) {
                scheduleAlarm(c, r);
            }
        }
    }

    public static void scheduleAlarm(Context c, Reminder r) {
        if (r == null || r.id <= 0) {
            return;
        }
        long triggerAt = r.dueMillis();
        if (triggerAt <= 0) {
            return;
        }
        long now = System.currentTimeMillis();
        if (triggerAt < now) {
            triggerAt = now + 1000L;
        }
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) {
            return;
        }
        PendingIntent pi = alarmIntent(c, r.id);
        boolean exact = canScheduleExact(c);
        try {
            if (exact) {
                am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } else {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            }
        } catch (SecurityException e) {
            try {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, triggerAt, pi);
            } catch (Exception ignored) {
            }
        } catch (Exception ignored) {
        }
    }

    public static void cancelAlarm(Context c, long id) {
        if (id <= 0) {
            return;
        }
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) {
            return;
        }
        try {
            am.cancel(alarmIntent(c, id));
        } catch (Exception ignored) {
        }
    }
}
