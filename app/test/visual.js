'use strict';
// Recorre la interfaz con teles simuladas, captura cada pantalla y falla si hay errores de consola.
const fs = require('fs');
const path = require('path');
const red = require('../src/red');
module.exports = (v, app) => {
  red.escanear = async () => ({ conAdb: ['10.0.0.11', '10.0.0.12', '10.0.0.10', '10.0.0.13'], sinAdb: ['10.0.0.14'] });
  require('../src/novedad').consultar = async () => ({ version: '9.9' });
  const sal = process.env.RENEWYOURTV_PRUEBA;
  const errores = [];
  v.webContents.on('console-message', (e) => { if (e.level === 'error' || e.level === 'warning') errores.push(e.message); });
  const js = (c) => v.webContents.executeJavaScript(c);
  const espera = async (c, n) => { for (let i = 0; i < 100; i++) { if (await js(c)) return; await new Promise((r) => setTimeout(r, 100)); } throw new Error('No llegó: ' + n); };
  const foto = async (n) => { v.webContents.invalidate(); await new Promise((r) => setTimeout(r, 250)); fs.writeFileSync(path.join(sal, n + '.png'), (await v.webContents.capturePage()).toPNG()); };
  const clic = (t) => js(`(()=>{const b=[...document.querySelectorAll('dialog[open] button, main button')].find(b=>b.textContent.trim()===${JSON.stringify(t)});if(!b)throw new Error('sin botón ${t}');b.click()})()`);
  const ir = (p) => js(`document.querySelector('[data-p=${p}]').click()`);
  v.webContents.once('did-finish-load', async () => {
    let c = 0;
    try {
      v.showInactive();
      await espera("document.querySelectorAll('.t').length===5", 'teles'); await espera("document.querySelector('#nueva')", 'aviso de versión'); await foto('0-novedad'); await js("document.querySelector('#nueva').remove()"); await foto('1-teles');
      const barraL = (si) => espera(`document.querySelector('#lanzador').hidden===${!si}`, 'aviso del lanzador ' + si), chipsOn = () => js("document.querySelectorAll('#chips .chip.on').length");
      await barraL(true); await js("document.querySelector('#lanzador button').click()"); await espera("document.querySelector('.tv .dock')", 'llevar a actualizar'); await barraL(false);
      if (await chipsOn() !== 1) throw new Error('el aviso debe elegir solo la tele pendiente');
      await foto('1b-actualizar'); await js("document.querySelectorAll('#chips .chip:not(.on)').forEach(()=>document.querySelector('#chips .chip:not(.on)').click())"); if (await chipsOn() !== 3) throw new Error('no se han vuelto a elegir las teles');
      const { L } = require('../src/idioma');
      const hayTexto = (sel, t) => `[...document.querySelectorAll('${sel}')].some(b=>b.textContent.includes(${JSON.stringify(t)}))`;
      const acepta = () => js("document.querySelector('dialog .pri').click()");
      const dialogo = (n) => espera("document.querySelector('dialog').open", n);
      const filas = (n) => espera("document.querySelectorAll('main .item').length>1", n);
      await ir('limpieza'); await clic(L('Analizar')); await espera("document.querySelectorAll('.t').length===3", 'análisis'); await foto('2-limpieza');
      await clic(L('Limpiar')); await dialogo('confirmar'); await foto('3-confirmar'); await acepta(); await espera("document.querySelector('.grande')", 'fin'); await foto('4-limpio');
      await ir('apps'); await filas('apps'); await espera("[...document.querySelectorAll('.ico')].some(x=>x.style.backgroundImage.startsWith('url(\"data:image/png'))", 'icono real'); await foto('5-apps');
      await js("[...document.querySelectorAll('.item .b')].find(b=>b.textContent==='⋯').click()"); await dialogo('más'); await foto('5b-mas'); await js("document.querySelector('dialog').close()");
      
      const marca = (n) => js(`[...document.querySelectorAll('.item.app')].find(x=>x.querySelector('.n div').textContent===${JSON.stringify(n)}).querySelector('input').click()`);
      await marca('Kodi'); await marca('Netflix'); await espera("!document.querySelector('.quitar').hidden", 'barra'); await foto('5c-marcadas'); await clic(L('Quitar de la tele')); await dialogo('quitar apps'); await foto('5d-quitar'); await js("document.querySelector('dialog .b').click()");
      await clic(L('Desmarcar')); await js("document.querySelectorAll('main .chip')[1].click()"); await foto('5e-recomendadas');
      if (await js(hayTexto('.item.app', 'TizenTube'))) throw new Error('una app instalada por ti no debe salir en recomendadas');
      await js("document.querySelectorAll('main .chip')[0].click()"); await marca('TizenTube'); await clic(L('Quitar de la tele')); await dialogo('quitar'); await acepta(); await espera(hayTexto('.av', L('Apps quitadas')), 'quitadas'); await espera(`document.querySelectorAll('.item.app').length>0 && !${hayTexto('.item.app', 'TizenTube')}`, 'sin TizenTube');
      await ir('personalizar'); await espera("document.querySelector('.tv .dock')", 'vista'); await js("document.querySelectorAll('.tema')[1].click()"); await new Promise((r) => setTimeout(r, 300)); await foto('6-personalizar');
      await clic(L('Instalar y usar como inicio')); await espera(hayTexto('.b.pri', L('Aplicar a {0} teles', 3)), 'instalado'); await ir('teles'); await barraL(false); await ir('personalizar'); await espera("document.querySelector('.tv .dock')", 'vuelta');
      await clic(L('Aplicar a {0} teles', 3)); await espera(hayTexto('.av', L('Aplicado')), 'aplicado');
      const T = require('../src/tele'), uno = '10.0.0.11:5555', filaEs = (l) => espera(`[...document.querySelectorAll('.pers .lista .n')].map(x=>x.textContent).join()===${JSON.stringify(l)}`, 'fila ' + l);
      await js("document.querySelectorAll('.chip')[1].click();document.querySelectorAll('.chip')[1].click()"); await espera("document.querySelector('.tv .dock')", 'vista 2');
      await T.ponerFavoritas(uno, ['org.xbmc.kodi', 'com.stremio.one']); await filaEs('Kodi,Stremio'); await foto('6b-sincronizada'); await espera("document.querySelector('.tv .caja.ico')", 'tarjeta con icono'); if (await js("new Set([...document.querySelectorAll('.tv .caja')].map(x=>Math.round(x.offsetWidth))).size") !== 1) throw new Error('tarjetas de distinto tamaño');
      await js("document.querySelectorAll('.pers .lista .item .b')[1].click()"); await filaEs('Stremio,Kodi'); // cambio a medias en el PC
      await T.ponerFavoritas(uno, ['org.xbmc.kodi']); await espera(hayTexto('.av.mal', L('La fila también ha cambiado en la tele. Si pulsas Aplicar, quedará como la ves aquí')), 'aviso de fila'); await filaEs('Stremio,Kodi'); await js("document.querySelectorAll('.av.mal').forEach(x=>x.remove())");
      await js("(()=>{const b=document.querySelectorAll('#chips .chip');b[1].click();document.querySelectorAll('#chips .chip')[2].click()})()"); await filaEs('Kodi');
      const enMenu = (si) => espera(`[...document.querySelectorAll('.pers .lista option')].some(x=>x.value==='org.nueva.app')===${si}`, 'app nueva en el menú ' + si);
      await enMenu(false); const apk = path.join(sal, 'nueva.apk'); fs.writeFileSync(apk, 'PKG:org.nueva.app 1.0'); const { adb } = require('../src/adb');
      await adb(['-s', uno, 'install', '-r', apk]); await js("E.cfg.leidas=0"); await enMenu(true); // sin salir de la página
      await adb(['-s', uno, 'uninstall', 'org.nueva.app']); await new Promise((r) => setTimeout(r, 1600)); await ir('teles'); await ir('personalizar'); await enMenu(false); await filaEs('Kodi'); // y al volver a entrar
      // una sola tele: cambiar un color no toca la fila
      await js("document.querySelectorAll('.tema')[2].click()"); await T.ponerFavoritas(uno, ['com.netflix.ninja', 'org.xbmc.kodi']); await clic(L('Aplicar')); await filaEs('Netflix,Kodi');
      if ((await T.leerConfig(uno)).favoritas.join() !== 'com.netflix.ninja,org.xbmc.kodi') throw new Error('Aplicar ha pisado la fila de la tele');
      await js("document.querySelectorAll('#chips .chip')[1].click();document.querySelectorAll('#chips .chip')[2].click()");
      await ir('mando'); await clic(L('Ver pantalla')); await espera("document.querySelector('.pant img')", 'pantalla'); await foto('7-mando');
      await ir('ajustes'); await espera("document.querySelectorAll('main select').length===6", 'ajustes'); await foto('8-ajustes');
      await ir('optimizar'); await espera("document.querySelector('.rueda')", 'optimizar'); await foto('10-optimizar'); await js("[...document.querySelectorAll('main label.item')].find(x=>x.textContent.includes('Stremio')).querySelector('input').click()"); await clic(L('Optimizar')); await dialogo('optimizar'); await acepta(); await espera("document.querySelector('.grande')", 'optimizada'); await foto('10b-optimizada');
      await ir('archivos'); await filas('archivos'); await js("document.querySelector('.item .enl').click()"); await espera(hayTexto('main .fila .enl', 'Download'), 'carpeta'); await foto('11-archivos');
      await ir('perfiles'); await espera("document.querySelectorAll('.t').length===3", 'perfiles'); await foto('12-perfiles');
      await clic(L('Copiar')); await dialogo('copiar'); await acepta(); await espera(hayTexto('.av', L('{0}: {1} cambios aplicados', 'Oficina', '§').split('§')[1]), 'copiado');
      const { zipSync, strToU8 } = require('fflate');
      const pq = path.join(sal, 'demo.rytv');
      fs.writeFileSync(pq, zipSync({ 'app.apk': strToU8('PKG:org.ejemplo.tele 1.2'), 'icono.png': fs.readFileSync(path.join(__dirname, '..', 'ui', 'icono.png')), 'paquete.json': strToU8(JSON.stringify({ formato: 'renewyourtv-paquete', version: 1, id: 'org.ejemplo.tele', nombre: 'Demo', versionApp: '1.2', apps: [{ archivo: 'app.apk', pkg: 'org.ejemplo.tele' }], accesibilidad: ['org.ejemplo.tele/.Teclas'], favoritas: ['org.ejemplo.tele'], appTv: { pkg: 'org.ejemplo.tele', extra: 'input' } })) }));
      await ir('implementaciones'); await espera(hayTexto('.vacio', '.rytv'), 'sin implementaciones'); await js(`E.soltar([${JSON.stringify(pq)}])`); await espera("document.querySelector('.impl')", 'implementación');
      await clic(L('Instalar')); await dialogo('instalar'); await foto('14-impl-confirmar'); await acepta(); await espera(hayTexto('.impl button', L('Quitar de la tele')), 'puesta'); await foto('15-implementaciones');
      await clic(L('Quitar de la tele')); await dialogo('quitar'); await acepta(); await espera(`!${hayTexto('.impl button', L('Quitar de la tele'))}`, 'quitada');
      await ir('consola'); await js("(()=>{const i=document.querySelector('main input');i.value='getprop ro.product.model';i.form.requestSubmit()})()"); await espera(hayTexto('.salida', 'MIBOX4'), 'consola'); await foto('13-consola');
      await ir('historial'); await filas('historial'); await foto('9-historial');
      fs.writeFileSync(path.join(sal, 'faltan.json'), JSON.stringify(await js('[...window.__faltan]'), null, 1));
      const mal = await js("[...document.querySelectorAll('.av.mal')].map(x=>x.textContent)");
      if (mal.length) errores.push(...mal);
    } catch (e) { errores.push(e.message); await foto('error'); }
    if (errores.length) c = 1;
    fs.writeFileSync(path.join(sal, 'resultado.txt'), c ? 'MAL\n' + errores.join('\n') : 'BIEN');
    app.exit(c);
  });
};
