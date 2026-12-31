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
test('captura aunque la tele escriba texto antes de la imagen', async () => {
  const b = await T.captura(X); a.equal(b.readUInt32BE(0), 0x89504e47); a.ok(b.equals(require('fs').readFileSync(require('path').join(__dirname, '../ui/icono.png'))));
});
test('detecta un lanzador antiguo aunque ya sea el inicio', async () => {
  for (const [v, r] of [['2.4', false], [T.VERSION_LANZADOR, true], ['2.99', true]]) { cambia((e) => { e[X].apps['app.renewyourtv.launcher'].v = v; }); a.equal((await T.info(X)).lanzadorAlDia, r, v); }
  a.equal((await T.info(M)).lanzadorAlDia, false);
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
test('optimizar: propone, libera, limita y se puede quitar el límite', async () => {
  const o = await Ex.optimizable(X);
  a.deepEqual(o.sobran.map((x) => [x.pkg, x.segura]), [['com.miui.tv.analytics', true], ['com.google.android.marvin.talkback', false]]);
  a.deepEqual(o.limitables.map((x) => x.pkg), ['com.stremio.one']); // Kodi está en pantalla y el sistema es necesario
  const r = await Ex.optimizar(X, 'XIAOMI1', { cerrar: true, desactivar: ['com.miui.tv.analytics', 'com.android.systemui'], limitar: ['com.stremio.one'] });
  a.equal(r.liberado, 200000 * 1024); a.equal(r.hechas.length, 3); a.equal(r.errores.length, 1);
  a.ok(datos.todo.desactivadas.XIAOMI1['com.miui.tv.analytics']); a.equal(leer()[X].apps['com.miui.tv.analytics'].des, true);
  const d = await Ex.optimizable(X); a.deepEqual(d.limitadas.map((x) => x.pkg), ['com.stremio.one']); a.equal(d.limitables.length, 0);
  await Ex.limitar(X, 'com.stremio.one', false); a.equal((await Ex.optimizable(X)).limitadas.length, 0);
  await a.rejects(Ex.limitar(X, 'com.mediatek.tvinput', true)); cambia((e) => { e[X].sinLimites = true; }); await a.rejects(Ex.limitar(X, 'com.stremio.one', true));
});
test('optimizar no toca el inicio ni las apps que atienden al mando', async () => {
  cambia((e) => { e[X].set.enabled_accessibility_services = 'com.stremio.one/.Teclas'; });
  const o = await Ex.optimizable(X); a.ok(o.enUso.includes('com.stremio.one')); a.equal(o.limitables.length, 0);
  cambia((e) => { e[X].props['ro.build.version.sdk'] = '25'; e[X].set.enabled_accessibility_services = ''; }); a.equal((await Ex.optimizable(X)).limitables.length, 0);
});
test('memoria y enlaces', async () => {
  const m = await Ex.memoria(X);
  a.equal(m.carga, 38); a.equal(m.procesos.find((p) => p.pkg === 'com.stremio.one').bytes, 200500 * 1024); a.equal(m.procesos.length, 6);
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

// ------------------------------------------------------------------ implementaciones
const P = require('../src/paquetes');
const { zipSync, strToU8 } = require('fflate');
const FICHA = {
  formato: 'renewyourtv-paquete', version: 1, id: 'org.ejemplo.tele', nombre: 'Mi app', versionApp: '1.2', apps: [{ archivo: 'app.apk', pkg: 'org.ejemplo.tele' }],
  permisos: [{ pkg: 'org.ejemplo.tele', permiso: 'android.permission.READ_TV_LISTINGS' }], accesibilidad: ['org.ejemplo.tele/.Teclas'], desactivar: ['com.mediatek.wwtv.tvcenter'],
  favoritas: ['org.ejemplo.tele'], appTv: { pkg: 'org.ejemplo.tele', extra: 'input' }, requiere: { sdk: 23, instaladas: ['com.mediatek.tvinput'] },
};
const crea = (o = {}, contenido = 'PKG:org.ejemplo.tele 1.2') => { const f = path.join(dir, `${Math.random()}.rytv`); fs.writeFileSync(f, zipSync({ 'paquete.json': strToU8(JSON.stringify({ ...FICHA, ...o })), 'app.apk': strToU8(contenido) })); return f; };
const conTv = () => cambia((e) => { e[X].apps['com.mediatek.wwtv.tvcenter'] = { sis: true }; e[X].apps['app.renewyourtv.launcher'].v = '2.5'; e[X].cfg = { config: { c1: '#112233' }, favoritas: ['com.stremio.one', 'com.mediatek.wwtv.tvcenter'] }; });
test('implementación: instalar, actualizar y quitar', async () => {
  P.abrir(fs.mkdtempSync(path.join(dir, 'p'))); conTv();
  const f = crea(); a.equal(P.anadir(f).resumen.length, 6); a.equal(P.todos()[0].nombre, 'Mi app');
  a.deepEqual(await P.estado(X), { 'org.ejemplo.tele': null });
  for (let i = 0; i < 2; i++) { // la segunda vez es una actualización y no debe perder cómo deshacer
    const r = await P.instalar(X, 'XIAOMI1', 'org.ejemplo.tele'); a.deepEqual([r.errores, r.avisos], [[], []]);
  }
  let t = leer()[X];
  a.deepEqual(await P.estado(X), { 'org.ejemplo.tele': '1.2' }); a.ok(t.apps['com.mediatek.wwtv.tvcenter'].des); a.ok(t.permisos.includes('android.permission.READ_TV_LISTINGS'));
  a.equal(t.set.enabled_accessibility_services, 'otra.app/.Servicio:org.ejemplo.tele/org.ejemplo.tele.Teclas');
  a.deepEqual(t.cfg, { config: { c1: '#112233' }, favoritas: ['com.stremio.one', 'org.ejemplo.tele'], appTv: { pkg: 'org.ejemplo.tele', extra: 'input' } });
  await P.quitar(X, 'XIAOMI1', 'org.ejemplo.tele'); t = leer()[X];
  a.equal('org.ejemplo.tele' in t.apps, false); a.equal(t.apps['com.mediatek.wwtv.tvcenter'].des, false); a.equal(t.set.enabled_accessibility_services, 'otra.app/.Servicio');
  a.deepEqual(t.cfg.favoritas, ['com.stremio.one', 'com.mediatek.wwtv.tvcenter']); a.equal(t.cfg.appTv.pkg, ''); a.deepEqual(datos.todo.implementaciones.XIAOMI1, {});
});
test('implementación: si algo no cuadra, no se quita la app de fábrica', async () => {
  P.abrir(fs.mkdtempSync(path.join(dir, 'p'))); conTv(); P.anadir(crea());
  await a.rejects(P.instalar(M, 'MIBOX1', 'org.ejemplo.tele'), /no es para este modelo/); a.equal('org.ejemplo.tele' in leer()[M].apps, false);
  cambia((e) => { e[X].sinPermisos = true; });
  const r = await P.instalar(X, 'XIAOMI1', 'org.ejemplo.tele'); a.equal(r.errores.length, 1); a.ok(!leer()[X].apps['com.mediatek.wwtv.tvcenter'].des);
  P.anadir(crea({}, 'PKG:com.otra.cosa 1')); cambia((e) => { delete e[X].apps['org.ejemplo.tele']; });
  await a.rejects(P.instalar(X, 'XIAOMI1', 'org.ejemplo.tele'), /no es la app/); a.equal('com.otra.cosa' in leer()[X].apps, false);
});
test('implementación: con un lanzador antiguo avisa y no desactiva nada', async () => {
  P.abrir(fs.mkdtempSync(path.join(dir, 'p'))); conTv(); cambia((e) => { e[X].apps['app.renewyourtv.launcher'].v = '2.4'; }); P.anadir(crea());
  const r = await P.instalar(X, 'XIAOMI1', 'org.ejemplo.tele'); a.match(r.errores[0], /actualiza antes/); a.ok(!leer()[X].apps['com.mediatek.wwtv.tvcenter'].des);
});
test('implementación: rechaza lo que no debe pedir', () => {
  P.validar(FICHA);
  const malos = [{ formato: 'x' }, { id: 'com.otra.app' }, { apps: [] }, { apps: [{ archivo: '../a.apk', pkg: 'org.ejemplo.tele' }] }, { apps: [{ archivo: 'a.apk', pkg: 'com.android.systemui' }], id: 'com.android.systemui' },
    { permisos: [{ pkg: 'org.ejemplo.tele', permiso: 'android.permission.WRITE_SECURE_SETTINGS' }] }, { permisos: [{ pkg: 'com.otra.app', permiso: 'android.permission.READ_TV_LISTINGS' }] },
    { accesibilidad: ['com.otra.app/.S'] }, { accesibilidad: ["org.ejemplo.tele/.S';reboot"] }, { desactivar: ['com.android.systemui'] }, { desactivar: ['com.google.android.tvlauncher'] }, { appTv: undefined }, { appTv: { pkg: 'org.ejemplo.tele', extra: 'a b' } },
    { desactivar: ['a.b;reboot'] }, { favoritas: ['com.otra.app'] }];
  for (const m of malos) a.throws(() => P.validar({ ...FICHA, ...m }), undefined, JSON.stringify(m));
  a.throws(() => P.validar(null));
});
