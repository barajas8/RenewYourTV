'use strict';
// Búsqueda de Android TV en la red.
const net = require('net');
const os = require('os');
const { adb } = require('./adb');

const VIRTUAL = /vmware|virtualbox|vethernet|hyper-v|wsl|docker|tailscale|zerotier|loopback|^(br-|virbr|veth|utun|tun|tap|awdl|llw)/i;

function subredesLocales(interfaces = os.networkInterfaces()) {
  const r = new Set();
  for (const [nombre, dirs] of Object.entries(interfaces)) {
    if (VIRTUAL.test(nombre)) continue;
    for (const d of dirs) {
      if (d.family === 'IPv4' && !d.internal && !d.address.startsWith('169.254.')) {
        const [a, b, c] = d.address.split('.').map(Number);
        // Redes de hasta 1022 equipos (/22) enteras; en las mayores, solo el tramo del PC.
        const m = d.netmask ? Number(d.netmask.split('.')[2]) : 255;
        const n = d.netmask?.startsWith('255.255.') && m >= 252 ? 256 - m : 1;
        for (let i = 0; i < n; i++) r.add(`${a}.${b}.${(n > 1 ? c & m : c) + i}`);
      }
    }
  }
  return [...r];
}

function puertoAbierto(ip, puerto, ms) {
  return new Promise((res) => {
    const s = net.connect({ host: ip, port: puerto });
    const fin = (v) => { s.destroy(); res(v); };
    s.setTimeout(ms, () => fin(false));
    s.on('connect', () => fin(true));
    s.on('error', () => fin(false));
  });
}

async function enParalelo(lista, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, lista.length) }, async () => {
    while (i < lista.length) await fn(lista[i++]);
  }));
}

/** 5555 = ADB activado. 6466 = servicio del mando de Android TV: es una tele, pero sin depuración. */
async function escanear(prefijos, ipsSueltas = [], ms = 900) {
  const ips = new Set(ipsSueltas);
  for (const p of prefijos) for (let n = 1; n < 255; n++) ips.add(`${p}.${n}`);
  const conAdb = new Set();
  const android = new Set();
  const trabajo = [...ips].flatMap((ip) => [[ip, 5555], [ip, 6466]]);
  await enParalelo(trabajo, 200, async ([ip, puerto]) => {
    if (await puertoAbierto(ip, puerto, ms)) (puerto === 5555 ? conAdb : android).add(ip);
  });
  return { conAdb: [...conAdb], sinAdb: [...android].filter((ip) => !conAdb.has(ip)) };
}

/** Teles con "Depuración inalámbrica" (Android 11+) que se anuncian solas y usan un puerto variable. */
async function mdns() {
  try { return leerMdns((await adb(['mdns', 'services'], { timeout: 6000 })).out); } catch { return []; }
}
function leerMdns(txt) {
  const r = [];
  for (const l of txt.split('\n')) {
    const m = l.match(/^(\S+)\s+(_adb[\w-]*\._tcp)\.?\s+(\d+\.\d+\.\d+\.\d+:\d+)/);
    if (m) r.push({ nombre: m[1], tipo: m[2], direccion: m[3] });
  }
  return r;
}

module.exports = { subredesLocales, escanear, mdns, leerMdns, puertoAbierto };
