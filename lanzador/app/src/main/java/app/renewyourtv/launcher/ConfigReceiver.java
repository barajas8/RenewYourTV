package app.renewyourtv.launcher;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Canvas;
import android.graphics.drawable.Drawable;
import android.text.TextUtils;
import android.util.Base64;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.File;
import java.io.FileInputStream;
import java.io.FileOutputStream;
import java.io.InputStream;
import java.io.OutputStream;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/**
 * Órdenes de la app de PC (por ADB). En el manifiesto exige el permiso DUMP, que solo tienen
 * ADB y el sistema: ninguna otra app instalada puede cambiar el lanzador.
 * Recibe "datos" (JSON en base64) y responde con JSON en base64.
 */
public class ConfigReceiver extends BroadcastReceiver {

    @Override
    public void onReceive(Context c, Intent in) {
        JSONObject out = new JSONObject();
        try {
            String datos = in.getStringExtra("datos");
            JSONObject d = datos == null ? new JSONObject()
                    : new JSONObject(new String(Base64.decode(datos, Base64.DEFAULT), "UTF-8"));
            SharedPreferences sp = c.getSharedPreferences(HomeGuard.PREFS, Context.MODE_PRIVATE);
            String orden = String.valueOf(in.getStringExtra("orden"));
            switch (orden) {
                case "leer":
                    break;
                case "guardar":
                    guardar(c, sp, d);
                    MainActivity.recargar();
                    break;
                case "apptv": // app que abre el botón Entrada; vacío = la de la tele
                    String p = d.optString("pkg"), x = d.optString("extra");
                    if (!p.matches("[\\w.]*") || !x.matches("[\\w.]{0,60}")) throw new IllegalArgumentException("app de TV");
                    sp.edit().putString(MainActivity.KEY_APP_TV, p).putString(MainActivity.KEY_APP_TV_EXTRA, x).commit();
                    MainActivity.recargar();
                    break;
                case "apps":
                    out.put("apps", apps(c));
                    break;
                case "imagenes":
                    out.put("imagenes", imagenes(c, d.getJSONArray("pkgs")));
                    break;
                default:
                    throw new IllegalArgumentException("Orden desconocida: " + orden);
            }
            if (orden.equals("leer") || orden.equals("guardar")) {
                out.put("config", new JSONObject(sp.getString(Config.KEY, "{}")));
                out.put("appTv", new JSONObject().put("pkg", sp.getString(MainActivity.KEY_APP_TV, ""))
                        .put("extra", sp.getString(MainActivity.KEY_APP_TV_EXTRA, "")));
                out.put("favoritas", new JSONArray(lista(sp.getString("favoritas", ""))));
            }
            out.put("ok", true);
        } catch (Throwable t) {
            try { out.put("ok", false); out.put("error", String.valueOf(t.getMessage())); } catch (Exception ignored) { }
        }
        if (isOrderedBroadcast()) {
            setResultCode(1);
            setResultData(Base64.encodeToString(out.toString().getBytes(), Base64.NO_WRAP));
        }
    }

    private void guardar(Context c, SharedPreferences sp, JSONObject d) throws Exception {
        SharedPreferences.Editor e = sp.edit();
        if (d.has("rutaFondo")) copiar(new File(d.getString("rutaFondo")), Config.archivoFondo(c));
        if (d.has("config")) {
            JSONObject k = d.getJSONObject("config");
            Config.de(k); // valida
            e.putString(Config.KEY, k.toString());
        }
        if (d.has("favoritas")) {
            JSONArray a = d.getJSONArray("favoritas");
            List<String> f = new ArrayList<>();
            for (int i = 0; i < a.length(); i++) f.add(a.getString(i));
            e.putString("favoritas", TextUtils.join(",", f)).putBoolean("iniciado", true);
        }
        e.commit();
    }

    private static List<String> lista(String s) {
        List<String> l = new ArrayList<>();
        for (String p : s.split(",")) if (!p.isEmpty()) l.add(p);
        return l;
    }

    private static void copiar(File de, File a) throws Exception {
        File tmp = new File(a.getPath() + ".tmp");
        try (InputStream i = new FileInputStream(de); OutputStream o = new FileOutputStream(tmp)) {
            byte[] b = new byte[65536];
            int n;
            while ((n = i.read(b)) > 0) o.write(b, 0, n);
        }
        if (!tmp.renameTo(a)) throw new Exception("No se pudo guardar el fondo");
    }

    private JSONArray apps(Context c) throws Exception {
        PackageManager pm = c.getPackageManager();
        JSONArray r = new JSONArray();
        Set<String> vistos = new HashSet<>();
        for (String cat : new String[]{Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER}) {
            for (ResolveInfo ri : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(cat), 0)) {
                String p = ri.activityInfo.packageName;
                if (p.equals(c.getPackageName()) || !vistos.add(p)) continue;
                r.put(new JSONObject().put("pkg", p).put("nombre", String.valueOf(ri.loadLabel(pm))));
            }
        }
        return r;
    }

    private JSONObject imagenes(Context c, JSONArray pkgs) throws Exception {
        PackageManager pm = c.getPackageManager();
        JSONObject r = new JSONObject();
        for (int i = 0; i < pkgs.length() && i < 12; i++) { // respuesta limitada por Binder
            String p = pkgs.getString(i);
            try {
                Intent li = pm.getLeanbackLaunchIntentForPackage(p);
                if (li == null) li = pm.getLaunchIntentForPackage(p);
                Drawable d = li == null ? null : pm.getActivityBanner(li);
                boolean banner = d != null;
                if (!banner) d = pm.getApplicationIcon(p);
                int w = banner ? 240 : 96, h = banner ? 135 : 96;
                Bitmap b = Bitmap.createBitmap(w, h, Bitmap.Config.ARGB_8888);
                d = d.getConstantState() == null ? d : d.getConstantState().newDrawable().mutate();
                d.setBounds(0, 0, w, h);
                d.draw(new Canvas(b));
                ByteArrayOutputStream o = new ByteArrayOutputStream();
                b.compress(banner ? Bitmap.CompressFormat.JPEG : Bitmap.CompressFormat.PNG, 80, o);
                r.put(p, new JSONObject().put("banner", banner)
                        .put("datos", Base64.encodeToString(o.toByteArray(), Base64.NO_WRAP)));
            } catch (Exception ignored) { }
        }
        return r;
    }
}
