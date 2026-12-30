'use strict';
// Lista los textos traducibles del código. «node scripts/textos.js xx» muestra los que faltan en idiomas/xx.json.
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..');
const lee = (f) => fs.readFileSync(path.join(raiz, f), 'utf8');
const limpia = (x) => x.replace(/\\'/g, "'").replace(/\\\\/g, '\\');

function textos() {
  const r = new Set();
  for (const f of ['main.js', 'src/tele.js', 'src/extras.js', 'src/paquetes.js', 'src/adb.js', 'src/catalogo.js']) for (const m of lee(f).matchAll(/\bL\('((?:[^'\\]|\\.)+)'/g)) r.add(limpia(m[1]));
  const C = require('../src/catalogo');
  for (const [n, d] of Object.values(C.PRESCINDIBLES)) { r.add(n); r.add(d); }
  for (const n of Object.values(C.NOMBRES)) r.add(n);
  for (const m of lee('src/tele.js').matchAll(/INSTALL_\w+: '([^']+)'/g)) r.add(m[1]);
  r.add('Detectada por su nombre: comprueba qué es antes de desactivarla');
  for (const k of Object.keys(require('../src/tele').AJUSTES)) r.add(k);
  for (const m of lee('ui/index.html').matchAll(/<(?:button|span)[^>]*>([^<]+)</g)) r.add(m[1]);
  for (const f of ['ui/app.js', 'ui/extras.js']) for (const m of lee(f).matchAll(/'((?:[^'\\\n]|\\.)*)'/g)) {
    const t = limpia(m[1]);
    // Textos visibles: empiezan por mayúscula o signo, o llevan huecos o tildes. El resto son clases, selectores y claves.
    if ((/^[¿«A-ZÁÉÍÓÚÑ]/.test(t) && /[a-zá-ú]{2}/.test(t) && !/^(Arrow|Enter$|Escape$|Home$|Consolas)/.test(t)) || /\{\d\}/.test(t) || (/[áéíóúñ]/.test(t) && !/[#<>=]/.test(t))) r.add(t);
  }
  for (const t of ['es el inicio', 'no es el inicio', 'sin instalar', 'se cerrarán las apps en segundo plano', 'ninguna tele conectada', 'aspecto y favoritas del lanzador']) r.add(t);
  return [...r];
}
module.exports = { textos };
if (require.main === module) {
  const l = process.argv[2];
  const d = l && fs.existsSync(path.join(raiz, 'idiomas', l + '.json')) ? JSON.parse(lee(`idiomas/${l}.json`)) : {};
  console.log(JSON.stringify(textos().filter((t) => !(t in d)), null, 0).replace(/","/g, '",\n"'));
}
