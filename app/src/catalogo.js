'use strict';
const { L } = require('./idioma');
// Apps prescindibles. Probadas en Mi Box, Xiaomi TV y teles de Amazon.
// segura: se marca sola al analizar. opcional: hay quien la usa, así que se deja a tu elección.
const PRESCINDIBLES = {
  'com.google.android.tvrecommendations': ['Recomendaciones de Android TV', 'Filas de contenido sugerido', 'segura'],
  'com.google.android.leanbacklauncher.recommendations': ['Recomendaciones del lanzador', 'Sugerencias del inicio antiguo', 'segura'],
  'com.google.android.feedback': ['Comentarios de Google', 'Envío de informes a Google', 'segura'],
  'com.google.android.tv.bugreportsender': ['Informes de errores', 'Envía informes de fallos', 'segura'],
  'com.google.android.tvtutorials': ['Tutoriales de Android TV', 'Guías de primer uso', 'segura'],
  'com.miui.tv.analytics': ['Analítica de Xiaomi', 'Rastreo de uso', 'segura'],
  'com.xiaomi.statistic': ['Estadísticas de Xiaomi', 'Rastreo de uso', 'segura'],
  'tv.alphonso.alphonso_eula': ['Alphonso', 'Reconoce lo que ves para publicidad', 'segura'],
  'com.mitv.tvhome.michannel': ['Mi Channel', 'Contenido promocionado de Xiaomi', 'segura'],
  'com.mitv.tvhome.atv': ['PatchWall', 'Inicio alternativo de Xiaomi', 'segura'],
  'com.amazon.tv.acr': ['ACR de Amazon', 'Reconoce lo que ves para publicidad', 'segura'],
  'com.amazon.device.crashmanager': ['Informes de fallos de Amazon', 'Envía informes de fallos', 'segura'],
  'com.amazon.tv.fw.metrics': ['Métricas de Amazon', 'Rastreo de uso', 'segura'],
  'com.amazon.wirelessmetrics.service': ['Métricas inalámbricas', 'Rastreo de red', 'segura'],
  'com.amazon.kso.blackbird': ['Blackbird', 'Servicio promocional de Amazon', 'segura'],
  'com.amazon.ftvads.deeplinking': ['Anuncios de Amazon', 'Publicidad en el inicio', 'segura'],
  'com.amazon.sneakpeek': ['Sneak Peek', 'Avances promocionales', 'segura'],
  'com.amazon.shoptv.client': ['Compras de Amazon', 'Tienda en la tele', 'segura'],
  'com.amazon.shoptv.firetv.client': ['Compras en la tele', 'Tienda en la tele', 'segura'],
  'com.amazon.storm.lightning.tutorial': ['Tutorial de inicio', 'Guía de primer uso', 'segura'],
  'com.amazon.tmm.tutorial': ['Tutorial de Amazon', 'Guía de primer uso', 'segura'],
  'com.amazon.tv.releasenotes': ['Novedades del sistema', 'Notas de versión', 'segura'],
  'fusion.android.tv.demo': ['Demostración de tienda', 'Vídeos para el escaparate', 'segura'],
  'com.vestel.vestelreporter': ['Informes de Vestel', 'Envía informes de uso', 'segura'],
  'com.google.android.katniss': ['Asistente y búsqueda por voz', 'Si la desactivas, el botón del micrófono deja de funcionar', 'opcional'],
  'com.google.android.apps.mediashell': ['Chromecast integrado', 'Si lo desactivas, no podrás enviar vídeo desde el móvil', 'opcional'],
  'com.google.android.play.games': ['Google Play Juegos', 'Juegos y logros', 'opcional'],
  'com.google.android.videos': ['Google TV / Play Películas', 'Compras y alquileres de Google', 'opcional'],
  'com.google.android.music': ['Google Play Música', 'Servicio ya cerrado', 'opcional'],
  'com.google.android.youtube.tvmusic': ['YouTube Music', 'Música', 'opcional'],
  'com.google.android.youtube.tv': ['YouTube oficial', 'Solo si usas otra app de YouTube', 'opcional'],
  'com.google.android.marvin.talkback': ['TalkBack', 'Lector de pantalla: accesibilidad', 'opcional'],
  'com.google.android.backdrop': ['Modo ambiente', 'Salvapantallas con fotos', 'opcional'],
  'com.xiaomi.mimusic2': ['Mi Music', 'Reproductor de Xiaomi', 'opcional'],
  'com.mitv.gallery': ['Galería de Xiaomi', 'Visor de fotos', 'opcional'],
  'com.amazon.bueller.photos': ['Amazon Photos', 'Fotos', 'opcional'],
  'com.amazon.bueller.music': ['Amazon Music', 'Música', 'opcional'],
  'com.amazon.minitv.android.app': ['Amazon miniTV', 'Vídeo gratuito con anuncios', 'opcional'],
  'com.amazon.gamehub': ['Juegos de Amazon', 'Centro de juegos', 'opcional'],
};

const NOMBRES = {
  'com.stremio.one': 'Stremio', 'io.gh.reisxd.tizentube.cobalt': 'TizenTube', 'com.amazon.firetv.youtube': 'YouTube',
  'org.xbmc.kodi': 'Kodi', 'com.amazon.amazonvideo.livingroom': 'Prime Video', 'com.netflix.ninja': 'Netflix',
  'com.mediatek.wwtv.tvcenter': 'TV en directo', 'com.disney.disneyplus': 'Disney+', 'com.spotify.tv.android': 'Spotify',
  'com.plexapp.android': 'Plex', 'com.wbd.stream': 'Max', 'com.google.android.tvlauncher': 'Inicio de Android TV',
  'com.google.android.apps.tv.launcherx': 'Inicio de Google TV', 'com.google.android.leanbacklauncher': 'Inicio antiguo de Android TV',
  'com.amazon.tv.launcher': 'Inicio de Amazon', 'com.android.vending': 'Google Play Store', 'org.videolan.vlc': 'VLC',
  'app.renewyourtv.launcher': 'RenewYourTV Launcher', 'com.android.tv.settings': 'Ajustes', 'com.google.android.gms': 'Servicios de Google Play',
  'com.spocky.projengmenu': 'Projectivy Launcher', 'com.wolf.google.lm': 'Wolf Launcher', 'com.esaba.downloader': 'Downloader',
};

const LANZADORES_DE_SERIE = ['com.google.android.tvlauncher', 'com.google.android.leanbacklauncher', 'com.google.android.apps.tv.launcherx'];

// Apps de TV de fábrica: solo se desactivan al instalar otra que las sustituya.
const APPS_TV = ['com.mediatek.wwtv.tvcenter', 'com.xiaomi.mitv.tvplayer', 'com.mitv.tvplayer', 'com.droidlogic.tvsource', 'com.google.android.tv'];

// Desactivar esto puede dejar la tele inservible o sin forma de recuperarla.
const PROTEGIDAS = [
  /^android$/, /^com\.android\.(systemui|settings|shell|bluetooth|phone|packageinstaller|permissioncontroller|se|keychain|certinstaller|location|server|providers|tv\.settings|networkstack|externalstorage|inputmethod)/,
  /^com\.google\.android\.(gms|gsf|packageinstaller|permissioncontroller|ext\.|webview|networkstack|inputmethod|tungsten|modulemetadata|providers)/,
  /^com\.amazon\.(tv\.launcher|firehomestarter|tv\.settings|device\.software|device\.settings|imp|dcp|identity|tv\.ime|tv\.keypolicymanager|tv\.devicecontrol|connectivity)/,
  /^com\.(mediatek|droidlogic|realtek|amlogic|mstar)\./, /^mitv\.service$/, /overlay/, /webview/, /^com\.netflix\.partner/,
  // Entradas HDMI, sintonizador, mando, actualizaciones y configuración de cualquier marca.
  /(tvinput|tv\.input|inputservice|hdmi|cec|tuner|remote(control|service)|bluetooth|\.ota|updater|systemupdate|setupwizard|\.wifi)/i, /^app\.renewyourtv\.launcher$/,
];

// Nombres típicos de rastreo o demostración en cualquier marca. Nunca se marcan solas.
const SOSPECHOSA = /(^|[._])(analytics?|telemetry|metrics?|statistics?|bugreport(sender)?|crash(manager|report(er)?)|acr|retaildemo|demomode|adservice|advertising|samba|alphonso)([._]|$)/i;
const sospechosa = (p) => SOSPECHOSA.test(p) && !protegida(p);

const PAQUETE = /^[A-Za-z][\w]*(\.[\w]+)+$|^android$/;
const protegida = (p) => PROTEGIDAS.some((r) => r.test(p));

function nombre(p) {
  if (NOMBRES[p]) return L(NOMBRES[p]);
  if (PRESCINDIBLES[p]) return L(PRESCINDIBLES[p][0]);
  const partes = p.split('.').filter((x) => !/^(com|org|net|tv|io|es|android|google|app|apps|amazon|xiaomi|mitv)$/.test(x));
  const n = (partes.length ? partes : p.split('.')).slice(-2).join(' ').replace(/_/g, ' ');
  return n.charAt(0).toUpperCase() + n.slice(1);
}

module.exports = { PRESCINDIBLES, NOMBRES, LANZADORES_DE_SERIE, APPS_TV, PAQUETE, protegida, sospechosa, nombre };
