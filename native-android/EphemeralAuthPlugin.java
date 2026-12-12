package com.dingvault.app;

import android.content.Intent;
import android.net.Uri;
import androidx.activity.result.ActivityResultLauncher;
import androidx.browser.auth.AuthTabIntent;
import androidx.browser.customtabs.CustomTabsClient;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

@CapacitorPlugin(name = "EphemeralAuth")
public class EphemeralAuthPlugin extends Plugin {
    private ActivityResultLauncher<Intent> authLauncher;
    private PluginCall pendingCall;

    @Override
    public void load() {
        authLauncher = AuthTabIntent.registerActivityResultLauncher(getActivity(), result -> {
            if (pendingCall == null) return;
            PluginCall call = pendingCall;
            pendingCall = null;
            if (result.getResultCode() == AuthTabIntent.RESULT_OK && result.getResultUri() != null) {
                JSObject ret = new JSObject();
                ret.put("url", result.getResultUri().toString());
                call.resolve(ret);
            } else {
                call.reject("Authentication cancelled or failed");
            }
        });
    }

    @PluginMethod
    public void isSupported(PluginCall call) {
        boolean supported = false;
        try {
            String pkg = CustomTabsClient.getPackageName(getContext(), null);
            if (pkg != null) {
                supported = CustomTabsClient.isAuthTabSupported(getContext(), pkg)
                    && CustomTabsClient.isEphemeralBrowsingSupported(getContext(), pkg);
            }
        } catch (Throwable ignored) {}
        JSObject ret = new JSObject();
        ret.put("supported", supported);
        call.resolve(ret);
    }

    @PluginMethod
    public void open(PluginCall call) {
        String url = call.getString("url");
        if (url == null || url.isEmpty()) {
            call.reject("Missing url");
            return;
        }
        if (pendingCall != null) {
            pendingCall.reject("Another auth session is already open");
            pendingCall = null;
        }
        pendingCall = call;
        try {
            AuthTabIntent authTab = new AuthTabIntent.Builder()
                .setEphemeralBrowsingEnabled(true)
                .build();
            authTab.launch(authLauncher, Uri.parse(url), "dingvault");
        } catch (Throwable t) {
            pendingCall = null;
            call.reject("Failed to launch Ephemeral Auth Tab: " + t.getMessage());
        }
    }
}
