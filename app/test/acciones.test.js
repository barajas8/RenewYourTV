'use strict';
const test = require('node:test');
const a = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'renewyourtv-'));
process.env.RENEWYOURTV_ADB_FALSO = path.join(__dirname, 'adb-falso.js');
process.env.RENEWYOURTV_FALSO_ESTADO = path.join(dir, 'estado.json');
const T = require('../src/tele');
const datos = require('../src/datos');
const leer = () => JSON.parse(fs.readFileSync(process.env.RENEWYOURTV_FALSO_ESTADO));
const X = '10.0.0.11:5555', M = '10.0.0.12:5555', F = '10.0.0.10:5555';
const apk = path.join(dir, 'x.apk');
fs.writeFileSync(apk, 'x');
const Ex = require('../src/extras');
const cambia = (f) => { const e = leer(); f(e); fs.writeFileSync(process.env.RENEWYOURTV_FALSO_ESTADO, JSON.stringify(e)); };
test.beforeEach(() => { fs.writeFileSync(process.env.RENEWYOURTV_FALSO_ESTADO, JSON.stringify(require('./teles-falsas')())); datos.abrir(fs.mkdtempSync(path.join(dir, 'd'))); });
test.after(() => fs.rmSync(dir, { recursive: true }));

test('info y estados', async () => {
  const i = await T.info(X);
  a.equal(i.nombre, 'Tele del salón'); a.equal(i.id, 'XIAOMI1'); a.equal(i.lanzador.version, '2.0');
  a.equal((await T.info(F)).amazon, true); a.equal((await T.info(F)).nombre, 'Oficina');
  a.equal(await T.conectar('10.0.0.13:5555'), 'sin-autorizar');
  a.equal(await T.conectar('10.0.0.99:5555'), 'desconectada');
});
test('desactivar se anota y se puede deshacer', async () => {
  await T.desactivar(X, 'XIAOMI1', 'com.miui.tv.analytics');
  a.ok(leer()[X].apps['com.miui.tv.analytics'].des); a.ok(datos.todo.desactivadas.XIAOMI1['com.miui.tv.analytics']);
  await T.activar(X, 'XIAOMI1', 'com.miui.tv.analytics');
  a.equal(leer()[X].apps['com.miui.tv.analytics'].des, false); a.deepEqual(datos.todo.desactivadas.XIAOMI1, {});
});
test('no desactiva lo protegido ni el inicio actual', async () => {
  await a.rejects(T.desactivar(X, 'XIAOMI1', 'com.android.systemui'), /necesaria/);
  await a.rejects(T.desactivar(M, 'MIBOX1', 'com.google.android.tvlauncher'), /pantalla de inicio actual/);
});
test('limpia: copia los archivos antes de borrarlos', async () => {
  const r = await T.limpiar(X, 'XIAOMI1', { cache: true, cerrar: true, apps: ['com.miui.tv.analytics'], archivos: ["/sdcard/Download/it's.apk", '/sdcard/Download/peli vieja.mkv'] }, path.join(dir, 'copias'));
  a.deepEqual(r.errores, []); a.equal(r.liberado, 400000 * 1024);
  a.equal(fs.statSync(path.join(r.copia, 'Download', 'peli vieja.mkv')).size, 5000);
  a.deepEqual(leer()[X].archivos, {});
});
test('limpia: si la copia falla, el archivo sigue en la tele', async () => {
  const e = leer(); e[X].copiaRota = true; fs.writeFileSync(process.env.RENEWYOURTV_FALSO_ESTADO, JSON.stringify(e));
  const r = await T.limpiar(X, 'XIAOMI1', { archivos: ['/sdcard/Download/peli vieja.mkv'] }, path.join(dir, 'copias2'));
  a.equal(r.errores.length, 1); a.ok('/sdcard/Download/peli vieja.mkv' in leer()[X].archivos);
});
test('lanzador en Android TV: ida y vuelta', async () => {
  await T.ponerLanzador(M, 'MIBOX1', apk);
  a.ok(leer()[M].apps['com.google.android.tvlauncher'].des); a.equal((await T.info(M)).lanzador.activo, true);
  await T.quitarLanzador(M, 'MIBOX1');
  a.equal(leer()[M].apps['com.google.android.tvlauncher'].des, false); a.equal('app.renewyourtv.launcher' in leer()[M].apps, false);
});
test('lanzador en teles de Amazon: respeta otros servicios de accesibilidad', async () => {
  await T.ponerLanzador(F, 'AMAZON1', apk);
  a.equal(leer()[F].set.enabled_accessibility_services, 'otra.app/.Servicio:app.renewyourtv.launcher/app.renewyourtv.launcher.HomeGuard');
  a.equal((await T.info(F)).lanzador.activo, true);
  await T.quitarLanzador(F, 'AMAZON1');
  a.equal(leer()[F].set.enabled_accessibility_services, 'otra.app/.Servicio');
});
test('configuración y ajustes', async () => {
  const r = await T.guardarConfig(X, { config: { c1: '#112233', titulo: 'Salón ñ' }, favoritas: ['org.xbmc.kodi'] });
  a.equal(r.config.titulo, 'Salón ñ'); a.deepEqual((await T.leerConfig(X)).favoritas, ['org.xbmc.kodi']);
  await T.ponerAjuste(X, 'dns', 'dns.adguard-dns.com'); a.equal((await T.leerAjustes(X)).dns, 'dns.adguard-dns.com');
  await T.ponerAjuste(X, 'dns', 'auto');
  await a.rejects(T.ponerAjuste(X, 'dns', 'malo.com; reboot')); await a.rejects(T.tecla(X, 'constructor'));
  await a.rejects(T.leerConfig(M), /no contesta/);
});
test('si el lanzador no queda como inicio, la tele vuelve a como estaba', async () => {
  cambia((e) => { e[M].terco = true; });
  await a.rejects(T.ponerLanzador(M, 'MIBOX1', apk), /sigue siendo/);
  a.equal(leer()[M].apps['com.google.android.tvlauncher'].des, false); a.deepEqual(datos.todo.desactivadas.MIBOX1, {});
});
test('archivos: listar, enviar, descargar y borrar', async () => {
  a.deepEqual((await Ex.carpeta(X, '/sdcard')).map((f) => f.nombre), ['Download', 'Movies']);
  await Ex.subir(X, [apk], '/sdcard/Download');
  a.ok((await Ex.carpeta(X, '/sdcard/Download')).some((f) => f.nombre === 'x.apk'));
  a.ok(fs.existsSync(await Ex.bajar(X, '/sdcard/Download/peli vieja.mkv', dir)));
  await Ex.borrar(X, "/sdcard/Download/it's.apk"); a.equal("/sdcard/Download/it's.apk" in leer()[X].archivos, false);
  for (const r of ['/sdcard', '/sdcard/', '/storage/emulated/0', '/storage/1A2B-3C4D', '/data/x', '/sdcard/../data', '/sdcard/.']) await a.rejects(Ex.borrar(X, r), undefined, r);
  a.deepEqual(await Ex.unidades(X), ['/sdcard', '/storage/1A2B-3C4D']);
});
test('apps: paquete dividido, copia y datos', async () => {
  const { zipSync, strToU8 } = require('fflate');
  const z = path.join(dir, 'a.xapk');
  cambia((e) => { e[X].props['ro.product.cpu.abilist'] = 'armeabi-v7a,armeabi'; });
  fs.writeFileSync(z, zipSync({ 'base.apk': strToU8('BASE'), 'config.arm64_v8a.apk': strToU8('64'), 'config.armeabi_v7a.apk': strToU8('32'), 'manifest.json': strToU8('{}') }));
  await Ex.instalarPaquete(X, z); a.deepEqual(leer()[X].trozos.sort(), ['32', 'BASE']);
  fs.writeFileSync(z, 'basura'); await a.rejects(Ex.instalarPaquete(X, z), /dañado/);
  await Ex.copiarApk(X, 'org.xbmc.kodi', dir); a.ok(fs.existsSync(path.join(dir, 'org.xbmc.kodi.apk')));
  await Ex.borrarDatos(X, 'org.xbmc.kodi'); await a.rejects(Ex.borrarDatos(X, 'com.android.systemui'));
});
test('memoria y enlaces', async () => {
  const m = await Ex.memoria(X);
  a.equal(m.carga, 40); a.equal(m.procesos.find((p) => p.pkg === 'com.stremio.one').bytes, 200500 * 1024); a.equal(m.procesos.length, 3);
  await Ex.abrirEnlace(X, 'https://ejemplo.org/a?b=1&c=2');
  for (const u of ['https://noexiste.org', 'file:///data', 'hola']) await a.rejects(Ex.abrirEnlace(X, u));
});
test('perfil: de una tele a otra', async () => {
  await T.desactivar(X, 'XIAOMI1', 'com.stremio.one'); await T.ponerAjuste(X, 'animaciones', '0');
  const p = await Ex.crearPerfil(X, 'Salón'); a.deepEqual(p.desactivadas, ['com.stremio.one']);
  await T.ponerLanzador(F, 'AMAZON1', apk);
  const r = await Ex.aplicarPerfil(F, 'AMAZON1', JSON.parse(JSON.stringify(p))); a.deepEqual(r.errores, []);
  a.ok(leer()[F].apps['com.stremio.one'].des); a.equal(leer()[F].set.animator_duration_scale, '0'); a.equal(leer()[F].cfg.config.fondo, false);
});
test('no desinstala la pantalla de inicio en uso', async () => {
  cambia((e) => { e[M].apps['com.otro.launcher'] = { v: '1' }; e[M].terco = true; });
  await a.rejects(T.desinstalar(M, 'com.otro.launcher'), /pantalla de inicio actual/);
  a.ok(leer()[M].apps['com.otro.launcher']);
});
