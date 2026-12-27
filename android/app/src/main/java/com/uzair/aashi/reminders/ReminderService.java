package com.uzair.aashi.reminders;

import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.IBinder;

import java.util.concurrent.Executors;
import java.util.concurrent.ScheduledExecutorService;
import java.util.concurrent.TimeUnit;

public class ReminderService extends Service {
    private ScheduledExecutorService executor;

    @Override
    public void onCreate() {
        super.onCreate();
        NotificationHelper.ensureChannels(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            Notification notification = NotificationHelper.buildServiceNotification(this);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        NotificationHelper.SERVICE_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_DATA_SYNC
                );
            } else {
                startForeground(NotificationHelper.SERVICE_NOTIFICATION_ID, notification);
            }
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }

        if (executor == null || executor.isShutdown()) {
            executor = Executors.newSingleThreadScheduledExecutor();
            executor.scheduleWithFixedDelay(this::pollOnce, 0L, 30L, TimeUnit.SECONDS);
        }
        return START_STICKY;
    }

    private void pollOnce() {
        try {
            if (!Prefs.isEnabled(this) || !Prefs.hasValidToken(this)) {
                stopSelf();
                return;
            }
            SyncManager.SyncResult result = SyncManager.sync(this);
            if (result.authExpired) {
                stopSelf();
            }
        } catch (Throwable ignored) {
        }
    }

    @Override
    public void onDestroy() {
        if (executor != null) {
            executor.shutdownNow();
            executor = null;
        }
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    public static void start(Context context) {
        Context app = context.getApplicationContext();
        if (!Prefs.isEnabled(app) || !Prefs.hasValidToken(app)) {
            return;
        }
        try {
            Intent intent = new Intent(app, ReminderService.class);
            app.startForegroundService(intent);
        } catch (Exception ignored) {
        }
    }

    public static void stop(Context context) {
        try {
            context.getApplicationContext().stopService(new Intent(context.getApplicationContext(), ReminderService.class));
        } catch (Exception ignored) {
        }
    }
}
