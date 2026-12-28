// Limpieza de los filtros de pared del segundo piso (Zipaquirá): qué sección toca.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// Los domingos, el Turno 2 retira, sopla y lava los filtros de pared, una
// sección por domingo: E1-S1, E1-S2… hasta E4-S4, y vuelve a empezar. Junto a
// esas actividades va la hoja de la operación ("Limpieza de Filtros de Pared",
// enero de 2027) con la sección de ese día resaltada y las ya lavadas marcadas,
// para que nadie lave la que no es.
//
// No tiene hoja propia: al marcar una de esas actividades, su texto guarda la
// sección ("… — sección E1-S1 (…)") en CronogramaRegistros. Una sección queda
// hecha cuando se marca su lavado; si un domingo no se lava, sigue tocando el
// siguiente: el orden lo da lo que se ha hecho, no el calendario.

const FILTROS_PARED_DESDE = '2027-01-03'; // el primer domingo por secciones
const FILTROS_PARED_ESQUINAS = ['superior izquierda', 'superior derecha', 'inferior izquierda', 'inferior derecha'];
// Los filtros de cada sección, por eje.
const FILTROS_PARED_SECCIONES = [20, 20, 20, 16].flatMap((filtros, e) => FILTROS_PARED_ESQUINAS.map((esquina, s) =>
  ({ codigo: `E${e + 1}-S${s + 1}`, eje: e + 1, lugar: s, semana: e * 4 + s + 1, filtros, esquina })));

/** Los registros del cronograma, por fecha y actividad, como se leyeron. */
let _filtrosParedRegistros = {};
const _esLavadoDeFiltros = texto => /^lavado de filtros de pared/i.test(texto || '');

/** Cómo van las secciones en esa fecha, o null antes de empezar: el ciclo, las
 *  hechas ({ código: { fecha, quienes } }), la que toca y si ese día ya se
 *  lavó o quedó sin lavar. */
function _filtrosParedEn(fecha) {
  if (!fecha || fecha < FILTROS_PARED_DESDE) return null;
  let ciclo = 1, hechas = {}, deHoy = null, sinLavar = false;
  const falta = () => FILTROS_PARED_SECCIONES.find(s => !hechas[s.codigo]);
  Object.keys(_filtrosParedRegistros).filter(f => f >= FILTROS_PARED_DESDE && f <= fecha).sort().forEach(f => {
    Object.values(_filtrosParedRegistros[f]).filter(r => _esLavadoDeFiltros(r.texto)).forEach(r => {
      if (!r.realizado) { sinLavar = f === fecha; return; }
      if (!falta()) { ciclo++; hechas = {}; }
      // Sin la sección escrita (la app sin actualizar), fue la que tocaba.
      const codigo = (/secci[oó]n (E[1-4]-S[1-4])/i.exec(r.texto) || [])[1]?.toUpperCase() || falta().codigo;
      hechas[codigo] = { fecha: f, quienes: r.operariosRealizaron || r.realizadoPor || '' };
      if (f === fecha) deHoy = codigo;
    });
  });
  if (!deHoy && !falta()) { ciclo++; hechas = {}; }
  const pendientes = FILTROS_PARED_SECCIONES.filter(s => !hechas[s.codigo]);
  return { ciclo, hechas, lavada: !!deHoy, sinLavar, toca: deHoy ? FILTROS_PARED_SECCIONES.find(s => s.codigo === deHoy)
    : pendientes.concat(FILTROS_PARED_SECCIONES)[_domingosSinLavarAntesDe(fecha) % 16] };
}

/** Los domingos que faltan de hoy a una fecha que no ha llegado: al consultar
 *  un domingo de más adelante se ve la sección que le tocaría a ese día. */
function _domingosSinLavarAntesDe(fecha) {
  const hoy = _isoLocal(new Date()), d = new Date((hoy > FILTROS_PARED_DESDE ? hoy : FILTROS_PARED_DESDE) + 'T12:00:00');
  let n = 0;
  for (let f = _isoLocal(d); f < fecha; d.setDate(d.getDate() + 1), f = _isoLocal(d)) {
    if (d.getDay() === 0 && !Object.values(_filtrosParedRegistros[f] || {}).some(r => _esLavadoDeFiltros(r.texto))) n++;
  }
  return n;
}

const _nombreSeccionFiltros = s => `Eje ${s.eje}, esquina ${s.esquina}, ${s.filtros} filtros`;

/** El texto de una actividad del cronograma ese día: las de los filtros de
 *  pared dicen además la sección. */
function _textoConSeccionDeFiltros(texto, fecha) {
  const e = /filtros de pared/i.test(texto || '') ? _filtrosParedEn(fecha) : null;
  return e ? `${texto.replace(/[.\s]+$/, '')} — sección ${e.toca.codigo} (esquina ${e.toca.esquina})` : texto;
}

/** El aviso con la sección, en el asistente que marca la actividad. */
function _htmlAvisoSeccionFiltros(texto, fecha) {
  const e = /filtros de pared/i.test(texto || '') ? _filtrosParedEn(fecha) : null;
  return e ? String(html`<div class="fp-hoy" data-eje="${e.toca.eje}">${_htmlEsquinaFiltros(e.toca)}<div>
    <div class="fp-rotulo">Solo la sección</div><div class="fp-grande">${e.toca.codigo}</div><div>${_nombreSeccionFiltros(e.toca)}</div></div></div>`) : '';
}

/** 'Toca hoy', o en qué tiempo se dice si se mira otra fecha. */
function _cuandoTocanFiltros(fecha) {
  const hoy = _isoLocal(new Date());
  return fecha === hoy ? 'Toca hoy' : fecha > hoy ? 'Tocaría' : 'Tocaba';
}

/** Un eje visto de frente, con la esquina de la sección llena. */
function _htmlEsquinaFiltros(s) {
  return html`<span class="fp-esquinas" aria-hidden="true">${[0, 1, 2, 3].map(i => html`<span${i === s.lugar ? html.crudo(' class="esta"') : ''}></span>`)}</span>`;
}

/** La hoja: los cuatro ejes con sus secciones. completa: con todo lo que trae
 *  la hoja también en el celular, donde de entrada va resumida. */
function _htmlHojaFiltros(e, fecha, completa) {
  const n = Object.keys(e.hechas).length;
  const seccion = s => {
    const h = e.hechas[s.codigo], toca = s === e.toca && !e.lavada;
    const estado = h ? html`Hecha <span>${fmtFecha(h.fecha).slice(0, 5)}</span>` : toca ? _cuandoTocanFiltros(fecha) : 'Semana ' + s.semana;
    return html`<li class="fp-seccion${h ? ' hecha' : toca ? ' toca' : ''}"${toca ? html.crudo(' aria-current="true"') : ''}>
      <div class="fp-cabeza"><b>${s.codigo}</b><span class="fp-casilla" aria-hidden="true">${h ? html.crudo(_icono('ok')) : ''}</span></div>
      <div class="fp-estado${h || toca ? '' : ' libre'}">${estado}</div>
      <div class="fp-detalle">Semana ${s.semana} · ${s.filtros} filtros<br>Esquina ${s.esquina}<br>Fecha realizado: ${h ? fmtFecha(h.fecha) : ''}<br>Responsables: ${h ? h.quienes : ''}</div>
    </li>`;
  };
  return html`<div class="fp-hoja${completa ? ' completa' : ''}">
    <div class="fp-titulo">Limpieza de Filtros de Pared · Sala de Compresores Segundo Piso</div>
    <div class="fp-ciclo">Ciclo N.º ${e.ciclo} · ${n} de ${FILTROS_PARED_SECCIONES.length} secciones hechas</div>
    <div class="fp-ejes">${[1, 2, 3, 4].map(eje => html`<div class="fp-eje" data-eje="${eje}"><div class="fp-eje-nombre">Eje ${eje}</div>
      <ol>${FILTROS_PARED_SECCIONES.filter(s => s.eje === eje).map(seccion)}</ol></div>`)}</div>
  </div>`;
}

/** Lo que va arriba de las actividades de los filtros: la sección en grande y
 *  la hoja. '' si ese día todavía no iban por secciones. */
function _htmlFiltrosPared(fecha) {
  const e = _filtrosParedEn(fecha);
  if (!e) return '';
  const rotulo = e.lavada ? 'Ya se lavó' : e.sinLavar ? 'No se lavó: sigue pendiente' : _cuandoTocanFiltros(fecha) + ' solo';
  return String(html`<section class="filtros-pared" data-filtros-pared="${fecha}" aria-label="Filtros de pared: la sección que toca">
    <div class="fp-hoy" data-eje="${e.toca.eje}">${_htmlEsquinaFiltros(e.toca)}<div>
      <div class="fp-rotulo">${rotulo}</div><div class="fp-grande">${e.toca.codigo}</div><div>${_nombreSeccionFiltros(e.toca)}</div></div></div>
    ${_htmlHojaFiltros(e, fecha)}
    <button type="button" class="btn btn-ghost btn-sm fp-ver" data-onclick="filtrosParedVerHoja(${JSON.stringify(fecha)})">Ver la hoja completa</button>
  </section>`);
}

/** La hoja completa, con fechas y responsables, en una ventana (celular). */
function filtrosParedVerHoja(fecha) {
  const e = _filtrosParedEn(fecha);
  if (!e) return;
  const fondo = document.createElement('div');
  fondo.className = 'ventana-fondo';
  fondo.innerHTML = String(html`<div class="ventana-caja alta" style="max-width:900px">
    <div class="cabecera-ventana"><span>Filtros de pared</span>
      <button type="button" class="ventana-cerrar" aria-label="Cerrar" data-onclick="_quitarCercano(this, '.ventana-fondo')">✕</button></div>
    <div class="relleno-14">${_htmlHojaFiltros(e, fecha, true)}</div></div>`);
  fondo.addEventListener('click', ev => { if (ev.target === fondo) fondo.remove(); });
  document.body.appendChild(fondo);
  _ventanaAccesible(fondo);
}

/** Se guardó una actividad: si es el lavado, la hoja queda al día sin volver
 *  a leer nada. */
function _filtrosParedGuardada(fecha, actividadId, registro) {
  if (!_esLavadoDeFiltros(registro.texto)) return;
  _filtrosParedRegistros = { ..._filtrosParedRegistros, [fecha]: { ..._filtrosParedRegistros[fecha], [actividadId]: registro } };
  document.querySelectorAll(`[data-filtros-pared="${fecha}"]`).forEach(el => { el.outerHTML = _htmlFiltrosPared(fecha); });
}
