'use strict';
// Crea una implementación .rytv a partir de una carpeta con paquete.json, los APK y, si se quiere, icono.png.
// Uso: node scripts/crear-paquete.js <carpeta> [salida.rytv]
const fs = require('fs');
const path = require('path');
const { zipSync } = require('fflate');
const P = require('../src/paquetes');

const [carpeta, salida] = process.argv.slice(2);
if (!carpeta) { console.error('Uso: node scripts/crear-paquete.js <carpeta> [salida.rytv]'); process.exit(1); }
const lee = (n) => fs.readFileSync(path.join(carpeta, n));
const p = P.validar(JSON.parse(lee('paquete.json').toString('utf8').replace(/^\uFEFF/, '')));
const z = { 'paquete.json': lee('paquete.json') };
for (const x of p.apps) z[x.archivo] = [lee(x.archivo), { level: 0 }]; // los APK ya van comprimidos
if (fs.existsSync(path.join(carpeta, 'icono.png'))) z['icono.png'] = [lee('icono.png'), { level: 0 }];
const f = path.resolve(salida || path.join(carpeta, `${p.nombre.replace(/[^\p{L}\p{N} _-]/gu, '_')}-${p.versionApp || '1'}.rytv`));
fs.writeFileSync(f, zipSync(z));
P.leer(f);
console.log('Creado:', f);
