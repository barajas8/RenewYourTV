'use strict';
// Versiones: compara números y pregunta a GitHub si hay un RenewYourTV más nuevo. No envía ningún dato de las teles.
const REPO = 'barajas8/RenewYourTV';
const PAGINA = `https://github.com/${REPO}/releases/latest`;

const partes = (v) => String(v || '0').replace(/^v/, '').split('.').map((x) => parseInt(x, 10) || 0);
/** ¿La versión «a» es más antigua que «b»? 2.9 es anterior a 2.10. */
function anterior(a, b) {
  const x = partes(a), y = partes(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] || 0) !== (y[i] || 0)) return (x[i] || 0) < (y[i] || 0);
  return false;
}

const INSTALADOR = { win32: /\.exe$/i, darwin: /\.dmg$/i, linux: /\.AppImage$/i };
/** Versión nueva publicada, solo si ya tiene el instalador de este sistema. */
function elegir(r, actual, sistema) {
  if (!r || r.draft || r.prerelease || !/^v?\d+(\.\d+){1,3}$/.test(r.tag_name || '') || !anterior(actual, r.tag_name)) return null;
  return (r.assets || []).some((a) => INSTALADOR[sistema]?.test(a.name)) ? { version: r.tag_name.replace(/^v/, '') } : null;
}
async function consultar(actual) {
  try {
    const r = await fetch(`https://api.github.com/repos/${REPO}/releases/latest`, { headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'RenewYourTV' }, signal: AbortSignal.timeout(8000) });
    return r.ok ? elegir(await r.json(), actual, process.platform) : null;
  } catch { return null; } // sin internet no pasa nada
}
module.exports = { PAGINA, anterior, elegir, consultar };
