package com.eudesolv.zera;

import android.content.SharedPreferences;
import android.os.Bundle;
import android.view.WindowManager;
import androidx.activity.EdgeToEdge;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        // Bloqueia capturas de tela e gravações por padrão até o usuário permitir
        SharedPreferences prefs = getSharedPreferences(ScreenSecurityPlugin.PREFS, MODE_PRIVATE);
        if (!prefs.getBoolean(ScreenSecurityPlugin.KEY_ALLOW_SCREENSHOTS, false)) {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SECURE);
        }

        // Plugins locais precisam ser registrados antes de super.onCreate()
        registerPlugin(AppIconPlugin.class);
        registerPlugin(ScreenSecurityPlugin.class);
        super.onCreate(savedInstanceState);
        EdgeToEdge.enable(this);
    }
}
