package io.github.lilsinseyy.ygoscanner;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.os.Build;
import android.text.TextUtils;

import androidx.annotation.NonNull;
import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;
import androidx.work.Worker;
import androidx.work.WorkerParameters;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.net.URLEncoder;
import java.nio.charset.StandardCharsets;
import java.text.NumberFormat;
import java.util.ArrayList;
import java.util.Currency;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Set;

/**
 * Preisalarm im Hintergrund: fragt für jede Wunschkarte mit Wunschpreis den
 * aktuellen Cardmarket-Preis ab (YGOPRODeck) und meldet sich per Benachrichtigung,
 * sobald eine Karte den Wunschpreis erreicht. Jede Karte wird nur einmal gemeldet,
 * bis ihr Preis wieder darüber steigt. Die Alarme liefert die App (YgoAlarmsPlugin).
 */
public class PriceAlarmWorker extends Worker {
    static final String PREFS = "ygo_alarms";
    static final String CHANNEL = "ygo_price_alarms";
    static final String KEY_TEST = "test";
    private static final int MAX_ALARMS = 60;
    private static final String API = "https://db.ygoprodeck.com/api/v7/cardinfo.php?";

    public PriceAlarmWorker(@NonNull Context context, @NonNull WorkerParameters params) {
        super(context, params);
    }

    @NonNull
    @Override
    public Result doWork() {
        Context ctx = getApplicationContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        boolean test = getInputData().getBoolean(KEY_TEST, false);
        if (!prefs.getBoolean("enabled", false) && !test) return Result.success();

        JSONObject texts = parse(prefs.getString("texts", "{}"));
        JSONArray alarms;
        try {
            alarms = new JSONArray(prefs.getString("alarms", "[]"));
        } catch (Exception e) {
            alarms = new JSONArray();
        }
        Set<String> hits = new HashSet<>(prefs.getStringSet("hits", new HashSet<>()));
        List<String> fresh = new ArrayList<>();
        NumberFormat money = money(prefs.getString("locale", "de-DE"));
        int checked = 0;

        for (int i = 0; i < Math.min(alarms.length(), MAX_ALARMS) && !isStopped(); i++) {
            JSONObject alarm = alarms.optJSONObject(i);
            if (alarm == null) continue;
            String id = alarm.optString("id");
            double target = alarm.optDouble("target", -1);
            double price = fetchPrice(alarm);
            if (price <= 0 || target < 0) continue;
            checked++;
            if (price <= target) {
                if (hits.add(id)) {
                    fresh.add(format(texts.optString("one", "{0}: {1} (≤ {2})"),
                            alarm.optString("name"), money.format(price), money.format(target)));
                }
            } else {
                hits.remove(id); // wieder teurer → später erneut melden
            }
            pause();
        }

        prefs.edit()
                .putStringSet("hits", hits)
                .putLong("lastRun", System.currentTimeMillis())
                .putInt("lastChecked", checked)
                .apply();

        if (!fresh.isEmpty()) {
            String text = fresh.size() == 1 ? fresh.get(0)
                    : format(texts.optString("many", "{0}"), String.valueOf(fresh.size())) + "\n" + TextUtils.join("\n", fresh);
            notify(ctx, texts, texts.optString("title", "Preisalarm"), text, 1);
        } else if (test) {
            notify(ctx, texts, texts.optString("testTitle", "Preisalarm"),
                    format(texts.optString("test", "{0}"), String.valueOf(checked)), 2);
        }
        if (checked == 0 && alarms.length() > 0 && !test) return Result.retry(); // vermutlich kein Netz
        return Result.success();
    }

    // Preis über die Karten-ID (sicher) oder den Namen in der gespeicherten Sprache
    private static double fetchPrice(JSONObject alarm) {
        try {
            String query;
            long cardId = alarm.optLong("cardId", 0);
            if (cardId > 0) {
                query = "id=" + cardId;
            } else {
                query = "name=" + URLEncoder.encode(alarm.optString("name"), "UTF-8");
                String lang = alarm.optString("lang", "");
                if (!lang.isEmpty()) query += "&language=" + lang;
            }
            HttpURLConnection conn = (HttpURLConnection) new URL(API + query).openConnection();
            conn.setConnectTimeout(15000);
            conn.setReadTimeout(15000);
            conn.setRequestProperty("Accept", "application/json");
            try {
                if (conn.getResponseCode() != 200) return -1;
                StringBuilder body = new StringBuilder();
                try (BufferedReader reader = new BufferedReader(new InputStreamReader(conn.getInputStream(), StandardCharsets.UTF_8))) {
                    String line;
                    while ((line = reader.readLine()) != null) body.append(line);
                }
                JSONObject card = new JSONObject(body.toString()).getJSONArray("data").getJSONObject(0);
                return Double.parseDouble(card.getJSONArray("card_prices").getJSONObject(0).optString("cardmarket_price", "0"));
            } finally {
                conn.disconnect();
            }
        } catch (Exception e) {
            return -1;
        }
    }

    static void notify(Context ctx, JSONObject texts, String title, String text, int id) {
        NotificationManagerCompat manager = NotificationManagerCompat.from(ctx);
        if (!manager.areNotificationsEnabled()) return;
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(ctx, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return;
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            NotificationChannel channel = new NotificationChannel(CHANNEL,
                    texts.optString("channel", "Preisalarme"), NotificationManager.IMPORTANCE_DEFAULT);
            channel.setDescription(texts.optString("channelInfo", ""));
            ctx.getSystemService(NotificationManager.class).createNotificationChannel(channel);
        }
        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open == null) open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        PendingIntent pending = PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        // Symbol: eigenes einfarbiges App-Symbol (ab Android 8), sonst das App-Symbol
        int icon = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O ? R.drawable.ygo_icon_monochrome : ctx.getApplicationInfo().icon;
        NotificationCompat.Builder builder = new NotificationCompat.Builder(ctx, CHANNEL)
                .setSmallIcon(icon)
                .setContentTitle(title)
                .setContentText(text)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(text))
                .setContentIntent(pending)
                .setAutoCancel(true)
                .setPriority(NotificationCompat.PRIORITY_DEFAULT);
        try {
            manager.notify(id, builder.build());
        } catch (SecurityException e) {
            // Berechtigung inzwischen entzogen – nichts zu tun
        }
    }

    private static NumberFormat money(String tag) {
        NumberFormat format = NumberFormat.getCurrencyInstance(Locale.forLanguageTag(tag));
        format.setCurrency(Currency.getInstance("EUR"));
        return format;
    }

    private static String format(String template, String... args) {
        String out = template;
        for (int i = 0; i < args.length; i++) out = out.replace("{" + i + "}", args[i]);
        return out;
    }

    private static JSONObject parse(String json) {
        try {
            return new JSONObject(json);
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    private static void pause() {
        try {
            Thread.sleep(150); // die Karten-Datenbank freundlich behandeln
        } catch (InterruptedException e) {
            Thread.currentThread().interrupt();
        }
    }
}
