package app.renewyourtv.launcher;

import android.app.Activity;
import android.app.Dialog;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.graphics.Typeface;
import android.graphics.drawable.ColorDrawable;
import android.graphics.drawable.Drawable;
import android.graphics.drawable.GradientDrawable;
import android.graphics.drawable.StateListDrawable;
import android.net.Uri;
import android.media.tv.TvContract;
import android.media.tv.TvInputInfo;
import android.media.tv.TvInputManager;
import android.os.Build;
import android.os.Bundle;
import android.provider.Settings;
import android.text.TextUtils;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewOutlineProvider;
import android.view.Window;
import android.view.WindowManager;
import android.widget.FrameLayout;
import android.widget.GridLayout;
import android.widget.HorizontalScrollView;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextClock;
import android.widget.TextView;
import android.widget.Toast;

import java.lang.ref.WeakReference;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;

/**
 * Lanzador minimalista para Android TV:
 *  - Fondo degradado rojo -> negro.
 *  - Reloj y fecha arriba a la izquierda.
 *  - Botones "Apps" y "Ajustes" arriba a la derecha.
 *  - Una sola fila de apps favoritas abajo (las eliges tú).
 *  - El resto de apps, dentro del botón "Apps".
 * Mantén pulsado OK sobre una app para añadirla, quitarla o moverla.
 */
public class MainActivity extends Activity {

    private static final String PREFS = "lanzador";
    private static final String KEY_FAVS = "favoritas";
    private static final String KEY_INIT = "iniciado";
    private static final String KEY_ULTIMA = "ultima_entrada";
    // App elegida desde el PC para ver la tele y las entradas, y extra con el que recibe la entrada.
    static final String KEY_APP_TV = "app_tv", KEY_APP_TV_EXTRA = "app_tv_extra";

    // Apps que se añaden a la fila la primera vez, solo si están instaladas.
    private static final String[] FAVS_INICIALES = {
            "com.stremio.one",
            "io.gh.reisxd.tizentube.cobalt",
            "com.amazon.firetv.youtube",
            "com.google.android.youtube.tv",
            "org.xbmc.kodi",
            "com.amazon.amazonvideo.livingroom",
            "com.netflix.ninja",
            "com.mediatek.wwtv.tvcenter"
    };

    private Config cfg = new Config();
    private int cardW = 168, cardH = 95; // dp, proporción 16:9 (banner TV)
    private static WeakReference<MainActivity> actual = new WeakReference<>(null);

    /** La app de PC ha cambiado la configuración: volver a dibujar si está abierto. */
    static void recargar() {
        MainActivity m = actual.get();
        if (m != null && !m.isFinishing()) m.recreate();
    }

    static class App {
        String pkg;
        String label;
        Drawable banner;
        Drawable icon;
    }

    private final Map<String, App> apps = new LinkedHashMap<>();
    private final List<String> favs = new ArrayList<>();

    private LinearLayout row;
    private TextView rowHint;
    private FrameLayout appsPanel;
    private GridLayout grid;
    private TextView btnApps;
    private View topBar, dockView;
    private LinearLayout entradaBox;
    private TextView btnEntrada;
    private FrameLayout inputsPanel;
    private GridLayout inputsGrid;
    private final android.os.Handler handler = new android.os.Handler();
    private TvInputManager.TvInputCallback tvCallback;
    private final Runnable checkInputs = this::updateEntrada;
    private BroadcastReceiver pkgReceiver;

    // ---------------------------------------------------------------- ciclo de vida

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
        actual = new WeakReference<>(this);
        cfg = Config.leer(this);
        cardW = cfg.tarjeta;
        cardH = Math.round(cardW * 9 / 16f);
        setContentView(buildUi());

        pkgReceiver = new BroadcastReceiver() {
            @Override
            public void onReceive(Context c, Intent i) { reload(); }
        };
        IntentFilter f = new IntentFilter();
        f.addAction(Intent.ACTION_PACKAGE_ADDED);
        f.addAction(Intent.ACTION_PACKAGE_REMOVED);
        f.addAction(Intent.ACTION_PACKAGE_CHANGED);
        f.addDataScheme("package");
        registerReceiver(pkgReceiver, f);

        try {
            TvInputManager tim = (TvInputManager) getSystemService(Context.TV_INPUT_SERVICE);
            if (tim != null) {
                tvCallback = new TvInputManager.TvInputCallback() {
                    @Override public void onInputAdded(String id) { updateEntrada(); refrescarEntradas(); }
                    @Override public void onInputRemoved(String id) { updateEntrada(); refrescarEntradas(); }
                    @Override public void onInputStateChanged(String id, int st) { updateEntrada(); refrescarEntradas(); }
                };
                tim.registerCallback(tvCallback, handler);
            }
        } catch (Exception ignored) { }
        // Reintentos tras el arranque
        for (int ms : new int[]{2000, 5000, 10000, 20000, 40000, 60000}) handler.postDelayed(checkInputs, ms);
    }

    @Override
    protected void onResume() {
        super.onResume();
        reload();
        updateEntrada();
    }

    private void updateEntrada() {
        if (entradaBox == null) return;
        if (!cfg.btnEntrada) { entradaBox.setVisibility(View.GONE); return; }
        boolean has = !getTvInputs().isEmpty();
        entradaBox.setVisibility(has ? View.VISIBLE : View.GONE);
        if (has) {
            try { getSharedPreferences(PREFS, MODE_PRIVATE).edit().putBoolean("tiene_entradas", true).apply(); }
            catch (Exception ignored) { }
        } else if (getSharedPreferences(PREFS, MODE_PRIVATE).getBoolean("tiene_entradas", false)) {
            // Ya sabemos que este aparato tiene entradas: no ocultar el botón mientras arrancan.
            entradaBox.setVisibility(View.VISIBLE);
        }
    }

    @Override
    protected void onDestroy() {
        try { unregisterReceiver(pkgReceiver); } catch (Exception ignored) { }
        handler.removeCallbacksAndMessages(null);
        try {
            TvInputManager tim = (TvInputManager) getSystemService(Context.TV_INPUT_SERVICE);
            if (tim != null && tvCallback != null) tim.unregisterCallback(tvCallback);
        } catch (Exception ignored) { }
        super.onDestroy();
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        // Pulsar "Inicio" estando ya en el lanzador cierra el panel abierto.
        hideAppsPanel();
        hideInputsPanel();
    }

    @Override
    public void onBackPressed() {
        // Un lanzador no se cierra con Atrás.
        if (appsPanel.getVisibility() == View.VISIBLE) hideAppsPanel();
        else hideInputsPanel();
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        if (keyCode == KeyEvent.KEYCODE_MENU) {
            View f = getCurrentFocus();
            if (f != null && f.getTag() instanceof String) {
                showOptions((String) f.getTag(), f.getParent() == row);
                return true;
            }
        }
        return super.onKeyDown(keyCode, event);
    }

    // ---------------------------------------------------------------- interfaz

    private View buildUi() {
        FrameLayout root = new FrameLayout(this);
        GradientDrawable.Orientation dir = cfg.direccion.equals("vertical") ? GradientDrawable.Orientation.TOP_BOTTOM
                : cfg.direccion.equals("horizontal") ? GradientDrawable.Orientation.LEFT_RIGHT
                : GradientDrawable.Orientation.TL_BR;
        root.setBackground(new GradientDrawable(dir, new int[]{cfg.c1, cfg.c2, cfg.c3}));
        root.setClipChildren(false);
        Bitmap foto = cfg.cargarFondo(this);
        if (foto != null) {
            ImageView iv = new ImageView(this);
            iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
            iv.setImageBitmap(foto);
            iv.setColorFilter(Color.argb(cfg.oscurecer * 255 / 100, 0, 0, 0));
            root.addView(iv, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        }

        // --- Barra superior
        LinearLayout top = new LinearLayout(this);
        top.setOrientation(LinearLayout.HORIZONTAL);
        top.setGravity(Gravity.CENTER_VERTICAL);
        top.setPadding(dp(48), dp(28), dp(48), 0);
        // Los botones crecen al enfocarlos: que la barra no los recorte.
        top.setClipChildren(false);
        top.setClipToPadding(false);

        TextClock hora = new TextClock(this);
        String fh = cfg.reloj24 ? "HH:mm" : "h:mm";
        hora.setFormat24Hour(fh);
        hora.setFormat12Hour(fh);
        hora.setVisibility(cfg.reloj ? View.VISIBLE : View.GONE);
        hora.setTextColor(Color.WHITE);
        hora.setTextSize(TypedValue.COMPLEX_UNIT_SP, 52);
        hora.setTypeface(Typeface.create("sans-serif-light", Typeface.NORMAL));
        top.addView(hora);

        View sep = new View(this);
        sep.setBackgroundColor(0x80FFFFFF);
        LinearLayout.LayoutParams sepLp = new LinearLayout.LayoutParams(dp(2), dp(36));
        sepLp.setMargins(dp(20), 0, dp(20), 0);
        sep.setVisibility(cfg.reloj && cfg.fecha ? View.VISIBLE : View.GONE);
        top.addView(sep, sepLp);

        TextClock fecha = new TextClock(this);
        String fmt = android.text.format.DateFormat.getBestDateTimePattern(Locale.getDefault(), "EEEEdMMMM");
        fecha.setFormat24Hour(fmt);
        fecha.setFormat12Hour(fmt);
        fecha.setAllCaps(true);
        fecha.setLetterSpacing(0.08f);
        fecha.setTextColor(0xDDFFFFFF);
        fecha.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        fecha.setVisibility(cfg.fecha ? View.VISIBLE : View.GONE);
        top.addView(fecha);

        if (!cfg.titulo.isEmpty()) {
            TextView t = new TextView(this);
            t.setText(cfg.titulo);
            t.setTextColor(Color.WHITE);
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 18);
            t.setSingleLine(true);
            t.setPadding(cfg.reloj || cfg.fecha ? dp(24) : 0, 0, 0, 0);
            top.addView(t);
        }

        View spacer = new View(this);
        top.addView(spacer, new LinearLayout.LayoutParams(0, 1, 1f));

        btnApps = pillButton(getString(R.string.btn_apps));
        btnApps.setOnClickListener(v -> showAppsPanel());
        // Botón "Entrada": se muestra cuando el sistema publica entradas de TV (HDMI, TDT...).
        // Tras encender la tele las entradas tardan unos segundos en aparecer, por eso
        // se vuelve a comprobar en onResume, con reintentos y al recibir avisos del sistema.
        entradaBox = new LinearLayout(this);
        entradaBox.setOrientation(LinearLayout.HORIZONTAL);
        entradaBox.setClipChildren(false);
        btnEntrada = pillButton(getString(R.string.btn_entrada));
        btnEntrada.setOnClickListener(v -> showInputs());
        entradaBox.addView(btnEntrada);
        entradaBox.addView(new View(this), new LinearLayout.LayoutParams(dp(14), 1));
        entradaBox.setVisibility(View.GONE);
        top.addView(entradaBox);
        btnApps.setVisibility(cfg.btnApps ? View.VISIBLE : View.GONE);
        top.addView(btnApps);

        TextView btnAjustes = pillButton(getString(R.string.btn_ajustes));
        LinearLayout.LayoutParams ajLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        ajLp.leftMargin = dp(14);
        btnAjustes.setOnClickListener(v -> safeStart(new Intent(Settings.ACTION_SETTINGS)));
        // Mantener OK en Ajustes: ir a la pantalla de inicio de Amazon durante 1 minuto
        btnAjustes.setOnLongClickListener(v -> {
            Intent amz = getPackageManager().getLaunchIntentForPackage("com.amazon.tv.launcher");
            if (amz == null) return false;
            getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                    .putLong(HomeGuard.KEY_PAUSA, System.currentTimeMillis() + 60_000).apply();
            amz.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            safeStart(amz);
            return true;
        });
        top.addView(btnAjustes, ajLp);

        topBar = top;
        root.addView(top, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP));

        // --- Fila de favoritas (abajo)
        FrameLayout dock = new FrameLayout(this);
        GradientDrawable dockBg = new GradientDrawable();
        dockBg.setColor(Color.argb(cfg.dock * 255 / 100, 0, 0, 0));
        dockBg.setCornerRadius(dp(28));
        dock.setBackground(dockBg);
        dock.setClipChildren(false);
        dock.setPadding(dp(18), dp(14), dp(18), dp(6));

        HorizontalScrollView hs = new HorizontalScrollView(this);
        hs.setHorizontalScrollBarEnabled(false);
        hs.setClipChildren(false);
        hs.setClipToPadding(false);
        hs.setFillViewport(false);

        row = new LinearLayout(this);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setClipChildren(false);
        row.setClipToPadding(false);
        row.setPadding(dp(10), dp(10), dp(10), 0);
        hs.addView(row);
        dock.addView(hs);

        rowHint = new TextView(this);
        rowHint.setText(R.string.fila_vacia);
        rowHint.setTextColor(0xCCFFFFFF);
        rowHint.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        rowHint.setGravity(Gravity.CENTER);
        rowHint.setPadding(dp(24), dp(40), dp(24), dp(40));
        dock.addView(rowHint, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        FrameLayout.LayoutParams dockLp = new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.BOTTOM);
        dockLp.setMargins(dp(40), 0, dp(40), dp(36));
        dockView = dock;
        root.addView(dock, dockLp);

        // --- Panel "Apps" (resto de aplicaciones)
        appsPanel = new FrameLayout(this);
        appsPanel.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{cfg.c2, mezclaNegro(cfg.c2), 0xFF000000}));
        appsPanel.setClickable(true);
        appsPanel.setElevation(dp(40));
        appsPanel.setVisibility(View.GONE);

        LinearLayout panelCol = new LinearLayout(this);
        panelCol.setOrientation(LinearLayout.VERTICAL);
        panelCol.setPadding(dp(56), dp(36), dp(56), 0);

        TextView titulo = new TextView(this);
        titulo.setText(R.string.apps);
        titulo.setTextColor(Color.WHITE);
        titulo.setTextSize(TypedValue.COMPLEX_UNIT_SP, 30);
        panelCol.addView(titulo);

        TextView sub = new TextView(this);
        sub.setText(R.string.apps_ayuda);
        sub.setTextColor(0x99FFFFFF);
        sub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 14);
        sub.setPadding(0, dp(4), 0, dp(12));
        panelCol.addView(sub);

        ScrollView sv = new ScrollView(this);
        sv.setClipChildren(false);
        sv.setClipToPadding(false);
        sv.setPadding(0, dp(10), 0, dp(40));
        grid = new GridLayout(this);
        // Columnas según el ancho real: tarjeta + márgenes + hueco para el zoom al enfocar.
        float wDp = getResources().getDisplayMetrics().widthPixels / getResources().getDisplayMetrics().density;
        int cols = Math.max(2, (int) ((wDp - 2 * 56 - 40) / (cardW + 32)));
        grid.setColumnCount(cols);
        grid.setClipChildren(false);
        grid.setClipToPadding(false);
        grid.setPadding(dp(4), dp(10), dp(4), 0);
        sv.addView(grid);
        LinearLayout.LayoutParams svLp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, 0, 1f);
        svLp.gravity = Gravity.CENTER_HORIZONTAL;
        panelCol.addView(sv, svLp);

        appsPanel.addView(panelCol);
        root.addView(appsPanel, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        // --- Panel "Entradas" (antena, HDMI, AV...)
        inputsPanel = new FrameLayout(this);
        inputsPanel.setBackground(new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{cfg.c2, mezclaNegro(cfg.c2), 0xFF000000}));
        inputsPanel.setClickable(true);
        inputsPanel.setFocusable(false);
        inputsPanel.setElevation(dp(40));
        inputsPanel.setVisibility(View.GONE);

        LinearLayout inCol = new LinearLayout(this);
        inCol.setOrientation(LinearLayout.VERTICAL);
        inCol.setGravity(Gravity.CENTER);
        inCol.setClipChildren(false);

        TextView inTit = new TextView(this);
        inTit.setText(R.string.entradas);
        inTit.setTextColor(Color.WHITE);
        inTit.setTextSize(TypedValue.COMPLEX_UNIT_SP, 32);
        inTit.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        inCol.addView(inTit, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        TextView inSub = new TextView(this);
        inSub.setText(R.string.entradas_ayuda);
        inSub.setTextColor(0x99FFFFFF);
        inSub.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        inSub.setPadding(0, dp(2), 0, dp(14));
        inCol.addView(inSub, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        inputsGrid = new GridLayout(this);
        inputsGrid.setClipChildren(false);
        inputsGrid.setClipToPadding(false);
        inCol.addView(inputsGrid, new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        inputsPanel.addView(inCol, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        root.addView(inputsPanel, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        return root;
    }

    private TextView pillButton(String text) {
        TextView b = new TextView(this);
        b.setText(text);
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        b.setPadding(dp(20), dp(9), dp(20), dp(9));
        b.setFocusable(true);
        b.setClickable(true);

        GradientDrawable normal = new GradientDrawable();
        normal.setCornerRadius(dp(40));
        normal.setColor(0x33000000);
        normal.setStroke(dp(1), 0x99FFFFFF);
        GradientDrawable focused = new GradientDrawable();
        focused.setCornerRadius(dp(40));
        focused.setColor(Color.WHITE);
        StateListDrawable sld = new StateListDrawable();
        sld.addState(new int[]{android.R.attr.state_focused}, focused);
        sld.addState(new int[]{}, normal);
        b.setBackground(sld);
        b.setTextColor(Color.WHITE);
        b.setOnFocusChangeListener((v, has) -> {
            ((TextView) v).setTextColor(has ? Color.BLACK : Color.WHITE);
            v.animate().scaleX(has ? 1.08f : 1f).scaleY(has ? 1.08f : 1f).setDuration(120).start();
        });
        return b;
    }

    private View makeCard(final App a, final boolean inRow) {
        final LinearLayout card = new LinearLayout(this);
        card.setOrientation(LinearLayout.VERTICAL);
        card.setGravity(Gravity.CENTER_HORIZONTAL);
        card.setFocusable(true);
        card.setClickable(true);
        card.setClipChildren(false);
        card.setTag(a.pkg);

        final FrameLayout tile = new FrameLayout(this);
        GradientDrawable tileBg = new GradientDrawable();
        tileBg.setCornerRadius(dp(cfg.radio));
        tileBg.setColor(0xFF262626);
        tile.setBackground(tileBg);
        tile.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
        tile.setClipToOutline(true);

        ImageView iv = new ImageView(this);
        if (a.banner != null) {
            iv.setImageDrawable(a.banner);
            iv.setScaleType(ImageView.ScaleType.CENTER_CROP);
            tile.addView(iv, new FrameLayout.LayoutParams(
                    ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        } else {
            iv.setImageDrawable(a.icon);
            iv.setScaleType(ImageView.ScaleType.FIT_CENTER);
            tile.addView(iv, new FrameLayout.LayoutParams(dp(56), dp(56), Gravity.CENTER));
        }
        card.addView(tile, new LinearLayout.LayoutParams(dp(cardW), dp(cardH)));

        final TextView label = new TextView(this);
        label.setText(a.label);
        label.setTextColor(Color.WHITE);
        label.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        label.setSingleLine(true);
        label.setEllipsize(TextUtils.TruncateAt.END);
        label.setGravity(Gravity.CENTER);
        label.setPadding(0, dp(8), 0, dp(4));
        label.setVisibility(inRow && !cfg.etiquetas ? View.INVISIBLE : View.VISIBLE);
        card.addView(label, new LinearLayout.LayoutParams(dp(cardW), ViewGroup.LayoutParams.WRAP_CONTENT));

        final GradientDrawable ring = new GradientDrawable();
        ring.setCornerRadius(dp(cfg.radio));
        ring.setColor(Color.TRANSPARENT);
        ring.setStroke(dp(3), cfg.borde);

        card.setOnFocusChangeListener((v, has) -> {
            tile.setForeground(has ? ring : null);
            tile.setElevation(has ? dp(10) : 0);
            if (inRow && !cfg.etiquetas) label.setVisibility(has ? View.VISIBLE : View.INVISIBLE);
            v.animate().scaleX(has ? 1.12f : 1f).scaleY(has ? 1.12f : 1f).setDuration(150).start();
        });
        card.setOnClickListener(v -> launch(a.pkg));
        card.setOnLongClickListener(v -> {
            showOptions(a.pkg, inRow);
            return true;
        });
        return card;
    }

    // ---------------------------------------------------------------- datos

    private void reload() {
        loadApps();
        loadFavs();
        renderRow();
        renderGrid();
    }

    private void loadApps() {
        apps.clear();
        PackageManager pm = getPackageManager();
        List<App> list = new ArrayList<>();
        String[] cats = {Intent.CATEGORY_LEANBACK_LAUNCHER, Intent.CATEGORY_LAUNCHER};
        for (String cat : cats) {
            Intent i = new Intent(Intent.ACTION_MAIN).addCategory(cat);
            for (ResolveInfo ri : pm.queryIntentActivities(i, 0)) {
                String p = ri.activityInfo.packageName;
                if (p.equals(getPackageName())) continue;
                boolean dup = false;
                for (App x : list) if (x.pkg.equals(p)) { dup = true; break; }
                if (dup) continue;
                App a = new App();
                a.pkg = p;
                a.label = String.valueOf(ri.loadLabel(pm));
                a.banner = ri.activityInfo.loadBanner(pm);
                a.icon = ri.loadIcon(pm);
                list.add(a);
            }
        }
        Collections.sort(list, (x, y) -> x.label.toLowerCase(Locale.ROOT).compareTo(y.label.toLowerCase(Locale.ROOT)));
        for (App a : list) apps.put(a.pkg, a);
    }

    private void loadFavs() {
        SharedPreferences sp = getSharedPreferences(PREFS, MODE_PRIVATE);
        favs.clear();
        if (!sp.getBoolean(KEY_INIT, false)) {
            for (String p : FAVS_INICIALES) if (apps.containsKey(p)) favs.add(p);
            saveFavs();
            sp.edit().putBoolean(KEY_INIT, true).apply();
            return;
        }
        String s = sp.getString(KEY_FAVS, "");
        if (!s.isEmpty()) favs.addAll(Arrays.asList(s.split(",")));
    }

    private void saveFavs() {
        getSharedPreferences(PREFS, MODE_PRIVATE).edit()
                .putString(KEY_FAVS, TextUtils.join(",", favs)).apply();
    }

    private void renderRow() {
        View focused = getCurrentFocus();
        String focusedPkg = (focused != null && focused.getParent() == row) ? (String) focused.getTag() : null;

        row.removeAllViews();
        View toFocus = null;
        for (String p : favs) {
            App a = apps.get(p);
            if (a == null) continue; // desinstalada: se oculta pero se recuerda
            View c = makeCard(a, true);
            LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                    ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT);
            lp.setMargins(dp(10), 0, dp(10), 0);
            row.addView(c, lp);
            if (p.equals(focusedPkg)) toFocus = c;
        }
        rowHint.setVisibility(row.getChildCount() == 0 ? View.VISIBLE : View.GONE);

        if (appsPanel.getVisibility() != View.VISIBLE && inputsPanel.getVisibility() != View.VISIBLE) {
            if (toFocus == null && row.getChildCount() > 0
                    && (focused == null || focused.getParent() == row)) toFocus = row.getChildAt(0);
            if (toFocus != null) toFocus.requestFocus();
            else if (row.getChildCount() == 0) topBar.requestFocus();
        }
    }

    private void renderGrid() {
        grid.removeAllViews();
        for (App a : apps.values()) {
            if (favs.contains(a.pkg)) continue;
            View c = makeCard(a, false);
            GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
            lp.setMargins(dp(16), dp(14), dp(16), dp(14));
            grid.addView(c, lp);
        }
        if (grid.getChildCount() == 0) {
            TextView t = new TextView(this);
            t.setText(R.string.todas_en_fila);
            t.setTextColor(0xCCFFFFFF);
            t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
            grid.addView(t);
        }
    }

    // ---------------------------------------------------------------- acciones

    private void showAppsPanel() {
        appsPanel.setVisibility(View.VISIBLE);
        topBar.setVisibility(View.INVISIBLE);
        dockView.setVisibility(View.INVISIBLE);
        appsPanel.setAlpha(0f);
        appsPanel.animate().alpha(1f).setDuration(160).start();
        if (grid.getChildCount() > 0) grid.getChildAt(0).requestFocus();
    }

    private void hideAppsPanel() {
        if (appsPanel == null || appsPanel.getVisibility() != View.VISIBLE) return;
        appsPanel.setVisibility(View.GONE);
        topBar.setVisibility(View.VISIBLE);
        dockView.setVisibility(View.VISIBLE);
        btnApps.requestFocus();
    }

    private void showOptions(final String pkg, final boolean inRow) {
        final App a = apps.get(pkg);
        if (a == null) return;
        final Dialog d = new Dialog(this, android.R.style.Theme_Translucent_NoTitleBar);
        LinearLayout panel = new LinearLayout(this);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setPadding(dp(16), dp(18), dp(16), dp(14));
        GradientDrawable bg = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
                new int[]{mezclaNegro(cfg.c1), 0xFF101014});
        bg.setCornerRadius(dp(24));
        bg.setStroke(dp(1), 0x33FFFFFF);
        panel.setBackground(bg);

        // Cabecera: imagen y nombre de la app
        LinearLayout cab = new LinearLayout(this);
        cab.setGravity(Gravity.CENTER_VERTICAL);
        cab.setPadding(dp(6), 0, dp(6), dp(14));
        ImageView foto = new ImageView(this);
        Drawable img = a.banner != null ? a.banner : a.icon;
        // Copia propia: la tarjeta de detrás usa la misma imagen con otro tamaño.
        if (img != null && img.getConstantState() != null) img = img.getConstantState().newDrawable(getResources());
        foto.setImageDrawable(img);
        foto.setScaleType(a.banner != null ? ImageView.ScaleType.CENTER_CROP : ImageView.ScaleType.FIT_CENTER);
        GradientDrawable marco = new GradientDrawable();
        marco.setCornerRadius(dp(10));
        marco.setColor(0x22FFFFFF);
        foto.setBackground(marco);
        foto.setOutlineProvider(ViewOutlineProvider.BACKGROUND);
        foto.setClipToOutline(true);
        cab.addView(foto, new LinearLayout.LayoutParams(dp(a.banner != null ? 92 : 52), dp(52)));
        TextView nombre = new TextView(this);
        nombre.setText(a.label);
        nombre.setTextColor(Color.WHITE);
        nombre.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        nombre.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        nombre.setMaxLines(2);
        nombre.setEllipsize(TextUtils.TruncateAt.END);
        nombre.setPadding(dp(14), 0, 0, 0);
        cab.addView(nombre, new LinearLayout.LayoutParams(0, ViewGroup.LayoutParams.WRAP_CONTENT, 1f));
        panel.addView(cab);

        opcion(panel, R.string.abrir, () -> { d.dismiss(); launch(pkg); });
        if (inRow) {
            // Mover deja el menú abierto para colocarla de una vez.
            opcion(panel, R.string.mover_izq, () -> mover(pkg, -1));
            opcion(panel, R.string.mover_der, () -> mover(pkg, 1));
            opcion(panel, R.string.quitar, () -> { d.dismiss(); favs.remove(pkg); guardarFila(pkg, true); });
        } else {
            opcion(panel, R.string.anadir, () -> {
                d.dismiss();
                if (!favs.contains(pkg)) favs.add(pkg);
                Toast.makeText(this, getString(R.string.anadida, a.label), Toast.LENGTH_SHORT).show();
                guardarFila(pkg, false);
            });
        }
        opcion(panel, R.string.info_app, () -> {
            d.dismiss();
            safeStart(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + pkg)));
        });

        d.setContentView(panel);
        d.setCanceledOnTouchOutside(true);
        Window w = d.getWindow();
        if (w != null) {
            w.setBackgroundDrawable(new ColorDrawable(Color.TRANSPARENT));
            w.setLayout(dp(380), ViewGroup.LayoutParams.WRAP_CONTENT);
            w.setGravity(Gravity.CENTER);
            w.addFlags(WindowManager.LayoutParams.FLAG_DIM_BEHIND);
            w.setDimAmount(0.65f);
        }
        d.show();
        panel.getChildAt(1).requestFocus();
        panel.setAlpha(0f);
        panel.setTranslationY(dp(16));
        panel.animate().alpha(1f).translationY(0).setDuration(160).start();
    }

    /** Fila del menú: símbolo en un círculo y texto. En los textos van separados por dos espacios. */
    private void opcion(LinearLayout panel, int texto, final Runnable accion) {
        String[] t = getString(texto).split("\\s{2,}", 2);
        final LinearLayout f = new LinearLayout(this);
        f.setGravity(Gravity.CENTER_VERTICAL);
        f.setPadding(dp(8), dp(7), dp(14), dp(7));
        f.setFocusable(true);
        f.setClickable(true);
        final GradientDrawable sel = new GradientDrawable(GradientDrawable.Orientation.LEFT_RIGHT,
                new int[]{aclarar(cfg.c1), cfg.c1});
        sel.setCornerRadius(dp(14));
        sel.setStroke(dp(2), cfg.borde);

        TextView ic = new TextView(this);
        ic.setText(t.length > 1 ? t[0] : "•");
        ic.setTextColor(Color.WHITE);
        ic.setTextSize(TypedValue.COMPLEX_UNIT_SP, 15);
        ic.setGravity(Gravity.CENTER);
        ic.setIncludeFontPadding(false);
        GradientDrawable c = new GradientDrawable();
        c.setShape(GradientDrawable.OVAL);
        c.setColor(0x26FFFFFF);
        ic.setBackground(c);
        f.addView(ic, new LinearLayout.LayoutParams(dp(32), dp(32)));

        TextView tx = new TextView(this);
        tx.setText(t[t.length - 1]);
        tx.setTextColor(Color.WHITE);
        tx.setTextSize(TypedValue.COMPLEX_UNIT_SP, 16);
        tx.setPadding(dp(14), 0, 0, 0);
        f.addView(tx);

        f.setOnFocusChangeListener((v, has) -> v.setBackground(has ? sel : null));
        f.setOnClickListener(v -> accion.run());
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT);
        lp.topMargin = dp(4);
        panel.addView(f, lp);
    }

    private void mover(String pkg, int paso) {
        int i = favs.indexOf(pkg), j = i + paso;
        // Las desinstaladas se recuerdan pero no se ven: saltarlas para que el cambio se note.
        while (j >= 0 && j < favs.size() && !apps.containsKey(favs.get(j))) j += paso;
        if (i < 0 || j < 0 || j >= favs.size()) return;
        favs.remove(i);
        favs.add(j, pkg);
        guardarFila(pkg, true);
    }

    private void guardarFila(String pkg, boolean inRow) {
        saveFavs();
        renderRow();
        renderGrid();
        if (inRow) focusRowPkg(pkg);
        else if (appsPanel.getVisibility() == View.VISIBLE && grid.getChildCount() > 0)
            grid.getChildAt(0).requestFocus();
    }

    private void focusRowPkg(String pkg) {
        for (int i = 0; i < row.getChildCount(); i++) {
            View c = row.getChildAt(i);
            if (pkg.equals(c.getTag())) { c.requestFocus(); return; }
        }
        if (row.getChildCount() > 0) row.getChildAt(0).requestFocus();
        else topBar.requestFocus();
    }

    private void launch(String pkg) {
        PackageManager pm = getPackageManager();
        Intent i = pm.getLeanbackLaunchIntentForPackage(pkg);
        if (i == null) i = pm.getLaunchIntentForPackage(pkg);
        if (i == null) {
            Toast.makeText(this, R.string.no_abre_app, Toast.LENGTH_SHORT).show();
            return;
        }
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        safeStart(i);
    }

    // ---------------------------------------------------------------- entradas de TV

    private List<TvInputInfo> getTvInputs() {
        List<TvInputInfo> out = new ArrayList<>();
        try {
            TvInputManager tim = (TvInputManager) getSystemService(Context.TV_INPUT_SERVICE);
            if (tim == null) return out;
            for (TvInputInfo i : tim.getTvInputList()) {
                if (i.isHidden(this)) continue;
                // Solo entradas reales: HDMI/AV (passthrough) o sintonizador del sistema (TDT).
                // Así se descartan "entradas" virtuales de apps como Google Play Películas.
                if (!i.isPassthroughInput()) {
                    String pkg = i.getServiceInfo().packageName;
                    boolean system = (i.getServiceInfo().applicationInfo.flags
                            & android.content.pm.ApplicationInfo.FLAG_SYSTEM) != 0;
                    if (i.getType() != TvInputInfo.TYPE_TUNER || !system || pkg.startsWith("com.google.")) continue;
                }
                if (i.getParentId() != null && i.getType() == TvInputInfo.TYPE_HDMI && i.isPassthroughInput()
                        && hasInput(tim, i.getParentId())) {
                    // dispositivos HDMI-CEC hijos: se muestran junto a su HDMI padre, se omiten
                    continue;
                }
                out.add(i);
            }
            Collections.sort(out, (a, b) -> {
                int ta = order(a), tb = order(b);
                if (ta != tb) return ta - tb;
                return inputName(a).compareToIgnoreCase(inputName(b));
            });
        } catch (Exception ignored) { }
        return out;
    }

    private boolean hasInput(TvInputManager tim, String id) {
        for (TvInputInfo i : tim.getTvInputList()) if (i.getId().equals(id)) return true;
        return false;
    }

    private int order(TvInputInfo i) {
        switch (i.getType()) {
            case TvInputInfo.TYPE_TUNER: return 0;
            case TvInputInfo.TYPE_HDMI: return 1;
            default: return 2;
        }
    }

    private String inputName(TvInputInfo i) {
        CharSequence c = null;
        try { c = i.loadCustomLabel(this); } catch (Exception ignored) { }
        if (c == null || c.length() == 0) c = i.loadLabel(this);
        return c == null ? i.getId() : c.toString();
    }

    /** Sintonizadores a mostrar: los de antena, sin los canales por internet que algunas marcas publican como entrada. */
    private void limpiarSintonizadores(List<TvInputInfo> l) {
        boolean antena = false;
        for (TvInputInfo i : l) if (esAntena(i)) antena = true;
        if (!antena) return;
        for (int k = l.size() - 1; k >= 0; k--)
            if (l.get(k).getType() == TvInputInfo.TYPE_TUNER && !esAntena(l.get(k))) l.remove(k);
        if (appTv() == null) return;
        // La app de TV elegida se encarga de la antena: basta una tarjeta, mejor la digital.
        TvInputInfo buena = null;
        for (TvInputInfo i : l)
            if (i.getType() == TvInputInfo.TYPE_TUNER && (buena == null || (esAnalogica(buena) && !esAnalogica(i)))) buena = i;
        for (int k = l.size() - 1; k >= 0; k--)
            if (l.get(k).getType() == TvInputInfo.TYPE_TUNER && l.get(k) != buena) l.remove(k);
    }

    /** Las entradas físicas de la tele terminan en HW y su número. */
    private static boolean esAntena(TvInputInfo i) {
        return i.getType() == TvInputInfo.TYPE_TUNER && i.getId().matches(".*/HW\\d+");
    }

    private boolean esAnalogica(TvInputInfo i) {
        String n = inputName(i).toLowerCase(Locale.ROOT);
        return n.contains("atv") || n.contains("anal");
    }

    private String nombreVisible(TvInputInfo i) {
        if (!esAntena(i)) return inputName(i);
        if (esAnalogica(i)) return getString(R.string.tv_analogica);
        return getString(R.string.tdt);
    }

    private void showInputs() {
        if (!renderInputs(getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_ULTIMA, null))) {
            Toast.makeText(this, R.string.entradas_cargando, Toast.LENGTH_SHORT).show();
            openTvApp();
            return;
        }
        inputsPanel.setVisibility(View.VISIBLE);
        topBar.setVisibility(View.INVISIBLE);
        dockView.setVisibility(View.INVISIBLE);
        inputsPanel.setAlpha(0f);
        inputsPanel.setTranslationY(dp(24));
        inputsPanel.animate().alpha(1f).translationY(0).setDuration(180).start();
        enfocarEntrada(getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_ULTIMA, null));
    }

    private void hideInputsPanel() {
        if (inputsPanel == null || inputsPanel.getVisibility() != View.VISIBLE) return;
        inputsPanel.setVisibility(View.GONE);
        topBar.setVisibility(View.VISIBLE);
        dockView.setVisibility(View.VISIBLE);
        btnEntrada.requestFocus();
    }

    private void enfocarEntrada(String id) {
        View f = inputsGrid.getChildAt(0);
        for (int k = 0; k < inputsGrid.getChildCount(); k++)
            if (inputsGrid.getChildAt(k).getTag().equals(id)) f = inputsGrid.getChildAt(k);
        if (f != null) f.requestFocus();
    }

    /** Una entrada se ha conectado o apagado con el panel abierto: actualizar sin perder el foco. */
    private void refrescarEntradas() {
        if (inputsPanel == null || inputsPanel.getVisibility() != View.VISIBLE) return;
        View v = getCurrentFocus();
        String id = v != null && v.getParent() == inputsGrid ? (String) v.getTag() : null;
        if (renderInputs(getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_ULTIMA, null))) enfocarEntrada(id);
        else hideInputsPanel();
    }

    /** Dibuja una tarjeta por entrada. Devuelve false si no hay ninguna. */
    private boolean renderInputs(String ultima) {
        List<TvInputInfo> inputs = getTvInputs();
        limpiarSintonizadores(inputs);
        if (inputs.isEmpty()) return false;
        TvInputManager tim = (TvInputManager) getSystemService(Context.TV_INPUT_SERVICE);
        // Nombre del aparato HDMI-CEC conectado a cada entrada
        Map<String, String> cec = new LinkedHashMap<>();
        try {
            for (TvInputInfo i : tim.getTvInputList())
                if (i.getParentId() != null && i.getType() == TvInputInfo.TYPE_HDMI) cec.put(i.getParentId(), inputName(i));
        } catch (Exception ignored) { }

        int n = inputs.size(), cols = n <= 4 ? n : n <= 6 ? 3 : 4;
        float wDp = getResources().getDisplayMetrics().widthPixels / getResources().getDisplayMetrics().density;
        int w = (int) Math.min(230, (wDp - 2 * 56) / cols - 24), h = Math.round(w * 0.62f);
        inputsGrid.removeAllViews();
        inputsGrid.setColumnCount(cols);
        for (TvInputInfo i : inputs) {
            int estado = TvInputManager.INPUT_STATE_CONNECTED;
            if (Build.VERSION.SDK_INT >= 24 && i.isPassthroughInput()) {
                try { estado = tim.getInputState(i.getId()); } catch (Exception ignored) { }
            }
            View c = makeInputCard(i, estado, cec.get(i.getId()), i.getId().equals(ultima), h);
            c.setId(View.generateViewId());
            GridLayout.LayoutParams lp = new GridLayout.LayoutParams();
            lp.width = dp(w);
            lp.height = dp(h);
            lp.setMargins(dp(12), dp(12), dp(12), dp(12));
            inputsGrid.addView(c, lp);
        }
        // Flechas fijas por cuadrícula: el buscador de foco del sistema se confunde con el zoom.
        for (int k = 0; k < n; k++) {
            View c = inputsGrid.getChildAt(k);
            int col = k % cols;
            c.setNextFocusLeftId(inputsGrid.getChildAt(col > 0 ? k - 1 : k).getId());
            c.setNextFocusRightId(inputsGrid.getChildAt(col < cols - 1 && k + 1 < n ? k + 1 : k).getId());
            c.setNextFocusUpId(inputsGrid.getChildAt(k >= cols ? k - cols : k).getId());
            c.setNextFocusDownId(inputsGrid.getChildAt(k + cols < n ? k + cols : (n - 1) / cols > k / cols ? n - 1 : k).getId());
        }
        return true;
    }

    private static int puerto(TvInputInfo i) {
        switch (i.getType()) {
            case TvInputInfo.TYPE_TUNER: return PortDrawable.ANTENA;
            case TvInputInfo.TYPE_HDMI:
            case TvInputInfo.TYPE_DVI:
            case TvInputInfo.TYPE_DISPLAY_PORT: return PortDrawable.HDMI;
            case TvInputInfo.TYPE_COMPOSITE:
            case TvInputInfo.TYPE_SVIDEO: return PortDrawable.AV;
            case TvInputInfo.TYPE_COMPONENT: return PortDrawable.COMPONENTE;
            case TvInputInfo.TYPE_VGA: return PortDrawable.VGA;
            case TvInputInfo.TYPE_SCART: return PortDrawable.SCART;
            default: return PortDrawable.OTRO;
        }
    }

    private GradientDrawable fondoTarjeta(int a, int b, int borde) {
        GradientDrawable g = new GradientDrawable(GradientDrawable.Orientation.TL_BR, new int[]{a, b});
        g.setCornerRadius(dp(20));
        g.setStroke(dp(borde == cfg.borde ? 3 : 1), borde);
        return g;
    }

    private View makeInputCard(final TvInputInfo i, int estado, String aparato, boolean ultima, int h) {
        boolean suelta = estado == TvInputManager.INPUT_STATE_DISCONNECTED;
        boolean reposo = estado == TvInputManager.INPUT_STATE_CONNECTED_STANDBY;
        final FrameLayout card = new FrameLayout(this);
        card.setTag(i.getId());
        card.setFocusable(true);
        card.setClickable(true);
        final GradientDrawable normal = fondoTarjeta(0x30FFFFFF, 0x12FFFFFF, 0x26FFFFFF);
        final GradientDrawable enfocada = fondoTarjeta(aclarar(cfg.c1), cfg.c1, cfg.borde);
        card.setBackground(normal);

        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setPadding(dp(18), dp(14), dp(18), dp(14));
        col.setAlpha(suelta ? 0.55f : 1f);

        ImageView port = new ImageView(this);
        port.setImageDrawable(new PortDrawable(puerto(i)));
        int ph = h * 38 / 100;
        col.addView(port, new LinearLayout.LayoutParams(dp(ph * 200 / 120), dp(ph)));
        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1f));

        TextView t = new TextView(this);
        t.setText(nombreVisible(i));
        t.setTextColor(Color.WHITE);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, 20);
        t.setTypeface(Typeface.create("sans-serif-medium", Typeface.NORMAL));
        t.setSingleLine(true);
        t.setEllipsize(TextUtils.TruncateAt.END);
        col.addView(t);

        String texto;
        int punto = 0x80FFFFFF;
        if (i.getType() == TvInputInfo.TYPE_TUNER) { punto = 0xFF4ADE80; texto = getString(R.string.television); }
        else if (suelta) texto = getString(R.string.sin_conectar);
        else if (reposo && aparato == null) texto = getString(R.string.sin_senal);
        else if (reposo) { punto = 0xFFFACC15; texto = getString(R.string.en_reposo, aparato); }
        else { punto = 0xFF4ADE80; texto = aparato != null ? aparato : getString(R.string.conectado); }

        LinearLayout est = new LinearLayout(this);
        est.setGravity(Gravity.CENTER_VERTICAL);
        View dot = new View(this);
        GradientDrawable dd = new GradientDrawable();
        dd.setShape(GradientDrawable.OVAL);
        dd.setColor(punto);
        dot.setBackground(dd);
        est.addView(dot, new LinearLayout.LayoutParams(dp(8), dp(8)));
        TextView et = new TextView(this);
        et.setText(texto);
        et.setTextColor(0xCCFFFFFF);
        et.setTextSize(TypedValue.COMPLEX_UNIT_SP, 13);
        et.setSingleLine(true);
        et.setEllipsize(TextUtils.TruncateAt.END);
        et.setPadding(dp(7), 0, 0, 0);
        est.addView(et);
        col.addView(est);
        card.addView(col, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));

        if (ultima) {
            TextView badge = new TextView(this);
            badge.setText(R.string.ultima);
            badge.setTextColor(Color.BLACK);
            badge.setTextSize(TypedValue.COMPLEX_UNIT_SP, 10);
            badge.setTypeface(Typeface.DEFAULT_BOLD);
            badge.setPadding(dp(8), dp(3), dp(8), dp(3));
            GradientDrawable bb = new GradientDrawable();
            bb.setCornerRadius(dp(20));
            bb.setColor(0xE6FFFFFF);
            badge.setBackground(bb);
            FrameLayout.LayoutParams blp = new FrameLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT,
                    ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.TOP | Gravity.END);
            blp.setMargins(0, dp(14), dp(14), 0);
            card.addView(badge, blp);
        }

        card.setOnFocusChangeListener((v, has) -> {
            card.setBackground(has ? enfocada : normal);
            v.animate().scaleX(has ? 1.07f : 1f).scaleY(has ? 1.07f : 1f).setDuration(150).start();
        });
        card.setOnClickListener(v -> {
            getSharedPreferences(PREFS, MODE_PRIVATE).edit().putString(KEY_ULTIMA, i.getId()).apply();
            hideInputsPanel();
            switchInput(i);
        });
        return card;
    }

    /** App de TV elegida, o null si no hay o ya no está instalada. */
    private Intent appTv() {
        String p = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_APP_TV, "");
        if (p.isEmpty()) return null;
        Intent t = getPackageManager().getLeanbackLaunchIntentForPackage(p);
        if (t == null) t = getPackageManager().getLaunchIntentForPackage(p);
        return t == null ? null : t.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
    }

    private void switchInput(TvInputInfo i) {
        Intent propia = appTv();
        String extra = getSharedPreferences(PREFS, MODE_PRIVATE).getString(KEY_APP_TV_EXTRA, "");
        if (propia != null && !extra.isEmpty()) {
            try {
                startActivity(propia.putExtra(extra, i.getId()));
                return;
            } catch (Exception ignored) { }
        }
        Uri uri = i.isPassthroughInput()
                ? TvContract.buildChannelUriForPassthroughInput(i.getId())
                : TvContract.buildChannelsUriForInput(i.getId());
        Intent intent = new Intent(Intent.ACTION_VIEW, uri);
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
        try {
            startActivity(intent);
            return;
        } catch (Exception ignored) { }
        openTvApp();
    }

    private void openTvApp() {
        Intent propia = appTv();
        if (propia != null) { safeStart(propia); return; }
        for (String p : new String[]{"com.mediatek.wwtv.tvcenter", "com.xiaomi.mitv.tvplayer", "com.mitv.tvplayer",
                "com.google.android.tv", "com.droidlogic.tvsource", "com.mediatek.wwtv.tvcenter"}) {
            Intent li = getPackageManager().getLeanbackLaunchIntentForPackage(p);
            if (li == null) li = getPackageManager().getLaunchIntentForPackage(p);
            if (li != null) { li.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK); safeStart(li); return; }
        }
        Toast.makeText(this, R.string.no_abre_tv, Toast.LENGTH_SHORT).show();
    }

    private void safeStart(Intent i) {
        try {
            startActivity(i);
        } catch (Exception e) {
            Toast.makeText(this, R.string.no_abre, Toast.LENGTH_SHORT).show();
        }
    }

    private static int aclarar(int c) {
        return Color.rgb((Color.red(c) * 7 + 255 * 3) / 10, (Color.green(c) * 7 + 255 * 3) / 10, (Color.blue(c) * 7 + 255 * 3) / 10);
    }

    private static int mezclaNegro(int c) {
        return Color.rgb(Color.red(c) * 3 / 10, Color.green(c) * 3 / 10, Color.blue(c) * 3 / 10);
    }

    private int dp(int v) {
        return Math.round(v * getResources().getDisplayMetrics().density);
    }
}
