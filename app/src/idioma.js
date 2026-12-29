'use strict';
// El texto en español es la clave; cada idiomas/xx.json lo traduce. Para añadir un idioma basta con otro archivo.
const fs = require('fs');
const path = require('path');
const CARPETA = path.join(__dirname, '..', 'idiomas');
let actual = 'es';
let dic = {};

const disponibles = () => ['es', ...fs.readdirSync(CARPETA).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -5))];
function usar(l) {
  const base = String(l || 'en').slice(0, 2).toLowerCase();
  actual = disponibles().includes(base) ? base : 'en';
  dic = actual === 'es' ? {} : JSON.parse(fs.readFileSync(path.join(CARPETA, actual + '.json'), 'utf8'));
  return actual;
}
const L = (es, ...v) => (dic[es] ?? es).replace(/\{(\d)\}/g, (m, i) => v[i] ?? '');
module.exports = { L, usar, disponibles, get actual() { return actual; }, get dic() { return dic; } };
