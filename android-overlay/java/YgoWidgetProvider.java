package io.github.lilsinseyy.ygoscanner;

import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.graphics.Color;
import android.widget.RemoteViews;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

/**
 * Widget für den Startbildschirm: Sammlungswert, Kartenanzahl, Entwicklung
 * der letzten 7 Tage und die Tagesmissionen. Antippen öffnet die App.
 */
public class YgoWidgetProvider extends AppWidgetProvider {
    static final String PREFS = "ygo_widget";

    @Override
    public void onUpdate(Context ctx, AppWidgetManager manager, int[] ids) {
        for (int id : ids) manager.updateAppWidget(id, build(ctx));
    }

    static void refresh(Context ctx) {
        AppWidgetManager manager = AppWidgetManager.getInstance(ctx);
        int[] ids = manager.getAppWidgetIds(new ComponentName(ctx, YgoWidgetProvider.class));
        for (int id : ids) manager.updateAppWidget(id, build(ctx));
    }

    private static RemoteViews build(Context ctx) {
        SharedPreferences prefs = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        RemoteViews views = new RemoteViews(ctx.getPackageName(), R.layout.ygo_widget);

        String value = prefs.getString("value", "");
        String cards = prefs.getString("cards", "");
        String change = prefs.getString("change", "");
        String trend = prefs.getString("trend", "");
        String mission = prefs.getString("mission", "");
        String day = prefs.getString("day", "");
        String today = new SimpleDateFormat("yyyy-MM-dd", Locale.ROOT).format(new Date());

        if (value.isEmpty()) {
            views.setTextViewText(R.id.widget_value, "–");
            views.setTextViewText(R.id.widget_cards, ctx.getString(R.string.ygo_widget_empty));
        } else {
            views.setTextViewText(R.id.widget_value, value);
            views.setTextViewText(R.id.widget_cards, cards);
        }
        views.setTextViewText(R.id.widget_change, change);
        int color = "up".equals(trend) ? Color.parseColor("#57C48A")
                : "down".equals(trend) ? Color.parseColor("#E2574C") : Color.parseColor("#B6A789");
        views.setTextColor(R.id.widget_change, color);
        // Missionen gelten nur für den Tag, an dem die App sie zuletzt gemeldet hat
        views.setTextViewText(R.id.widget_mission,
                today.equals(day) && !mission.isEmpty() ? mission : "🎯 Neue Tagesmissionen warten!");

        Intent open = ctx.getPackageManager().getLaunchIntentForPackage(ctx.getPackageName());
        if (open == null) open = new Intent(ctx, MainActivity.class);
        open.setFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED);
        PendingIntent pending = PendingIntent.getActivity(ctx, 0, open,
                PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
        views.setOnClickPendingIntent(R.id.widget_root, pending);
        return views;
    }
}
