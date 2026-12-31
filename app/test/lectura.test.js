'use strict';
const test = require('node:test');
const a = require('node:assert/strict');
const { _: L } = require('../src/tele');
const red = require('../src/red');
const C = require('../src/catalogo');

test('lee la lista de paquetes', () => {
  a.deepEqual(L.leerPaquetes('package:com.a.b\n\nError: x\npackage:android'), ['com.a.b', 'android']);
});
test('nada de lo que el catálogo propone desactivar está protegido', () => {
  for (const [p, [n, d, nivel]] of Object.entries(C.PRESCINDIBLES)) { a.match(p, C.PAQUETE); a.equal(C.protegida(p), false, p); a.ok(n && d && ['segura', 'opcional'].includes(nivel), p); }
  for (const p of C.LANZADORES_DE_SERIE) a.equal(C.protegida(p), false, p);
});
test('protege lo imprescindible', () => {
  for (const p of ['android', 'com.android.systemui', 'com.android.tv.settings', 'com.google.android.gms', 'com.amazon.tv.launcher', 'com.mediatek.tvinput', 'com.android.providers.tv', 'app.renewyourtv.launcher', 'com.tcl.tvinput', 'com.sony.dtv.tvinput.external', 'com.nvidia.ota', 'com.marca.remotecontrol', 'org.droidtv.hdmicec']) a.ok(C.protegida(p), p);
});
test('disco, memoria, respuesta y archivos', () => {
  a.deepEqual(L.leerDf('Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/block/very/long\n  100 40 60 40% /data'), { total: 102400, usado: 40960, libre: 61440 });
  a.equal(L.leerDf('sin permiso'), null);
  a.equal(L.leerMemoria('MemTotal: 10 kB\nMemAvailable: 5 kB').libre, 5120);
  a.deepEqual(L.leerRespuesta('x\nBroadcast completed: result=1, data="eyJvayI6dHJ1ZX0="'), { ok: true });
  a.equal(L.leerRespuesta('Broadcast completed: result=0'), null);
  a.equal(L.leerArchivos('12 /sdcard/a b.apk\nstat: error\n12 /sdcard/a b.apk').length, 1);
});
test('no deja colar órdenes', () => {
  a.equal(L.textoParaInput("hola; rm -rf 'x'"), `'hola;%srm%s-rf%s'\\''x'\\'''`);
  a.throws(() => L.textoParaInput('señal'));
  a.equal(C.PAQUETE.test('com.a;reboot'), false);
  a.equal(L.rutaValida('/sdcard/../data/x'), false);
  a.equal(L.rutaValida('/data/x'), false);
});
test('red: descarta adaptadores virtuales y lee mDNS', () => {
  const i = (address) => [{ family: 'IPv4', internal: false, address }];
  a.deepEqual(red.subredesLocales({ Ethernet: i('192.168.7.80'), 'VMware Network Adapter VMnet8': i('192.168.99.1'), 'vEthernet (Default Switch)': i('172.20.0.1') }), ['192.168.7']);
  a.deepEqual(red.leerMdns('List of discovered mdns services\nadb-X\t_adb-tls-connect._tcp\t192.168.1.5:40001'), [{ nombre: 'adb-X', tipo: '_adb-tls-connect._tcp', direccion: '192.168.1.5:40001' }]);
});
test('detecta rastreadores de cualquier marca sin confundir lo demás', () => {
  for (const p of ['com.marca.tv.telemetry', 'com.x.analytics', 'com.tcl.bugreport']) a.ok(C.sospechosa(p), p);
  for (const p of ['com.netflix.ninja', 'com.android.tv.settings', 'com.x.tvinput.metrics']) a.equal(C.sospechosa(p), false, p);
});
test('red: tramos según la máscara', () => {
  const i = (address, netmask) => ({ e: [{ family: 'IPv4', internal: false, address, netmask }] });
  a.deepEqual(red.subredesLocales(i('10.0.5.9', '255.255.252.0')), ['10.0.4', '10.0.5', '10.0.6', '10.0.7']);
  a.deepEqual(red.subredesLocales(i('10.0.5.9', '255.0.0.0')), ['10.0.5']);
  a.deepEqual(red.subredesLocales(i('192.168.1.9', '255.255.255.0')), ['192.168.1']);
});
test('carpetas y paquetes divididos', () => {
  const X = require('../src/extras')._;
  a.deepEqual(X.leerCarpeta('regular file|5|1|/sdcard/b|c.txt\ndirectory|4096|1|/sdcard/Z\nstat: x').map((f) => f.nombre), ['Z', 'b|c.txt']);
  a.deepEqual(X.elegirTrozos(['base.apk', 'config.arm64_v8a.apk', 'config.armeabi_v7a.apk', 'config.x86.apk', 'config.es.apk', 'icon.png'], ['armeabi-v7a', 'armeabi']), ['base.apk', 'config.armeabi_v7a.apk', 'config.es.apk']);
  a.deepEqual(X.elegirTrozos(['splits/base-master.apk', 'splits/base-x86_64.apk', 'standalones/x.apk'], ['arm64-v8a']), ['splits/base-master.apk']);
});
test('los perfiles ajenos se limpian', () => {
  const X = require('../src/extras');
  const p = X.validarPerfil({ formato: 'renewyourtv-perfil', version: 1, ajustes: { dns: 'malo.com;reboot', animaciones: '0.5', otro: 1 }, desactivadas: ['com.a.b', 'com.android.systemui', 'x;reboot', 'com.google.android.tvlauncher'], config: { c1: 'red;}', c2: '#112233', tarjeta: 9999, otra: 1 }, favoritas: ['com.a.b', 5] });
  a.deepEqual(p.desactivadas, ['com.a.b']); a.deepEqual(p.ajustes, { animaciones: '0.5' }); a.deepEqual(p.config, { c2: '#112233', tarjeta: 260 }); a.deepEqual(p.favoritas, ['com.a.b']);
  a.throws(() => X.validarPerfil(null)); a.throws(() => X.validarPerfil({}));
});
test('todas las traducciones están completas', () => {
  const { textos } = require('../scripts/textos');
  const huecos = (x) => (x.match(/\{\d\}/g) || []).sort().join();
  for (const l of require('../src/idioma').disponibles().filter((x) => x !== 'es')) {
    const d = require(`../idiomas/${l}.json`);
    for (const t of textos()) { a.ok(d[t], `${l}: falta «${t}»`); a.equal(huecos(d[t]), huecos(t), t); }
  }
});
test('versiones: comparar y avisar solo si hay instalador', () => {
  const N = require('../src/novedad');
  for (const [x, y, r] of [['2.5', '2.6', true], ['2.9', '2.10', true], ['2.10', '2.9', false], ['1.3.0', 'v1.3', false], [undefined, '1.0', true]]) a.equal(N.anterior(x, y), r, `${x} ${y}`);
  const r = { tag_name: 'v1.4.0', assets: [{ name: 'RenewYourTV-1.4.0-Windows-Installer.exe' }] };
  a.deepEqual(N.elegir(r, '1.3.0', 'win32'), { version: '1.4.0' }); a.equal(N.elegir(r, '1.3.0', 'darwin'), null); a.equal(N.elegir(r, '1.4.0', 'win32'), null);
  a.equal(N.elegir({ ...r, prerelease: true }, '1.3.0', 'win32'), null); a.equal(N.elegir({ message: 'Not Found' }, '1.3.0', 'win32'), null);
});
test('la versión del lanzador coincide con el código y con el APK incluido', () => {
  const fs = require('fs'), path = require('path');
  const v = require('../src/tele').VERSION_LANZADOR;
  a.equal(fs.readFileSync(path.join(__dirname, '../../lanzador/app/build.gradle'), 'utf8').match(/versionName '([^']+)'/)[1], v);
  const z = require('fflate').unzipSync(fs.readFileSync(path.join(__dirname, '../recursos/RenewYourTVLauncher.apk')), { filter: (f) => f.name === 'AndroidManifest.xml' });
  const m = Buffer.from(z['AndroidManifest.xml']); a.ok(m.includes(Buffer.from(v, 'utf16le')) || m.includes(Buffer.from(v)));
});
test('uso del procesador entre dos lecturas', () => {
  const { usoCpu } = require('../src/extras')._;
  a.equal(usoCpu('cpu  0 0 0 0 0 0 0 0', 'cpu  30 5 5 50 10 0 0 0'), 40); a.equal(usoCpu('', ''), null); a.equal(usoCpu('cpu  1 1 1 1 1', 'cpu  1 1 1 1 1'), null);
});
