package com.uzair.aashi.reminders;

import android.app.job.JobParameters;
import android.app.job.JobService;
import android.content.Context;

public class ReminderSyncJobService extends JobService {
    @Override
    public boolean onStartJob(JobParameters params) {
        Context app = getApplicationContext();
        Thread t = new Thread(() -> {
            try {
                if (Prefs.isEnabled(app) && Prefs.hasValidToken(app)) {
                    SyncManager.SyncResult result = SyncManager.sync(app);
                    if (result.authExpired) {
                        ReminderService.stop(app);
                        BackgroundSync.cancel(app);
                    }
                }
            } finally {
                jobFinished(params, false);
            }
        });
        t.setDaemon(true);
        t.start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return true;
    }
}
