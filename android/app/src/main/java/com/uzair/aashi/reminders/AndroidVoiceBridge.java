package com.uzair.aashi.reminders;

import android.Manifest;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.webkit.JavascriptInterface;
import android.webkit.WebView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.ArrayList;
import java.util.List;

public class AndroidVoiceBridge {
    public static final int REQUEST_MIC = 1002;

    private final MainActivity activity;
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer recognizer;
    private boolean listening = false;
    private String pendingLang = null;
    private int session = 0;

    public AndroidVoiceBridge(MainActivity activity) {
        this.activity = activity;
    }

    @JavascriptInterface
    public boolean hasMicPermission() {
        try {
            return activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                    == PackageManager.PERMISSION_GRANTED;
        } catch (Exception e) {
            return false;
        }
    }

    @JavascriptInterface
    public void startListening(String lang) {
        final String language = lang == null || lang.isEmpty() ? "ur-PK" : lang;
        main.post(() -> startInternal(language));
    }

    @JavascriptInterface
    public void stopListening() {
        main.post(this::stopInternal);
    }

    @JavascriptInterface
    public void abortListening() {
        main.post(this::abortInternal);
    }

    void onMicPermissionResult(boolean granted) {
        String lang = pendingLang;
        pendingLang = null;
        if (lang == null) {
            return;
        }
        if (granted) {
            startRecognizer(lang);
        } else {
            emitError("not-allowed");
            emitEnd();
        }
    }

    void pauseForBackground() {
        main.post(() -> {
            pendingLang = null;
            boolean wasListening = listening;
            releaseRecognizer();
            if (wasListening) {
                emitError("aborted");
                emitEnd();
            }
        });
    }

    void destroy() {
        pendingLang = null;
        releaseRecognizer();
    }

    private void startInternal(String lang) {
        if (activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        if (!activity.isAppVisible()) {
            emitError("aborted");
            emitEnd();
            return;
        }
        if (activity.checkSelfPermission(Manifest.permission.RECORD_AUDIO)
                != PackageManager.PERMISSION_GRANTED) {
            pendingLang = lang;
            activity.requestPermissionsTracked(
                    new String[]{Manifest.permission.RECORD_AUDIO},
                    REQUEST_MIC
            );
            return;
        }
        startRecognizer(lang);
    }

    private void startRecognizer(String lang) {
        if (activity.isFinishing() || activity.isDestroyed()) {
            return;
        }
        if (!activity.isAppVisible()) {
            emitError("aborted");
            emitEnd();
            return;
        }
        if (!SpeechRecognizer.isRecognitionAvailable(activity)) {
            emitError("service-not-allowed");
            emitEnd();
            return;
        }
        releaseRecognizer();
        final int mySession = ++session;
        try {
            final SpeechRecognizer sr = SpeechRecognizer.createSpeechRecognizer(activity);
            recognizer = sr;
            sr.setRecognitionListener(new RecognitionListener() {
                @Override
                public void onReadyForSpeech(Bundle params) {
                    if (mySession != session) {
                        return;
                    }
                    emitStart();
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
                    if (mySession != session) {
                        return;
                    }
                    String code = mapError(error);
                    releaseRecognizer();
                    emitError(code);
                    emitEnd();
                }

                @Override
                public void onResults(Bundle results) {
                    if (mySession != session) {
                        return;
                    }
                    List<String> list = results == null
                            ? null
                            : results.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    releaseRecognizer();
                    emitList("onFinal", list);
                    emitEnd();
                }

                @Override
                public void onPartialResults(Bundle partialResults) {
                    if (mySession != session) {
                        return;
                    }
                    List<String> list = partialResults == null
                            ? null
                            : partialResults.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
                    if (list != null && !list.isEmpty()) {
                        emitList("onPartial", list);
                    }
                }

                @Override
                public void onEvent(int eventType, Bundle params) {
                }
            });

            Intent intent = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH);
            intent.putExtra(
                    RecognizerIntent.EXTRA_LANGUAGE_MODEL,
                    RecognizerIntent.LANGUAGE_MODEL_FREE_FORM
            );
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE, lang);
            intent.putExtra(RecognizerIntent.EXTRA_LANGUAGE_PREFERENCE, lang);
            intent.putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true);
            intent.putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3);
            intent.putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.getPackageName());
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_MINIMUM_LENGTH_MILLIS, 600L);
            intent.putExtra(RecognizerIntent.EXTRA_SPEECH_INPUT_COMPLETE_SILENCE_LENGTH_MILLIS, 650L);
            intent.putExtra(
                    RecognizerIntent.EXTRA_SPEECH_INPUT_POSSIBLY_COMPLETE_SILENCE_LENGTH_MILLIS,
                    350L
            );

            listening = true;
            sr.startListening(intent);
        } catch (Exception e) {
            releaseRecognizer();
            emitError("audio-capture");
            emitEnd();
        }
    }

    private void releaseRecognizer() {
        session++;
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

    private String mapError(int error) {
        switch (error) {
            case SpeechRecognizer.ERROR_AUDIO:
                return "audio-capture";
            case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS:
                return "not-allowed";
            case SpeechRecognizer.ERROR_NETWORK:
            case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                return "network";
            case SpeechRecognizer.ERROR_LANGUAGE_NOT_SUPPORTED:
            case SpeechRecognizer.ERROR_LANGUAGE_UNAVAILABLE:
                return "language-not-supported";
            case SpeechRecognizer.ERROR_NO_MATCH:
            case SpeechRecognizer.ERROR_SPEECH_TIMEOUT:
            case SpeechRecognizer.ERROR_SERVER:
            case SpeechRecognizer.ERROR_CLIENT:
            case SpeechRecognizer.ERROR_RECOGNIZER_BUSY:
            default:
                return "no-speech";
        }
    }

    private void stopInternal() {
        if (recognizer != null && listening) {
            try {
                recognizer.stopListening();
            } catch (Exception e) {
                releaseRecognizer();
                emitEnd();
            }
        }
    }

    private void abortInternal() {
        releaseRecognizer();
    }

    private void emitStart() {
        evaluate("window.__aashiSpeechNative&&window.__aashiSpeechNative.onStart&&window.__aashiSpeechNative.onStart();");
    }

    private void emitList(String method, List<String> items) {
        JSONArray array = new JSONArray();
        if (items != null) {
            for (String item : items) {
                array.put(item == null ? "" : item);
            }
        }
        evaluate("window.__aashiSpeechNative&&window.__aashiSpeechNative." + method
                + "&&window.__aashiSpeechNative." + method + "(" + array.toString() + ");");
    }

    private void emitError(String code) {
        evaluate("window.__aashiSpeechNative&&window.__aashiSpeechNative.onError"
                + "&&window.__aashiSpeechNative.onError(" + JSONObject.quote(code) + ");");
    }

    private void emitEnd() {
        evaluate("window.__aashiSpeechNative&&window.__aashiSpeechNative.onEnd&&window.__aashiSpeechNative.onEnd();");
    }

    private void evaluate(String script) {
        WebView view = activity.getWebView();
        if (view == null) {
            return;
        }
        view.evaluateJavascript(script, null);
    }
}
