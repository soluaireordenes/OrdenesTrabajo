// Dentro de cada reporte técnico: cuántos equipos van y cuáles faltan.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// Arriba del formulario va la misma barra de la tarjeta del turno: "3 de 7
// compresores", con su ventana y los equipos uno por uno. Los que faltan se
// tocan para reportarlos. La cuenta es la de la portada (estado-reportes.js),
// con los reportes que el propio formulario ya carga: no lee nada de más. Al
// guardar, la barra sube en el momento y, junto al mensaje, sale cuál sigue.

const AVANCE_EQUIPOS_A_LA_VISTA = 8; // con más, solo unos cuantos de los que faltan y "Ver los 14"
const AVANCE_REFRESCO_MS = 60000; // las ventanas abren y cierran, y otros técnicos también reportan

/** El reporte que se acaba de guardar: mientras no se empiece otro, bajo su
 *  mensaje va la barra con el que sigue. */
let _avanceGuardado = '';
let _avanceAntes = 0; // cuántos iban antes de guardarlo, para que la barra se vea subir desde ahí
/** Cuándo se abrió el reporte sin saber todavía cómo va: mientras llega su
 *  lista, la barra ya tiene su lugar y el formulario no salta. */
let _avanceEsperando = 0;

/** El reporte técnico que se está viendo, o ''. */
function _avanceAbierto() {
  const panel = _portadaPanel('cronograma');
  if (!panel?.classList.contains('active') || _enPortada('cronograma')) return '';
  return panel.querySelector('.inv-subpanel.active')?.id.slice('cronSub-'.length) || '';
}

/** "Compresor de Alta Presión #1" → "Alta #1"; "BOMBA DE VACIO SULLAIR 6" →
 *  "SULLAIR 6". */
function _nombreCortoEquipo(equipo) {
  return String(equipo).replace(/^(compresor|secador|bomba de vac[ií]o)(\s+de)?\s+/i, '').replace(/\s+presi[oó]n(?=\s)/i, '').trim() || equipo;
}

/** La fecha del formulario, si se puede escoger y no es hoy: se cuenta ese
 *  día. Más atrás de una semana no se sabe. */
function _avanceDiaElegido(r) {
  if (r.horas || r.semanal) return '';
  const fecha = document.getElementById(r.prefijo + '_fecha')?.value || '', hoy = _isoLocal(new Date());
  return fecha && fecha < hoy && fecha >= _sumarDiasIso(hoy, -6) ? fecha : '';
}

/** Cómo va el reporte según lo último que se sabe de su hoja; null si nada.
 *  Al abrir, lo que ya es viejo no sirve; con la barra puesta (conViejo) se
 *  queda con lo último, aunque se vaya la señal. */
function _avanceEstado(r, conViejo) {
  const d = _estadoReportes, ahora = new Date();
  if (!d || d.sede !== operacionActual || !d.filas[r.hoja] || (!conViejo && ahora - (d.leidas[r.hoja] || 0) > ESTADO_REPORTES_VENCE_MS)) return null;
  return _estadoDeReporte(r, d.filas[r.hoja], ahora, _avanceDiaElegido(r));
}

/** La línea de abajo de la cuenta: qué ventana o día es y cuántos faltan. */
function _avanceCuando(r, e) {
  const faltan = e.total - e.hechos, cuantos = !r.equipo ? 'falta' : faltan === 1 ? 'falta 1' : `faltan ${faltan}`;
  const hoy = new Date(), dia = _avanceDiaElegido(r);
  if (r.horas) {
    const { hora, abierta } = e.franja, i = r.horas.indexOf(hora), siguiente = r.horas[(i + 1) % r.horas.length];
    if (abierta) return faltan ? `Ventana de las ${hora}, ${cuantos}` : `Ventana de las ${hora}, completa`;
    return `La ventana de las ${hora} ya cerró. La próxima abre a las ${siguiente}`;
  }
  if (r.semanal) {
    const lunes = _lunesDe(_isoLocal(hoy));
    if (!faltan) return r.juntos ? 'El de esta semana ya está hecho' : 'Esta semana, completa';
    if (!r.juntos) {
      const dia = _diaSemanal(r.semanal), toca = dia.de(lunes), iso = _isoLocal(hoy);
      return iso === toca ? `Toca hoy, ${cuantos}` : iso > toca ? `Era para el ${dia.nombre}, ${cuantos}`
        : `Toca el ${dia.nombre} ${fmtFecha(toca).slice(0, 5)}, ${cuantos}`;
    }
    return (lunes < r.semanal.desde ? `Empieza el lunes ${fmtFecha(r.semanal.desde).slice(0, 5)}. ` : '')
      + `Va en un solo reporte: la barra sube con cada ${r.unidad[0]} que llenes y se guarda al final`;
  }
  const cuando = dia ? `El ${fmtFecha(dia).slice(0, 5)}` : 'Hoy';
  return faltan ? `${cuando} ${cuantos}` : `${cuando}, ${e.total === 1 ? 'hecho' : 'todos hechos'}`;
}

/** Los que van juntos en un reporte (vibraciones): cuántos ya se llenaron en
 *  el formulario. Uno en OFF está listo; uno en ON, con todas sus medidas. */
function _avanceLlenados(r) {
  return [...document.querySelectorAll(`#${CSS.escape(r.clave + '_campos')} .vib-bomba`)].filter(b => {
    const campos = [...b.querySelectorAll('[data-campo-col]')].filter(c => !c.closest('[hidden]')).map(c => c.querySelector('input:not([readonly]), select')).filter(Boolean);
    return !!b.dataset.estado && campos.every(c => c.value.trim() !== '');
  }).length;
}

function _avanceCuenta(r, hechos, total) { return `${hechos} de ${total} ${r.unidad[total === 1 ? 0 : 1]}`; }

/** Pinta la barra: { hechos, total } en la caja, que se conserva para que se
 *  vea subir. */
function _avanceBarra(caja, r, hechos, total) {
  caja.querySelector('.avance-cuenta').textContent = _avanceCuenta(r, hechos, total);
  const barra = caja.querySelector('.portada-hero-barra');
  barra.setAttribute('aria-valuemax', total); barra.setAttribute('aria-valuenow', hechos);
  barra.setAttribute('aria-valuetext', _avanceCuenta(r, hechos, total));
  barra.firstElementChild.style.width = Math.round(hechos / total * 100) + '%';
}

/** Los equipos, uno por uno, en el orden del formulario: los listos con su
 *  chulo; los que faltan se tocan para reportarlos (con la ventana cerrada
 *  no se puede guardar: solo se dice cuáles quedaron). Si son muchos, los
 *  primeros que faltan y un botón para verlos todos. */
function _avanceEquipos(r, e, todos) {
  if (!r.campo || r.juntos) return '';
  const seToca = !e.franja || e.franja.abierta, elegido = document.getElementById(r.campo)?.value;
  const orden = r.equipos().length ? r.equipos().filter(x => !e.fuera.includes(x)) : e.listos.concat(e.faltan);
  const recogida = orden.length > AVANCE_EQUIPOS_A_LA_VISTA && !todos;
  return html`<div class="avance-equipos">${(recogida ? e.faltan.slice(0, AVANCE_EQUIPOS_A_LA_VISTA - 2) : orden).map(x => {
    if (e.listos.includes(x)) return html`<span class="avance-equipo hecho">${html.crudo(_icono('ok'))}${_nombreCortoEquipo(x)}<span class="solo-lector">, listo</span></span>`;
    if (!seToca) return html`<span class="avance-equipo">${_nombreCortoEquipo(x)}<span class="solo-lector">, sin reporte</span></span>`;
    const accion = `avanceElegirEquipo(${JSON.stringify(r.clave)}, ${JSON.stringify(x)})`;
    return html`<button type="button" class="avance-equipo falta" title="${x}" aria-pressed="${x === elegido}" data-onclick="${accion}">${_nombreCortoEquipo(x)}</button>`;
  })}${recogida ? html`<button type="button" class="avance-equipo ver" data-onclick="avanceVerTodos()">Ver los ${orden.length}</button>` : ''}</div>
  ${e.fuera.length ? html`<p class="avance-nota">${e.fuera.map(_nombreCortoEquipo).join(', ')}: sin reportes hace una semana, no ${e.fuera.length === 1 ? 'cuenta' : 'cuentan'}.</p>` : ''}`;
}
/** "Ver los 14": la lista completa, hasta salir del reporte. */
function avanceVerTodos() {
  const caja = document.querySelector('#panel-cronograma .inv-subpanel.active > .avance-reporte');
  if (!caja) return;
  caja._todos = true;
  _avancePintar();
  caja.querySelector('.avance-equipo.falta')?.focus({ preventScroll: true });
}

/** Pone al día la barra del reporte abierto (o la quita si no lleva). */
function _avancePintar(clave = _avanceAbierto()) {
  const panel = clave && document.getElementById('cronSub-' + clave);
  if (!panel) return;
  const r = _reportesConAvance().find(x => x.clave === clave);
  let caja = panel.querySelector(':scope > .avance-reporte');
  const e = r && _avanceEstado(r, caja && !caja.classList.contains('cargando') && caja._sede === operacionActual);
  const cargando = !e && !!r && Date.now() - _avanceEsperando < 12000;
  if (!e && !cargando) { caja?.remove(); _avancePintarPie(panel, r, null); return; }
  if (!caja) {
    caja = document.createElement('section');
    caja.className = 'avance-reporte'; caja.setAttribute('aria-label', 'Avance del reporte');
    caja.innerHTML = '<div class="avance-cuenta"></div><div class="avance-cuando"></div>'
      + '<span class="portada-hero-barra" role="progressbar" aria-label="Avance" aria-valuemin="0"><span></span></span><div class="avance-detalle"></div>';
    panel.prepend(caja);
  }
  caja._sede = operacionActual;
  caja.classList.toggle('cargando', cargando);
  if (cargando) {
    caja.querySelector('.avance-cuenta').textContent = 'Mirando cómo va…';
    caja.querySelector('.avance-cuando').textContent = caja.querySelector('.avance-detalle').textContent = '';
    caja.querySelector('.avance-detalle')._texto = '';
    caja.querySelector('.portada-hero-barra > span').style.width = '0%';
    return;
  }
  // Los que van en un solo reporte: mientras no se guarde, los que ya están llenos.
  const hechos = r.juntos && e.hechos < e.total ? Math.min(_avanceLlenados(r), e.total) : e.hechos;
  _avanceBarra(caja, r, hechos, e.total);
  caja.classList.toggle('completo', e.hechos >= e.total);
  caja.querySelector('.avance-cuando').textContent = _avanceCuando(r, e);
  const detalle = caja.querySelector('.avance-detalle'), nuevo = String(_avanceEquipos(r, e, caja._todos));
  if (detalle._texto !== nuevo) { detalle._texto = nuevo; detalle.innerHTML = nuevo; }
  _avancePintarPie(panel, r, e);
}

/** Después de guardar, junto al mensaje: cómo quedó la cuenta y el equipo
 *  que sigue, a un toque. */
function _avancePintarPie(panel, r, e) {
  let pie = panel.querySelector('.avance-pie');
  if (!r || !e || !r.campo || _avanceGuardado !== r.clave) { pie?.remove(); return; }
  if (!pie) {
    pie = document.createElement('div');
    pie.className = 'avance-pie'; pie.setAttribute('role', 'status');
    pie.innerHTML = '<div class="avance-pie-linea"><span class="avance-cuenta"></span><span class="portada-hero-barra" role="progressbar" aria-label="Avance" aria-valuemin="0"><span></span></span></div><div class="avance-sigue"></div>';
    document.getElementById(r.prefijo + '_msg').after(pie);
    _avanceBarra(pie, r, Math.min(_avanceAntes, e.hechos), e.total);
    void pie.offsetWidth;
  }
  _avanceBarra(pie, r, e.hechos, e.total);
  const sigue = pie.querySelector('.avance-sigue'), otro = (!e.franja || e.franja.abierta) && e.faltan[0];
  const accion = otro ? `avanceElegirEquipo(${JSON.stringify(r.clave)}, ${JSON.stringify(otro)})` : "irAPortada('cronograma')";
  const nuevo = String(html`<button type="button" class="btn btn-ghost" data-onclick="${accion}">${otro ? `Seguir con ${_nombreCortoEquipo(otro)}` : 'Ver los demás reportes'}</button>`);
  if (sigue._texto !== nuevo) { sigue._texto = nuevo; sigue.innerHTML = nuevo; }
}

/** Al abrir un reporte: lo que ya se sabe, mientras llega su lista. */
function _avanceAbrir(clave) {
  _avanceGuardado = '';
  const caja = document.querySelector(`#${CSS.escape('cronSub-' + clave)} > .avance-reporte`);
  caja?.remove(); // con lo de otra visita no se empieza
  _avanceEsperando = Date.now();
  _avancePintar(clave);
  setTimeout(() => { if (_avanceAbierto() === clave) _avancePintar(clave); }, 12500);
}

/** La lista del reporte (sus últimos siete días) acaba de llegar, o no se
 *  pudo leer (filas null): la barra y la portada quedan con eso. La sede es
 *  la de cuando se pidió: las hojas se llaman igual en todas. Un fallo aquí
 *  no puede dejar el reporte sin cargar. */
function _avanceConLaLista(sede, hoja, filas) {
  if (sede !== operacionActual) return;
  try { _avancePonerLista(hoja, filas); } catch (e) { _reportarError('avance del reporte', e); }
}
function _avancePonerLista(hoja, filas) {
  const r = _reportesConAvance().find(x => x.hoja === hoja);
  if (!r) return;
  if (filas) {
    // Sin una lectura de la portada, solo se sabe de esta hoja (t: 0 no sirve para la portada).
    if (_estadoReportes?.sede !== operacionActual) _estadoReportes = { sede: operacionActual, t: 0, releer: true, filas: {}, leidas: {}, registros: null, adicionales: [] };
    _estadoReportes.filas[hoja] = filas.filter(f => f.Fecha).map(f => _filaDeAvance(r, f));
    _estadoReportes.leidas[hoja] = Date.now();
  }
  if (_avanceAbierto() === r.clave) { _avanceEsperando = 0; _avancePintar(r.clave); }
}

/** Google recibió el reporte: se cuenta de una vez, sin esperar a que la
 *  lista se vuelva a leer. El formulario todavía tiene lo que se guardó. */
function _avanceReporteGuardado(nombre) {
  const r = _reportesConAvance().find(x => _cronBorradorDeTab(x.clave) === nombre);
  if (!r) return; // una entrega de turno
  const hora = r.horas ? document.getElementById(r.prefijo + '_hora')?.value || '' : '';
  const Fecha = hora ? _fechaDeFranjaReporte(hora) : document.getElementById(r.prefijo + '_fecha')?.value || _isoLocal(new Date());
  const equipos = r.juntos ? r.equipos() : [r.campo ? document.getElementById(r.campo)?.value.trim() || '' : ''];
  const filas = _estadoReportes?.sede === operacionActual && _estadoReportes.filas[r.hoja];
  _avanceAntes = _avanceEstado(r, true)?.hechos || 0;
  if (filas) { equipos.forEach(Equipo => filas.push({ Fecha, Hora: hora, Equipo })); _estadoReportes.leidas[r.hoja] = Date.now(); }
  _avanceGuardado = r.clave;
  if (_avanceAbierto() === r.clave) _avancePintar(r.clave);
}

/** Toca un equipo que falta: queda elegido en el formulario, con la hora de
 *  la ventana que está abierta. Si había mediciones de otro sin guardar, se
 *  pregunta. */
async function avanceElegirEquipo(clave, equipo) {
  const r = _reportesConAvance().find(x => x.clave === clave), campo = r && document.getElementById(r.campo);
  if (!campo) return;
  const actual = campo.value;
  if (actual && actual !== equipo && _avanceHayMediciones(r, campo) && !(await confirmarAccion({ titulo: `¿Pasar a ${_nombreCortoEquipo(equipo)}?`,
    texto: `Ya escribiste mediciones de ${_nombreCortoEquipo(actual)} y no las has guardado.`, aceptar: 'Pasar', cancelar: `Seguir con ${_nombreCortoEquipo(actual)}` }))) return;
  const poner = (el, valor) => { if (el.value === valor) return; el.value = valor; el.dispatchEvent(new Event('change', { bubbles: true })); };
  const hora = r.horas && document.getElementById(r.prefijo + '_hora'), franja = r.horas && _ultimaFranja(r.horas, new Date());
  if (hora && !hora.value && Date.now() - franja.inicio < 3600000) poner(hora, franja.hora);
  poner(campo, equipo);
  // Lo que sigue: quién lo hace, si todavía no se ha dicho; si no, las mediciones.
  const tecnico = document.getElementById(r.prefijo + '_tecnico');
  const destino = tecnico && !tecnico.value ? tecnico : campo;
  destino.focus({ preventScroll: true });
  destino.closest('.field').scrollIntoView({ block: 'center', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

/** ¿El formulario tiene algo escrito además de quién, cuándo y cuál equipo? */
function _avanceHayMediciones(r, campo) {
  const comunes = ['tecnico', 'tecnicoOtro', 'fecha', 'hora'].map(x => r.prefijo + '_' + x).concat(r.campo);
  return [...campo.closest('.card-body').querySelectorAll('input, select, textarea')]
    .some(el => !comunes.includes(el.id) && !el.readOnly && !el.disabled && (/^(checkbox|radio)$/.test(el.type) ? el.checked : el.value.trim() !== ''));
}

// Al elegir otro equipo empieza otro reporte: se quita lo de después de
// guardar. Con otra fecha se cuenta ese día; en los que van todos juntos, la
// barra sube a medida que se llenan.
['input', 'change'].forEach(tipo => document.addEventListener(tipo, ev => {
  const panel = ev.target.closest?.('#panel-cronograma .inv-subpanel.active');
  const r = panel && _reportesConAvance().find(x => 'cronSub-' + x.clave === panel.id);
  if (!r) return;
  const id = ev.target.id;
  if (tipo === 'change' && id === r.campo && ev.target.value) _avanceGuardado = '';
  if (r.juntos ? ev.target.closest('.vib-bomba') : id === r.campo || id === r.prefijo + '_fecha') setTimeout(() => _avancePintar(r.clave));
}));

/** Al día mientras se llena un reporte. */
function _avanceRefrescar() {
  const clave = _avanceAbierto();
  if (document.hidden || !clave || !_reportesConAvance().some(r => r.clave === clave)) return;
  _avancePintar(clave);
  _leerEstadoReportes().then(trajo => { if (trajo && _avanceAbierto() === clave) _avancePintar(clave); });
}
setInterval(_avanceRefrescar, AVANCE_REFRESCO_MS);
document.addEventListener('visibilitychange', _avanceRefrescar);
