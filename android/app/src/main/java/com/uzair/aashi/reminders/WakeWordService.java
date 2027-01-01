package com.uzair.aashi.reminders;

import android.Manifest;
import android.app.Notification;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.File;
import java.text.Normalizer;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.regex.Pattern;

public class WakeWordService extends Service {
    private static final String[] LANGUAGES = {"ur-PK", "hi-IN", "en-IN"};
    private static final Set<String> WAKE_TOKENS = new HashSet<>(Arrays.asList(
            "aashi", "ashi", "ashee", "ashy", "aashy", "aash", "aishy", "aishi",
            "ayshi", "ayshy", "aashii", "aashi",
            "عاشی", "آشی", "ایشی", "آیشی", "عشی", "عاشیه", "عاشیہ", "آشیه",
            "आशी", "अशी", "आशि", "अशि", "आसी", "आईशी", "आयशी", "आइशी"
    ));
    private static final Pattern SLEEP_LATIN = Pattern.compile(
            "^(?:(?:please|plz|ab|abhi|ok|okay|acha|achha|theek|hai|ji)\\s+)*"
                    + "(?:so+\\s*(?:ja+o|jaao|ja|jaye)|soo?\\s*ja+o|"
                    + "band\\s*(?:ho+|hu+)?\\s*(?:ja+o|jaao|ja|jaye)?|"
                    + "bund\\s*(?:ho+|hu+)?\\s*(?:ja+o|jaao)?|"
                    + "chup\\s*(?:raho|ho)?|khamosh|silent|quiet|sh+|bas\\s*karo|stop|sleep)$"
    );
    private static final Pattern SLEEP_URDU = Pattern.compile(
            "^(?:(?:پلیز|اب|ابھی|اچھا|ٹھیک|جی)\\s+)*"
                    + "(?:سو\\s*جاؤ|سو\\s*جاو|سو\\s*جا|سوجاؤ|سوجاو|سوجا|"
                    + "بند\\s*ہو\\s*جاؤ|بند\\s*ہو\\s*جاو|بند\\s*ہو|بند\\s*کرو|"
                    + "چپ\\s*رہو|چپ\\s*ہو|چپ|خاموش\\s*رہو|خاموش|بس\\s*کرو)$"
    );
    private static final Pattern SLEEP_HINDI = Pattern.compile(
            "^(?:(?:प्लीज़|अब|अभी|अच्छा|ठीक|जी)\\s+)*"
                    + "(?:सो\\s*जाओ?|सो\\s*जाओ|बंद\\s*हो\\s*जाओ?|बंद\\s*हो|बंद\\s*करो|"
                    + "चुप\\s*रहो|चुप\\s*हो|चुप|खामोश\\s*रहो|खामोश|बस\\s*करो)$"
    );
    private static final int MAX_HISTORY = 12;
    private static final int MAX_COMMAND_IDLE = 2;
    private static final long PAUSE_RESUME_DELAY_MS = 650L;
    private static final long SPEECH_TO_LISTEN_DELAY_MS = 450L;
    private static final String ERROR_SPEECH_URDU =
            "معاف کیجیے، ابھی جواب نہیں مل رہا۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔";

    private static volatile WakeWordService instance;
    private static volatile boolean appVisible = false;
    private static volatile boolean foregroundStarted = false;
    private static volatile boolean listening = false;
    private static volatile String currentMode = "off";

    private final Handler main = new Handler(Looper.getMainLooper());
    private ExecutorService io;
    private SpeechRecognizer recognizer;
    private MediaPlayer player;
    private TextToSpeech tts;
    private PowerManager.WakeLock wakeLock;
    private Runnable ttsTimeout;
    private String nativeSpeechText = "";
    private File ttsFile;
    private int session = 0;
    private int attemptId = 0;
    private int languageIndex = 0;
    private int idleAttempts = 0;
    private int errorStreak = 0;
    private boolean commandMode = false;

    private static final class WakeMatch {
        final String command;

        WakeMatch(String command) {
            this.command = command == null ? "" : command;
        }
    }

    public static boolean isSupported(Context context) {
        Context app = context.getApplicationContext();
        try {
            PackageManager pm = app.getPackageManager();
            if (pm == null || !pm.hasSystemFeature(PackageManager.FEATURE_MICROPHONE)) {
                return false;
            }
            return SpeechRecognizer.isRecognitionAvailable(app);
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean hasMicPermission(Context context) {
        return context.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                == PackageManager.PERMISSION_GRANTED;
    }

    public static boolean hasNotificationPermission(Context context) {
        if (Build.VERSION.SDK_INT < 33) {
            return true;
        }
        return context.checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS)
                == PackageManager.PERMISSION_GRANTED;
    }

    public static String getStateJson(Context context) {
        Context app = context.getApplicationContext();
        JSONObject state = new JSONObject();
        try {
            WakeWordService svc = instance;
            boolean enabled = Prefs.isWakeEnabled(app);
            boolean running = svc != null && foregroundStarted;
            String mode = running ? currentMode : "off";
            state.put("supported", isSupported(app));
            state.put("enabled", enabled);
            state.put("running", running);
            state.put("listening", running && listening);
            state.put("mode", mode);
            state.put("appVisible", appVisible);
            state.put("micPermission", hasMicPermission(app));
            state.put("notificationPermission", hasNotificationPermission(app));
            state.put("error", Prefs.getWakeError(app));
            state.put("historyCount", Prefs.getWakeHistory(app).length());
        } catch (Exception ignored) {
        }
        return state.toString();
    }

    public static void notifyStateChanged(Context context) {
        MainActivity.notifyBackgroundListeningChanged(context.getApplicationContext());
    }

    public static void start(Context context) {
        Context app = context.getApplicationContext();
        if (!Prefs.isWakeEnabled(app) || !Prefs.hasValidToken(app)
                || !hasMicPermission(app) || !isSupported(app)) {
            return;
        }
        try {
            Intent intent = new Intent(app, WakeWordService.class);
            app.startForegroundService(intent);
        } catch (Exception e) {
            Prefs.setWakeError(app, "Background listening start nahi ho saki. Dobara try karein.");
            notifyStateChanged(app);
        }
    }

    public static void stop(Context context) {
        Context app = context.getApplicationContext();
        try {
            app.stopService(new Intent(app, WakeWordService.class));
        } catch (Exception ignored) {
        }
        NotificationHelper.cancelWakeNotification(app);
    }

    public static void setAppVisible(Context context, boolean visible) {
        Context app = context.getApplicationContext();
        boolean changed = appVisible != visible;
        appVisible = visible;
        WakeWordService svc = instance;
        if (svc != null) {
            svc.main.post(svc::onAppVisibilityChanged);
        }
        if (changed) {
            notifyStateChanged(app);
        }
    }

    @Override
    public void onCreate() {
        super.onCreate();
        instance = this;
        io = Executors.newSingleThreadExecutor();
        ttsFile = new File(getCacheDir(), "aashi_wake_reply.mp3");
        NotificationHelper.ensureChannels(this);
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        if (!startForegroundNow()) {
            failAndDisable("Background listening start nahi ho saki. Microphone permission check karein.");
            return START_NOT_STICKY;
        }
        if (!Prefs.isWakeEnabled(this)) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (!Prefs.hasValidToken(this)) {
            failAndDisable("Session khatam ho gaya. Dobara login karein.");
            return START_NOT_STICKY;
        }
        if (!hasMicPermission(this)) {
            failAndDisable("Microphone permission nahi mili. Background listening ke liye microphone allow karein.");
            return START_NOT_STICKY;
        }
        if (!hasNotificationPermission(this)) {
            failAndDisable("Notifications permission nahi mili. Background listening ke liye notifications allow karein.");
            return START_NOT_STICKY;
        }
        if (!isSupported(this)) {
            failAndDisable("Is device par background voice input support nahi hai.");
            return START_NOT_STICKY;
        }

        if (appVisible) {
            pauseForAppVisible();
        } else {
            beginHiddenSession();
        }
        notifyStateChanged(this);
        return START_NOT_STICKY;
    }

    private boolean startForegroundNow() {
        try {
            Notification notification = NotificationHelper.buildWakeNotification(this);
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                startForeground(
                        NotificationHelper.WAKE_NOTIFICATION_ID,
                        notification,
                        ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
                );
            } else {
                startForeground(NotificationHelper.WAKE_NOTIFICATION_ID, notification);
            }
            foregroundStarted = true;
            return true;
        } catch (Exception e) {
            return false;
        }
    }

    @Override
    public void onDestroy() {
        main.removeCallbacksAndMessages(null);
        session++;
        releaseRecognizer();
        stopPlaybackInternal();
        releaseWakeLock();
        currentMode = "off";
        listening = false;
        if (foregroundStarted) {
            try {
                stopForeground(STOP_FOREGROUND_REMOVE);
            } catch (Exception ignored) {
            }
        }
        foregroundStarted = false;
        instance = null;
        ExecutorService executor = io;
        io = null;
        if (executor != null) {
            executor.shutdownNow();
        }
        NotificationHelper.cancelWakeNotification(this);
        notifyStateChanged(this);
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    private void onAppVisibilityChanged() {
        if (!foregroundStarted) {
            return;
        }
        if (appVisible) {
            pauseForAppVisible();
        } else {
            beginHiddenSession();
        }
        notifyStateChanged(this);
    }

    private void beginHiddenSession() {
        if (!foregroundStarted) {
            return;
        }
        if (!Prefs.isWakeEnabled(this)) {
            stopSelf();
            return;
        }
        if (!Prefs.hasValidToken(this)) {
            failAndDisable("Session khatam ho gaya. Dobara login karein.");
            return;
        }
        if (!hasMicPermission(this)) {
            failAndDisable("Microphone permission nahi mili. Background listening ke liye microphone allow karein.");
            return;
        }
        main.removeCallbacksAndMessages(null);
        session++;
        releaseRecognizer();
        stopPlaybackInternal();
        acquireWakeLock();
        commandMode = false;
        idleAttempts = 0;
        errorStreak = 0;
        publishMode("wake");
        scheduleAttempt(false, PAUSE_RESUME_DELAY_MS);
    }

    private void pauseForAppVisible() {
        main.removeCallbacksAndMessages(null);
        session++;
        releaseRecognizer();
        stopPlaybackInternal();
        releaseWakeLock();
        commandMode = false;
        idleAttempts = 0;
        publishMode(foregroundStarted ? "paused" : "off");
    }

    private void failAndDisable(String message) {
        main.removeCallbacksAndMessages(null);
        session++;
        releaseRecognizer();
        stopPlaybackInternal();
        releaseWakeLock();
        commandMode = false;
        idleAttempts = 0;
        currentMode = "error";
        Prefs.setWakeEnabled(this, false);
        Prefs.setWakeError(this, message);
        stopSelf();
        notifyStateChanged(this);
    }

    private boolean canContinue() {
        if (appVisible || !foregroundStarted) {
            return false;
        }
        if (!Prefs.isWakeEnabled(this)) {
            stopSelf();
            return false;
        }
        if (!Prefs.hasValidToken(this)) {
            failAndDisable("Session khatam ho gaya. Dobara login karein.");
            return false;
        }
        if (!hasMicPermission(this)) {
            failAndDisable("Microphone permission nahi mili. Background listening ke liye microphone allow karein.");
            return false;
        }
        return true;
    }

    private void publishMode(String mode) {
        currentMode = mode == null ? "off" : mode;
        notifyStateChanged(this);
    }

    private void advanceLanguage() {
        languageIndex = (languageIndex + 1) % LANGUAGES.length;
    }

    private void acquireWakeLock() {
        try {
            if (wakeLock == null) {
                PowerManager pm = getSystemService(PowerManager.class);
                if (pm == null) {
                    return;
                }
                wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "KaamOS:AashiWake");
                wakeLock.setReferenceCounted(false);
            }
            if (!wakeLock.isHeld()) {
                wakeLock.acquire();
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseWakeLock() {
        try {
            if (wakeLock != null && wakeLock.isHeld()) {
                wakeLock.release();
            }
        } catch (Exception ignored) {
        }
    }

    private void releaseRecognizer() {
        attemptId++;
        listening = false;
        SpeechRecognizer sr = recognizer;
        recognizer = null;
        if (sr != null) {
            try {
                sr.cancel();
            } catch (Exception ignored) {
            }
            try {
                sr.destroy();
            } catch (Exception ignored) {
            }
        }
    }

    private void scheduleAttempt(boolean command, long delayMs) {
        main.removeCallbacksAndMessages(null);
        main.postDelayed(() -> {
            if (!canContinue()) {
                return;
            }
            if (command != commandMode) {
                return;
            }
            startRecognitionAttempt(command);
        }, Math.max(0L, delayMs));
    }

    private void startRecognitionAttempt(boolean command) {
        if (!canContinue()) {
            return;
        }
        if (command != commandMode) {
            return;
        }
        final int mySession = session;
        releaseRecognizer();
        final int myAttempt = ++attemptId;
        final boolean commandAttempt = command;
        try {
            if (!SpeechRecognizer.isRecognitionAvailable(this)) {
                handleFatalVoiceError("Voice recognition service available nahi hai. Speech service check karein.");
                return;
            }
            SpeechRecognizer sr = SpeechRecognizer.createSpeechRecognizer(this);
            recognizer = sr;
            sr.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {
                    if (myAttempt != attemptId || mySession != session) {
                        return;
                    }
                    errorStreak = 0;
                }

                @Override
                public void onBeginningOfSpeech() {
                }

                @Override
                public void onRmsChanged(float rmsdB) {
                }

                @Override
                public void onBufferReceived(byte[] buffer) {
                }

                @Override
                public void onEndOfSpeech() {
                }

                @Override
                public void onError(int error) {
                    if (myAttempt != attemptId || mySession != session) {
                        return;
                    }
                    releaseRecognizer();
                    handleRecognitionError(error, commandAttempt, mySession);
                }

                @Override
                public void onResults(Bundle results) {
                    if (myAttempt != attemptId || mySession != session) {
                        return;
                    }
                    ArrayList<String> list = results == null
                            ? null
                            : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    releaseRecognizer();
                    handleRecognitionResults(list, commandAttempt, mySession);
                }

                @Override
                public void onPartialResults(Bundle partialResults) {
                }

                @Override
                public void onEvent(int eventType, Bundle params) {
                }
            });
            listening = true;
            sr.startListening(buildRecognizerIntent(command));
        } catch (Exception e) {
            if (recognizer != null) {
                releaseRecognizer();
            }
            handleRecognizerStartFailure(commandAttempt, mySession);
        }
    }

    private Intent buildRecognizerIntent(boolean command) {
        Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
        String lang = LANGUAGES[languageIndex % LANGUAGES.length];
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
        intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, false);
        intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
        intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, getPackageName());
        if (command) {
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 800L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 1000L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 500L);
        } else {
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 600L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 700L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS, 400L);
        }
        return intent;
    }

    private void handleRecognizerStartFailure(boolean commandAttempt, int mySession) {
        if (mySession != session) {
            return;
        }
        if (!canContinue()) {
            return;
        }
        errorStreak++;
        if (errorStreak >= 5) {
            Prefs.setWakeError(this, "Voice input abhi kaam nahi kar raha. Speech service aur microphone check karein.");
            notifyStateChanged(this);
        }
        if (errorStreak % 3 == 0) {
            advanceLanguage();
        }
        long delay = Math.min(3000L, 500L * Math.max(1, Math.min(errorStreak, 5)));
        scheduleAttempt(commandAttempt, delay);
    }

    private void handleFatalVoiceError(String message) {
        failAndDisable(message);
    }

    private void handleRecognitionError(int error, boolean commandAttempt, int mySession) {
        if (mySession != session) {
            return;
        }
        if (!canContinue()) {
            return;
        }
        if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
            failAndDisable("Microphone permission nahi mili. Background listening ke liye microphone allow karein.");
            return;
        }
        if (error == SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED
                || error == SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE) {
            advanceLanguage();
            errorStreak++;
            if (errorStreak >= 5) {
                Prefs.setWakeError(this, "Voice input abhi kaam nahi kar raha. Speech service check karein.");
                notifyStateChanged(this);
            }
            scheduleAttempt(commandAttempt, 250L);
            return;
        }
        if (error == SpeechRecognizer.ERROR_NO_MATCH
                || error == SpeechRecognizer.ERROR_SPEECH_TIMEOUT) {
            handleIdleAttempt(commandAttempt, mySession);
            return;
        }
        errorStreak++;
        if (errorStreak >= 5) {
            Prefs.setWakeError(this, "Voice input abhi kaam nahi kar raha. Speech service aur microphone check karein.");
            notifyStateChanged(this);
        }
        if (errorStreak % 3 == 0) {
            advanceLanguage();
        }
        long delay = Math.min(3000L, 500L * Math.max(1, Math.min(errorStreak, 5)));
        scheduleAttempt(commandAttempt, delay);
    }

    private void handleIdleAttempt(boolean commandAttempt, int mySession) {
        if (mySession != session) {
            return;
        }
        if (!canContinue()) {
            return;
        }
        errorStreak = 0;
        if (commandAttempt && commandMode) {
            idleAttempts++;
            if (idleAttempts >= MAX_COMMAND_IDLE) {
                returnToWake(180L);
            } else {
                scheduleAttempt(true, 300L);
            }
        } else {
            scheduleAttempt(false, 180L);
        }
    }

    private void handleRecognitionResults(ArrayList<String> results, boolean commandAttempt, int mySession) {
        if (mySession != session) {
            return;
        }
        if (!canContinue()) {
            return;
        }
        if (results == null || results.isEmpty()) {
            handleIdleAttempt(commandAttempt, mySession);
            return;
        }
        if (commandAttempt) {
            handleCommandResults(results, mySession);
        } else {
            handleWakeResults(results);
        }
    }

    private void handleWakeResults(List<String> results) {
        WakeMatch wake = findWake(results);
        if (wake == null) {
            errorStreak = 0;
            commandMode = false;
            currentMode = "wake";
            scheduleAttempt(false, 180L);
            return;
        }
        errorStreak = 0;
        if (!Prefs.getWakeError(this).isEmpty()) {
            Prefs.clearWakeError(this);
            notifyStateChanged(this);
        }
        if (wake.command.isEmpty()) {
            enterCommandMode(0, 150L);
            return;
        }
        if (isSleepCommand(wake.command)) {
            returnToWake(150L);
            return;
        }
        processCommand(wake.command);
    }

    private void handleCommandResults(List<String> results, int mySession) {
        String transcript = null;
        for (String candidate : results) {
            if (candidate != null && !candidate.trim().isEmpty()) {
                transcript = candidate.trim();
                break;
            }
        }
        if (transcript == null) {
            handleIdleAttempt(true, mySession);
            return;
        }
        errorStreak = 0;
        WakeMatch wake = detectWake(transcript);
        if (wake != null) {
            if (wake.command.isEmpty()) {
                idleAttempts = 0;
                scheduleAttempt(true, 150L);
                return;
            }
            if (isSleepCommand(wake.command)) {
                returnToWake(150L);
                return;
            }
            processCommand(wake.command);
            return;
        }
        if (isSleepCommand(transcript)) {
            returnToWake(150L);
            return;
        }
        processCommand(transcript);
    }

    private void enterCommandMode(int idle, long delayMs) {
        commandMode = true;
        idleAttempts = idle;
        publishMode("command");
        scheduleAttempt(true, delayMs);
    }

    private void returnToWake(long delayMs) {
        commandMode = false;
        idleAttempts = 0;
        publishMode("wake");
        scheduleAttempt(false, delayMs);
    }

    private void processCommand(String raw) {
        if (!canContinue()) {
            return;
        }
        String text = raw == null ? "" : raw.trim().replaceAll("\\s+", " ");
        if (text.isEmpty()) {
            return;
        }
        if (text.length() > 2000) {
            text = text.substring(0, 2000);
        }
        if (isSleepCommand(text)) {
            returnToWake(150L);
            return;
        }
        final String command = text;
        final int mySession = ++session;
        main.removeCallbacksAndMessages(null);
        releaseRecognizer();
        stopPlaybackInternal();
        commandMode = true;
        idleAttempts = 0;
        publishMode("thinking");
        final String token = Prefs.getToken(this);
        if (token == null || token.isEmpty() || !Prefs.hasValidToken(this)) {
            handleAuthExpired(mySession, "Session khatam ho gaya. Dobara login karein.");
            return;
        }
        final ExecutorService executor = io;
        if (executor == null || executor.isShutdown()) {
            return;
        }
        final JSONArray messages = buildAssistantMessages(command);
        executor.execute(() -> {
            try {
                JSONObject response = ApiClient.askAssistant(token, messages);
                final String reply = response.optString("reply", "").trim();
                main.post(() -> {
                    if (mySession != session) {
                        return;
                    }
                    if (reply.isEmpty()) {
                        handleAssistantFailure("Aashi se khali jawab aaya. Dobara poochein.", mySession);
                    } else {
                        handleAssistantReply(command, reply, mySession);
                    }
                });
            } catch (ApiClient.ApiException e) {
                final String message = e.getMessage() == null || e.getMessage().isEmpty()
                        ? "Aashi se baat nahi ho rahi. Dobara koshish karein."
                        : e.getMessage();
                final boolean authExpired = e.authExpired;
                main.post(() -> {
                    if (mySession != session) {
                        return;
                    }
                    if (authExpired) {
                        handleAuthExpired(mySession, "Session khatam ho gaya. Dobara login karein.");
                    } else {
                        handleAssistantFailure(message, mySession);
                    }
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (mySession != session) {
                        return;
                    }
                    handleAssistantFailure("Aashi se baat nahi ho rahi. Dobara koshish karein.", mySession);
                });
            }
        });
    }

    private JSONArray buildAssistantMessages(String command) {
        JSONArray history = Prefs.getWakeHistory(this);
        JSONArray messages = new JSONArray();
        for (int i = 0; i < history.length(); i++) {
            JSONObject item = history.optJSONObject(i);
            if (item == null) {
                continue;
            }
            String role = item.optString("role", "");
            String content = item.optString("content", "");
            if (("user".equals(role) || "assistant".equals(role)) && !content.isEmpty()) {
                try {
                    JSONObject clean = new JSONObject();
                    clean.put("role", role);
                    clean.put("content", content);
                    messages.put(clean);
                } catch (Exception ignored) {
                }
            }
        }
        try {
            JSONObject user = new JSONObject();
            user.put("role", "user");
            user.put("content", command);
            messages.put(user);
        } catch (Exception ignored) {
        }
        return messages;
    }

    private void appendHistory(String command, String reply) {
        JSONArray history = Prefs.getWakeHistory(this);
        JSONArray trimmed = new JSONArray();
        int keepFrom = Math.max(0, history.length() - (MAX_HISTORY - 2));
        for (int i = keepFrom; i < history.length(); i++) {
            JSONObject item = history.optJSONObject(i);
            if (item != null) {
                trimmed.put(item);
            }
        }
        try {
            JSONObject user = new JSONObject();
            user.put("role", "user");
            user.put("content", command);
            trimmed.put(user);
            JSONObject assistant = new JSONObject();
            assistant.put("role", "assistant");
            assistant.put("content", reply);
            trimmed.put(assistant);
        } catch (Exception ignored) {
        }
        Prefs.saveWakeHistory(this, trimmed);
    }

    private void handleAssistantReply(String command, String reply, int mySession) {
        if (mySession != session) {
            return;
        }
        if (!canContinue()) {
            return;
        }
        if (!Prefs.getWakeError(this).isEmpty()) {
            Prefs.clearWakeError(this);
        }
        appendHistory(command, reply);
        publishMode("speaking");
        speakReply(reply, mySession);
    }

    private void handleAssistantFailure(String message, int mySession) {
        if (mySession != session) {
            return;
        }
        if (!canContinue()) {
            return;
        }
        Prefs.setWakeError(this, message);
        publishMode("speaking");
        speakNativeFallback(ERROR_SPEECH_URDU, mySession);
    }

    private void handleAuthExpired(int mySession, String message) {
        if (mySession != session) {
            return;
        }
        Context app = getApplicationContext();
        SyncManager.logout(app);
        Prefs.setWakeError(app, message);
        notifyStateChanged(app);
    }

    private void speakReply(String reply, int mySession) {
        final String token = Prefs.getToken(this);
        if (token == null || token.isEmpty() || !Prefs.hasValidToken(this)) {
            handleAuthExpired(mySession, "Session khatam ho gaya. Dobara login karein.");
            return;
        }
        final String speech = reply;
        final ExecutorService executor = io;
        if (executor == null || executor.isShutdown()) {
            speakNativeFallback(speech, mySession);
            return;
        }
        executor.execute(() -> {
            try {
                ApiClient.downloadTts(token, speech, ttsFile);
                main.post(() -> {
                    if (mySession != session) {
                        return;
                    }
                    if (!canContinue()) {
                        return;
                    }
                    playReplyFile(speech, mySession);
                });
            } catch (ApiClient.ApiException e) {
                final boolean authExpired = e.authExpired;
                main.post(() -> {
                    if (mySession != session) {
                        return;
                    }
                    if (authExpired) {
                        handleAuthExpired(mySession, "Session khatam ho gaya. Dobara login karein.");
                    } else {
                        speakNativeFallback(speech, mySession);
                    }
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (mySession != session) {
                        return;
                    }
                    speakNativeFallback(speech, mySession);
                });
            }
        });
    }

    private void playReplyFile(String reply, int mySession) {
        stopPlaybackInternal();
        try {
            MediaPlayer mp = new MediaPlayer();
            player = mp;
            mp.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            mp.setDataSource(ttsFile.getAbsolutePath());
            mp.setOnCompletionListener(p -> main.post(() -> {
                if (mySession != session) {
                    return;
                }
                finishSpeechAndResume(mySession);
            }));
            mp.setOnErrorListener((p, what, extra) -> {
                main.post(() -> {
                    if (mySession != session) {
                        return;
                    }
                    stopPlaybackInternal();
                    speakNativeFallback(reply, mySession);
                });
                return true;
            });
            mp.prepare();
            mp.start();
        } catch (Exception e) {
            stopPlaybackInternal();
            speakNativeFallback(reply, mySession);
        }
    }

    private void speakNativeFallback(String text, int mySession) {
        if (mySession != session) {
            return;
        }
        if (!canContinue()) {
            return;
        }
        stopPlaybackInternal();
        nativeSpeechText = text == null ? "" : text.trim();
        if (nativeSpeechText.isEmpty()) {
            finishSpeechAndResume(mySession);
            return;
        }
        try {
            tts = new TextToSpeech(this, status -> main.post(() -> onNativeTtsInit(status, mySession)));
        } catch (Exception e) {
            tts = null;
            finishSpeechAndResume(mySession);
        }
    }

    private void onNativeTtsInit(int status, int mySession) {
        if (mySession != session) {
            return;
        }
        TextToSpeech engine = tts;
        if (engine == null) {
            return;
        }
        if (status != TextToSpeech.SUCCESS) {
            finishSpeechAndResume(mySession);
            return;
        }
        try {
            int result = engine.setLanguage(new Locale("ur", "PK"));
            if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                result = engine.setLanguage(new Locale("hi", "IN"));
                if (result == TextToSpeech.LANG_MISSING_DATA || result == TextToSpeech.LANG_NOT_SUPPORTED) {
                    engine.setLanguage(Locale.US);
                }
            }
            engine.setAudioAttributes(new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ASSISTANT)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                    .build());
            engine.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                @Override
                public void onStart(String utteranceId) {
                }

                @Override
                public void onDone(String utteranceId) {
                    main.post(() -> {
                        if (mySession != session) {
                            return;
                        }
                        finishSpeechAndResume(mySession);
                    });
                }

                @Override
                public void onError(String utteranceId) {
                    main.post(() -> {
                        if (mySession != session) {
                            return;
                        }
                        finishSpeechAndResume(mySession);
                    });
                }
            });
            String speech = nativeSpeechText;
            if (speech == null || speech.isEmpty()) {
                finishSpeechAndResume(mySession);
                return;
            }
            int speakResult = engine.speak(speech, TextToSpeech.QUEUE_FLUSH, null, "aashi-wake-" + mySession);
            if (speakResult == TextToSpeech.ERROR) {
                finishSpeechAndResume(mySession);
                return;
            }
            if (ttsTimeout != null) {
                main.removeCallbacks(ttsTimeout);
            }
            ttsTimeout = () -> {
                if (mySession == session) {
                    finishSpeechAndResume(mySession);
                }
            };
            long timeout = Math.min(90000L, Math.max(8000L, speech.length() * 150L + 4000L));
            main.postDelayed(ttsTimeout, timeout);
        } catch (Exception e) {
            finishSpeechAndResume(mySession);
        }
    }

    private void finishSpeechAndResume(int mySession) {
        if (mySession != session) {
            return;
        }
        stopPlaybackInternal();
        if (!canContinue()) {
            return;
        }
        if (commandMode) {
            enterCommandMode(0, SPEECH_TO_LISTEN_DELAY_MS);
        } else {
            returnToWake(350L);
        }
    }

    private void stopPlaybackInternal() {
        if (ttsTimeout != null) {
            main.removeCallbacks(ttsTimeout);
            ttsTimeout = null;
        }
        MediaPlayer mp = player;
        player = null;
        if (mp != null) {
            try {
                mp.setOnCompletionListener(null);
                mp.setOnErrorListener(null);
                if (mp.isPlaying()) {
                    mp.stop();
                }
            } catch (Exception ignored) {
            }
            try {
                mp.reset();
            } catch (Exception ignored) {
            }
            try {
                mp.release();
            } catch (Exception ignored) {
            }
        }
        TextToSpeech engine = tts;
        tts = null;
        if (engine != null) {
            try {
                engine.stop();
            } catch (Exception ignored) {
            }
            try {
                engine.shutdown();
            } catch (Exception ignored) {
            }
        }
    }

    private static WakeMatch findWake(List<String> results) {
        if (results == null) {
            return null;
        }
        for (String result : results) {
            WakeMatch match = detectWake(result);
            if (match != null) {
                return match;
            }
        }
        return null;
    }

    private static WakeMatch detectWake(String raw) {
        String normalized = normalizeText(raw);
        if (normalized.isEmpty()) {
            return null;
        }
        String[] tokens = normalized.split(" ");
        for (int i = 0; i < tokens.length; i++) {
            if (!WAKE_TOKENS.contains(tokens[i])) {
                continue;
            }
            StringBuilder command = new StringBuilder();
            for (int j = i + 1; j < tokens.length; j++) {
                if (command.length() > 0) {
                    command.append(' ');
                }
                command.append(tokens[j]);
            }
            return new WakeMatch(command.toString());
        }
        return null;
    }

    private static boolean isSleepCommand(String raw) {
        String normalized = normalizeText(raw);
        if (normalized.isEmpty()) {
            return false;
        }
        WakeMatch wake = detectWake(raw);
        String command = wake != null ? normalizeText(wake.command) : normalized;
        if (command.isEmpty()) {
            return false;
        }
        return SLEEP_LATIN.matcher(command).matches()
                || SLEEP_URDU.matcher(command).matches()
                || SLEEP_HINDI.matcher(command).matches();
    }

    private static String normalizeText(String raw) {
        if (raw == null) {
            return "";
        }
        String text = Normalizer.normalize(raw, Normalizer.Form.NFKC).toLowerCase(Locale.ROOT);
        text = text.replaceAll("[\\u064B-\\u065F\\u0670\\u0640]", "");
        text = text.replace('ي', 'ی').replace('ى', 'ی').replace('ك', 'ک');
        text = text.replaceAll("[’'`\"“”]", "");
        text = text.replaceAll("[\\p{Punct}،۔؛؟]+", " ");
        return text.replaceAll("\\s+", " ").trim();
    }
}
