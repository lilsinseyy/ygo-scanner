package io.github.lilsinseyy.ygoscanner;

import android.content.Context;
import android.content.SharedPreferences;

import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Brücke für das Startbildschirm-Widget.
 * Aufruf aus JS: YgoWidget.update({ value, cards, change, trend, mission, day })
 * Die Texte werden gespeichert und alle Widgets sofort neu gezeichnet.
 */
@CapacitorPlugin(name = "YgoWidget")
public class YgoWidgetPlugin extends Plugin {
    private static final String[] KEYS = { "value", "cards", "change", "trend", "mission", "day" };

    @PluginMethod
    public void update(PluginCall call) {
        Context ctx = getContext();
        SharedPreferences.Editor editor = ctx.getSharedPreferences(YgoWidgetProvider.PREFS, Context.MODE_PRIVATE).edit();
        for (String key : KEYS) {
            String value = call.getString(key, "");
            editor.putString(key, value == null ? "" : value);
        }
        editor.apply();
        YgoWidgetProvider.refresh(ctx);
        call.resolve();
    }
}
