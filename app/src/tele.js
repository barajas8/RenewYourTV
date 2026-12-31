'use strict';
// Todo lo que se puede hacer con una tele. "s" es la dirección ADB (ip:puerto).
const fs = require('fs');
const path = require('path');
const { adb, shell, comillas } = require('./adb');
const C = require('./catalogo');
const datos = require('./datos');
const { L } = require('./idioma');
const { anterior } = require('./novedad');

const LANZADOR = 'app.renewyourtv.launcher';
const VERSION_LANZADOR = '2.9'; // la de recursos/RenewYourTVLauncher.apk; una prueba comprueba que coinciden
const INICIO = `${LANZADOR}/.MainActivity`;
const GUARDIA = `${LANZADOR}/${LANZADOR}.HomeGuard`;

function exigirPaquete(p) { if (!C.PAQUETE.test(p)) throw new Error(L('Nombre de app no válido: {0}', p)); return p; }

// ------------------------------------------------------------------ lectura (funciones puras, con pruebas)

function secciones(txt) {
  const r = {};
  let k = null;
  for (const l of txt.split('\n')) {
    const m = l.match(/^@@(\w+)$/);
    if (m) { k = m[1]; r[k] = []; } else if (k) r[k].push(l);
  }
  for (const x in r) r[x] = r[x].join('\n').trim();
  return r;
}

function leerDf(txt) { // df -k
  const l = (txt || '').split('\n').filter((x) => /\d+%/.test(x)).pop();
  const m = l && l.match(/(\d+)\s+(\d+)\s+(\d+)\s+\d+%/);
  return m ? { total: m[1] * 1024, usado: m[2] * 1024, libre: m[3] * 1024 } : null;
}

function leerMemoria(txt) {
  const v = (k) => { const m = (txt || '').match(new RegExp(`${k}:\\s+(\\d+)`)); return m ? m[1] * 1024 : 0; };
  return v('MemTotal') ? { total: v('MemTotal'), libre: v('MemAvailable') || v('MemFree') } : null;
}

const leerPaquetes = (txt) => (txt || '').split('\n').map((l) => l.trim()).filter((l) => l.startsWith('package:')).map((l) => l.slice(8));

function leerTamanos(txt) { // dumpsys diskstats
  const lista = (k) => { const m = (txt || '').match(new RegExp(`^${k}: (\\[.*\\])$`, 'm')); try { return m ? JSON.parse(m[1]) : []; } catch { return []; } };
  const p = lista('Package Names'), a = lista('App Sizes'), dt = lista('App Data Sizes'), c = lista('Cache Sizes');
  return Object.fromEntries(p.map((n, i) => [n, { app: a[i] || 0, datos: dt[i] || 0, cache: c[i] || 0 }]));
}

const ultimaLinea = (t) => (t || '').split('\n').map((x) => x.trim()).filter(Boolean).pop() || '';

function leerRespuesta(txt) {
  const m = txt.match(/result=(-?\d+)(?:, data="([^"]*)")?/);
  if (!m || !m[2]) return null;
  try { return JSON.parse(Buffer.from(m[2], 'base64').toString('utf8')); } catch { return null; }
}

function textoParaInput(t) {
  if (/[^\x20-\x7e]/.test(t)) throw new Error(L('Por ADB solo se pueden escribir letras sin tilde, números y símbolos básicos'));
  return comillas(t.replace(/%s/g, '% s').replace(/ /g, '%s'));
}

// ------------------------------------------------------------------ conexión e información

async function conectar(direccion) {
  const r = await adb(['connect', direccion], { timeout: 12000 });
  return estado(direccion, r.out);
}

async function estado(s, respaldo = '') {
  const r = await adb(['-s', s, 'get-state'], { timeout: 8000 });
  if (r.out.trim() === 'device') return 'lista';
  if (/unauthorized|authenticat/i.test(r.err + respaldo)) return 'sin-autorizar';
  return 'desconectada';
}

const HOME = 'cmd package resolve-activity --brief -a android.intent.action.MAIN -c android.intent.category.HOME';

async function info(s) {
  const props = ['ro.serialno', 'ro.product.brand', 'ro.product.model', 'ro.build.version.release', 'ro.build.version.sdk'];
  const t = secciones(await shell(s, [
    ...props.map((p) => `echo @@${p.replace(/\W/g, '_')}; getprop ${p}`),
    'echo @@nombre; settings get global device_name', 'echo @@df; df -k /data', 'echo @@mem; cat /proc/meminfo',
    `echo @@home; ${HOME}`, `echo @@rojo; dumpsys package ${LANZADOR} | grep -m1 versionName`,
    'echo @@pantalla; dumpsys power | grep -m1 mWakefulness=', 'echo @@uptime; cat /proc/uptime',
    'echo @@acc; settings get secure enabled_accessibility_services',
  ].join('; '), { timeout: 20000 }));
  const marca = t.ro_product_brand || '';
  const inicio = ultimaLinea(t.home).split('/')[0];
  const amazon = /amazon/i.test(marca);
  const guardia = (t.acc || '').includes('HomeGuard') && (t.acc || '').includes(LANZADOR);
  return {
    id: t.ro_serialno || s, marca, modelo: t.ro_product_model || '?', android: t.ro_build_version_release || '?',
    sdk: Number(t.ro_build_version_sdk) || 0, amazon,
    nombre: t.nombre && t.nombre !== 'null' && !/fire ?tv/i.test(t.nombre) ? t.nombre : `${marca} ${t.ro_product_model || ''}`.trim(),
    disco: leerDf(t.df), memoria: leerMemoria(t.mem), encendida: !/Asleep|Dozing/.test(t.pantalla || ''),
    horas: Math.floor((parseFloat(t.uptime) || 0) / 3600),
    lanzador: { version: ((t.rojo || '').match(/versionName=(\S+)/) || [])[1] || null, inicio, guardia, activo: inicio === LANZADOR || (amazon && guardia) },
    lanzadorAlDia: !!t.rojo && !anterior((t.rojo.match(/versionName=(\S+)/) || [])[1], VERSION_LANZADOR),
  };
}

// ------------------------------------------------------------------ apps

async function ordenLanzador(s, orden, contenido) {
  const b64 = Buffer.from(JSON.stringify(contenido || {})).toString('base64');
  const r = leerRespuesta(await shell(s, `am broadcast -f 0x10000020 -n ${LANZADOR}/.ConfigReceiver --es orden ${orden} --es datos ${b64}`, { timeout: 25000 }));
  if (!r) throw new Error(L('El RenewYourTV Launcher no contesta: instala o actualiza a la versión 2.0'));
  if (!r.ok) throw new Error(r.error || L('El lanzador ha rechazado el cambio'));
  return r;
}

async function apps(s) {
  const t = secciones(await shell(s, 'echo @@sis; pm list packages -s; echo @@ter; pm list packages -3; echo @@des; pm list packages -d; echo @@tam; dumpsys diskstats', { timeout: 40000 }));
  const des = new Set(leerPaquetes(t.des));
  const tam = leerTamanos(t.tam);
  let nombres = {};
  try { nombres = Object.fromEntries((await ordenLanzador(s, 'apps')).apps.map((a) => [a.pkg, a.nombre])); } catch { /* sin lanzador 2.0 */ }
  const crea = (sistema) => (pkg) => ({
    pkg, nombre: nombres[pkg] || C.nombre(pkg), abrible: pkg in nombres, sistema, desactivada: des.has(pkg),
    protegida: C.protegida(pkg), prescindible: C.PRESCINDIBLES[pkg]?.[2] || (sistema && C.sospechosa(pkg) ? 'opcional' : null), motivo: L(C.PRESCINDIBLES[pkg]?.[1] || (sistema && C.sospechosa(pkg) ? 'Detectada por su nombre: comprueba qué es antes de desactivarla' : '')),
    ...(tam[pkg] || { app: 0, datos: 0, cache: 0 }),
  });
  return [...leerPaquetes(t.ter).map(crea(false)), ...leerPaquetes(t.sis).map(crea(true))];
}

/** Solo las que se pueden abrir y están activas; mucho más ligera que apps(). */
const abribles = async (s) => (await ordenLanzador(s, 'apps')).apps;

async function desactivar(s, id, pkg, { tv = false } = {}) {
  exigirPaquete(pkg);
  if (C.protegida(pkg) && !(tv && C.APPS_TV.includes(pkg))) throw new Error(L('{0} es necesaria para que la tele funcione', C.nombre(pkg)));
  const casa = ultimaLinea(await shell(s, HOME));
  // Android 5 y 6 no dicen cuál es el inicio: ante la duda, no se toca ningún lanzador.
  if (!casa.includes('/') && /launcher|home/i.test(pkg)) throw new Error(L('{0} podría ser la pantalla de inicio: no se desactiva', C.nombre(pkg)));
  if (casa.split('/')[0] === pkg) throw new Error(L('{0} es la pantalla de inicio actual: pon antes otro lanzador', C.nombre(pkg)));
  const r = await shell(s, `pm disable-user --user 0 ${pkg}`);
  if (!/new state: disabled/.test(r)) throw new Error(L('No se pudo desactivar {0}: {1}', C.nombre(pkg), ultimaLinea(r)));
  datos.anotarDesactivada(id, pkg);
  return true;
}

async function activar(s, id, pkg) {
  const r = await shell(s, `pm enable ${exigirPaquete(pkg)}`);
  if (/Unknown package|not found/i.test(r)) { datos.borrarDesactivada(id, pkg); return false; }
  if (!/new state: (enabled|default)/.test(r)) throw new Error(L('No se pudo reactivar {0}: {1}', C.nombre(pkg), ultimaLinea(r)));
  datos.borrarDesactivada(id, pkg);
  return true;
}

async function desinstalar(s, pkg) {
  exigirPaquete(pkg);
  if (pkg === LANZADOR) throw new Error(L('Quita el RenewYourTV Launcher desde «Personalizar», así se restaura antes el inicio original'));
  if (ultimaLinea(await shell(s, HOME)).split('/')[0] === pkg) throw new Error(L('{0} es la pantalla de inicio actual: pon antes otro lanzador', C.nombre(pkg)));
  const r = await adb(['-s', s, 'uninstall', pkg], { timeout: 60000 });
  if (!/Success/.test(r.out)) throw new Error(L('No se pudo desinstalar: {0}', ultimaLinea(r.out + '\n' + r.err)));
  return true;
}

async function abrir(s, pkg) {
  exigirPaquete(pkg);
  for (const cat of ['LEANBACK_LAUNCHER', 'LAUNCHER']) {
    if (/Events injected: 1/.test(await shell(s, `monkey -p ${pkg} -c android.intent.category.${cat} 1`))) return true;
  }
  throw new Error(L('Esta app no se puede abrir'));
}
async function cerrar(s, pkg) { await shell(s, `am force-stop ${exigirPaquete(pkg)}`); return true; }

async function instalar(s, apk) {
  if (!/\.apk$/i.test(apk) || !fs.existsSync(apk)) throw new Error(L('Elige un archivo .apk'));
  const r = await adb(['-s', s, 'install', '-r', apk], { timeout: 300000 });
  const t = r.out + '\n' + r.err;
  if (/Success/.test(t)) return true;
  const m = t.match(/INSTALL_\w+/);
  const porque = {
    INSTALL_FAILED_UPDATE_INCOMPATIBLE: 'ya hay una versión firmada con otra clave; desinstálala antes',
    INSTALL_FAILED_INSUFFICIENT_STORAGE: 'no queda espacio', INSTALL_FAILED_VERSION_DOWNGRADE: 'la tele tiene una versión más nueva',
    INSTALL_FAILED_NO_MATCHING_ABIS: 'la app no es para el procesador de esta tele', INSTALL_FAILED_OLDER_SDK: 'necesita un Android más nuevo',
  };
  throw new Error(L('No se pudo instalar: {0}', m ? L(porque[m[0]] || m[0]) : ultimaLinea(t)));
}

// ------------------------------------------------------------------ limpieza

const CARPETAS = ['Download', 'Movies', 'Pictures', 'DCIM', 'Music'];

function leerArchivos(txt) {
  const vistos = new Map();
  for (const l of (txt || '').split('\n')) {
    const m = l.match(/^(\d+) (\/sdcard\/.+)$/);
    if (m) vistos.set(m[2], { ruta: m[2], bytes: Number(m[1]) });
  }
  return [...vistos.values()].sort((a, b) => b.bytes - a.bytes);
}

async function analizar(s) {
  const [lista, arch, df] = await Promise.all([
    apps(s),
    shell(s, `find ${CARPETAS.map((c) => '/sdcard/' + c).join(' ')} -type f -exec stat -c '%s %n' {} + 2>/dev/null; find /sdcard -maxdepth 1 -type f -name '*.apk' -exec stat -c '%s %n' {} + 2>/dev/null`, { timeout: 40000 }),
    shell(s, 'df -k /data'),
  ]);
  const cache = lista.filter((a) => a.cache > 0).sort((a, b) => b.cache - a.cache);
  return {
    disco: leerDf(df), cacheTotal: cache.reduce((t, a) => t + a.cache, 0),
    cache: cache.slice(0, 8).map((a) => ({ pkg: a.pkg, nombre: a.nombre, bytes: a.cache })),
    apps: lista.filter((a) => a.prescindible && !a.desactivada && !a.protegida),
    archivos: leerArchivos(arch),
  };
}

const rutaValida = (r) => /^\/(sdcard|storage\/(?!emulated|self)[\w-]+)\/[^\0\n]+$/.test(r) && !r.split('/').some((x) => x === '..' || x === '.');

async function limpiar(s, id, op, carpetaCopias) {
  const antes = leerDf(await shell(s, 'df -k /data'));
  const r = { hechas: [], errores: [] };
  const intenta = async (texto, fn) => { try { await fn(); r.hechas.push(texto); } catch (e) { r.errores.push(e.message); } };
  for (const p of op.apps || []) await intenta(L('Desactivada {0}', C.nombre(p)), () => desactivar(s, id, p));
  if (op.cerrar) await intenta(L('Apps en segundo plano cerradas'), () => shell(s, 'am kill-all'));
  if (op.archivos?.length) {
    const destino = path.join(carpetaCopias, `${id}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-')}`.replace(/[^\w.-]/g, '_'));
    for (const ruta of op.archivos) {
      await intenta(L('Movido al PC: {0}', path.posix.basename(ruta)), async () => {
        if (!rutaValida(ruta)) throw new Error(L('Ruta no válida: {0}', ruta));
        const local = path.join(destino, ...ruta.slice(8).split('/').map((x) => x.replace(/[<>:"|?*\\]/g, '_')));
        fs.mkdirSync(path.dirname(local), { recursive: true });
        await adb(['-s', s, 'pull', ruta, local], { timeout: 900000 });
        // Solo se borra de la tele si la copia del PC está completa.
        const n = Number(await shell(s, `stat -c %s ${comillas(ruta)}`));
        if (!fs.existsSync(local) || fs.statSync(local).size !== n) throw new Error(L('No se ha borrado {0}: la copia no está completa', path.posix.basename(ruta)));
        await shell(s, `rm ${comillas(ruta)}`);
      });
    }
    r.copia = destino;
  }
  if (op.cache) await intenta(L('Caché vaciada'), () => shell(s, 'pm trim-caches 64G', { timeout: 90000 }));
  const despues = leerDf(await shell(s, 'df -k /data'));
  r.liberado = antes && despues ? Math.max(0, despues.libre - antes.libre) : 0;
  r.disco = despues;
  return r;
}

// ------------------------------------------------------------------ RenewYourTV Launcher

async function listaAccesibilidad(s) {
  const v = await shell(s, 'settings get secure enabled_accessibility_services');
  return v && v !== 'null' ? v.split(':').filter(Boolean) : [];
}
const esGuardia = (x) => x.startsWith(LANZADOR + '/');

/** Instala el lanzador y lo deja como inicio. Nunca desactiva el de serie sin comprobar antes que el nuevo funciona. */
async function ponerLanzador(s, id, apk) {
  await instalar(s, apk);
  const t = await info(s);
  await ordenLanzador(s, 'leer');
  if (t.amazon) {
    // Las teles de Amazon no dejan cambiar el inicio: el servicio de accesibilidad del lanzador lo abre al pulsar Inicio.
    const l = (await listaAccesibilidad(s)).filter((x) => !esGuardia(x));
    await shell(s, `settings put secure enabled_accessibility_services ${comillas([...l, GUARDIA].join(':'))}`);
    await shell(s, 'settings put secure accessibility_enabled 1');
    await shell(s, `am start -n ${INICIO}`);
    if (!(await listaAccesibilidad(s)).some(esGuardia)) throw new Error(L('Instalado, pero falta activarlo en la tele: Ajustes > Accesibilidad > RenewYourTV Launcher como inicio'));
    return true;
  }
  await shell(s, `cmd package set-home-activity ${INICIO}`);
  const actual = async () => {
    const l = ultimaLinea(await shell(s, HOME));
    if (l.includes('/')) return l.split('/')[0];
    // Android 5 y 6: se pulsa Inicio y se mira qué aparece.
    await shell(s, 'input keyevent 3');
    await new Promise((r) => setTimeout(r, 1500));
    return ((await shell(s, 'dumpsys window windows | grep mCurrentFocus')).match(/ ([\w.]+)\//) || [])[1] || '';
  };
  const quitados = [];
  if (await actual() !== LANZADOR) {
    const inst = new Set(leerPaquetes(await shell(s, 'pm list packages -e')));
    for (const p of C.LANZADORES_DE_SERIE.filter((x) => inst.has(x))) {
      const r = await shell(s, `pm disable-user --user 0 ${p}`);
      if (/new state: disabled/.test(r)) { datos.anotarDesactivada(id, p); quitados.push(p); }
    }
    await shell(s, `cmd package set-home-activity ${INICIO}`);
  }
  await shell(s, 'input keyevent KEYCODE_HOME');
  const final = await actual();
  if (final !== LANZADOR) {
    // No ha funcionado: se deja la tele como estaba.
    for (const p of quitados) await activar(s, id, p);
    throw new Error(L('Instalado, pero el inicio sigue siendo {0}. Elígelo en la tele al pulsar Inicio', final ? C.nombre(final) : '?'));
  }
  return true;
}

async function quitarLanzador(s, id) {
  const l = await listaAccesibilidad(s);
  if (l.some(esGuardia)) {
    const resto = l.filter((x) => !esGuardia(x));
    await shell(s, resto.length ? `settings put secure enabled_accessibility_services ${comillas(resto.join(':'))}` : 'settings delete secure enabled_accessibility_services');
  }
  // Primero vuelve el inicio original y solo después se quita el nuestro.
  const des = new Set(leerPaquetes(await shell(s, 'pm list packages -d')));
  for (const p of C.LANZADORES_DE_SERIE.filter((x) => des.has(x))) await activar(s, id, p);
  const homes = await shell(s, HOME.replace('resolve-activity', 'query-activities'));
  const otros = homes.split('\n').map((x) => x.trim()).filter((x) => /^[\w.]+\/\S+$/.test(x) && !x.startsWith(LANZADOR) && !/FallbackHome/.test(x));
  if (!otros.length) throw new Error(L('No hay otro lanzador en esta tele: no se quita para no dejarla sin inicio'));
  const r = await adb(['-s', s, 'uninstall', LANZADOR], { timeout: 60000 });
  if (!/Success/.test(r.out)) throw new Error(L('No se pudo desinstalar el RenewYourTV Launcher'));
  await shell(s, 'input keyevent KEYCODE_HOME');
  return true;
}

const leerConfig = (s) => ordenLanzador(s, 'leer');

const ponerFavoritas = (s, favoritas) => ordenLanzador(s, 'guardar', { favoritas });
/** App que abre el botón Entrada; «extra» es el dato con el que recibe la entrada elegida. */
async function ponerAppTv(s, { pkg, extra }) {
  if (((await ordenLanzador(s, 'leer')).appTv === undefined)) throw new Error(L('actualiza antes el RenewYourTV Launcher desde «Personalizar»'));
  return ordenLanzador(s, 'apptv', { pkg, extra });
}

async function guardarConfig(s, { config, favoritas }, fondoJpg) {
  const d = { config, favoritas };
  const remoto = '/data/local/tmp/renewyourtv_fondo.jpg';
  if (fondoJpg) {
    const r = await adb(['-s', s, 'push', fondoJpg, remoto], { timeout: 60000 });
    if (r.code !== 0) throw new Error(L('No se pudo enviar el fondo: {0}', ultimaLinea(r.err || r.out)));
    await shell(s, `chmod 644 ${remoto}`);
    d.rutaFondo = remoto;
  }
  try { return await ordenLanzador(s, 'guardar', d); } finally { if (fondoJpg) await shell(s, `rm -f ${remoto}`).catch(() => {}); }
}

async function imagenes(s, pkgs) {
  const r = {};
  for (let i = 0; i < pkgs.length; i += 6) Object.assign(r, (await ordenLanzador(s, 'imagenes', { pkgs: pkgs.slice(i, i + 6).map(exigirPaquete) })).imagenes);
  return r;
}

// ------------------------------------------------------------------ mando y ajustes

const TECLAS = {
  arriba: 19, abajo: 20, izquierda: 21, derecha: 22, ok: 23, atras: 4, inicio: 3, menu: 82, volmas: 24, volmenos: 25, silencio: 164,
  energia: 26, encender: 224, apagar: 223, play: 85, siguiente: 87, anterior: 88, borrar: 67, intro: 66, canalmas: 166, canalmenos: 167,
};
async function tecla(s, k) {
  if (!Object.hasOwn(TECLAS, k)) throw new Error(L('Tecla desconocida'));
  await shell(s, `input keyevent ${TECLAS[k]}`, { timeout: 10000 });
  return true;
}
async function escribir(s, t) { if (t) await shell(s, `input text ${textoParaInput(t)}`); return true; }
const FIRMA_PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
async function captura(s) {
  const r = await adb(['-s', s, 'exec-out', 'screencap', '-p'], { binario: true, timeout: 20000 });
  const i = r.out.indexOf(FIRMA_PNG); // algunas teles escriben texto propio antes de la imagen
  if (i < 0 || r.out.length - i < 100) throw new Error(L('No se pudo capturar la pantalla'));
  return r.out.subarray(i);
}
async function reiniciar(s) { await adb(['-s', s, 'reboot'], { timeout: 15000 }); return true; }

const AJUSTES = {
  animaciones: { leer: 'settings get global animator_duration_scale', valores: ['0', '0.5', '1'], poner: (v) => ['window_animation_scale', 'transition_animation_scale', 'animator_duration_scale'].map((k) => `settings put global ${k} ${v}`).join('; ') },
  salvapantallas: { leer: 'settings get system screen_off_timeout', valores: ['300000', '600000', '900000', '1800000', '3600000', '2147483647'], poner: (v) => `settings put system screen_off_timeout ${v}` },
  dns: {
    leer: 'if [ "$(settings get global private_dns_mode)" = hostname ]; then settings get global private_dns_specifier; else echo auto; fi',
    valores: ['auto', 'dns.adguard-dns.com', 'one.one.one.one', 'dns.google'], sdk: 28,
    poner: (v) => v === 'auto' ? 'settings put global private_dns_mode opportunistic' : `settings put global private_dns_specifier ${v}; settings put global private_dns_mode hostname`,
  },
  texto: { leer: 'settings get system font_scale', valores: ['0.85', '1', '1.15', '1.3'], poner: (v) => `settings put system font_scale ${v}` },
  cec: { leer: 'settings get global hdmi_control_enabled', valores: ['0', '1'], poner: (v) => `settings put global hdmi_control_enabled ${v}` },
  despierta: { leer: 'settings get global stay_on_while_plugged_in', valores: ['0', '3'], poner: (v) => `settings put global stay_on_while_plugged_in ${v}` },
};

/** La tele puede devolver «1.0» donde se puso «1»; sin definir ('') no equivale a 0. */
const mismo = (a, b) => String(a ?? '') === String(b) || (!!a && Number(a) === Number(b));

async function leerAjustes(s) {
  const t = secciones(await shell(s, Object.entries(AJUSTES).map(([k, a]) => `echo @@${k}; ${a.leer}`).join('; ')));
  return Object.fromEntries(Object.keys(AJUSTES).map((k) => [k, t[k] === 'null' ? '' : t[k]]));
}
async function ponerAjuste(s, k, v) {
  const a = Object.hasOwn(AJUSTES, k) && AJUSTES[k];
  if (!a || !a.valores.includes(String(v))) throw new Error(L('Ajuste no válido'));
  if (a.sdk && Number(await shell(s, 'getprop ro.build.version.sdk')) < a.sdk) throw new Error(L('Necesita Android 9 o superior'));
  const r = await shell(s, a.poner(String(v)));
  if (/exception|denied/i.test(r)) throw new Error(L('La tele no permite cambiar este ajuste'));
  const leido = (await leerAjustes(s))[k];
  if (!mismo(leido, v)) throw new Error(L('La tele no ha guardado el ajuste'));
  return true;
}
async function renombrar(s, n) {
  const x = String(n).trim().slice(0, 40);
  if (!x) throw new Error(L('Escribe un nombre'));
  await shell(s, `settings put global device_name ${comillas(x)}`);
  return true;
}

module.exports = {
  HOME, LANZADOR, VERSION_LANZADOR, AJUSTES, mismo, exigirPaquete, leerPaquetes, rutaValida, ultimaLinea, secciones,
  conectar, estado, info, apps, desactivar, activar, desinstalar, abrir, cerrar, instalar, analizar, limpiar, ponerLanzador, quitarLanzador,
  abribles, leerConfig, guardarConfig, ponerFavoritas, ponerAppTv, imagenes, tecla, escribir, captura, reiniciar, leerAjustes, ponerAjuste, renombrar,
  _: { secciones, leerDf, leerMemoria, leerPaquetes, leerTamanos, leerRespuesta, leerArchivos, textoParaInput, rutaValida },
};
