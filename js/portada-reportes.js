// Portada de Reportes: lo primero que se ve al entrar.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// Con diecisiete reportes en Zipaquirá, las dos filas que se deslizaban de
// lado obligaban a buscar a ciegas. Ahora se entra a una portada con todos
// los reportes a la vista en un mosaico: arriba, en grande, el turno que
// está corriendo con su avance; debajo, uno por uno, con su color y su
// dibujo. Un toque abre el reporte y "‹ Reportes" (o el gesto de volver del
// celular) regresa a la portada.
//
// Cómo se entra, se sale y se vuelve es común a todas las portadas de la app
// (portada.js); aquí va lo propio de Reportes: el turno y lo que quedó sin
// terminar. Lo que cada sede y cada rol puede ver se decide en un solo sitio
// (inicializarPanelCronograma).

/** El dibujo de cada reporte y su color, por su nombre: sirve igual para
 *  los fijos, los de cada sede y los que se crean en Configuración. Gana el
 *  primero que coincida ("Vibraciones Drycoolers" es de vibraciones). */
const FAMILIAS_REPORTE = [
  ['alerta', /termograf/i, '<path d="M14 14.76V3.5a2.5 2.5 0 0 0-5 0v11.26a4.5 4.5 0 1 0 5 0z"></path><path d="M11.5 8v8"></path>'],
  ['vibracion', /vibraci/i, '<path d="M22 12h-4l-3 9L9 3l-3 9H2"></path>'],
  ['vacio', /vac[ií]o/i, '<circle cx="12" cy="12" r="9.5"></circle><circle cx="12" cy="12" r="2.5"></circle><path d="M12 2.5c3 2 3 5 0 7M21.5 12c-2 3-5 3-7 0M12 21.5c-3-2-3-5 0-7M2.5 12c2-3 5-3 7 0"></path>'],
  ['secado', /secador/i, '<path d="M12 2.7l5.7 5.7a8 8 0 1 1-11.4 0z"></path>'],
  ['agua', /presi[oó]n/i, '<path d="M12 14l4-4"></path><path d="M3.34 19a10 10 0 1 1 17.32 0"></path>'],
  ['agua', /recircula/i, '<path d="M23 4v6h-6M1 20v-6h6"></path><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"></path>'],
  ['agua', /drycooler|torre|chiller|agua/i, '<path d="M12 2v20M3.3 7l17.4 10M20.7 7L3.3 17"></path><path d="M9 4l3 2.5L15 4M9 20l3-2.5L15 20"></path>'],
  ['formacion', /formaci/i, '<path d="M2 20h20"></path><path d="M4 20V9l5 3V9l5 3V5h6v15"></path>'],
  ['emergencia', /emergencia/i, '<path d="M13 2L3 14h9l-1 8 10-12h-9z"></path>'],
  ['decorado', /decorado/i, '<path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L14 13l-4 1 1-4z"></path><path d="M9 14.5A3.5 3.5 0 0 0 5.5 18c0 1.3-1.2 2-2.5 2 2 1.5 6 1 8-1a3.3 3.3 0 0 0 .5-4"></path>'],
  ['aire', /arranc|variador|el[eé]ctric/i, '<path d="M18.4 6.6a9 9 0 1 1-12.7 0M12 2v10"></path>'],
  ['aire', /compresor/i, '<path d="M9.6 4.6A2 2 0 1 1 11 8H2M12.6 19.4A2 2 0 1 0 14 16H2M17.7 7.7A2.5 2.5 0 1 1 19.5 12H2"></path>'],
  ['aire', /./, '<path d="M12 14l4-4"></path><path d="M3.34 19a10 10 0 1 1 17.32 0"></path>'],
];
function _familiaReporte(nombre) { return FAMILIAS_REPORTE.find(f => f[1].test(nombre || ' ')); }
function _iconoReporte(nombre) {
  return '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + _familiaReporte(nombre)[2] + '</svg>';
}

function _cronPanel() { return document.getElementById('panel-cronograma'); }

/** El reporte del turno de la sede: va de primero y en grande. Sin
 *  cronograma ni entrega de turno no hay cuál destacar. */
function _cronDestacado() {
  if (_entregaSalaDisponible(operacionActual)) return 'entregasala';
  return CRONOGRAMA_POR_SEDE[operacionActual] ? 'temporal' : '';
}

/** Lo que dice el destacado: qué turno es, cuál ventana sigue y cuánto va
 *  marcado. Sale de lo que ya está pintado debajo: no lee nada de Google. */
function _cronDatosDestacado(nombre) {
  if (nombre === 'entregasala') {
    const turno = TURNOS_ENTREGA_SALA.find(t => t.id === document.getElementById('es_turno')?.value);
    const fecha = document.getElementById('es_fecha')?.value || '';
    return {
      titulo: [turno && 'Turno ' + turno.nombre.toLowerCase(), fecha && fmtFecha(fecha)].filter(Boolean).join(' · ') || 'Entrega del turno',
      linea: turno ? `${turno.horaInicio} – ${turno.horaFin} · equipos de la sala` : '', hechas: 0, total: 0,
    };
  }
  const ctx = _contextoCronogramaAhora(operacionActual, CRONOGRAMA_POR_SEDE[operacionActual]);
  if (!ctx) return { titulo: 'Actividades del turno', linea: '', hechas: 0, total: 0 };
  // Una actividad con respuesta (hecha o no realizada) queda bloqueada.
  const casillas = [...document.querySelectorAll('#cronogramaContenido input[id^="cronCheck_"]')];
  const ventana = _textoVentanaTurno(ctx);
  return {
    titulo: `${ctx.turno.nombre} · ${DIAS_SEMANA_LABEL[ctx.diaSemana]} ${fmtFecha(ctx.fecha).slice(0, 5)}`,
    linea: ventana.charAt(0).toUpperCase() + ventana.slice(1),
    hechas: casillas.filter(c => c.disabled).length, total: casillas.length,
  };
}

/** Cómo se llama el borrador de cada reporte (FORMULARIOS_CON_BORRADOR). */
function _cronBorradorDeTab(nombre) {
  if (nombre === 'entregasala') return 'entregaSala';
  return _pestanaFormato(nombre) ? 'formato-' + nombre : nombre;
}

/** Pone al día el mosaico: el destacado de la sede, el color de cada
 *  reporte y cuáles quedaron empezados sin guardar en este celular. */
function _cronPintarPortada() {
  const panel = _cronPanel();
  if (!panel) return;
  _portadaColorear('cronograma');
  const destacado = _cronDestacado();
  panel.querySelectorAll('.cron-grupo-tabs .inv-subtab').forEach(tab => {
    const nombre = tab.dataset.crontab;
    tab.classList.toggle('destacado', nombre === destacado);
    const datos = tab.querySelector('.portada-hero-datos');
    if (datos && nombre === destacado) {
      const d = _cronDatosDestacado(nombre);
      datos.innerHTML = String(html`<span class="portada-hero-titulo">${d.titulo}</span>
        ${d.linea ? html`<span class="portada-hero-linea">${d.linea}</span>` : ''}
        ${d.total ? html`<span class="portada-hero-avance"><span class="portada-hero-barra"><span></span></span><span>${d.hechas} de ${d.total} actividades</span></span>` : ''}`);
      const barra = datos.querySelector('.portada-hero-barra > span');
      if (barra) barra.style.width = Math.round(d.hechas / d.total * 100) + '%';
    }
  });
  const marcarBorrador = (boton, borrador) => {
    if (_borradorDe(borrador)) boton.dataset.aviso = 'Sin terminar'; else delete boton.dataset.aviso;
  };
  panel.querySelectorAll('.cron-grupo-tabs .inv-subtab').forEach(tab => marcarBorrador(tab, _cronBorradorDeTab(tab.dataset.crontab)));
  const atajo = document.getElementById('cronAtajoEntrega');
  if (atajo) marcarBorrador(atajo, 'entregaTurno');
  _cronRefrescarEstados();
}

/** La entrega de turno de Zipaquirá va al final de las actividades: el
 *  atajo de la portada baja hasta ella. */
function cronIrAEntregaTurno() {
  cronMostrarSubTab('temporal');
  const wrap = document.getElementById('cronEntregaTurnoWrap');
  const bajar = () => wrap.scrollIntoView({ block: 'start' });
  bajar();
  // Si las actividades estaban cargando, al llegar empujan la entrega: se
  // vuelve a bajar, a menos que la persona ya se haya movido.
  const y = window.scrollY;
  _cronChecklist.then(() => { if (Math.abs(window.scrollY - y) < 4) bajar(); });
}

/** "Reporte de esta hora", en Inicio: directo a las actividades del turno,
 *  sin pasar por la portada. */
function abrirReporteDeEstaHora() {
  showPanel('cronograma');
  const destacado = _cronDestacado();
  if (destacado && _cronPanel().classList.contains('active')) cronMostrarSubTab(destacado);
}

// La ventana que sigue cambia con la hora: al día mientras se ve la portada.
setInterval(() => {
  if (!document.hidden && _enPortada('cronograma') && _cronPanel().classList.contains('active')) _cronPintarPortada();
}, 60000);
