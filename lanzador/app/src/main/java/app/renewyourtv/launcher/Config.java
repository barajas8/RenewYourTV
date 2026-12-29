package app.renewyourtv.launcher;

import android.content.Context;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.graphics.Color;

import org.json.JSONObject;

import java.io.File;

/** Aspecto del lanzador. Lo escribe la app de PC "RenewYourTV" a través de ConfigReceiver. */
class Config {
    static final String KEY = "config";

    int c1 = 0xFFC2121C, c2 = 0xFF5A0610, c3 = 0xFF000000, borde = Color.WHITE;
    String direccion = "diagonal";
    String titulo = "";
    boolean reloj = true, fecha = true, reloj24 = true, etiquetas = false;
    boolean btnApps = true, btnEntrada = true, fondo = false;
    int tarjeta = 168, radio = 14, dock = 40, oscurecer = 30;

    static File archivoFondo(Context c) { return new File(c.getFilesDir(), "fondo.jpg"); }

    static Config leer(Context c) {
        try {
            return de(new JSONObject(c.getSharedPreferences(HomeGuard.PREFS, Context.MODE_PRIVATE).getString(KEY, "{}")));
        } catch (Exception e) { return new Config(); }
    }

    static Config de(JSONObject o) {
        Config k = new Config();
        k.c1 = color(o, "c1", k.c1);
        k.c2 = color(o, "c2", k.c2);
        k.c3 = color(o, "c3", k.c3);
        k.borde = color(o, "borde", k.borde);
        k.direccion = o.optString("direccion", k.direccion);
        k.titulo = o.optString("titulo", k.titulo);
        k.reloj = o.optBoolean("reloj", k.reloj);
        k.fecha = o.optBoolean("fecha", k.fecha);
        k.reloj24 = o.optBoolean("reloj24", k.reloj24);
        k.etiquetas = o.optBoolean("etiquetas", k.etiquetas);
        k.btnApps = o.optBoolean("btnApps", k.btnApps);
        k.btnEntrada = o.optBoolean("btnEntrada", k.btnEntrada);
        k.fondo = o.optBoolean("fondo", k.fondo);
        k.tarjeta = rango(o.optInt("tarjeta", k.tarjeta), 110, 260);
        k.radio = rango(o.optInt("radio", k.radio), 0, 48);
        k.dock = rango(o.optInt("dock", k.dock), 0, 100);
        k.oscurecer = rango(o.optInt("oscurecer", k.oscurecer), 0, 90);
        return k;
    }

    Bitmap cargarFondo(Context c) {
        if (!fondo) return null;
        try {
            BitmapFactory.Options op = new BitmapFactory.Options();
            op.inPreferredConfig = Bitmap.Config.RGB_565; // la mitad de memoria, importante en teles
            return BitmapFactory.decodeFile(archivoFondo(c).getPath(), op);
        } catch (Throwable t) { return null; }
    }

    private static int rango(int v, int min, int max) { return Math.max(min, Math.min(max, v)); }

    private static int color(JSONObject o, String k, int def) {
        try { return o.has(k) ? Color.parseColor(o.getString(k)) : def; } catch (Exception e) { return def; }
    }
}
