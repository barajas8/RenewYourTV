'use strict';
const { app, BrowserWindow, ipcMain, dialog, nativeImage, shell: sistema, Menu } = require('electron');
const path = require('path');
const fs = require('fs');
const datos = require('./src/datos');
const red = require('./src/red');
const T = require('./src/tele');
const C = require('./src/catalogo');
const X = require('./src/extras');
const P = require('./src/paquetes');
const N = require('./src/novedad');
const idioma = require('./src/idioma');
const { L } = idioma;
const { adb } = require('./src/adb');

// Modo portátil: si junto al programa hay una carpeta «datos», todo se guarda ahí.
const PORTATIL = path.join(path.dirname(process.execPath), 'datos');
const base = process.env.RENEWYOURTV_DATOS || (!app.isPackaged ? path.join(__dirname, 'datos') : fs.existsSync(PORTATIL) ? PORTATIL : path.join(app.getPath('appData'), 'RenewYourTV'));
fs.mkdirSync(base, { recursive: true });
app.setPath('userData', path.join(base, 'navegador'));
const COPIAS = path.join(base, 'copias');
const FONDO = path.join(base, 'fondo-nuevo.jpg');
const APK = app.isPackaged ? path.join(process.resourcesPath, 'RenewYourTVLauncher.apk') : path.join(__dirname, 'recursos', 'RenewYourTVLauncher.apk');

let ventana;
const ids = new Map(); // dirección ADB -> identificador permanente de la tele

async function ficha(serie) {
  const ip = serie.split(':')[0];
  try {
    const i = await T.info(serie);
    ids.set(serie, i.id);
    const vieja = datos.todo.teles[i.id] || {};
    datos.todo.teles[i.id] = { alias: vieja.alias || '', nombre: i.nombre, modelo: i.modelo, direccion: serie };
    datos.guardar();
    return { serie, ip, id: i.id, estado: 'lista', alias: vieja.alias || '', ...i, desactivadas: Object.keys(datos.todo.desactivadas[i.id] || {}).length };
  } catch (e) { return { serie, ip, id: serie, estado: 'desconectada', nombre: ip, error: e.message }; }
}

async function conectarYLeer(serie) {
  const e = await T.conectar(serie).catch(() => 'desconectada');
  if (e === 'lista') return ficha(serie);
  const [id, g] = Object.entries(datos.todo.teles).find(([, x]) => x.direccion === serie) || [serie, {}];
  return { serie, ip: serie.split(':')[0], id, estado: e, nombre: g.nombre || serie.split(':')[0], alias: g.alias || '', modelo: g.modelo || '' };
}

const validarDireccion = (d) => {
  const m = String(d).trim().match(/^(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?$/);
  if (!m || m[1].split('.').some((x) => x > 255) || m[2] > 65535) throw new Error(L('Escribe una IP válida, por ejemplo 192.168.1.50'));
  return `${m[1]}:${m[2] || 5555}`;
};
const idDe = async (s) => { if (!ids.has(s)) ids.set(s, (await T.info(s)).id); return ids.get(s); };

const api = {
  async buscar() {
    const guardadas = Object.values(datos.todo.teles).map((t) => t.direccion);
    const [r, m] = await Promise.all([
      red.escanear([...new Set([...red.subredesLocales(), ...datos.todo.rangos])], guardadas.map((d) => d.split(':')[0])),
      red.mdns(),
    ]);
    const series = new Set([...r.conAdb.map((ip) => `${ip}:5555`), ...m.filter((x) => x.tipo === '_adb-tls-connect._tcp').map((x) => x.direccion)]);
    const vivas = await Promise.all([...series].map(conectarYLeer));
    const salida = new Map();
    for (const t of vivas) if (!salida.has(t.id) || t.estado === 'lista') salida.set(t.id, t);
    for (const ip of r.sinAdb) if (![...salida.values()].some((t) => t.ip === ip)) {
      const g = Object.values(datos.todo.teles).find((t) => t.direccion.startsWith(ip + ':'));
      salida.set(ip, { serie: ip, ip, id: ip, estado: 'sin-depuracion', nombre: g ? g.alias || g.nombre : L('Android TV en {0}', ip) });
    }
    for (const [id, g] of Object.entries(datos.todo.teles)) {
      const ip = g.direccion.split(':')[0];
      if (!salida.has(id) && ![...salida.values()].some((t) => t.ip === ip)) salida.set(id, { serie: g.direccion, ip, id, estado: 'desconectada', nombre: g.nombre, alias: g.alias, modelo: g.modelo });
    }
    return [...salida.values()];
  },
  conectar: (d) => conectarYLeer(validarDireccion(d)),
  refrescar: (s) => conectarYLeer(s),
  async emparejar(d, codigo) {
    if (!/^\d{6}$/.test(codigo)) throw new Error(L('El código tiene 6 cifras'));
    const r = await adb(['pair', validarDireccion(d), codigo], { timeout: 20000 });
    if (!/Successfully paired/i.test(r.out)) throw new Error(L('No se pudo emparejar: revisa la IP, el puerto y el código'));
    return true;
  },
  olvidar(id) { delete datos.todo.teles[id]; datos.guardar(); return true; },
  alias(id, a) { if (datos.todo.teles[id]) { datos.todo.teles[id].alias = String(a).trim().slice(0, 40); datos.guardar(); } return true; },
  rangos: () => ({ locales: red.subredesLocales(), extra: datos.todo.rangos }),
  guardarRangos(l) {
    const r = l.map((x) => String(x).trim()).filter(Boolean).map((x) => {
      const m = x.match(/^(\d{1,3}\.\d{1,3}\.\d{1,3})(\.(\d{1,3}|x|\*)(\/24)?)?$/);
      if (!m || m[1].split('.').some((n) => n > 255)) throw new Error(L('Red no válida: {0}', x));
      return m[1];
    });
    datos.todo.rangos = [...new Set(r)]; datos.guardar(); return datos.todo.rangos;
  },

  apps: (s) => T.apps(s),
  abribles: (s) => T.abribles(s),
  desactivar: async (s, p) => T.desactivar(s, await idDe(s), p),
  activar: async (s, p) => T.activar(s, await idDe(s), p),
  desinstalar: (s, p) => T.desinstalar(s, p),
  abrir: (s, p) => T.abrir(s, p),
  cerrar: (s, p) => T.cerrar(s, p),
  instalar: (s, archivo) => X.instalarPaquete(s, archivo),
  copiarApk: (s, p, dir) => X.copiarApk(s, p, dir),
  borrarDatos: (s, p) => X.borrarDatos(s, p),
  analizar: (s) => T.analizar(s),
  limpiar: async (s, op) => T.limpiar(s, await idDe(s), op, COPIAS),
  abrirCopias() { fs.mkdirSync(COPIAS, { recursive: true }); return sistema.openPath(COPIAS); },

  ponerLanzador: async (s) => T.ponerLanzador(s, await idDe(s), APK),
  quitarLanzador: async (s) => T.quitarLanzador(s, await idDe(s)),
  leerConfig: async (s) => { const c = await T.leerConfig(s); return { config: X.normalizar(c.config), favoritas: c.favoritas }; },
  guardarConfig: (s, c, conFondo) => T.guardarConfig(s, { ...c, config: X.normalizar(c.config) }, conFondo ? FONDO : null),
  imagenes: (s, p) => T.imagenes(s, p),
  temas: () => datos.todo.temas,
  guardarTemas(t) { datos.todo.temas = t; datos.guardar(); return true; },

  tecla: (s, k) => T.tecla(s, k),
  escribir: (s, t) => T.escribir(s, t),
  captura: async (s) => (await T.captura(s)).toString('base64'),
  async guardarCaptura(s) {
    const png = await T.captura(s);
    const r = await dialog.showSaveDialog(ventana, { defaultPath: `captura-${Date.now()}.png`, filters: [{ name: 'PNG', extensions: ['png'] }] });
    if (r.canceled) return null;
    fs.writeFileSync(r.filePath, png);
    return r.filePath;
  },
  reiniciar: (s) => T.reiniciar(s),
  leerAjustes: (s) => T.leerAjustes(s),
  ponerAjuste: (s, k, v) => T.ponerAjuste(s, k, v),
  renombrar: (s, n) => T.renombrar(s, n),

  optimizable: (s) => X.optimizable(s),
  optimizar: async (s, op) => X.optimizar(s, await idDe(s), op),
  limitar: (s, p, si) => X.limitar(s, p, si),
  enlace: (s, u) => X.abrirEnlace(s, u),
  consola: (s, o) => X.consola(s, o),
  async grabar(s, seg) {
    const r = await dialog.showSaveDialog(ventana, { defaultPath: `tv-${Date.now()}.mp4`, filters: [{ name: 'MP4', extensions: ['mp4'] }] });
    return r.canceled ? null : X.grabar(s, seg, r.filePath);
  },

  unidades: (s) => X.unidades(s),
  carpeta: (s, r) => X.carpeta(s, r),
  subir: (s, archivos, r) => X.subir(s, archivos, r),
  bajar: (s, r, dir) => X.bajar(s, r, dir),
  borrar: (s, r) => X.borrar(s, r),
  crearCarpeta: (s, r, n) => X.crearCarpeta(s, r, n),
  async elegirArchivos() { return (await dialog.showOpenDialog(ventana, { properties: ['openFile', 'multiSelections'] })).filePaths; },
  async elegirCarpeta() { return (await dialog.showOpenDialog(ventana, { properties: ['openDirectory', 'createDirectory'] })).filePaths[0] || null; },

  async exportarPerfil(s, nombre) {
    const p = await X.crearPerfil(s, nombre);
    const r = await dialog.showSaveDialog(ventana, { defaultPath: `${nombre.replace(/[^\p{L}\p{N} _-]/gu, '_')}.renewyourtv.json`, filters: [{ name: 'RenewYourTV', extensions: ['json'] }] });
    if (r.canceled) return null;
    fs.writeFileSync(r.filePath, JSON.stringify(p, null, 2));
    return r.filePath;
  },
  crearPerfil: (s, nombre) => X.crearPerfil(s, nombre),
  async abrirPerfil() {
    const r = await dialog.showOpenDialog(ventana, { properties: ['openFile'], filters: [{ name: 'RenewYourTV', extensions: ['json'] }] });
    if (r.canceled) return null;
    let o;
    try { o = JSON.parse(fs.readFileSync(r.filePaths[0], 'utf8')); } catch { o = null; }
    const p = X.validarPerfil(o);
    return { ...p, nombres: p.desactivadas.map(C.nombre) };
  },
  aplicarPerfil: async (s, p) => X.aplicarPerfil(s, await idDe(s), p),

  novedad: () => N.consultar(app.getVersion()),
  abrirNovedad: () => sistema.openExternal(N.PAGINA),

  implementaciones: () => P.todos(),
  async anadirImplementacion(archivo) {
    let f = archivo;
    if (!f) {
      const r = await dialog.showOpenDialog(ventana, { properties: ['openFile'], filters: [{ name: 'RenewYourTV', extensions: ['rytv'] }] });
      if (r.canceled) return null;
      f = r.filePaths[0];
    }
    return P.anadir(f);
  },
  olvidarImplementacion: (id) => P.olvidar(id),
  estadoImplementaciones: (s) => P.estado(s),
  ponerImplementacion: async (s, p) => P.instalar(s, await idDe(s), p),
  quitarImplementacion: async (s, p) => P.quitar(s, await idDe(s), p),

  idioma: () => ({ actual: idioma.actual, dic: idioma.dic, disponibles: idioma.disponibles(), version: app.getVersion() }),
  cambiarIdioma(l) { datos.todo.idioma = idioma.usar(l); datos.guardar(); return true; },

  historial: () => Object.entries(datos.todo.desactivadas).filter(([, x]) => Object.keys(x).length).map(([id, x]) => ({
    id, nombre: datos.todo.teles[id]?.alias || datos.todo.teles[id]?.nombre || id,
    apps: Object.entries(x).map(([pkg, fecha]) => ({ pkg, fecha, nombre: C.nombre(pkg) })),
  })),

  async elegirApks() {
    const r = await dialog.showOpenDialog(ventana, { properties: ['openFile', 'multiSelections'], filters: [{ name: 'Android', extensions: ['apk', 'apks', 'xapk', 'apkm'] }] });
    return r.filePaths;
  },
  async elegirFondo() {
    const r = await dialog.showOpenDialog(ventana, { properties: ['openFile'], filters: [{ name: L('Imágenes'), extensions: ['jpg', 'jpeg', 'png'] }] });
    if (r.canceled) return null;
    let img = nativeImage.createFromPath(r.filePaths[0]);
    if (img.isEmpty()) throw new Error(L('No se puede leer esa imagen'));
    // Recorte centrado a 16:9 y 1080p: es lo que muestra la tele.
    const { width: w, height: h } = img.getSize();
    const cw = Math.min(w, Math.round(h * 16 / 9)), ch = Math.min(h, Math.round(w * 9 / 16));
    img = img.crop({ x: Math.floor((w - cw) / 2), y: Math.floor((h - ch) / 2), width: cw, height: ch });
    if (cw > 1920) img = img.resize({ width: 1920, height: 1080, quality: 'best' });
    fs.writeFileSync(FONDO, img.toJPEG(88));
    return img.resize({ width: 960 }).toDataURL();
  },
};

ipcMain.handle('api', async (ev, metodo, args) => {
  if (ev.senderFrame !== ventana.webContents.mainFrame || !Object.hasOwn(api, metodo)) return { error: 'Petición no permitida' };
  try { return { valor: await api[metodo](...args) }; } catch (e) { return { error: e.message || String(e) }; }
});

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (ventana) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); } });
  app.whenReady().then(() => {
    datos.abrir(base);
    P.abrir(base);
    idioma.usar(process.env.RENEWYOURTV_IDIOMA || datos.todo.idioma || app.getLocale());
    if (process.platform !== 'darwin') Menu.setApplicationMenu(null); // en macOS el menú da los atajos de copiar y pegar
    ventana = new BrowserWindow({
      width: 1300, height: 860, minWidth: 980, minHeight: 640, backgroundColor: '#140406', title: 'RenewYourTV', show: false,
      icon: path.join(__dirname, 'ui', 'icono.png'),
      webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, nodeIntegration: false },
    });
    ventana.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    ventana.webContents.on('will-navigate', (e) => e.preventDefault());
    ventana.once('ready-to-show', () => { if (!process.env.RENEWYOURTV_PRUEBA) ventana.show(); });
    ventana.loadFile(path.join(__dirname, 'ui', 'index.html'));
    if (process.env.RENEWYOURTV_PRUEBA && !app.isPackaged) require('./test/visual')(ventana, app);
  });
  app.on('window-all-closed', () => app.quit());
  let cerrado = false;
  app.on('will-quit', (e) => {
    if (cerrado) return;
    e.preventDefault();
    // Solo se cierra el servidor ADB propio (puerto 5038).
    Promise.race([adb(['kill-server'], { timeout: 3000 }).catch(() => {}), new Promise((r) => setTimeout(r, 3000))]).then(() => { cerrado = true; app.quit(); });
  });
}
