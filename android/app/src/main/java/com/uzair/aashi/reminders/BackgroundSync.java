package com.uzair.aashi.reminders;

import android.app.job.JobInfo;
import android.app.job.JobScheduler;
import android.content.ComponentName;
import android.content.Context;

public final class BackgroundSync {
    private static final int JOB_ID = 7302;
    private static final long PERIOD_MILLIS = 15L * 60L * 1000L;

    private BackgroundSync() {
    }

    public static void schedule(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js == null) {
            return;
        }
        try {
            JobInfo job = new JobInfo.Builder(
                    JOB_ID,
                    new ComponentName(c, ReminderSyncJobService.class)
            )
                    .setPeriodic(PERIOD_MILLIS)
                    .setPersisted(true)
                    .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
                    .build();
            js.schedule(job);
        } catch (Exception ignored) {
        }
    }

    public static void cancel(Context c) {
        JobScheduler js = c.getSystemService(JobScheduler.class);
        if (js != null) {
            try {
                js.cancel(JOB_ID);
            } catch (Exception ignored) {
            }
        }
    }
}
