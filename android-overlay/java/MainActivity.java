package io.github.lilsinseyy.ygoscanner;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        // Eigene Plugins müssen vor super.onCreate registriert werden
        registerPlugin(CardOcrPlugin.class);
        registerPlugin(DriveAuthPlugin.class);
        registerPlugin(YgoWidgetPlugin.class);
        registerPlugin(YgoAlarmsPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
