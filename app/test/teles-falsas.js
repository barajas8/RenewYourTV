'use strict';
const sis = (o) => Object.fromEntries(o.map((p) => [p, { sis: true }]));
const mias = () => ({ 'com.stremio.one': { n: 'Stremio' }, 'org.xbmc.kodi': { n: 'Kodi' }, 'com.netflix.ninja': { n: 'Netflix' }, 'io.gh.reisxd.tizentube.cobalt': { n: 'TizenTube' } });
const props = (s, b, m) => ({ 'ro.serialno': s, 'ro.product.brand': b, 'ro.product.model': m, 'ro.build.version.release': '9', 'ro.build.version.sdk': '28', 'ro.build.version.name': 'Fire OS 7.7.1.2' });
module.exports = (nombreRaro = '<img src=x onerror=alert(1)>') => ({
  '10.0.0.11:5555': { props: props('XIAOMI1', 'Xiaomi', 'MiTV-MSSP2'), libre: 2900000, set: { device_name: 'Tele del salón', animator_duration_scale: '1.0', screen_off_timeout: '600000', enabled_accessibility_services: 'otra.app/.Servicio' },
    archivos: { '/sdcard/Download/peli vieja.mkv': 5000, "/sdcard/Download/it's.apk": 700 },
    apps: { ...mias(), 'app.renewyourtv.launcher': { v: '2.0' }, ...sis(['com.google.android.leanbacklauncher', 'com.miui.tv.analytics', 'com.xiaomi.statistic', 'com.google.android.marvin.talkback', 'com.android.systemui', 'com.mediatek.tvinput', 'com.marca.tv.telemetry']) } },
  '10.0.0.12:5555': { props: props('MIBOX1', 'Xiaomi', 'MIBOX4'), libre: 1100000, set: { device_name: nombreRaro, animator_duration_scale: '0.5' }, archivos: {},
    apps: { ...mias(), ...sis(['com.google.android.tvlauncher', 'tv.alphonso.alphonso_eula', 'com.google.android.play.games']) } },
  '10.0.0.10:5555': { fire: true, props: props('FIRE1', 'Amazon', 'AFTSS'), libre: 2600000, set: { device_name: 'Fire TV', enabled_accessibility_services: 'otra.app/.Servicio' }, archivos: {},
    apps: { ...mias(), ...sis(['com.amazon.tv.launcher', 'com.amazon.tv.acr', 'com.amazon.ftvads.deeplinking']) } },
  '10.0.0.13:5555': { sinPermiso: true, props: {}, set: {}, archivos: {}, apps: {} },
});
