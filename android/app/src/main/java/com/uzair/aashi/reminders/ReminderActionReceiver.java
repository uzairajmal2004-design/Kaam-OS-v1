package com.uzair.aashi.reminders;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class ReminderActionReceiver extends BroadcastReceiver {
    public static final String ACTION_DONE = "com.uzair.aashi.reminders.ACTION_DONE";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) {
            return;
        }
        long id = intent.getLongExtra(AlarmScheduler.EXTRA_ID, -1L);
        if (id <= 0) {
            return;
        }
        Context app = context.getApplicationContext();
        NotificationHelper.cancelReminder(app, id);
        final BroadcastReceiver.PendingResult pending = goAsync();
        Thread t = new Thread(() -> {
            try {
                SyncManager.markDone(app, id);
            } finally {
                if (pending != null) {
                    try {
                        pending.finish();
                    } catch (Exception ignored) {
                    }
                }
            }
        });
        t.setDaemon(true);
        t.start();
    }
}
