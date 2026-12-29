'use strict';
// Envoltorio de adb.exe. Usa un servidor propio (puerto 5038) para no interferir con otros programas.
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const { L } = require('./idioma');

const PUERTO = '5038';
let ejecutable = null;

function rutaAdb() {
  if (ejecutable) return ejecutable;
  const exe = process.platform === 'win32' ? 'adb.exe' : 'adb';
  const candidatos = [
    process.env.RENEWYOURTV_ADB,
    process.resourcesPath && path.join(process.resourcesPath, 'adb', exe),
    path.join(__dirname, '..', 'adb', exe),
    ...[process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT].filter(Boolean).map((d) => path.join(d, 'platform-tools', exe)),
    ...(process.env.PATH || '').split(path.delimiter).filter(Boolean).map((d) => path.join(d, exe)),
  ].filter(Boolean);
  ejecutable = candidatos.find((p) => fs.existsSync(p));
  if (!ejecutable) throw new Error(L('No se encuentra ADB. Ejecuta «npm run preparar»'));
  return ejecutable;
}

function adb(args, { timeout = 30000, binario = false } = {}) {
  return new Promise((resolve, reject) => {
    // RENEWYOURTV_ADB_FALSO: script que imita a adb, solo para las pruebas.
    const falso = process.env.RENEWYOURTV_ADB_FALSO;
    const p = falso
      ? spawn(process.execPath, [falso, ...args], { env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true })
      : spawn(rutaAdb(), ['-P', PUERTO, ...args], { windowsHide: true });
    const out = [];
    const err = [];
    let caducado = false;
    const t = setTimeout(() => { caducado = true; p.kill(); }, timeout);
    p.stdout.on('data', (d) => out.push(d));
    p.stderr.on('data', (d) => err.push(d));
    p.on('error', (e) => { clearTimeout(t); reject(e); });
    // 'exit' y no 'close': el servidor de adb hereda las tuberías y 'close' podría no llegar nunca.
    p.on('exit', (code) => setTimeout(() => {
      clearTimeout(t);
      if (caducado) return reject(new Error(L('La tele no responde (tiempo agotado)')));
      const o = Buffer.concat(out);
      resolve({ code, out: binario ? o : o.toString('utf8').replace(/\r/g, ''), err: Buffer.concat(err).toString('utf8').replace(/\r/g, '').trim() });
    }, 30));
  });
}

const comillas = (s) => `'${String(s).replace(/'/g, `'\\''`)}'`;

async function shell(serie, orden, op) {
  const r = await adb(['-s', serie, 'shell', orden], op);
  if (r.code !== 0 && /device .*not found|device offline|unauthorized|closed|no devices/i.test(r.err)) {
    throw new Error(/unauthorized/i.test(r.err) ? L('Falta aceptar la depuración en la tele') : L('La tele se ha desconectado'));
  }
  return (r.out + (r.err ? '\n' + r.err : '')).trim();
}

module.exports = { adb, shell, comillas };
