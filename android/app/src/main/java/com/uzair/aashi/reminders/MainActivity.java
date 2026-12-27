package com.uzair.aashi.reminders;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.provider.Settings;
import android.text.InputType;
import android.view.View;
import android.view.ViewGroup;
import android.view.Window;
import android.widget.Button;
import android.widget.EditText;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.Comparator;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

public class MainActivity extends Activity {
    private static final int BG = 0xFFF4F8F6;
    private static final int CARD = 0xFFFFFFFF;
    private static final int INK = 0xFF10241F;
    private static final int MUTED = 0xFF5F746E;
    private static final int PRIMARY = 0xFF0F6B5C;
    private static final int DANGER = 0xFFC93A52;
    private static final int BORDER = 0xFFDCE7E3;
    private static final int HINT = 0xFF8AA09A;
    private static final int REQUEST_NOTIFICATIONS = 1001;

    private LinearLayout root;
    private final Handler main = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newSingleThreadExecutor();
    private String message = "";
    private boolean messageError = false;
    private boolean syncing = false;
    private long lastAutoSync = 0L;

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        configureWindow();

        ScrollView scroll = new ScrollView(this);
        scroll.setFillViewport(true);
        scroll.setBackgroundColor(BG);
        scroll.setClipToPadding(false);

        root = new LinearLayout(this);
        root.setOrientation(LinearLayout.VERTICAL);
        root.setPadding(dp(20), dp(20), dp(20), dp(32));
        scroll.addView(root, new ScrollView.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        ));
        setContentView(scroll);

        if (!Prefs.getToken(this).isEmpty() && !Prefs.hasValidToken(this)) {
            SyncManager.logout(getApplicationContext());
            message = "Session khatam ho gaya. Dobara login karein.";
            messageError = true;
        }
        render();

        if (Prefs.hasValidToken(this)) {
            if (Prefs.isEnabled(this)) {
                BackgroundSync.schedule(this);
                ReminderService.start(this);
            }
            syncNow(false);
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        if (root == null) {
            return;
        }
        if (!Prefs.getToken(this).isEmpty() && !Prefs.hasValidToken(this)) {
            SyncManager.logout(getApplicationContext());
            message = "Session khatam ho gaya. Dobara login karein.";
            messageError = true;
            render();
            return;
        }
        if (Prefs.hasValidToken(this)) {
            boolean enabled = Prefs.isEnabled(this);
            if (enabled) {
                BackgroundSync.schedule(this);
                ReminderService.start(this);
            }
            if (!syncing) {
                render();
            }
            if (enabled) {
                syncNow(true);
            }
        }
    }

    @Override
    protected void onDestroy() {
        io.shutdownNow();
        main.removeCallbacksAndMessages(null);
        super.onDestroy();
    }

    private void configureWindow() {
        Window w = getWindow();
        w.setStatusBarColor(BG);
        w.setNavigationBarColor(0xFFFFFFFF);
        View decor = w.getDecorView();
        int flags = decor.getSystemUiVisibility();
        flags |= View.SYSTEM_UI_FLAG_LIGHT_STATUS_BAR;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            flags |= View.SYSTEM_UI_FLAG_LIGHT_NAVIGATION_BAR;
        }
        decor.setSystemUiVisibility(flags);
    }

    private void render() {
        if (root == null) {
            return;
        }
        root.removeAllViews();
        if (Prefs.hasValidToken(this)) {
            renderMain();
        } else {
            renderLogin();
        }
    }

    private void renderLogin() {
        root.addView(label("Aashi Reminders", 26, INK, true), fullLp(0));
        root.addView(
                label("Phone band hone par bhi Aashi ke reminders time par paayein.", 15, MUTED, false),
                fullLp(6)
        );

        LinearLayout card = card();
        card.addView(label("Login", 17, INK, true), fullLp(0));
        card.addView(
                label("Wahi app password jo Kaam OS website par use karte hain.", 13, MUTED, false),
                fullLp(4)
        );

        EditText pass = new EditText(this);
        pass.setHint("App password");
        pass.setInputType(InputType.TYPE_CLASS_TEXT | InputType.TYPE_TEXT_VARIATION_PASSWORD);
        pass.setSingleLine(true);
        pass.setTextSize(16);
        pass.setTextColor(INK);
        pass.setHintTextColor(HINT);
        pass.setBackground(inputBackground());
        pass.setPadding(dp(14), dp(12), dp(14), dp(12));
        card.addView(pass, fullLp(12));

        Button loginBtn = primaryButton("Login karein");
        card.addView(loginBtn, fullLp(14));

        TextView msg = label(message, 13, messageError ? DANGER : PRIMARY, false);
        msg.setVisibility(message.isEmpty() ? View.GONE : View.VISIBLE);
        card.addView(msg, fullLp(10));

        loginBtn.setOnClickListener(v -> doLogin(pass, loginBtn, msg));
        root.addView(card, fullLp(22));
    }

    private void doLogin(EditText pass, Button btn, TextView msg) {
        String password = pass.getText().toString();
        if (password.isEmpty()) {
            msg.setText("Password likhein.");
            msg.setTextColor(DANGER);
            msg.setVisibility(View.VISIBLE);
            return;
        }
        btn.setEnabled(false);
        btn.setAlpha(0.7f);
        btn.setText("Login ho raha hai...");
        msg.setVisibility(View.GONE);

        io.execute(() -> {
            try {
                JSONObject res = ApiClient.login(password);
                String token = res.optString("token", "");
                long expiresIn = res.optLong("expires_in", 30L * 24L * 60L * 60L);
                if (token == null || token.isEmpty()) {
                    throw new ApiClient.ApiException(0, "Login response mein token nahi tha", false);
                }
                main.post(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    Prefs.saveToken(this, token, expiresIn);
                    Prefs.setEnabled(this, false);
                    message = "Login ho gaya. Ab Reminders ON karein aur permissions dein.";
                    messageError = false;
                    pass.setText("");
                    render();
                    syncNow(false);
                });
            } catch (ApiClient.ApiException e) {
                main.post(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    btn.setEnabled(true);
                    btn.setAlpha(1f);
                    btn.setText("Login karein");
                    msg.setText(e.getMessage());
                    msg.setTextColor(DANGER);
                    msg.setVisibility(View.VISIBLE);
                });
            } catch (Exception e) {
                main.post(() -> {
                    if (isFinishing() || isDestroyed()) {
                        return;
                    }
                    btn.setEnabled(true);
                    btn.setAlpha(1f);
                    btn.setText("Login karein");
                    msg.setText("Login nahi ho paya. Dobara try karein.");
                    msg.setTextColor(DANGER);
                    msg.setVisibility(View.VISIBLE);
                });
            }
        });
    }

    private void renderMain() {
        boolean enabled = Prefs.isEnabled(this);
        boolean notificationsOk = notificationsGranted();
        boolean exactOk = AlarmScheduler.canScheduleExact(this);
        boolean batteryOk = batteryOptimizationIgnored();

        root.addView(label("Aashi Reminders", 26, INK, true), fullLp(0));
        root.addView(
                label("Reminders aap ke Kaam OS account se sync hote hain.", 14, MUTED, false),
                fullLp(4)
        );

        LinearLayout statusCard = card();
        statusCard.addView(label(enabled ? "Reminders ON hain" : "Reminders OFF hain", 18, INK, true), fullLp(0));
        String statusText;
        if (enabled) {
            if (notificationsOk && exactOk && batteryOk) {
                statusText = "Sab tayyar hai. Aashi background mein sync karti rahegi aur reminder time par notification + awaaz degi.";
            } else {
                statusText = "Reminders ON hain, lekin kuch permissions baqi hain. Neeche diye buttons se allow karein taake phone lock hone par bhi reminder aaye.";
            }
        } else {
            statusText = "Reminders OFF hain. ON karein aur permissions dein taake voice se banaye reminder phone par time par aayein.";
        }
        statusCard.addView(label(statusText, 14, MUTED, false), fullLp(8));

        Button toggle = enabled ? outlineButton("Reminders band karein") : primaryButton("Reminders ON karein");
        if (enabled) {
            toggle.setTextColor(DANGER);
        }
        statusCard.addView(toggle, fullLp(16));
        toggle.setOnClickListener(v -> toggleEnabled());

        if (!message.isEmpty()) {
            statusCard.addView(
                    label(message, 13, messageError ? DANGER : PRIMARY, false),
                    fullLp(10)
            );
        }
        String lastSync = formatLastSync();
        if (!lastSync.isEmpty()) {
            statusCard.addView(label(lastSync, 12, MUTED, false), fullLp(8));
        }
        root.addView(statusCard, fullLp(18));

        if (!notificationsOk || !exactOk || !batteryOk) {
            LinearLayout permCard = card();
            permCard.addView(label("Zaroori permissions", 17, INK, true), fullLp(0));
            permCard.addView(
                    label("In ke baghair Android background reminders rok sakta hai.", 13, MUTED, false),
                    fullLp(4)
            );
            if (!notificationsOk && Build.VERSION.SDK_INT >= 33) {
                Button b = secondaryButton("Notifications allow karein");
                b.setOnClickListener(v -> requestNotificationPermission());
                permCard.addView(b, fullLp(12));
            }
            if (!exactOk) {
                Button b = secondaryButton("Alarm permission dein");
                b.setOnClickListener(v -> openExactAlarmSettings());
                permCard.addView(b, fullLp(10));
            }
            if (!batteryOk) {
                Button b = secondaryButton("Battery optimization band karein");
                b.setOnClickListener(v -> requestIgnoreBattery());
                permCard.addView(b, fullLp(10));
            }
            Button appSettings = outlineButton("App settings kholein");
            appSettings.setOnClickListener(v -> openAppSettings());
            permCard.addView(appSettings, fullLp(12));
            root.addView(permCard, fullLp(14));
        }

        LinearLayout actionCard = card();
        actionCard.addView(label("Sync", 17, INK, true), fullLp(0));
        Button syncBtn = primaryButton(syncing ? "Sync ho raha hai..." : "Abhi sync karein");
        syncBtn.setEnabled(!syncing);
        if (syncing) {
            syncBtn.setAlpha(0.7f);
        }
        syncBtn.setOnClickListener(v -> syncNow(false));
        actionCard.addView(syncBtn, fullLp(12));
        actionCard.addView(
                label("Background sync har 30 second (app ON hone par) + 15 minute backup sync + exact alarm.", 12, MUTED, false),
                fullLp(10)
        );
        root.addView(actionCard, fullLp(14));

        LinearLayout listCard = card();
        listCard.addView(label("Aane wale reminders", 17, INK, true), fullLp(0));
        List<Reminder> reminders = Prefs.getCachedReminders(this);
        reminders.sort(Comparator.comparingLong(Reminder::dueMillis));
        if (reminders.isEmpty()) {
            listCard.addView(
                    label("Abhi koi pending reminder nahi. Aashi se bolein: \"PostEx par book karna hai, sham 5 baje yaad dilana.\"", 14, MUTED, false),
                    fullLp(10)
            );
        } else {
            for (Reminder r : reminders) {
                LinearLayout row = new LinearLayout(this);
                row.setOrientation(LinearLayout.VERTICAL);
                row.addView(label(r.title == null || r.title.isEmpty() ? "Reminder" : r.title, 15, INK, true));
                String sub = r.displayDue();
                if (r.speechText != null && !r.speechText.isEmpty() && !r.speechText.equals(r.title)) {
                    sub = sub.isEmpty() ? r.speechText : sub + " · " + r.speechText;
                }
                row.addView(label(sub, 13, MUTED, false), fullLp(2));
                listCard.addView(row, fullLp(12));
            }
        }
        root.addView(listCard, fullLp(14));

        LinearLayout guideCard = card();
        guideCard.addView(label("Reliable reminders ke liye", 17, INK, true), fullLp(0));
        guideCard.addView(
                label(
                        "• Reminders ON rakhein.\n" +
                                "• Notifications, alarm aur battery permissions allow karein.\n" +
                                "• Xiaomi/Redmi/Realme/Oppo/Vivo phones mein Settings → Apps → Aashi Reminders → Autostart aur Background activity allow karein.\n" +
                                "• Website par \"Aashi\" bol kar reminder banayein; yeh app use phone par time par notification aur awaaz ke saath dikhata hai.",
                        13, MUTED, false
                ),
                fullLp(8)
        );
        root.addView(guideCard, fullLp(14));

        Button logout = outlineButton("Logout");
        logout.setTextColor(DANGER);
        logout.setOnClickListener(v -> logout());
        root.addView(logout, fullLp(20));
    }

    private void toggleEnabled() {
        if (Prefs.isEnabled(this)) {
            Prefs.setEnabled(this, false);
            ReminderService.stop(this);
            BackgroundSync.cancel(this);
            List<Reminder> cached = Prefs.getCachedReminders(this);
            for (Reminder r : cached) {
                AlarmScheduler.cancelAlarm(this, r.id);
            }
            message = "Reminders band kar diye gaye.";
            messageError = false;
            render();
            return;
        }

        Prefs.setEnabled(this, true);
        message = "Reminders ON ho gaye. Permissions check karein.";
        messageError = false;
        if (Prefs.hasValidToken(this)) {
            BackgroundSync.schedule(this);
            ReminderService.start(this);
        }
        render();
        if (Build.VERSION.SDK_INT >= 33 && !notificationsGranted()) {
            requestNotificationPermission();
        }
        syncNow(false);
    }

    private void syncNow(boolean auto) {
        if (!Prefs.hasValidToken(this) || syncing) {
            return;
        }
        long now = System.currentTimeMillis();
        if (auto && now - lastAutoSync < 15000L) {
            return;
        }
        lastAutoSync = now;
        syncing = true;
        if (!auto) {
            message = "Sync ho raha hai...";
            messageError = false;
            render();
        }

        io.execute(() -> {
            SyncManager.SyncResult result = SyncManager.sync(getApplicationContext());
            main.post(() -> {
                if (isFinishing() || isDestroyed()) {
                    return;
                }
                syncing = false;
                if (result.authExpired) {
                    message = result.error != null && !result.error.isEmpty()
                            ? result.error
                            : "Session khatam ho gaya. Dobara login karein.";
                    messageError = true;
                    render();
                    return;
                }
                if (result.ok) {
                    message = result.count == 0
                            ? "Sync ho gaya. Abhi koi pending reminder nahi."
                            : "Sync ho gaya — " + result.count + " pending reminder.";
                    messageError = false;
                } else {
                    message = result.error != null && !result.error.isEmpty()
                            ? result.error
                            : "Sync nahi ho paya. Internet check karein.";
                    messageError = true;
                }
                render();
            });
        });
    }

    private void logout() {
        SyncManager.logout(getApplicationContext());
        message = "Logout ho gaya.";
        messageError = false;
        render();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, String[] permissions, int[] grantResults) {
        super.onRequestPermissionsResult(requestCode, permissions, grantResults);
        if (requestCode == REQUEST_NOTIFICATIONS) {
            boolean granted = notificationsGranted();
            message = granted
                    ? "Notifications allow ho gaye."
                    : "Notifications permission nahi mili — reminder ki awaaz aayegi lekin notification shayad na dikhe.";
            messageError = !granted;
            render();
        }
    }

    private boolean notificationsGranted() {
        if (Build.VERSION.SDK_INT < 33) {
            return true;
        }
        return checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) == PackageManager.PERMISSION_GRANTED;
    }

    private boolean batteryOptimizationIgnored() {
        PowerManager pm = getSystemService(PowerManager.class);
        return pm != null && pm.isIgnoringBatteryOptimizations(getPackageName());
    }

    private void requestNotificationPermission() {
        if (Build.VERSION.SDK_INT >= 33) {
            requestPermissions(new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQUEST_NOTIFICATIONS);
        }
    }

    private void openExactAlarmSettings() {
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                Intent i = new Intent(
                        Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                        Uri.parse("package:" + getPackageName())
                );
                startActivity(i);
            } else {
                startActivity(new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName())
                ));
            }
        } catch (Exception e) {
            try {
                startActivity(new Intent(
                        Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                        Uri.parse("package:" + getPackageName())
                ));
            } catch (Exception ignored) {
            }
        }
    }

    private void requestIgnoreBattery() {
        try {
            Intent i = new Intent(
                    Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + getPackageName())
            );
            startActivity(i);
        } catch (Exception e) {
            try {
                startActivity(new Intent(Settings.ACTION_IGNORE_BATTERY_OPTIMIZATION_SETTINGS));
            } catch (Exception ignored) {
            }
        }
    }

    private void openAppSettings() {
        try {
            startActivity(new Intent(
                    Settings.ACTION_APPLICATION_DETAILS_SETTINGS,
                    Uri.parse("package:" + getPackageName())
            ));
        } catch (Exception ignored) {
        }
    }

    private String formatLastSync() {
        long last = Prefs.getLastSync(this);
        if (last <= 0) {
            return "";
        }
        SimpleDateFormat fmt = new SimpleDateFormat("d MMM, h:mm a", Locale.ENGLISH);
        return "Last sync: " + fmt.format(new Date(last));
    }

    private int dp(int value) {
        return Math.round(value * getResources().getDisplayMetrics().density);
    }

    private LinearLayout.LayoutParams fullLp(int topDp) {
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT,
                ViewGroup.LayoutParams.WRAP_CONTENT
        );
        lp.topMargin = dp(topDp);
        return lp;
    }

    private TextView label(String text, float sizeSp, int color, boolean bold) {
        TextView tv = new TextView(this);
        tv.setText(text);
        tv.setTextSize(sizeSp);
        tv.setTextColor(color);
        if (bold) {
            tv.setTypeface(Typeface.DEFAULT_BOLD);
        }
        tv.setLineSpacing(dp(2), 1f);
        return tv;
    }

    private LinearLayout card() {
        LinearLayout l = new LinearLayout(this);
        l.setOrientation(LinearLayout.VERTICAL);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(CARD);
        bg.setCornerRadius(dp(18));
        bg.setStroke(dp(1), BORDER);
        l.setBackground(bg);
        l.setPadding(dp(16), dp(16), dp(16), dp(18));
        l.setElevation(dp(1));
        return l;
    }

    private GradientDrawable inputBackground() {
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(CARD);
        bg.setCornerRadius(dp(12));
        bg.setStroke(dp(1), BORDER);
        return bg;
    }

    private Button primaryButton(String text) {
        Button b = baseButton(text);
        b.setTextColor(0xFFFFFFFF);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(PRIMARY);
        bg.setCornerRadius(dp(14));
        b.setBackground(bg);
        return b;
    }

    private Button secondaryButton(String text) {
        Button b = baseButton(text);
        b.setTextColor(PRIMARY);
        b.setTypeface(Typeface.DEFAULT_BOLD);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(CARD);
        bg.setCornerRadius(dp(14));
        bg.setStroke(dp(1), BORDER);
        b.setBackground(bg);
        return b;
    }

    private Button outlineButton(String text) {
        Button b = baseButton(text);
        b.setTextColor(INK);
        GradientDrawable bg = new GradientDrawable();
        bg.setColor(0x00000000);
        bg.setCornerRadius(dp(14));
        bg.setStroke(dp(1), BORDER);
        b.setBackground(bg);
        return b;
    }

    private Button baseButton(String text) {
        Button b = new Button(this);
        b.setText(text);
        b.setAllCaps(false);
        b.setTextSize(15);
        b.setPadding(dp(16), dp(12), dp(16), dp(12));
        b.setMinHeight(dp(48));
        b.setStateListAnimator(null);
        return b;
    }
}
