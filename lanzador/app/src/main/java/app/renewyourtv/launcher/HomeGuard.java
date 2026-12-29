package app.renewyourtv.launcher;

import android.accessibilityservice.AccessibilityService;
import android.content.Intent;
import android.os.SystemClock;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;

/**
 * Servicio de accesibilidad: cuando aparece la pantalla de inicio de Amazon,
 * abre el RenewYourTV Launcher encima. Se activa a mano en Ajustes > Accesibilidad.
 */
public class HomeGuard extends AccessibilityService {

    static final String PREFS = "lanzador";
    static final String KEY_PAUSA = "pausa_guardia_hasta";
    private static final String[] AMAZON_HOME = {"com.amazon.tv.launcher", "com.amazon.firehomestarter"};
    private long last;

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        Log.i("RenewYourTVLauncher", "HomeGuard conectado");
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent e) {
        if (e == null || e.getEventType() != AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED) return;
        CharSequence pkg = e.getPackageName();
        Log.i("RenewYourTVLauncher", "ventana: " + pkg + " / " + e.getClassName());
        if (pkg == null) return;
        boolean amazon = false;
        for (String p : AMAZON_HOME) if (p.contentEquals(pkg)) { amazon = true; break; }
        if (!amazon) return;
        // Pantallas del lanzador de Amazon que NO se interceptan (búsqueda, ajustes rápidos...)
        CharSequence cls = e.getClassName();
        if (cls != null) {
            String c = cls.toString();
            if (c.contains("Search") || c.contains("Settings") || c.contains("Dialog")) return;
        }

        long now = System.currentTimeMillis();
        if (now < getSharedPreferences(PREFS, MODE_PRIVATE).getLong(KEY_PAUSA, 0)) return;
        long t = SystemClock.elapsedRealtime();
        if (t - last < 1500) return;
        last = t;

        Intent i = new Intent(this, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        try { startActivity(i); Log.i("RenewYourTVLauncher", "abriendo RenewYourTV Launcher"); }
        catch (Exception ex) { Log.w("RenewYourTVLauncher", "no se pudo abrir", ex); }
    }

    @Override
    public void onInterrupt() { }
}
