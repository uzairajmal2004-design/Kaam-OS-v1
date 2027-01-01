package com.uzair.aashi.reminders;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.SocketTimeoutException;
import java.net.URL;
import java.net.UnknownHostException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;

public final class ApiClient {
    public static class ApiException extends Exception {
        public final int status;
        public final boolean authExpired;

        public ApiException(int status, String message, boolean authExpired) {
            super(message);
            this.status = status;
            this.authExpired = authExpired;
        }
    }

    private ApiClient() {
    }

    public static JSONObject login(String password) throws ApiException {
        try {
            JSONObject body = new JSONObject();
            body.put("password", password);
            return request("POST", "/api/auth/login", null, body, 12000, 20000);
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw new ApiException(0, "Login request nahi ban saki", false);
        }
    }

    public static List<Reminder> fetchReminders(String token) throws ApiException {
        JSONObject res = request("GET", "/api/reminders", token, null, 12000, 20000);
        List<Reminder> out = new ArrayList<>();
        JSONArray arr = res.optJSONArray("reminders");
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                Reminder r = Reminder.fromJson(arr.optJSONObject(i));
                if (r.id > 0) {
                    out.add(r);
                }
            }
        }
        return out;
    }

    public static JSONObject patchReminder(String token, long id, JSONObject payload) throws ApiException {
        return request("PATCH", "/api/reminders/" + id, token, payload, 12000, 20000);
    }

    public static JSONObject askAssistant(String token, JSONArray messages) throws ApiException {
        try {
            JSONObject body = new JSONObject();
            body.put("messages", messages);
            return request("POST", "/api/assistant", token, body, 12000, 65000);
        } catch (ApiException e) {
            throw e;
        } catch (Exception e) {
            throw new ApiException(0, "Request nahi ban saki", false);
        }
    }

    public static void downloadTts(String token, String text, File dest) throws ApiException {
        HttpURLConnection conn = null;
        File tmp = null;
        try {
            URL url = new URL(AppConfig.BASE_URL + "/api/tts");
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod("POST");
            conn.setConnectTimeout(12000);
            conn.setReadTimeout(30000);
            conn.setRequestProperty("Accept", "audio/mpeg");
            conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
            conn.setRequestProperty("Cache-Control", "no-store");
            if (token != null && !token.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + token);
            }
            JSONObject body = new JSONObject();
            body.put("text", text);
            byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
            conn.setDoOutput(true);
            conn.setFixedLengthStreamingMode(bytes.length);
            try (OutputStream os = conn.getOutputStream()) {
                os.write(bytes);
            }

            int status = conn.getResponseCode();
            if (status < 200 || status >= 300) {
                String raw = readAll(conn.getErrorStream());
                String msg = "HTTP " + status;
                if (raw != null && !raw.trim().isEmpty()) {
                    try {
                        JSONObject json = new JSONObject(raw);
                        String parsed = json.optString("error", "");
                        if (parsed != null && !parsed.isEmpty()) {
                            msg = parsed;
                        }
                    } catch (Exception ignored) {
                    }
                }
                throw new ApiException(status, msg, status == 401);
            }

            File parent = dest.getParentFile();
            if (parent != null && !parent.exists()) {
                parent.mkdirs();
            }
            tmp = new File(dest.getAbsolutePath() + ".part");
            if (tmp.exists()) {
                tmp.delete();
            }
            long total = 0L;
            try (InputStream is = conn.getInputStream(); OutputStream fos = new FileOutputStream(tmp)) {
                byte[] buffer = new byte[8192];
                int read;
                while ((read = is.read(buffer)) != -1) {
                    if (read > 0) {
                        fos.write(buffer, 0, read);
                        total += read;
                    }
                }
            }
            if (total <= 0L) {
                throw new ApiException(0, "Awaaz khali aayi", false);
            }
            if (dest.exists()) {
                dest.delete();
            }
            if (!tmp.renameTo(dest)) {
                throw new ApiException(0, "Awaaz save nahi ho saki", false);
            }
            tmp = null;
        } catch (ApiException e) {
            throw e;
        } catch (UnknownHostException e) {
            throw new ApiException(0, "Internet connection nahi mil raha", false);
        } catch (SocketTimeoutException e) {
            throw new ApiException(0, "Awaaz timeout — dobara try karein", false);
        } catch (Exception e) {
            throw new ApiException(0, "Awaaz download nahi ho saki", false);
        } finally {
            if (tmp != null && tmp.exists()) {
                tmp.delete();
            }
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static JSONObject request(
            String method,
            String path,
            String token,
            JSONObject body,
            int connectTimeoutMs,
            int readTimeoutMs
    ) throws ApiException {
        HttpURLConnection conn = null;
        try {
            URL url = new URL(AppConfig.BASE_URL + path);
            conn = (HttpURLConnection) url.openConnection();
            conn.setRequestMethod(method);
            conn.setConnectTimeout(connectTimeoutMs);
            conn.setReadTimeout(readTimeoutMs);
            conn.setRequestProperty("Accept", "application/json");
            conn.setRequestProperty("Cache-Control", "no-store");
            if (token != null && !token.isEmpty()) {
                conn.setRequestProperty("Authorization", "Bearer " + token);
            }
            if (body != null) {
                conn.setDoOutput(true);
                conn.setRequestProperty("Content-Type", "application/json; charset=utf-8");
                byte[] bytes = body.toString().getBytes(StandardCharsets.UTF_8);
                conn.setFixedLengthStreamingMode(bytes.length);
                try (OutputStream os = conn.getOutputStream()) {
                    os.write(bytes);
                }
            }

            int status = conn.getResponseCode();
            InputStream stream = status >= 400 ? conn.getErrorStream() : conn.getInputStream();
            String text = readAll(stream);
            JSONObject json = null;
            if (text != null && !text.trim().isEmpty()) {
                try {
                    json = new JSONObject(text);
                } catch (Exception ignored) {
                }
            }

            if (status < 200 || status >= 300) {
                String msg = json != null ? json.optString("error", "") : "";
                if (msg == null || msg.isEmpty()) {
                    msg = "HTTP " + status;
                }
                throw new ApiException(status, msg, status == 401);
            }
            if (json == null) {
                throw new ApiException(status, "Server se sahi jawab nahi mila", false);
            }
            return json;
        } catch (ApiException e) {
            throw e;
        } catch (UnknownHostException e) {
            throw new ApiException(0, "Internet connection nahi mil raha", false);
        } catch (SocketTimeoutException e) {
            throw new ApiException(0, "Internet timeout — dobara try karein", false);
        } catch (Exception e) {
            String msg = e.getMessage();
            throw new ApiException(0, msg != null && !msg.isEmpty() ? msg : "Network error", false);
        } finally {
            if (conn != null) {
                conn.disconnect();
            }
        }
    }

    private static String readAll(InputStream stream) {
        if (stream == null) {
            return "";
        }
        try (InputStream is = stream; ByteArrayOutputStream out = new ByteArrayOutputStream()) {
            byte[] buffer = new byte[4096];
            int read;
            while ((read = is.read(buffer)) != -1) {
                out.write(buffer, 0, read);
            }
            return out.toString(StandardCharsets.UTF_8.name());
        } catch (Exception e) {
            return "";
        }
    }
}
