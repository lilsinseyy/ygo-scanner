package io.github.lilsinseyy.ygoscanner;

import android.Manifest;
import android.content.Context;
import android.content.SharedPreferences;
import android.os.Build;

import androidx.core.app.NotificationManagerCompat;
import androidx.work.Constraints;
import androidx.work.Data;
import androidx.work.ExistingPeriodicWorkPolicy;
import androidx.work.NetworkType;
import androidx.work.OneTimeWorkRequest;
import androidx.work.PeriodicWorkRequest;
import androidx.work.WorkManager;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

import org.json.JSONArray;
import org.json.JSONObject;

import java.util.HashSet;
import java.util.Set;
import java.util.concurrent.TimeUnit;

/**
 * Brücke für den Preisalarm im Hintergrund.
 * JS: YgoAlarms.configure({ enabled, alarms: [{ id, name, cardId, lang, target, hit }], texts, locale })
 *     YgoAlarms.requestPermission() → { granted }
 *     YgoAlarms.status() → { granted, enabled, lastRun, lastChecked }
 *     YgoAlarms.testNow() – prüft sofort und meldet sich in jedem Fall
 */
@CapacitorPlugin(
        name = "YgoAlarms",
        permissions = { @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS }) }
)
public class YgoAlarmsPlugin extends Plugin {
    private static final String WORK = "ygo-price-alarm";

    @PluginMethod
    public void configure(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PriceAlarmWorker.PREFS, Context.MODE_PRIVATE);
        JSArray alarms = call.getArray("alarms", new JSArray());
        JSObject texts = call.getObject("texts", new JSObject());
        boolean enabled = Boolean.TRUE.equals(call.getBoolean("enabled", false)) && alarms.length() > 0;

        // Was die App schon als erreicht kennt, wird nicht noch einmal gemeldet
        Set<String> hits = new HashSet<>(prefs.getStringSet("hits", new HashSet<>()));
        Set<String> ids = new HashSet<>();
        for (int i = 0; i < alarms.length(); i++) {
            JSONObject alarm = alarms.optJSONObject(i);
            if (alarm == null) continue;
            String id = alarm.optString("id");
            ids.add(id);
            if (alarm.optBoolean("hit", false)) hits.add(id);
            else hits.remove(id);
        }
        hits.retainAll(ids);

        prefs.edit()
                .putBoolean("enabled", enabled)
                .putString("alarms", alarms.toString())
                .putString("texts", texts.toString())
                .putString("locale", call.getString("locale", "de-DE"))
                .putStringSet("hits", hits)
                .apply();

        WorkManager work = WorkManager.getInstance(ctx);
        if (enabled) {
            PeriodicWorkRequest request = new PeriodicWorkRequest.Builder(PriceAlarmWorker.class, 12, TimeUnit.HOURS)
                    .setConstraints(online())
                    .setInitialDelay(1, TimeUnit.HOURS)
                    .build();
            work.enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, request);
        } else {
            work.cancelUniqueWork(WORK);
        }
        call.resolve(statusObject());
    }

    @PluginMethod
    public void requestPermission(PluginCall call) {
        if (Build.VERSION.SDK_INT >= 33 && getPermissionState("notifications") != PermissionState.GRANTED) {
            requestPermissionForAlias("notifications", call, "permissionAnswered");
        } else {
            call.resolve(statusObject());
        }
    }

    @PermissionCallback
    private void permissionAnswered(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject());
    }

    @PluginMethod
    public void testNow(PluginCall call) {
        OneTimeWorkRequest request = new OneTimeWorkRequest.Builder(PriceAlarmWorker.class)
                .setConstraints(online())
                .setInputData(new Data.Builder().putBoolean(PriceAlarmWorker.KEY_TEST, true).build())
                .build();
        WorkManager.getInstance(getContext()).enqueue(request);
        call.resolve(statusObject());
    }

    private static Constraints online() {
        return new Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build();
    }

    private JSObject statusObject() {
        Context ctx = getContext();
        SharedPreferences prefs = ctx.getSharedPreferences(PriceAlarmWorker.PREFS, Context.MODE_PRIVATE);
        JSObject result = new JSObject();
        result.put("granted", NotificationManagerCompat.from(ctx).areNotificationsEnabled());
        result.put("enabled", prefs.getBoolean("enabled", false));
        result.put("lastRun", prefs.getLong("lastRun", 0));
        result.put("lastChecked", prefs.getInt("lastChecked", 0));
        return result;
    }
}
