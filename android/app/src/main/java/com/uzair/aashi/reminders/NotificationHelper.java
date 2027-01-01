package com.uzair.aashi.reminders;

import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;

public final class NotificationHelper {
    public static final String CHANNEL_REMINDERS = "aashi_reminders";
    public static final String CHANNEL_SERVICE = "aashi_service";
    public static final String CHANNEL_WAKE = "aashi_wake";
    public static final int SERVICE_NOTIFICATION_ID = 7301;
    public static final int WAKE_NOTIFICATION_ID = 7303;
    private static final int ACCENT_COLOR = 0xFF0F6B5C;

    private NotificationHelper() {
    }

    public static void ensureChannels(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null) {
            return;
        }
        NotificationChannel reminders = new NotificationChannel(
                CHANNEL_REMINDERS,
                c.getString(R.string.reminder_channel_name),
                NotificationManager.IMPORTANCE_HIGH
        );
        reminders.setDescription(c.getString(R.string.reminder_channel_description));
        reminders.enableVibration(true);
        reminders.setVibrationPattern(new long[]{0, 250, 150, 250});
        reminders.setLockscreenVisibility(Notification.VISIBILITY_PRIVATE);
        nm.createNotificationChannel(reminders);

        NotificationChannel service = new NotificationChannel(
                CHANNEL_SERVICE,
                c.getString(R.string.service_channel_name),
                NotificationManager.IMPORTANCE_LOW
        );
        service.setDescription(c.getString(R.string.service_channel_description));
        service.setShowBadge(false);
        nm.createNotificationChannel(service);

        NotificationChannel wake = new NotificationChannel(
                CHANNEL_WAKE,
                c.getString(R.string.wake_channel_name),
                NotificationManager.IMPORTANCE_LOW
        );
        wake.setDescription(c.getString(R.string.wake_channel_description));
        wake.setShowBadge(false);
        wake.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        nm.createNotificationChannel(wake);
    }

    private static int notificationId(long reminderId) {
        return (int) (1000L + Math.abs(reminderId % 1000000000L));
    }

    public static void showReminder(Context c, Reminder r) {
        ensureChannels(c);
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm == null || r == null) {
            return;
        }
        int requestCode = (int) (r.id % 2147483647L);

        Intent openIntent = new Intent(c, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                c, requestCode, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent doneIntent = new Intent(c, ReminderActionReceiver.class);
        doneIntent.setAction(ReminderActionReceiver.ACTION_DONE);
        doneIntent.putExtra(AlarmScheduler.EXTRA_ID, r.id);
        PendingIntent donePending = PendingIntent.getBroadcast(
                c, requestCode, doneIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        String title = r.title == null || r.title.isEmpty()
                ? c.getString(R.string.app_name)
                : r.title;
        String speech = r.speechText != null && !r.speechText.isEmpty() ? r.speechText : title;
        String due = r.displayDue();
        String bigText = due == null || due.isEmpty() ? speech : speech + "\n" + due;

        Notification.Action doneAction = new Notification.Action.Builder(
                Icon.createWithResource(c, android.R.drawable.ic_menu_close_clear_cancel),
                c.getString(R.string.done_action),
                donePending
        ).build();

        Notification notification = new Notification.Builder(c, CHANNEL_REMINDERS)
                .setSmallIcon(R.drawable.ic_stat_bell)
                .setContentTitle(title)
                .setContentText(speech)
                .setSubText(c.getString(R.string.reminder_notification_title))
                .setStyle(new Notification.BigTextStyle().bigText(bigText))
                .setColor(ACCENT_COLOR)
                .setAutoCancel(true)
                .setCategory(Notification.CATEGORY_REMINDER)
                .setVisibility(Notification.VISIBILITY_PRIVATE)
                .setPriority(Notification.PRIORITY_HIGH)
                .setContentIntent(contentIntent)
                .addAction(doneAction)
                .setWhen(System.currentTimeMillis())
                .setShowWhen(true)
                .build();

        try {
            nm.notify(notificationId(r.id), notification);
        } catch (SecurityException ignored) {
        }
    }

    public static Notification buildServiceNotification(Context c) {
        ensureChannels(c);
        Intent openIntent = new Intent(c, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                c, 7001, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent settingsIntent = new Intent(c, ReminderSetupActivity.class);
        PendingIntent settingsPending = PendingIntent.getActivity(
                c, 7002, settingsIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification.Action settingsAction = new Notification.Action.Builder(
                Icon.createWithResource(c, android.R.drawable.ic_menu_preferences),
                c.getString(R.string.settings_action),
                settingsPending
        ).build();

        return new Notification.Builder(c, CHANNEL_SERVICE)
                .setSmallIcon(R.drawable.ic_stat_bell)
                .setContentTitle(c.getString(R.string.service_notification_title))
                .setContentText(c.getString(R.string.service_notification_text))
                .setColor(ACCENT_COLOR)
                .setOngoing(true)
                .setShowWhen(false)
                .setContentIntent(contentIntent)
                .addAction(settingsAction)
                .build();
    }

    public static Notification buildWakeNotification(Context c) {
        ensureChannels(c);
        Intent openIntent = new Intent(c, MainActivity.class);
        openIntent.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        PendingIntent contentIntent = PendingIntent.getActivity(
                c, 7003, openIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );

        Intent stopIntent = new Intent(c, WakeWordActionReceiver.class);
        stopIntent.setAction(WakeWordActionReceiver.ACTION_STOP);
        PendingIntent stopPending = PendingIntent.getBroadcast(
                c, 7004, stopIntent,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE
        );
        Notification.Action stopAction = new Notification.Action.Builder(
                Icon.createWithResource(c, android.R.drawable.ic_menu_close_clear_cancel),
                c.getString(R.string.wake_stop_action),
                stopPending
        ).build();

        return new Notification.Builder(c, CHANNEL_WAKE)
                .setSmallIcon(R.drawable.ic_stat_bell)
                .setContentTitle(c.getString(R.string.wake_notification_title))
                .setContentText(c.getString(R.string.wake_notification_text))
                .setStyle(new Notification.BigTextStyle().bigText(c.getString(R.string.wake_notification_text)))
                .setColor(ACCENT_COLOR)
                .setOngoing(true)
                .setShowWhen(false)
                .setCategory(Notification.CATEGORY_SERVICE)
                .setVisibility(Notification.VISIBILITY_PUBLIC)
                .setContentIntent(contentIntent)
                .addAction(stopAction)
                .build();
    }

    public static void cancelWakeNotification(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) {
            try {
                nm.cancel(WAKE_NOTIFICATION_ID);
            } catch (Exception ignored) {
            }
        }
    }

    public static void cancelReminder(Context c, long reminderId) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) {
            nm.cancel(notificationId(reminderId));
        }
    }

    public static void cancelAll(Context c) {
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        if (nm != null) {
            try {
                nm.cancelAll();
            } catch (Exception ignored) {
            }
        }
    }
}
