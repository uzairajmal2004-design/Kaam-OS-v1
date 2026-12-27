package com.uzair.aashi.reminders;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.media.AudioAttributes;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;

public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (intent == null) {
            return;
        }
        Context app = context.getApplicationContext();
        long id = intent.getLongExtra(AlarmScheduler.EXTRA_ID, -1L);
        if (id <= 0) {
            return;
        }
        if (!Prefs.isEnabled(app) || !Prefs.hasValidToken(app)) {
            return;
        }

        List<Reminder> cached = Prefs.getCachedReminders(app);
        Reminder reminder = null;
        for (Reminder r : cached) {
            if (r.id == id) {
                reminder = r;
                break;
            }
        }
        if (reminder == null || Prefs.isDelivered(app, reminder)) {
            return;
        }

        Prefs.markDelivered(app, reminder);
        List<Reminder> remaining = new ArrayList<>();
        for (Reminder r : cached) {
            if (r.id != id) {
                remaining.add(r);
            }
        }
        Prefs.saveCachedReminders(app, remaining);

        NotificationHelper.showReminder(app, reminder);
        SyncManager.markNotifiedAsync(app, reminder.id);

        final BroadcastReceiver.PendingResult pending = goAsync();
        AtomicBoolean finished = new AtomicBoolean(false);
        Runnable done = () -> {
            if (finished.compareAndSet(false, true)) {
                if (pending != null) {
                    try {
                        pending.finish();
                    } catch (Exception ignored) {
                    }
                }
            }
        };
        speakReminder(app, reminder, done);
    }

    private void speakReminder(Context app, Reminder reminder, Runnable onDone) {
        AtomicBoolean done = new AtomicBoolean(false);
        Handler main = new Handler(Looper.getMainLooper());
        final TextToSpeech[] holder = new TextToSpeech[1];

        Runnable finish = () -> {
            if (done.compareAndSet(false, true)) {
                TextToSpeech t = holder[0];
                if (t != null) {
                    try {
                        t.shutdown();
                    } catch (Exception ignored) {
                    }
                }
                onDone.run();
            }
        };

        main.postDelayed(finish, 8000L);

        try {
            TextToSpeech tts = new TextToSpeech(app, status -> {
                TextToSpeech engine = holder[0];
                if (engine == null) {
                    return;
                }
                if (done.get()) {
                    try {
                        engine.shutdown();
                    } catch (Exception ignored) {
                    }
                    return;
                }
                if (status != TextToSpeech.SUCCESS) {
                    finish.run();
                    return;
                }
                try {
                    int lang = engine.setLanguage(new Locale("ur", "PK"));
                    if (lang == TextToSpeech.LANG_MISSING_DATA || lang == TextToSpeech.LANG_NOT_SUPPORTED) {
                        engine.setLanguage(Locale.getDefault());
                    }
                    AudioAttributes attrs = new AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ALARM)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                            .build();
                    engine.setAudioAttributes(attrs);
                    engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                        @Override
                        public void onStart(String utteranceId) {
                        }

                        @Override
                        public void onDone(String utteranceId) {
                            finish.run();
                        }

                        @Override
                        public void onError(String utteranceId) {
                            finish.run();
                        }
                    });
                    String speech = reminder.speechText != null && !reminder.speechText.isEmpty()
                            ? reminder.speechText
                            : reminder.title;
                    if (speech == null || speech.trim().isEmpty()) {
                        speech = "Aap ka reminder aa gaya hai";
                    }
                    Bundle params = new Bundle();
                    params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, 1.0f);
                    int res = engine.speak(
                            speech,
                            TextToSpeech.QUEUE_FLUSH,
                            params,
                            "aashi_reminder_" + reminder.id
                    );
                    if (res == TextToSpeech.ERROR) {
                        finish.run();
                    }
                } catch (Exception e) {
                    finish.run();
                }
            });
            holder[0] = tts;
        } catch (Exception e) {
            finish.run();
        }
    }
}
