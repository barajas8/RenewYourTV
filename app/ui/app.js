'use strict';
const $ = (s, r = document) => r.querySelector(s);
const main = $('#main');
const llamar = (...a) => window.tv.llamar(...a);

// Idiomas: el texto en español es la clave. h() traduce solo los textos fijos; los que llevan datos usan L().
let DIC = {}, IDI = 'es';
const faltan = window.__faltan = new Set();
const tr = (x) => { if (typeof x !== 'string') return x; if (IDI !== 'es' && !(x in DIC) && /[a-zá-ú]{3}/i.test(x)) faltan.add(x); return DIC[x] ?? x; };
const L = (es, ...v) => tr(es).replace(/\{(\d)\}/g, (m, i) => v[i] ?? '');

/** Crea elementos sin innerHTML: los nombres vienen de la red y de las teles. */
function h(etq, at = {}, ...hijos) {
  const e = document.createElement(etq);
  for (let [k, v] of Object.entries(at || {})) {
    if (v == null || v === false) continue;
    if (['title', 'placeholder', 'aria-label', 'alt'].includes(k)) v = tr(v);
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'class') e.className = v;
    else if (k === 'style') Object.assign(e.style, v);
    else if (k in e && k !== 'list') e[k] = v; else e.setAttribute(k, v);
  }
  e.append(...hijos.flat(9).filter((x) => x != null && x !== false).map(tr));
  return e;
}
const tam = (b) => b >= 1e9 ? `${(b / 1073741824).toFixed(1)} GB` : b >= 1e6 ? `${Math.round(b / 1048576)} MB` : `${Math.max(b ? 1 : 0, Math.round(b / 1024))} KB`;
const urlFoto = (f) => `url(data:image/${f.banner ? 'jpeg' : 'png'};base64,${f.datos})`;
const nombreT = (t) => t.alias || t.nombre || t.ip;

const E = { teles: [], sel: new Set(), pag: 'teles', buscando: false, buscado: false, analisis: null, apps: null, cfg: null, turno: 0 };
const listas = () => E.teles.filter((t) => t.estado === 'lista');
const elegidas = () => listas().filter((t) => E.sel.has(t.serie));

function aviso(txt, mal) {
  const a = h('div', { class: 'av' + (mal ? ' mal' : '') }, txt);
  $('#avisos').append(a);
  setTimeout(() => a.remove(), mal ? 9000 : 4500);
}
async function ocupado(b, fn) {
  if (b) { b.disabled = true; b.classList.add('esp'); }
  try { return await fn(); } catch (e) { aviso(e.message, true); return undefined; } finally { if (b) { b.disabled = false; b.classList.remove('esp'); } }
}
/** Ejecuta en todas las teles a la vez y avisa del resultado de cada una. */
async function enTodas(teles, fn, hecho) {
  const r = await Promise.all(teles.map(async (t) => { try { return { t, v: await fn(t) }; } catch (e) { return { t, e }; } }));
  for (const x of r) if (x.e) aviso(`${nombreT(x.t)}: ${x.e.message}`, true);
  const bien = r.filter((x) => !x.e);
  if (hecho && bien.length) aviso(`${tr(hecho)} · ${bien.map((x) => nombreT(x.t)).join(', ')}`);
  return bien;
}
function confirmar(titulo, texto, boton) {
  return new Promise((res) => {
    const d = $('#dlg');
    // Se responde al pulsar: con la ventana tapada, el evento «close» puede no llegar.
    const fin = (v) => { d.close(); res(v); };
    d.replaceChildren(h('h2', {}, titulo), h('div', { class: 'tenue' }, texto), h('div', { class: 'fila' },
      h('button', { class: 'b', onclick: () => fin(false) }, 'Cancelar'), h('button', { class: 'b pri', onclick: () => fin(true) }, boton)));
    d.addEventListener('close', () => res(false), { once: true }); // tecla Esc
    d.showModal();
  });
}
function formulario(titulo, texto, campos, boton, fn) {
  const d = $('#dlg');
  const ins = campos.map((c) => h('input', { type: 'text', placeholder: c.ej || '', value: c.valor || '' }));
  const enviar = h('button', { class: 'b pri' }, boton);
  const err = h('p', { style: { color: 'var(--rojo2)' }, role: 'alert' });
  d.replaceChildren(h('form', {
    onsubmit: async (ev) => {
      ev.preventDefault(); enviar.disabled = true; enviar.classList.add('esp'); err.textContent = '';
      try { await fn(...ins.map((i) => i.value)); d.close(); } catch (e) { err.textContent = tr(e.message); }
      enviar.disabled = false; enviar.classList.remove('esp');
    },
  }, h('h2', {}, titulo), texto && h('p', { class: 'tenue' }, texto), campos.map((c, i) => h('label', {}, c.n, ins[i])), err,
  h('div', { class: 'fila' }, h('button', { class: 'b', type: 'button', onclick: () => d.close() }, 'Cancelar'), enviar)));
  d.showModal();
}

function chips() {
  const l = listas();
  $('#chips').replaceChildren(...(l.length ? l.map((t) => h('button', {
    class: 'chip' + (E.sel.has(t.serie) ? ' on' : ''), 'aria-pressed': String(E.sel.has(t.serie)),
    onclick: () => { E.sel.has(t.serie) ? E.sel.delete(t.serie) : E.sel.add(t.serie); E.analisis = E.apps = E.cfg = null; chips(); if (E.pag !== 'teles') pintar(); },
  }, nombreT(t))) : [h('span', { class: 'tenue' }, E.buscando ? 'Buscando teles…' : 'ninguna tele conectada')]));
  avisoLanzador();
}
/** Aviso en todas las páginas: teles con un lanzador más antiguo que el que trae este programa. */
function avisoLanzador() {
  const l = listas().filter((t) => t.lanzador.version && !t.lanzadorAlDia), b = $('#lanzador');
  b.hidden = !l.length || (E.pag === 'personalizar' && l.every((t) => E.sel.has(t.serie))); // ahí ya está el botón de actualizar
  b.replaceChildren(h('span', {}, L('Hay una versión nueva del RenewYourTV Launcher para: {0}.', l.map(nombreT).join(', '))),
    h('button', { class: 'b pri', onclick: () => { E.sel = new Set(l.map((t) => t.serie)); E.analisis = E.apps = E.cfg = null; E.pag = 'personalizar'; chips(); ir('personalizar'); } }, 'Actualizar lanzador'));
}
const cab = (t, s, ...b) => h('div', { class: 'cab' }, h('div', {}, h('h1', {}, t), h('div', { class: 'tenue' }, s)), h('div', { class: 'fila' }, b));
const vacio = (t, ...x) => h('div', { class: 'vacio' }, h('p', {}, t), x);
const casilla = (v, fn, txt) => h('input', { type: 'checkbox', checked: v, 'aria-label': txt, onchange: (e) => fn(e.target.checked) });

function pintar() {
  clearInterval(E.reloj);
  E.soltar = null;
  const turno = ++E.turno;
  avisoLanzador();
  for (const b of document.querySelectorAll('#nav button')) { b.classList.toggle('on', b.dataset.p === E.pag); if (b.dataset.p === E.pag) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current'); }
  if (!['teles', 'historial', 'implementaciones'].includes(E.pag) && !elegidas().length) {
    main.replaceChildren(vacio(listas().length ? 'Elige arriba al menos una tele.' : 'Todavía no hay ninguna tele conectada.', !listas().length && h('button', { class: 'b pri', onclick: () => ir('teles') }, 'Ir a Mis teles')));
    return;
  }
  paginas[E.pag](() => turno === E.turno);
}
function ir(p) { E.pag = p; pintar(); main.scrollTop = 0; }

async function buscar() {
  if (E.buscando) return;
  E.buscando = true; chips(); if (E.pag === 'teles') pintar();
  try {
    const antes = new Set(E.teles.map((t) => t.serie));
    E.teles = await llamar('buscar');
    for (const t of listas()) if (!antes.has(t.serie)) E.sel.add(t.serie);
    for (const s of E.sel) if (!listas().some((t) => t.serie === s)) E.sel.delete(s);
  } catch (e) { aviso(e.message, true); }
  E.buscando = false; E.buscado = true; chips(); if (E.pag === 'teles') pintar();
}
function poner(t) {
  const i = E.teles.findIndex((x) => x.id === t.id || x.serie === t.serie || x.ip === t.ip);
  if (i >= 0) E.teles[i] = t; else E.teles.push(t);
  if (t.estado === 'lista') E.sel.add(t.serie); else E.sel.delete(t.serie);
  chips();
}
async function refrescar(l) { for (const t of await Promise.all(l.map((x) => llamar('refrescar', x.serie).catch(() => x)))) { const estaba = E.sel.has(t.serie); poner(t); if (!estaba) E.sel.delete(t.serie); } chips(); }

const ESTADOS = { lista: 'Conectada', 'sin-autorizar': 'Falta tu permiso', 'sin-depuracion': 'Sin depuración', desconectada: 'Apagada o fuera de red' };
const barra = (n, x) => x && [h('div', { class: 'dato' }, h('span', { class: 'tenue' }, n), h('span', {}, L('{0} libres de {1}', tam(x.libre), tam(x.total)))), h('div', { class: 'barra' }, h('i', { style: { width: `${Math.round(100 * (1 - x.libre / x.total))}%` } }))];

const paginas = {
  // ================================================================ Mis teles
  teles() {
    const tarjeta = (t) => {
      const ayuda = {
        'sin-autorizar': 'En la tele aparece «¿Permitir depuración?». Marca «Permitir siempre», acepta y pulsa Reintentar.',
        'sin-depuracion': 'En la tele: Ajustes > Información > pulsa 7 veces en «Compilación». Después, en Opciones de desarrollador, activa la depuración USB o ADB.',
        desconectada: 'Enciéndela y vuelve a buscar. Si ha cambiado de IP, se encontrará sola.',
      }[t.estado];
      return h('div', { class: 't' },
        h('div', { class: 'cabt' }, h('div', {}, h('b', {}, nombreT(t)), h('div', { class: 'tenue peq' }, [t.modelo, t.android && `Android ${t.android}`, t.ip].filter(Boolean).join(' · '))), h('span', { class: `est ${t.estado}` }, ESTADOS[t.estado])),
        t.estado === 'lista' ? [barra('Almacenamiento', t.disco), barra('Memoria', t.memoria),
          h('div', { class: 'dato' }, h('span', { class: 'tenue' }, 'RenewYourTV Launcher'), h('span', {}, t.lanzador.version ? `${t.lanzador.version} · ${t.lanzador.activo ? L('es el inicio') : L('no es el inicio')}` : 'sin instalar'))]
          : h('p', { class: 'tenue peq' }, ayuda),
        h('div', { class: 'fila', style: { marginTop: '14px' } },
          t.estado === 'lista' && h('button', { class: 'b mini', onclick: () => { E.sel = new Set([t.serie]); E.analisis = E.apps = E.cfg = null; chips(); ir('mando'); } }, 'Mando'),
          t.estado !== 'lista' && h('button', { class: 'b mini', onclick: (e) => ocupado(e.target, async () => { poner(await llamar(t.estado === 'sin-depuracion' ? 'conectar' : 'refrescar', t.estado === 'sin-depuracion' ? t.ip : t.serie)); pintar(); }) }, 'Reintentar'),
          t.estado === 'lista' && h('button', { class: 'b mini', onclick: () => formulario('Nombre de la tele', 'Así la verás en esta app.', [{ n: 'Nombre', valor: nombreT(t), ej: 'Salón' }], 'Guardar', async (n) => { await llamar('alias', t.id, n); t.alias = n.trim(); chips(); pintar(); }) }, 'Cambiar nombre'),
          t.estado === 'lista' && h('button', { class: 'b mini', onclick: async (e) => { const b = e.target; if (await confirmar(L('¿Reiniciar {0}?', nombreT(t)), 'Se cortará lo que se esté viendo. Tardará alrededor de un minuto en volver.', 'Reiniciar')) ocupado(b, () => enTodas([t], (x) => llamar('reiniciar', x.serie), 'Reiniciando')); } }, 'Reiniciar'),
          t.estado === 'desconectada' && h('button', { class: 'b mini', onclick: async () => { await llamar('olvidar', t.id); E.teles = E.teles.filter((x) => x !== t); pintar(); } }, 'Olvidar')));
    };
    main.replaceChildren(
      cab('Mis teles', 'Todas las Android TV y Google TV de tu red',
        h('button', { class: 'b', onclick: () => formulario('Añadir por IP', 'La IP está en la tele: Ajustes > Red.', [{ n: 'Dirección IP', ej: '192.168.1.50' }], 'Conectar', async (d) => {
          const t = await llamar('conectar', d); poner(t); pintar();
          if (t.estado === 'desconectada') throw new Error('No responde. Comprueba que está encendida y con la depuración activada.');
        }) }, 'Añadir por IP'),
        h('button', { class: 'b', onclick: () => formulario('Emparejar con código', 'Para teles con «Depuración inalámbrica» (Android 11 o superior). Elige en la tele «Vincular con código».', [{ n: 'IP y puerto que muestra la tele', ej: '192.168.1.50:37123' }, { n: 'Código', ej: '123456' }], 'Emparejar', async (d, c) => { await llamar('emparejar', d.trim(), c.trim()); aviso('Emparejada'); buscar(); }) }, 'Emparejar'),
        h('button', { class: 'b', onclick: async () => { const r = await llamar('rangos'); formulario('Redes donde buscar', L('Siempre se busca en {0}. Añade aquí otras, separadas por comas.', r.locales.map((x) => x + '.x').join(', ') || 'tu red'), [{ n: 'Otras redes', ej: '192.168.2.x', valor: r.extra.map((x) => x + '.x').join(', ') }], 'Guardar y buscar', async (v) => { await llamar('guardarRangos', v.split(',')); buscar(); }); } }, 'Redes'),
        h('button', { class: 'b pri' + (E.buscando ? ' esp' : ''), disabled: E.buscando, onclick: buscar }, E.buscando ? 'Buscando…' : 'Buscar teles')),
      E.teles.length ? h('div', { class: 'rej' }, E.teles.map(tarjeta)) : vacio(E.buscando ? 'Buscando en tu red…' : 'No se ha encontrado ninguna tele. Comprueba que están encendidas y en la misma red que el PC.'));
  },

  // ================================================================ Limpieza
  async limpieza() {
    const sel = elegidas();
    const A = E.analisis;
    const analizar = (e) => ocupado(e.target, async () => {
      const r = await enTodas(sel, (t) => llamar('analizar', t.serie));
      E.analisis = r.map(({ t, v }) => ({ t, v, op: { cache: v.cacheTotal > 0, cerrar: true, apps: new Set(v.apps.filter((a) => a.prescindible === 'segura').map((a) => a.pkg)), archivos: new Set() } }));
      if (E.pag === 'limpieza') pintar();
    });
    if (!A) return main.replaceChildren(cab('Limpieza', 'Caché, apps prescindibles y archivos olvidados'), vacio(L('Se analizará: {0}. No se cambia nada hasta que tú lo confirmes.', sel.map(nombreT).join(', ')), h('button', { class: 'b pri', onclick: analizar }, 'Analizar')));
    const alternar = (set, v) => (x) => x ? set.add(v) : set.delete(v);
    const limpiar = async (e) => {
      const b = e.target;
      const nApps = A.reduce((n, a) => n + a.op.apps.size, 0), nArch = A.reduce((n, a) => n + a.op.archivos.size, 0);
      const partes = [A.some((a) => a.op.cache) && L('se vaciará la caché'), A.some((a) => a.op.cerrar) && L('se cerrarán las apps en segundo plano'), nApps && L('se desactivarán {0} apps (reversible)', nApps), nArch && L('se moverán {0} archivos al PC y se borrarán de la tele', nArch)].filter(Boolean);
      if (!partes.length) return aviso('No hay nada marcado', true);
      if (!await confirmar('¿Limpiar ahora?', L('En {0}: {1}.', A.map((a) => nombreT(a.t)).join(', '), partes.join(', ')), 'Limpiar')) return;
      ocupado(b, async () => {
        const r = await enTodas(A.map((a) => a.t), (t) => { const { op } = A.find((a) => a.t === t); return llamar('limpiar', t.serie, { cache: op.cache, cerrar: op.cerrar, apps: [...op.apps], archivos: [...op.archivos] }); });
        E.analisis = E.apps = null;
        await refrescar(r.map((x) => x.t));
        if (E.pag !== 'limpieza') return;
        main.replaceChildren(cab('Limpieza terminada', 'Puedes reactivar cualquier app en «Deshacer cambios»', h('button', { class: 'b', onclick: pintar }, 'Volver a analizar')),
          h('div', { class: 'rej' }, r.map(({ t, v }) => h('div', { class: 't' }, h('h2', {}, nombreT(t)), h('div', { class: 'grande' }, tam(v.liberado)), h('p', { class: 'tenue' }, L('liberados · {0} libres', v.disco ? tam(v.disco.libre) : '?')),
            v.hechas.map((x) => h('div', { class: 'peq' }, '✓ ' + x)), v.errores.map((x) => h('div', { class: 'peq', style: { color: 'var(--rojo2)' } }, '✕ ' + x)),
            v.copia && h('button', { class: 'b mini', style: { marginTop: '10px' }, onclick: () => llamar('abrirCopias') }, 'Ver copias en el PC')))));
      });
    };
    main.replaceChildren(cab('Limpieza', 'Revisa lo marcado y pulsa Limpiar', h('button', { class: 'b', onclick: analizar }, 'Analizar de nuevo'), h('button', { class: 'b pri', onclick: limpiar }, 'Limpiar')),
      ...A.map(({ t, v, op }) => h('div', { class: 't sep' },
        h('div', { class: 'cabt' }, h('b', {}, nombreT(t)), h('span', { class: 'tenue' }, v.disco ? L('{0} libres', tam(v.disco.libre)) : '')),
        h('div', { class: 'lista' },
          h('label', { class: 'item' }, casilla(op.cache, (x) => { op.cache = x; }, 'Caché'), h('div', { class: 'n' }, h('div', {}, 'Caché de las apps'), h('div', { class: 'tenue peq' }, v.cache.map((c) => `${c.nombre} ${tam(c.bytes)}`).join(' · ') || 'La tele no informa de cuánto ocupa')), h('b', {}, tam(v.cacheTotal))),
          h('label', { class: 'item' }, casilla(op.cerrar, (x) => { op.cerrar = x; }, 'Cerrar apps'), h('div', { class: 'n' }, h('div', {}, 'Cerrar apps en segundo plano'), h('div', { class: 'tenue peq' }, 'Libera memoria; no toca la app que se está viendo'))),
          v.apps.map((a) => h('label', { class: 'item' }, casilla(op.apps.has(a.pkg), alternar(op.apps, a.pkg), a.nombre), h('div', { class: 'n' }, h('div', {}, 'Desactivar ', a.nombre), h('div', { class: 'tenue peq' }, a.motivo)), a.prescindible === 'opcional' && h('span', { class: 'et a' }, 'Opcional'))),
          v.archivos.slice(0, 100).map((f) => h('label', { class: 'item' }, casilla(false, alternar(op.archivos, f.ruta), f.ruta), h('div', { class: 'n' }, h('div', { title: f.ruta }, 'Mover al PC ', f.ruta.split('/').pop()), h('div', { class: 'tenue peq' }, f.ruta)), h('b', {}, tam(f.bytes))))))));
  },

  // ================================================================ Aplicaciones
  async apps(vigente) {
    const sel = elegidas();
    if (!E.apps) {
      main.replaceChildren(cab('Aplicaciones', 'Leyendo las apps…'));
      const r = await enTodas(sel, (t) => llamar('apps', t.serie));
      if (!vigente()) return;
      const m = new Map();
      for (const { t, v } of r) for (const a of v) { if (!m.has(a.pkg)) m.set(a.pkg, { ...a, en: [] }); const x = m.get(a.pkg); x.en.push({ t, des: a.desactivada, tam: a.app + a.datos + a.cache }); if (a.abrible) { x.nombre = a.nombre; x.abrible = true; } }
      E.apps = [...m.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, IDI));
    }
    const f = E.filtro ??= { txt: '', tipo: 'mias', orden: 'tam' };
    const marcadas = new Set(), peso = (a) => Math.max(...a.en.map((x) => x.tam)), quieta = (a) => a.en.every((x) => x.des);
    const cont = h('div', { class: 't lista' }), pie = h('div', { class: 'quitar', hidden: true });
    const recargar = () => { E.apps = null; if (E.pag === 'apps') pintar(); };
    const reactivar = (a) => (e) => ocupado(e.target, async () => { const r = await enTodas(a.en.filter((x) => x.des).map((x) => x.t), (t) => llamar('activar', t.serie, a.pkg), L('{0} reactivada', a.nombre)); if (r.length) recargar(); });
    const TIPOS = [
      ['mias', 'Instaladas por ti', 'Se desinstalan del todo, con sus datos', (a) => !a.sistema],
      ['sobran', 'Recomendadas para quitar', 'Vienen de fábrica y casi nadie las necesita. Se desactivan y puedes recuperarlas', (a) => a.prescindible && !quieta(a)],
      ['sistema', 'Todas las de fábrica', 'Se desactivan, no se borran. Si no sabes para qué sirve una, déjala', (a) => a.sistema && !quieta(a)],
      ['des', 'Desactivadas', 'No funcionan ni gastan memoria. Puedes reactivarlas', (a) => a.en.some((x) => x.des)],
    ];
    const quitar = async (e) => {
      const b = e.target, l = E.apps.filter((a) => marcadas.has(a.pkg)), nombres = (x) => x.map((a) => a.nombre).join(', ');
      const fuera = l.filter((a) => !a.sistema), des = l.filter((a) => a.sistema), donde = sel.filter((t) => l.some((a) => a.en.some((x) => x.t.serie === t.serie)));
      if (!await confirmar(l.length === 1 ? L('¿Quitar {0}?', l[0].nombre) : L('¿Quitar {0} apps?', l.length), [
        fuera.length && h('div', { class: 'aviso' }, h('b', {}, 'Se desinstalan con todos sus datos'), h('div', {}, nombres(fuera)), h('div', { class: 'peq' }, 'No se puede deshacer desde aquí')),
        des.length && h('div', { class: 'aviso' }, h('b', {}, 'Se desactivan'), h('div', {}, nombres(des)), h('div', { class: 'peq' }, 'Puedes recuperarlas en «Desactivadas»')),
        h('div', { class: 'peq' }, L('En: {0}', donde.map(nombreT).join(', ')))].filter(Boolean), 'Quitar')) return;
      ocupado(b, async () => {
        await enTodas(donde, async (t) => {
          const mal = [];
          for (const a of l) if (a.en.some((x) => x.t.serie === t.serie && !x.des)) { try { await llamar(a.sistema ? 'desactivar' : 'desinstalar', t.serie, a.pkg); } catch (er) { mal.push(er.message); } }
          if (mal.length) throw new Error(mal.join(' · '));
        }, 'Apps quitadas');
        recargar();
      });
    };
    const barraPie = () => {
      const l = E.apps.filter((a) => marcadas.has(a.pkg));
      pie.hidden = !l.length;
      pie.replaceChildren(h('b', {}, l.length === 1 ? '1 app marcada' : L('{0} apps marcadas', l.length)), h('span', { class: 'tenue' }, tam(l.reduce((n, a) => n + peso(a), 0))),
        h('button', { class: 'b', onclick: () => { marcadas.clear(); dibuja(); } }, 'Desmarcar'), h('button', { class: 'b pri', onclick: quitar }, 'Quitar de la tele'));
    };
    const colores = ['#b3363f', '#3d74c9', '#2b8a62', '#8a5cd6', '#b8742a', '#25858f'];
    const icono = (a) => { const img = (E.iconos ??= {})[a.pkg]; return h('div', { class: 'ico', style: img ? { backgroundImage: urlFoto(img) } : { background: colores[[...a.pkg].reduce((n, c) => n + c.charCodeAt(0), 0) % 6] } }, !img && a.nombre[0].toUpperCase()); };
    const fila = (a) => {
      const des = a.en.some((x) => x.des), puede = !a.protegida && !quieta(a);
      return h(puede ? 'label' : 'div', { class: 'item app' + (marcadas.has(a.pkg) ? ' on' : '') + (puede || des ? '' : ' fija') },
        h('input', { type: 'checkbox', checked: marcadas.has(a.pkg), disabled: !puede, 'aria-label': a.nombre, onchange: (e) => { e.target.checked ? marcadas.add(a.pkg) : marcadas.delete(a.pkg); e.target.closest('.item').classList.toggle('on', e.target.checked); barraPie(); } }),
        icono(a), h('div', { class: 'n' }, h('div', {}, a.nombre), h('div', { class: 'tenue peq', title: a.pkg }, a.motivo || a.pkg)),
        sel.length > 1 && h('span', { class: 'et', title: a.en.map((x) => nombreT(x.t)).join(', ') }, L('{0} de {1} teles', a.en.length, sel.length)),
        des ? h('span', { class: 'et a' }, 'Desactivada') : a.protegida ? h('span', { class: 'et', title: 'La tele la necesita para funcionar' }, 'Necesaria') : a.prescindible === 'opcional' && h('span', { class: 'et a' }, 'Opcional'),
        h('span', { class: 'tam' }, peso(a) ? tam(peso(a)) : '—'),
        des && h('button', { class: 'b mini', type: 'button', onclick: (e) => { e.preventDefault(); reactivar(a)(e); } }, 'Reactivar'),
        h('button', { class: 'b mini', type: 'button', title: 'Más acciones', 'aria-label': 'Más acciones', onclick: (e) => { e.preventDefault(); masAcciones(a, recargar); } }, '⋯'));
    };
    const ayuda = h('p', { class: 'tenue' });
    const dibuja = () => {
      const q = f.txt.trim().toLowerCase(), T = TIPOS.find((x) => x[0] === f.tipo) || TIPOS[0];
      ayuda.textContent = q ? tr('Buscando entre todas las apps') : tr(T[2]);
      const l = E.apps.filter((a) => q ? a.nombre.toLowerCase().includes(q) || a.pkg.toLowerCase().includes(q) : T[3](a))
        .sort((a, b) => (a.protegida - b.protegida) || (f.orden === 'tam' && peso(b) - peso(a)) || a.nombre.localeCompare(b.nombre, IDI));
      cont.replaceChildren(...(l.length ? l.map(fila) : [vacio('No hay apps que coincidan.')]));
      barraPie();
    };
    const instalar = async (l) => { for (const p of l) await enTodas(sel, (t) => llamar('instalar', t.serie, p), L('Instalada {0}', p.split(/[\\/]/).pop())); recargar(); };
    E.soltar = (l) => { aviso('Instalando…'); instalar(l); };
    main.replaceChildren(cab('Aplicaciones', 'Marca las que no quieras y pulsa «Quitar de la tele». Para instalar, arrastra aquí los APK', h('button', { class: 'b', onclick: recargar }, 'Actualizar'),
      h('button', { class: 'b pri', onclick: (e) => ocupado(e.target, async () => instalar(await llamar('elegirApks'))) }, 'Instalar APK')),
    h('div', { class: 'fila', style: { marginBottom: '10px' } }, h('input', { type: 'search', placeholder: 'Buscar app', 'aria-label': 'Buscar app', value: f.txt, oninput: (e) => { f.txt = e.target.value; dibuja(); } }),
      TIPOS.map(([k, n, , si]) => h('button', { class: 'chip' + (f.tipo === k ? ' on' : ''), onclick: (e) => { f.tipo = k; marcadas.clear(); e.target.parentNode.querySelectorAll('.chip').forEach((c) => c.classList.toggle('on', c === e.target)); dibuja(); } }, `${tr(n)} (${E.apps.filter(si).length})`)),
      h('select', { 'aria-label': 'Orden', style: { marginLeft: 'auto' }, onchange: (e) => { f.orden = e.target.value; dibuja(); } }, [['tam', 'Más grandes primero'], ['nombre', 'Por nombre']].map(([v, n]) => h('option', { value: v, selected: f.orden === v }, n)))), ayuda, cont, pie);
    dibuja();
    // Los iconos llegan después, sin hacer esperar a la lista; los da el lanzador instalado en la tele.
    for (const t of sel) {
      const l = E.apps.filter((a) => a.abrible && !(a.pkg in (E.iconos ??= {})) && a.en.some((x) => x.t.serie === t.serie)).map((a) => a.pkg);
      if (l.length) Object.assign(E.iconos, await llamar('imagenes', t.serie, l).catch(() => ({})));
      if (!vigente() || !E.apps) return;
    }
    for (const x of cont.querySelectorAll('.item.app')) { const a = E.apps.find((y) => y.pkg === x.querySelector('.n .peq').title); if (a && E.iconos?.[a.pkg]) x.querySelector('.ico').replaceWith(icono(a)); }
  },

  // ================================================================ Personalizar
  async personalizar(vigente) {
    const sel = elegidas();
    const nuevas = sel.filter((t) => t.lanzador.version && parseFloat(t.lanzador.version) >= 2);
    if (!E.cfg) {
      main.replaceChildren(cab('Personalizar', 'Leyendo el lanzador…'));
      const c = { k: { ...BASE }, favs: [], fotos: {}, apps: [], fondoNuevo: null, tocado: false, filaTocada: false, cambios: 0, enTele: '', probadas: new Set(), leidas: Date.now() };
      const r = await Promise.all(nuevas.map((t) => llamar('apps', t.serie).catch(() => [])));
      const m = new Map(); r.flat().filter((a) => a.abrible && !a.desactivada).forEach((a) => m.set(a.pkg, a.nombre));
      c.apps = [...m].sort((a, b) => a[1].localeCompare(b[1], IDI));
      if (nuevas[0]) { try { const x = await llamar('leerConfig', nuevas[0].serie); Object.assign(c.k, x.config); c.favs = x.favoritas; c.enTele = c.favs.join(); } catch (e) { aviso(e.message, true); } }
      if (!vigente()) return;
      c.leidas = Date.now(); E.cfg = c;
      c.traeFotos = async () => { const todas = c.apps.map((a) => a[0]); for (const t of nuevas) { const f = todas.filter((p) => !c.fotos[p]); if (f.length) Object.assign(c.fotos, await llamar('imagenes', t.serie, f).catch(() => ({}))); } if (E.cfg === c && E.pag === 'personalizar') E.vista?.(); };
      c.traeFotos();
    }
    const c = E.cfg, k = c.k;
    const temas = await llamar('temas');
    if (!vigente()) return;
    const tvEl = h('div', { class: 'tv' });
    const nom = (p) => c.apps.find((a) => a[0] === p)?.[1] || p.split('.').pop();
    const favsEl = h('div', { class: 'lista' });
    const vista = E.vista = () => {
      const ang = { diagonal: '135deg', vertical: '180deg', horizontal: '90deg' }[k.direccion];
      tvEl.style.backgroundImage = k.fondo && c.fondoNuevo ? `url(${c.fondoNuevo})` : `linear-gradient(${ang}, ${k.c1}, ${k.c2}, ${k.c3})`;
      const d = new Date(), w = k.tarjeta / 9.6;
      tvEl.replaceChildren(k.fondo ? h('div', { class: 'osc', style: { opacity: k.oscurecer / 100 } }) : '',
        h('div', { class: 'sup' }, k.reloj && h('span', { class: 'hora' }, d.toLocaleTimeString(IDI, { hour: 'numeric', minute: '2-digit', hour12: !k.reloj24 }).replace(/\s?[ap]\.?\s?m\.?/i, '')), k.reloj && k.fecha && h('span', { class: 'raya' }), k.fecha && h('span', { class: 'fecha' }, d.toLocaleDateString(IDI, { weekday: 'long', day: 'numeric', month: 'long' })), k.titulo && h('span', { class: 'tit' }, k.titulo),
          h('span', { style: { flex: 1 } }), k.btnEntrada && h('span', { class: 'pil' }, '⇄ Entrada'), k.btnApps && h('span', { class: 'pil' }, '▦ Apps'), h('span', { class: 'pil' }, '⚙ Ajustes')),
        h('div', { class: 'dock', style: { background: `rgba(0,0,0,${k.dock / 100})` } }, (c.favs.length ? c.favs : ['app.Ejemplo', 'app.Ejemplo']).map((p, i) => { const f = c.fotos[p]; return h('div', { class: 'ap', style: { width: `${w}cqw` } }, h('div', { class: 'caja' + (f && !f.banner ? ' ico' : ''), style: { borderRadius: `${k.radio / 9.6}cqw`, outline: i === 0 ? `.3cqw solid ${k.borde}` : 'none', backgroundImage: f ? urlFoto(f) : 'none' } }, f ? '' : nom(p)), h('div', { class: 'et2', style: { visibility: k.etiquetas || i === 0 ? 'visible' : 'hidden' } }, nom(p))); })));
      const mover = (i, j) => { const [x] = c.favs.splice(i, 1); c.favs.splice(j, 0, x); fila(); };
      const libres = c.apps.filter((a) => !c.favs.includes(a[0]));
      favsEl.replaceChildren(...c.favs.map((p, i) => h('div', { class: 'item' }, h('div', { class: 'n' }, h('div', {}, nom(p))), h('button', { class: 'b mini', disabled: !i, 'aria-label': L('Subir {0}', nom(p)), onclick: () => mover(i, i - 1) }, '↑'), h('button', { class: 'b mini', disabled: i === c.favs.length - 1, 'aria-label': L('Bajar {0}', nom(p)), onclick: () => mover(i, i + 1) }, '↓'), h('button', { class: 'b mini', 'aria-label': L('Quitar {0}', nom(p)), onclick: () => { c.favs.splice(i, 1); fila(); } }, '✕'))),
        libres.length ? h('select', { 'aria-label': 'Añadir app a la fila', onchange: (e) => { if (e.target.value) { c.favs.push(e.target.value); fila(); } } }, h('option', { value: '' }, 'Añadir app a la fila…'), libres.map((a) => h('option', { value: a[0] }, a[1]))) : '');
    };
    const cambia = () => { c.tocado = true; c.cambios++; vista(); };
    const fila = () => { c.filaTocada = true; cambia(); };
    const op = (n, el, hz) => h('label', { class: 'op' + (hz ? ' h' : '') }, n, el);
    const col = (n, x) => op(n, h('input', { type: 'color', value: k[x], oninput: (e) => { k[x] = e.target.value; cambia(); } }), true);
    const ran = (n, x, a, b) => op(n, h('input', { type: 'range', min: a, max: b, value: k[x], oninput: (e) => { k[x] = +e.target.value; cambia(); } }));
    const si = (n, x) => op(n, casilla(k[x], (v) => { k[x] = v; cambia(); }, n), true);
    const bot = (t) => h('button', { class: 'tema', onclick: () => { Object.assign(k, t.k); c.tocado = true; c.cambios++; pintar(); } }, h('i', { style: { background: `linear-gradient(135deg, ${t.k.c1}, ${t.k.c2}, ${t.k.c3})` } }), t.n);
    // Con una sola tele, la fila solo se envía si se ha cambiado aquí: así no se pisa lo que se cambie con el mando.
    const aplicar = (e) => ocupado(e.target, async () => {
      const n = ++c.cambios, favoritas = c.filaTocada || nuevas.length > 1 ? [...c.favs] : undefined;
      const r = await enTodas(nuevas, (t) => llamar('guardarConfig', t.serie, { config: { ...k }, favoritas }, !!(k.fondo && c.fondoNuevo)), 'Aplicado');
      if (r.length !== nuevas.length || n !== c.cambios) return;
      c.cambios++; c.tocado = c.filaTocada = false; if (favoritas) c.enTele = favoritas.join();
    });
    /** Trae lo que se haya cambiado en la propia tele, sin perder lo que esté a medias aquí. */
    const sincroniza = async (entrando) => {
      if (!nuevas[0] || c.leyendo || document.hidden) return;
      c.leyendo = true;
      const n = c.cambios, x = await llamar('leerConfig', nuevas[0].serie).catch(() => null);
      c.leyendo = false;
      if (!x || !vigente() || E.cfg !== c || n !== c.cambios) return;
      const enTele = x.favoritas.join(), otra = enTele !== c.enTele;
      c.enTele = enTele;
      if (otra && c.filaTocada) aviso('La fila también ha cambiado en la tele. Si pulsas Aplicar, quedará como la ves aquí', true);
      else if (otra) c.favs = x.favoritas;
      if (!c.tocado && Object.keys(BASE).some((q) => (x.config[q] ?? BASE[q]) !== k[q])) { Object.assign(k, BASE, x.config); return pintar(); }
      if (otra) vista();
      // Apps instaladas o quitadas: al entrar, cada 15 s, o antes si la fila trae una desconocida.
      const nueva = x.favoritas.filter((p) => !c.probadas.has(p) && !c.apps.some((a) => a[0] === p));
      if (!nueva.length && Date.now() - c.leidas < (entrando ? 1500 : 15000)) return;
      nueva.forEach((p) => c.probadas.add(p));
      c.leidas = Date.now(); c.leyendo = true;
      const l = await Promise.all(nuevas.map((t) => llamar('abribles', t.serie).catch(() => null)));
      c.leyendo = false;
      if (l.includes(null) || !vigente() || E.cfg !== c) return; // si una no contesta, se deja la lista como estaba
      const apps = [...new Map(l.flat().map((a) => [a.pkg, a.nombre]))].sort((a, b) => a[1].localeCompare(b[1], IDI));
      if (JSON.stringify(apps) === JSON.stringify(c.apps)) return;
      c.apps = apps; vista(); c.traeFotos();
    };
    const poner1 = (e) => ocupado(e.target, async () => { await enTodas(sel.filter((t) => !(t.lanzadorAlDia && t.lanzador.activo)), (t) => llamar('ponerLanzador', t.serie), 'RenewYourTV Launcher listo'); await refrescar(sel); E.cfg = null; if (E.pag === 'personalizar') pintar(); });
    const quitar = async (e) => { const b = e.target; const con = sel.filter((t) => t.lanzador.version); if (await confirmar('¿Quitar el RenewYourTV Launcher?', L('Volverá la pantalla de inicio original en: {0}. Se perderá su configuración.', con.map(nombreT).join(', ')), 'Quitar')) ocupado(b, async () => { await enTodas(con, (t) => llamar('quitarLanzador', t.serie), 'Inicio original restaurado'); await refrescar(con); E.cfg = null; if (E.pag === 'personalizar') pintar(); }); };
    const faltan = sel.filter((t) => !(t.lanzadorAlDia && t.lanzador.activo));
    main.replaceChildren(cab('Personalizar', 'Así se verá la pantalla de inicio de tus teles',
      sel.some((t) => t.lanzador.version) && h('button', { class: 'b', onclick: quitar }, 'Quitar lanzador'),
      h('button', { class: 'b pri', disabled: !nuevas.length, onclick: aplicar }, nuevas.length > 1 ? L('Aplicar a {0} teles', nuevas.length) : 'Aplicar')),
    faltan.length ? h('div', { class: 't', style: { marginBottom: '16px' } }, h('div', { class: 'fila', style: { justifyContent: 'space-between' } }, h('span', {}, L('Falta instalar, actualizar o activar el RenewYourTV Launcher en: {0}.', faltan.map(nombreT).join(', '))), h('button', { class: 'b pri', onclick: poner1 }, faltan.every((t) => t.lanzador.activo) ? 'Actualizar lanzador' : 'Instalar y usar como inicio'))) : '',
    h('div', { class: 'temas' }, TEMAS.map(bot), temas.map(bot), h('button', { class: 'tema', onclick: () => formulario('Guardar tema', '', [{ n: 'Nombre', ej: 'Mi tema' }], 'Guardar', async (n) => { if (!n.trim()) throw new Error('Escribe un nombre'); const { c1, c2, c3, borde, direccion } = k; await llamar('guardarTemas', [...temas, { n: n.trim().slice(0, 14), k: { c1, c2, c3, borde, direccion } }]); pintar(); }) }, h('i', { style: { display: 'grid', placeItems: 'center', fontStyle: 'normal', fontSize: '20px' } }, '+'), 'Guardar este')),
    h('div', { class: 'pers' }, h('div', {}, tvEl, k.fondo && !c.fondoNuevo ? h('p', { class: 'tenue peq', style: { marginTop: '8px' } }, 'La tele ya tiene una imagen de fondo propia; aquí se ve el degradado.') : '', h('div', { class: 't', style: { marginTop: '16px' } }, h('h2', {}, 'Fila de inicio'), !c.apps.length && h('p', { class: 'tenue peq' }, 'Disponible cuando el RenewYourTV Launcher 2.0 esté instalado.'), favsEl)),
      h('div', { class: 't' }, h('h2', {}, 'Fondo'), col('Color 1', 'c1'), col('Color 2', 'c2'), col('Color 3', 'c3'),
        op('Dirección', h('select', { onchange: (e) => { k.direccion = e.target.value; cambia(); } }, ['diagonal', 'vertical', 'horizontal'].map((x) => h('option', { value: x, selected: k.direccion === x }, x[0].toUpperCase() + x.slice(1))))),
        h('div', { class: 'fila', style: { marginBottom: '12px' } }, h('button', { class: 'b mini', onclick: (e) => ocupado(e.target, async () => { const u = await llamar('elegirFondo'); if (u) { c.fondoNuevo = u; k.fondo = true; c.tocado = true; c.cambios++; pintar(); } }) }, 'Elegir imagen'), k.fondo && h('button', { class: 'b mini', onclick: () => { k.fondo = false; c.fondoNuevo = null; c.tocado = true; c.cambios++; pintar(); } }, 'Quitar imagen')),
        k.fondo && ran('Oscurecer imagen', 'oscurecer', 0, 90),
        h('h2', {}, 'Tarjetas'), ran('Tamaño', 'tarjeta', 110, 260), ran('Esquinas', 'radio', 0, 48), ran('Opacidad de la fila', 'dock', 0, 100), col('Borde al seleccionar', 'borde'), si('Mostrar siempre los nombres', 'etiquetas'),
        h('h2', {}, 'Barra superior'), si('Reloj', 'reloj'), si('Formato 24 horas', 'reloj24'), si('Fecha', 'fecha'), si('Botón Apps', 'btnApps'), si('Botón Entrada', 'btnEntrada'),
        op('Texto', h('input', { type: 'text', maxLength: 30, value: k.titulo, placeholder: 'Salón', oninput: (e) => { k.titulo = e.target.value; cambia(); } })))));
    vista();
    sincroniza(true);
    E.reloj = setInterval(() => sincroniza(false), 5000);
  },

  // ================================================================ Mando
  mando(vigente) {
    const sel = elegidas(), t = sel[0];
    const pant = h('div', { class: 'pant tenue' }, 'Pulsa «Ver pantalla»');
    let viendo = false, cargando = false;
    const foto = async () => { if (cargando) return; cargando = true; try { const d = await llamar('captura', t.serie); if (vigente()) pant.replaceChildren(h('img', { src: 'data:image/png;base64,' + d, alt: L('Pantalla de {0}', nombreT(t)) })); } catch (e) { if (vigente()) { pant.textContent = e.message; } } cargando = false; };
    const pulsa = (k) => enTodas(sel, (x) => llamar('tecla', x.serie, k));
    const b = (k, x, n, cl) => h('button', { class: cl, title: n, 'aria-label': n, onclick: () => pulsa(k) }, x);
    const txt = h('input', { type: 'text', placeholder: 'Escribir en la tele', 'aria-label': 'Texto para escribir en la tele', style: { flex: 1 } });
    const enl = h('input', { type: 'text', placeholder: 'Enlace para abrir en la tele (vídeo, web…)', 'aria-label': 'Enlace para abrir en la tele', style: { flex: 1 } });
    main.replaceChildren(cab('Mando', sel.length > 1 ? L('Controlas {0} teles a la vez; la imagen es de {1}', sel.length, nombreT(t)) : nombreT(t)),
      h('div', { class: 'mando' }, h('div', { class: 'ctl' },
        b('encender', 'Encender', 'Encender'), b('silencio', 'Mudo', 'Silenciar'), b('apagar', 'Apagar', 'Apagar'), h('hr'),
        h('span'), b('arriba', '▲', 'Arriba'), h('span'), b('izquierda', '◀', 'Izquierda'), b('ok', 'OK', 'Aceptar', 'ok'), b('derecha', '▶', 'Derecha'), h('span'), b('abajo', '▼', 'Abajo'), h('span'), h('hr'),
        b('atras', 'Atrás', 'Atrás'), b('inicio', 'Inicio', 'Inicio'), b('menu', 'Menú', 'Menú'), h('hr'),
        b('volmenos', 'Vol −', 'Bajar volumen'), b('play', '⏯', 'Reproducir o pausar'), b('volmas', 'Vol +', 'Subir volumen'), b('canalmenos', 'Canal −', 'Canal anterior'), h('span'), b('canalmas', 'Canal +', 'Canal siguiente')),
      h('div', {}, pant, h('div', { class: 'fila', style: { margin: '12px 0' } },
        h('button', { class: 'b', onclick: (e) => { viendo = !viendo; e.target.textContent = viendo ? 'Parar' : 'Ver pantalla'; clearInterval(E.reloj); if (viendo) { foto(); E.reloj = setInterval(foto, 1200); } } }, 'Ver pantalla'),
        h('button', { class: 'b', onclick: (e) => ocupado(e.target, async () => { const r = await llamar('guardarCaptura', t.serie); if (r) aviso(L('Guardada en {0}', r)); }) }, 'Guardar captura'),
        h('button', { class: 'b', onclick: (e) => ocupado(e.target, async () => { const r = await llamar('grabar', t.serie, 15); if (r) aviso(L('Guardada en {0}', r)); }) }, 'Grabar 15 s')),
      h('form', { class: 'fila', onsubmit: (e) => { e.preventDefault(); enTodas(sel, (x) => llamar('escribir', x.serie, txt.value)).then((r) => { if (r.length) txt.value = ''; }); } }, txt, h('button', { class: 'b' }, 'Escribir'), h('button', { class: 'b', type: 'button', onclick: () => pulsa('borrar') }, 'Borrar'), h('button', { class: 'b', type: 'button', onclick: () => pulsa('intro') }, 'Intro')),
      h('form', { class: 'fila', style: { marginTop: '10px' }, onsubmit: (e) => { e.preventDefault(); enTodas(sel, (x) => llamar('enlace', x.serie, enl.value), 'Enlace abierto').then((r) => { if (r.length) enl.value = ''; }); } }, enl, h('button', { class: 'b' }, 'Abrir enlace')),
      h('p', { class: 'tenue peq', style: { marginTop: '10px' } }, 'También con el teclado: flechas, Intro, Esc (atrás) e Inicio.'))));
    E.pulsa = pulsa;
  },

  // ================================================================ Ajustes
  async ajustes(vigente) {
    const sel = elegidas();
    main.replaceChildren(cab('Ajustes de la tele', 'Leyendo…'));
    const r = await enTodas(sel, (t) => llamar('leerAjustes', t.serie));
    if (!vigente()) return;
    const comun = (k) => { const v = new Set(r.map((x) => String(x.v[k] ?? ''))); return v.size === 1 ? [...v][0] : null; };
    const A = [
      ['animaciones', 'Animaciones', 'Reducirlas hace que la tele parezca más rápida', [['1', 'Normales'], ['0.5', 'Rápidas'], ['0', 'Sin animaciones']]],
      ['salvapantallas', 'Salvapantallas', 'Tiempo sin tocar el mando hasta que aparece', [['300000', '5 minutos'], ['600000', '10 minutos'], ['900000', '15 minutos'], ['1800000', '30 minutos'], ['3600000', '1 hora'], ['2147483647', 'Nunca']]],
      ['dns', 'DNS privado', 'AdGuard bloquea muchos anuncios y rastreadores en toda la tele (Android 9 o superior)', [['auto', 'Automático'], ['dns.adguard-dns.com', 'AdGuard, sin anuncios'], ['one.one.one.one', 'Cloudflare'], ['dns.google', 'Google']]],
      ['texto', 'Tamaño del texto', 'Afecta a los menús y a muchas apps', [['0.85', 'Pequeño'], ['1', 'Normal'], ['1.15', 'Grande'], ['1.3', 'Muy grande']]],
      ['cec', 'Control por HDMI (CEC)', 'Encender y apagar a la vez la tele y los aparatos conectados', [['1', 'Activado'], ['0', 'Desactivado']]],
      ['despierta', 'Pantalla siempre encendida', 'Mientras esté enchufada. Cuidado con las pantallas OLED', [['0', 'No'], ['3', 'Sí']]],
    ];
    main.replaceChildren(cab('Ajustes de la tele', L('Se aplican a {0}', sel.map(nombreT).join(', '))), h('div', { class: 't lista' }, A.map(([k, n, d, ops]) => {
      const act = comun(k), hay = ops.find(([v]) => v === act || (act && Number(v) === Number(act)));
      return h('label', { class: 'item' }, h('div', { class: 'n' }, h('div', {}, n), h('div', { class: 'tenue peq' }, d)), h('select', { onchange: async (e) => { const s = e.target; s.disabled = true; await enTodas(sel, (t) => llamar('ponerAjuste', t.serie, k, s.value), `${tr(n)}: ${s.selectedOptions[0].text}`); if (vigente()) pintar(); } },
        !hay && h('option', { value: '', selected: true, disabled: true }, act === null ? 'Distinto en cada tele' : act ? 'Otro valor' : 'Sin cambiar'), ops.map(([v, x]) => h('option', { value: v, selected: hay && hay[0] === v }, x))));
    }), sel.length === 1 && h('div', { class: 'item' }, h('div', { class: 'n' }, h('div', {}, 'Nombre en la red'), h('div', { class: 'tenue peq' }, L('Ahora: {0}. Es el que ven Chromecast y el móvil', sel[0].nombre))), h('button', { class: 'b', onclick: () => formulario('Nombre en la red', '', [{ n: 'Nombre', valor: sel[0].nombre }], 'Guardar', async (n) => { await llamar('renombrar', sel[0].serie, n); await refrescar(sel); pintar(); }) }, 'Cambiar'))));
  },

  // ================================================================ Deshacer
  async historial(vigente) {
    const l = await llamar('historial');
    if (!vigente()) return;
    main.replaceChildren(cab('Deshacer cambios', 'Apps que has desactivado con RenewYourTV'), l.length ? h('div', {}, l.map((g) => {
      const t = listas().find((x) => x.id === g.id);
      const act = (ps, b) => ocupado(b, async () => { let n = 0; for (const p of ps) { try { if (await llamar('activar', t.serie, p)) n++; } catch (e) { aviso(e.message, true); } } if (n) aviso(L('Apps reactivadas: {0}', n)); E.apps = E.analisis = null; if (E.pag === 'historial') pintar(); });
      return h('div', { class: 't sep' }, h('div', { class: 'cabt' }, h('b', {}, g.nombre), t ? h('button', { class: 'b', onclick: (e) => act(g.apps.map((a) => a.pkg), e.target) }, 'Reactivar todas') : h('span', { class: 'tenue' }, 'No conectada')),
        h('div', { class: 'lista' }, g.apps.map((a) => h('div', { class: 'item' }, h('div', { class: 'n' }, h('div', {}, a.nombre), h('div', { class: 'tenue peq' }, `${a.pkg} · ${new Date(a.fecha).toLocaleDateString(IDI)}`)), t && h('button', { class: 'b mini', onclick: (e) => act([a.pkg], e.target) }, 'Reactivar')))));
    })) : vacio('No has desactivado ninguna app con RenewYourTV. Las que ya estaban desactivadas aparecen en Aplicaciones > Desactivadas.'));
  },
};

Object.assign(paginas, paginasExtra);

const BASE = { c1: '#c2121c', c2: '#5a0610', c3: '#000000', borde: '#ffffff', direccion: 'diagonal', titulo: '', reloj: true, fecha: true, reloj24: true, etiquetas: false, btnApps: true, btnEntrada: true, fondo: false, tarjeta: 168, radio: 14, dock: 40, oscurecer: 30 };
const TEMAS = [
  ['Rojo', '#c2121c', '#5a0610', '#000000', '#ffffff'], ['Océano', '#0f6fb8', '#07304f', '#000000', '#7fd0ff'], ['Bosque', '#1c8a5a', '#0a3a2a', '#000000', '#a8f0c8'],
  ['Violeta', '#7a2bd1', '#2f0d5c', '#050010', '#e0c3ff'], ['Atardecer', '#f0722a', '#8f1d4d', '#1a0522', '#ffe0b0'], ['Grafito', '#4a4f57', '#1f2227', '#000000', '#ffffff'], ['Negro', '#000000', '#000000', '#000000', '#e0202c'],
].map(([n, c1, c2, c3, borde]) => ({ n, k: { c1, c2, c3, borde, direccion: 'diagonal' } }));

$('#nav').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) ir(b.dataset.p); });
addEventListener('keydown', (e) => {
  if (E.pag !== 'mando' || !elegidas().length || $('#dlg').open || e.target.matches('input,select') || (e.key === 'Enter' && e.target.matches('button'))) return;
  const k = { ArrowUp: 'arriba', ArrowDown: 'abajo', ArrowLeft: 'izquierda', ArrowRight: 'derecha', Enter: 'ok', Escape: 'atras', Home: 'inicio' }[e.key];
  if (k) { e.preventDefault(); E.pulsa(k); }
});

// Arrastrar archivos: instala en Aplicaciones, sube en Archivos.
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', (e) => {
  e.preventDefault();
  const l = [...e.dataTransfer.files].map((f) => window.tv.rutaDe(f)).filter(Boolean);
  if (l.length && (elegidas().length || E.pag === 'implementaciones')) E.soltar?.(l);
});

(async () => {
  const i = await llamar('idioma');
  DIC = i.dic; IDI = document.documentElement.lang = i.actual;
  for (const b of document.querySelectorAll('#nav button, header .tenue')) b.textContent = tr(b.textContent);
  $('#pie').replaceChildren(h('select', { 'aria-label': 'Idioma', onchange: async (e) => { await llamar('cambiarIdioma', e.target.value); location.reload(); } },
    i.disponibles.map((l) => { const n = new Intl.DisplayNames([l], { type: 'language' }).of(l); return h('option', { value: l, selected: l === IDI }, n[0].toUpperCase() + n.slice(1)); })), h('span', { class: 'tenue peq' }, `v${i.version}`));
  chips(); pintar(); buscar();
  const n = await llamar('novedad').catch(() => null);
  if (n) $('#pie').before(h('button', { id: 'nueva', class: 'b', onclick: () => llamar('abrirNovedad') }, L('Descargar la versión {0}', n.version)));
})();
