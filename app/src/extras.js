'use strict';
// Archivos, copias de apps, paquetes divididos, memoria, grabación, enlaces, consola y perfiles.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { unzipSync } = require('fflate');
const { adb, shell, comillas } = require('./adb');
const { L } = require('./idioma');
const T = require('./tele');
const C = require('./catalogo');

const local = (n) => n.replace(/[<>:"|?*\\/\0-\x1f]/g, '_').replace(/^\.+$/, '_');
function exigirRuta(r) { if (!T.rutaValida(r + '/x')) throw new Error(L('Ruta no válida: {0}', r)); return r.replace(/\/+$/, ''); }

// ------------------------------------------------------------------ archivos

function leerCarpeta(txt) {
  return txt.split('\n').map((l) => l.match(/^([^|]+)\|(\d+)\|(\d+)\|(\/.+)$/)).filter(Boolean)
    .map((m) => ({ nombre: path.posix.basename(m[4]), ruta: m[4], carpeta: /directory/.test(m[1]), bytes: Number(m[2]), fecha: Number(m[3]) * 1000 }))
    .sort((a, b) => b.carpeta - a.carpeta || a.nombre.localeCompare(b.nombre));
}
async function carpeta(s, ruta) {
  const d = comillas(exigirRuta(ruta));
  return leerCarpeta(await shell(s, `for f in ${d}/* ${d}/.[!.]*; do [ -e "$f" ] && stat -c '%F|%s|%Y|%n' "$f"; done`, { timeout: 40000 }));
}
async function unidades(s) {
  const t = await shell(s, 'sm list-volumes public');
  return ['/sdcard', ...t.split('\n').map((l) => l.match(/mounted\s+(\S+)$/)).filter(Boolean).map((m) => '/storage/' + m[1]).filter((r) => T.rutaValida(r + '/x'))];
}
async function subir(s, archivos, destino) {
  for (const a of archivos) {
    const r = await adb(['-s', s, 'push', a, `${exigirRuta(destino)}/`], { timeout: 3600000 });
    if (r.code !== 0) throw new Error(L('No se pudo enviar {0}: {1}', path.basename(a), T.ultimaLinea(r.err || r.out)));
  }
  return true;
}
async function bajar(s, ruta, dir) {
  const d = path.join(dir, local(path.posix.basename(exigirRuta(ruta))));
  const r = await adb(['-s', s, 'pull', ruta, d], { timeout: 3600000 });
  if (r.code !== 0 || !fs.existsSync(d)) throw new Error(L('No se pudo descargar {0}', path.posix.basename(ruta)));
  return d;
}
async function borrar(s, ruta) {
  exigirRuta(ruta);
  if (ruta.replace(/\/+$/, '').split('/').length < (ruta.startsWith('/storage') ? 4 : 3)) throw new Error(L('Ruta no válida: {0}', ruta));
  await shell(s, `rm -r ${comillas(ruta)}`);
  if (/^si$/m.test(await shell(s, `[ -e ${comillas(ruta)} ] && echo si`))) throw new Error(L('La tele no permite borrar {0}', path.posix.basename(ruta)));
  return true;
}
async function crearCarpeta(s, dir, nombre) {
  if (!nombre.trim() || /[/\0\n]/.test(nombre)) throw new Error(L('Escribe un nombre'));
  const r = `${exigirRuta(dir)}/${nombre.trim()}`;
  await shell(s, `mkdir ${comillas(exigirRuta(r))}`);
  return true;
}

// ------------------------------------------------------------------ apps

/** De un .apks/.xapk/.apkm elige los trozos que sirven para el procesador de la tele. */
function elegirTrozos(nombres, abis) {
  let l = nombres.filter((n) => /\.apk$/i.test(n));
  if (l.some((n) => n.startsWith('splits/'))) l = l.filter((n) => n.startsWith('splits/'));
  const bien = new Set(abis.map((a) => a.replace(/-/g, '_')));
  return l.filter((n) => { const m = n.match(/[._-](arm64_v8a|armeabi_v7a|armeabi|x86_64|x86|mips64|mips)(_\d+)?\.apk$/i); return !m || bien.has(m[1].toLowerCase()); });
}
async function instalarPaquete(s, archivo) {
  if (/\.apk$/i.test(archivo)) return T.instalar(s, archivo);
  if (!/\.(apks|xapk|apkm)$/i.test(archivo) || !fs.existsSync(archivo)) throw new Error(L('Elige un archivo APK, APKS, XAPK o APKM'));
  if (fs.statSync(archivo).size > 1.5e9) throw new Error(L('El archivo es demasiado grande'));
  const abis = (await shell(s, 'getprop ro.product.cpu.abilist')).split(',').filter(Boolean);
  const buf = fs.readFileSync(archivo);
  const nombres = [];
  let obb = false;
  try { unzipSync(buf, { filter: (f) => { nombres.push(f.name); obb ||= /\.obb$/i.test(f.name); return false; } }); } catch { throw new Error(L('El archivo está dañado o cifrado')); }
  const si = new Set(elegirTrozos(nombres, abis));
  if (!si.size) throw new Error(L('No contiene ninguna app para esta tele'));
  if (obb) throw new Error(L('Este paquete lleva datos extra (OBB), que no se admiten'));
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'renewyourtv-'));
  try {
    const partes = Object.values(unzipSync(buf, { filter: (f) => si.has(f.name) })).map((d, i) => { const f = path.join(dir, `${i}.apk`); fs.writeFileSync(f, d); return f; });
    const r = await adb(['-s', s, 'install-multiple', '-r', ...partes], { timeout: 600000 });
    const t = r.out + '\n' + r.err;
    if (!/Success/.test(t)) throw new Error(L('No se pudo instalar: {0}', (t.match(/INSTALL_\w+/) || [T.ultimaLinea(t)])[0]));
    return true;
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}
async function copiarApk(s, pkg, dir) {
  const rutas = T.leerPaquetes(await shell(s, `pm path ${T.exigirPaquete(pkg)}`));
  if (!rutas.length) throw new Error(L('La app ya no está instalada'));
  const destino = rutas.length > 1 ? path.join(dir, pkg) : dir;
  fs.mkdirSync(destino, { recursive: true });
  for (const r of rutas) {
    const f = path.join(destino, rutas.length > 1 ? local(path.posix.basename(r)) : `${pkg}.apk`);
    const x = await adb(['-s', s, 'pull', r, f], { timeout: 600000 });
    if (x.code !== 0 || !fs.existsSync(f)) throw new Error(L('La tele no permite copiar esta app'));
  }
  return destino;
}
async function borrarDatos(s, pkg) {
  T.exigirPaquete(pkg);
  if (C.protegida(pkg)) throw new Error(L('{0} es necesaria para que la tele funcione', C.nombre(pkg)));
  if (!/Success/.test(await shell(s, `pm clear ${pkg}`))) throw new Error(L('La tele no permite borrar los datos de esta app'));
  return true;
}

// ------------------------------------------------------------------ memoria

function leerProcesos(txt) {
  const m = txt.match(/Total (?:PSS|RSS) by process:\n([\s\S]*?)(?:\n\s*\n|\nTotal|$)/);
  if (!m) return [];
  const suma = new Map();
  for (const l of m[1].split('\n')) {
    const x = l.match(/^\s*([\d,]+)\s?(?:K|kB): (\S+) \(pid/);
    if (!x) continue;
    const pkg = x[2].split(':')[0];
    suma.set(pkg, (suma.get(pkg) || 0) + Number(x[1].replace(/,/g, '')) * 1024);
  }
  return [...suma].map(([pkg, bytes]) => ({ pkg, bytes, nombre: C.nombre(pkg), app: C.PAQUETE.test(pkg) && pkg.includes('.'), protegida: C.protegida(pkg) })).sort((a, b) => b.bytes - a.bytes);
}
/** Uso real entre dos lecturas de /proc/stat. La carga media (loadavg) no sirve: en muchas teles cuenta tareas dormidas del chip. */
function usoCpu(a, b) {
  const n = (t) => (/^cpu\s+(.+)$/m.exec(t || '')?.[1] || '').trim().split(/\s+/).slice(0, 8).map(Number);
  const x = n(a), y = n(b), d = y.map((v, i) => v - x[i]), total = d.reduce((t, v) => t + v, 0);
  if (x.length < 5 || y.length < 5 || !(total > 0)) return null;
  return Math.max(0, Math.min(100, Math.round(100 * (1 - (d[3] + d[4]) / total))));
}
async function memoria(s) {
  const t = T.secciones(await shell(s, 'echo @@a; head -n 1 /proc/stat; sleep 1; echo @@b; head -n 1 /proc/stat; echo @@mem; cat /proc/meminfo; echo @@p; dumpsys meminfo', { timeout: 60000 }));
  return { carga: usoCpu(t.a, t.b), memoria: T._.leerMemoria(t.mem), procesos: leerProcesos(t.p || '').slice(0, 25) };
}

// ------------------------------------------------------------------ optimizar

const FONDO = 'RUN_ANY_IN_BACKGROUND'; // permiso de Android 9 o superior; se quita y se devuelve sin tocar la app
/** Qué se puede hacer para liberar memoria. Solo lee. */
async function optimizable(s) {
  const [m, lista, txt] = await Promise.all([memoria(s), T.apps(s), shell(s, ['echo @@sdk; getprop ro.build.version.sdk', 'echo @@acc; settings get secure enabled_accessibility_services', 'echo @@tec; settings get secure default_input_method',
    `echo @@casa; ${T.HOME}`, 'echo @@foco; dumpsys activity activities | grep ResumedActivity', `echo @@lim; cmd appops query-op ${FONDO} ignore`].join('; '))]);
  const t = T.secciones(txt), usa = new Map(m.procesos.map((p) => [p.pkg, p.bytes]));
  // Lo que se está usando: la app en pantalla, el inicio, el teclado y las apps que atienden al mando.
  const enUso = new Set([t.acc, t.tec, T.ultimaLinea(t.casa || ''), t.foco].flatMap((x) => [...(x || '').matchAll(/([A-Za-z][\w.]+)\//g)].map((y) => y[1])));
  const limitadas = new Set((t.lim || '').split('\n').map((x) => x.trim()).filter((x) => C.PAQUETE.test(x)));
  const activa = (a) => !a.desactivada && !a.protegida && !enUso.has(a.pkg);
  const ficha = (a) => ({ pkg: a.pkg, nombre: a.nombre, motivo: a.motivo, bytes: usa.get(a.pkg) || 0, segura: a.prescindible === 'segura' });
  const mayor = (a, b) => b.bytes - a.bytes;
  return {
    ...m, enUso: [...enUso],
    sobran: lista.filter((a) => activa(a) && a.prescindible && (usa.has(a.pkg) || !usa.size)).map(ficha).sort(mayor),
    limitables: Number(t.sdk) >= 28 ? lista.filter((a) => activa(a) && !a.prescindible && (!a.sistema || a.abrible) && usa.has(a.pkg) && !limitadas.has(a.pkg)).map(ficha).sort(mayor) : [],
    limitadas: lista.filter((a) => limitadas.has(a.pkg) && !a.desactivada && (!a.sistema || a.abrible)).map(ficha),
  };
}
async function limitar(s, pkg, si) {
  T.exigirPaquete(pkg);
  if (si && C.protegida(pkg)) throw new Error(L('{0} es necesaria para que la tele funcione', C.nombre(pkg)));
  await shell(s, `cmd appops set ${pkg} ${FONDO} ${si ? 'ignore' : 'allow'}`);
  const esta = (await shell(s, `cmd appops query-op ${FONDO} ignore`)).split('\n').some((x) => x.trim() === pkg);
  if (esta !== si) throw new Error(L('Esta tele no permite limitar {0}', C.nombre(pkg)));
  return true;
}
async function optimizar(s, id, op) {
  const mide = async () => T._.leerMemoria(await shell(s, 'cat /proc/meminfo'));
  const r = { hechas: [], errores: [], antes: await mide() };
  const intenta = async (texto, fn) => { try { await fn(); r.hechas.push(texto); } catch (e) { r.errores.push(e.message); } };
  for (const p of op.desactivar || []) await intenta(L('Desactivada {0}', C.nombre(p)), () => T.desactivar(s, id, p));
  for (const p of op.limitar || []) await intenta(L('{0} ya no trabaja en segundo plano', C.nombre(p)), () => limitar(s, p, true));
  if (op.cerrar) await intenta(L('Apps en segundo plano cerradas'), () => shell(s, 'am kill-all'));
  await new Promise((f) => setTimeout(f, process.env.RENEWYOURTV_ADB_FALSO ? 0 : 3000)); // Android tarda un poco en devolver la memoria
  r.despues = await mide();
  r.liberado = r.antes && r.despues ? Math.max(0, r.despues.libre - r.antes.libre) : 0;
  return r;
}

// ------------------------------------------------------------------ enlaces, grabación y consola

async function abrirEnlace(s, url) {
  let u;
  try { u = new URL(url.trim()); } catch { throw new Error(L('Escribe un enlace completo, por ejemplo https://…')); }
  if (!['http:', 'https:', 'market:', 'rtsp:', 'rtmp:', 'magnet:'].includes(u.protocol)) throw new Error(L('Ese tipo de enlace no se admite'));
  if (/Error|unable to resolve/i.test(await shell(s, `am start -a android.intent.action.VIEW -d ${comillas(u.href)}`))) throw new Error(L('Ninguna app de la tele puede abrir ese enlace'));
  return true;
}
async function grabar(s, segundos, destino) {
  const n = Math.max(5, Math.min(180, Number(segundos) || 15));
  const r = '/sdcard/renewyourtv-grabacion.mp4';
  try {
    const o = await shell(s, `screenrecord --time-limit ${n} --bit-rate 6000000 ${r}`, { timeout: (n + 30) * 1000 });
    if (/not found|error|unable/i.test(o)) throw new Error(L('Esta tele no permite grabar la pantalla'));
    const x = await adb(['-s', s, 'pull', r, destino], { timeout: 300000 });
    if (x.code !== 0) throw new Error(L('Esta tele no permite grabar la pantalla'));
    return destino;
  } finally { await shell(s, `rm -f ${r}`).catch(() => {}); }
}
async function consola(s, orden) {
  const t = await shell(s, String(orden), { timeout: 60000 });
  return t.length > 200000 ? t.slice(0, 200000) + '\n…' : t;
}

// ------------------------------------------------------------------ perfiles

const COLOR = /^#[0-9a-f]{6}$/i;
/** Deja solo valores válidos: la configuración puede venir de un archivo compartido por otra persona. */
function normalizar(o) {
  const r = {};
  for (const k of ['c1', 'c2', 'c3', 'borde']) if (COLOR.test(o?.[k])) r[k] = o[k];
  if (['diagonal', 'vertical', 'horizontal'].includes(o?.direccion)) r.direccion = o.direccion;
  if (typeof o?.titulo === 'string') r.titulo = o.titulo.slice(0, 30);
  for (const k of ['reloj', 'fecha', 'reloj24', 'etiquetas', 'btnApps', 'btnEntrada', 'fondo']) if (typeof o?.[k] === 'boolean') r[k] = o[k];
  for (const [k, a, b] of [['tarjeta', 110, 260], ['radio', 0, 48], ['dock', 0, 100], ['oscurecer', 0, 90]]) if (Number.isFinite(o?.[k])) r[k] = Math.round(Math.max(a, Math.min(b, o[k])));
  return r;
}
const paquetes = (l) => Array.isArray(l) ? [...new Set(l.filter((p) => typeof p === 'string' && C.PAQUETE.test(p)))].slice(0, 500) : [];

async function crearPerfil(s, nombre) {
  const p = { formato: 'renewyourtv-perfil', version: 1, nombre, ajustes: await T.leerAjustes(s), desactivadas: T.leerPaquetes(await shell(s, 'pm list packages -d')).filter((x) => !C.protegida(x) && !C.LANZADORES_DE_SERIE.includes(x)) };
  try { const c = await T.leerConfig(s); p.config = { ...normalizar(c.config), fondo: false }; p.favoritas = paquetes(c.favoritas); } catch { /* sin RenewYourTV Launcher */ }
  return p;
}
function validarPerfil(o) {
  if (o?.formato !== 'renewyourtv-perfil' || o.version !== 1) throw new Error(L('Ese archivo no es un perfil de RenewYourTV'));
  const ajustes = {};
  for (const [k, a] of Object.entries(T.AJUSTES)) {
    const v = a.valores.find((x) => x === String(o.ajustes?.[k]) || (o.ajustes?.[k] && Number(x) === Number(o.ajustes[k])));
    if (v !== undefined) ajustes[k] = v;
  }
  return { formato: o.formato, version: 1, nombre: String(o.nombre || '').slice(0, 60), ajustes, desactivadas: paquetes(o.desactivadas).filter((p) => !C.protegida(p) && !C.LANZADORES_DE_SERIE.includes(p)), ...(o.config && { config: normalizar(o.config), favoritas: paquetes(o.favoritas) }) };
}
async function aplicarPerfil(s, id, perfil) {
  const p = validarPerfil(perfil);
  const r = { hechas: [], errores: [] };
  const intenta = async (n, f) => { try { await f(); r.hechas.push(n); } catch (e) { r.errores.push(`${n}: ${e.message}`); } };
  const activas = new Set(T.leerPaquetes(await shell(s, 'pm list packages -e')));
  for (const x of p.desactivadas.filter((q) => activas.has(q))) await intenta(L('Desactivada {0}', C.nombre(x)), () => T.desactivar(s, id, x));
  const ahora = await T.leerAjustes(s);
  for (const [k, v] of Object.entries(p.ajustes)) if (!T.mismo(ahora[k], v)) await intenta(L('Ajuste: {0}', L(k)), () => T.ponerAjuste(s, k, v));
  if (p.config) await intenta(L('Aspecto del lanzador'), () => T.guardarConfig(s, { config: p.config, favoritas: p.favoritas }));
  return r;
}

module.exports = { carpeta, unidades, subir, bajar, borrar, crearCarpeta, instalarPaquete, copiarApk, borrarDatos, memoria, optimizable, optimizar, limitar, abrirEnlace, grabar, consola, normalizar, crearPerfil, validarPerfil, aplicarPerfil, _: { leerCarpeta, elegirTrozos, leerProcesos, usoCpu } };
