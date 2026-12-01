package io.github.lilsinseyy.ygoscanner;

import android.app.PendingIntent;

import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.IntentSenderRequest;
import androidx.activity.result.contract.ActivityResultContracts;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.gms.auth.api.identity.AuthorizationClient;
import com.google.android.gms.auth.api.identity.AuthorizationRequest;
import com.google.android.gms.auth.api.identity.AuthorizationResult;
import com.google.android.gms.auth.api.identity.Identity;
import com.google.android.gms.common.api.ApiException;
import com.google.android.gms.common.api.Scope;

import java.util.Collections;

/**
 * Zugriff auf Google Drive (nur auf Dateien, die diese App selbst anlegt: Scope drive.file).
 * Aufruf aus JS: DriveAuth.authorize({ interactive: true }) → { accessToken }
 * interactive=false: ohne Dialog – schlägt mit "NEEDS_CONSENT" fehl, wenn noch keine Zustimmung da ist.
 * Fehler "SETUP": Die App ist im Google-Cloud-Projekt (noch) nicht eingetragen.
 */
@CapacitorPlugin(name = "DriveAuth")
public class DriveAuthPlugin extends Plugin {

    private static final String SCOPE = "https://www.googleapis.com/auth/drive.file";
    private ActivityResultLauncher<IntentSenderRequest> launcher;
    private PluginCall pending;

    @Override
    public void load() {
        // Muss früh registriert werden (während die Activity erstellt wird)
        launcher = getActivity().registerForActivityResult(
            new ActivityResultContracts.StartIntentSenderForResult(),
            result -> {
                PluginCall call = pending;
                pending = null;
                if (call == null) return;
                try {
                    AuthorizationResult auth = client().getAuthorizationResultFromIntent(result.getData());
                    resolveToken(call, auth);
                } catch (ApiException e) {
                    rejectApi(call, e);
                } catch (Exception e) {
                    call.reject("Anmeldung abgebrochen", "CANCELLED");
                }
            });
    }

    private AuthorizationClient client() {
        return Identity.getAuthorizationClient(getActivity());
    }

    @PluginMethod
    public void authorize(PluginCall call) {
        boolean interactive = Boolean.TRUE.equals(call.getBoolean("interactive", true));
        AuthorizationRequest request = AuthorizationRequest.builder()
            .setRequestedScopes(Collections.singletonList(new Scope(SCOPE)))
            .build();
        client().authorize(request)
            .addOnSuccessListener(result -> {
                if (result.hasResolution()) {
                    if (!interactive) {
                        call.reject("Zustimmung nötig", "NEEDS_CONSENT");
                        return;
                    }
                    PendingIntent intent = result.getPendingIntent();
                    if (intent == null) {
                        call.reject("Anmeldung nicht möglich", "SETUP");
                        return;
                    }
                    pending = call;
                    launcher.launch(new IntentSenderRequest.Builder(intent.getIntentSender()).build());
                } else {
                    resolveToken(call, result);
                }
            })
            .addOnFailureListener(e -> {
                if (e instanceof ApiException) rejectApi(call, (ApiException) e);
                else call.reject(String.valueOf(e.getMessage()), "ERROR");
            });
    }

    private void resolveToken(PluginCall call, AuthorizationResult result) {
        String token = result.getAccessToken();
        if (token == null) {
            call.reject("Kein Zugriffsschlüssel erhalten", "SETUP");
            return;
        }
        JSObject out = new JSObject();
        out.put("accessToken", token);
        call.resolve(out);
    }

    private void rejectApi(PluginCall call, ApiException e) {
        // 10 = DEVELOPER_ERROR: Paketname/SHA-1 nicht im Cloud-Projekt eingetragen
        String code = e.getStatusCode() == 10 ? "SETUP" : e.getStatusCode() == 16 || e.getStatusCode() == 12501 ? "CANCELLED" : "ERROR";
        call.reject("Google-Fehler " + e.getStatusCode() + ": " + e.getMessage(), code);
    }
}
