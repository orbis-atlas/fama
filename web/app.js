'use strict';
const $ = id => document.getElementById(id);
const TEMAS = { '': 'Todo', conflicto: 'Conflictos', politica: 'Política', economia: 'Economía', desastre: 'Desastres', sucesos: 'Sucesos', ciencia: 'Ciencia y salud', deporte: 'Deporte', otros: 'Otros' };
const SECCIONES = { '': 'Portada', populares: 'Populares', redes: 'TikTok y más', comentar: 'Para comentar', continentes: 'Continentes', culturas: 'Culturas', noticias: 'Noticias', curiosos: 'Curiosos', divertidos: 'Divertidos', animales: 'Animales', increibles: 'Increíbles' };
const TIPOS = { '': 'Todo', comida: 'Comida', musica: 'Música', viajes: 'Viajes', tradiciones: 'Tradiciones' };
const CONTINENTES = {
  latam: ['América Latina', 'AR BO BR CL CO EC MX PE VE'], norte: ['Norteamérica', 'CA US'], europa: ['Europa', 'DE ES EU FR GB IT UA'],
  africa: ['África', 'EG GH KE NG UG ZA'], asia: ['Asia', 'AE AZ CN ID IL IN JP KR PH PK QA SG TH TR TW VN'], oceania: ['Oceanía', 'AU NZ'],
};
const continenteDe = {};
for (const [k, [, ps]] of Object.entries(CONTINENTES)) for (const p of ps.split(' ')) continenteDe[p] = k;
const POR_CONTINENTE = 4;
/* TikTok, Instagram y Facebook no ofrecen un listado abierto de virales: se muestran sus recuadros oficiales de perfil. */
const REDES = {
  tiktok: ['TikTok', u => `https://www.tiktok.com/embed/@${u}`, u => `https://www.tiktok.com/@${u}`, {
    'khaby.lame': 'Khaby Lame', mrbeast: 'MrBeast', tiktok: 'TikTok', bellapoarch: 'Bella Poarch', zachking: 'Zach King', 'kimberly.loaiza': 'Kimberly Loaiza',
    bts_official_bighit: 'BTS', willsmith: 'Will Smith', cznburak: 'CZN Burak', espn: 'ESPN', 'bayashi.tiktok': 'Bayashi', noelgoescrazy: 'Noel Goes Crazy',
    gordonramsayofficial: 'Gordon Ramsay', redbull: 'Red Bull', dudeperfect: 'Dude Perfect', luisitocomunica: 'Luisito Comunica', ladbible: 'LADbible',
    natgeo: 'National Geographic', masakakidsafricana: 'Masaka Kids Africana', thedodo: 'The Dodo' }],
  instagram: ['Instagram', u => `https://www.instagram.com/${u}/embed/`, u => `https://www.instagram.com/${u}/`, {
    natgeo: 'National Geographic', nasa: 'NASA', mrbeast: 'MrBeast', '9gag': '9GAG', cznburak: 'CZN Burak', luisitocomunica: 'Luisito Comunica', zachking: 'Zach King',
    thedodo: 'The Dodo', 'bts.bighitofficial': 'BTS', fifaworldcup: 'FIFA World Cup', redbull: 'Red Bull', bbcearth: 'BBC Earth', dudeperfect: 'Dude Perfect', tasty: 'Tasty' }],
  facebook: ['Facebook', u => `https://www.facebook.com/plugins/page.php?href=${encodeURIComponent('https://www.facebook.com/' + u)}&tabs=timeline&width=300&height=464&small_header=true`, u => `https://www.facebook.com/${u}`, {
    natgeo: 'National Geographic', NASA: 'NASA', '9gag': '9GAG', redbull: 'Red Bull', buzzfeedtasty: 'Tasty' }],
};
const PAGINA = 47;
const nombrePais = new Intl.DisplayNames(['es'], { type: 'region' });
const lugar = c => c === 'EU' ? 'Europa' : nombrePais.of(c);
const corto = new Intl.NumberFormat('es', { notation: 'compact', maximumFractionDigits: 1 });
const sinTilde = s => s.normalize('NFD').replace(/\p{Mn}/gu, '').toLowerCase();

let ocultos = 0;
let datos = null, lista = [], cuantos = PAGINA, actual = -1;
let guardados = leerGuardados();
const F = { sec: '', q: '', tema: '', tipo: '', cont: '', pais: '', idioma: '', red: '', dias: '', orden: 'viral', guard: '', pop: '' };
const DE_FABRICA = { ...F };
function leerEnlace() {
  Object.assign(F, DE_FABRICA);
  for (const [k, v] of new URLSearchParams(location.hash.slice(1))) if (k in F) F[k] = v;
  if (!['1', '3', '7', '30'].includes(F.dias)) F.dias = '';
  if (!(F.sec in SECCIONES)) F.sec = '';
  if (!['viral', 'ritmo', 'mult', 'n', 't'].includes(F.orden)) F.orden = 'viral';
}
leerEnlace();
/* Las noticias caducan en un día; lo demás se publica menos y aguanta una semana. */
const diasActivos = () => F.dias || (F.sec === 'culturas' ? '30' : F.sec && F.sec !== 'noticias' ? '7' : '1');
const HISPANOS = new Set(['CL', 'AR', 'MX', 'CO', 'PE', 'VE', 'ES', 'BO', 'EC']);
const esEspanol = v => v.es || HISPANOS.has(v.pais) || /español|mundo|telemundo|univision/i.test(v.canal) || (v.red === 'bluesky' && /[ñ¿¡]|\b(el|los|las|una|del|con|por|para|que)\b.*\b(el|la|los|las|de|en|que|y)\b/i.test(v.titulo) && !/\b(the|and|of|não|uma|les|est|avec)\b/i.test(v.titulo));
/* Titulares sobre todo en alfabeto no latino: siguen en el muro, pero no lo encabezan. */
const otroAlfabeto = v => (v.titulo.match(/(?!\p{Script=Latin})\p{L}/gu) || []).length > 12;

function leerGuardados() { try { return JSON.parse(localStorage.getItem('fama.guardados')) || {}; } catch { return {}; } }
function el(tag, clase, texto) { const e = document.createElement(tag); if (clase) e.className = clase; if (texto != null) e.textContent = texto; return e; }
function hace(t) {
  const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
  return m < 1 ? 'ahora mismo' : m < 60 ? `hace ${m} min` : m < 2880 ? `hace ${Math.round(m / 60)} h` : `hace ${Math.round(m / 1440)} días`;
}
const unidad = v => v.red === 'youtube' ? 'visitas' : 'interacciones';
const origen = v => [v.canal, v.pais && lugar(v.pais), hace(v.t)].filter(Boolean).join(' · ');

/* Traducciones automáticas de los títulos (traducir.py). En Populares el título de YouTube se deja intacto y la traducción va debajo. */
let trad = {}, enOriginal = false;
try { enOriginal = localStorage.getItem('trotaclips.original') === '1'; } catch {}
const traduccion = v => enOriginal ? '' : v.tes || '';
const titulo = v => v.sec !== 'populares' && traduccion(v) || v.titulo;
async function cargarTraducciones() {
  try { const r = await fetch('data/traducciones.json', { cache: 'no-cache' }); if (r.ok) trad = await r.json(); } catch {}
  $('trad').hidden = !Object.values(trad).some(x => x[1]);
}

/* Para comentar: humor, animales, curiosidades y hazañas que dan juego en una reacción. Sin noticias, que
   tienen su sección, ni títulos que hablen de víctimas. */
const DELICADO = /\b(slain|bod(y|ies)|corpse|rampage|stabb\w*|kill\w*|murder\w*|dead|dies|died|death|victims?|rape\w*|abus\w*|suicid\w*|war|hostages?|injur\w*|cad[aá]ver\w*|cuerpos?|muert\w*|muri[oó]|muere\w*|fallec\w*|mata\w*|asesin\w*|v[ií]ctimas?|herid[oa]s?|violaci[oó]n|suicidi\w*|guerra|invasi[oó]n|intervenci[oó]n|secuestr\w*|desaparecid\w*|c[aá]ncer|balea\w*|dispar\w*|mortos?|morte|morr\w*)(?!\p{L})/iu;
function sirveParaComentar(v) {
  if (v.sec === 'noticias' || DELICADO.test(v.titulo) || ['conflicto', 'sucesos'].includes(v.tema)) return false;
  return v.red === 'youtube' ? v.mult >= 1.5 : v.p >= 0.7;
}
const reciente = v => Date.now() / 1000 - v.t < 172800;
const puntosComentar = v => v.p + Math.min(Math.log10(v.mult || 1), 1.5) * 0.2 + (v.corto ? 0.15 : 0) + (reciente(v) ? 0.15 : 0) + (esEspanol(v) ? 0.15 : 0);
const motivos = v => [v.corto && 'Vertical', reciente(v) && 'Reciente', esEspanol(v) && 'En español', v.mult >= 10 && 'Muy por encima de su canal'].filter(Boolean);
const ficha = v => `${v.titulo}\n${v.tes ? `En español: ${v.tes}\n` : ''}Canal: ${v.canal} (${v.red === 'youtube' ? 'YouTube' : 'Bluesky'})\n${v.url}\n${v.n == null ? '' : `${corto.format(v.n)} ${unidad(v)}, `}${new Date(v.t * 1000).toLocaleDateString('es')}`;
async function copiar(boton, texto) {
  const antes = boton.textContent; let ok = true;
  try { await navigator.clipboard.writeText(texto); } catch { ok = false; }
  boton.textContent = ok ? 'Copiado' : 'No se pudo copiar'; setTimeout(() => { boton.textContent = antes; }, 1600);
}

/* Evita que un canal o un país muy activo ocupe todo el principio del muro. */
function repartir(vs) {
  const canal = {}, pais = {}, sec = {};
  return vs.map(v => {
    const c = canal[v.cid] = (canal[v.cid] ?? -1) + 1, p = v.pais && !F.pais ? (pais[v.pais] = (pais[v.pais] ?? -1) + 1) : 0;
    const s = F.sec && !['comentar', 'continentes'].includes(F.sec) ? 0 : sec[v.sec] = (sec[v.sec] ?? (v.sec === 'noticias' ? 5 : -1)) + 1;      // en portada, las secciones se turnan
    return [(F.sec === 'comentar' ? puntosComentar(v) : v.p) - s * 0.02 - c * 0.05 - p * 0.012 - (F.pais || traduccion(v) || !otroAlfabeto(v) ? 0 : 0.12), v];
  }).sort((a, b) => b[0] - a[0]).map(x => x[1]);
}

function filtrar() {
  const palabras = sinTilde(F.q).split(/\s+/).filter(Boolean), desde = Date.now() / 1000 - diasActivos() * 86400;
  let vs = F.guard ? Object.values(guardados) : datos.videos.filter(v => v.t >= desde);
  vs = vs.filter(v => (!F.sec || (F.sec === 'comentar' ? sirveParaComentar(v) : F.sec === 'continentes' ? !!continenteDe[v.pais] : v.sec === F.sec)) && (!F.tipo || v.tipo === F.tipo) && (!F.cont || continenteDe[v.pais] === F.cont) && (!F.tema || v.tema === F.tema) && (!F.pais || v.pais === F.pais) && (!F.idioma || esEspanol(v)) && (!F.red || v.red === F.red));
  if (palabras.length) vs = vs.filter(v => { const s = sinTilde(v.titulo + ' ' + (v.tes || '') + ' ' + v.canal); return palabras.every(p => s.includes(p)); });
  if (!F.guard) { const antes = vs.length; vs = vs.filter(v => !bloqueados[v.id]); ocultos = antes - vs.length; } else ocultos = 0;
  const k = F.orden;
  if (k === 'viral') return repartir(vs.sort((a, b) => b.p - a.p));
  // Visitas e interacciones no se comparan: primero YouTube, después Bluesky.
  if (k === 'n' || k === 'ritmo') return vs.sort((a, b) => (a.red < b.red) - (a.red > b.red) || b[k] - a[k]);
  return vs.sort((a, b) => (b[k] ?? -1) - (a[k] ?? -1));
}

function tarjeta(v, i, igual) {
  const vert = v.corto && !igual;
  const a = el('article', 'v' + (i === 0 && !igual ? ' gran' : '') + (vert ? ' vert' : ''));
  const foto = el('div', 'foto');
  if (/^https:\/\//.test(v.img)) { const im = el('img'); im.src = v.img; im.alt = ''; im.loading = i < 8 ? 'eager' : 'lazy'; im.onerror = () => im.remove();
    if ((vert || i === 0 && !igual) && v.red === 'youtube') {   // vertical o grande; si no existe, YouTube manda una de 120 px
      const normal = v.img, volver = () => { im.onload = null; im.onerror = () => im.remove(); im.src = normal; };
      im.onload = () => { if (im.naturalWidth <= 120) volver(); }; im.onerror = volver; im.src = normal.replace('hqdefault', vert ? 'oardefault' : 'maxresdefault');
    }
    foto.append(im); }
  a.dataset.s = v.sec; foto.append(el('span', 'marca-red', (F.sec && !['comentar', 'continentes'].includes(F.sec) ? '' : (SECCIONES[v.sec] || 'Noticias') + ' · ') + (v.red === 'youtube' ? 'YouTube' : 'Bluesky') + (v.corto && !vert ? ' vertical' : '')));
  const h = el('h3'), b = el('button', '', titulo(v)); b.onclick = () => abrir(i); h.append(b);
  const cif = el('p', 'cif'); cif.append(el('b', '', v.n == null ? '' : corto.format(v.n)), v.n == null ? 'Visitas ocultas' : v.ritmo == null ? ` ${unidad(v)}` : ` ${unidad(v)} · ${corto.format(v.ritmo)}/h`);
  if (v.mult >= 2) foto.append(el('span', 'alto', `${corto.format(v.mult)}× lo normal`));
  a.append(foto, h); if (v.sec === 'populares' && traduccion(v)) a.append(el('p', 'trad', v.tes));
  a.append(el('p', 'de', origen(v)), cif);
  if (F.sec === 'comentar' && motivos(v).length) a.append(el('p', 'por', motivos(v).join(' · ')));
  return a;
}

/* Listas de la API de YouTube: se muestran en su orden, sin puntuarlas ni mezclarlas con las demás. */
let popu = null;
const bandera = k => { const i = el('img', 'bandera'); i.src = `https://cdn.jsdelivr.net/gh/lipis/flag-icons@7.2.3/flags/4x3/${k.toLowerCase()}.svg`; i.alt = ''; i.width = 28; i.height = 21; i.onerror = () => i.remove(); return i; };
const flecha = () => $('menu').querySelector('svg').cloneNode(true);
function abrirPaises(si) { $('paises').hidden = !si; $('elegir')?.setAttribute('aria-expanded', si); }
const nombrePop = k => k === 'mundo' ? 'Lo más visto en 48 h' : k === 'espanol' ? 'En español' : lugar(k);
async function cargarPopulares() {
  const previo = popu?.generado;
  try {
    const r = await fetch('data/populares.json', { cache: 'no-cache' }), d = r.ok ? await r.json() : null;
    popu = d && Date.now() / 1000 - d.generado < 93600 && Object.keys(d.listas).length ? d : null;
  } catch { popu = null; }
  [...$('secs').children].find(b => b.dataset.s === 'populares').hidden = !popu;
  if (popu && popu.generado === previo) return;
  const ks = popu ? Object.keys(popu.listas) : [], fijas = ks.filter(k => k.length > 2);
  const boton = k => {
    const b = el('button'); if (k.length === 2) b.append(bandera(k)); b.append(nombrePop(k)); b.dataset.k = k;
    b.onclick = () => { F.pop = k; F.guard = ''; abrirPaises(false); pintar(); if (k.length === 2) $('elegir').focus(); }; return b;
  };
  const elegir = el('button'); elegir.id = 'elegir'; elegir.setAttribute('aria-controls', 'paises'); elegir.onclick = () => abrirPaises($('paises').hidden);
  $('popBot').replaceChildren(...fijas.map(boton), elegir);
  $('paises').replaceChildren(...ks.filter(k => !fijas.includes(k)).sort((a, b) => lugar(a).localeCompare(lugar(b), 'es')).map(boton));
  abrirPaises(false); pintarElegir();
}
function pintarElegir() {
  const e = $('elegir'), k = F.pop.length === 2 && !F.guard ? F.pop : ''; if (!e) return;
  e.replaceChildren(...(k ? [bandera(k), lugar(k)] : ['Elegir país']), flecha()); e.setAttribute('aria-pressed', !!k);
  if (k) e.setAttribute('aria-label', `${lugar(k)}, cambiar de país`); else e.removeAttribute('aria-label');
}
const videoPopular = id => { const v = popu?.videos[id]; return v && { id: 'yt:' + id, red: 'youtube', sec: 'populares', p: 0, mult: null, ritmo: null, tes: trad['yt:' + id]?.[1], tema: '', pais: '', img: `https://i.ytimg.com/vi/${id}/hqdefault.jpg`, url: `https://www.youtube.com/watch?v=${id}`, ...v }; };
function listaPopulares() {
  if (!(F.pop in popu.listas)) F.pop = Object.keys(popu.listas)[0];
  const ps = sinTilde(F.q).split(/\s+/).filter(Boolean);
  const vs = popu.listas[F.pop].map(videoPopular).filter(v => ps.every(p => sinTilde(v.titulo + ' ' + (v.tes || '') + ' ' + v.canal).includes(p)));
  const ven = vs.filter(v => !bloqueados[v.id]); ocultos = vs.length - ven.length; return ven;
}

let perfilesDe = null;
function pintarPerfiles() {
  const ver = F.sec === 'redes', k = F.red in REDES ? F.red : 'tiktok';
  $('perfiles').hidden = $('avisoRedes').hidden = $('redesBot').hidden = !ver;
  $('muro').hidden = $('filtrosV').hidden = $('cuenta').parentElement.hidden = ver;
  if (!ver) { $('perfiles').replaceChildren(); perfilesDe = null; return; }   // al salir se detiene lo que esté sonando
  for (const b of $('redesBot').children) b.setAttribute('aria-pressed', b.dataset.r === k);
  const q = F.q.trim().toLowerCase(), clave = k + '|' + q;
  if (clave === perfilesDe) return;
  perfilesDe = clave;
  const [red, marco, enlace, gente] = REDES[k];
  const fichas = Object.entries(gente).filter(([u, n]) => !q || (u + ' ' + n).toLowerCase().includes(q)).map(([u, n]) => {
    const a = el('article', 'perfil ' + k), f = el('iframe'), e = el('a', '', n);
    f.loading = 'lazy'; f.title = `${n} en ${red}`; f.allow = 'autoplay; encrypted-media; fullscreen; picture-in-picture'; f.allowFullscreen = true; f.src = marco(u);
    e.href = enlace(u); e.target = '_blank'; e.rel = 'noopener'; const h = el('h3'); h.append(e); a.append(h, f); return a;
  });
  $('perfiles').replaceChildren(...(fichas.length ? fichas : [el('p', 'vacio', 'Ningún creador con ese nombre en esta red.')]));
}

function pintar(reiniciar = true) {
  if (F.sec !== 'redes' && F.red in REDES) F.red = '';
  if (F.sec === 'populares' && !popu) F.sec = '';
  if (F.sec !== 'populares') F.pop = '';
  const pop = F.sec === 'populares', deApi = pop && !F.guard, propios = deApi ? listaPopulares() : null;
  if (reiniciar) cuantos = PAGINA;
  const act = Object.entries(F).filter(([k, v]) => v && !(k === 'orden' && v === 'viral'));
  history.replaceState(null, '', act.length ? '#' + new URLSearchParams(act) : location.pathname);
  lista = propios || filtrar();
  const total = lista.length, muro = $('muro'), resumen = F.sec === 'continentes' && !F.cont && !F.guard;
  if (resumen) {                         // un puñado de cada continente, con acceso a todos
    const grupos = Object.keys(CONTINENTES).map(k => [k, lista.filter(v => continenteDe[v.pais] === k)]).filter(g => g[1].length);
    lista = grupos.flatMap(g => g[1].slice(0, POR_CONTINENTE)); let i = 0;
    muro.replaceChildren(...grupos.flatMap(([k, vs]) => {
      const cab = el('div', 'cab'), b = el('button', 'btn', `Ver ${vs.length}`); b.setAttribute('aria-label', `Ver los ${vs.length} vídeos de ${CONTINENTES[k][0]}`);
      b.onclick = () => { F.cont = k; pintar(); scrollTo(0, 0); }; cab.append(el('h2', '', CONTINENTES[k][0]), b);
      return [cab, ...vs.slice(0, POR_CONTINENTE).map(v => tarjeta(v, i++, true))];
    }));
  } else muro.replaceChildren(...lista.slice(0, cuantos).map((v, i) => tarjeta(v, i)));
  if (!lista.length) muro.append(el('p', 'vacio', F.guard && !Object.keys(guardados).length ? 'Aún no has guardado ningún vídeo. Abre uno y pulsa Guardar.' : 'Ningún vídeo cumple estos filtros. Prueba con más días u otro tema.'));
  $('verBloq').hidden = !ocultos; $('verBloq').textContent = `Mostrar ${ocultos} no ${ocultos === 1 ? 'disponible' : 'disponibles'}`;
  $('mas').hidden = resumen || lista.length <= cuantos;
  $('cuenta').textContent = `${total} ${total === 1 ? 'vídeo' : 'vídeos'}`;
  for (const k of ['pais', 'idioma', 'red', 'dias', 'orden']) $(k).value = k === 'dias' ? diasActivos() : F[k];
  for (const b of $('secs').children) b.setAttribute('aria-pressed', b.dataset.s === F.sec);
  document.body.dataset.sec = F.sec || 'portada'; pintarPerfiles(); if (F.sec === 'redes') $('mas').hidden = true;
  $('conts').hidden = !['continentes', 'culturas'].includes(F.sec); $('tipos').hidden = F.sec !== 'culturas';
  for (const b of $('conts').children) b.setAttribute('aria-pressed', b.dataset.c === F.cont);
  for (const b of $('tipos').children) b.setAttribute('aria-pressed', b.dataset.t === F.tipo);
  $('popBot').hidden = !pop; $('avisoPop').hidden = !deApi;
  $('popPais').hidden = F.pop.length > 2; $('popMundo').hidden = !$('popPais').hidden;
  for (const b of document.querySelectorAll('#popBot [data-k], #paises [data-k]')) b.setAttribute('aria-pressed', !F.guard && b.dataset.k === F.pop);
  if (pop) pintarElegir(); else abrirPaises(false);
  $('menuT').textContent = SECCIONES[F.sec];
  for (const s of ['idioma', 'red', 'dias', 'orden']) $(s).parentElement.hidden = pop;
  const nada = F.sec && F.sec !== 'noticias';   // país, tema y repetidos solo tienen sentido en noticias
  $('temas').hidden = $('pais').parentElement.hidden = F.sec !== 'noticias'; $('repite').hidden = nada || !datos.repite.length;
  $('aviso').hidden = F.sec !== 'comentar'; $('copiarLista').hidden = !F.guard || !lista.length;
  $('azar').disabled = !lista.length;
  if ($('q').value !== F.q) $('q').value = F.q;
  $('dias').disabled = !!F.guard; $('guard').setAttribute('aria-pressed', !!F.guard); $('trad').setAttribute('aria-pressed', !enOriginal);
  for (const b of $('temas').children) b.setAttribute('aria-pressed', b.dataset.t === F.tema);
  for (const b of $('repB').children) b.setAttribute('aria-pressed', b.dataset.q === F.q);
}

/* Bluesky sirve HLS. hls.js se carga solo cuando hace falta; si algo falla, queda el visor oficial. */
let cargaHls;
function pedirHls() {
  return cargaHls ??= new Promise((ok, mal) => {
    const s = el('script'); s.src = 'https://cdn.jsdelivr.net/npm/hls.js@1.6.0/dist/hls.light.min.js';
    s.integrity = 'sha256-LvL4iQRMQ4k+6xrVzvmI38oD0UP5vhwGQGOu5dqh05w='; s.crossOrigin = 'anonymous';
    s.onload = () => ok(window.Hls); s.onerror = () => { cargaHls = null; mal(new Error('hls.js no disponible')); }; document.head.append(s);
  });
}
let hls = null;
function pararHls() { hls?.destroy(); hls = null; }
async function reproducir(v, reserva) {
  const m = el('video'); m.controls = m.autoplay = m.playsInline = true; m.poster = v.img;
  const fallo = () => { if (m.isConnected) { pararHls(); $('vM').className = 'v-marco bs'; $('vM').replaceChildren(reserva); } };
  $('vM').className = 'v-marco'; $('vM').replaceChildren(m);
  let H = null; try { H = await pedirHls(); } catch {}
  if (!m.isConnected) return;             // se cerró o se pasó a otro mientras cargaba
  if (H?.isSupported()) { hls = new H(); hls.on(H.Events.ERROR, (_, d) => { if (d.fatal) fallo(); }); hls.loadSource(v.hls); hls.attachMedia(m); }
  else { m.onerror = fallo; m.src = v.hls; }
}

/* El visor crece desde la tarjeta pulsada, para que se vea de dónde sale. */
function crecerDesde(foto) {
  const d = $('visor'); if (!d.animate) return;
  const o = foto?.getBoundingClientRect(), v = d.getBoundingClientRect(), visible = o && o.bottom > 0 && o.top < innerHeight;
  if (!visible || matchMedia('(prefers-reduced-motion: reduce)').matches) { d.animate([{ opacity: 0 }, { opacity: 1 }], 120); return; }
  const x = o.left + o.width / 2 - v.left - v.width / 2, y = o.top + o.height / 2 - v.top - v.height / 2;
  d.animate([{ transform: `translate(${x}px, ${y}px) scale(${o.width / v.width})`, opacity: 0.3 }, { transform: 'none', opacity: 1 }], { duration: 340, easing: 'cubic-bezier(.16, 1, .3, 1)' });
}

function abrir(i) {
  pararHls();
  actual = i; const v = lista[i]; if (!v) return;
  const f = el('iframe'); f.title = titulo(v); f.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen'; f.referrerPolicy = 'strict-origin-when-cross-origin';
  const id = v.id.slice(3);
  if (v.red === 'youtube') f.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&hl=es&cc_lang_pref=es${esEspanol(v) ? '' : '&cc_load_policy=1'}&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`, vigilar(f);
  else { const [did, r] = id.split('/'); f.src = `https://embed.bsky.app/embed/${did}/app.bsky.feed.post/${encodeURIComponent(r)}`; }
  $('vM').className = 'v-marco' + (v.red === 'bluesky' ? ' bs' : ''); $('vM').replaceChildren(f);
  if (v.hls && /^https:\/\/video\.bsky\.app\//.test(v.hls)) reproducir(v, f);
  $('vT').textContent = titulo(v); $('vO').hidden = !traduccion(v); $('vO').textContent = v.sec === 'populares' ? `En español: ${v.tes} (traducción automática)` : `Título original: ${v.titulo} (traducción automática)`; $('vD').textContent = `${origen(v)}${v.n == null ? '' : ` · ${corto.format(v.n)} ${unidad(v)}`}`;
  $('vU').href = /^https:\/\//.test(v.url) ? v.url : '#';
  $('vM').classList.toggle('alto-v', !!v.corto);
  $('vA').disabled = i === 0; $('vS').disabled = i >= lista.length - 1; botonGuardar();
  if (!$('visor').open) { $('visor').showModal(); crecerDesde($('muro').querySelectorAll('.v')[i]?.querySelector('.foto')); }
}
function botonGuardar() { const s = !!guardados[lista[actual].id]; $('vG').textContent = s ? 'Guardado' : 'Guardar'; $('vG').setAttribute('aria-pressed', s); }

/* ── Vídeos que YouTube no deja ver aquí (por país, por edad o porque el canal no permite insertarlos) ── */
let bloqueados = {};
try { bloqueados = JSON.parse(localStorage.getItem('fama.bloqueados')) || {}; } catch {}
function guardarBloqueados() {
  for (const k in bloqueados) if (Date.now() / 1000 - bloqueados[k] > 30 * 86400) delete bloqueados[k];
  try { localStorage.setItem('fama.bloqueados', JSON.stringify(bloqueados)); } catch {}
}
function vigilar(marco) {               // pide al reproductor de YouTube que avise de sus errores
  marco.addEventListener('load', () => marco.contentWindow?.postMessage(JSON.stringify({ event: 'listening', id: 1, channel: 'widget' }), 'https://www.youtube-nocookie.com'));
}
addEventListener('message', e => {
  const marco = $('vM').querySelector('iframe');
  if (e.origin !== 'https://www.youtube-nocookie.com' || !marco || e.source !== marco.contentWindow) return;
  let d; try { d = JSON.parse(e.data); } catch { return; }
  if (d.event !== 'onError' || ![100, 101, 150].includes(Number(d.info?.errorCode ?? d.info))) return;
  const v = lista[actual]; bloqueados[v.id] = Math.round(Date.now() / 1000); guardarBloqueados();
  const caja = el('div', 'v-no');
  caja.append(el('p', 'v-no-t', 'Este vídeo no se puede ver aquí'),
    el('p', '', 'Puede estar bloqueado en tu país, pedir confirmar la edad o no permitir verse fuera de YouTube. No volverá a salir en el muro. Prueba con Abrir original: si allí tampoco se ve, el bloqueo es por país.'));
  $('vM').replaceChildren(caja);
});
$('verBloq').onclick = () => { bloqueados = {}; guardarBloqueados(); pintar(false); };

$('vA').onclick = () => abrir(actual - 1);
$('vS').onclick = () => abrir(actual + 1);
$('vX').onclick = () => $('visor').close();
$('vG').onclick = () => { const v = lista[actual]; if (guardados[v.id]) delete guardados[v.id]; else guardados[v.id] = v; try { localStorage.setItem('fama.guardados', JSON.stringify(guardados)); } catch {} botonGuardar(); };
$('visor').onclick = e => { if (e.target === $('visor')) $('visor').close(); };
$('visor').onclose = () => { pararHls(); $('vM').replaceChildren(); if (F.guard || lista.some(v => bloqueados[v.id])) pintar(false); else $('muro').querySelectorAll('.v')[actual]?.querySelector('button')?.focus(); };
$('visor').onkeydown = e => { if (e.target.tagName === 'VIDEO') return; if (e.key === 'ArrowRight' && !$('vS').disabled) abrir(actual + 1); if (e.key === 'ArrowLeft' && !$('vA').disabled) abrir(actual - 1); };
$('vC').onclick = e => copiar(e.currentTarget, ficha(lista[actual]));
$('vP').onclick = async e => {
  const v = lista[actual], b = e.currentTarget, url = `${location.origin}${location.pathname}#v=${encodeURIComponent(v.id)}`;
  if (navigator.share && matchMedia('(pointer: coarse)').matches) { try { await navigator.share({ title: titulo(v), url }); } catch {} } else copiar(b, url);
};
/* Enlace directo a un vídeo: #v=yt:… Se abre encima de la portada; si ya caducó, se ve el muro normal. */
function abrirEnlazado() {
  const id = new URLSearchParams(location.hash.slice(1)).get('v'); if (!id || !datos) return false;
  const v = datos.videos.find(x => x.id === id) || videoPopular(id.slice(3)) || guardados[id];
  pintar(); if (!v) return true;
  lista = [v, ...lista.filter(x => x.id !== id)]; $('muro').replaceChildren(...lista.slice(0, cuantos).map((v, i) => tarjeta(v, i))); abrir(0); return true;
}
$('copiarLista').onclick = e => copiar(e.currentTarget, lista.map((v, i) => `${i + 1}. ${ficha(v)}`).join('\n\n'));
$('mas').onclick = () => { const n = cuantos; cuantos += 48; pintar(false); $('muro').children[n]?.querySelector('button').focus(); };
for (const k of ['pais', 'idioma', 'red', 'dias', 'orden']) $(k).onchange = e => { F[k] = e.target.value; pintar(); };
let espera; $('q').oninput = e => { clearTimeout(espera); espera = setTimeout(() => { F.q = e.target.value.trim(); pintar(); }, 180); };
$('trad').onclick = () => { enOriginal = !enOriginal; try { localStorage.setItem('trotaclips.original', enOriginal ? '1' : ''); } catch {} pintar(false); };
$('guard').onclick = () => { F.guard = F.guard ? '' : '1'; pintar(); };
for (const [t, n] of Object.entries(TEMAS)) { const b = el('button', '', n); b.dataset.t = t; b.onclick = () => { F.tema = t; pintar(); }; $('temas').append(b); }

for (const [s, n] of Object.entries(SECCIONES)) { const b = el('button', '', n); b.dataset.s = s; b.onclick = () => { Object.assign(F, { sec: s, tema: '', tipo: '', cont: '', pais: '', dias: '', q: '', guard: '' }); if (s === 'redes') F.red = ''; const enMovil = $('secs').classList.contains('abierto'); abrirMenu(false); pintar(); if (enMovil) { scrollTo(0, 0); $('menu').focus(); } }; $('secs').append(b); }
for (const [c, n] of [['', 'Todo el mundo'], ...Object.entries(CONTINENTES).map(([k, x]) => [k, x[0]])]) { const b = el('button', '', n); b.dataset.c = c; b.onclick = () => { F.cont = c; pintar(); }; $('conts').append(b); }
for (const [r, x] of Object.entries(REDES)) { const b = el('button', '', x[0]); b.dataset.r = r; b.onclick = () => { F.red = r; pintar(); }; $('redesBot').append(b); }
for (const [t, n] of Object.entries(TIPOS)) { const b = el('button', '', n); b.dataset.t = t; b.onclick = () => { F.tipo = t; pintar(); }; $('tipos').append(b); }
/* En el móvil las secciones se abren como un tablero bajo la cabecera. */
function abrirMenu(si) {
  if (si) $('secs').style.setProperty('--arriba', document.querySelector('.hud').getBoundingClientRect().bottom + 'px');
  $('secs').classList.toggle('abierto', si); $('menu').setAttribute('aria-expanded', si);
}
$('menu').onclick = () => { const si = !$('secs').classList.contains('abierto'); abrirMenu(si); if (si) $('secs').querySelector('[aria-pressed=true]')?.focus(); };
addEventListener('keydown', e => {
  if (e.key !== 'Escape' || $('visor').open) return;
  if ($('secs').classList.contains('abierto')) { abrirMenu(false); $('menu').focus(); }
  else if (!$('paises').hidden) { abrirPaises(false); $('elegir').focus(); }
});
addEventListener('click', e => { if (!e.target.closest('#secs, #menu')) abrirMenu(false); });
matchMedia('(max-width: 760px)').addEventListener('change', () => abrirMenu(false));
$('azar').onclick = () => abrir(Math.floor(Math.random() * lista.length));

async function cargar() {
  await Promise.all([cargarTraducciones(), cargarPopulares()]);
  const r = await fetch('data/videos.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error(r.status);
  const d = await r.json(); if (datos && d.generado === datos.generado) return false;
  for (const v of d.videos) v.tes = trad[v.id]?.[1];
  datos = d;
  const ps = [...new Set(d.videos.map(v => v.pais).filter(Boolean))].map(c => [c, lugar(c)]).sort((a, b) => a[1].localeCompare(b[1], 'es'));
  $('pais').replaceChildren(new Option('Todos', ''), ...ps.map(([c, n]) => new Option(n, c)));
  $('repB').replaceChildren(...d.repite.map(x => { const b = el('button', '', x.q); b.dataset.q = x.q; b.setAttribute('aria-label', `${x.q}, en ${x.canales} canales`); b.append(el('small', '', x.canales)); b.onclick = () => { F.q = F.q === x.q ? '' : x.q; pintar(); }; return b; }));
  $('nCan').textContent = d.canales;
  reloj(); pintar(false); return true;
}
function reloj() { if (!datos) return; const t = hace(datos.generado); $('hace').replaceChildren('Datos de ', t); $('hace2').textContent = ' · ' + t; }

addEventListener('hashchange', () => { leerEnlace(); if (datos && !abrirEnlazado()) pintar(); });

let sondeo;
async function esperarDatos() {           // solo en local: el servidor avisa de si está recolectando
  clearTimeout(sondeo); let ocupado = false;
  try { ocupado = (await (await fetch('api/estado')).json()).ocupado; } catch {}
  document.querySelector('.marca').classList.toggle('anda', ocupado); $('act').disabled = ocupado; $('act').textContent = ocupado ? 'Actualizando…' : 'Actualizar';
  if (ocupado) sondeo = setTimeout(esperarDatos, 2000); else await cargar().catch(() => {});
}
$('act').onclick = async () => { $('act').disabled = true; try { await fetch('api/actualizar', { method: 'POST' }); } catch {} esperarDatos(); };

(async () => {
  const directo = location.hash;
  try { await cargar(); if (/[#&]v=/.test(directo)) { history.replaceState(null, '', directo); abrirEnlazado(); } } catch { $('muro').replaceChildren(el('p', 'vacio', 'Reuniendo los primeros vídeos. Tarda menos de un minuto.')); }
  if (['localhost', '127.0.0.1'].includes(location.hostname)) { $('act').hidden = false; esperarDatos(); }
  setInterval(reloj, 30000);
  setInterval(() => { if (!$('visor').open) cargar().catch(() => {}); }, 300000);
})();
