'use strict';
// Implementaciones: paquetes .rytv (un zip con paquete.json, los APK y un icono) que instalan y configuran una app propia.
// Un paquete solo puede pedir lo que se valida aquí: nunca lleva órdenes que ejecutar.
const fs = require('fs');
const os = require('os');
const path = require('path');
const { unzipSync, strFromU8 } = require('fflate');
const { shell, comillas } = require('./adb');
const { L } = require('./idioma');
const T = require('./tele');
const C = require('./catalogo');
const datos = require('./datos');

const PERMISOS = /^(android\.permission\.(READ_TV_LISTINGS|POST_NOTIFICATIONS|READ_EXTERNAL_STORAGE|WRITE_EXTERNAL_STORAGE|READ_MEDIA_(VIDEO|AUDIO|IMAGES)|RECORD_AUDIO)|com\.android\.providers\.tv\.permission\.READ_EPG_DATA)$/;
let carpeta = null;
const abrir = (base) => { carpeta = path.join(base, 'implementaciones'); };
const archivoDe = (id) => path.join(carpeta, `${T.exigirPaquete(id)}.rytv`);

const texto = (x, n) => (typeof x === 'string' ? x : '').replace(/[\0-\x1f\x7f]/g, ' ').trim().slice(0, n);
const mal = (que) => { throw new Error(L('El paquete no es válido: {0}', que)); };
const lista = (x, n) => { if (x === undefined) return []; if (!Array.isArray(x) || x.length > 30) mal(n); return x; };
/** «app/.Servicio» y «app/app.Servicio» son lo mismo. */
const largo = (c) => { const [p, k] = c.split('/'); return k?.startsWith('.') ? `${p}/${p}${k}` : c; };

function validar(o) {
  if (o?.formato !== 'renewyourtv-paquete' || o.version !== 1) throw new Error(L('Ese archivo no es una implementación de RenewYourTV'));
  const pkg = (p, n) => { if (typeof p !== 'string' || !C.PAQUETE.test(p)) mal(n); return p; };
  const apps = lista(o.apps, 'apps').map((x) => {
    if (typeof x?.archivo !== 'string' || !/^[\w-][\w.-]*\.apk$/i.test(x.archivo)) mal('apps');
    if (C.protegida(pkg(x.pkg, 'apps'))) mal(x.pkg);
    return { archivo: x.archivo, pkg: x.pkg };
  });
  if (!apps.length) mal('apps');
  const mias = new Set(apps.map((x) => x.pkg));
  const propia = (p, n) => { if (!mias.has(p)) mal(n); return p; };
  const r = {
    id: propia(o.id, 'id'), nombre: texto(o.nombre, 60) || mal('nombre'), versionApp: texto(o.versionApp, 20), descripcion: texto(o.descripcion, 400), apps,
    permisos: lista(o.permisos, 'permisos').map((x) => { if (!PERMISOS.test(x?.permiso)) mal(texto(x?.permiso, 80) || 'permisos'); return { pkg: propia(x.pkg, 'permisos'), permiso: x.permiso }; }),
    accesibilidad: lista(o.accesibilidad, 'accesibilidad').map((x) => { if (typeof x !== 'string' || !/^[\w.]+\/[\w.$]+$/.test(x)) mal('accesibilidad'); propia(x.split('/')[0], 'accesibilidad'); return largo(x); }),
    favoritas: lista(o.favoritas, 'favoritas').map((p) => propia(p, 'favoritas')),
    appTv: null,
    requiere: { sdk: Number.isInteger(o.requiere?.sdk) ? o.requiere.sdk : 0, instaladas: lista(o.requiere?.instaladas, 'requiere').map((p) => pkg(p, 'requiere')) },
  };
  if (o.appTv) {
    if (o.appTv.extra !== undefined && !/^[\w.]{1,60}$/.test(o.appTv.extra)) mal('appTv');
    r.appTv = { pkg: propia(o.appTv.pkg, 'appTv'), extra: o.appTv.extra || '' };
  }
  // Las apps de TV de fábrica solo se pueden desactivar si el paquete trae una que las sustituya.
  r.desactivar = lista(o.desactivar, 'desactivar').map((p) => { pkg(p, 'desactivar'); if (mias.has(p) || C.LANZADORES_DE_SERIE.includes(p) || (C.protegida(p) && !(r.appTv && C.APPS_TV.includes(p)))) mal(p); return p; });
  return r;
}

function leerZip(archivo, quiere) {
  if (!fs.existsSync(archivo)) throw new Error(L('No se encuentra el archivo'));
  if (fs.statSync(archivo).size > 1e9) throw new Error(L('El archivo es demasiado grande'));
  try { return unzipSync(fs.readFileSync(archivo), { filter: (f) => quiere(f.name) && f.originalSize < (/\.apk$/i.test(f.name) ? 1e9 : 1e6) }); }
  catch { throw new Error(L('El archivo está dañado o cifrado')); }
}
function leer(archivo) {
  const nombres = new Set();
  const z = leerZip(archivo, (n) => { nombres.add(n); return n === 'paquete.json' || n === 'icono.png'; });
  let o;
  try { o = JSON.parse(strFromU8(z['paquete.json']).replace(/^\uFEFF/, '')); } catch { o = null; }
  const p = validar(o);
  for (const x of p.apps) if (!nombres.has(x.archivo)) mal(x.archivo);
  const ico = z['icono.png'];
  p.icono = ico && Buffer.from(ico).readUInt32BE(0) === 0x89504e47 ? 'data:image/png;base64,' + Buffer.from(ico).toString('base64') : '';
  return p;
}

/** Lo que hará, en palabras, para enseñarlo antes de aceptar. */
const resumen = (p) => [
  L('Instalar o actualizar: {0}', p.apps.map((x) => x.pkg).join(', ')),
  p.permisos.length && L('Conceder permisos: {0}', p.permisos.map((x) => x.permiso.split('.').pop()).join(', ')),
  p.accesibilidad.length && L('Activar su servicio de accesibilidad, que puede ver las teclas del mando y la pantalla'),
  p.appTv && L('Abrirla con el botón Entrada del RenewYourTV Launcher'),
  p.favoritas.length && L('Añadirla a la fila de inicio'),
  p.desactivar.length && L('Desactivar, de forma reversible: {0}', p.desactivar.map((x) => C.nombre(x)).join(', ')),
].filter(Boolean);
const publico = (p) => ({ id: p.id, nombre: p.nombre, version: p.versionApp, descripcion: p.descripcion, icono: p.icono, resumen: resumen(p) });

function todos() {
  if (!fs.existsSync(carpeta)) return [];
  return fs.readdirSync(carpeta).filter((f) => f.endsWith('.rytv')).flatMap((f) => { try { return [publico(leer(path.join(carpeta, f)))]; } catch { return []; } }).sort((a, b) => a.nombre.localeCompare(b.nombre));
}
function anadir(archivo) {
  const p = leer(archivo);
  fs.mkdirSync(carpeta, { recursive: true });
  const d = archivoDe(p.id);
  if (path.resolve(archivo) !== path.resolve(d)) { fs.copyFileSync(archivo, d + '.tmp'); fs.renameSync(d + '.tmp', d); }
  return publico(p);
}
function olvidar(id) { fs.rmSync(archivoDe(id), { force: true }); return true; }

/** Versión instalada de cada implementación en una tele: { id: '3.1' | null }. */
async function estado(s) {
  const ids = todos().map((p) => p.id);
  if (!ids.length) return {};
  const t = await shell(s, ids.map((p, i) => `echo @@v${i}; pm path ${p}; dumpsys package ${p} | grep -m1 versionName`).join('; '));
  const x = T.secciones(t);
  return Object.fromEntries(ids.map((p, i) => [p, /^package:/m.test(x['v' + i] || '') ? (x['v' + i].match(/versionName=(\S+)/) || [])[1] || '?' : null]));
}

const instaladas = async (s, op = '') => new Set(T.leerPaquetes(await shell(s, `pm list packages${op}`)));
async function ponerAccesibilidad(s, quitar, poner) {
  const v = await shell(s, 'settings get secure enabled_accessibility_services');
  const antes = v && v !== 'null' ? v.split(':').filter(Boolean) : [];
  const l = [...antes.filter((x) => !quitar.has(largo(x))), ...poner];
  if (l.join(':') !== antes.join(':')) await shell(s, l.length ? `settings put secure enabled_accessibility_services ${comillas(l.join(':'))}` : 'settings delete secure enabled_accessibility_services');
  if (poner.length) await shell(s, 'settings put secure accessibility_enabled 1');
}

async function instalar(s, id, pid) {
  const archivo = archivoDe(pid), p = leer(archivo), X = require('./extras');
  const r = { hechas: [], errores: [], avisos: [] };
  const intenta = async (n, f) => { try { await f(); r.hechas.push(n); } catch (e) { r.errores.push(`${n}: ${e.message}`); } };
  const antes = await instaladas(s);
  if (p.requiere.sdk && Number(await shell(s, 'getprop ro.build.version.sdk')) < p.requiere.sdk) throw new Error(L('Necesita un Android más nuevo'));
  if (p.requiere.instaladas.some((x) => !antes.has(x))) throw new Error(L('Esta implementación no es para este modelo de tele'));

  // 1. Las apps. Si algo falla aquí, no se cambia nada más.
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'renewyourtv-'));
  try {
    const si = new Set(p.apps.map((x) => x.archivo));
    const z = leerZip(archivo, (n) => si.has(n));
    for (const x of p.apps) {
      const f = path.join(dir, x.archivo);
      fs.writeFileSync(f, z[x.archivo]);
      const a = await instaladas(s);
      await X.instalarPaquete(s, f);
      const d = await instaladas(s);
      const extra = [...d].filter((q) => !a.has(q) && q !== x.pkg);
      for (const q of extra) await T.desinstalar(s, q).catch(() => {});
      if (extra.length || !d.has(x.pkg)) throw new Error(L('El APK no es la app que dice el paquete: {0}', x.pkg));
    }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }

  const fichas = (datos.todo.implementaciones[id] ??= {});
  // Si la app no estaba (primera vez o tele formateada), la ficha anterior ya no vale.
  const g = antes.has(p.id) && fichas[p.id] ? fichas[p.id] : { desactivadas: [], sustituidas: {} };
  Object.assign(g, { nombre: p.nombre, version: p.versionApp, fecha: new Date().toISOString() });
  fichas[p.id] = g; datos.guardar();

  // 2. Permisos y servicio.
  for (const x of p.permisos) await intenta(L('Permiso {0}', x.permiso.split('.').pop()), async () => {
    const t = await shell(s, `pm grant ${x.pkg} ${x.permiso}`);
    if (/exception|error/i.test(t) && !/not a changeable permission type/i.test(t)) throw new Error(T.ultimaLinea(t.split('\n').find((l) => /exception|error/i.test(l))));
  });
  if (p.accesibilidad.length) await intenta(L('Servicio de accesibilidad'), async () => {
    await ponerAccesibilidad(s, new Set(p.accesibilidad), p.accesibilidad);
    const v = (await shell(s, 'settings get secure enabled_accessibility_services')).split(':').map(largo);
    if (!p.accesibilidad.every((x) => v.includes(x))) throw new Error(L('actívalo en la tele: Ajustes > Accesibilidad'));
  });

  // 3. Lanzador.
  if (p.appTv || p.favoritas.length) {
    if (!antes.has(T.LANZADOR)) r.avisos.push(L('Sin el RenewYourTV Launcher no se configuran el botón Entrada ni la fila de inicio. Instálalo desde «Personalizar» y repite'));
    else {
      if (p.appTv) await intenta(L('Botón Entrada'), () => T.ponerAppTv(s, p.appTv));
      if (p.favoritas.length) await intenta(L('Fila de inicio'), async () => {
        const f = (await T.leerConfig(s)).favoritas;
        const n = [...f];
        for (const x of p.favoritas.filter((q) => !f.includes(q))) {
          const i = n.findIndex((q) => p.desactivar.includes(q));
          if (i >= 0) { g.sustituidas[x] = n[i]; n[i] = x; } else n.push(x);
        }
        if (n.join() !== f.join()) await T.ponerFavoritas(s, n);
      });
    }
  }

  // 4. Lo último: solo se quita la app de fábrica si la nueva ha quedado bien.
  if (p.desactivar.length && r.errores.length) r.avisos.push(L('No se ha desactivado ninguna app porque algo ha fallado'));
  else {
    const act = await instaladas(s, ' -e');
    for (const x of p.desactivar.filter((q) => act.has(q))) await intenta(L('Desactivada {0}', C.nombre(x)), async () => { await T.desactivar(s, id, x, { tv: !!p.appTv }); if (!g.desactivadas.includes(x)) g.desactivadas.push(x); });
  }
  datos.guardar();
  return r;
}

async function quitar(s, id, pid) {
  const p = leer(archivoDe(pid));
  const g = datos.todo.implementaciones[id]?.[pid];
  // Primero vuelve lo de antes y solo al final se desinstala.
  const des = await instaladas(s, ' -d');
  for (const x of (g ? g.desactivadas : p.desactivar).filter((q) => des.has(q))) await T.activar(s, id, x);
  const mias = new Set(p.apps.map((x) => x.pkg));
  const hay = await instaladas(s);
  if (p.accesibilidad.length) await ponerAccesibilidad(s, new Set(p.accesibilidad), []);
  if (hay.has(T.LANZADOR) && (p.appTv || p.favoritas.length)) {
    const c = await T.leerConfig(s);
    if (c.appTv?.pkg && mias.has(c.appTv.pkg)) await T.ponerAppTv(s, { pkg: '', extra: '' });
    const n = [...new Set(c.favoritas.map((x) => (mias.has(x) ? g?.sustituidas?.[x] : x)).filter(Boolean))];
    if (n.join() !== c.favoritas.join()) await T.ponerFavoritas(s, n);
  }
  for (const x of p.apps) if (hay.has(x.pkg)) await T.desinstalar(s, x.pkg);
  if (g) { delete datos.todo.implementaciones[id][pid]; datos.guardar(); }
  return true;
}

module.exports = { abrir, validar, leer, todos, anadir, olvidar, estado, instalar, quitar };
