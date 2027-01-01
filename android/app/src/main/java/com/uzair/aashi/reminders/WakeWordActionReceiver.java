package com.uzair.aashi.reminders;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

public class WakeWordActionReceiver extends BroadcastReceiver {
    public static final String ACTION_STOP = "com.uzair.aashi.reminders.ACTION_WAKE_STOP";

    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null || !ACTION_STOP.equals(intent.getAction())) {
            return;
        }
        Context app = context.getApplicationContext();
        Prefs.setWakeEnabled(app, false);
        Prefs.clearWakeError(app);
        WakeWordService.stop(app);
        WakeWordService.notifyStateChanged(app);
    }
}
