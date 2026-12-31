'use strict';
/* global $, h, L, E, main, llamar, aviso, ocupado, enTodas, confirmar, formulario, elegidas, cab, vacio, nombreT, tam, barra, pintar, refrescar, IDI */

/** Acciones menos frecuentes de una app. */
function masAcciones(a, recargar) {
  const d = $('#dlg');
  const teles = a.en.map((x) => x.t);
  const donde = teles.map(nombreT).join(', ');
  const act = a.en.some((x) => !x.des);
  const hacer = (metodo, hecho, filtro, cambia) => (e) => ocupado(e.target, async () => { const r = await enTodas(a.en.filter(filtro).map((x) => x.t), (t) => llamar(metodo, t.serie, a.pkg), hecho); if (r.length && cambia) { d.close(); recargar(); } });
  d.replaceChildren(h('h2', {}, a.nombre), h('p', { class: 'tenue peq' }, a.pkg), h('div', { class: 'apil' },
    act && (!a.sistema || a.abrible) && [h('button', { class: 'b', onclick: hacer('abrir', 'Abierta', (x) => !x.des) }, 'Abrir en la tele'), h('button', { class: 'b', onclick: hacer('cerrar', 'Cerrada', (x) => !x.des) }, 'Forzar cierre')],
    act && !a.protegida && h('button', { class: 'b', onclick: hacer('desactivar', L('{0} desactivada', a.nombre), (x) => !x.des, true) }, 'Desactivar sin borrarla'),
    h('button', { class: 'b', onclick: async (e) => { const b = e.target; const dir = await llamar('elegirCarpeta'); if (dir) await ocupado(b, async () => { aviso(L('Copia guardada en {0}', await llamar('copiarApk', teles[0].serie, a.pkg, dir))); d.close(); }); } }, 'Guardar el APK en el PC'),
    !a.protegida && h('button', { class: 'b', onclick: async () => { d.close(); if (await confirmar(L('¿Borrar los datos de {0}?', a.nombre), L('Se quedará como recién instalada, sin sesión ni ajustes, en: {0}. No se puede deshacer.', donde), 'Borrar datos')) { await enTodas(teles, (t) => llamar('borrarDatos', t.serie, a.pkg), L('Datos borrados: {0}', a.nombre)); recargar(); } } }, 'Borrar datos y caché')),
  h('div', { class: 'fila' }, h('button', { class: 'b', onclick: () => d.close() }, 'Cerrar')));
  d.showModal();
}

const paginasExtra = {
  // ================================================================ Optimizar
  async optimizar(vigente) {
    const sel = elegidas();
    main.replaceChildren(cab('Optimizar', 'Midiendo la memoria…'));
    const r = await enTodas(sel, (t) => llamar('optimizable', t.serie));
    if (!vigente()) return;
    const P = r.map(({ t, v }) => ({ t, v, cerrar: true, desactivar: new Set(v.sobran.filter((a) => a.segura).map((a) => a.pkg)), limitar: new Set() }));
    const lanzar = async (e) => {
      const b = e.target;
      const nD = P.reduce((n, x) => n + x.desactivar.size, 0), nL = P.reduce((n, x) => n + x.limitar.size, 0);
      const partes = [P.some((x) => x.cerrar) && L('se cerrarán las apps en segundo plano'), nD && L('se desactivarán {0} apps (reversible)', nD), nL && L('{0} apps dejarán de trabajar en segundo plano (reversible)', nL)].filter(Boolean);
      if (!partes.length) return aviso('No hay nada marcado', true);
      if ((nD || nL) && !await confirmar('¿Optimizar ahora?', L('En {0}: {1}.', P.map((x) => nombreT(x.t)).join(', '), partes.join(', ')), 'Optimizar')) return;
      ocupado(b, async () => {
        const f = await enTodas(P.map((x) => x.t), (t) => { const x = P.find((y) => y.t === t); return llamar('optimizar', t.serie, { cerrar: x.cerrar, desactivar: [...x.desactivar], limitar: [...x.limitar] }); });
        E.apps = E.analisis = null;
        await refrescar(f.map((x) => x.t));
        if (!vigente()) return;
        main.replaceChildren(cab('Tele optimizada', 'Lo que desactives o limites se puede recuperar cuando quieras', h('button', { class: 'b', onclick: pintar }, 'Volver a medir')),
          h('div', { class: 'rej' }, f.map(({ t, v }) => h('div', { class: 't' }, h('h2', {}, nombreT(t)), h('div', { class: 'grande' }, v.liberado > 1e6 ? tam(v.liberado) : 'Sin cambios'), h('p', { class: 'tenue' }, v.liberado > 1e6 ? 'de memoria liberados' : 'Ahora mismo no había más memoria que liberar'),
            v.antes && v.despues && h('div', { class: 'dato' }, h('span', { class: 'tenue' }, 'Memoria libre'), h('span', {}, `${tam(v.antes.libre)} → ${tam(v.despues.libre)}`)),
            h('div', { style: { marginTop: '10px' } }, v.hechas.map((x) => h('div', { class: 'peq' }, '✓ ' + x)), v.errores.map((x) => h('div', { class: 'peq', style: { color: 'var(--rojo2)' } }, '✕ ' + x)))))));
      });
    };
    const fila = (a, set) => h('label', { class: 'item' }, h('input', { type: 'checkbox', checked: set.has(a.pkg), 'aria-label': a.nombre, onchange: (e) => (e.target.checked ? set.add(a.pkg) : set.delete(a.pkg)) }),
      h('div', { class: 'n' }, h('div', {}, a.nombre), h('div', { class: 'tenue peq', title: a.motivo }, a.motivo || a.pkg)), a.bytes > 0 && h('b', {}, tam(a.bytes)));
    const grupo = (titulo, texto, l) => l.length ? [h('h3', {}, titulo), h('p', { class: 'tenue peq' }, texto), h('div', { class: 'lista' }, l)] : '';
    main.replaceChildren(cab('Optimizar', 'Libera memoria RAM para que la tele vaya más rápida', h('button', { class: 'b', onclick: pintar }, 'Volver a medir'), h('button', { class: 'b pri', onclick: lanzar }, 'Optimizar')),
      ...P.map((x) => {
        const { t, v } = x, usada = v.memoria ? Math.round(100 * (1 - v.memoria.libre / v.memoria.total)) : null;
        return h('div', { class: 't sep' }, h('div', { class: 'cabt' }, h('b', {}, nombreT(t)), v.carga !== null && h('span', { class: 'tenue' }, L('Carga del procesador: {0} %', v.carga))),
          usada !== null && h('div', { class: 'ram' }, h('div', { class: 'rueda' + (usada >= 85 ? ' mal' : usada >= 70 ? ' reg' : ''), style: { background: `conic-gradient(var(--c) ${usada}%, #ffffff1f 0)` } }, h('span', {}, `${usada}%`)),
            h('div', {}, h('b', {}, usada >= 85 ? 'La memoria está casi llena' : usada >= 70 ? 'La memoria está algo cargada' : 'La memoria está bien'), h('div', { class: 'tenue' }, L('{0} libres de {1}', tam(v.memoria.libre), tam(v.memoria.total))))),
          h('div', { class: 'lista' }, h('label', { class: 'item' }, h('input', { type: 'checkbox', checked: x.cerrar, 'aria-label': 'Cerrar apps', onchange: (e) => { x.cerrar = e.target.checked; } }), h('div', { class: 'n' }, h('div', {}, 'Cerrar apps en segundo plano'), h('div', { class: 'tenue peq' }, 'Efecto inmediato. Android volverá a abrir las que necesite')))),
          grupo('Apps que puedes desactivar', 'No gastan memoria mientras estén desactivadas. Las recuperas en «Deshacer cambios»', v.sobran.map((a) => fila(a, x.desactivar))),
          grupo('Apps que solo quieres abiertas cuando las usas', 'Seguirán funcionando al abrirlas, pero no trabajarán por su cuenta', v.limitables.map((a) => fila(a, x.limitar))),
          grupo('Apps ya limitadas', 'No trabajan en segundo plano', v.limitadas.map((a) => h('div', { class: 'item' }, h('div', { class: 'n' }, a.nombre), h('button', { class: 'b mini', onclick: (e) => ocupado(e.target, async () => { await enTodas([t], (y) => llamar('limitar', y.serie, a.pkg, false), 'Límite quitado'); if (vigente()) pintar(); }) }, 'Quitar límite')))),
          h('details', {}, h('summary', {}, 'Ver todo lo que usa la memoria'), h('div', { class: 'lista' }, v.procesos.length ? v.procesos.slice(0, 15).map((q) => h('div', { class: 'item' }, h('div', { class: 'n' }, h('div', {}, q.nombre), h('div', { class: 'tenue peq' }, q.pkg)), h('span', {}, tam(q.bytes)),
            q.app && !q.protegida && !v.enUso.includes(q.pkg) && h('button', { class: 'b mini', onclick: (e) => ocupado(e.target, async () => { await enTodas([t], (y) => llamar('cerrar', y.serie, q.pkg), 'Cerrada'); e.target.disabled = true; }) }, 'Cerrar'))) : h('p', { class: 'tenue' }, 'Esta tele no informa de los procesos.'))));
      }));
  },

  // ================================================================ Archivos
  async archivos(vigente) {
    const t = elegidas()[0];
    if (E.archTele !== t.serie) { E.archTele = t.serie; E.ruta = '/sdcard'; }
    const ruta = E.ruta;
    main.replaceChildren(cab('Archivos', 'Leyendo…'));
    let l = [], un = ['/sdcard'], fallo = '';
    try { [l, un] = await Promise.all([llamar('carpeta', t.serie, ruta), llamar('unidades', t.serie)]); } catch (e) { fallo = e.message; }
    if (!vigente()) return;
    const ir = (r) => { E.ruta = r; pintar(); };
    const subir = (a) => enTodas([t], (x) => llamar('subir', x.serie, a, ruta), 'Archivos enviados').then(() => { if (vigente()) pintar(); });
    E.soltar = (a) => { aviso('Enviando…'); subir(a); };
    const raiz = un.find((u) => ruta === u || ruta.startsWith(u + '/')) || '/sdcard';
    const partes = ruta.slice(raiz.length).split('/').filter(Boolean);
    const nomU = (u) => u === '/sdcard' ? L('Memoria interna') : L('USB o tarjeta {0}', u.split('/').pop());
    main.replaceChildren(cab('Archivos', L('{0}. Arrastra archivos aquí para enviarlos', nombreT(t)),
      h('button', { class: 'b', onclick: () => formulario('Nueva carpeta', '', [{ n: 'Nombre' }], 'Crear', async (n) => { await llamar('crearCarpeta', t.serie, ruta, n); pintar(); }) }, 'Nueva carpeta'),
      h('button', { class: 'b pri', onclick: (e) => ocupado(e.target, async () => { const a = await llamar('elegirArchivos'); if (a.length) await subir(a); }) }, 'Enviar archivos')),
    un.length > 1 ? h('div', { class: 'fila', style: { marginBottom: '12px' } }, un.map((u) => h('button', { class: 'chip' + (u === raiz ? ' on' : ''), onclick: () => ir(u) }, nomU(u)))) : '',
    h('div', { class: 'fila', style: { marginBottom: '12px' } }, h('button', { class: 'enl', onclick: () => ir(raiz) }, nomU(raiz)), partes.map((p, i) => [h('span', { class: 'tenue' }, '/'), h('button', { class: 'enl', onclick: () => ir(raiz + '/' + partes.slice(0, i + 1).join('/')) }, p)])),
    h('div', { class: 't lista' }, fallo ? vacio(fallo) : l.length ? l.slice(0, 500).map((f) => h('div', { class: 'item' },
      h('div', { class: 'n' }, f.carpeta ? h('button', { class: 'enl', onclick: () => ir(f.ruta) }, '📁 ' + f.nombre) : h('div', {}, f.nombre), h('div', { class: 'tenue peq' }, new Date(f.fecha).toLocaleDateString(IDI))), !f.carpeta && h('span', { class: 'tenue' }, tam(f.bytes)),
      h('button', { class: 'b mini', onclick: (e) => { const b = e.target; llamar('elegirCarpeta').then((d) => d && ocupado(b, async () => aviso(L('Guardado en {0}', await llamar('bajar', t.serie, f.ruta, d))))); } }, 'Descargar'),
      h('button', { class: 'b mini', onclick: async (e) => { const b = e.target; if (await confirmar(L('¿Borrar {0}?', f.nombre), f.carpeta ? 'Se borrará de la tele la carpeta con todo lo que contiene. No se puede deshacer.' : 'Se borrará de la tele. No se puede deshacer.', 'Borrar')) ocupado(b, async () => { await llamar('borrar', t.serie, f.ruta); pintar(); }); } }, 'Borrar'))) : vacio('Carpeta vacía')));
  },

  // ================================================================ Perfiles
  perfiles() {
    const sel = elegidas(), t = sel[0], otras = sel.slice(1);
    const aplicar = async (b, p, teles) => {
      const txt = [p.config && L('aspecto y favoritas del lanzador'), p.desactivadas.length && L('{0} apps desactivadas', p.desactivadas.length), Object.keys(p.ajustes).length && L('{0} ajustes', Object.keys(p.ajustes).length)].filter(Boolean).join(', ');
      if (!await confirmar('¿Aplicar el perfil?', L('En {0}: {1}. Las apps que falten se ignoran. Las desactivadas se pueden reactivar después.', teles.map(nombreT).join(', '), txt || '—'), 'Aplicar')) return;
      await ocupado(b, async () => {
        const r = await enTodas(teles, (x) => llamar('aplicarPerfil', x.serie, p));
        for (const x of r) { aviso(L('{0}: {1} cambios aplicados', nombreT(x.t), x.v.hechas.length)); x.v.errores.forEach((e) => aviso(`${nombreT(x.t)}: ${e}`, true)); }
        E.apps = E.cfg = E.analisis = null;
      });
    };
    main.replaceChildren(cab('Perfiles', 'Guarda cómo tienes una tele y repítelo en otras'), h('div', { class: 'rej' },
      h('div', { class: 't' }, h('h2', {}, 'Guardar perfil'), h('p', { class: 'tenue' }, L('Crea un archivo con el aspecto del lanzador, las favoritas, las apps desactivadas y los ajustes de {0}. No incluye cuentas ni contraseñas.', nombreT(t))),
        h('button', { class: 'b pri', onclick: (e) => ocupado(e.target, async () => { const r = await llamar('exportarPerfil', t.serie, nombreT(t)); if (r) aviso(L('Guardado en {0}', r)); }) }, 'Guardar perfil')),
      h('div', { class: 't' }, h('h2', {}, 'Aplicar perfil'), h('p', { class: 'tenue' }, L('Abre un perfil guardado y aplícalo en {0}.', sel.map(nombreT).join(', '))),
        h('button', { class: 'b pri', onclick: async (e) => { const b = e.target; const p = await ocupado(b, () => llamar('abrirPerfil')); if (p) aplicar(b, p, sel); } }, 'Abrir perfil')),
      h('div', { class: 't' }, h('h2', {}, 'Copiar a otras teles'), h('p', { class: 'tenue' }, otras.length ? L('Deja {0} igual que {1}.', otras.map(nombreT).join(', '), nombreT(t)) : 'Elige arriba dos o más teles: la primera se copia en las demás.'),
        h('button', { class: 'b pri', disabled: !otras.length, onclick: async (e) => { const b = e.target; const p = await ocupado(b, () => llamar('crearPerfil', t.serie, nombreT(t))); if (p) aplicar(b, p, otras); } }, 'Copiar'))));
  },

  // ================================================================ Implementaciones
  async implementaciones(vigente) {
    const sel = elegidas();
    main.replaceChildren(cab('Implementaciones', 'Leyendo…'));
    let l = [];
    try { l = await llamar('implementaciones'); } catch (e) { aviso(e.message, true); }
    const est = l.length ? await enTodas(sel, (t) => llamar('estadoImplementaciones', t.serie)) : [];
    if (!vigente()) return;
    const anadir = async (f) => { const p = await llamar('anadirImplementacion', f); if (p) { aviso(L('Añadida: {0}', p.nombre)); if (vigente()) pintar(); } };
    E.soltar = (a) => ocupado(null, async () => { for (const f of a) await anadir(f); });
    const donde = (ts) => ts.map(nombreT).join(', ');
    const poner = async (b, p) => {
      if (!await confirmar(L('¿Instalar {0}?', p.nombre), [h('p', {}, L('En {0}:', donde(sel))), h('ul', {}, p.resumen.map((x) => h('li', {}, x))), h('p', {}, 'Instala solo archivos de personas en las que confíes.')], 'Instalar')) return;
      await ocupado(b, async () => {
        for (const { t, v } of await enTodas(sel, (x) => llamar('ponerImplementacion', x.serie, p.id))) {
          if (!v.errores.length) aviso(L('{0} lista en {1}', p.nombre, nombreT(t)));
          v.errores.forEach((e) => aviso(`${nombreT(t)}: ${e}`, true)); v.avisos.forEach((e) => aviso(`${nombreT(t)}: ${e}`, true));
        }
        E.apps = E.cfg = null; if (vigente()) pintar();
      });
    };
    const quitar = async (b, p, ts) => {
      if (!await confirmar(L('¿Quitar {0}?', p.nombre), L('Se desinstalará y se reactivará lo que desactivó, en: {0}. Se pierden sus ajustes.', donde(ts)), 'Quitar')) return;
      await ocupado(b, async () => { await enTodas(ts, (t) => llamar('quitarImplementacion', t.serie, p.id), L('Quitada: {0}', p.nombre)); E.apps = E.cfg = null; if (vigente()) pintar(); });
    };
    main.replaceChildren(cab('Implementaciones', 'Tus propias apps, instaladas y configuradas con un solo archivo', h('button', { class: 'b pri', onclick: (e) => ocupado(e.target, () => anadir()) }, 'Añadir archivo')),
      l.length ? h('div', { class: 'rej' }, l.map((p) => {
        const con = est.filter((x) => x.v[p.id]);
        return h('div', { class: 't impl' }, h('div', { class: 'cabt' }, h('div', { class: 'fila' }, p.icono && h('img', { src: p.icono, alt: '' }), h('div', {}, h('b', {}, p.nombre), h('div', { class: 'tenue peq' }, p.version)))),
          p.descripcion && h('p', { class: 'tenue' }, p.descripcion),
          est.map((x) => h('div', { class: 'dato' }, h('span', { class: 'tenue' }, nombreT(x.t)), h('span', {}, x.v[p.id] || 'sin instalar'))),
          h('div', { class: 'fila', style: { marginTop: '14px' } }, h('button', { class: 'b pri', disabled: !sel.length, onclick: (e) => poner(e.target, p) }, con.length && con.length === sel.length ? 'Volver a instalar' : 'Instalar'),
            con.length > 0 && h('button', { class: 'b', onclick: (e) => quitar(e.target, p, con.map((x) => x.t)) }, 'Quitar de la tele'),
            h('button', { class: 'b', onclick: async () => { if (await confirmar(L('¿Quitar {0} de la lista?', p.nombre), 'Las teles no cambian. Podrás volver a añadir el archivo.', 'Quitar')) { await llamar('olvidarImplementacion', p.id); pintar(); } } }, 'Quitar de la lista')));
      })) : vacio('Añade un archivo .rytv o arrástralo aquí. Contiene la app y lo que necesita para funcionar.'));
  },

  // ================================================================ Consola
  consola() {
    const sel = elegidas();
    const sal = h('pre', { class: 'salida', tabIndex: 0 });
    const ent = h('input', { type: 'text', placeholder: 'getprop ro.product.model', 'aria-label': 'Orden', spellcheck: false, style: { flex: 1, fontFamily: 'Consolas,Menlo,monospace' } });
    E.ordenes ??= [];
    let i = E.ordenes.length;
    ent.addEventListener('keydown', (e) => { if (e.key === 'ArrowUp' && i > 0) { ent.value = E.ordenes[--i]; e.preventDefault(); } else if (e.key === 'ArrowDown') { i = Math.min(E.ordenes.length, i + 1); ent.value = E.ordenes[i] || ''; } });
    main.replaceChildren(cab('Consola', 'Para usuarios avanzados: ejecuta órdenes de ADB shell en las teles elegidas. Aquí no hay protecciones ni se puede deshacer'),
      h('form', { class: 'fila', style: { marginBottom: '14px' }, onsubmit: async (e) => {
        e.preventDefault(); const o = ent.value.trim(); if (!o) return;
        E.ordenes.push(o); i = E.ordenes.length; ent.value = '';
        for (const { t, v } of await enTodas(sel, (x) => llamar('consola', x.serie, o))) sal.textContent += `${nombreT(t)} $ ${o}\n${v}\n\n`;
        sal.scrollTop = sal.scrollHeight;
      } }, ent, h('button', { class: 'b pri' }, 'Ejecutar'), h('button', { class: 'b', type: 'button', onclick: () => { sal.textContent = ''; } }, 'Vaciar')), sal);
    ent.focus();
  },
};
