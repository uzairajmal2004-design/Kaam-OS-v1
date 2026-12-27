package com.uzair.aashi.reminders;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class BootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        Context app = context.getApplicationContext();
        if (!Prefs.isEnabled(app) || !Prefs.hasValidToken(app)) {
            return;
        }
        BackgroundSync.schedule(app);
        AlarmScheduler.scheduleAll(app, Prefs.getCachedReminders(app));
    }
}
