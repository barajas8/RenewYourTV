'use strict';
// Imita a adb con teles inventadas. Estado en el archivo RENEWYOURTV_FALSO_ESTADO.
const fs = require('fs');
const F = process.env.RENEWYOURTV_FALSO_ESTADO;
// Un proceso cada vez: todas las teles comparten el archivo y se pisarían los cambios.
const CERROJO = F + '.cerrojo';
for (let i = 0; ; i++) {
  try { fs.mkdirSync(CERROJO); break; } catch (e) { if (i > 2000) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5); }
}
process.on('exit', () => fs.rmdirSync(CERROJO));
const E = JSON.parse(fs.readFileSync(F, 'utf8'));
const out = (s) => fs.writeSync(1, s.endsWith('\n') ? s : s + '\n');
const fin = (c = 0) => { process.exit(c); };
const guarda = () => { fs.writeFileSync(F + process.pid, JSON.stringify(E)); fs.renameSync(F + process.pid, F); };
const args = process.argv.slice(2);
if (args[0] === 'connect') { out(E[args[1]] ? `connected to ${args[1]}` : 'failed to connect'); fin(); }
if (args[0] === 'mdns') { out('List of discovered mdns services'); fin(); }
if (args[0] !== '-s') fin();
const t = E[args[1]];
if (!t) { fs.writeSync(2, `error: device '${args[1]}' not found\n`); fin(1); }
if (t.sinPermiso) { fs.writeSync(2, 'error: device unauthorized.\n'); fin(1); }
const [cmd, ...r] = args.slice(2);
const LANZADOR = 'app.renewyourtv.launcher';
const home = () => {
  if (t.terco) return 'com.otro.launcher';
  if (t.amazon) return 'com.amazon.tv.launcher';
  const hay = (p) => t.apps[p] && !t.apps[p].des;
  return ['com.google.android.tvlauncher', t.home, LANZADOR].find(hay);
};
const lista = (f) => Object.entries(t.apps).filter(([, a]) => f(a)).map(([p]) => 'package:' + p).join('\n');
const sinComillas = (x) => x.replace(/'\\''/g, "'"); // como haría el shell de Android
function sh(c) {
  (t.ordenes ??= []).push(c);
  let m;
  if ((m = c.match(/^echo (\S+)$/))) return m[1];
  if ((m = c.match(/^getprop (\S+)/))) return t.props[m[1]] || '';
  if (/^df/.test(c)) return `Filesystem 1K-blocks Used Available Use% Mounted on\n/dev/block/data 5242880 ${5242880 - t.libre} ${t.libre} 50% /data`;
  if (/^cat .proc.meminfo/.test(c)) return `MemTotal:        2036012 kB\nMemFree: 100000 kB\nMemAvailable:     ${t.cerradas ? 1012345 : 812345} kB`;
  if (/uptime/.test(c)) return '90000.12 1000.0';
  if (/dumpsys power/.test(c)) return '  mWakefulness=Awake';
  if (/dumpsys package app.renewyourtv/.test(c)) return t.apps[LANZADOR] ? `    versionName=${t.apps[LANZADOR].v}` : '';
  if ((m = c.match(/^dumpsys package ([\w.]+)/))) return t.apps[m[1]]?.v ? `    versionName=${t.apps[m[1]].v}` : '';
  if ((m = c.match(/^pm grant (\S+) (\S+)/))) { (t.permisos ??= []).push(m[2]); return t.sinPermisos ? 'Exception occurred while executing: java.lang.SecurityException' : ''; }
  if (/^pm list packages$/.test(c)) return lista(() => true);
  if (/resolve-activity/.test(c)) return `priority=0 preferredOrder=0\n${home()}/.MainActivity`;
  if ((m = c.match(/set-home-activity ([\w.]+)/))) { t.home = m[1]; return 'Success'; }
  if (/query-activities/.test(c)) return Object.entries(t.apps).filter(([p, a]) => !a.des && /launcher/.test(p)).map(([p]) => `    ${p}/.MainActivity`).join('\n') + '\n    com.android.tv.settings/.system.FallbackHome';
  if (/^pm list packages -s/.test(c)) return lista((a) => a.sis);
  if (/^pm list packages -3/.test(c)) return lista((a) => !a.sis);
  if (/^pm list packages -d/.test(c)) return lista((a) => a.des);
  if (/^pm list packages -e/.test(c)) return lista((a) => !a.des);
  if (/diskstats/.test(c)) { const p = Object.keys(t.apps); return `Latency: 1ms\nPackage Names: ${JSON.stringify(p)}\nApp Sizes: ${JSON.stringify(p.map(() => 42e6))}\nApp Data Sizes: ${JSON.stringify(p.map(() => 9e6))}\nCache Sizes: ${JSON.stringify(p.map((_, i) => t.limpia ? 0 : i * 11e6))}`; }
  if ((m = c.match(/^pm disable-user --user 0 (\S+)/))) { t.apps[m[1]].des = true; return `Package ${m[1]} new state: disabled-user`; }
  if ((m = c.match(/^pm enable (\S+)/))) { if (!t.apps[m[1]]) return `Error: java.lang.IllegalArgumentException: Unknown package: ${m[1]}`; t.apps[m[1]].des = false; return `Package ${m[1]} new state: enabled`; }
  if (/^am kill-all/.test(c)) { t.cerradas = true; return ''; }
  if (/trim-caches/.test(c)) { t.limpia = true; t.libre += 400000; return ''; }
  if (/^find/.test(c)) return Object.entries(t.archivos).map(([f, n]) => `${n} ${f}`).join('\n');
  if (/^for f in/.test(c)) { // listado de una carpeta
    const d = sinComillas(c.match(/^for f in '(.+?)'\/\*/)[1]) + '/';
    const l = d === '/sdcard/' ? ['Download', 'Movies'].map((n) => `directory|4096|1700000000|${d}${n}`) : [];
    for (const [f, n] of Object.entries(t.archivos)) if (f.startsWith(d) && !f.slice(d.length).includes('/')) l.push(`regular file|${n}|1700000000|${f}`);
    return l.join('\n');
  }
  if (/^sm list-volumes/.test(c)) return 'public:8,1 mounted 1A2B-3C4D';
  if ((m = c.match(/^rm -r '(.+)'/))) { delete t.archivos[sinComillas(m[1])]; return ''; }
  if ((m = c.match(/^\[ -e '(.+)' \] && echo si/))) return sinComillas(m[1]) in t.archivos ? 'si' : '';
  if (/^head .*proc.stat/.test(c)) return (t.cpu = !t.cpu) ? 'cpu  1000 0 1000 8000 0 0 0 0 0 0' : 'cpu  1100 0 1050 8230 20 0 0 0 0 0';
  if (/^dumpsys meminfo/.test(c)) return 'Total RSS by process:\n    250,000K: system (pid 1)\n    180,500K: com.stremio.one (pid 20 / activities)\n     20,000K: com.stremio.one:web (pid 21)\n     90,000K: com.android.systemui (pid 3)\n     70,000K: org.xbmc.kodi (pid 4)\n     40,000K: com.miui.tv.analytics (pid 5)\n     30,000K: com.google.android.marvin.talkback (pid 6)\n\nTotal RSS by OOM adjustment:\n    9K: Native';
  if (/^dumpsys activity activities/.test(c)) return '  ResumedActivity: ActivityRecord{1 u0 org.xbmc.kodi/.Main t8}';
  if ((m = c.match(/^cmd appops set (\S+) RUN_ANY_IN_BACKGROUND (\w+)/))) { t.lim = (t.lim || []).filter((p) => p !== m[1]); if (m[2] === 'ignore' && !t.sinLimites) t.lim.push(m[1]); return ''; }
  if (/^cmd appops query-op/.test(c)) return (t.lim || []).join('\n') || 'No operations.';
  if ((m = c.match(/^pm path (\S+)/))) return t.apps[m[1]] ? `package:/data/app/${m[1]}/base.apk` : '';
  if (/^pm clear (\S+)/.test(c)) return 'Success';
  if (/^am start .*VIEW/.test(c)) return /noexiste/.test(c) ? 'Error: Activity not started, unable to resolve Intent' : 'Starting: Intent { }';
  if ((m = c.match(/^stat -c %s '(.+)'/))) return String(t.archivos[sinComillas(m[1])]);
  if ((m = c.match(/^rm '(.+)'/))) { delete t.archivos[sinComillas(m[1])]; return ''; }
  if ((m = c.match(/^settings get (\w+) (\S+)/))) return t.set[m[2]] ?? 'null';
  if ((m = c.match(/^settings put (\w+) (\S+) (.+)$/))) { t.set[m[2]] = m[3].replace(/^'|'$/g, ''); return ''; }
  if ((m = c.match(/^settings delete (\w+) (\S+)/))) { delete t.set[m[2]]; return ''; }
  if (/^if \[/.test(c)) return t.set.private_dns_mode === 'hostname' ? t.set.private_dns_specifier : 'auto';
  if (/^am broadcast/.test(c)) {
    const orden = c.match(/orden (\w+)/)[1], d = JSON.parse(Buffer.from(c.match(/datos (\S+)/)[1], 'base64'));
    if (!t.apps[LANZADOR] || parseFloat(t.apps[LANZADOR].v) < 2) return 'Broadcast completed: result=0';
    let o = { ok: true };
    if (orden === 'guardar') { t.cfg = { ...t.cfg, ...(d.config && { config: d.config }), ...(d.favoritas && { favoritas: d.favoritas }) }; o = { ...t.cfg, ok: true }; }
    if (orden === 'leer') o = { config: {}, favoritas: ['com.stremio.one', 'org.xbmc.kodi', 'com.netflix.ninja'], ...(parseFloat(t.apps[LANZADOR].v) >= 2.5 && { appTv: { pkg: '', extra: '' } }), ...t.cfg, ok: true };
    if (orden === 'apptv') t.cfg = { ...t.cfg, appTv: d };
    if (orden === 'apps') o.apps = Object.entries(t.apps).filter(([, a]) => a.n).map(([pkg, a]) => ({ pkg, nombre: a.n }));
    if (orden === 'imagenes') o.imagenes = Object.fromEntries(d.pkgs.filter((p) => p === 'com.stremio.one').map((p) => [p, { banner: false, datos: fs.readFileSync(require('path').join(__dirname, '..', 'ui', 'icono.png')).toString('base64') }]));
    return `Broadcasting: Intent { ... }\nBroadcast completed: result=1, data="${Buffer.from(JSON.stringify(o)).toString('base64')}"`;
  }
  return '';
}
if (cmd === 'get-state') out('device');
else if (cmd === 'shell') {
  const c = r.join(' ');
  const partes = /^(find|if |for |\[ )/.test(c) ? [c] : c.split(/; (?!then|else|fi)/);
  out(partes.map(sh).filter((x) => x !== '').join('\n'));
  guarda();
} else if (cmd === 'install') {
  const m = fs.readFileSync(r[1]).subarray(0, 100).toString().match(/^PKG:(\S+) (\S+)/); // APK de mentira de las pruebas
  if (m) t.apps[m[1]] = { v: m[2], n: m[1] }; else t.apps[LANZADOR] = { v: require('../src/tele').VERSION_LANZADOR };
  guarda(); out('Success');
}
else if (cmd === 'install-multiple') { t.trozos = r.slice(1).map((f) => fs.readFileSync(f, 'utf8')); guarda(); out('Success'); }
else if (cmd === 'push') { t.archivos[r[1] + require('path').basename(r[0])] = fs.statSync(r[0]).size; guarda(); out('1 file pushed'); }
else if (cmd === 'uninstall') { delete t.apps[r[0]]; guarda(); out('Success'); }
else if (cmd === 'pull') { fs.writeFileSync(r[1], Buffer.alloc(t.copiaRota ? 1 : t.archivos[r[0]] || 10)); out('1 file pulled'); }
else if (cmd === 'exec-out') { fs.writeSync(1, 'Init wrapper sys mutex successful. Pid:15181\n'); fs.writeSync(1, fs.readFileSync(require('path').join(__dirname, '..', 'ui', 'icono.png'))); }
fin();
