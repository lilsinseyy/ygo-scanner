package io.github.lilsinseyy.ygoscanner;

import android.os.Bundle;

import com.getcapacitor.BridgeActivity;

import java.io.File;
import java.io.FileOutputStream;
import java.nio.charset.StandardCharsets;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;

public class MainActivity extends BridgeActivity {
    /** Hier landet ein Absturz; die App liest die Datei beim nächsten Start ins Fehlerprotokoll (errorlog.js). */
    static final String CRASH_FILE = "letzter-absturz.txt";

    @Override
    public void onCreate(Bundle savedInstanceState) {
        recordCrashes();
        // Eigene Plugins müssen vor super.onCreate registriert werden
        registerPlugin(CardOcrPlugin.class);
        registerPlugin(DriveAuthPlugin.class);
        registerPlugin(YgoWidgetPlugin.class);
        registerPlugin(YgoAlarmsPlugin.class);
        super.onCreate(savedInstanceState);
    }

    /** Stürzt die App ab, kurz die Ursache in eine Datei schreiben – danach beendet Android sie wie gewohnt. */
    private void recordCrashes() {
        final File file = new File(getFilesDir(), CRASH_FILE);
        final Thread.UncaughtExceptionHandler previous = Thread.getDefaultUncaughtExceptionHandler();
        if (previous instanceof CrashRecorder) return; // Activity neu erzeugt: nur einmal einhängen
        Thread.setDefaultUncaughtExceptionHandler(new CrashRecorder(file, previous));
    }

    private static final class CrashRecorder implements Thread.UncaughtExceptionHandler {
        private final File file;
        private final Thread.UncaughtExceptionHandler previous;

        CrashRecorder(File file, Thread.UncaughtExceptionHandler previous) {
            this.file = file;
            this.previous = previous;
        }

        @Override
        public void uncaughtException(Thread thread, Throwable error) {
            try (FileOutputStream out = new FileOutputStream(file)) {
                StringBuilder text = new StringBuilder();
                text.append(new SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ssZ", Locale.ROOT).format(new Date()))
                        .append('\n').append(error).append('\n');
                StackTraceElement[] frames = error.getStackTrace();
                for (int i = 0; i < Math.min(6, frames.length); i++) text.append("at ").append(frames[i]).append('\n');
                Throwable cause = error;
                while (cause.getCause() != null && cause.getCause() != cause) cause = cause.getCause();
                if (cause != error) text.append("Ursache: ").append(cause).append('\n');
                text.append("Thread: ").append(thread.getName()).append('\n');
                out.write(text.toString().getBytes(StandardCharsets.UTF_8));
            } catch (Throwable ignored) {
                // Protokoll ist Zusatz – der eigentliche Absturz geht unten trotzdem weiter
            }
            if (previous != null) previous.uncaughtException(thread, error);
        }
    }
}
