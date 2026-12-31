package app.renewyourtv.launcher;

import android.graphics.Canvas;
import android.graphics.Color;
import android.graphics.ColorFilter;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.drawable.Drawable;

/** Dibujo vectorial de cada tipo de puerto (antena TDT, HDMI, AV, VGA...). */
public class PortDrawable extends Drawable {

    public static final int ANTENA = 0, HDMI = 1, AV = 2, VGA = 3, COMPONENTE = 4, SCART = 5, OTRO = 6;

    private final int tipo;
    private final Paint p = new Paint(Paint.ANTI_ALIAS_FLAG);

    public PortDrawable(int tipo) { this.tipo = tipo; }

    @Override
    public void draw(Canvas c) {
        Rect b = getBounds();
        // Lienzo lógico de 200x120 centrado y escalado dentro de los límites
        float s = Math.min(b.width() / 200f, b.height() / 120f);
        c.save();
        c.translate(b.left + (b.width() - 200 * s) / 2f, b.top + (b.height() - 120 * s) / 2f);
        c.scale(s, s);
        switch (tipo) {
            case ANTENA: antena(c); break;
            case HDMI: hdmi(c); break;
            case AV: av(c, new int[]{0xFFFFD21F, 0xFFF2F2F2, 0xFFE8262B}); break;
            case COMPONENTE: av(c, new int[]{0xFF2ECC40, 0xFF2F80ED, 0xFFE8262B}); break;
            case VGA: vga(c); break;
            case SCART: scart(c); break;
            default: otro(c); break;
        }
        c.restore();
    }

    private void fill(int color) { p.setStyle(Paint.Style.FILL); p.setColor(color); }

    private void stroke(int color, float w) {
        p.setStyle(Paint.Style.STROKE); p.setColor(color); p.setStrokeWidth(w);
        p.setStrokeCap(Paint.Cap.ROUND); p.setStrokeJoin(Paint.Join.ROUND);
    }

    // Torre de emisión con ondas
    private void antena(Canvas c) {
        float cx = 100, top = 30;
        stroke(Color.WHITE, 7);
        c.drawLine(cx, top, cx - 26, 112, p);
        c.drawLine(cx, top, cx + 26, 112, p);
        c.drawLine(cx - 15, 80, cx + 15, 80, p);
        c.drawLine(cx - 8, 56, cx + 8, 56, p);
        c.drawLine(cx - 15, 80, cx + 8, 56, p);
        c.drawLine(cx + 15, 80, cx - 20, 98, p);
        fill(Color.WHITE);
        c.drawCircle(cx, top, 9, p);
        for (int k = 1; k <= 3; k++) {
            float r = 16 + k * 15;
            stroke(Color.argb(255 - k * 55, 255, 255, 255), 6);
            RectF o = new RectF(cx - r, top - r, cx + r, top + r);
            c.drawArc(o, 145, 70, false, p);
            c.drawArc(o, -35, 70, false, p);
        }
    }

    // Conector HDMI (trapecio con esquinas inferiores achaflanadas)
    private void hdmi(Canvas c) {
        Path out = new Path();
        out.moveTo(22, 30); out.lineTo(178, 30); out.lineTo(178, 62);
        out.lineTo(158, 92); out.lineTo(42, 92); out.lineTo(22, 62); out.close();
        fill(Color.WHITE);
        c.drawPath(out, p);
        Path in = new Path();
        in.moveTo(36, 42); in.lineTo(164, 42); in.lineTo(164, 59);
        in.lineTo(150, 80); in.lineTo(50, 80); in.lineTo(36, 59); in.close();
        fill(0xFF1B1B22);
        c.drawPath(in, p);
        fill(0xFFE9C46A);
        for (int k = 0; k < 10; k++) c.drawRoundRect(new RectF(52 + k * 10, 48, 58 + k * 10, 58), 2, 2, p);
        for (int k = 0; k < 9; k++) c.drawRoundRect(new RectF(57 + k * 10, 62, 63 + k * 10, 71), 2, 2, p);
    }

    // Tres conectores RCA
    private void av(Canvas c, int[] col) {
        for (int k = 0; k < 3; k++) {
            float cx = 50 + k * 50, cy = 62;
            fill(0x33000000); c.drawCircle(cx + 2, cy + 4, 23, p);
            fill(col[k]); c.drawCircle(cx, cy, 22, p);
            fill(0xFFDADADA); c.drawCircle(cx, cy, 12, p);
            fill(0xFF1B1B22); c.drawCircle(cx, cy, 5, p);
        }
    }

    // D-sub de 15 pines con tornillos
    private void vga(Canvas c) {
        fill(Color.WHITE);
        c.drawCircle(18, 60, 11, p);
        c.drawCircle(182, 60, 11, p);
        fill(0xFF1B1B22);
        c.drawCircle(18, 60, 4, p);
        c.drawCircle(182, 60, 4, p);
        Path out = new Path();
        out.moveTo(36, 28); out.lineTo(164, 28); out.lineTo(150, 94); out.lineTo(50, 94); out.close();
        fill(Color.WHITE);
        c.drawPath(out, p);
        Path in = new Path();
        in.moveTo(46, 36); in.lineTo(154, 36); in.lineTo(143, 86); in.lineTo(57, 86); in.close();
        fill(0xFF1B1B22);
        c.drawPath(in, p);
        fill(0xFF8FD3FF);
        for (int k = 0; k < 5; k++) c.drawCircle(68 + k * 16, 48, 4.2f, p);
        for (int k = 0; k < 5; k++) c.drawCircle(70 + k * 15, 61, 4.2f, p);
        for (int k = 0; k < 5; k++) c.drawCircle(72 + k * 14, 74, 4.2f, p);
    }

    private void scart(Canvas c) {
        Path out = new Path();
        out.moveTo(20, 34); out.lineTo(180, 34); out.lineTo(180, 86); out.lineTo(36, 86); out.lineTo(20, 70); out.close();
        fill(Color.WHITE);
        c.drawPath(out, p);
        fill(0xFF1B1B22);
        for (int k = 0; k < 10; k++) c.drawRect(44 + k * 13, 46, 51 + k * 13, 56, p);
        for (int k = 0; k < 10; k++) c.drawRect(38 + k * 13, 64, 45 + k * 13, 74, p);
    }

    private void otro(Canvas c) {
        fill(Color.WHITE);
        c.drawRoundRect(new RectF(60, 30, 140, 90), 14, 14, p);
        fill(0xFF1B1B22);
        c.drawRoundRect(new RectF(74, 46, 126, 74), 6, 6, p);
    }

    @Override public void setAlpha(int a) { p.setAlpha(a); }
    @Override public void setColorFilter(ColorFilter cf) { p.setColorFilter(cf); }
    @Override public int getOpacity() { return PixelFormat.TRANSLUCENT; }
}
