package com.eudesolv.zera;

import android.content.ComponentName;
import android.content.Context;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Logger;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.util.ArrayList;
import java.util.List;
import org.json.JSONException;

/**
 * Troca o ícone do app na tela inicial do Android.
 *
 * Cada combinação de ícone × cor é um {@code <activity-alias>} no AndroidManifest
 * (gerados por scripts/android-icons.mjs). Para evitar que o Android feche o app
 * enquanto ele está aberto, a troca fica pendente e é aplicada quando o app vai
 * para segundo plano (onStop).
 */
@CapacitorPlugin(name = "AppIcon")
public class AppIconPlugin extends Plugin {

    private static final String TAG = "AppIcon";
    private static final String PREFIX = "ZeraIcon_";
    private static final String DEFAULT_ALIAS = "ZeraIcon_z_verde";
    private static final String PREFS = "zera_app_icon";
    private static final String KEY_PENDING = "pending";
    private static final String KEY_ALL = "all";

    @PluginMethod
    public void setIcon(PluginCall call) {
        String alias = call.getString("alias");
        if (alias == null || !alias.startsWith(PREFIX)) {
            call.reject("Ícone inválido.");
            return;
        }

        List<String> all = readList(call.getArray("all"));
        if (!all.contains(alias)) all.add(alias);

        prefs().edit().putString(KEY_PENDING, alias).putString(KEY_ALL, String.join(",", all)).apply();

        String current = currentAlias(all);
        JSObject ret = new JSObject();
        ret.put("alias", alias);
        ret.put("current", current);
        ret.put("pending", !alias.equals(current));
        call.resolve(ret);
    }

    @PluginMethod
    public void getIcon(PluginCall call) {
        List<String> all = storedList();
        JSObject ret = new JSObject();
        ret.put("current", currentAlias(all));
        ret.put("pending", prefs().getString(KEY_PENDING, null));
        call.resolve(ret);
    }

    @Override
    protected void handleOnStop() {
        super.handleOnStop();
        applyPending();
    }

    private void applyPending() {
        String pending = prefs().getString(KEY_PENDING, null);
        if (pending == null) return;

        List<String> all = storedList();
        String current = currentAlias(all);
        if (!pending.equals(current)) {
            PackageManager pm = getContext().getPackageManager();
            try {
                // habilita o novo primeiro, para nunca ficar sem ícone na tela inicial
                pm.setComponentEnabledSetting(
                    component(pending),
                    PackageManager.COMPONENT_ENABLED_STATE_ENABLED,
                    PackageManager.DONT_KILL_APP
                );
                for (String alias : all) {
                    if (alias.equals(pending)) continue;
                    try {
                        pm.setComponentEnabledSetting(
                            component(alias),
                            PackageManager.COMPONENT_ENABLED_STATE_DISABLED,
                            PackageManager.DONT_KILL_APP
                        );
                    } catch (IllegalArgumentException ignored) {
                        // alias inexistente nesta versão do app
                    }
                }
            } catch (Exception ex) {
                Logger.error(TAG, "Falha ao trocar o ícone do app", ex);
            }
        }
        prefs().edit().remove(KEY_PENDING).apply();
    }

    private String currentAlias(List<String> all) {
        PackageManager pm = getContext().getPackageManager();
        String fallback = DEFAULT_ALIAS;
        for (String alias : all) {
            try {
                int state = pm.getComponentEnabledSetting(component(alias));
                if (state == PackageManager.COMPONENT_ENABLED_STATE_ENABLED) return alias;
            } catch (IllegalArgumentException ignored) {
                // alias inexistente
            }
        }
        // nenhum alias foi alterado manualmente: vale o padrão do AndroidManifest
        try {
            int state = pm.getComponentEnabledSetting(component(DEFAULT_ALIAS));
            if (state == PackageManager.COMPONENT_ENABLED_STATE_DISABLED) return null;
        } catch (IllegalArgumentException ignored) {
            return null;
        }
        return fallback;
    }

    private ComponentName component(String alias) {
        Context ctx = getContext();
        // os aliases são declarados como ".ZeraIcon_..." relativos ao namespace do app
        return new ComponentName(ctx.getPackageName(), MainActivity.class.getPackage().getName() + "." + alias);
    }

    private SharedPreferences prefs() {
        return getContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    private List<String> storedList() {
        List<String> out = new ArrayList<>();
        String raw = prefs().getString(KEY_ALL, "");
        if (raw != null && !raw.isEmpty()) {
            for (String s : raw.split(",")) {
                if (s.startsWith(PREFIX)) out.add(s);
            }
        }
        if (!out.contains(DEFAULT_ALIAS)) out.add(DEFAULT_ALIAS);
        return out;
    }

    private List<String> readList(JSArray arr) {
        List<String> out = new ArrayList<>();
        if (arr != null) {
            for (int i = 0; i < arr.length(); i++) {
                try {
                    String s = arr.getString(i);
                    if (s != null && s.startsWith(PREFIX) && !out.contains(s)) out.add(s);
                } catch (JSONException ignored) {
                    // item inválido
                }
            }
        }
        if (!out.contains(DEFAULT_ALIAS)) out.add(DEFAULT_ALIAS);
        return out;
    }
}
