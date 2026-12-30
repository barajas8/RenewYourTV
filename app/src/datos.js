'use strict';
// Guarda las teles conocidas, los rangos de red y el historial de cambios (para poder deshacerlos).
const fs = require('fs');
const path = require('path');

let archivo = null;
let d = null;
const vacio = () => ({ rangos: [], teles: {}, desactivadas: {}, temas: [], implementaciones: {}, idioma: '' });

function abrir(carpeta) {
  fs.mkdirSync(carpeta, { recursive: true });
  archivo = path.join(carpeta, 'renewyourtv.json');
  d = vacio();
  if (fs.existsSync(archivo)) {
    try { d = { ...d, ...JSON.parse(fs.readFileSync(archivo, 'utf8').replace(/^\uFEFF/, '')) }; }
    catch { fs.copyFileSync(archivo, archivo + '.estropeado'); }
  }
  return d;
}
function guardar() {
  fs.writeFileSync(archivo + '.tmp', JSON.stringify(d, null, 2));
  fs.renameSync(archivo + '.tmp', archivo);
}
function anotarDesactivada(id, pkg) { (d.desactivadas[id] ??= {})[pkg] ??= new Date().toISOString(); guardar(); }
function borrarDesactivada(id, pkg) { if (d.desactivadas[id]) { delete d.desactivadas[id][pkg]; guardar(); } }

module.exports = { abrir, guardar, anotarDesactivada, borrarDesactivada, get todo() { return d; } };
