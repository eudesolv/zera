package com.eudesolv.zera;

import android.app.Activity;
import android.content.Context;
import android.content.SharedPreferences;
import android.view.WindowManager;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/**
 * Controla FLAG_SECURE na janela do Android para impedir capturas de tela (prints)
 * e gravações dos saldos por padrão, liberando apenas com permissão do usuário.
 */
@CapacitorPlugin(name = "ScreenSecurity")
public class ScreenSecurityPlugin extends Plugin {

    public static final String PREFS = "zera_security";
    public static final String KEY_ALLOW_SCREENSHOTS = "allow_screenshots";

    @PluginMethod
    public void setAllowScreenshots(PluginCall call) {
        boolean allow = Boolean.TRUE.equals(call.getBoolean("allow", false));
        prefs().edit().putBoolean(KEY_ALLOW_SCREENSHOTS, allow).apply();

        Activity activity = getActivity();
        if (activity != null) {
            activity.runOnUiThread(() -> {
                if (allow) {
                    activity.getWindow().clearFlags(WindowManager.LayoutParams.FLAG_SECURE);
                } else {
                    activity.getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
                }
                JSObject ret = new JSObject();
                ret.put("allow", allow);
                call.resolve(ret);
            });
            return;
        }

        JSObject ret = new JSObject();
        ret.put("allow", allow);
        call.resolve(ret);
    }

    @PluginMethod
    public void getAllowScreenshots(PluginCall call) {
        boolean allow = prefs().getBoolean(KEY_ALLOW_SCREENSHOTS, false);
        JSObject ret = new JSObject();
        ret.put("allow", allow);
        call.resolve(ret);
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }
}
