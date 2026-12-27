package com.uzair.aashi.reminders;

import org.json.JSONException;
import org.json.JSONObject;

import java.time.Instant;
import java.time.OffsetDateTime;
import java.time.ZoneId;
import java.time.ZonedDateTime;
import java.time.format.DateTimeFormatter;
import java.util.Locale;

public class Reminder {
    public long id;
    public String title = "";
    public String speechText = "";
    public String dueAt = "";

    public Reminder() {
    }

    public static Reminder fromJson(JSONObject o) {
        Reminder r = new Reminder();
        if (o == null) {
            return r;
        }
        r.id = o.optLong("id", 0L);
        r.title = o.optString("title", "");
        if (!o.isNull("speech_text")) {
            r.speechText = o.optString("speech_text", "");
        }
        r.dueAt = o.optString("due_at", "");
        return r;
    }

    public JSONObject toJson() throws JSONException {
        JSONObject o = new JSONObject();
        o.put("id", id);
        o.put("title", title);
        o.put("speech_text", speechText == null || speechText.isEmpty() ? JSONObject.NULL : speechText);
        o.put("due_at", dueAt);
        return o;
    }

    public long dueMillis() {
        if (dueAt == null || dueAt.isEmpty()) {
            return 0L;
        }
        try {
            return OffsetDateTime.parse(dueAt).toInstant().toEpochMilli();
        } catch (Exception ignored) {
            try {
                return Instant.parse(dueAt).toEpochMilli();
            } catch (Exception ignored2) {
                return 0L;
            }
        }
    }

    public String displayDue() {
        long ms = dueMillis();
        if (ms <= 0) {
            return dueAt == null ? "" : dueAt;
        }
        ZonedDateTime z = Instant.ofEpochMilli(ms).atZone(ZoneId.of("Asia/Karachi"));
        return DateTimeFormatter.ofPattern("d MMM, h:mm a", Locale.ENGLISH).format(z) + " PKT";
    }
}
