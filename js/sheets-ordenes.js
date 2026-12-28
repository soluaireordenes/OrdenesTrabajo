// Firma digital y guardar órdenes en Google Sheets.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   FIRMA DIGITAL — Canvas signature pad
══════════════════════════════════════════════ */
function initSignaturePad() {
  drawCanvas = document.getElementById('sigCanvas');
  drawCtx = drawCanvas.getContext('2d');
  drawCtx.strokeStyle = '#02457A';
  drawCtx.lineWidth   = 2;
  drawCtx.lineCap     = 'round';
  drawCtx.lineJoin    = 'round';
  setupCanvasEvents(drawCanvas, drawCtx);
}

function setupCanvasEvents(canvas, ctx) {
  let drawing = false, lastX = 0, lastY = 0;
  const getPos = e => {
    const r = canvas.getBoundingClientRect();
    const src = e.touches ? e.touches[0] : e;
    return [(src.clientX - r.left) * (canvas.width / r.width),
            (src.clientY - r.top)  * (canvas.height / r.height)];
  };
  const start = e => { e.preventDefault(); drawing = true; [lastX,lastY] = getPos(e); };
  const draw  = e => {
    if (!drawing) return;
    e.preventDefault();
    const [x,y] = getPos(e);
    ctx.beginPath(); ctx.moveTo(lastX,lastY); ctx.lineTo(x,y); ctx.stroke();
    [lastX,lastY] = [x,y];
    // Show preview for main sig
    if (canvas.id === 'sigCanvas') {
      document.getElementById('sigPreview').style.display = 'block';
      document.getElementById('sigImg').src = canvas.toDataURL();
    }
  };
  const stop = () => drawing = false;
  canvas.addEventListener('mousedown', start);
  canvas.addEventListener('mousemove', draw);
  canvas.addEventListener('mouseup',   stop);
  canvas.addEventListener('mouseleave',stop);
  canvas.addEventListener('touchstart', start, { passive:false });
  canvas.addEventListener('touchmove',  draw,  { passive:false });
  canvas.addEventListener('touchend',   stop);
}

function clearSig() {
  drawCtx.clearRect(0,0,drawCanvas.width,drawCanvas.height);
  document.getElementById('sigPreview').style.display = 'none';
}

function sigDataUrl(canvasId) {
  const c = document.getElementById(canvasId);
  const blank = document.createElement('canvas');
  blank.width = c.width; blank.height = c.height;
  return JSON.stringify(c.toDataURL()) === JSON.stringify(blank.toDataURL()) ? null : c.toDataURL();
}

/* ══════════════════════════════════════════════
   GOOGLE SHEETS API — GUARDAR ÓRDENES
══════════════════════════════════════════════ */
// Columnas por hoja
const SHEETS_COLS = [
  'NumeroOrden','Title','Equipo','TipoMantenimiento','Prioridad','Estado',
  'SolicitadaPor','AutorizadaPor','Responsable','Supervisor',
  'FechaInicio','FechaFin','MedidasSeguridad','Observaciones',
  'UserEmail','CostoTotal','FechaCierre','EjecutadoPor','TiempoReal',
  'CostoReal','ObsCierre','FechaCreacion','FirmaCreador','FirmaCierre','HorasEquipo',
  'CreadaAutomaticamente','PlanId',
  // Identidad de una orden generada por un informe por horas:
  // "frecuencia|equipo|marca". Es lo que evita crear la misma orden dos
  // veces: antes solo se dependia de UltimaGeneracionHoras, y si el
  // guardado fallaba a mitad de camino ese estado no avanzaba y en el
  // siguiente arranque se creaba otra orden igual.
  'OrigenInforme',
  // Cuándo y quién guardó la orden por última vez (auditoría D-03): con esto
  // el editor nota si otra persona la cambió mientras se editaba, en vez de
  // borrar sus cambios sin aviso.
  'ActualizadoEn', 'ActualizadoPor',
  // El modo y la causa de la falla de una orden correctiva (catálogo de
  // fallas de la sede, Configuración → Activos y fallas).
  'ModoFalla', 'CausaFalla'
];
const TAREAS_COLS    = ['NumeroOrden','#','Descripcion','TiempoReal','OK','Responsable','ObservacionCierre'];
const REPUESTOS_COLS = ['NumeroOrden','#','Codigo','Nombre','Cantidad','Unidades','CostoUnitario','Subtotal'];
const INSUMOS_COLS   = ['NumeroOrden','#','Codigo','Nombre','Cantidad','Unidades','CostoUnitario','Subtotal'];
const SERVICIOS_COLS = ['NumeroOrden','#','Codigo','Nombre','Cantidad','Unidades','CostoUnitario','Subtotal'];
const FOTOS_COLS     = ['NumeroOrden','#','DriveFileId','UrlVer','UrlDescarga','TareaDescripcion','SubidoPor','Fecha'];
/** TipoFrecuencia: 'calendario' (usa Frecuencia = clave de FRECUENCIAS_PLAN,
 *  contada desde FechaInicio/UltimaGeneracion) o 'horas' (usa Frecuencia =
 *  número de horas de operación del equipo, contadas desde
 *  UltimaGeneracionHoras — ver obtenerHorasEquipo/HORAS_EQUIPOS_COLS). */
const PLANES_MANTENIMIENTO_COLS = ['ID','Equipo','TipoMantenimiento','TipoFrecuencia','Frecuencia','FechaInicio','UltimaGeneracion','UltimaGeneracionHoras','Descripcion','Responsable','Activo'];
const NOTIFICACIONES_COLS = ['ID','Fecha','Mensaje','NumeroOrden','Equipo'];
// HoraBaseInformes: desde que horometro empieza a contar el sistema para
// generar ordenes automaticas. Sirve para equipos que ya llevaban miles de
// horas antes de entrar al sistema: sin ella habria que asumir 0 y se
// generarian ordenes de mantenimientos que ya se hicieron hace anos.
const HORAS_EQUIPOS_COLS = ['Equipo','HorasActuales','UltimaActualizacion','HoraBaseInformes'];

/** Frecuencias de calendario soportadas por los Planes de Mantenimiento,
 *  con su intervalo en días para calcular cuándo toca la próxima
 *  generación automática de orden. Las frecuencias "por horas" no están
 *  en esta lista — ahí Frecuencia guarda directamente el número de horas
 *  (ej. 8000), no una de estas claves. */
const FRECUENCIAS_PLAN = [
  { key: 'diario',     nombre: 'Diario',      dias: 1   },
  { key: 'semanal',    nombre: 'Semanal',     dias: 7   },
  { key: 'quincenal',  nombre: 'Quincenal',   dias: 15  },
  { key: 'mensual',    nombre: 'Mensual',     dias: 30  },
  { key: 'bimestral',  nombre: 'Bimestral',   dias: 60  },
  { key: 'trimestral', nombre: 'Trimestral',  dias: 90  },
  { key: 'semestral',  nombre: 'Semestral',   dias: 182 },
  { key: 'anual',      nombre: 'Anual',       dias: 365 },
  { key: 'bienal',     nombre: 'Cada 2 años', dias: 730 },
  { key: 'sexenal',    nombre: 'Cada 6 años', dias: 2190 },
];

/** Programa de Mantenimiento 2026 de Zipaquirá — importado directamente
 *  del Excel/ODS real del cliente ("Programa_2026" + "Horas_para_mantenimiento").
 *  Se usa una sola vez desde importarPlan2026Zipaquira() para poblar
 *  PlanesMantenimiento y HorasEquipos con los datos reales, en vez de
 *  tener que digitarlos uno por uno desde el formulario. */
const PLAN_2026_ZIPAQUIRA = [
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'bienal', descripcion:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'horas', frecuencia:'16000', descripcion:'cambio de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'bienal', descripcion:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'horas', frecuencia:'16000', descripcion:'Cambio de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'bienal', descripcion:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'horas', frecuencia:'16000', descripcion:'cambio de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'bienal', descripcion:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'horas', frecuencia:'8000', descripcion:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'horas', frecuencia:'16000', descripcion:'cambio de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'Cambio filtros de acumulador de gases', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA' },
  { equipo:'CA1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA' },
  { equipo:'CA2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA2', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA2', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'Cambio filtros de acumulador de gases', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA2', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA2', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA2', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA' },
  { equipo:'CA2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA' },
  { equipo:'CA3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA3', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA3', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'Cambio filtros de acumulador de gases', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA3', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA3', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA3', tipoFrecuencia:'horas', frecuencia:'2000', descripcion:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA' },
  { equipo:'CA3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA' },
  { equipo:'DRYCOOLER 1', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 1', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 1', tipoFrecuencia:'calendario', frecuencia:'mensual', descripcion:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 1', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 1', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 1', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 2', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 2', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 2', tipoFrecuencia:'calendario', frecuencia:'mensual', descripcion:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 2', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 2', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 2', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 3', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 3', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 3', tipoFrecuencia:'calendario', frecuencia:'mensual', descripcion:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 3', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 3', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 3', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 4', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 4', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 4', tipoFrecuencia:'calendario', frecuencia:'mensual', descripcion:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 4', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 4', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 4', tipoFrecuencia:'calendario', frecuencia:'semanal', descripcion:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'DRYCOOLER 4', tipoFrecuencia:'calendario', frecuencia:'anual', descripcion:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'SCB1', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'SCB2', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'SCB3', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'SCB4', tipoFrecuencia:'calendario', frecuencia:'diario', descripcion:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'HOC 1', tipoFrecuencia:'calendario', frecuencia:'sexenal', descripcion:'Cambio de alumina (REVISION)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'HOC 1', tipoFrecuencia:'calendario', frecuencia:'bienal', descripcion:'Limpieza de cooler de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'HOC 2', tipoFrecuencia:'calendario', frecuencia:'sexenal', descripcion:'Cambio de alumina (REVISION)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'HOC 2', tipoFrecuencia:'calendario', frecuencia:'bienal', descripcion:'Limpieza de cooler de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'HOC 3', tipoFrecuencia:'calendario', frecuencia:'sexenal', descripcion:'Cambio de alumina (REVISION)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'HOC 3', tipoFrecuencia:'calendario', frecuencia:'bienal', descripcion:'Limpieza de cooler de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA1', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA2', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CA3', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB1', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB2', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB3', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
  { equipo:'CB4', tipoFrecuencia:'calendario', frecuencia:'semestral', descripcion:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.' },
];

const HORAS_INICIALES_2026_ZIPAQUIRA = {
  'CB1': 24228,
  'CB2': 22810,
  'CB3': 4154,
  'CB4': 19358,
  'CA1': 18094,
  'CA2': 20285,
  'CA3': 13005,
};

/** Hoja "Horas_para_mantenimiento" del Excel real del cliente, replicada
 *  literalmente (categoría → equipos con sus horas totales, y una lista de
 *  actividades compartida por categoría con los puntos de horas exactos en
 *  los que el Excel las marca en verde). No se calcula con una fórmula de
 *  frecuencia — se copian los puntos tal como están en el archivo real,
 *  porque no siguen un patrón periódico único por actividad. Los planes de
 *  PLAN_2026_ZIPAQUIRA (arriba) son los que de verdad generan las órdenes
 *  automáticas; esta tabla es solo la réplica visual de referencia. */
const HORAS_MANTENIMIENTO_REAL_ZIPAQUIRA = [
  {
    categoria: 'Compresores de baja',
    equipos: ['CB1', 'CB2', 'CB3', 'CB4'],
    actividades: [
      { nombre:'Fugas', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Nivel de aceite', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Muestra de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 56000, 64000, 80000, 88000, 104000, 112000] },
      { nombre:'Drenajes', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Filtros de aire primarios', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'Filtros de aire segundarios', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'Aire de sellos', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Temperaturas y presión de agua', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Aceite cojinetes', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Bomba auxiliar', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Filtros de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Filtro de instrumentación', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Filtro separador', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'válvulas', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'válvula cheque', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Cooler', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Cooler de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Limpieza aerodinámica', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Cambio de aceite', marcas:[24000, 48000, 72000, 96000, 120000] },
      { nombre:'Acople motor compresor', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'parámetros de compresor', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
    ],
  },
  {
    categoria: 'Compresores de alta',
    equipos: ['CA1', 'CA2', 'CA3'],
    actividades: [
      { nombre:'Fugas', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Nivel de aceite', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Muestra de aceite', marcas:[8000, 16000, 32000, 40000, 56000, 64000, 80000, 88000, 104000, 112000] },
      { nombre:'Drenajes', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Filtros de aire primarios', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'Filtros de aire segundarios', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'Aire de sellos', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Temperaturas y presión de agua', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Aceite cojinetes', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Bomba auxiliar', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Filtros de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Filtro de instrumentación', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Filtro separador', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'válvulas', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'válvula cheque', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Cooler', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Cooler de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Limpieza aerodinámica', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'Cambio de aceite', marcas:[24000, 48000, 72000, 96000, 120000] },
      { nombre:'Acople motor compresor', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
      { nombre:'parámetros de compresor', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
    ],
  },
  {
    categoria: 'Compresor de emergencia',
    equipos: ['COMPRESOR DE EMERGENCIA NX200'],
    actividades: [
      { nombre:'Cambio de filtros aire', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'cambio filtros de aceite', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Cambio de filtro separador', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'cambio de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
    ],
  },
  {
    categoria: 'Compresor de decorado',
    equipos: ['COMPRESOR DECORADO NX55'],
    actividades: [
      { nombre:'Cambio de filtros aire', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Cambio filtros de aceite', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Cambio de filtro separador', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'Cambio de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
    ],
  },
  {
    categoria: 'Compresor de decorado de respaldo.',
    equipos: ['COMPRESOR DECORADO NX18'],
    actividades: [
      { nombre:'Cambio de filtros aire', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Cambio filtros de aceite', marcas:[2000, 4000, 6000, 8000, 10000, 12000, 14000, 16000, 18000, 20000, 22000, 24000, 26000, 28000, 30000, 32000, 34000, 36000, 38000, 40000, 42000, 44000, 46000, 48000, 50000, 52000, 54000, 56000, 58000, 60000, 62000, 64000, 66000, 68000, 70000, 72000, 74000, 76000, 78000, 80000, 82000, 84000, 86000, 88000, 90000, 92000, 94000, 96000, 98000, 100000, 102000, 104000, 106000, 108000, 110000, 112000, 114000, 116000, 118000, 120000] },
      { nombre:'Cambio de filtro separador', marcas:[4000, 8000, 12000, 16000, 20000, 24000, 28000, 32000, 36000, 40000, 44000, 48000, 52000, 56000, 60000, 64000, 68000, 72000, 76000, 80000, 84000, 88000, 92000, 96000, 100000, 104000, 108000, 112000, 116000, 120000] },
      { nombre:'Cambio de aceite', marcas:[8000, 16000, 24000, 32000, 40000, 48000, 56000, 64000, 72000, 80000, 88000, 96000, 104000, 112000, 120000] },
    ],
  },
];


/** Réplica literal y completa de la hoja "Programa_2026" del Excel real
 *  del cliente: cada una de las 109 actividades (una fila por equipo),
 *  con su responsable, documento/registro, frecuencia tal como está
 *  escrita en el archivo, y los meses en que el Excel la marca como
 *  "P" (Programada). Es la fuente para la pestaña "Programa 2026"; los
 *  planes que generan las órdenes automáticas siguen siendo los de
 *  PLAN_2026_ZIPAQUIRA. */
const PROGRAMA_2026_COMPLETO_ZIPAQUIRA = [
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por el proveedor', frecuencia:'CADA DOS AÑOS', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mensual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['JUN', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['JUL'] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:['FEB', 'NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:['NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB1', actividad:'cambio de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'16000 horas 2 años', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por el proveedor', frecuencia:'CADA DOS AÑOS', meses:['MAR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mensual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['FEB', 'JUN', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['JUL'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:['NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:['NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB2', actividad:'Cambio de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'16000 horas 2 años', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por el proveedor', frecuencia:'CADA DOS AÑOS', meses:['MAR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mensual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['FEB', 'JUN', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['JUL'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:['NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:['NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB3', actividad:'cambio de aceite', responsable:'', documento:'', frecuencia:'16000 horas 2 años', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por el proveedor', frecuencia:'CADA DOS AÑOS', meses:['MAR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mensual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['FEB', 'JUN', 'DIC'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['JUL'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:['NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'Cambio de filtro separador', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'8000Horas', meses:['NOV'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'Limpieza aerodinamica', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:[] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'Anual', meses:['ABR'] },
  { categoria:'Compresores de baja- IR', equipo:'CB4', actividad:'cambio de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe generado por solucionAIRE', frecuencia:'16000 horas 2 años', meses:[] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Infrome generado por el proveedor', frecuencia:'Anual', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'Cambio filtros de acumulador de gases', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['ABR', 'OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA1', actividad:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Infrome generado por el proveedor', frecuencia:'Anual', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'Cambio filtros de acumulador de gases', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['ABR', 'OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA', documento:'Informe generado por solucionAIRE.', frecuencia:'Anual', meses:['OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA2', actividad:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA', documento:'Informe generado por solucionAIRE.', frecuencia:'Anual', meses:['OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'Mantenimiento preventivo (recomendado por fabricante)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Infrome generado por el proveedor', frecuencia:'Anual', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'inspeccion de equipos (generacion de reporte) nivel de aceite, sensores, temepratura, aire, agua, vibracion, voltajes, amperajes entre otros.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'Cambio filtros de acumulador de gases', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'Cambio de filtros primarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'cambio filtros secundarios', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['MAY'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'cambio filtros de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'2000Hr', meses:['ABR', 'OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'Limpieza Coolers aire', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA', documento:'Informe generado por solucionAIRE.', frecuencia:'Anual', meses:['OCT'] },
  { categoria:'compresores de alta- ELLIOT', equipo:'CA3', actividad:'Limpiez Cooler de aceite', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE, EHS ASIGNADO A PLANTA', documento:'Informe generado por solucionAIRE.', frecuencia:'Anual', meses:['OCT'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 1', actividad:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 1', actividad:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Reporte al personal a cargo', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 1', actividad:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'mesual', meses:['MAR', 'JUL', 'NOV'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 1', actividad:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['SEP'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 1', actividad:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 1', actividad:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 1', actividad:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['NOV'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 2', actividad:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 2', actividad:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Reporte al personal a cargo', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 2', actividad:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'mesual', meses:['MAR', 'JUL', 'NOV'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 2', actividad:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['SEP'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 2', actividad:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 2', actividad:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 2', actividad:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['NOV'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 3', actividad:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 3', actividad:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Reporte al personal a cargo', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 3', actividad:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'mesual', meses:['MAR', 'JUL', 'NOV'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 3', actividad:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['SEP'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 3', actividad:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 3', actividad:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 3', actividad:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['NOV'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 4', actividad:'Limpieza de mallas', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 4', actividad:'limpieza de filtros de entrada de agua sistema diabatico', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Reporte al personal a cargo', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 4', actividad:'limpieza de drycooler de adentro hacia afuera', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'mesual', meses:['MAR', 'JUL', 'NOV'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 4', actividad:'Limpieza de filtros de circuito cerrado de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Semestral', meses:['SEP'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 4', actividad:'Mantenimiento bombas y motores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 4', actividad:'Inspeccion y limpieza de desaireadores', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'semanal', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Drycoolers', equipo:'DRYCOOLER 4', actividad:'lavado de rediador con quimico desincrustante.', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Anual', meses:['NOV'] },
  { categoria:'Secadores (refrigerados)', equipo:'SCB1', actividad:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Secadores (refrigerados)', equipo:'SCB2', actividad:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Secadores (refrigerados)', equipo:'SCB3', actividad:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'Secadores (refrigerados)', equipo:'SCB4', actividad:'inspeccion niveles de refrigerante, funcionamiento de drenajes', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'informe consolidado de forma mesual en power BI.', frecuencia:'Diario', meses:['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'] },
  { categoria:'HOC', equipo:'HOC 1', actividad:'Cambio de alumina (REVISION)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Informe generado por solucionAIRE.', frecuencia:'CADA SEIS AÑOS', meses:[] },
  { categoria:'HOC', equipo:'HOC 1', actividad:'Limpieza de cooler de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Informe generado por solucionAIRE.', frecuencia:'CADA DOS AÑOS', meses:[] },
  { categoria:'HOC', equipo:'HOC 2', actividad:'Cambio de alumina (REVISION)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Informe generado por solucionAIRE.', frecuencia:'CADA SEIS AÑOS', meses:[] },
  { categoria:'HOC', equipo:'HOC 2', actividad:'Limpieza de cooler de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Informe generado por solucionAIRE.', frecuencia:'CADA DOS AÑOS', meses:[] },
  { categoria:'HOC', equipo:'HOC 3', actividad:'Cambio de alumina (REVISION)', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Informe generado por solucionAIRE.', frecuencia:'CADA SEIS AÑOS', meses:[] },
  { categoria:'HOC', equipo:'HOC 3', actividad:'Limpieza de cooler de agua', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'Informe generado por solucionAIRE.', frecuencia:'CADA DOS AÑOS', meses:['DIC'] },
  { categoria:'MANTENIMIENNTOS UPS DE COMPRESORES', equipo:'CA1', actividad:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Cada 6 meses', meses:['ABR', 'OCT'] },
  { categoria:'MANTENIMIENNTOS UPS DE COMPRESORES', equipo:'CA2', actividad:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Cada 6 meses', meses:['ABR', 'OCT'] },
  { categoria:'MANTENIMIENNTOS UPS DE COMPRESORES', equipo:'CA3', actividad:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Cada 6 meses', meses:['ABR', 'OCT'] },
  { categoria:'MANTENIMIENNTOS UPS DE COMPRESORES', equipo:'CB1', actividad:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Cada 6 meses', meses:['ABR', 'OCT'] },
  { categoria:'MANTENIMIENNTOS UPS DE COMPRESORES', equipo:'CB2', actividad:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Cada 6 meses', meses:['ABR', 'OCT'] },
  { categoria:'MANTENIMIENNTOS UPS DE COMPRESORES', equipo:'CB3', actividad:'LIMPIEZA DE UPS', responsable:'COORDINADOR DE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Cada 6 meses', meses:['ABR', 'OCT'] },
  { categoria:'MANTENIMIENNTOS UPS DE COMPRESORES', equipo:'CB4', actividad:'LIMPIEZA DE UPS', responsable:'COORDINADORDE OPERACIONES , INGENIERIA SOLUCIONAIRE.', documento:'hoja de vida de equipos', frecuencia:'Cada 6 meses', meses:['ABR', 'OCT'] },
];

/** Los Programas de Mantenimiento de Zipaquirá que hay cargados, por año.
 *  Cuando el cliente entregue el de 2027 se agrega aquí (2027: [...], con
 *  el mismo formato) y la pestaña lo toma sola desde el 1 de enero. */
const PROGRAMAS_MANTENIMIENTO_ZIPAQUIRA = { 2026: PROGRAMA_2026_COMPLETO_ZIPAQUIRA };

/** Hoja "Programa 2026" del Programa de Mantenimiento Preventivo Anual de
 *  Perú: cada actividad por equipo, con su documento/registro, frecuencia
 *  tal como está escrita y los meses marcados "P" (Programada). Los
 *  equipos van con el código de su lista (EQUIPOS_PERU) y en sus grupos.
 *  El Excel no trae responsable por actividad. Sin meses: las que van por
 *  horas o "según requerimiento" y no tienen mes fijo este año. Por ahora
 *  es solo la tabla de referencia: Perú no genera órdenes automáticas. */
const PROGRAMA_2026_PERU = [
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Mantenimiento preventivo (recomendado por fabricante)", documento:"informe generado por el proveedor", frecuencia:"Cada 2 años", meses:[] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Cambio de filtros primarios", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["ENE", "JUL"] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Cambio filtros secundarios", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["AGO"] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Cambio filtros de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Cambio de filtro separador", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Limpieza aerodinamica", documento:"informe generado por solucionAIRE", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Limpieza Coolers aire", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Alta", equipo:"CA1", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Mantenimiento preventivo (recomendado por fabricante)", documento:"informe generado por el proveedor", frecuencia:"Cada 2 años", meses:[] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Cambio de filtros primarios", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["ENE", "JUL"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Cambio filtros secundarios", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["AGO"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Cambio filtros de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Cambio de filtro separador", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Limpieza aerodinamica", documento:"informe generado por solucionAIRE", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Limpieza Coolers aire", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Alta", equipo:"CA2", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Mantenimiento preventivo (recomendado por fabricante)", documento:"informe generado por el proveedor", frecuencia:"Cada 2 años", meses:[] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Cambio de filtros primarios", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["ABR", "NOV"] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Cambio filtros secundarios", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["ABR"] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Cambio filtros de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Cambio de filtro separador", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Limpieza aerodinamica", documento:"informe generado por solucionAIRE", frecuencia:"Anual", meses:["ABR"] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Limpieza Coolers aire", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["ABR"] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Alta", equipo:"CA3", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["ABR", "OCT"] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Mantenimiento preventivo (recomendado por fabricante)", documento:"Informe generado por el proveedor", frecuencia:"Cada 2 años", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Cambio de filtros primarios", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Cambio filtros secundarios", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Cambio filtros de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Cambio de filtro separador", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Limpieza aerodinamica", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Limpieza Coolers aire", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB1", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Mantenimiento preventivo (recomendado por fabricante)", documento:"Informe generado por el proveedor", frecuencia:"Cada 2 años", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Cambio de filtros primarios", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Cambio filtros secundarios", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Cambio filtros de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Cambio de filtro separador", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Limpieza aerodinamica", documento:"Informe generado por solucionAIRE.", frecuencia:"Anual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Limpieza Coolers aire", documento:"", frecuencia:"Anual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"Informe generado por solucionAIRE.", frecuencia:"Mensual", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB2", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"Informe generado por solucionAIRE.", frecuencia:"Semestral", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Mantenimiento preventivo (recomendado por fabricante)", documento:"Informe generado por el proveedor", frecuencia:"Cada 2 años", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Cambio de filtros primarios", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["ENE", "JUL"] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Cambio filtros secundarios", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["AGO"] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Cambio filtros de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Cambio de filtro separador", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Limpieza aerodinamica", documento:"Informe generado por solucionAIRE.", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Limpieza Coolers aire", documento:"", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"Informe generado por solucionAIRE.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Baja", equipo:"CB3", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"Informe generado por solucionAIRE.", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Mantenimiento preventivo (recomendado por fabricante)", documento:"Informe generado por el proveedor", frecuencia:"Cada 2 años", meses:[] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Cambio de filtros primarios", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["ENE", "JUL"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Cambio filtros secundarios", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["AGO"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Cambio filtros de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Cambio de filtro separador", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["JUL"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Limpieza aerodinamica", documento:"Informe generado por solucionAIRE.", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Limpieza Coolers aire", documento:"", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"Informe generado por solucionAIRE.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Baja", equipo:"CB4", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"Informe generado por solucionAIRE.", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Cambio filtro de aire", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:["AGO"] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Cambio de filtro de aceite", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:["AGO"] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Cambios de filtro separador", documento:"hoja de vida de equipos", frecuencia:"4.000 horas", meses:["SEP"] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Cambio de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["DIC"] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Engrase de Rodamiento", documento:"hoja de vida de equipos", frecuencia:"Cuando es requerido por el equipo", meses:[] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Cambio de valvula termostatica", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["DIC"] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"Informe generado por solucionAIRE.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Emergencia", equipo:"CE1", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"Informe generado por solucionAIRE.", frecuencia:"Semestral", meses:["JUL"] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Cambio filtro de aire", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:[] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Cambio de filtro de aceite", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:[] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Cambios de filtro separador", documento:"hoja de vida de equipos", frecuencia:"4.000 horas", meses:[] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Cambio de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Engrase de Rodamiento", documento:"hoja de vida de equipos", frecuencia:"Cuando es requerido por el equipo", meses:[] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Cambio de valvula termostatica", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:[] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"Informe generado por solucionAIRE.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Emergencia", equipo:"CE2", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"Informe generado por solucionAIRE.", frecuencia:"Semestral", meses:["AGO"] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Cambio filtro de aire", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:["MAR", "JUL", "NOV"] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Cambio de filtro de aceite", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:["MAR", "JUL", "NOV"] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Cambios de filtro separador", documento:"hoja de vida de equipos", frecuencia:"4.000 horas", meses:[] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Cambio de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["NOV"] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Engrase de Rodamiento", documento:"hoja de vida de equipos", frecuencia:"Cuando es requerido por el equipo", meses:[] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Cambio de valvula terrmostatica", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["NOV"] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"Informe generado por solucionAIRE.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Decorado", equipo:"CD1", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"Informe generado por solucionAIRE.", frecuencia:"Semestral", meses:["AGO"] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Cambio filtro de aire", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:["AGO"] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Cambio de filtro de aceite", documento:"hoja de vida de equipos", frecuencia:"2.000 horas", meses:["AGO"] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Cambios de filtro separador", documento:"hoja de vida de equipos", frecuencia:"4.000 horas", meses:["OCT"] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Cambio de aceite", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["OCT"] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Engrase de Rodamiento", documento:"hoja de vida de equipos", frecuencia:"Cuando es requerido por el equipo", meses:[] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Cambio de valvula terrmostatica", documento:"hoja de vida de equipos", frecuencia:"8.000 horas", meses:["OCT"] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"Informe generado por solucionAIRE.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Compresores de Decorado", equipo:"CD2", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"Informe generado por solucionAIRE.", frecuencia:"Semestral", meses:["ABR", "OCT"] },
  { categoria:"Secadores de Alta", equipo:"SCA1", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Alta", equipo:"SCA1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Alta", equipo:"SCA2", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Alta", equipo:"SCA2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Alta", equipo:"SCA3A", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Alta", equipo:"SCA3A", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Alta", equipo:"SCA3B", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Alta", equipo:"SCA3B", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB1A", actividad:"Revisión de drenaje de condensado", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB1A", actividad:"Revisión de tubos, mangueras y accesorios del circuito de agua para descartar fugas", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB1A", actividad:"Revisión del circuito refrigerante y del monitor de presion", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB1A", actividad:"Revise en la pantalla del equipo (Sigma Control Smart) si hay aviso sobre el Drenaje de condensado: Cambiar la unidad de servicio Limpiar el condensador del gas refrigerante", documento:"", frecuencia:"Según requerimiento", meses:[] },
  { categoria:"Secadores de Baja", equipo:"SCB1A", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB1B", actividad:"Revisión de drenaje de condensado", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB1B", actividad:"Revisión de tubos, mangueras y accesorios del circuito de agua para descartar fugas", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB1B", actividad:"Revisión del circuito refrigerante y del monitor de presion", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB1B", actividad:"Revise en la pantalla del equipo (Sigma Control Smart) si hay aviso sobre el Drenaje de condensado: Cambiar la unidad de servicio Limpiar el condensador del gas refrigerante", documento:"", frecuencia:"Según requerimiento", meses:[] },
  { categoria:"Secadores de Baja", equipo:"SCB1B", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB2A", actividad:"Revisión de drenaje de condensado", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB2A", actividad:"Revisión de tubos, mangueras y accesorios del circuito de agua para descartar fugas", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB2A", actividad:"Revisión del circuito refrigerante y del monitor de presion", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB2A", actividad:"Revise en la pantalla del equipo (Sigma Control Smart) si hay aviso sobre el Drenaje de condensado: Cambiar la unidad de servicio Limpiar el condensador del gas refrigerante", documento:"", frecuencia:"Según requerimiento", meses:[] },
  { categoria:"Secadores de Baja", equipo:"SCB2A", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB2B", actividad:"Revisión de drenaje de condensado", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB2B", actividad:"Revisión de tubos, mangueras y accesorios del circuito de agua para descartar fugas", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB2B", actividad:"Revisión del circuito refrigerante y del monitor de presion", documento:"", frecuencia:"Anual", meses:["OCT"] },
  { categoria:"Secadores de Baja", equipo:"SCB2B", actividad:"Revise en la pantalla del equipo (Sigma Control Smart) si hay aviso sobre el Drenaje de condensado: Cambiar la unidad de servicio Limpiar el condensador del gas refrigerante", documento:"", frecuencia:"Según requerimiento", meses:[] },
  { categoria:"Secadores de Baja", equipo:"SCB2B", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB3", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB3", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB4", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Baja", equipo:"SCB4", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Emergencia", equipo:"SCE1", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Emergencia", equipo:"SCE1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Emergencia", equipo:"SCE2", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Emergencia", equipo:"SCE2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Decorado", equipo:"SCDA", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Decorado", equipo:"SCDA", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Secadores de Decorado", equipo:"SCDB", actividad:"Inspeccion niveles de refrigerante, funcionamiento de drenajes", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Secadores de Decorado", equipo:"SCDB", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Limpieza de filtros de entrada de agua sistema adiabatico", documento:"Reporte al personal a cargo", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Limpieza general de drycooler de adentro hacia afuera", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Limpieza de filtros de circuito cerrado de agua", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Mantenimiento de Motores", documento:"hoja de vida de equipos", frecuencia:"Anual o según determine inspección vibracional", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Inspeccion y limpieza de desaireadores", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Lavado de rediador con quimico desincrustante.", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D1", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Limpieza de filtros de entrada de agua sistema adiabatico", documento:"Reporte al personal a cargo", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Limpieza general de drycooler de adentro hacia afuera", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Limpieza de filtros de circuito cerrado de agua", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Mantenimiento de Motores", documento:"hoja de vida de equipos", frecuencia:"Anual o según determine inspección vibracional", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Inspeccion y limpieza de desaireadores", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Lavado de rediador con quimico desincrustante.", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D2", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Limpieza de filtros de entrada de agua sistema adiabatico", documento:"Reporte al personal a cargo", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Limpieza general de drycooler de adentro hacia afuera", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Limpieza de filtros de circuito cerrado de agua", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Mantenimiento de Motores", documento:"hoja de vida de equipos", frecuencia:"Anual o según determine inspección vibracional", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Inspeccion y limpieza de desaireadores", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Lavado de rediador con quimico desincrustante.", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D3", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Limpieza de filtros de entrada de agua sistema adiabatico", documento:"Reporte al personal a cargo", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Limpieza general de drycooler de adentro hacia afuera", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Limpieza de filtros de circuito cerrado de agua", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Mantenimiento de Motores", documento:"hoja de vida de equipos", frecuencia:"Anual o según determine inspección vibracional", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Inspeccion y limpieza de desaireadores", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Lavado de rediador con quimico desincrustante.", documento:"hoja de vida de equipos", frecuencia:"Anual", meses:["NOV"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Drycoolers", equipo:"D4", actividad:"Instrumentacion (Revisión y ajuste de instrumentos)", documento:"hoja de vida de equipos", frecuencia:"Semestral", meses:["FEB", "AGO"] },
  { categoria:"Bombas de Vacío", equipo:"BVP1", actividad:"Inspeccion de niveles de Aceite", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Bombas de Vacío", equipo:"BVP1", actividad:"Cambio de Filtro de Aire", documento:"", frecuencia:"4.000 horas", meses:["FEB", "JUL"] },
  { categoria:"Bombas de Vacío", equipo:"BVP1", actividad:"Cambio de Filtro de Aceite", documento:"", frecuencia:"6.000 horas", meses:["JUN"] },
  { categoria:"Bombas de Vacío", equipo:"BVP1", actividad:"Cambio de Elemento Separador de Aceite y de Aceite", documento:"", frecuencia:"8.000 horas", meses:["SEP"] },
  { categoria:"Bombas de Vacío", equipo:"BVP1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Bombas de Vacío", equipo:"BVP2", actividad:"Inspeccion de niveles de Aceite", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Bombas de Vacío", equipo:"BVP2", actividad:"Cambio de Filtro de Aire", documento:"", frecuencia:"4.000 horas", meses:["FEB", "JUL"] },
  { categoria:"Bombas de Vacío", equipo:"BVP2", actividad:"Cambio de Filtro de Aceite", documento:"", frecuencia:"6.000 horas", meses:["JUN"] },
  { categoria:"Bombas de Vacío", equipo:"BVP2", actividad:"Cambio de Elemento Separador de Aceite y de Aceite", documento:"", frecuencia:"8.000 horas", meses:["SEP"] },
  { categoria:"Bombas de Vacío", equipo:"BVP2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"", frecuencia:"Trimestral", meses:["ABR", "AGO", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B1", actividad:"Limpieza de Bomba", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B1", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B1", actividad:"Mantenimiento de motor electrico", documento:"hoja de vida de equipos", frecuencia:"Anual o según monitoreo vibracional", meses:["NOV"] },
  { categoria:"Sistema de Recirculación", equipo:"B2", actividad:"Limpieza de Bomba", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B2", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B2", actividad:"Mantenimiento de motor electrico", documento:"hoja de vida de equipos", frecuencia:"Anual o según monitoreo vibracional", meses:["NOV"] },
  { categoria:"Sistema de Recirculación", equipo:"B3", actividad:"Limpieza de Bomba", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B3", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B3", actividad:"Mantenimiento de motor electrico", documento:"hoja de vida de equipos", frecuencia:"Anual o según monitoreo vibracional", meses:["NOV"] },
  { categoria:"Sistema de Recirculación", equipo:"B4", actividad:"Limpieza de Bomba", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B4", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B4", actividad:"Mantenimiento de motor electrico", documento:"hoja de vida de equipos", frecuencia:"Anual o según monitoreo vibracional", meses:["NOV"] },
  { categoria:"Sistema de Recirculación", equipo:"B5", actividad:"Limpieza de Bomba", documento:"informe consolidado de forma mensual en power BI.", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B5", actividad:"Tableros (Inspección visual, ajuste, limpieza, medición V, I y Tierra)", documento:"hoja de vida de equipos", frecuencia:"Mensual", meses:["ENE", "FEB", "MAR", "ABR", "MAY", "JUN", "JUL", "AGO", "SEP", "OCT", "NOV", "DIC"] },
  { categoria:"Sistema de Recirculación", equipo:"B5", actividad:"Mantenimiento de motor electrico", documento:"hoja de vida de equipos", frecuencia:"Anual o según monitoreo vibracional", meses:["NOV"] },
];

/** Los Programas de Mantenimiento cargados de cada sede, por año. Cuando
 *  llegue el de 2027 se agrega con el mismo formato y la pestaña lo toma
 *  sola desde el 1 de enero. */
const PROGRAMAS_MANTENIMIENTO_POR_SEDE = {
  zipaquira: PROGRAMAS_MANTENIMIENTO_ZIPAQUIRA,
  peru: { 2026: PROGRAMA_2026_PERU },
};

/** El programa de la sede que toca mostrar: el del año en curso si ya está
 *  cargado; si no, el más reciente que haya, avisando que es de otro año
 *  (enero de 2027 sin el programa nuevo). null si la sede no tiene. */
function _pmProgramaVigente(hoy = new Date(), sede = 'zipaquira') {
  const programas = PROGRAMAS_MANTENIMIENTO_POR_SEDE[sede];
  if (!programas) return null;
  const anioActual = hoy.getFullYear();
  const anios = Object.keys(programas).map(Number).sort((a, b) => a - b);
  const anio = anios.includes(anioActual) ? anioActual : (anios.filter(a => a < anioActual).pop() ?? anios[anios.length - 1]);
  return { anio, anioActual, actividades: programas[anio], esDelAnio: anio === anioActual };
}

/** Checklist del "Informe Cada Trimestral" del cliente — un formulario de
 *  inspección con estas 8 actividades, que se repite cada 2.000 horas de
 *  operación (Trimestral=2.000 h, Semestral=4.000 h, Anual=8.000 h — cada
 *  uno el doble de frecuente que el siguiente). No trae un equipo fijo (el
 *  campo "EQUIPO:" del formulario está en blanco para llenar a mano) — se
 *  aplica a los 7 compresores. */
const INFORME_TRIMESTRAL_ACTIVIDADES = [
  { actividad: 'Fugas', descripcion: 'Revisar si hay fugas de aceite o agua, y apretar o remplazar si es necesario.' },
  { actividad: 'Nivel de aceite', descripcion: 'Verificar nivel de aceite en el reservorio' },
  { actividad: 'Drenajes', descripcion: 'Probar válvulas de drenaje de condensado para verificar su correcta operación. Si es necesario, limpiar los drenajes.' },
  { actividad: 'Aire de instrumentación y sellos', descripcion: 'Verifica regulador de aire de sellos y regulador de aire del panel de control.' },
  { actividad: 'Temperaturas y presión de agua', descripcion: 'Verificación de temperaturas y presión de agua' },
  { actividad: 'Aceite de cojinetes', descripcion: 'Verificar lubricación de los cojinetes del motor principal.' },
  { actividad: 'Bomba auxiliar', descripcion: 'Verificar lubricación del motor de la bomba auxiliar.' },
  { actividad: 'Parámetros del compresor', descripcion: 'Graficar parámetros importantes y relevantes' },
];
const INFORME_TRIMESTRAL_INTERVALO_HORAS = 2000;

/** Checklist del "Informe Cada Semestral" del cliente — el mismo tipo de
 *  formulario que el trimestral, pero con 10 actividades y cada 4.000
 *  horas de operación (el doble del trimestral, la mitad del anual).
 *  Igual que el trimestral, se aplica a los 7 compresores. */
const INFORME_SEMESTRAL_ACTIVIDADES = [
  { actividad: 'Fugas', descripcion: 'Revisar si hay fugas de aceite o agua, y apretar o remplazar si es necesario.' },
  { actividad: 'Nivel de aceite', descripcion: 'Verificar nivel de aceite en el reservorio' },
  { actividad: 'Drenajes', descripcion: 'Probar válvulas de drenaje de condensado para verificar su correcta operación. Si es necesario, limpiar los drenajes.' },
  { actividad: 'Aire de instrumentación y sellos', descripcion: 'Verifica regulador de aire de sellos y regulador de aire del panel de control.' },
  { actividad: 'Temperaturas y presión de agua', descripcion: 'Verificación de temperaturas y presión de agua' },
  { actividad: 'Aceite de cojinetes', descripcion: 'Verificar lubricación de los cojinetes del motor principal.' },
  { actividad: 'Bomba auxiliar', descripcion: 'Verificar lubricación del motor de la bomba auxiliar.' },
  { actividad: 'Parámetros del compresor', descripcion: 'Graficar parámetros importantes y relevantes' },
  { actividad: 'Filtros de aire primarios', descripcion: 'Inspeccionar y reemplazar los elementos del filtro de aire primario (1ra etapa)' },
  { actividad: 'Válvulas', descripcion: 'Inspeccionar y probar la válvula de succión y válvula de descarga. Válvulas operando correctamente.' },
];
const INFORME_SEMESTRAL_INTERVALO_HORAS = 4000;

/** Checklist del "Informe Cada Anual" del cliente — el mismo tipo de
 *  formulario que el trimestral/semestral, pero con 21 actividades y
 *  cada 8.000 horas de operación (el doble del semestral). Igual que
 *  los otros dos, se aplica a los 7 compresores. */
const INFORME_ANUAL_ACTIVIDADES = [
  { actividad: 'Fugas', descripcion: 'Revisar si hay fugas de aceite o agua, y apretar o remplazar si es necesario.' },
  { actividad: 'Nivel de aceite', descripcion: 'Verificar nivel de aceite en el reservorio' },
  { actividad: 'Drenajes', descripcion: 'Probar válvulas de drenaje de condensado para verificar su correcta operación. Si es necesario, limpiar los drenajes.' },
  { actividad: 'Aire de instrumentación y sellos', descripcion: 'Verifica regulador de aire de sellos y regulador de aire del panel de control.' },
  { actividad: 'Temperaturas y presión de agua', descripcion: 'Verificación de temperaturas y presión de agua' },
  { actividad: 'Aceite de cojinetes', descripcion: 'Verificar lubricación de los cojinetes del motor principal.' },
  { actividad: 'Bomba auxiliar', descripcion: 'Verificar lubricación del motor de la bomba auxiliar.' },
  { actividad: 'Parámetros del compresor', descripcion: 'Graficar parámetros importantes y relevantes' },
  { actividad: 'Filtros de aire primarios', descripcion: 'Inspeccionar y reemplazar los elementos del filtro de aire primario (1ra etapa)' },
  { actividad: 'Válvulas', descripcion: 'Inspeccionar y probar la válvula de succión y válvula de descarga. Válvulas operando correctamente.' },
  { actividad: 'Filtro de aire secundarios', descripcion: 'Inspeccionar y reemplazar los elementos del filtro de aire secundarios' },
  { actividad: 'Muestras de aceite', descripcion: 'Realizar la toma de muestra de aceite para enviarlo donde el proveedor' },
  { actividad: 'Filtro de aceite', descripcion: 'Cambio de filtro de aceite.' },
  { actividad: 'Filtro de instrumentación', descripcion: 'Reemplazar el filtro de aire de instrumentos' },
  { actividad: 'Filtro separador', descripcion: 'Reemplazar el elemento del eliminador de niebla de aceite' },
  { actividad: 'Válvula cheque', descripcion: 'Inspeccionar válvula cheque de descarga.' },
  { actividad: 'Cooler', descripcion: 'Inspeccionar enfriadores interetapa, si está muy saturado lavar.' },
  { actividad: 'Cooler de aceite', descripcion: 'Inspeccionar enfriador de aceite.' },
  { actividad: 'Limpieza aerodinámica', descripcion: 'Realizar limpieza aerodinámica y revisión de partes internas del equipo.' },
  { actividad: 'Acople motor compresor', descripcion: 'Inspeccionar acople principal y verificar torque de pernos según manual y verificar la alineación entre motor y compresor.' },
  { actividad: 'Aceite de motor', descripcion: 'Realizar cambio de aceite según muestras de aceite' },
];
const INFORME_ANUAL_INTERVALO_HORAS = 8000;

/** ¿Esa marca de horas corresponde a un mantenimiento TRIMESTRAL?
 *
 *  En el Excel del cliente ("Horas de mantenimiento") las horas del
 *  trimestral son 2.000, 6.000, 10.000, 14.000, 18.000… es decir cada
 *  4.000 horas empezando en las 2.000 — NO todos los múltiplos de 2.000.
 *  La razón es que los múltiplos de 2.000 que además son múltiplos de
 *  4.000 (4.000, 8.000, 12.000…) ya están cubiertos por el informe
 *  semestral (y los de 8.000 por el anual): en esa visita se hace el
 *  checklist mayor, que incluye todas las tareas del trimestral. Por eso
 *  el trimestral "propio" es el intervalo de 2.000 desplazado media
 *  frecuencia respecto al semestral. */
function esHoraTrimestral(horas) {
  return horas > 0 && horas % INFORME_SEMESTRAL_INTERVALO_HORAS === INFORME_TRIMESTRAL_INTERVALO_HORAS;
}

/** ¿Esa marca de horas corresponde a un mantenimiento SEMESTRAL?
 *
 *  Misma lógica que el trimestral, un escalón más arriba: en el Excel del
 *  cliente el semestral cae en 4.000, 12.000, 20.000, 28.000… es decir
 *  cada 8.000 horas empezando en las 4.000. Los múltiplos de 4.000 que
 *  además lo son de 8.000 (8.000, 16.000, 24.000…) son del informe anual,
 *  cuyo checklist ya incluye todo lo del semestral.
 *
 *  Las tres frecuencias parten el eje sin superponerse: de cada 4 marcas
 *  de 2.000 horas, 2 son trimestrales, 1 semestral y 1 anual. */
function esHoraSemestral(horas) {
  return horas > 0 && horas % INFORME_ANUAL_INTERVALO_HORAS === INFORME_SEMESTRAL_INTERVALO_HORAS;
}

/** ¿Esa marca de horas corresponde a un mantenimiento ANUAL?
 *
 *  El escalón más alto: 8.000, 16.000, 24.000, 32.000… — todos los
 *  múltiplos de 8.000. Es el único de los tres que no lleva desplazamiento,
 *  porque no hay una frecuencia mayor que le quite marcas.
 *
 *  Entre las tres funciones cubren el eje completo sin superponerse: de
 *  cada 4 marcas de 2.000 horas, 2 son trimestrales, 1 semestral y 1 anual. */
function esHoraAnual(horas) {
  return horas > 0 && horas % INFORME_ANUAL_INTERVALO_HORAS === 0;
}

/** Las mismas marcas de arriba, pero en la forma primeraHora + k*cadaHoras,
 *  que es la que necesita la generacion automatica de ordenes:
 *
 *    trimestral -> 2.000, 6.000, 10.000...   (cada 4.000 desde 2.000)
 *    semestral  -> 4.000, 12.000, 20.000...  (cada 8.000 desde 4.000)
 *    anual      -> 8.000, 16.000, 24.000...  (cada 8.000 desde 8.000)
 *
 *  Cada marca pertenece a UNA sola frecuencia, y eso es lo que evita las
 *  ordenes repetidas: los checklists son anidados —el semestral son las 8
 *  tareas del trimestral mas 2, y el anual esas 10 mas 11—, asi que al
 *  cumplir 8.000 horas lo que toca es el anual, que ya incluye todo lo
 *  demas, y no las tres ordenes a la vez.
 */
const INFORME_MARCAS = {
  trimestral: { primeraHora: INFORME_TRIMESTRAL_INTERVALO_HORAS, cadaHoras: INFORME_SEMESTRAL_INTERVALO_HORAS },
  semestral:  { primeraHora: INFORME_SEMESTRAL_INTERVALO_HORAS,  cadaHoras: INFORME_ANUAL_INTERVALO_HORAS },
  anual:      { primeraHora: INFORME_ANUAL_INTERVALO_HORAS,      cadaHoras: INFORME_ANUAL_INTERVALO_HORAS },
};

/** Ultima marca de esa frecuencia que el equipo YA cumplio, o null si
 *  todavia no llega ni a la primera. */
function _ultimaMarcaCumplida(horas, { primeraHora, cadaHoras }) {
  if (!(horas >= primeraHora)) return null;
  return Math.floor((horas - primeraHora) / cadaHoras) * cadaHoras + primeraHora;
}

/** La base de mantenimiento (UltimaGeneracionHoras) es la última marca en la
 *  que se generó orden para el equipo, y NUNCA puede estar por encima de las
 *  horas reales del equipo: una orden solo se genera en una marca que el
 *  equipo YA cumplió. Si la base quedó más alta que las horas actuales
 *  —típico cuando se tecleó de más el horómetro y luego se corrigió hacia
 *  abajo— el sistema anunciaría la próxima orden en un número lejano (y
 *  taparía las que sí tocan). En ese caso se la baja a la última marca real
 *  que el equipo cumplió; si todavía no llega ni a la primera, a 0. En
 *  operación normal la base siempre está por debajo de las horas, así que
 *  esto no toca nada. */
function _baseMantenimientoSaneada(baseHoras, horasActuales, marcas) {
  if (!(baseHoras > horasActuales)) return baseHoras;
  const ultima = _ultimaMarcaCumplida(horasActuales, marcas);
  return ultima === null ? 0 : ultima;
}

/** Siguiente marca de esa frecuencia despues de las horas dadas. */
function _proximaMarca(horas, marcas) {
  const ultima = _ultimaMarcaCumplida(horas, marcas);
  return ultima === null ? marcas.primeraHora : ultima + marcas.cadaHoras;
}

/** Tipos de equipo que puede mostrar el filtro desplegable de cada informe
 *  periódico (Trimestral/Semestral/Anual). Hoy el checklist real (arriba)
 *  solo existe para "Compresores" — los otros 3 tipos son un placeholder:
 *  se les replica el mismo checklist temporalmente, hasta que el cliente
 *  defina las tareas propias de cada uno. Los equipos de esos tipos
 *  todavía no tienen una fuente real de horas, así que sus horas se tratan
 *  como 0 (no generan orden automática hasta tener de dónde leerlas). */
// Solo compresores: son los unicos equipos con mantenimiento por horas.
// Secadores y drycoolers salieron de aqui a pedido del cliente — sus
// reportes ademas no capturan horometro, asi que nunca habrian generado
// una orden. Si algun dia se les agrega el campo de horas, se vuelven a
// listar aqui y en INFORME_EQUIPOS_POR_TIPO.
const INFORME_TIPOS_EQUIPO = [
  { tipo: 'compresores', nombreTipo: 'Compresores Centrífugos' },
  { tipo: 'tornillo', nombreTipo: 'Compresores de Tornillo (Emergencia y Decorado)' },
];
const INFORME_EQUIPOS_POR_TIPO = {
  compresores: ['CB1', 'CB2', 'CB3', 'CB4', 'CA1', 'CA2', 'CA3'],
  tornillo: ['COMPRESOR DE EMERGENCIA NX200', 'COMPRESOR EMERGENCIA IR160', 'COMPRESOR DECORADO NX55', 'COMPRESOR DECORADO NX18'],
};

/** Equipos que muestra el Plan de Mantenimiento de cada sede (Registro y
 *  Configuración), en grupos. Zipaquirá usa los tipos de los informes por
 *  horas. Zipaquirá 2 tiene sus compresores de baja y alta presión y sus
 *  bombas de vacío; los secadores no van. Las bombas llevan horas, pero no
 *  son compresores: no llevan la evaluación técnica del empalme
 *  (sinEvaluacionTecnica). Antioquia muestra los equipos de sus empresas
 *  (ver _pmGruposEquipos). Una sede sin lista propia muestra la de Zipaquirá. */
const PM_GRUPOS_POR_SEDE = {
  zipaquira2: [
    { nombre: 'Baja Presión', equipos: EQUIPOS_ZIPAQUIRA2['Baja Presión'] },
    { nombre: 'Alta Presión', equipos: EQUIPOS_ZIPAQUIRA2['Alta Presión'] },
    { nombre: 'Bombas de Vacío', equipos: EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'], sinEvaluacionTecnica: true },
  ],
  // Perú lleva horas de todos sus equipos (hoja "MTTO HRS" de su plan), con
  // los mismos grupos y códigos de su lista de equipos. Solo los compresores
  // llevarían la evaluación técnica de un empalme.
  // Se arma cada vez que se pide, para que entren los equipos agregados a la
  // operación (ver EQUIPOS AGREGADOS A LA OPERACIÓN).
  get peru() {
    return Object.entries(EQUIPOS_PERU).map(([nombre, items]) => ({
      nombre, equipos: items.map(i => i[0]), ...(nombre.startsWith('Compresores') ? {} : { sinEvaluacionTecnica: true }),
    }));
  },
};
function _pmGruposEquipos(sede) {
  // Antioquia: los equipos de sus empresas (la lista de Equipos de las
  // empresas), una sección por empresa. Sin lista cargada, ninguno: no la
  // de Zipaquirá, que no es de sus clientes.
  if (SEDES_CON_EMPRESAS.includes(sede)) return Object.entries(EQUIPOS_POR_SEDE[sede] || {}).map(([nombre, equipos]) => ({ nombre, equipos }));
  return PM_GRUPOS_POR_SEDE[sede] || INFORME_TIPOS_EQUIPO.map(t => ({ nombre: t.nombreTipo, equipos: INFORME_EQUIPOS_POR_TIPO[t.tipo] }));
}
/** Los compresores del Plan de la sede: los que llevan la evaluación
 *  técnica del empalme (sin las bombas de vacío). */
function _pmCompresores(sede) {
  return _pmGruposEquipos(sede).filter(g => !g.sinEvaluacionTecnica).flatMap(g => g.equipos);
}
/** Solo Zipaquirá genera órdenes automáticas por horas: es la única sede
 *  con Cronograma, que es de donde salen las horas. */
function _pmGeneraOrdenesAutomaticas(sede) {
  return sede === 'zipaquira';
}
/** Los 4 compresores de emergencia y decorado son de TORNILLO, no
 *  centrifugos como los 7 de alta y baja, asi que su mantenimiento es
 *  otro: no tiene sentido pedirles cojinetes, bomba auxiliar o limpieza
 *  aerodinamica. Su plan son cambios de filtros y de aceite, y sigue la
 *  misma logica anidada que el de los centrifugos — el semestral es el
 *  trimestral mas el separador, y el anual es el semestral mas el aceite—
 *  de modo que al cumplir una marca mayor la orden ya incluye lo menor.
 */
const INFORME_TRIMESTRAL_ACTIVIDADES_TORNILLO = [
  { actividad: 'Filtros de aire', descripcion: 'Cambio de filtros de aire.' },
  { actividad: 'Filtros de aceite', descripcion: 'Cambio de filtros de aceite.' },
];
const INFORME_SEMESTRAL_ACTIVIDADES_TORNILLO = [
  ...INFORME_TRIMESTRAL_ACTIVIDADES_TORNILLO,
  { actividad: 'Filtro separador', descripcion: 'Cambio de filtro separador.' },
];
const INFORME_ANUAL_ACTIVIDADES_TORNILLO = [
  ...INFORME_SEMESTRAL_ACTIVIDADES_TORNILLO,
  { actividad: 'Aceite', descripcion: 'Cambio de aceite.' },
];

// Checklist por tipo de equipo de cada informe. Cada tipo trae el suyo:
// los centrifugos siguen los formularios del cliente (8/10/21 tareas) y
// los de tornillo su propio plan de filtros y aceite (2/3/4).
const INFORME_TRIMESTRAL_ACTIVIDADES_POR_TIPO = {
  compresores: INFORME_TRIMESTRAL_ACTIVIDADES,
  tornillo: INFORME_TRIMESTRAL_ACTIVIDADES_TORNILLO,
};
const INFORME_SEMESTRAL_ACTIVIDADES_POR_TIPO = {
  compresores: INFORME_SEMESTRAL_ACTIVIDADES,
  tornillo: INFORME_SEMESTRAL_ACTIVIDADES_TORNILLO,
};
const INFORME_ANUAL_ACTIVIDADES_POR_TIPO = {
  compresores: INFORME_ANUAL_ACTIVIDADES,
  tornillo: INFORME_ANUAL_ACTIVIDADES_TORNILLO,
};


// Nombres de hojas
const SH = {
  ordenes:   'Ordenes',
  tareas:    'Tareas',
  repuestos: 'Repuestos',
  insumos:   'Insumos',
  servicios: 'Servicios',
  fotos:     'Fotos',
  novedades: 'Novedades',
  fotosNovedades: 'FotosNovedades',
  inventarioEquiposBase: 'InventarioEquiposBase',
  equiposEmpresas: 'EquiposEmpresas',
  equiposAgregados: 'EquiposAgregados',
  tecnicosOperacion: 'TecnicosOperacion',
  cambiosDeCodigo: 'CambiosDeCodigo',
  inventarioEquiposObs:  'InventarioEquiposObs',
  hvdEquipos: 'HVDEquipos',
  hvdRepuestos: 'HVDRepuestos',
  planesMantenimiento: 'PlanesMantenimiento',
  notificaciones: 'Notificaciones',
  horasEquipos: 'HorasEquipos',
  informeTrimestralEstado: 'InformeTrimestralEstado',
  informeSemestralEstado: 'InformeSemestralEstado',
  informeAnualEstado: 'InformeAnualEstado',
  operarios: 'Operarios',
  operariosPlanta: 'OperariosPlanta',
  recargasExtintores: 'RecargasExtintores',
  datosExtintores: 'DatosExtintores',
  insumosBotiquines: 'InsumosBotiquines',
  empalmeRecepcion: 'EmpalmeRecepcion',
  empalmeHallazgos: 'EmpalmeHallazgos',
  empalmeFotos: 'EmpalmeFotos',
  empalmeEvaluacion: 'EmpalmeEvaluacion',
  empalmeMantenimientos: 'EmpalmeMantenimientos',
  datosPlacaEquipos: 'DatosPlacaEquipos',
  alertas: 'Alertas',
  rachaNovedades: 'RachaNovedades',
  cronogramaRegistros: 'CronogramaRegistros',
  cronogramaFotos: 'CronogramaFotos',
  cronogramaAdicionales: 'CronogramaActividadesAdicionales',
  entregaTurno: 'EntregaTurno',
  entregaTurnoSala: 'EntregaTurnoSala',
  observacionesOperarios: 'ObservacionesOperarios',
  reporteCompresores: 'ReporteCompresores',
  reporteSecadores: 'ReporteSecadores',
  informeActividades: 'InformeActividades',
  camposReportes: 'CamposReportes',
  reporteDrycoolers: 'ReporteDrycoolers',
  reporteDecorado: 'ReporteDecorado',
  reporteEmergencia: 'ReporteEmergencia',
  reportePresionDrycooler: 'ReportePresionDrycooler',
  reporteMaquinasFormacion: 'ReporteMaquinasFormacion',
  inventarioHerramienta: 'InventarioHerramienta',
};
// Cada fila = una fecha en la que ocurrió (o se registró manualmente) una
// novedad, reiniciando desde ahí el conteo de "Días sin Novedades".
const RACHA_NOVEDADES_COLS = ['Fecha', 'RegistradoPor'];
// Cada fila = un evento de marcar/desmarcar una actividad del Cronograma en
// una fecha concreta — es un LOG (se agrega, nunca se sobrescribe); el
// estado "actual" de una actividad en una fecha es el de su fila más
// reciente (ver obtenerRegistrosCronogramaFecha()).
/* Catálogo de las variables de los reportes técnicos, publicado a una hoja
   para que el bot de WhatsApp pueda nombrarlas y saber su rango normal.
   Son unos 160 campos repartidos en 12 formularios, y el juego depende del
   equipo (los compresores de alta y los de baja miden cosas distintas
   aunque compartan hoja). Duplicarlo en el bot se habría desactualizado al
   primer cambio — de hecho hoy mismo se le agregaron campos al formulario
   de baja. Publicándolo, la definición sigue viviendo en un solo lugar. */
const CAMPOS_REPORTES_COLS = ['Hoja', 'ColumnaEquipo', 'Equipo', 'CodigoCorto', 'Orden', 'Grupo', 'Columna', 'Etiqueta', 'RangoNormal', 'Huella'];

const CRONOGRAMA_REGISTROS_COLS = ['Fecha', 'TurnoId', 'ActividadId', 'Realizado', 'RealizadoPor', 'FechaHora', 'HoraRealizada', 'Observacion', 'OperariosRealizaron', 'ActividadTexto', 'CondicionInsegura'];

const INVENTARIO_HERRAMIENTA_COLS = ['Fecha', 'Turno', 'RegistradoPor', 'FechaHora', 'Tipo', 'Completo', 'TotalFaltantes', 'HerramientaN', 'Herramienta', 'Medida', 'CantEsperada', 'CantEncontrada', 'Faltan', 'Problema'];

/* Catálogo de inventario de herramienta (128 ítems, 20 categorías), tomado del
   Excel del cliente. La cantidad es la esperada de cada herramienta. */
const INVENTARIO_HERRAMIENTA = [
  { cat: 'NEUMÁTICA Y PINTURA', items: [
    { n: 1, nombre: 'Pistola para pintura de gravedad', medida: '', marca: '', cant: 1 },
    { n: 2, nombre: 'Pistola para sopletear con tanque', medida: '900 ml – 90 PSI – 1/4"', marca: '', cant: 1 },
    { n: 3, nombre: 'Manómetro tipo lápiz para llantas', medida: '', marca: '', cant: 1 },
  ] },
  { cat: 'CORTE', items: [
    { n: 4, nombre: 'Segueta / arco de sierra', medida: '', marca: 'Total', cant: 1 },
    { n: 5, nombre: 'Cuchillo de cuchilla retráctil', medida: '', marca: '', cant: 1 },
    { n: 6, nombre: 'Bisturí', medida: '', marca: '', cant: 1 },
    { n: 7, nombre: 'Tijera cortalatas (de aviación)', medida: '', marca: '', cant: 1 },
    { n: 8, nombre: 'Tijera', medida: '', marca: '', cant: 1 },
    { n: 9, nombre: 'Alicate de corte (cortafrío)', medida: '', marca: '', cant: 1 },
    { n: 10, nombre: 'Cortatubo / doblador pequeño', medida: '', marca: '', cant: 1 },
    { n: 11, nombre: 'Lima', medida: '', marca: '', cant: 1 },
  ] },
  { cat: 'PINZAS Y ALICATES', items: [
    { n: 12, nombre: 'Pinza peladora / ponchadora de terminales', medida: '', marca: '', cant: 1 },
    { n: 13, nombre: 'Ponchadora de RJ45', medida: '', marca: '', cant: 1 },
    { n: 14, nombre: 'Alicate universal', medida: '', marca: '', cant: 1 },
    { n: 15, nombre: 'Pinza de presión (hombresolo)', medida: '', marca: '', cant: 1 },
    { n: 16, nombre: 'Remachadora', medida: '', marca: 'Stanley', cant: 1 },
  ] },
  { cat: 'DESTORNILLADORES', items: [
    { n: 17, nombre: 'Destornillador de estrella', medida: '', marca: '', cant: 5 },
    { n: 18, nombre: 'Destornillador de pala', medida: '', marca: '', cant: 2 },
    { n: 19, nombre: 'Juego de perilleros', medida: '', marca: '', cant: 1 },
  ] },
  { cat: 'LIMPIEZA Y MEDICIÓN', items: [
    { n: 20, nombre: 'Cepillo de alambre grande', medida: '', marca: '', cant: 1 },
    { n: 21, nombre: 'Cepillo de alambre pequeño', medida: '', marca: '', cant: 2 },
    { n: 22, nombre: 'Espátula', medida: '', marca: '', cant: 1 },
    { n: 23, nombre: 'Escuadra metálica', medida: '', marca: '', cant: 1 },
    { n: 24, nombre: 'Galga medidora de brocas (naranja)', medida: '', marca: '', cant: 1 },
    { n: 25, nombre: 'Flexómetro', medida: '', marca: '', cant: 1 },
    { n: 26, nombre: 'Nivel (rojo)', medida: '', marca: '', cant: 1 },
  ] },
  { cat: 'VARIOS', items: [
    { n: 27, nombre: 'Martillo', medida: '', marca: '', cant: 1 },
    { n: 28, nombre: 'Guía pasacables', medida: '', marca: 'Bauker', cant: 1 },
    { n: 29, nombre: 'Carrete de cordel amarillo', medida: '', marca: '', cant: 1 },
    { n: 30, nombre: 'Barra / varilla larga', medida: '', marca: '', cant: 1 },
    { n: 31, nombre: 'Rollo de cinta teflón', medida: '', marca: '', cant: 1 },
  ] },
  { cat: 'HERRAMIENTA ELÉCTRICA', items: [
    { n: 32, nombre: 'Taladro', medida: '', marca: 'Total', cant: 1 },
    { n: 33, nombre: 'Pulidora', medida: '', marca: 'DeWalt', cant: 1 },
    { n: 34, nombre: 'Mango auxiliar para taladro o pulidora', medida: '', marca: 'Total', cant: 2 },
    { n: 35, nombre: 'Cautín', medida: '', marca: '', cant: 2 },
  ] },
  { cat: 'SEGURIDAD', items: [
    { n: 36, nombre: 'Careta de esmerilar', medida: '', marca: '', cant: 2 },
  ] },
  { cat: 'ROSCADO', items: [
    { n: 37, nombre: 'Maneral porta machuelos', medida: '', marca: '', cant: 1 },
    { n: 38, nombre: 'Kit de tarraja', medida: '', marca: '', cant: 1 },
    { n: 39, nombre: 'Juego de machos extractores de tornillo', medida: '5 piezas', marca: '', cant: 1 },
  ] },
  { cat: 'LLAVES AJUSTABLES Y DE TUBO', items: [
    { n: 40, nombre: 'Llave expansiva', medida: '300 mm', marca: 'Stanley', cant: 1 },
    { n: 41, nombre: 'Llave expansiva', medida: '18" / 450 mm', marca: '', cant: 1 },
    { n: 42, nombre: 'Llave de tubo pequeña', medida: '', marca: '', cant: 1 },
    { n: 43, nombre: 'Llave de tubo (naranja)', medida: '14"', marca: '', cant: 1 },
    { n: 44, nombre: 'Llave de tubo (roja)', medida: '24"', marca: '', cant: 1 },
    { n: 45, nombre: 'Llave de correa para filtros (roja y verde)', medida: '', marca: '', cant: 2 },
  ] },
  { cat: 'LLAVES MIXTAS MILIMÉTRICAS', items: [
    { n: 46, nombre: 'Llave mixta', medida: '36 mm', marca: 'Stanley / SAIRE', cant: 1 },
    { n: 47, nombre: 'Llave mixta', medida: '30 mm', marca: 'SA', cant: 1 },
    { n: 48, nombre: 'Llave mixta', medida: '20 mm', marca: '', cant: 2 },
    { n: 49, nombre: 'Llave mixta', medida: '19 mm', marca: 'Chrome Vanadium (SAIRE)', cant: 1 },
    { n: 50, nombre: 'Llave mixta', medida: '18 mm', marca: 'Stanley', cant: 2 },
    { n: 51, nombre: 'Llave mixta', medida: '17 mm', marca: 'Stanley', cant: 2 },
    { n: 52, nombre: 'Llave mixta', medida: '15 mm', marca: 'Stanley', cant: 1 },
    { n: 53, nombre: 'Llave mixta', medida: '14 mm', marca: 'Stanley', cant: 2 },
    { n: 54, nombre: 'Llave mixta', medida: '13 mm', marca: 'Stanley', cant: 1 },
    { n: 55, nombre: 'Llave mixta', medida: '12 mm', marca: 'Stanley', cant: 3 },
    { n: 56, nombre: 'Llave mixta', medida: '11 mm', marca: 'Stanley', cant: 1 },
    { n: 57, nombre: 'Llave mixta', medida: '10 mm', marca: 'Stanley', cant: 1 },
    { n: 58, nombre: 'Llave mixta', medida: '8 mm', marca: 'Stanley', cant: 1 },
  ] },
  { cat: 'LLAVES MIXTAS EN PULGADAS', items: [
    { n: 59, nombre: 'Llave mixta', medida: '5/16"', marca: 'Stanley', cant: 1 },
    { n: 60, nombre: 'Llave mixta', medida: '3/8"', marca: 'Stanley', cant: 1 },
    { n: 61, nombre: 'Llave mixta', medida: '1/2"', marca: 'Stanley', cant: 1 },
    { n: 62, nombre: 'Llave mixta', medida: '9/16"', marca: 'Chrome Vanadium (SAIRE)', cant: 1 },
    { n: 63, nombre: 'Llave mixta', medida: '5/8"', marca: 'Stanley', cant: 3 },
    { n: 64, nombre: 'Llave mixta', medida: '11/16"', marca: 'Stanley', cant: 2 },
    { n: 65, nombre: 'Llave mixta', medida: '3/4"', marca: 'Stanley', cant: 1 },
    { n: 66, nombre: 'Llave mixta', medida: '7/8"', marca: 'Stanley', cant: 1 },
    { n: 67, nombre: 'Llave de boca doble', medida: '', marca: 'Hazet 450', cant: 1 },
  ] },
  { cat: 'LLAVES BRISTOL EN L', items: [
    { n: 68, nombre: 'Llave Bristol en L', medida: '7/64"', marca: '', cant: 1 },
    { n: 69, nombre: 'Llave Bristol en L', medida: '3 mm', marca: '', cant: 1 },
    { n: 70, nombre: 'Llave Bristol en L', medida: '1/8"', marca: '', cant: 1 },
    { n: 71, nombre: 'Llave Bristol en L', medida: '4 mm', marca: '', cant: 1 },
    { n: 72, nombre: 'Llave Bristol en L', medida: '5 mm', marca: '', cant: 1 },
    { n: 73, nombre: 'Llave Bristol en L', medida: '1/4"', marca: '', cant: 1 },
    { n: 74, nombre: 'Llave Bristol en L', medida: '8 mm', marca: '', cant: 2 },
    { n: 75, nombre: 'Llave Bristol en L', medida: '3/8"', marca: '', cant: 1 },
    { n: 76, nombre: 'Llave Bristol en L', medida: '10 mm', marca: '', cant: 2 },
    { n: 77, nombre: 'Llave Bristol en L', medida: '1/2"', marca: '', cant: 1 },
    { n: 78, nombre: 'Llave Bristol en L', medida: '3/4"', marca: '', cant: 1 },
  ] },
  { cat: 'LLAVES BRISTOL EN T', items: [
    { n: 79, nombre: 'Llave Bristol en T', medida: '0,13"', marca: '', cant: 3 },
  ] },
  { cat: 'RACHES Y ACCESORIOS', items: [
    { n: 80, nombre: 'Rache', medida: '', marca: '', cant: 2 },
    { n: 81, nombre: 'Extensión', medida: '', marca: '', cant: 2 },
  ] },
  { cat: 'COPAS EN PULGADAS', items: [
    { n: 82, nombre: 'Copa', medida: '1 5/16"', marca: '', cant: 1 },
    { n: 83, nombre: 'Copa', medida: '1 1/4"', marca: '', cant: 1 },
    { n: 84, nombre: 'Copa', medida: '15/16"', marca: '', cant: 1 },
    { n: 85, nombre: 'Copa', medida: '7/8"', marca: '', cant: 1 },
    { n: 86, nombre: 'Copa', medida: '3/4"', marca: '', cant: 1 },
    { n: 87, nombre: 'Copa', medida: '11/16"', marca: '', cant: 1 },
    { n: 88, nombre: 'Copa', medida: '5/8"', marca: '', cant: 1 },
    { n: 89, nombre: 'Copa', medida: '9/16"', marca: '', cant: 1 },
    { n: 90, nombre: 'Copa', medida: '1/2"', marca: '', cant: 1 },
    { n: 91, nombre: 'Copa', medida: '7/16"', marca: '', cant: 1 },
    { n: 92, nombre: 'Copa', medida: '3/8"', marca: '', cant: 1 },
    { n: 93, nombre: 'Copa larga', medida: '5/8"', marca: '', cant: 2 },
  ] },
  { cat: 'COPAS MILIMÉTRICAS', items: [
    { n: 94, nombre: 'Copa', medida: '37 mm', marca: '', cant: 1 },
    { n: 95, nombre: 'Copa', medida: '30 mm', marca: '', cant: 1 },
    { n: 96, nombre: 'Copa', medida: '24 mm', marca: '', cant: 1 },
    { n: 97, nombre: 'Copa', medida: '22 mm', marca: '', cant: 1 },
    { n: 98, nombre: 'Copa', medida: '20 mm', marca: '', cant: 1 },
    { n: 99, nombre: 'Copa', medida: '19 mm', marca: '', cant: 2 },
    { n: 100, nombre: 'Copa', medida: '17 mm', marca: '', cant: 3 },
    { n: 101, nombre: 'Copa', medida: '15 mm', marca: '', cant: 2 },
    { n: 102, nombre: 'Copa', medida: '14 mm', marca: '', cant: 2 },
    { n: 103, nombre: 'Copa', medida: '13 mm', marca: '', cant: 1 },
    { n: 104, nombre: 'Copa', medida: '12 mm', marca: '', cant: 2 },
    { n: 105, nombre: 'Copa', medida: '11 mm', marca: '', cant: 1 },
    { n: 106, nombre: 'Copa', medida: '10 mm', marca: '', cant: 1 },
  ] },
  { cat: 'COPAS BRISTOL', items: [
    { n: 107, nombre: 'Copa Bristol', medida: '14 mm', marca: '', cant: 1 },
    { n: 108, nombre: 'Copa Bristol', medida: '3/8"', marca: '', cant: 1 },
    { n: 109, nombre: 'Copa Bristol', medida: '5/16"', marca: '', cant: 1 },
    { n: 110, nombre: 'Copa Bristol', medida: '1/4"', marca: '', cant: 1 },
    { n: 111, nombre: 'Copa Bristol', medida: '7/32"', marca: '', cant: 1 },
    { n: 112, nombre: 'Copa Bristol', medida: '3/16"', marca: '', cant: 2 },
    { n: 113, nombre: 'Copa Bristol', medida: '5/32"', marca: '', cant: 1 },
    { n: 114, nombre: 'Copa Bristol', medida: '1/8"', marca: '', cant: 1 },
    { n: 115, nombre: 'Copa Bristol', medida: 'Sin medida', marca: '', cant: 1 },
  ] },
  { cat: 'COPAS DE RACHE PEQUEÑO', items: [
    { n: 116, nombre: 'Copa de rache pequeño', medida: '14 mm', marca: '', cant: 1 },
    { n: 117, nombre: 'Copa de rache pequeño', medida: '13 mm', marca: '', cant: 1 },
    { n: 118, nombre: 'Copa de rache pequeño', medida: '12 mm', marca: '', cant: 1 },
    { n: 119, nombre: 'Copa de rache pequeño', medida: '11 mm', marca: '', cant: 1 },
    { n: 120, nombre: 'Copa de rache pequeño', medida: '10 mm', marca: '', cant: 1 },
    { n: 121, nombre: 'Copa de rache pequeño', medida: '9 mm', marca: '', cant: 1 },
    { n: 122, nombre: 'Copa de rache pequeño', medida: '8 mm', marca: '', cant: 1 },
    { n: 123, nombre: 'Copa de rache pequeño', medida: '6 mm', marca: '', cant: 1 },
    { n: 124, nombre: 'Copa de rache pequeño', medida: '4 mm', marca: '', cant: 1 },
  ] },
  { cat: 'COPAS SIERRA', items: [
    { n: 125, nombre: 'Kit de copa sierra', medida: '', marca: '', cant: 1 },
    { n: 126, nombre: 'Copa sierra', medida: '2"', marca: '', cant: 1 },
    { n: 127, nombre: 'Copa sierra', medida: '51 mm', marca: '', cant: 1 },
    { n: 128, nombre: 'Copa sierra', medida: '32 mm', marca: '', cant: 1 },
  ] },
];
// Cada fila = una foto adjunta a una actividad del Cronograma en una fecha
// concreta. Igual que las fotos de órdenes, se sube al Apps Script de fotos
// de la sede (mismo Drive), y aquí solo se guarda la referencia.
const CRONOGRAMA_FOTOS_COLS = ['Fecha', 'TurnoId', 'ActividadId', 'DriveFileId', 'UrlVer', 'SubidoPor', 'FechaHora'];
// Actividades que el operario agrega a mano, además de las fijas del
// cronograma — se marcan/adjuntan fotos con las mismas funciones que las
// demás (su ActividadId es único y no colisiona con los ids fijos "zpq_...").
const CRONOGRAMA_ADICIONALES_COLS = ['Fecha', 'TurnoId', 'ActividadId', 'Descripcion', 'AgregadoPor', 'FechaHora'];
// Observaciones/llamados de atención por operario (solo Zipaquirá) — un LOG,
// nunca se sobrescribe; el conteo por operario (Amarillas/Rojas) se calcula
// sumando todas las filas de esa persona.
const OBSERVACIONES_OPERARIOS_COLS = ['Codigo', 'Fecha', 'Hora', 'Operario', 'Tipo', 'Observacion', 'RegistradoPor', 'FechaRegistro'];
// Dónde está cada extintor y cuándo le toca la recarga. Vence: 'AAAA-MM-DD',
// 'AAAA-MM' (como en su etiqueta) o 'En recarga'. Se guarda aquí y no en el código, que es público.
const DATOS_EXTINTORES_COLS = ['Equipo', 'Ubicacion', 'Vence', 'ActualizadoPor', 'FechaActualizacion'];
// Lo que hay en cada botiquín (Hoja de Vida), una fila por insumo.
const INSUMOS_BOTIQUINES_COLS = ['Equipo', '#', 'Insumo', 'Cantidad', 'Vence', 'ActualizadoPor', 'FechaActualizacion'];
// Una fila por cada recarga de un extintor de "Otros equipos" (Hoja de Vida).
const RECARGAS_EXTINTORES_COLS = ['Codigo', 'Equipo', 'FechaRecarga', 'Observacion', 'RegistradoPor', 'FechaRegistro'];
// Reporte de entrega de turno del operario (estado de la operación al
// terminar/entregar su turno) — una fila por entrega, nunca se sobrescribe;
// el "borrado" es lógico (Estado='Eliminada'), igual que en Novedades.
const ENTREGA_TURNO_COLS = [
  'Codigo', 'Fecha', 'TurnoId', 'TurnoNombre', 'EntregadoPor', 'RecibidoPor',
  'CA1', 'CA2', 'CA3', 'IndicadorAlta',
  'CB1', 'CB2', 'CB3', 'CB4', 'IndicadorBaja',
  'EmergenciaNX220', 'EmergenciaIR160', 'ObservacionEmergencias',
  'DecoradoNXV55', 'DecoradoNXV18',
  'PresionDryCooler', 'TemperaturaCA1', 'ConsumoAgua',
  'BypassPosicion', 'PresionesBypass',
  'NovedadesTurno', 'FechaRegistro', 'Estado',
  // Los 4 manómetros de bypass (antes era un solo campo "PresionesBypass" —
  // se deja esa columna vieja sin usar y se agregan estas 4 al final, sin
  // reordenar nada, para no romper entregas ya guardadas).
  'PresionBypassArribaIzq', 'PresionBypassArribaDer', 'PresionBypassAbajoIzq', 'PresionBypassAbajoDer',
];
// Lo que queda de un reporte con valores fuera de su rango normal, que el
// técnico revisó y confirmó: cuáles fueron (con su valor y su rango) y la
// observación de por qué. Van al final de la hoja: asegurarHoja agrega las
// columnas nuevas al final y las filas ya guardadas se quedan como están.
const COLS_FUERA_DE_RANGO = ['VariablesFueraRango', 'ObservacionFueraRango'];
// Reporte de seguimiento de compresores (Zipaquirá) — un formulario técnico
// completo por compresor/hora, calcado del formulario "Seguimiento
// compresores" ya usado en la operación. Una fila por reporte, nunca se
// sobrescribe; el "borrado" es lógico (Estado='Eliminada'), igual que
// Entrega de Turno y Novedades.
const REPORTE_COMPRESORES_COLS = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Compresor', 'EstadoHoraFecha',
  // Mediciones de Alta Presión (quedan vacías en filas de compresores de Baja):
  'AmperajeArrancador', 'VoltajeArrancador', 'FactorPotencia',
  'DPT', 'SPT', 'OPT', 'SAPT',
  'MAT', 'SMT', 'IMT', 'OMT',
  'IOT', 'IAT', 'ATT',
  'LVT', 'HVT',
  'ValvulaEntrada', 'ValvulaDescarga',
  'AireEntradaE1', 'AireSalidaE1', 'AireEntradaE2', 'AireSalidaE2', 'AireEntradaE3', 'AireSalidaE3',
  'AguaEntradaCooler1', 'AguaSalidaCooler1', 'AguaEntradaCooler2', 'AguaSalidaCooler2',
  'TempEntradaAgua', 'PresionEntradaAgua', 'TempSalidaAgua', 'PresionSalidaAgua',
  'TempDescarga', 'HorasUso',
  // Mediciones de Baja Presión (prefijo "B", quedan vacías en filas de Alta) —
  // panel de control distinto, ver REPORTE_COMPRESORES_CAMPOS_BAJA más abajo.
  'BPresionSistema', 'BPresionDescarga', 'BPDTFiltroAire', 'BCorrienteMotor',
  'BValvulaAlivio', 'BValvulaEntrada', 'BTempEntradaEtapa3', 'BTempDescarga',
  'BVibracionEtapa1', 'BVibracionEtapa2', 'BVibracionEtapa3',
  'BPresionAceite', 'BTempAceite',
  'BTempEstatorA', 'BTempEstatorB', 'BTempEstatorC',
  'BTempRodamientoLA', 'BTempRodamientoLNA',
  'BAireEntradaE1', 'BAireSalidaE1', 'BAireEntradaE2', 'BAireSalidaE2', 'BAireEntradaE3', 'BAireSalidaE3',
  'BAguaEntradaCooler1', 'BAguaSalidaCooler1', 'BAguaEntradaCooler2', 'BAguaSalidaCooler2', 'BAguaEntradaCooler3', 'BAguaSalidaCooler3',
  'BTempEntradaAgua', 'BPresionEntradaAgua', 'BTempSalidaAgua', 'BPresionSalidaAgua',
  'BTempDescargaAire', 'BHorasUso',
  // Arrancador de los compresores de Baja — se agregaron despues, por eso
  // van al final: asegurarHoja anade las columnas nuevas al final de la
  // hoja y las filas ya guardadas se quedan como estan.
  'BAmperajeArrancador', 'BVoltajeArrancador', 'BFactorPotencia',
  ...COLS_FUERA_DE_RANGO,
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
// Lista fija de técnicos del formulario original — "Otras" revela un campo
// de texto libre para escribir un nombre que no esté en la lista.
const TECNICOS_REPORTE_COMPRESORES = [
  'Daniel Alejandro Rodriguez Laverde', 'Diego Alejandro Triviño Arenales',
  'Eduar Andres Triviño Arenales', 'Jefry Alejandro Gomez Guerrero', 'Marco Antonio Guzman Rubiano',
  'Juan Pablo Arellano Núñez', 'Cristian Rozo',
  'Jhonny José Rojas Benítez', 'David Felipe Avila Algarra',
  'Cristofer Ardila', 'Carlos Peña', 'Jhonatan Jimenez', 'Daniel Alarcon', 'Yesid Ulloa',
];
const COMPRESORES_LISTA_REPORTE = [
  'Compresor de Alta Presión #1', 'Compresor de Alta Presión #2', 'Compresor de Alta Presión #3',
  'Compresor de Baja Presión #1', 'Compresor de Baja Presión #2', 'Compresor de Baja Presión #3', 'Compresor de Baja Presión #4',
];
// Los reportes técnicos de cada sede (las pestañas de "Reportes técnicos").
// Zipaquirá 2 lleva el de los compresores de su sala con su propio formato
// (REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2, el mismo para los 18; los 4 IR,
// el suyo: REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2_IR), sin franja horaria
// ni la pregunta de si la hora y la fecha del compresor están bien; y el de
// Máquinas de Formación. Sus secadores van en lecturas por formato
// (PESTANAS_FORMATOS_POR_SEDE, en formatos-equipos.js).
// campos: el formato del reporte de compresores, si la sede tiene uno propio
// ('peru', 'zipaquira2'); si no, los de Zipaquirá (de Alta o de Baja).
// camposOmitidos: ids de REPORTE_COMPRESORES_CAMPOS(_BAJA) que la sede no lleva.
const REPORTES_TECNICOS_POR_SEDE = {
  // cumplimiento: el Dashboard de Reportes muestra el cumplimiento de sus
  // reportes técnicos (por franja si la sede usa franjas; si no, por día) y
  // quién los hizo. cumplimientoFormacion: también el de Máquinas de Formación.
  // sinAtraso: el Dashboard los mide, pero la portada e Inicio no los dan por
  // atrasados (ver _reportesConAvance).
  zipaquira:  { pestanas: ['compresores', 'formacion', 'secadores', 'drycoolers', 'decorado', 'emergencia', 'presiondrycooler'], conHora: true, cumplimiento: true, cumplimientoFormacion: true },
  // medicionesOpcionales: el reporte se guarda aunque falten mediciones (lo
  // que sí se escriba tiene que ser un número).
  // Máquinas de Formación: con las máquinas de su sala (B1–B3, D0–D3).
  zipaquira2: { pestanas: ['compresores', 'formacion'], conHora: false, sinHoraFechaCompresor: true, medicionesOpcionales: true,
    campos: 'zipaquira2', cumplimiento: true, cumplimientoFormacion: true, sinAtraso: true },
  // Perú: el de sus 7 compresores, cada uno con las variables de su panel
  // (Hanwha o Centac), con sus propias
  // variables (REPORTE_COMPRESORES_CAMPOS_PERU), como Zipaquirá 2: a
  // cualquier hora y con las mediciones opcionales.
  // importarSharePoint: el admin puede agregar las lecturas de la lista de
  // SharePoint que se usaba antes (ver rcImportarSharePoint).
  // Los demás reportes técnicos son los formularios de Zipaquirá, también a
  // cualquier hora, con los equipos de Perú de cada grupo (gruposEquipos,
  // de EQUIPOS_PERU). Sus secadores son todos refrigerados: llevan las
  // variables del panel de los Friulair (secadoresRefrigerados). Máquinas
  // de Formación va sin lista fija de máquinas: se escribe.
  // Diciembre de 2026: secadores, drycoolers, decorado, emergencia y presión
  // de drycoolers pasaron a las lecturas con el formato de cada equipo
  // (PESTANAS_FORMATOS_POR_SEDE, en formatos-equipos.js), igual que sus
  // listas de SharePoint. Sus hojas de antes (ReporteSecadores…) se conservan.
  peru: { pestanas: ['compresores', 'formacion'],
    conHora: false, sinHoraFechaCompresor: true, medicionesOpcionales: true, campos: 'peru', importarSharePoint: true,
    gruposEquipos: {
      secadores: ['Secadores de Alta', 'Secadores de Baja', 'Secadores de Emergencia', 'Secadores de Decorado'],
      drycoolers: ['Drycoolers'], decorado: ['Compresores de Decorado'], emergencia: ['Compresores de Emergencia'],
    },
    secadoresRefrigerados: true, cumplimiento: true },
};
function _reportesTecnicosDe(sede) {
  return REPORTES_TECNICOS_POR_SEDE[sede] || { pestanas: [], conHora: true };
}

/** Los equipos de un reporte técnico (secadores, drycoolers, decorado,
 *  emergencia), por grupo: [código, modelo]. Una sede con gruposEquipos
 *  usa los de su lista de equipos; Zipaquirá, los de sus formularios. */
function _gruposEquiposReporte(tipo) {
  const grupos = _reportesTecnicosDe(operacionActual).gruposEquipos?.[tipo];
  if (grupos) {
    const equipos = EQUIPOS_POR_SEDE[operacionActual] || {};
    return grupos.map(g => ({ grupo: g, equipos: (equipos[g] || []).map(i => Array.isArray(i) ? i : [i, '']) }));
  }
  const zipaquira = { secadores: _secadoresReporteZipaquira(), drycoolers: DRYCOOLERS_LISTA_REPORTE,
    decorado: COMPRESORES_DECORADO_LISTA, emergencia: COMPRESORES_EMERGENCIA_LISTA }[tipo] || [];
  return [{ grupo: '', equipos: zipaquira.map(e => [e, '']) }];
}
/** Los secadores del reporte de Zipaquirá: los de su formulario y los que un
 *  admin agregó como secador (Equipos y técnicos de la operación). */
function _secadoresReporteZipaquira() {
  const agregados = _agregadosDeTipo(operacionActual, ['secadorAlta', 'secadorBaja']);
  return SECADORES_LISTA_REPORTE.concat(agregados.filter(c => !SECADORES_LISTA_REPORTE.includes(c)));
}
/** Las opciones del selector de equipo de un reporte técnico ("CD1 — FS
 *  Curtis NxV55A"; con grupos si son varios). Se guarda el código. */
function _opcionesEquiposReporte(tipo) {
  const grupos = _gruposEquiposReporte(tipo);
  const opcion = ([codigo, modelo]) => `<option value="${esc(codigo)}">${esc(modelo ? codigo + ' — ' + modelo : codigo)}</option>`;
  return '<option value="">Seleccionar...</option>' + grupos.map(g => grupos.length > 1 && g.grupo
    ? `<optgroup label="${esc(g.grupo)}">${g.equipos.map(opcion).join('')}</optgroup>`
    : g.equipos.map(opcion).join('')).join('');
}
/** Técnicos para elegir en un reporte técnico: en Zipaquirá, la lista de su
 *  formulario; en las demás sedes, los de la operación. En las dos, con los
 *  que un admin agregó y sin los que quitó (TÉCNICOS DE LA OPERACIÓN, en
 *  equipos.js). Alguien más se escribe en "Otras". */
function _llenarTecnicosReporte(prefijo, listaZipaquira, otrasEnZipaquira) {
  const sel = document.getElementById(prefijo + '_tecnico');
  if (!sel) return;
  const elegido = sel.value;
  const esZipaquira = operacionActual === 'zipaquira';
  const nombres = esZipaquira ? _tecnicosConAjustes('zipaquira', listaZipaquira) : tecnicosDeOperacion(operacionActual);
  sel.innerHTML = '<option value="">Seleccionar...</option>' + nombres.map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('')
    + (!esZipaquira || otrasEnZipaquira ? '<option value="Otras">Otras</option>' : '');
  sel.value = elegido;
  if (sel.value !== elegido) sel.value = '';
}
/** El técnico de un formulario sin columna TecnicoOtro (Secadores, Presión
 *  Drycooler): si eligió "Otras", el nombre que escribió. */
function _tecnicoElegidoReporte(prefijo) {
  const t = document.getElementById(prefijo + '_tecnico').value;
  return t === 'Otras' ? _normalizarNombreOperario(document.getElementById(prefijo + '_tecnicoOtro')?.value) : t;
}
/** ¿Los reportes técnicos de la sede van por franja horaria? */
function _conHoraReporte() { return !!_reportesTecnicosDe(operacionActual).conHora; }
/** Sin franjas (Zipaquirá 2, Perú) no se pide la hora y la fecha se escoge,
 *  hasta hoy; con franjas, la fecha la pone la hora elegida. */
function _prepararHoraFechaReporte(prefijo) {
  const conHora = _conHoraReporte();
  const horaEl = document.getElementById(prefijo + '_hora');
  if (horaEl) horaEl.closest('.field').style.display = conHora ? '' : 'none';
  const fechaEl = document.getElementById(prefijo + '_fecha');
  if (fechaEl) {
    fechaEl.readOnly = conHora;
    fechaEl.max = conHora ? '' : _isoLocal(new Date());
    fechaEl.title = conHora ? 'La fecha la pone la hora del reporte que elijas' : '';
  }
}
/** La fecha y la hora con que se guarda un reporte, o { error }: con
 *  franjas, la ventana de la franja manda y la fecha es la de su día; sin
 *  franjas, la fecha escogida (no futura) y sin hora. */
function _horaFechaParaGuardar(prefijo, hora, fecha) {
  if (_conHoraReporte()) {
    const fuera = _motivoReporteFueraDeVentana(hora);
    if (fuera) return { error: fuera };
    const f = _fechaDeFranjaReporte(hora);
    document.getElementById(prefijo + '_fecha').value = f;
    return { fecha: f, hora };
  }
  if (fecha > _isoLocal(new Date())) return { error: 'La fecha del reporte no puede ser posterior a hoy.' };
  return { fecha, hora: '' };
}
/** Los compresores del reporte de la sede, por grupo (sin grupo en
 *  Zipaquirá, donde el nombre ya dice si es de Alta o de Baja). */
function _gruposCompresoresReporte(sede) {
  // Perú: sus 7 compresores. Los Hanwha (CA1, CA2, CB3 y CB4) y los Centac
  // (CA3, CB1 y CB2) tienen paneles distintos y cada uno lleva sus variables
  // (ver _camposReporteCompresor).
  const codigos = grupo => EQUIPOS_PERU[grupo].map(e => e[0]);
  if (sede === 'peru') return [
    { grupo: 'Alta Presión', equipos: codigos('Compresores de Alta') },
    { grupo: 'Baja Presión', equipos: codigos('Compresores de Baja') },
  ];
  if (sede === 'zipaquira2') return [
    { grupo: 'Baja Presión', equipos: EQUIPOS_ZIPAQUIRA2['Baja Presión'] },
    { grupo: 'Alta Presión', equipos: EQUIPOS_ZIPAQUIRA2['Alta Presión'] },
  ];
  // Zipaquirá: los de su formulario y los que un admin agregó como
  // compresor de Alta o de Baja (Equipos y técnicos de la operación).
  const agregados = _agregadosDeTipo(sede, ['alta', 'baja']).filter(c => !COMPRESORES_LISTA_REPORTE.includes(c));
  return [{ grupo: '', equipos: COMPRESORES_LISTA_REPORTE.concat(agregados) }];
}

// ── Entrega de turno de la sala (Zipaquirá 2) ──
// Al entregar el turno se deja el estado de cada equipo de la sala, todo
// elegido de listas y con los equipos de la sede (EQUIPOS_ZIPAQUIRA2).
// Zipaquirá 1 tiene su propia entrega (ENTREGA_TURNO_CAMPOS), con otros equipos.
// Subestaciones por las que puede estar un compresor (las del archivo de compresores de la sala).
const SUBESTACIONES_ZIPAQUIRA2 = ['SUB 1', 'SUB 2', 'SUB 3', 'SUB 4A', 'SUB 4B', 'SUB 5', 'SUB 6', 'SUB 7', 'SUB 8', 'SUB 9',
  'Diésel', 'Térmica', '115 kV', '34,5 kV', 'Trafo Y', 'Trafo Z'];
const ESTADOS_COMPRESOR_TURNO  = ['Operando', 'Respaldo', 'Fuera de servicio'];
const ESTADOS_BOMBA_AGUA_TURNO = ['Habilitada', 'No habilitada', 'Fuera de servicio'];
const ESTADOS_EQUIPO_TURNO     = ['En funcionamiento', 'Detenido', 'Fuera de servicio'];
// Las bombas de agua de cada línea de la sala (la roja son las Worthington).
// Cambiarlas es editar esta lista: las entregas ya guardadas conservan sus
// columnas y una bomba nueva agrega la suya al final.
const BOMBAS_AGUA_ZIPAQUIRA2 = {
  'Línea verde': ['Bomba 1', 'Bomba 2', 'Bomba 3'],
  'Línea roja':  ['Bomba Worthington 8', 'Bomba Worthington 9', 'Bomba Worthington 10', 'Bomba Worthington 11'],
};
const TURNOS_ENTREGA_SALA = [
  { id: 'manana', nombre: 'Mañana', horaInicio: '6:00',  horaFin: '14:00' },
  { id: 'tarde',  nombre: 'Tarde',  horaInicio: '14:00', horaFin: '22:00' },
  { id: 'noche',  nombre: 'Noche',  horaInicio: '22:00', horaFin: '6:00' },
];

function _entregaSalaDisponible(sede) { return sede === 'zipaquira2'; }

// Sedes con Observaciones (llamados de atención a los operarios de planta)
// y Condiciones Inseguras en Reportes. No dependen de los equipos de la
// sede: cada una tiene sus operarios (OperariosPlanta) y sus registros.
const SEDES_OBSERVACIONES_TURNO = ['zipaquira', 'peru'];

/** El turno de ahora y la fecha en que empezó: de medianoche a las 6 a.m.
 *  sigue el turno de noche del día anterior. */
function _turnoEntregaSalaAhora(ahora = new Date()) {
  const h = ahora.getHours();
  const turno = (h >= 22 || h < 6) ? TURNOS_ENTREGA_SALA[2] : h >= 14 ? TURNOS_ENTREGA_SALA[1] : TURNOS_ENTREGA_SALA[0];
  const inicio = new Date(ahora);
  if (h < 6) inicio.setDate(inicio.getDate() - 1);
  return { turno, fecha: _isoLocal(inicio) };
}

// La entrega la hace quien TERMINA el turno, y casi siempre justo en el
// cambio: durante este rato después del cambio se propone el turno que acaba
// de terminar. Pasado ese rato ese turno se cierra (si no se entregó, no se
// pide completarlo) y se propone el turno en curso.
const ENTREGA_SALA_MINUTOS_PARA_ENTREGAR = 120;

/** El turno anterior (paso -1) o el siguiente (+1), con su fecha. */
function _turnoEntregaSalaVecino(fecha, idTurno, paso) {
  let i = TURNOS_ENTREGA_SALA.findIndex(t => t.id === idTurno) + paso;
  const d = new Date(fecha + 'T12:00:00');
  if (i < 0) { i = TURNOS_ENTREGA_SALA.length - 1; d.setDate(d.getDate() - 1); }
  if (i >= TURNOS_ENTREGA_SALA.length) { i = 0; d.setDate(d.getDate() + 1); }
  return { turno: TURNOS_ENTREGA_SALA[i], fecha: _isoLocal(d) };
}

/** El turno que se propone entregar ahora: el que acaba de terminar (hasta
 *  ENTREGA_SALA_MINUTOS_PARA_ENTREGAR después del cambio) o el que está en
 *  curso. Si ese ya tiene su entrega, el que sigue: lo que se entregó, se
 *  entregó, y la pantalla queda lista para el próximo. */
function _turnoEntregaSalaPropuesto(ahora = new Date(), entregas = allEntregasSala) {
  const actual = _turnoEntregaSalaAhora(ahora);
  const inicio = Number(actual.turno.horaInicio.split(':')[0]);
  const minutosDesdeElCambio = ((ahora.getHours() - inicio + 24) % 24) * 60 + ahora.getMinutes();
  const candidatos = [];
  if (minutosDesdeElCambio < ENTREGA_SALA_MINUTOS_PARA_ENTREGAR) candidatos.push(_turnoEntregaSalaVecino(actual.fecha, actual.turno.id, -1));
  candidatos.push(actual, _turnoEntregaSalaVecino(actual.fecha, actual.turno.id, +1));
  const hoy = _isoLocal(ahora);
  const entregado = c => (entregas || []).some(r => r.Fecha === c.fecha && r.TurnoId === c.turno.id);
  return candidatos.find(c => c.fecha <= hoy && !entregado(c)) || actual;
}

/** Las secciones del formulario, en el orden de la entrega. Cada ítem es un
 *  desplegable: `col` es su columna en la hoja; los compresores llevan además
 *  la subestación (`colSub`). */
function _seccionesEntregaSala(sede) {
  if (!_entregaSalaDisponible(sede)) return [];
  const eq = EQUIPOS_ZIPAQUIRA2;
  const compresores = (titulo, lista) => ({ titulo, tipo: 'compresor', estados: ESTADOS_COMPRESOR_TURNO,
    items: lista.map(e => ({ nombre: e, etiqueta: e, col: e + ' · Estado', colSub: e + ' · Subestación' })) });
  const conEstado = (titulo, lista, estados, linea) => ({ titulo, tipo: 'estado', estados,
    items: lista.map(e => ({ nombre: e, etiqueta: linea ? `${e} (${linea.toLowerCase()})` : e, col: linea ? linea + ' · ' + e : e })) });
  return [
    compresores('Compresores de Baja Presión', eq['Baja Presión']),
    compresores('Compresores de Alta Presión', eq['Alta Presión']),
    ...Object.entries(BOMBAS_AGUA_ZIPAQUIRA2).map(([linea, bombas]) =>
      conEstado('Bombas de agua · ' + linea, bombas, ESTADOS_BOMBA_AGUA_TURNO, linea)),
    // Las temperaturas se escriben (°C): son las únicas que no van en lista.
    { titulo: 'Temperaturas', tipo: 'temperatura', items: [
      { nombre: 'Temperatura de sala', etiqueta: 'Temperatura de sala', col: 'TemperaturaSala' },
      { nombre: 'Temperatura ambiente', etiqueta: 'Temperatura ambiente', col: 'TemperaturaAmbiente' },
    ] },
    conEstado('Bombas de vacío', eq['Bombas de Vacío'], ESTADOS_EQUIPO_TURNO),
    conEstado('Secadores de Alta Presión', eq['Alta Presión Secadores'], ESTADOS_EQUIPO_TURNO),
    conEstado('Secadores de Baja Presión', eq['Baja Presión Secadores'], ESTADOS_EQUIPO_TURNO),
  ];
}

/** Columnas de la hoja: una por cada desplegable, legibles en la propia hoja
 *  ("JOY 2 · Estado", "Línea verde · Bomba 1"...). Un equipo nuevo en la lista
 *  agrega su columna al final la próxima vez que se abre. */
function _columnasEntregaSala(sede) {
  const cols = ['Codigo', 'Fecha', 'TurnoId', 'TurnoNombre', 'EntregadoPor', 'RecibidoPor'];
  _seccionesEntregaSala(sede).forEach(s => s.items.forEach(it => { cols.push(it.col); if (it.colSub) cols.push(it.colSub); }));
  return cols.concat(['Novedades', 'RegistradoPor', 'FechaRegistro', 'Estado']);
}

const HORAS_REPORTE_COMPRESOR =['6:00 a.m.', '10:00 a.m.', '2:00 p.m.', '6:00 p.m.', '10:00 p.m.', '2:00 a.m.'];
// Los 34 campos numéricos del formulario, agrupados igual que el original.
// "hint" es el rango normal de la variable (diciembre de 2026: los de la
// tabla "Datos para reportes" de la operación). Un valor fuera de rango no
// se bloquea ("se debe colocar tal cual como lo arroja el sistema"), pero
// casi siempre es un número mal digitado: al guardar se pide revisarlo y, si
// de verdad es así, una observación de por qué (ver
// _revisarFueraDeRangoReporte). Las gráficas de Variables lo marcan en rojo.
const REPORTE_COMPRESORES_CAMPOS = [
  { grupo: 'Arrancador (Benshaw)', id: 'amperajeArrancador', label: 'Consumo amperaje [Amps]', col: 'AmperajeArrancador', hint: 'Normal: 170–220' },
  { grupo: 'Arrancador (Benshaw)', id: 'voltajeArrancador', label: 'Consumo voltaje [V]', col: 'VoltajeArrancador', hint: 'Normal: 2150–2450' },
  { grupo: 'Arrancador (Benshaw)', id: 'factorPotencia', label: 'Factor de potencia', col: 'FactorPotencia', hint: 'Normal: 0.93–0.99' },
  { grupo: 'Presiones', id: 'dpt', label: 'DPT: Presión de descarga de aire [PSI]', col: 'DPT', hint: 'Normal: 75–85' },
  { grupo: 'Presiones', id: 'spt', label: 'SPT: Presión de aire del sistema [PSI]', col: 'SPT', hint: 'Normal: 75–85' },
  { grupo: 'Presiones', id: 'opt', label: 'OPT: Presión de entrada de aceite [PSI]', col: 'OPT', hint: 'Normal: 20–30' },
  { grupo: 'Presiones', id: 'sapt', label: 'SAPT: Presión de aire de sellos [PSI]', col: 'SAPT', hint: 'Normal: 7–14' },
  { grupo: 'Motor', id: 'mat', label: 'MAT: Amperaje motor [Amps]', col: 'MAT', hint: 'Normal: 170–220' },
  { grupo: 'Motor', id: 'smt', label: 'SMT: Temperatura estator de motor [°C]', col: 'SMT', hint: 'Normal: 70–110' },
  { grupo: 'Motor', id: 'imt', label: 'IMT: Temperatura cojinete lado acople [°C]', col: 'IMT', hint: 'Normal: 50–80' },
  { grupo: 'Motor', id: 'omt', label: 'OMT: Temperatura cojinete lado libre [°C]', col: 'OMT', hint: 'Normal: 50–80' },
  { grupo: 'Temperaturas de aceite y aire', id: 'iot', label: 'IOT: Temperatura de entrada de aceite [°C]', col: 'IOT', hint: 'Normal: 40–60' },
  { grupo: 'Temperaturas de aceite y aire', id: 'iat', label: 'IAT: Temperatura de aire de última etapa [°C]', col: 'IAT', hint: 'Normal: 40–60' },
  { grupo: 'Temperaturas de aceite y aire', id: 'att', label: 'ATT: Temperatura de aire de entrada [°C]', col: 'ATT', hint: 'Normal: 15–35' },
  { grupo: 'Vibración', id: 'lvt', label: 'LVT: Vibración de rotor de baja [Mil]', col: 'LVT', hint: 'Normal: 0–0.4' },
  { grupo: 'Vibración', id: 'hvt', label: 'HVT: Vibración de rotor de alta [Mil]', col: 'HVT', hint: 'Normal: 0–0.4' },
  { grupo: 'Válvulas', id: 'valvulaEntrada', label: 'Posición válvula entrada [%]', col: 'ValvulaEntrada', hint: 'Normal: 20–80' },
  { grupo: 'Válvulas', id: 'valvulaDescarga', label: 'Posición válvula descarga [%]', col: 'ValvulaDescarga', hint: 'Normal: 0–100' },
  { grupo: 'Aire por etapas (pirómetro)', id: 'aireEntradaE1', label: 'Temperatura de entrada [°C] - Etapa 1', col: 'AireEntradaE1', hint: 'Normal: 10–40' },
  { grupo: 'Aire por etapas (pirómetro)', id: 'aireSalidaE1', label: 'Temperatura de salida [°C] - Etapa 1', col: 'AireSalidaE1', hint: 'Normal: 100–160' },
  { grupo: 'Aire por etapas (pirómetro)', id: 'aireEntradaE2', label: 'Temperatura de entrada [°C] - Etapa 2', col: 'AireEntradaE2', hint: 'Normal: 30–60' },
  { grupo: 'Aire por etapas (pirómetro)', id: 'aireSalidaE2', label: 'Temperatura de salida [°C] - Etapa 2', col: 'AireSalidaE2', hint: 'Normal: 100–160' },
  { grupo: 'Aire por etapas (pirómetro)', id: 'aireEntradaE3', label: 'Temperatura de entrada [°C] - Etapa 3', col: 'AireEntradaE3', hint: 'Normal: 30–80' },
  { grupo: 'Aire por etapas (pirómetro)', id: 'aireSalidaE3', label: 'Temperatura de salida [°C] - Etapa 3', col: 'AireSalidaE3', hint: 'Normal: 90–120' },
  { grupo: 'Agua por coolers (pirómetro)', id: 'aguaEntradaCooler1', label: 'Temperatura de entrada [°C] - Cooler 1', col: 'AguaEntradaCooler1', hint: 'Normal: 30–60' },
  { grupo: 'Agua por coolers (pirómetro)', id: 'aguaSalidaCooler1', label: 'Temperatura de salida [°C] - Cooler 1', col: 'AguaSalidaCooler1', hint: 'Normal: 30–60' },
  { grupo: 'Agua por coolers (pirómetro)', id: 'aguaEntradaCooler2', label: 'Temperatura de entrada [°C] - Cooler 2', col: 'AguaEntradaCooler2', hint: 'Normal: 40–70' },
  { grupo: 'Agua por coolers (pirómetro)', id: 'aguaSalidaCooler2', label: 'Temperatura de salida [°C] - Cooler 2', col: 'AguaSalidaCooler2', hint: 'Normal: 40–70' },
  { grupo: 'Agua general', id: 'tempEntradaAgua', label: 'Temperatura entrada agua [°C]', col: 'TempEntradaAgua', hint: 'Normal: 20–50' },
  { grupo: 'Agua general', id: 'presionEntradaAgua', label: 'Presión entrada agua [PSI]', col: 'PresionEntradaAgua', hint: 'Normal: 50–60' },
  { grupo: 'Agua general', id: 'tempSalidaAgua', label: 'Temperatura salida agua [°C]', col: 'TempSalidaAgua', hint: 'Normal: 30–60' },
  { grupo: 'Agua general', id: 'presionSalidaAgua', label: 'Presión salida agua [PSI]', col: 'PresionSalidaAgua', hint: 'Normal: 40–50' },
  { grupo: 'Descarga y uso', id: 'tempDescarga', label: 'Temperatura de descarga [°C]', col: 'TempDescarga', hint: 'Normal: 80–120' },
  { grupo: 'Descarga y uso', id: 'horasUso', label: 'Horas de uso del equipo', col: 'HorasUso', hint: 'Número entero' },
];

// Los compresores de Baja Presión tienen un panel de control distinto, con
// mediciones que no tienen nada que ver con las de Alta (motor Maestro, 3
// puntos de vibración/temperatura de estator, rodamientos L/A y L/NA, 3
// water coolers). Van en la MISMA hoja/fila que los de Alta (una sola hoja
// de Excel, como la del usuario) — por eso sus columnas llevan el prefijo
// "B" (evita chocar con columnas de Alta que comparten nombre pero miden
// algo distinto, p. ej. ValvulaEntrada en % vs. en mS) y en cada fila solo
// se llenan las columnas del tipo de compresor que se seleccionó; las del
// otro tipo quedan vacías.
const REPORTE_COMPRESORES_CAMPOS_BAJA = [
  // Mismas tres medidas del arrancador que se toman en los de Alta. Los
  // rangos de Baja son los suyos (de la misma tabla de la operación), no una
  // copia de los de Alta. El de la PDT del filtro es negativo (vacío).
  { grupo: 'Arrancador (Baja Presión)', id: 'amperajeArrancadorBaja', label: 'Consumo amperaje [Amps]', col: 'BAmperajeArrancador', hint: 'Normal: 170–220' },
  { grupo: 'Arrancador (Baja Presión)', id: 'voltajeArrancadorBaja', label: 'Consumo voltaje [V]', col: 'BVoltajeArrancador', hint: 'Normal: 2150–2450' },
  { grupo: 'Arrancador (Baja Presión)', id: 'factorPotenciaBaja', label: 'Factor de potencia', col: 'BFactorPotencia', hint: 'Normal: 0.9–0.99' },
  { grupo: 'Sistema (Baja Presión)', id: 'presionSistema', label: 'Presión del sistema [PSI]', col: 'BPresionSistema', hint: 'Normal: 48–55' },
  { grupo: 'Sistema (Baja Presión)', id: 'presionDescargaBaja', label: 'Presión de descarga [PSI]', col: 'BPresionDescarga', hint: 'Normal: 48–55' },
  { grupo: 'Sistema (Baja Presión)', id: 'pdtFiltroAire', label: 'PDT: Presión de filtro de aire [inH2O]', col: 'BPDTFiltroAire', hint: 'Normal: -10 a -5' },
  { grupo: 'Sistema (Baja Presión)', id: 'corrienteMotor', label: 'Corriente del motor (control Maestro) [Amps]', col: 'BCorrienteMotor', hint: 'Normal: 170–220' },
  { grupo: 'Sistema (Baja Presión)', id: 'valvulaAlivio', label: 'Posición válvula de alivio [%]', col: 'BValvulaAlivio', hint: 'Normal: 0–100' },
  { grupo: 'Sistema (Baja Presión)', id: 'valvulaEntradaBaja', label: 'Posición válvula entrada [mS]', col: 'BValvulaEntrada', hint: 'Normal: 0–100' },
  { grupo: 'Sistema (Baja Presión)', id: 'tempEntradaEtapa3', label: 'Temperatura de entrada etapa 3 [°C]', col: 'BTempEntradaEtapa3', hint: 'Normal: 30–55' },
  { grupo: 'Sistema (Baja Presión)', id: 'tempDescargaBaja', label: 'Temperatura de descarga [°C]', col: 'BTempDescarga', hint: 'Normal: 45–55' },
  { grupo: 'Vibración (Baja Presión)', id: 'vibracionEtapa1', label: 'Vibración etapa 1 [Mil]', col: 'BVibracionEtapa1', hint: 'Normal: 0–0.5' },
  { grupo: 'Vibración (Baja Presión)', id: 'vibracionEtapa2', label: 'Vibración etapa 2 [Mil]', col: 'BVibracionEtapa2', hint: 'Normal: 0–0.5' },
  { grupo: 'Vibración (Baja Presión)', id: 'vibracionEtapa3', label: 'Vibración etapa 3 [Mil]', col: 'BVibracionEtapa3', hint: 'Normal: 0–0.5' },
  { grupo: 'Aceite (Baja Presión)', id: 'presionAceite', label: 'Presión de aceite [PSI]', col: 'BPresionAceite', hint: 'Normal: 20–25' },
  { grupo: 'Aceite (Baja Presión)', id: 'tempAceite', label: 'Temperatura de aceite [°C]', col: 'BTempAceite', hint: 'Normal: 45–60' },
  { grupo: 'Motor (Baja Presión)', id: 'tempEstatorA', label: 'Temperatura estator de motor A [°C]', col: 'BTempEstatorA', hint: 'Normal: 60–100' },
  { grupo: 'Motor (Baja Presión)', id: 'tempEstatorB', label: 'Temperatura estator de motor B [°C]', col: 'BTempEstatorB', hint: 'Normal: 60–100' },
  { grupo: 'Motor (Baja Presión)', id: 'tempEstatorC', label: 'Temperatura estator de motor C [°C]', col: 'BTempEstatorC', hint: 'Normal: 60–100' },
  { grupo: 'Motor (Baja Presión)', id: 'tempRodamientoLA', label: 'Temperatura rodamiento L/A motor [°C]', col: 'BTempRodamientoLA', hint: 'Normal: 50–80' },
  { grupo: 'Motor (Baja Presión)', id: 'tempRodamientoLNA', label: 'Temperatura rodamiento L/NA [°C]', col: 'BTempRodamientoLNA', hint: 'Normal: 50–80' },
  { grupo: 'Aire por etapas (Baja Presión)', id: 'aireEntradaE1Baja', label: 'Temperatura de entrada [°C] - Etapa 1', col: 'BAireEntradaE1', hint: 'Normal: 15–40' },
  { grupo: 'Aire por etapas (Baja Presión)', id: 'aireSalidaE1Baja', label: 'Temperatura de salida [°C] - Etapa 1', col: 'BAireSalidaE1', hint: 'Normal: 110–150' },
  { grupo: 'Aire por etapas (Baja Presión)', id: 'aireEntradaE2Baja', label: 'Temperatura de entrada [°C] - Etapa 2', col: 'BAireEntradaE2', hint: 'Normal: 40–65' },
  { grupo: 'Aire por etapas (Baja Presión)', id: 'aireSalidaE2Baja', label: 'Temperatura de salida [°C] - Etapa 2', col: 'BAireSalidaE2', hint: 'Normal: 90–130' },
  { grupo: 'Aire por etapas (Baja Presión)', id: 'aireEntradaE3Baja', label: 'Temperatura de entrada [°C] - Etapa 3', col: 'BAireEntradaE3', hint: 'Normal: 40–65' },
  { grupo: 'Aire por etapas (Baja Presión)', id: 'aireSalidaE3Baja', label: 'Temperatura de salida [°C] - Etapa 3', col: 'BAireSalidaE3', hint: 'Normal: 90–140' },
  { grupo: 'Agua por coolers (Baja Presión)', id: 'aguaEntradaCooler1Baja', label: 'Temperatura de entrada [°C] - Cooler 1', col: 'BAguaEntradaCooler1', hint: 'Normal: 25–45' },
  { grupo: 'Agua por coolers (Baja Presión)', id: 'aguaSalidaCooler1Baja', label: 'Temperatura de salida [°C] - Cooler 1', col: 'BAguaSalidaCooler1', hint: 'Normal: 30–60' },
  { grupo: 'Agua por coolers (Baja Presión)', id: 'aguaEntradaCooler2Baja', label: 'Temperatura de entrada [°C] - Cooler 2', col: 'BAguaEntradaCooler2', hint: 'Normal: 30–60' },
  { grupo: 'Agua por coolers (Baja Presión)', id: 'aguaSalidaCooler2Baja', label: 'Temperatura de salida [°C] - Cooler 2', col: 'BAguaSalidaCooler2', hint: 'Normal: 30–60' },
  { grupo: 'Agua por coolers (Baja Presión)', id: 'aguaEntradaCooler3', label: 'Temperatura de entrada [°C] - Cooler 3', col: 'BAguaEntradaCooler3', hint: 'Normal: 30–60' },
  { grupo: 'Agua por coolers (Baja Presión)', id: 'aguaSalidaCooler3', label: 'Temperatura de salida [°C] - Cooler 3', col: 'BAguaSalidaCooler3', hint: 'Normal: 30–60' },
  { grupo: 'Agua general (Baja Presión)', id: 'tempEntradaAguaBaja', label: 'Temperatura entrada agua [°C]', col: 'BTempEntradaAgua', hint: 'Normal: 30–40' },
  { grupo: 'Agua general (Baja Presión)', id: 'presionEntradaAguaBaja', label: 'Presión entrada agua [PSI]', col: 'BPresionEntradaAgua', hint: 'Normal: 40–60' },
  { grupo: 'Agua general (Baja Presión)', id: 'tempSalidaAguaBaja', label: 'Temperatura salida agua [°C]', col: 'BTempSalidaAgua', hint: 'Normal: 40–60' },
  { grupo: 'Agua general (Baja Presión)', id: 'presionSalidaAguaBaja', label: 'Presión salida agua [PSI]', col: 'BPresionSalidaAgua', hint: 'Normal: 40–55' },
  { grupo: 'Descarga y uso (Baja Presión)', id: 'tempDescargaAire', label: 'Temperatura descarga aire [°C]', col: 'BTempDescargaAire', hint: 'Normal: 45–60' },
  { grupo: 'Descarga y uso (Baja Presión)', id: 'horasUsoBaja', label: 'Horas de uso del equipo', col: 'BHorasUso', hint: 'Número entero' },
];

// Un compresor que trabaja para el otro grupo mide algunas variables con el
// rango de ese grupo. Diciembre de 2026: el CB1 (Compresor de Baja Presión
// #1) está para Alta, así que su presión del sistema y su presión de
// descarga van con el rango de Alta (el de la SPT y la DPT), no con el de
// Baja. Columna del compresor → la columna de Alta de donde sale el rango.
// Cuando vuelva a Baja, se quita de aquí.
const RANGOS_DE_OTRO_GRUPO_COMPRESOR = {
  'Compresor de Baja Presión #1': {
    nota: 'El CB1 está trabajando para Alta: rango de Alta.',
    columnas: { BPresionSistema: 'SPT', BPresionDescarga: 'DPT' },
  },
};
/** Los campos del compresor con los rangos que le tocan (Zipaquirá). */
function _conRangosDelCompresor(campos, compresor) {
  const otro = RANGOS_DE_OTRO_GRUPO_COMPRESOR[compresor];
  if (!otro) return campos;
  return campos.map(c => {
    const deAlta = otro.columnas[c.col] && REPORTE_COMPRESORES_CAMPOS.find(x => x.col === otro.columnas[c.col]);
    return deAlta ? { ...c, hint: deAlta.hint, ayuda: otro.nota } : c;
  });
}

// Perú: los compresores Hanwha de alta y de baja tienen el mismo panel, así
// que llevan las mismas variables. Salen de la lista de lecturas que ya se
// usaba en la operación (LECTURA_COMP_HANWHA, en SharePoint), con sus mismos
// nombres para que el técnico los reconozca. Van sin rango normal: se
// agregan como hint cuando se conozcan. "Horas de encendido CPU" no va: casi
// nunca se anotaba. Algunos campos no son números: el estado y el nivel de
// aceite se eligen de una lista (opciones) y las observaciones son texto.
// requerido: se pide aunque la sede deje las mediciones opcionales.
// horometro: sus horas alimentan "Horas de Operación" del Plan.
const ESTADOS_COMPRESOR_REPORTE_PERU = ['Operando', 'No operando'];
const NIVELES_ACEITE_PERU = ['Alto', 'Medio alto', 'Medio', 'Medio bajo', 'Bajo'];
const REPORTE_COMPRESORES_CAMPOS_PERU = [
  { grupo: 'Estado', id: 'peEstado', label: 'Estado del compresor', col: 'EstadoCompresor', opciones: ESTADOS_COMPRESOR_REPORTE_PERU, requerido: true },
  { grupo: 'Sistema', id: 'peEntradaFinTemp', label: 'Entr. fin temp. [°C]', col: 'EntradaFinTemp' },
  { grupo: 'Sistema', id: 'pePresionSistema', label: 'Presión del sistema [PSI]', col: 'PresionSistema' },
  { grupo: 'Sistema', id: 'pePresionDescarga', label: 'Presión de descarga [PSI]', col: 'PresionDescarga' },
  { grupo: 'Sistema', id: 'peValvulaIGV', label: 'Válvula de admisión IGV [%]', col: 'ValvulaIGV', hint: 'Ingresar entre 0 y 100' },
  { grupo: 'Sistema', id: 'peValvulaBOV', label: 'Válvula de alivio BOV [%]', col: 'ValvulaBOV', hint: 'Ingresar entre 0 y 100' },
  { grupo: 'Aceite', id: 'pePresionAceite', label: 'Presión de aceite [PSI]', col: 'PresionAceite' },
  { grupo: 'Aceite', id: 'peTempAceite', label: 'Temperatura de aceite [°C]', col: 'TempAceite' },
  { grupo: 'Aceite', id: 'peTempReservaAceite', label: 'Temperatura de reserva de aceite [°C]', col: 'TempReservaAceite' },
  { grupo: 'Aceite', id: 'peVacioTanqueAceite', label: 'Vacío tanque de aceite', col: 'VacioTanqueAceite' },
  { grupo: 'Aceite', id: 'peNivelAceite', label: 'Nivel de aceite', col: 'NivelAceite', opciones: NIVELES_ACEITE_PERU },
  { grupo: 'Vibración', id: 'peVibracionEtapa1', label: 'Vibración etapa 1', col: 'VibracionEtapa1' },
  { grupo: 'Vibración', id: 'peVibracionEtapa2', label: 'Vibración etapa 2', col: 'VibracionEtapa2' },
  { grupo: 'Vibración', id: 'peVibracionEtapa3', label: 'Vibración etapa 3', col: 'VibracionEtapa3' },
  { grupo: 'Motor', id: 'peTempCojineteDE', label: 'Temperatura cojinete motor "DE" [°C]', col: 'TempCojineteDE' },
  { grupo: 'Motor', id: 'peTempBobinadoR', label: 'Temperatura bobinado de motor "R" [°C]', col: 'TempBobinadoR' },
  { grupo: 'Motor', id: 'peTempCojineteNDE', label: 'Temperatura cojinete motor "NDE" [°C]', col: 'TempCojineteNDE' },
  { grupo: 'Motor', id: 'peAmperaje', label: 'Amperaje actual [A]', col: 'AmperajeActual' },
  { grupo: 'Horas y operación', id: 'peHorasMarcha', label: 'Compresor en marcha [h]', col: 'HorasEnMarcha', hint: 'Número entero · es el horómetro', horometro: true, entero: true },
  { grupo: 'Horas y operación', id: 'peHorasCarga', label: 'Compresor en carga [h]', col: 'HorasEnCarga' },
  { grupo: 'Horas y operación', id: 'peReemplazoAceite', label: 'Reemplazo de aceite restante [h]', col: 'ReemplazoAceiteRestante' },
  { grupo: 'Horas y operación', id: 'peOperaciones', label: 'Operaciones del compresor', col: 'OperacionesCompresor' },
  { grupo: 'Filtro y aire', id: 'peSaturacionFiltro', label: 'Saturación de filtro de aire', col: 'SaturacionFiltroAire' },
  { grupo: 'Filtro y aire', id: 'pePresionAire', label: 'Presión', col: 'PresionAire' },
  { grupo: 'Filtro y aire', id: 'peTempSalidaAire', label: 'Temperatura de salida de aire [°C]', col: 'TempSalidaAire' },
  { grupo: 'Entrada y salida', id: 'pePresionEntrada', label: 'Presión de entrada', col: 'PresionEntrada' },
  { grupo: 'Entrada y salida', id: 'peTempEntrada', label: 'Temperatura de entrada [°C]', col: 'TempEntrada' },
  { grupo: 'Entrada y salida', id: 'pePresionSalida', label: 'Presión de salida', col: 'PresionSalida' },
  { grupo: 'Entrada y salida', id: 'peTempSalida', label: 'Temperatura de salida [°C]', col: 'TempSalida' },
  { grupo: 'I/P, O/P, LOAD y VDC', id: 'peIP', label: 'I/P', col: 'IP' },
  { grupo: 'I/P, O/P, LOAD y VDC', id: 'peOP', label: 'O/P', col: 'OP' },
  { grupo: 'I/P, O/P, LOAD y VDC', id: 'peLoad', label: 'LOAD [%]', col: 'LoadPorcentaje' },
  { grupo: 'I/P, O/P, LOAD y VDC', id: 'peVDC', label: 'VDC', col: 'VDC' },
  { grupo: 'Observaciones', id: 'peObservaciones', label: 'Observaciones', col: 'Observaciones', texto: true },
  { grupo: 'Observaciones', id: 'peInfoComplementaria', label: 'Información complementaria', col: 'InfoComplementaria', texto: true },
];
// Las columnas de la hoja de Perú: las mismas de cabecera y cierre que las
// de Zipaquirá, con sus variables en medio (no las de Zipaquirá, que en su
// hoja quedarían siempre vacías).
// Los Centac de Perú (CA3, CB1 y CB2, Ingersoll Rand) tienen otro panel y
// otra lista de lecturas en SharePoint (LECT_COMP_CENTAC), con sus propias
// variables. Sus columnas llevan "C" adelante para no confundirse con las de
// los Hanwha; el nivel de aceite es el mismo dato y comparte columna. El
// horómetro ("En marcha") trae decimales en este panel.
const REPORTE_COMPRESORES_CAMPOS_PERU_CENTAC = [
  { grupo: 'Presiones', id: 'pcPresionSP', label: 'Presión SP [PSI]', col: 'CPresionSP' },
  { grupo: 'Presiones', id: 'pcPresionSistema', label: 'Presión sistema [PSI]', col: 'CPresionSistema' },
  { grupo: 'Válvulas', id: 'pcAspiracion', label: 'Aspiración [% abierto]', col: 'CAspiracion', hint: 'Ingresar entre 0 y 100' },
  { grupo: 'Válvulas', id: 'pcBypass', label: 'Bypass [% abierto]', col: 'CBypass', hint: 'Ingresar entre 0 y 100' },
  { grupo: 'Motor', id: 'pcCorriente', label: 'Corriente', col: 'CCorriente' },
  { grupo: 'Motor', id: 'pcPotencia', label: 'Potencia', col: 'CPotencia' },
  { grupo: 'Horas y arranques', id: 'pcEnMarcha', label: 'En marcha [h]', col: 'CHorasEnMarcha', hint: 'Es el horómetro', horometro: true },
  { grupo: 'Horas y arranques', id: 'pcCargMin', label: 'Carg. mín.', col: 'CCargMin' },
  { grupo: 'Horas y arranques', id: 'pcCarg', label: 'Carg.', col: 'CCarg' },
  { grupo: 'Horas y arranques', id: 'pcArranques', label: 'Arranques', col: 'CArranques' },
  { grupo: 'Etapa 1', id: 'pcEtapa1Presion', label: 'Etapa 1 · presión', col: 'CEtapa1Presion' },
  { grupo: 'Etapa 1', id: 'pcEtapa1Temp', label: 'Etapa 1 · temperatura [°C]', col: 'CEtapa1Temp' },
  { grupo: 'Etapa 1', id: 'pcEtapa1Vib', label: 'Etapa 1 · vibración', col: 'CEtapa1Vib' },
  { grupo: 'Etapa 2', id: 'pcEtapa2Presion', label: 'Etapa 2 · presión', col: 'CEtapa2Presion' },
  { grupo: 'Etapa 2', id: 'pcEtapa2Temp', label: 'Etapa 2 · temperatura [°C]', col: 'CEtapa2Temp' },
  { grupo: 'Etapa 2', id: 'pcEtapa2Vib', label: 'Etapa 2 · vibración', col: 'CEtapa2Vib' },
  { grupo: 'Etapa 3', id: 'pcEtapa3Presion', label: 'Etapa 3 · presión', col: 'CEtapa3Presion' },
  { grupo: 'Etapa 3', id: 'pcEtapa3Temp', label: 'Etapa 3 · temperatura [°C]', col: 'CEtapa3Temp' },
  { grupo: 'Etapa 3', id: 'pcEtapa3Vib', label: 'Etapa 3 · vibración', col: 'CEtapa3Vib' },
  { grupo: 'Aceite', id: 'pcPresionAceite', label: 'Presión del aceite [PSI]', col: 'CPresionAceite' },
  { grupo: 'Aceite', id: 'pcTempAceite', label: 'Temperatura del aceite [°C]', col: 'CTempAceite' },
  { grupo: 'Aceite', id: 'pcNivelAceite', label: 'Nivel de aceite', col: 'NivelAceite', opciones: NIVELES_ACEITE_PERU },
  { grupo: 'Otros', id: 'pcValorTransformacion', label: 'Valor de transformación', col: 'CValorTransformacion' },
];
/** true si el compresor de Perú es un Centac (su descripción lo dice). */
function _esCentacPeru(compresor) {
  return Object.values(EQUIPOS_PERU).some(g => g.some(e => e[0] === compresor && /Centac/i.test(e[1])));
}
const REPORTE_COMPRESORES_COLS_PERU = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Compresor', 'EstadoHoraFecha',
  ...REPORTE_COMPRESORES_CAMPOS_PERU.map(c => c.col),
  ...REPORTE_COMPRESORES_CAMPOS_PERU_CENTAC.map(c => c.col).filter(c => !REPORTE_COMPRESORES_CAMPOS_PERU.some(h => h.col === c)),
  // IdOrigen: el IDEJECUCION de una lectura importada de SharePoint, para no
  // importarla dos veces. Vacío en los reportes hechos en la app.
  'IdOrigen',
  ...COLS_FUERA_DE_RANGO,
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
// Formato de los compresores de Zipaquirá 2 (diciembre de 2026): las
// variables que se toman en la sala, las mismas para los 18 compresores (de
// Alta y de Baja, sin los IR), en el orden en que se anotan. Antes llevaban las de
// Zipaquirá 1. Las columnas son nuevas ("Z2" adelante): en la hoja quedan
// las del formato anterior con los reportes que ya se habían guardado, que
// se siguen viendo con sus valores (ver _construirHtmlReporteCompresor y
// _camposVariablesCompresor). Van sin rango normal: se agregan como hint
// cuando se conozcan. El horómetro sigue al final: sus horas pasan al Plan.
const REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2 = [
  { grupo: 'Presiones', id: 'z2PresionSistema', label: 'Presión del sistema [PSI]', col: 'Z2PresionSistema' },
  { grupo: 'Presiones', id: 'z2PresionCarga', label: 'Presión de carga [PSI]', col: 'Z2PresionCarga' },
  { grupo: 'Motor', id: 'z2Amperaje', label: 'Amperaje [Amps]', col: 'Z2Amperaje' },
  { grupo: 'Válvulas', id: 'z2ValvulaEntrada', label: 'Posicionamiento válvula de entrada [%]', col: 'Z2ValvulaEntrada', hint: 'Ingresar entre 0 y 100' },
  { grupo: 'Válvulas', id: 'z2ValvulaSalida', label: 'Posicionamiento válvula de salida [%]', col: 'Z2ValvulaSalida', hint: 'Ingresar entre 0 y 100' },
  { grupo: 'Aceite', id: 'z2TempAceite', label: 'Temperatura de aceite [°C]', col: 'Z2TempAceite' },
  { grupo: 'Aceite', id: 'z2PresionAceite', label: 'Presión de aceite [PSI]', col: 'Z2PresionAceite' },
  { grupo: 'Vibración', id: 'z2VibracionEtapa1', label: 'Vibración 1.ª etapa [Mil]', col: 'Z2VibracionEtapa1' },
  { grupo: 'Vibración', id: 'z2VibracionEtapa2', label: 'Vibración 2.ª etapa [Mil]', col: 'Z2VibracionEtapa2' },
  { grupo: 'Vibración', id: 'z2VibracionEtapa3', label: 'Vibración 3.ª etapa [Mil]', col: 'Z2VibracionEtapa3' },
  { grupo: 'Agua', id: 'z2TempEntradaAgua', label: 'Temperatura de entrada de agua [°C]', col: 'Z2TempEntradaAgua' },
  { grupo: 'Agua', id: 'z2TempSalidaAgua', label: 'Temperatura de salida de agua [°C]', col: 'Z2TempSalidaAgua' },
  { grupo: 'Cojinetes', id: 'z2TempCojineteAcople', label: 'Temperatura cojinete lado acople [°C]', col: 'Z2TempCojineteAcople' },
  { grupo: 'Cojinetes', id: 'z2TempCojineteLibre', label: 'Temperatura cojinete lado libre [°C]', col: 'Z2TempCojineteLibre' },
  { grupo: 'Horómetro', id: 'z2HorasUso', label: 'Horas de uso del equipo', col: 'Z2HorasUso', hint: 'Número entero · es el horómetro', horometro: true, entero: true },
];
// Los IR de la sala (IR 20, IR 15, IR 16 e IR 12) tienen otro panel y sus
// propias variables (diciembre de 2026; antes no iban en el reporte). El
// estado es obligatorio y se elige; se grafica en escalón (carga o
// descarga a lo largo del tiempo). Sin horómetro ni rango normal.
const ESTADOS_CARGA_COMPRESOR_IR = ['Carga', 'Descarga'];
const REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2_IR = [
  { grupo: 'Estado', id: 'z2irEstado', label: 'Estado del compresor', col: 'Z2IREstado', opciones: ESTADOS_CARGA_COMPRESOR_IR, requerido: true,
    escala: ['Descarga', 'Carga'], categorica: true, escalon: true },
  { grupo: 'Presión', id: 'z2irSetpointCarga', label: 'Setpoint de carga [PSI]', col: 'Z2IRSetpointCarga' },
  { grupo: 'Temperaturas', id: 'z2irTempDescargaPaquete', label: 'Temperatura de descarga del paquete [°C]', col: 'Z2IRTempDescargaPaquete' },
  { grupo: 'Temperaturas', id: 'z2irTempDescargaUnidad', label: 'Temperatura de descarga de la unidad [°C]', col: 'Z2IRTempDescargaUnidad' },
];
/** true si el compresor es uno de los IR (Zipaquirá 2). */
function _esCompresorIR(compresor) { return /^IR\b/.test(compresor || ''); }
// Las columnas de la hoja de Zipaquirá 2: las de cabecera y cierre de
// siempre con su formato en medio. Una hoja que ya existe conserva las
// columnas del formato anterior; las nuevas se agregan al final.
const REPORTE_COMPRESORES_COLS_ZIPAQUIRA2 = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Compresor', 'EstadoHoraFecha',
  ...REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2.map(c => c.col),
  ...REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2_IR.map(c => c.col),
  ...COLS_FUERA_DE_RANGO,
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
/** Las columnas de la hoja de reportes de compresores de la sede. */
function _colsReporteCompresores(sede = operacionActual) {
  const campos = _reportesTecnicosDe(sede).campos;
  return campos === 'peru' ? REPORTE_COMPRESORES_COLS_PERU
    : campos === 'zipaquira2' ? REPORTE_COMPRESORES_COLS_ZIPAQUIRA2 : REPORTE_COMPRESORES_COLS;
}
/** El campo del reporte que trae el horómetro de ese compresor. */
function _campoHorometroCompresor(compresor) {
  return _camposReporteCompresor(compresor).find(c => c.horometro || c.id.startsWith('horasUso')) || null;
}
/** true si el nombre de compresor seleccionado es de Baja Presión: en
 *  Zipaquirá lo dice el nombre (o, si lo agregó un admin, su tipo); en
 *  Zipaquirá 2, el grupo del compresor. */
function esCompresorBaja(compresor) {
  return (compresor || '').includes('Baja') || EQUIPOS_ZIPAQUIRA2['Baja Presión'].includes(compresor)
    || _agregadosDeTipo(operacionActual, ['baja']).includes(compresor);
}

// Reporte de seguimiento de secadores (Zipaquirá) — calcado del formulario
// "Seguimiento secadores". Una fila por reporte, nunca se sobrescribe; el
// "borrado" es lógico (Estado='Eliminada'), igual que Reporte de Compresores.
const REPORTE_SECADORES_COLS = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'Secador',
  // Mediciones de secadores HOC (Smart Line), quedan vacías en filas Friulair:
  'ModoCiclo', 'TorreDerechaParametro', 'S0Adsorption', 'TorreDerechaValorSecundario',
  'S1Parallel', 'S2Heating', 'S4Cooling', 'S6Standby',
  'T1', 'T2', 'T3', 'T4', 'PA', 'DP',
  // Mediciones de secadores Friulair/Emergencia (prefijo "F"), quedan vacías
  // en filas HOC — ver REPORTE_SECADORES_CAMPOS_FRIULAIR más arriba.
  'FAmperajeTablero', 'FVoltajeTablero', 'FT1', 'FT2', 'FT3', 'FT4', 'FHP', 'FHrS', 'FSrv',
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
// Mismos técnicos que Reporte de Compresores, pero este formulario NO tiene
// opción "Otras" (así lo define el formulario original).
const TECNICOS_REPORTE_SECADORES = TECNICOS_REPORTE_COMPRESORES;
const HORAS_REPORTE_SECADOR = HORAS_REPORTE_COMPRESOR;
const SECADORES_LISTA_REPORTE = [
  'Secador HOC #1', 'Secador HOC #2', 'Secador HOC #3',
  'Secador Friulair #1', 'Secador Friulair #2', 'Secador Friulair #3', 'Secador Friulair #4',
  'Secador Emergencia',
];
// Las 4 opciones del "otro parámetro" de la Torre derecha — solo UNA se pide
// junto con S0 Adsorption, según cuál seleccione el técnico (igual que el
// control Smart Line real solo muestra uno de los cuatro a la vez).
const TORRE_DERECHA_PARAMETROS = ['S1 Parallel', 'S3 Heating', 'S4 Cooling', 'S6 Standby'];
// Campos fijos de Torre izquierda (siempre los 4, sin selector) y Datos
// generales — mismo patrón agrupado que Reporte de Compresores.
const REPORTE_SECADORES_CAMPOS = [
  { grupo: 'Torre izquierda', id: 's1Parallel', label: 'S1 Parallel [min]', col: 'S1Parallel', hint: 'Normal: menor que 30' },
  { grupo: 'Torre izquierda', id: 's2Heating', label: 'S2 Heating [min]', col: 'S2Heating', hint: 'Normal: menor que 160' },
  { grupo: 'Torre izquierda', id: 's4Cooling', label: 'S4 Cooling [min]', col: 'S4Cooling', hint: 'Normal: menor que 60' },
  { grupo: 'Torre izquierda', id: 's6Standby', label: 'S6 Standby [min]', col: 'S6Standby', hint: 'Normal: menor que 30' },
  { grupo: 'Datos generales', id: 't1', label: 'T1: Temperatura descarga de aire [°C]', col: 'T1', hint: 'Normal: menor que 80' },
  { grupo: 'Datos generales', id: 't2', label: 'T2: Temperatura interetapas [°C]', col: 'T2', hint: 'Normal: 15–100' },
  { grupo: 'Datos generales', id: 't3', label: 'T3: Temperatura interetapas [°C]', col: 'T3', hint: 'Normal: 15–100' },
  { grupo: 'Datos generales', id: 't4', label: 'T4: Temperatura de entrada al secador [°C]', col: 'T4', hint: 'Normal: 70–130' },
  { grupo: 'Datos generales', id: 'dp', label: 'DP: Punto de rocío [°C]', col: 'DP', hint: 'Normal: -30 a 20' },
];
// PA (Presión tanques) es el único campo NO obligatorio de todo el
// formulario original (no tiene asterisco) — se valida aparte porque puede
// quedar vacío.
const REPORTE_SECADORES_CAMPO_OPCIONAL = { grupo: 'Datos generales', id: 'pa', label: 'PA: Presión tanques [bar]', col: 'PA', hint: 'Normal: menor que 6' };

// Los secadores Friulair (y el Secador Emergencia, que usa el mismo panel)
// tienen un control totalmente distinto al Smart Line de los HOC — nada de
// Torre derecha/izquierda ni T1-T4/PA/DP, sino un tablero eléctrico con
// Amperaje/Voltaje y su propio juego de temperaturas, presión y horas.
// Van en la MISMA hoja/fila que los HOC, con columnas prefijadas "F" para
// no chocar con T1-T4 (que significan algo distinto en cada esquema).
const REPORTE_SECADORES_CAMPOS_FRIULAIR = [
  { grupo: 'Tablero eléctrico', id: 'famperajeTablero', label: 'Consumo amperaje (tablero 1er piso) [Amps]', col: 'FAmperajeTablero' },
  { grupo: 'Tablero eléctrico', id: 'fvoltajeTablero', label: 'Consumo voltaje (tablero 1er piso) [V]', col: 'FVoltajeTablero' },
  { grupo: 'Temperaturas y presión', id: 'ft1', label: 'T1: Punto de rocío [°C]', col: 'FT1' },
  { grupo: 'Temperaturas y presión', id: 'ft2', label: 'T2: Entrada de aire [°C]', col: 'FT2' },
  { grupo: 'Temperaturas y presión', id: 'ft3', label: 'T3: Succión del compresor [°C]', col: 'FT3' },
  { grupo: 'Temperaturas y presión', id: 'ft4', label: 'T4: Descarga del compresor [°C]', col: 'FT4' },
  { grupo: 'Temperaturas y presión', id: 'fhp', label: 'HP: Presión de condensación [PSI]', col: 'FHP' },
  { grupo: 'Horas', id: 'fhrs', label: 'HrS: Número total de horas', col: 'FHrS' },
  { grupo: 'Horas', id: 'fsrv', label: 'Srv: Horas hasta mantenimiento', col: 'FSrv' },
];
/** Campos de un secador HOC para la seccion Variables. No es exactamente
 *  el juego del formulario:
 *
 *  - Se agrega PA, que en el formulario es el unico campo opcional pero
 *    aun asi es una variable con rango normal que interesa vigilar.
 *  - Se agrega la torre derecha. El formulario guarda ahi CUATRO parametros
 *    distintos (S1 Parallel, S3 Heating, S4 Cooling, S6 Standby) en la
 *    misma columna, segun cual haya elegido el tecnico. Dibujarlos como una
 *    sola linea mezclaria cuatro magnitudes distintas y daria una grafica
 *    sin sentido, asi que se abre en una serie por parametro: cada una toma
 *    el valor solo en las lecturas donde ese parametro fue el elegido, y
 *    queda con huecos en las demas.
 */
const REPORTE_SECADORES_CAMPOS_GRAFICA = [
  ...REPORTE_SECADORES_CAMPOS,
  REPORTE_SECADORES_CAMPO_OPCIONAL,
  { grupo: 'Torre derecha', id: 's0Adsorption', label: 'S0 Adsorption [min]', col: 'S0Adsorption' },
  ...TORRE_DERECHA_PARAMETROS.map(par => ({
    grupo: 'Torre derecha',
    id: 'torreDer_' + par.replace(/\s+/g, ''),
    label: par + ' [min] — torre derecha',
    col: 'TorreDerechaValorSecundario',
    valor: f => (f.TorreDerechaParametro || '').trim() === par ? f.TorreDerechaValorSecundario : '',
  })),
];

/** true si el secador elegido usa el esquema Friulair (Friulair o Emergencia). */
function esSecadorFriulair(secador) {
  return (secador || '').includes('Friulair') || (secador || '').includes('Emergencia')
    || !!_reportesTecnicosDe(operacionActual).secadoresRefrigerados;
}

// Reporte de seguimiento de drycoolers (Zipaquirá) — calcado del formulario
// "Seguimiento Drycoolers". Una fila por reporte, nunca se sobrescribe; el
// "borrado" es lógico (Estado='Eliminada'), igual que los otros reportes.
const REPORTE_DRYCOOLERS_COLS = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Drycooler',
  'AmperajeTablero', 'VoltajeTablero', 'EnergiaTablero',
  'TemperaturaEntrega', 'PresionEntrega', 'TemperaturaRetorno', 'PorcentajeVentiladores',
  'Adiabatico', 'Entalpico', 'BombaRecirculacion', 'Observaciones',
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
// Mismos técnicos que los otros reportes — este SÍ tiene "Otras" (igual que
// Reporte de Compresores).
const TECNICOS_REPORTE_DRYCOOLERS = TECNICOS_REPORTE_COMPRESORES;
const HORAS_REPORTE_DRYCOOLER = HORAS_REPORTE_COMPRESOR;
const DRYCOOLERS_LISTA_REPORTE = ['Drycooler #1', 'Drycooler #2', 'Drycooler #3', 'Drycooler #4'];
const REPORTE_DRYCOOLERS_CAMPOS = [
  { grupo: 'Mediciones', id: 'amperajeTablero', label: 'Consumo amperaje (tablero 1er piso) [Amp]', col: 'AmperajeTablero' },
  { grupo: 'Mediciones', id: 'voltajeTablero', label: 'Consumo voltaje (tablero 1er piso) [V]', col: 'VoltajeTablero' },
  { grupo: 'Mediciones', id: 'energiaTablero', label: 'Consumo de energía (tablero 1er piso) [kWh]', col: 'EnergiaTablero' },
  { grupo: 'Mediciones', id: 'temperaturaEntrega', label: 'Temperatura de entrega [°C]', col: 'TemperaturaEntrega', hint: 'Normal: 15–40' },
  { grupo: 'Mediciones', id: 'presionEntrega', label: 'Presión de entrega [bar]', col: 'PresionEntrega', hint: 'Normal: 1.5–4' },
  { grupo: 'Mediciones', id: 'temperaturaRetorno', label: 'Temperatura de retorno [°C]', col: 'TemperaturaRetorno' },
  { grupo: 'Mediciones', id: 'porcentajeVentiladores', label: 'Porcentaje ventiladores [%]', col: 'PorcentajeVentiladores', hint: 'Normal: menor o igual que 100' },
];

// Reporte de seguimiento de equipos de decorado (Zipaquirá) — calcado del
// formulario "Seguimiento Equipos de Decorado" (compresor FS Curtis). Una
// fila por reporte, nunca se sobrescribe; el "borrado" es lógico
// (Estado='Eliminada'), igual que los otros reportes técnicos.
const REPORTE_DECORADO_COLS = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Compresor',
  'PresionRed', 'PresionDescarga', 'Temperatura', 'HorasTotales', 'HorasCarga', 'ArranquesMotor',
  'NivelAceite', 'PresionTanque',
  'TiempoMotor', 'TiempoFiltroAceite', 'TiempoAceite', 'TiempoFiltroAire', 'TiempoSeparador', 'TiempoCompresor',
  // Cada reporte cubre el compresor Y su secador, y además registra las
  // labores de mantenimiento que se hicieron en cada uno (selección
  // múltiple, se guardan separadas por ";" igual que el formulario original).
  'SecTempEntrada', 'SecTempSalida', 'SecPresionAire', 'SecPresionEvaporacion',
  'LaboresCompresor', 'LaboresSecador', 'Observaciones',
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
const TECNICOS_REPORTE_DECORADO = TECNICOS_REPORTE_COMPRESORES;
const HORAS_REPORTE_DECORADO = HORAS_REPORTE_COMPRESOR;
const COMPRESORES_DECORADO_LISTA = ['Compresor NX V55', 'Compresor NX V18'];
const NIVELES_ACEITE_DECORADO = ['Alto', 'Medio alto', 'Medio', 'Medio bajo', 'Bajo'];
const REPORTE_DECORADO_CAMPOS = [
  { grupo: 'Sistema', id: 'presionRed', label: 'Presión de la red [PSI]', col: 'PresionRed', hint: 'Normal: 90–110' },
  { grupo: 'Sistema', id: 'presionDescarga', label: 'Presión de descarga [PSI]', col: 'PresionDescarga', hint: 'Normal: 10–100' },
  { grupo: 'Sistema', id: 'temperatura', label: 'Temperatura [°C]', col: 'Temperatura', hint: 'Normal: menor que 100' },
  { grupo: 'Sistema', id: 'horasTotales', label: 'Horas totales', col: 'HorasTotales', hint: 'Número entero' },
  { grupo: 'Sistema', id: 'horasCarga', label: 'Horas de carga', col: 'HorasCarga', hint: 'Número entero' },
  { grupo: 'Sistema', id: 'arranquesMotor', label: 'Arranques motor', col: 'ArranquesMotor' },
  { grupo: 'Sistema', id: 'presionTanque', label: 'Presión del tanque [PSI]', col: 'PresionTanque', hint: 'Normal: menor o igual que 110' },
  { grupo: 'Tiempo restante del servicio', id: 'tiempoMotor', label: 'Motor [h]', col: 'TiempoMotor', hint: 'Normal: mayor a 100' },
  { grupo: 'Tiempo restante del servicio', id: 'tiempoFiltroAceite', label: 'Filtro aceite [h]', col: 'TiempoFiltroAceite', hint: 'Normal: mayor a 100' },
  { grupo: 'Tiempo restante del servicio', id: 'tiempoAceite', label: 'Aceite [h]', col: 'TiempoAceite', hint: 'Normal: mayor a 100' },
  { grupo: 'Tiempo restante del servicio', id: 'tiempoFiltroAire', label: 'Filtro de aire [h]', col: 'TiempoFiltroAire', hint: 'Normal: mayor a 100' },
  { grupo: 'Tiempo restante del servicio', id: 'tiempoSeparador', label: 'Separador de aire - aceite [h]', col: 'TiempoSeparador', hint: 'Normal: mayor a 100' },
  { grupo: 'Tiempo restante del servicio', id: 'tiempoCompresor', label: 'Compresor [h]', col: 'TiempoCompresor', hint: 'Normal: mayor a 100' },
  { grupo: 'Secador', id: 'secTempEntrada', label: 'Temperatura entrada [°C]', col: 'SecTempEntrada' },
  { grupo: 'Secador', id: 'secTempSalida', label: 'Temperatura salida [°C]', col: 'SecTempSalida' },
  { grupo: 'Secador', id: 'secPresionAire', label: 'Presión de aire [MPa]', col: 'SecPresionAire' },
  { grupo: 'Secador', id: 'secPresionEvaporacion', label: 'Presión evaporación [MPa]', col: 'SecPresionEvaporacion' },
];
/** Campos de decorado para la seccion Variables: los numericos del
 *  formulario mas el nivel de aceite.
 *
 *  El nivel de aceite se digita como texto de una lista, pero esa lista
 *  esta ORDENADA (Alto, Medio alto, Medio, Medio bajo, Bajo), asi que su
 *  evolucion si es informativa: un nivel que baja escalon a escalon entre
 *  reportes es exactamente el tipo de tendencia que interesa detectar. Se
 *  invierte para que en el eje el peor nivel quede abajo.
 *
 *  Las labores marcadas (LaboresCompresor / LaboresSecador) no entran: son
 *  listas de tareas hechas, no una magnitud medida del equipo.
 */
const REPORTE_DECORADO_CAMPOS_GRAFICA = [
  ...REPORTE_DECORADO_CAMPOS,
  { grupo: 'Sistema', id: 'nivelAceiteDec', label: 'Nivel de aceite', col: 'NivelAceite',
    escala: NIVELES_ACEITE_DECORADO.slice().reverse() },
];

// Labores de mantenimiento que el técnico marca en cada reporte — son dos
// listas independientes (una para el compresor, otra para el secador) y se
// puede marcar más de una; se guardan unidas por ";".
const LABORES_DECORADO_COMPRESOR = [
  'Revisión de drenajes', 'Verificación de fugas de aceite', 'Revisión de conexiones eléctricas',
  'Limpieza general', 'Limpieza de radiadores', 'Revisión del estado del filtro de aire',
  'Limpieza del prefiltro', 'Limpieza filtro de aire', 'Limpieza del motor eléctrico',
];
const LABORES_DECORADO_SECADOR = [
  'Revisión de drenajes', 'Revisión de conexiones eléctricas',
  'Verificar funcionamiento adecuado del ventilador', 'Limpieza general',
  'Limpieza del serpentín del radiador',
];

// Reporte de seguimiento de equipos de emergencia (Zipaquirá) — calcado del
// formulario "Seguimiento equipos de emergencia" (Outsourcing Proyecto
// Falcón - O-I Zipaquirá). Una fila por reporte, nunca se sobrescribe; el
// "borrado" es lógico (Estado='Eliminada'), igual que los otros reportes.
const REPORTE_EMERGENCIA_COLS = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Compresor', 'EstadoEquipo',
  'DisP', 'DisT', 'RunTime', 'LoadTime', 'LoadEstado',
  'OilTankP', 'OilTankT', 'SeparaP', 'InletOilP', 'InletOilT', 'OfInletP', 'OfDiffP',
  'MCurrA', 'MCurrC', 'MVoltA', 'MVoltC', 'MPower',
  'NivelAceite', 'PresionTanque',
  'AirFilter', 'OilFilter', 'OilSepa', 'LubOil', 'MGrease', 'Airend',
  'LoadP', 'UnloadP',
  // Compresor IR: los campos que solo tiene su controlador (los que
  // significan lo mismo que en el NXD 220 —horas y presiones de carga y
  // descarga— van en las columnas de arriba). Ver REPORTE_EMERGENCIA_CAMPOS_IR.
  'IrOffsetEsclavo', 'IrModoOperacion', 'IrEliminacionCondensado', 'IrIntervaloCondensados',
  'IrHorasEncendido', 'IrArranques',
  'IrPresionDescargaConjunto', 'IrPresionCarter', 'IrTempDescargaAirend', 'IrTempInyeccionAceite',
  'IrCaidaSeparador', 'IrCaidaFiltroRefrigerante', 'IrVacioEntrada', 'IrPresionInyeccionAceite', 'IrPresionSalidaAceite',
  'IrEstadoSeparador', 'IrEstadoFiltroAceite', 'IrEstadoFiltroEntrada', 'IrHorasRestantesMant', 'IrIntervaloServicio',
  // Cada reporte cubre el compresor Y su secador, y además registra las
  // labores hechas en cada uno, los insumos usados y observaciones. Las
  // mediciones del secador son opcionales: cuando el equipo está apagado
  // (o no se alcanzó a tomar) el formulario original las deja vacías.
  'SecTempEntrada', 'SecTempSalida', 'SecAirPressure',
  'SecPresionRefHigh', 'SecTempRefHigh', 'SecPresionRefLow', 'SecTempRefLow',
  'SecPuntoRocio', 'SecPresionEntradaAire', 'SecPresionSalidaAire',
  'LaboresCompresor', 'LaboresSecador', 'InsumosUtilizados',
  'Observaciones', 'ObservacionesSecador',
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
const TECNICOS_REPORTE_EMERGENCIA = TECNICOS_REPORTE_COMPRESORES;
const HORAS_REPORTE_EMERGENCIA = HORAS_REPORTE_COMPRESOR;
const COMPRESORES_EMERGENCIA_LISTA = ['Compresor NXD 220', 'Compresor IR'];
const ESTADOS_EQUIPO_EMERGENCIA = ['Si', 'No', 'En espera'];
const NIVELES_ACEITE_EMERGENCIA = NIVELES_ACEITE_DECORADO;
const REPORTE_EMERGENCIA_CAMPOS = [
  { grupo: 'Sistema', id: 'disP', label: 'Dis. P - Presión de la red [PSI]', col: 'DisP', hint: 'Ingresar entre 70 y 100' },
  { grupo: 'Sistema', id: 'disT', label: 'Dis. T - Temperatura [°C]', col: 'DisT', hint: 'Menor que 100' },
  { grupo: 'Sistema', id: 'runTime', label: 'Run time - Horas de servicio', col: 'RunTime' },
  { grupo: 'Sistema', id: 'loadTime', label: 'Load time - Horas de carga', col: 'LoadTime' },
  { grupo: 'Sistema', id: 'loadEstado', label: 'Load - Estado (sin porcentaje)', col: 'LoadEstado' },
  { grupo: 'Sistema', id: 'oilTankP', label: 'Oil tank P - Presión del tanque separador [PSI]', col: 'OilTankP' },
  { grupo: 'Sistema', id: 'oilTankT', label: 'Oil tank T - Temperatura del tanque separador [°C]', col: 'OilTankT' },
  { grupo: 'Sistema', id: 'separaP', label: 'Separa. P - Diferencial de presión en separador [PSI]', col: 'SeparaP' },
  { grupo: 'Sistema', id: 'inletOilP', label: 'Inlet oil P - Presión de entrada de aceite [PSI]', col: 'InletOilP' },
  { grupo: 'Sistema', id: 'inletOilT', label: 'Inlet oil T - Temperatura de entrada de aceite [°C]', col: 'InletOilT' },
  { grupo: 'Sistema', id: 'ofInletP', label: 'OF Inlet P - Presión entrada filtro de aceite [PSI]', col: 'OfInletP' },
  { grupo: 'Sistema', id: 'ofDiffP', label: 'OF Diff P - Presión diferencial filtro de aceite [PSI]', col: 'OfDiffP' },
  { grupo: 'Sistema', id: 'mCurrA', label: 'M curr A - Corriente A del motor [A]', col: 'MCurrA' },
  { grupo: 'Sistema', id: 'mCurrC', label: 'M curr C - Corriente C del motor [A]', col: 'MCurrC' },
  { grupo: 'Sistema', id: 'mVoltA', label: 'M volt A - Voltaje A del motor [V]', col: 'MVoltA' },
  { grupo: 'Sistema', id: 'mVoltC', label: 'M volt C - Voltaje C del motor [V]', col: 'MVoltC' },
  { grupo: 'Sistema', id: 'mPower', label: 'M power - Potencia del motor [KW]', col: 'MPower' },
  { grupo: 'Sistema', id: 'presionTanque', label: 'Presión del tanque [PSI]', col: 'PresionTanque', hint: 'Menor que 110' },
  { grupo: 'Mantenimiento', id: 'airFilter', label: 'Air Filter - Filtro de aire [h]', col: 'AirFilter', hint: 'Normal: mayor que 100' },
  { grupo: 'Mantenimiento', id: 'oilFilter', label: 'Oil filter - Filtro aceite [h]', col: 'OilFilter', hint: 'Normal: mayor que 100' },
  { grupo: 'Mantenimiento', id: 'oilSepa', label: 'Oil Sepa. - Separador de aire - aceite [h]', col: 'OilSepa', hint: 'Normal: mayor que 100' },
  { grupo: 'Mantenimiento', id: 'lubOil', label: 'Lub. Oil - Aceite [h]', col: 'LubOil', hint: 'Normal: mayor que 100' },
  { grupo: 'Mantenimiento', id: 'mGrease', label: 'M Grease - Grasa [h]', col: 'MGrease' },
  { grupo: 'Mantenimiento', id: 'airend', label: 'Airend - Compresor [h]', col: 'Airend' },
  { grupo: 'Parámetros de presión', id: 'loadP', label: 'Load P - Presión de carga [psi]', col: 'LoadP' },
  { grupo: 'Parámetros de presión', id: 'unloadP', label: 'Unload P - Presión de descarga [psi]', col: 'UnloadP' },
];

// Compresor IR (Ingersoll Rand): su controlador muestra otras variables que
// el NXD 220, así que tiene su propio juego de campos —calcado del formato
// "Compresor IR"—, igual que los de Baja Presión frente a los de Alta. Las
// horas de funcionamiento van en RunTime, como el "Run time" del NXD: son
// las que alimentan el horómetro y el Plan de Mantenimiento.
// tipo 'texto' acepta cualquier valor; 'opciones' es una lista; el resto,
// números (punto decimal, no coma).
const COMPRESOR_EMERGENCIA_IR = 'Compresor IR';
function esCompresorIR(compresor) { return compresor === COMPRESOR_EMERGENCIA_IR; }
const ESTADOS_EQUIPO_IR = ['Si', 'No'];
const ESTADOS_ELEMENTO_IR = ['OK', 'Alerta', 'Requiere cambio'];
const REPORTE_EMERGENCIA_CAMPOS_IR = [
  { grupo: 'Configuración', id: 'irLoadP', label: 'Presión de carga [PSI]', col: 'LoadP' },
  { grupo: 'Configuración', id: 'irUnloadP', label: 'Presión de descarga [PSI]', col: 'UnloadP' },
  { grupo: 'Configuración', id: 'irOffsetEsclavo', label: 'Offset de esclavo [PSI]', col: 'IrOffsetEsclavo' },
  { grupo: 'Configuración', id: 'irModoOperacion', label: 'Modo de operación', col: 'IrModoOperacion', tipo: 'texto' },
  { grupo: 'Configuración', id: 'irEliminacionCondensado', label: 'Eliminación de condensado', col: 'IrEliminacionCondensado', tipo: 'texto' },
  { grupo: 'Configuración', id: 'irIntervaloCondensados', label: 'Intervalo de condensados', col: 'IrIntervaloCondensados' },
  { grupo: 'Horas', id: 'irHorasEncendido', label: 'Horas de encendido [h]', col: 'IrHorasEncendido' },
  { grupo: 'Horas', id: 'irHorasFuncionamiento', label: 'Horas de funcionamiento [h]', col: 'RunTime' },
  { grupo: 'Horas', id: 'irHorasCargado', label: 'Horas cargado [h]', col: 'LoadTime' },
  { grupo: 'Horas', id: 'irArranques', label: 'Arranques', col: 'IrArranques' },
  { grupo: 'Mediciones', id: 'irPresionDescargaConjunto', label: 'Presión de descarga del conjunto [PSI]', col: 'IrPresionDescargaConjunto' },
  { grupo: 'Mediciones', id: 'irPresionCarter', label: 'Presión del cárter (tanque separador aire/aceite) [PSI]', col: 'IrPresionCarter' },
  { grupo: 'Mediciones', id: 'irTempDescargaAirend', label: 'Temperatura de descarga del airend (elemento de tornillo) [°C]', col: 'IrTempDescargaAirend' },
  { grupo: 'Mediciones', id: 'irTempInyeccionAceite', label: 'Temperatura de inyección de aceite [°C]', col: 'IrTempInyeccionAceite' },
  { grupo: 'Mediciones', id: 'irCaidaSeparador', label: 'Caída de presión en el separador aire/aceite [PSI]', col: 'IrCaidaSeparador' },
  { grupo: 'Mediciones', id: 'irCaidaFiltroRefrigerante', label: 'Caída de presión en el filtro de refrigerante [PSI]', col: 'IrCaidaFiltroRefrigerante' },
  { grupo: 'Mediciones', id: 'irVacioEntrada', label: 'Vacío en la entrada de aire (restricción del filtro de aire)', col: 'IrVacioEntrada' },
  { grupo: 'Mediciones', id: 'irPresionInyeccionAceite', label: 'Presión de inyección de aceite al airend [PSI]', col: 'IrPresionInyeccionAceite' },
  { grupo: 'Mediciones', id: 'irPresionSalidaAceite', label: 'Presión de salida de aceite (después del filtro o enfriador) [PSI]', col: 'IrPresionSalidaAceite' },
  { grupo: 'Mantenimiento', id: 'irEstadoSeparador', label: 'Estado elemento separador', col: 'IrEstadoSeparador', tipo: 'opciones', opciones: ESTADOS_ELEMENTO_IR },
  { grupo: 'Mantenimiento', id: 'irEstadoFiltroAceite', label: 'Estado filtro de aceite', col: 'IrEstadoFiltroAceite', tipo: 'opciones', opciones: ESTADOS_ELEMENTO_IR },
  { grupo: 'Mantenimiento', id: 'irEstadoFiltroEntrada', label: 'Estado filtro de entrada', col: 'IrEstadoFiltroEntrada', tipo: 'opciones', opciones: ESTADOS_ELEMENTO_IR },
  { grupo: 'Mantenimiento', id: 'irHorasRestantesMant', label: 'Horas restantes de mantenimiento [h]', col: 'IrHorasRestantesMant' },
  { grupo: 'Mantenimiento', id: 'irIntervaloServicio', label: 'Intervalo de servicios [h]', col: 'IrIntervaloServicio' },
];
function _camposReporteEmergencia(compresor) {
  return esCompresorIR(compresor) ? REPORTE_EMERGENCIA_CAMPOS_IR : REPORTE_EMERGENCIA_CAMPOS;
}
/** Los reportes del IR guardados antes de que tuviera su formato se llenaron
 *  con los campos del NXD 220: se siguen mostrando con esos, para no
 *  esconder lo que se anotó. */
function _reporteEmergenciaEnFormatoIR(r) {
  return esCompresorIR(r.Compresor)
    && REPORTE_EMERGENCIA_CAMPOS_IR.some(c => c.col.startsWith('Ir') && String(r[c.col] ?? '').trim());
}
// Mediciones del secador — OPCIONALES: si el compresor está apagado no
// siempre se toman, así que el guardado solo las valida si tienen algo.
const REPORTE_EMERGENCIA_CAMPOS_SECADOR = [
  { id: 'secTempEntrada', label: 'Temperatura entrada [°C]', col: 'SecTempEntrada' },
  { id: 'secTempSalida', label: 'Temperatura salida [°C]', col: 'SecTempSalida' },
  { id: 'secAirPressure', label: 'Air pressure', col: 'SecAirPressure' },
  { id: 'secPresionRefHigh', label: 'Presión Ref. High pressure', col: 'SecPresionRefHigh' },
  { id: 'secTempRefHigh', label: 'Temperatura Ref. High pressure', col: 'SecTempRefHigh' },
  { id: 'secPresionRefLow', label: 'Presión Ref. low pressure', col: 'SecPresionRefLow' },
  { id: 'secTempRefLow', label: 'Temperatura Ref. low pressure', col: 'SecTempRefLow' },
  { id: 'secPuntoRocio', label: 'Punto de rocío', col: 'SecPuntoRocio' },
  { id: 'secPresionEntradaAire', label: 'Presión de entrada de aire [psig]', col: 'SecPresionEntradaAire' },
  { id: 'secPresionSalidaAire', label: 'Presión de salida de aire [psig]', col: 'SecPresionSalidaAire' },
];
/** Campos de emergencia para la seccion Variables.
 *
 *  - Los 10 campos del secador no traen `grupo` (en el formulario van en su
 *    propio bloque), asi que se les pone uno para que la seccion los agrupe
 *    como al resto. Son opcionales —si el compresor esta apagado no siempre
 *    se toman—, de modo que sus series quedan con huecos.
 *  - Se agrega el nivel de aceite como escala ordenada, igual que en
 *    decorado.
 *  - EstadoEquipo NO se grafica: sus valores ("Si", "No", "En espera") son
 *    categorias sin orden entre si. Ponerlas en un eje numerico sugeriria
 *    que una es "mayor" que otra y que un cambio es una subida o una
 *    bajada, que no significa nada aqui.
 *  - Las labores marcadas tampoco: son tareas hechas, no magnitudes.
 */
const REPORTE_EMERGENCIA_CAMPOS_GRAFICA = [
  ...REPORTE_EMERGENCIA_CAMPOS,
  ...REPORTE_EMERGENCIA_CAMPOS_SECADOR.map(c => ({ ...c, grupo: 'Secador' })),
  { grupo: 'Sistema', id: 'nivelAceiteEmg', label: 'Nivel de aceite', col: 'NivelAceite',
    escala: NIVELES_ACEITE_EMERGENCIA.slice().reverse() },
];
/** Lo mismo para el IR: sin los campos de texto libre (no son magnitudes) y
 *  con el estado de los elementos como escala ordenada, "OK" arriba. */
const REPORTE_EMERGENCIA_CAMPOS_IR_GRAFICA = [
  ...REPORTE_EMERGENCIA_CAMPOS_IR.filter(c => c.tipo !== 'texto')
    .map(c => c.tipo === 'opciones' ? { ...c, escala: c.opciones.slice().reverse() } : c),
  ...REPORTE_EMERGENCIA_CAMPOS_SECADOR.map(c => ({ ...c, grupo: 'Secador' })),
];

const LABORES_EMERGENCIA_COMPRESOR = [
  'Revisión de drenajes', 'Limpieza general', 'Revisión de conexiones eléctricas',
  'Verificación de fugas de aceite', 'Limpieza de radiadores', 'Revisión del estado del filtro de aire',
];
const LABORES_EMERGENCIA_SECADOR = [
  'Revisión de drenajes', 'Limpieza general', 'Revisión de conexiones eléctricas',
  'Verificar funcionamiento adecuado del ventilador',
];

// Reporte de presiones y temperatura de Drycooler (Zipaquirá) — calcado del
// formulario "Presiones y temperatura de Drycooler". Formulario corto: sin
// hora ni selección de equipo, solo fecha + técnico + 5 mediciones. Una
// fila por reporte, nunca se sobrescribe; el "borrado" es lógico
// (Estado='Eliminada'), igual que los otros reportes técnicos.
const REPORTE_PRESION_DRYCOOLER_COLS = [
  'Codigo', 'Fecha', 'Tecnico',
  'PresionDrycooler1', 'PresionDrycooler2', 'PresionDrycooler3', 'PresionDrycooler4', 'TemperaturaCA1',
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
// Lista propia de este formulario — no coincide exactamente con la de los
// demás reportes (sin "Otras"), así que se deja tal cual la define el
// formulario original en vez de reutilizar TECNICOS_REPORTE_COMPRESORES.
// Como no tiene "Otras", un técnico nuevo tiene que estar aquí para poder
// hacer este reporte.
const TECNICOS_REPORTE_PRESION_DRYCOOLER = [
  'Daniel Rodriguez', 'Marco Guzman', 'Jefry Gomez', 'Diego Triviño', 'Eduar Triviño',
  'Cristian Rozo', 'Jhonny Rojas',
  'David Felipe Avila Algarra',
  'Cristofer Ardila', 'Carlos Peña', 'Jhonatan Jimenez', 'Daniel Alarcon', 'Yesid Ulloa',
];
const REPORTE_PRESION_DRYCOOLER_CAMPOS = [
  { grupo: 'Mediciones', id: 'presionDrycooler1', label: 'Presión Drycooler 1', col: 'PresionDrycooler1' },
  { grupo: 'Mediciones', id: 'presionDrycooler2', label: 'Presión Drycooler 2', col: 'PresionDrycooler2' },
  { grupo: 'Mediciones', id: 'presionDrycooler3', label: 'Presión Drycooler 3', col: 'PresionDrycooler3' },
  { grupo: 'Mediciones', id: 'presionDrycooler4', label: 'Presión Drycooler 4', col: 'PresionDrycooler4' },
  { grupo: 'Mediciones', id: 'temperaturaCA1', label: 'Temperatura manómetro entrada CA1', col: 'TemperaturaCA1' },
];

// Reporte de máquinas de formación (Zipaquirá): qué referencia de botella
// corre cada máquina, en qué sección, con cuántas cavidades y a qué
// velocidad. Una fila por reporte; el borrado es lógico (Estado='Eliminada').
const REPORTE_MAQUINAS_FORMACION_COLS = [
  'Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro',
  'Maquina', 'ReferenciaBotella', 'Seccion', 'Cavidades', 'Velocidad', 'Observaciones',
  'RegistradoPor', 'FechaRegistro', 'Estado',
];
const MAQUINAS_FORMACION = ['E1', 'E2', 'E3', 'E4', 'F1', 'F2', 'F3'];
// Las máquinas de cada sede. Una sede que no está aquí (Perú, por ahora)
// escribe la máquina en el formulario.
const MAQUINAS_FORMACION_POR_SEDE = {
  zipaquira: MAQUINAS_FORMACION,
  zipaquira2: ['B1', 'B2', 'B3', 'D0', 'D1', 'D2', 'D3'],
};
// Secciones de cada máquina, por sede: la lista del formulario va del 1 a
// este número.
const SECCIONES_MAQUINAS_FORMACION_POR_SEDE = {
  zipaquira: { E1: 12, E2: 8, E3: 10, E4: 10, F1: 12, F2: 12, F3: 12 },
  zipaquira2: { B1: 10, B2: 8, B3: 10, D0: 12, D1: 12, D2: 12, D3: 10 },
};
// Cavidades: del 1 al 3 en todas las máquinas y todas las sedes.
const CAVIDADES_MAQUINAS_FORMACION = ['1', '2', '3'];
const TECNICOS_REPORTE_MAQUINAS_FORMACION = TECNICOS_REPORTE_COMPRESORES;
function _seccionesMaquinaFormacion(maquina) {
  return (SECCIONES_MAQUINAS_FORMACION_POR_SEDE[operacionActual] || {})[maquina] || null;
}

// Campos de equipos/indicadores del reporte, en el mismo orden que las
// columnas de arriba — maneja tanto el formulario (id = 'et_' + campo.id)
// como el guardado y la vista de lectura, para no tener que repetir la
// lista de campos en cada función.
const ENTREGA_TURNO_CAMPOS = [
  { grupo: 'Compresores de Alta', id: 'ca1', label: 'CA 1', col: 'CA1' },
  { grupo: 'Compresores de Alta', id: 'ca2', label: 'CA 2', col: 'CA2' },
  { grupo: 'Compresores de Alta', id: 'ca3', label: 'CA 3', col: 'CA3' },
  { grupo: 'Compresores de Alta', id: 'indicadorAlta', label: 'Indicador de Alta', col: 'IndicadorAlta' },
  { grupo: 'Compresores de Baja', id: 'cb1', label: 'CB 1', col: 'CB1' },
  { grupo: 'Compresores de Baja', id: 'cb2', label: 'CB 2', col: 'CB2' },
  { grupo: 'Compresores de Baja', id: 'cb3', label: 'CB 3', col: 'CB3' },
  { grupo: 'Compresores de Baja', id: 'cb4', label: 'CB 4', col: 'CB4' },
  { grupo: 'Compresores de Baja', id: 'indicadorBaja', label: 'Indicador de Baja', col: 'IndicadorBaja' },
  { grupo: 'Compresores Emergencias', id: 'emerNx220', label: 'NX220', col: 'EmergenciaNX220' },
  { grupo: 'Compresores Emergencias', id: 'emerIr160', label: 'IR160', col: 'EmergenciaIR160' },
  { grupo: 'Compresores Emergencias', id: 'obsEmergencias', label: 'Observación', col: 'ObservacionEmergencias' },
  { grupo: 'Compresores Decorado', id: 'decNxv55', label: 'NXV 55', col: 'DecoradoNXV55' },
  { grupo: 'Compresores Decorado', id: 'decNxv18', label: 'NXV 18', col: 'DecoradoNXV18' },
  { grupo: 'Dry Cooler', id: 'presionDryCooler', label: 'Presión de Dry Cooler', col: 'PresionDryCooler' },
  { grupo: 'Dry Cooler', id: 'temperaturaCA1', label: 'Temperatura con respecto a CA1', col: 'TemperaturaCA1' },
  { grupo: 'Dry Cooler', id: 'consumoAgua', label: 'Consumo de agua [m³]', col: 'ConsumoAgua' },
  { grupo: 'Bypass', id: 'bypassPosicion', label: 'Bypass (posición / pin)', col: 'BypassPosicion' },
  // 4 manómetros de bypass, uno por cada esquina del tablero.
  { grupo: 'Bypass', id: 'presionBypassArribaIzq', label: 'Presión arriba izquierda', col: 'PresionBypassArribaIzq' },
  { grupo: 'Bypass', id: 'presionBypassArribaDer', label: 'Presión arriba derecha', col: 'PresionBypassArribaDer' },
  { grupo: 'Bypass', id: 'presionBypassAbajoIzq', label: 'Presión abajo izquierda', col: 'PresionBypassAbajoIzq' },
  { grupo: 'Bypass', id: 'presionBypassAbajoDer', label: 'Presión abajo derecha', col: 'PresionBypassAbajoDer' },
];
// Tipo: 'operacion' (por defecto) o 'seguridad', que en pantalla se llama
// "Otros equipos" (extintores, arneses, escaleras, etc.) — Serial solo
// aplica a estos.
const INVENTARIO_EQUIPOS_BASE_COLS = ['Codificacion','Equipo','Marca','DescripcionEspecifica','Ubicacion','Tipo','Serial'];
const INVENTARIO_EQUIPOS_OBS_COLS  = ['Codificacion','Anio','Observaciones'];
// Guarda, por equipo, en qué horas se generó por última vez la orden del
// Informe Cada Trimestral — así verificarInformeTrimestralYGenerar() sabe
// cuándo ya se generó la orden y no la repite hasta el próximo múltiplo.
/** Actividades configurables de los informes periodicos. Una fila por
 *  actividad, identificada por Clave = "frecuencia|tipoEquipo" para poder
 *  reemplazar de una sola vez todas las de una combinacion.
 *
 *  Si una combinacion no tiene filas aqui, se usa el checklist por defecto
 *  que trae el codigo (INFORME_*_ACTIVIDADES). Asi el sistema funciona tal
 *  cual desde el primer dia y la configuracion es opcional. */
const INFORME_ACTIVIDADES_COLS = ['Clave', 'Frecuencia', 'TipoEquipo', 'Orden', 'Actividad', 'Descripcion'];

const INFORME_TRIMESTRAL_ESTADO_COLS = ['Equipo', 'UltimaGeneracionHoras'];
// Igual que INFORME_TRIMESTRAL_ESTADO_COLS, pero para el Informe Cada Semestral.
const INFORME_SEMESTRAL_ESTADO_COLS = ['Equipo', 'UltimaGeneracionHoras'];
// Igual que INFORME_TRIMESTRAL_ESTADO_COLS, pero para el Informe Cada Anual.
const INFORME_ANUAL_ESTADO_COLS = ['Equipo', 'UltimaGeneracionHoras'];

/** Modal centrado y amigable cuando el token de Google caduca (pasa cada
 *  ~1 hora si dejas la pestaña abierta). Reemplaza los errores técnicos en JSON. */
/** El token que usa toda la app (claves de sede, Órdenes, Inventario...)
 *  dura ~1 hora, lo entregue Google o el Apps Script de login. Antes se
 *  guardaba el PIN del operario en sessionStorage para poder pedir un token
 *  nuevo en silencio sin que volviera a escribirlo — pero eso dejaba su
 *  credencial real (no un token acotado) en texto plano durante toda la
 *  sesión de la pestaña, legible por cualquier XSS futuro en este mismo
 *  archivo o por una extensión de navegador maliciosa. Se quitó: ahora,
 *  cuando el token expira, simplemente se le pide volver a escribir su
 *  documento+PIN. */
/* La sesión dura 12 horas desde que se entró (el pase del proxy), no desde
   la última vez que se usó. Antes esta ventana decía "inactividad… para
   continuar donde estabas", pero su botón recargaba la app y lo que se
   estaba escribiendo se perdía: había que repetir el reporte. Ahora se
   vuelve a entrar aquí mismo con el PIN, sin recargar: el formulario se
   queda como estaba y basta con tocar Guardar otra vez. */
async function mostrarModalSesionExpirada() {
  if (document.getElementById('modalSesionExpirada')) return; // ya está mostrándose

  const documento = String((currentUser && currentUser.email) || '');
  const nombre = String((currentUser && currentUser.name) || documento);
  const overlay = document.createElement('div');
  overlay.id = 'modalSesionExpirada';
  overlay.className = 'ventana-fondo encima';
  overlay.innerHTML = String(html`
    <div class="ventana-caja sesion-vencida" aria-describedby="sesionExpiradaTexto">
      <div class="sesion-vencida-icono"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="13" r="8"></circle><path d="M12 9v4l2 2"></path><path d="M5 3 2 6"></path><path d="M22 6l-3-3"></path></svg></div>
      <h2 id="sesionExpiradaTitulo" class="sesion-vencida-titulo">Tu sesión expiró</h2>
      <p id="sesionExpiradaTexto" class="sesion-vencida-texto">
        Por seguridad, la sesión dura 12 horas desde que entraste.
        ${documento ? html`Escribe tu PIN para seguir: lo que tienes en pantalla se queda como está.` : html`Vuelve a entrar con tu documento y PIN.`}
      </p>
      ${documento ? html`
        <form id="sesionExpiradaForm" class="sesion-vencida-form" novalidate>
          <input type="text" name="username" autocomplete="username" value="${documento}" hidden>
          <label for="sesionExpiradaPin">PIN de ${nombre}</label>
          <input type="password" id="sesionExpiradaPin" inputmode="numeric" autocomplete="current-password" maxlength="8">
          <div id="sesionExpiradaError" class="sesion-vencida-error" role="alert"></div>
          <button type="submit" id="sesionExpiradaBtn" class="btn btn-primary ancho-total">Seguir</button>
        </form>
        <button type="button" class="btn btn-ghost btn-sm ancho-total" data-onclick="cerrarSesion()">Entrar con otro documento</button>`
      : html`<button type="button" class="btn btn-primary ancho-total" data-onclick="cerrarSesion()">Volver a iniciar sesión</button>`}
    </div>`);
  document.body.appendChild(overlay);
  const form = overlay.querySelector('#sesionExpiradaForm');
  if (form) form.addEventListener('submit', e => { e.preventDefault(); _volverAEntrarSinRecargar(documento); });
  // No se cierra con Escape: sin volver a entrar no hay cómo seguir.
  _ventanaAccesible(overlay, { titulo: overlay.querySelector('#sesionExpiradaTitulo'), escape: false, alerta: true });
  (overlay.querySelector('#sesionExpiradaPin') || overlay.querySelector('button')).focus();
}

/** "Seguir" en la ventana de sesión vencida: entra otra vez con el mismo
 *  documento y el PIN y cambia solo el pase de sesión. Si hay que crear un
 *  PIN nuevo, se recarga (lo que estaba escrito en un reporte vuelve con su
 *  borrador). */
let _volviendoAEntrar = false;
async function _volverAEntrarSinRecargar(documento) {
  const pinEl = document.getElementById('sesionExpiradaPin');
  const errorEl = document.getElementById('sesionExpiradaError');
  const btn = document.getElementById('sesionExpiradaBtn');
  if (!pinEl || _volviendoAEntrar) return;
  const pin = pinEl.value.trim();
  errorEl.textContent = '';
  if (!pin) { errorEl.textContent = 'Escribe tu PIN.'; pinEl.focus(); return; }
  _volviendoAEntrar = true;
  btn.disabled = true; btn.textContent = 'Verificando…';
  try {
    const data = await _loginPorProxy(documento, pin);
    if (!data.ok) {
      errorEl.textContent = data.error || data.mensaje || 'PIN incorrecto.';
      pinEl.value = ''; pinEl.focus();
      return;
    }
    const rolAntes = usuarioRol;
    usuarioRol = _rolValido(data.rol);
    try {
      sessionStorage.setItem('gToken', data.session);
      sessionStorage.setItem('gRol', usuarioRol);
    } catch (_) { /* almacenamiento bloqueado: el pase nuevo sirve mientras la app siga abierta */ }
    if (data.cambiarPin) { _borradorEscribirTodos(); location.reload(); return; }
    googleAccessToken = data.session;
    if (usuarioRol !== rolAntes) _aplicarRolUI();
    document.getElementById('modalSesionExpirada')?.remove();
    aviso('Listo, sigues donde estabas. Si estabas guardando algo, toca Guardar otra vez.', 'exito');
  } catch (e) {
    errorEl.textContent = e.message;
  } finally {
    _volviendoAEntrar = false;
    if (btn.isConnected) { btn.disabled = false; btn.textContent = 'Seguir'; }
  }
}

async function sheetsRequest(method, range, body) {
  if (!googleAccessToken) throw new Error('Sin token Google — vuelve a iniciar sesión');
  // Usar el nombre de hoja detectado si está disponible
  const sheetName = window._detectedSheetName || GOOGLE_CONFIG.sheetName;
  range = range.replace(GOOGLE_CONFIG.sheetName, sheetName);
  const base = `${SHEETS_API}/v4/spreadsheets/${GOOGLE_CONFIG.spreadsheetId}`;

  let url, options;
  if (method === 'GET') {
    url = `${base}/values/${encodeURIComponent(range)}`;
    options = { headers: { Authorization: 'Bearer ' + googleAccessToken } };
  } else if (method === 'APPEND') {
    url = `${base}/values/${encodeURIComponent(range)}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
    options = {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: body })
    };
  } else if (method === 'UPDATE') {
    url = `${base}/values/${encodeURIComponent(range)}?valueInputOption=RAW`;
    options = {
      method: 'PUT',
      headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ values: body })
    };
  }

  const resp = await fetch(url, options);
  if (!resp.ok) {
    const txt = await resp.text();
    let msg = `Error ${resp.status}`;
    try { const j = JSON.parse(txt); msg = j.error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    if (resp.status === 401) {
      msg = 'Token expirado — cierra sesión y vuelve a entrar';
      mostrarModalSesionExpirada();
    }
    if (resp.status === 403) msg = 'Sin permiso para escribir en este Sheet. Verifica que la API de Sheets esté habilitada y que el Sheet sea tuyo';
    throw new Error(msg);
  }
  return method === 'GET' ? resp.json() : {};
}

/** Marca "Eliminada" la fila de un registro, comprobando antes que en ese
 *  número de fila siga estando ese mismo registro (su Código). Si mientras
 *  la pantalla estaba abierta se archivó un año o se borraron filas, las de
 *  abajo se corren hacia arriba, y sin esta revisión se marcaría otro
 *  registro (auditoría D-02). */
async function _marcarFilaEliminada(hoja, colsHoja, fila) {
  const iCodigo = colsHoja.indexOf('Codigo');
  if (iCodigo >= 0 && fila.Codigo) {
    const celda = hoja + '!' + numToCol(iCodigo) + fila._row;
    const leido = await sheetsRequest('GET', celda);
    const actual = String(leido?.values?.[0]?.[0] ?? '').trim();
    if (actual !== String(fila.Codigo).trim()) {
      throw new Error('la hoja cambió desde que se abrió esta pantalla (por ejemplo, se archivó un año). Vuelve a abrirla e inténtalo otra vez.');
    }
  }
  await sheetsRequest('UPDATE', hoja + '!' + numToCol(colsHoja.indexOf('Estado')) + fila._row, [['Eliminada']]);
}

// Detecta el nombre real de la primera hoja del spreadsheet
async function detectarNombreHoja() {
  try {
    const resp = await fetch(
      `${SHEETS_API}/v4/spreadsheets/${GOOGLE_CONFIG.spreadsheetId}?fields=sheets.properties.title`,
      { headers: { Authorization: 'Bearer ' + googleAccessToken } }
    );
    if (!resp.ok) return;
    const data = await resp.json();
    const hojas = data.sheets || [];
    // Deja lista la caché de "hojas existentes" que usa crearHojaSiNoExiste()
    // (dentro de asegurarHoja) — esta misma llamada de metadata es la primera
    // que se hace al recargar la app, así que sembrarla aquí evita que cada
    // asegurarHoja() posterior (Ordenes, Tareas, HorasEquipos, los 3 Estado
    // de informes, Planes...) repita la misma petición de metadata al
    // arrancar, que era buena parte de la demora al reiniciar el sistema.
    _hojasExistentesCache = new Set(hojas.map(h => h.properties.title));
    // Buscar hoja "Ordenes" primero, si no existe usar la primera hoja
    const ordenesHoja = hojas.find(h => h.properties.title === 'Ordenes');
    window._detectedSheetName = ordenesHoja
      ? 'Ordenes'
      : (hojas[0]?.properties.title || GOOGLE_CONFIG.sheetName);
    console.log('Hoja detectada:', window._detectedSheetName);
  } catch(e) {
    console.warn('No se pudo detectar nombre de hoja:', e.message);
    window._detectedSheetName = GOOGLE_CONFIG.sheetName;
  }
}

/** "Reparar hoja" (menú lateral, solo admin): deja la pestaña Ordenes y las
 *  hojas que dependen de ella con todos sus encabezados.
 *
 *  Antes escribía la fila 1 completa con el orden de SHEETS_COLS. Si la hoja
 *  tenía las columnas en otro orden (asegurarHoja agrega las nuevas al
 *  final), cada dato quedaba debajo del encabezado equivocado. Y si no
 *  encontraba "Ordenes", usaba la primera pestaña del archivo, fuera cual
 *  fuera. Ahora solo AGREGA los encabezados que falten, al final, sin mover
 *  los que ya están, y siempre sobre la pestaña "Ordenes" (si no existe, la
 *  crea vacía). */
async function repararHoja() {
  if (!esAdmin()) { alert('Solo un administrador puede reparar las hojas.'); return; }
  if (!googleAccessToken) { alert('Debes iniciar sesión primero.'); return; }
  if (!(await confirmarAccion({
    titulo: '¿Reparar las hojas de esta sede?',
    texto: 'Se revisan Ordenes, Tareas, Repuestos, Insumos, Fotos, Novedades y Cronograma. Solo se agregan los encabezados que falten, al final de cada hoja; no se mueve ni se borra ningún dato.',
    aceptar: 'Reparar hojas' }))) return;

  const hojas = [
    [SH.ordenes, SHEETS_COLS], [SH.tareas, TAREAS_COLS], [SH.repuestos, REPUESTOS_COLS],
    [SH.insumos, INSUMOS_COLS], [SH.fotos, FOTOS_COLS], [SH.novedades, NOVEDADES_COLS],
    [SH.fotosNovedades, FOTOS_NOVEDADES_COLS], [SH.cronogramaRegistros, CRONOGRAMA_REGISTROS_COLS],
    [SH.cronogramaFotos, CRONOGRAMA_FOTOS_COLS], [SH.cronogramaAdicionales, CRONOGRAMA_ADICIONALES_COLS],
  ];
  const agregadas = [];
  try {
    for (const [nombre, cols] of hojas) {
      // Se olvida lo que se sabía de la hoja para leer su fila 1 de verdad.
      delete _cacheEncabezadosHoja[nombre];
      await crearHojaSiNoExiste(nombre);
      const antes = await _leerEncabezadosHoja(nombre);
      const despues = await asegurarHoja(nombre, cols);
      const nuevas = despues.filter(c => !antes.includes(c));
      if (nuevas.length) agregadas.push(`${nombre}: ${nuevas.join(', ')}`);
      // Las ediciones de órdenes escriben según este orden: el REAL de la hoja.
      if (nombre === SH.ordenes) window._sheetsHeaders = despues;
    }
  } catch (e) {
    alert('No se pudo terminar la revisión: ' + e.message);
    return;
  }
  window._detectedSheetName = SH.ordenes;
  alert(agregadas.length
    ? 'Listo. Se agregaron estos encabezados:\n\n' + agregadas.join('\n')
    : 'Listo. Todas las hojas ya tenían sus encabezados completos; no hubo que cambiar nada.');
  await cargarOrdenes();
}
