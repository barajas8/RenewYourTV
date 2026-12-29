'use strict';
// Descarga ADB (platform-tools oficiales de Google) para este sistema en app/adb.
const fs = require('fs');
const path = require('path');
const { unzipSync } = require('fflate');
const so = { win32: 'windows', darwin: 'darwin', linux: 'linux' }[process.platform];
const dir = path.join(__dirname, '..', 'adb');
const exe = path.join(dir, process.platform === 'win32' ? 'adb.exe' : 'adb');
(async () => {
  if (fs.existsSync(exe)) return console.log('ADB ya está preparado');
  if (!so) throw new Error('Sistema no admitido: ' + process.platform);
  const r = await fetch(`https://dl.google.com/android/repository/platform-tools-latest-${so}.zip`);
  if (!r.ok) throw new Error('No se pudo descargar ADB: ' + r.status);
  const quiero = /^platform-tools\/(adb(\.exe)?|AdbWin(Usb)?Api\.dll|NOTICE\.txt|lib64\/.+)$/;
  const z = unzipSync(new Uint8Array(await r.arrayBuffer()), { filter: (f) => quiero.test(f.name) });
  for (const [n, d] of Object.entries(z)) {
    const f = path.join(dir, n.replace('platform-tools/', ''));
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, d);
  }
  if (process.platform !== 'win32') fs.chmodSync(exe, 0o755);
  console.log('ADB listo en', dir);
})().catch((e) => { console.error(e.message); process.exit(1); });
