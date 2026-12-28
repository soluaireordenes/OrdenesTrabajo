// Planes de mantenimiento, notificaciones y horas de operación.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   PLANES DE MANTENIMIENTO Y NOTIFICACIONES
   Un plan define, por equipo, cada cuánto (Frecuencia) debe
   generarse una orden de mantenimiento preventivo. Cada vez
   que alguien abre el sistema ya autenticado en una sede, se
   revisan los planes de ESA sede: si ya pasó el intervalo
   desde la última generación (o desde FechaInicio si nunca se
   ha generado), se crea UNA orden pendiente — no una por cada
   período atrasado, para no inundar de órdenes si nadie abrió
   la app en varios días — y una notificación avisando que se
   generó sola.
══════════════════════════════════════════════ */
async function cargarPlanesMantenimiento() {
  await asegurarHoja(SH.planesMantenimiento, PLANES_MANTENIMIENTO_COLS);
  return leerHojaGenericaCacheada(SH.planesMantenimiento);
}

/* ── Horas de operación por equipo (para las frecuencias "por horas") ── */
async function cargarHorasEquipos() {
  await asegurarHoja(SH.horasEquipos, HORAS_EQUIPOS_COLS);
  return leerHojaGenericaCacheada(SH.horasEquipos);
}

/** Registra/actualiza las horas actuales de un equipo — upsert por
 *  Equipo, igual que las especificaciones de la Hoja de Vida. */
async function actualizarHorasEquipo(equipo, horas) {
  await _actualizarFilaPorClave(SH.horasEquipos, HORAS_EQUIPOS_COLS, 'Equipo', equipo, {
    HorasActuales: horas, UltimaActualizacion: new Date().toLocaleString('es-CO'),
  });
}

/* ══════════════════════════════════════════════
   HORAS DE OPERACIÓN ALIMENTADAS DESDE LOS REPORTES
   Los reportes técnicos del Cronograma se hacen cada
   4 horas y varios incluyen el horómetro del equipo.
   En vez de volver a digitar esas horas a mano en
   "Horas de Operación de Equipos", cada reporte que
   trae horas las empuja allí al guardarse — y de ahí
   se alimentan los planes y las gráficas de
   mantenimiento.

   Los secadores HOC y los drycoolers NO aparecen aquí
   porque su formulario no captura ningún horómetro;
   esos se siguen digitando a mano.
══════════════════════════════════════════════ */
// Nombre del equipo dentro del reporte → clave en la hoja HorasEquipos
// (INFORME_EQUIPOS_POR_TIPO). Son listas fijas y cortas, así que se dejan
// explícitas en vez de intentar adivinar la equivalencia por texto.
const EQUIPO_REPORTE_A_HORAS = {
  'Compresor de Alta Presión #1': 'CA1',
  'Compresor de Alta Presión #2': 'CA2',
  'Compresor de Alta Presión #3': 'CA3',
  'Compresor de Baja Presión #1': 'CB1',
  'Compresor de Baja Presión #2': 'CB2',
  'Compresor de Baja Presión #3': 'CB3',
  'Compresor de Baja Presión #4': 'CB4',
  'Compresor NXD 220': 'COMPRESOR DE EMERGENCIA NX200',
  'Compresor IR': 'COMPRESOR EMERGENCIA IR160',
  'Compresor NX V55': 'COMPRESOR DECORADO NX55',
  'Compresor NX V18': 'COMPRESOR DECORADO NX18',
  'Secador Friulair #1': 'SCB1',
  'Secador Friulair #2': 'SCB2',
  'Secador Friulair #3': 'SCB3',
  'Secador Friulair #4': 'SCB4',
  'Secador Emergencia': 'SCEMERGENCIA',
};

/** El equipo de "Horas de Operación" que corresponde al del reporte: en
 *  Zipaquirá el reporte usa otros nombres (la tabla de arriba); en
 *  Zipaquirá 2 el compresor del reporte se llama igual que en el Plan. */
function _equipoDeHorasDelReporte(equipoReporte) {
  const e = (equipoReporte || '').trim();
  if (EQUIPO_REPORTE_A_HORAS[e]) return EQUIPO_REPORTE_A_HORAS[e];
  if (_gruposCompresoresReporte(operacionActual).some(g => g.grupo && g.equipos.includes(e))) return e;
  // Una sede con su lista de equipos en los reportes (Perú, con sus
  // lecturas por formato): el código es el del Plan. Las bombas de vacío de
  // Zipaquirá (sinHorasDelPlan) no cuentan: sus otros reportes siguen igual.
  const conSusEquipos = _reportesTecnicosDe(operacionActual).gruposEquipos
    || _pestanasFormatosDe(operacionActual).some(p => !p.sinHorasDelPlan);
  return conSusEquipos && _pmGruposEquipos(operacionActual).some(g => g.equipos.includes(e)) ? e : '';
}

/** Salto maximo plausible de un horometro entre dos reportes del mismo
 *  equipo. Los compresores corren ~22 h/dia, asi que 1.000 h son unos 45
 *  dias seguidos de operacion: cubre de sobra cualquier temporada sin
 *  reportar, y a la vez atrapa los errores de digitacion reales medidos en
 *  el historico (entre 4,5% y 8,7% de las lecturas, con casos como un
 *  horometro que pasa de 15.821 a 166.881 por un digito de mas). */
const HOROMETRO_SALTO_MAXIMO = 1000;

/** Holgura (en horas) sobre lo que el equipo pudo trabajar desde la última
 *  lectura: un horómetro no puede subir más que el tiempo que pasó (un
 *  equipo trabaja como mucho una hora por hora), y la holgura cubre un
 *  reporte guardado un rato después de leído o un reloj algo corrido. */
const HOROMETRO_HOLGURA_HORAS = 24;

/** Fecha de la última lectura guardada en "Horas de Operación de Equipos"
 *  (UltimaActualizacion, escrita con toLocaleString('es-CO'), por ejemplo
 *  "9/11/2026, 2:05:12 a. m."). null si no se reconoce. */
function _fechaUltimaLecturaHoras(texto) {
  const m = String(texto || '').match(/(\d{1,2})\/(\d{1,2})\/(\d{4})\D+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([ap])?/i);
  if (!m) return null;
  let h = Number(m[4]);
  const ap = (m[7] || '').toLowerCase();
  if (ap === 'p' && h < 12) h += 12;
  if (ap === 'a' && h === 12) h = 0;
  const d = new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), h, Number(m[5]), Number(m[6] || 0));
  return isNaN(d.getTime()) ? null : d;
}

/** "hace 4 horas", "hace 3 días"… para los avisos del horómetro. */
function _haceCuanto(horas) {
  if (horas < 1) return 'hace menos de una hora';
  if (horas < 48) { const h = Math.round(horas); return `hace ${h} ${h === 1 ? 'hora' : 'horas'}`; }
  const d = Math.round(horas / 24);
  return `hace ${d} días`;
}

/** Revisa una lectura de horometro contra la ultima conocida del equipo y
 *  devuelve un aviso si no cuadra ({ titulo, texto }, ver _confirmarHorometro),
 *  o null si esta bien.
 *
 *  Un salto grande puede ser legitimo (un equipo que estuvo semanas sin
 *  reportar), asi que la decision la toma el operario; lo que no puede
 *  pasar es que un tecleo malo entre sin que nadie lo note, porque estas
 *  horas mueven las barras del cronograma y disparan las ordenes de
 *  trabajo. Si el salto es imposible para el tiempo que paso, el aviso
 *  trae imposible: true y _confirmarHorometro pide escribirlo otra vez. */
async function _avisoHorometro(equipoReporte, valor) {
  if (valor === undefined || valor === null || String(valor).trim() === '') return null; // sin horómetro no hay nada que comparar
  const clave = _equipoDeHorasDelReporte(equipoReporte);
  const nuevo = Number(String(valor).replace(',', '.'));
  if (!clave || !isFinite(nuevo)) return null;
  let anterior = null, fechaAnterior = null;
  try {
    const filas = await cargarHorasEquipos();
    const fila = (filas || []).find(f => f.Equipo === clave);
    const n = fila ? Number(fila.HorasActuales) : NaN;
    if (isFinite(n) && n > 0) anterior = n;
    fechaAnterior = fila ? _fechaUltimaLecturaHoras(fila.UltimaActualizacion) : null;
  } catch (_) { return null; }   // sin dato previo con que comparar, no se estorba
  if (anterior === null) return null;

  const fmt = n => n.toLocaleString('es-CO');
  const lecturas = `Última lectura registrada: ${fmt(anterior)} h\nLa que estás guardando: ${fmt(nuevo)} h\n\n`;
  if (nuevo < anterior) {
    return { titulo: `El horómetro de ${equipoReporte} no debería bajar`,
             texto: lecturas + 'Verifica el número en el equipo.' };
  }
  // Un salto que el equipo no pudo haber trabajado en el tiempo que pasó
  // desde la última lectura es, casi seguro, un dígito mal escrito (como el
  // 31.832 que entró por 21.832 y creó una orden trimestral antes de
  // tiempo). Con "Guardar de todas formas" se colaba igual; aquí hay que
  // volver a escribir el número mirando el equipo.
  if (fechaAnterior) {
    const horasPasadas = Math.max(0, (Date.now() - fechaAnterior.getTime()) / 3600000);
    const posible = Math.round(horasPasadas) + HOROMETRO_HOLGURA_HORAS;
    const subio = nuevo - anterior;
    if (subio > posible) {
      return { imposible: true, nuevo,
               titulo: `El horómetro de ${equipoReporte} no pudo subir tanto`,
               texto: `Última lectura: ${fmt(anterior)} h (${_haceCuanto(horasPasadas)}). La que estás guardando: ${fmt(nuevo)} h, `
                 + `${fmt(subio)} h más, y en ese tiempo el equipo pudo trabajar como mucho ${fmt(posible)} h.\n\n`
                 + 'Mira el horómetro en el equipo y escríbelo otra vez para confirmarlo.' };
    }
  }
  if (nuevo - anterior > HOROMETRO_SALTO_MAXIMO) {
    return { titulo: `El horómetro de ${equipoReporte} subió ${fmt(nuevo - anterior)} h de una vez`,
             texto: lecturas + 'Si el equipo estuvo mucho tiempo sin reportarse puede ser correcto; si no, revisa que no sobre o falte un dígito.' };
  }
  return null;
}

/** Revisa el horómetro antes de guardar un reporte y pregunta lo que haga
 *  falta. Devuelve true si se puede guardar.
 *  - Que baja o que sube mucho (pero es posible): basta con aceptar.
 *  - Que sube más de lo que el equipo pudo trabajar: hay que volver a
 *    escribirlo, y solo se guarda si coincide con el del reporte. */
async function _confirmarHorometro(equipoReporte, valor) {
  const aviso = await _avisoHorometro(equipoReporte, valor);
  if (!aviso) return true;
  if (!aviso.imposible) {
    return confirmarAccion({ titulo: aviso.titulo, texto: aviso.texto, aceptar: 'Guardar de todas formas', cancelar: 'Revisar el número' });
  }
  // Se acepta con punto o coma de miles ("21.832"), como se suele escribir.
  const num = v => {
    const t = String(v || '').trim().replace(/\s/g, '');
    if (Number.isInteger(aviso.nuevo) && /^\d{1,3}([.,]\d{3})+$/.test(t)) return Number(t.replace(/[.,]/g, ''));
    return Number(t.replace(',', '.'));
  };
  const respuesta = await pedirDatos({
    titulo: aviso.titulo, texto: aviso.texto,
    campos: [{ nombre: 'horometro', etiqueta: 'Horómetro que ves en el equipo', tipo: 'number', requerido: true, placeholder: 'Escríbelo otra vez' }],
    aceptar: 'Confirmar y guardar', cancelar: 'Corregir el número',
    validar: d => num(d.horometro) === aviso.nuevo ? null
      : `No coincide con el del reporte (${aviso.nuevo.toLocaleString('es-CO')} h). Si el del equipo es otro, toca "Corregir el número" y cámbialo en el reporte.`,
  });
  return !!respuesta;
}

/** Empuja a "Horas de Operación de Equipos" el horómetro que acaba de
 *  registrar un reporte. Nunca bloquea ni revierte el guardado del
 *  reporte: si algo falla (sin permisos, sin red), solo queda avisado en
 *  consola y las horas se pueden digitar a mano como siempre.
 *  Devuelve el nombre del equipo actualizado, o '' si no aplicaba. */
async function _sincronizarHorasDesdeReporte(equipoReporte, horas) {
  try {
    const clave = _equipoDeHorasDelReporte(equipoReporte);
    const n = Number(horas);
    // Solo horómetros creíbles: un valor vacío, no numérico o negativo se
    // ignora en silencio (el reporte igual ya quedó guardado).
    if (!clave || !isFinite(n) || n <= 0) return '';
    await actualizarHorasEquipo(clave, String(n));
    return clave;
  } catch (e) {
    console.warn('No se pudieron actualizar las horas del equipo:', e.message);
    return '';
  }
}

/** Importa de una sola vez el Programa de Mantenimiento 2026 real de
 *  Zipaquirá (PLAN_2026_ZIPAQUIRA + HORAS_INICIALES_2026_ZIPAQUIRA) a las
 *  hojas PlanesMantenimiento y HorasEquipos. Usa un solo appendHoja con
 *  todas las filas (en vez de un registrarPlanMantenimiento por fila) para
 *  que sean 1-2 llamadas a la API en lugar de más de cien. Se protege
 *  contra reimportar dos veces revisando si ya existe algún plan con ID
 *  que empiece por "PLAN2026-". */
async function importarPlan2026Zipaquira() {
  // Orden REAL de columnas de la hoja — ver comentario en
  // _actualizarFilaPorClave sobre por qué no basta con la constante local.
  const cols = await asegurarHoja(SH.planesMantenimiento, PLANES_MANTENIMIENTO_COLS);

  // Si ya había una importación anterior (por ejemplo, una hecha antes de
  // corregir el bug de desalineación de columnas), la desactiva en vez de
  // bloquear el reintento — así no hay que borrar nada a mano en el Sheet.
  const planesExistentes = await cargarPlanesMantenimiento();
  const anteriores = planesExistentes.filter(p => (p.ID || '').startsWith('PLAN2026-') && p.Activo !== 'NO');
  for (const p of anteriores) {
    await _actualizarFilaPorClave(SH.planesMantenimiento, PLANES_MANTENIMIENTO_COLS, 'ID', p.ID, { Activo: 'NO' });
  }

  const runId = Date.now();
  const hoyStr = _isoLocal(new Date());
  const filas = PLAN_2026_ZIPAQUIRA.map((p, i) => cols.map(c => {
    if (c === 'ID') return 'PLAN2026-' + runId + '-' + String(i + 1).padStart(3, '0');
    if (c === 'Equipo') return p.equipo;
    if (c === 'TipoMantenimiento') return 'Preventivo';
    if (c === 'TipoFrecuencia') return p.tipoFrecuencia;
    if (c === 'Frecuencia') return p.frecuencia;
    if (c === 'FechaInicio') return p.tipoFrecuencia === 'calendario' ? hoyStr : '';
    if (c === 'UltimaGeneracion' || c === 'UltimaGeneracionHoras') return '';
    if (c === 'Descripcion') return p.descripcion;
    if (c === 'Responsable') return p.responsable;
    if (c === 'Activo') return 'SI';
    return '';
  }));
  await appendHoja(SH.planesMantenimiento, filas);

  // Una sola pasada por la hoja para todos los equipos, en vez de un
  // actualizarHorasEquipo() por equipo (que releía y reescribía la hoja
  // completa cada vez).
  const ahora = new Date().toLocaleString('es-CO');
  const cambiosHoras = {};
  for (const [equipo, horas] of Object.entries(HORAS_INICIALES_2026_ZIPAQUIRA)) {
    cambiosHoras[equipo] = { HorasActuales: horas, UltimaActualizacion: ahora };
  }
  await _actualizarFilasPorClaveEnLote(SH.horasEquipos, HORAS_EQUIPOS_COLS, 'Equipo', cambiosHoras);

  return { planes: filas.length, equiposConHoras: Object.keys(HORAS_INICIALES_2026_ZIPAQUIRA).length, reemplazados: anteriores.length };
}

async function cargarNotificaciones() {
  await asegurarHoja(SH.notificaciones, NOTIFICACIONES_COLS);
  // Si dos celulares dejaron la misma a la vez (mismo ID), cuenta una.
  const vistas = new Set();
  return (await leerHojaGenerica(SH.notificaciones)).filter(n => !n.ID || (!vistas.has(n.ID) && vistas.add(n.ID)));
}

async function registrarNotificacion(mensaje, numeroOrden, equipo) {
  await asegurarHoja(SH.notificaciones, NOTIFICACIONES_COLS);
  const fila = [
    'NOTIF-' + Date.now() + '-' + Math.floor(Math.random() * 1000),
    new Date().toLocaleString('es-CO'),
    mensaje, numeroOrden || '', equipo || '',
  ];
  await appendHoja(SH.notificaciones, [fila]);
}

// ── Estado de "leída" — se guarda solo en este navegador (localStorage),
//    por sede, para no tener que escribir a Sheets cada vez que alguien
//    abre la campanita. ──
function _notifLeidasKey() { return 'notifLeidas_' + operacionActual; }
function _idsNotificacionesLeidas() {
  try { return JSON.parse(localStorage.getItem(_notifLeidasKey()) || '[]'); }
  catch (e) { return []; }
}
function marcarNotificacionLeida(id) {
  const leidas = new Set(_idsNotificacionesLeidas());
  leidas.add(id);
  try { localStorage.setItem(_notifLeidasKey(), JSON.stringify([...leidas])); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
}
function marcarTodasNotificacionesLeidas(ids) {
  const leidas = new Set(_idsNotificacionesLeidas());
  ids.forEach(id => leidas.add(id));
  try { localStorage.setItem(_notifLeidasKey(), JSON.stringify([...leidas])); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
}

/** Revisa los planes de mantenimiento de la sede activa y genera UNA
 *  orden pendiente por cada uno que ya cumplió su frecuencia — de
 *  calendario (por fecha) o por horas de operación del equipo. Se llama
 *  al abrir la app ya autenticado (ver arranque de la app). */
async function verificarPlanesMantenimientoYGenerar() {
  let planes;
  try { planes = await cargarPlanesMantenimiento(); }
  catch (e) { console.warn('No se pudo revisar planes de mantenimiento:', e.message); return; }
  if (!planes.length) return;

  let horasEquipos = [];
  if (planes.some(p => (p.TipoFrecuencia || 'calendario') === 'horas')) {
    try { horasEquipos = await cargarHorasEquipos(); }
    catch (e) { console.warn('No se pudieron cargar las horas de equipos:', e.message); }
  }
  function horasDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    if (!fila || fila.HorasActuales === '') return null;
    const n = Number(fila.HorasActuales);
    return isNaN(n) ? null : n;
  }

  const hoy = new Date(); hoy.setHours(0, 0, 0, 0);
  const hoyStr = _isoLocal(hoy);
  // Números ya usados en este lote: las órdenes se arman todas en
  // memoria antes de subirlas, así que todavía no están en allOrdenes
  // y generarNumeroOrdenUnico no las vería.
  const numerosDelLote = new Set();

  for (const plan of planes) {
    if (!plan.ID || plan.Activo === 'NO') continue;
    const esPorHoras = (plan.TipoFrecuencia || 'calendario') === 'horas';

    let debeGenerar = false;
    let etiquetaFrecuencia = '';
    let actualizacionPlan = null;

    if (esPorHoras) {
      const intervalo = Number(plan.Frecuencia);
      if (!intervalo || intervalo <= 0) continue;
      const horasActuales = horasDe(plan.Equipo);
      if (horasActuales === null) continue; // sin horas registradas para este equipo — no se puede evaluar

      const baseHoras = plan.UltimaGeneracionHoras !== '' ? Number(plan.UltimaGeneracionHoras) : 0;
      if (horasActuales >= baseHoras + intervalo) {
        debeGenerar = true;
        etiquetaFrecuencia = `cada ${intervalo} horas`;
        actualizacionPlan = { UltimaGeneracionHoras: String(horasActuales) };
      }
    } else {
      const freq = FRECUENCIAS_PLAN.find(f => f.key === (plan.Frecuencia || '').toLowerCase());
      if (!freq) continue;
      const fechaBase = _fechaLocalDesdeString(plan.UltimaGeneracion || plan.FechaInicio);
      if (isNaN(fechaBase)) continue;
      const proxima = new Date(fechaBase);
      proxima.setDate(proxima.getDate() + freq.dias);
      if (proxima <= hoy) {
        debeGenerar = true;
        etiquetaFrecuencia = freq.nombre.toLowerCase();
        actualizacionPlan = { UltimaGeneracion: hoyStr };
      }
    }

    if (!debeGenerar) continue;

    try {
      const numOrden = generarNumeroOrdenUnico(numerosDelLote);
      const nuevaOrden = {
        id: numOrden, NumeroOrden: numOrden,
        Title: plan.Descripcion || ('Mantenimiento (' + etiquetaFrecuencia + ') — ' + plan.Equipo),
        Equipo: plan.Equipo,
        TipoMantenimiento: plan.TipoMantenimiento || 'Preventivo',
        Prioridad: 'Media', Estado: 'Pendiente',
        Responsable: plan.Responsable || '',
        FechaInicio: hoyStr,
        FechaCreacion: new Date().toISOString(),
        CreadaAutomaticamente: 'SI', PlanId: plan.ID,
        tareas: [], repuestos: [], insumos: [],
      };

      allOrdenes.push(nuevaOrden);
      guardarLocal();
      await guardarOrdenEnSheets(nuevaOrden);
      await _actualizarFilaPorClave(SH.planesMantenimiento, PLANES_MANTENIMIENTO_COLS, 'ID', plan.ID, actualizacionPlan);
      await registrarNotificacion(
        `Se generó automáticamente la orden ${numOrden} para ${plan.Equipo} (mantenimiento ${etiquetaFrecuencia}).`,
        numOrden, plan.Equipo
      );
    } catch (e) {
      console.warn('No se pudo generar la orden automática del plan', plan.ID, e.message);
    }
  }

  actualizarBadgeNotificaciones();
}

/** Revisa un informe periódico "por horas" (Trimestral, Semestral...)
 *  contra las horas reales de cada equipo, y genera UNA orden con todas
 *  las tareas del checklist cada vez que un equipo cruza un múltiplo del
 *  intervalo. No depende de un plan importado — el checklist vive en el
 *  propio código/sección, y el único estado que se guarda es en qué
 *  horas se generó la última orden por equipo (para no repetirla hasta
 *  el próximo múltiplo). Usado por verificarInformeTrimestralYGenerar()
 *  y verificarInformeSemestralYGenerar(). */
/** Devuelve, por tipo de equipo, las actividades que deben ir en la orden
 *  de esa frecuencia: las que el usuario configuro en la hoja
 *  InformeActividades o, si no configuro ninguna para esa combinacion, el
 *  checklist por defecto del codigo.
 *
 *  El respaldo importa: sin el, dejar la configuracion vacia generaria
 *  ordenes sin ninguna tarea, que es peor que la lista por defecto. */
async function _resolverActividadesInforme(frecuencia, defaultsPorTipo) {
  let filas = [];
  try {
    await asegurarHoja(SH.informeActividades, INFORME_ACTIVIDADES_COLS);
    filas = await leerHojaGenericaCacheada(SH.informeActividades) || [];
  } catch (e) {
    console.warn('No se pudo leer la configuración de actividades:', e.message);
    return defaultsPorTipo;
  }
  const out = {};
  INFORME_TIPOS_EQUIPO.forEach(({ tipo }) => {
    const propias = filas
      .filter(f => f.Frecuencia === frecuencia && f.TipoEquipo === tipo && (f.Actividad || '').trim())
      .sort((a, b) => Number(a.Orden || 0) - Number(b.Orden || 0))
      .map(f => ({ actividad: (f.Actividad || '').trim(), descripcion: (f.Descripcion || '').trim() }));
    out[tipo] = propias.length ? propias : defaultsPorTipo[tipo];
  });
  return out;
}

async function _verificarInformePeriodicoYGenerar({ nombre, frecuencia, tituloCorto, actividadesPorTipo, marcas, hojaEstado, colsEstado, equiposYaConOrden }) {
  if (!_pmGeneraOrdenesAutomaticas(operacionActual)) return { creadas: 0, sembradas: 0, error:'Los informes por horas solo aplican a Zipaquirá (operación actual: ' + operacionActual + ').' };

  // Set compartido entre las tres frecuencias en una misma revisión: guarda
  // los equipos a los que YA se les generó una orden de mayor jerarquía en
  // este arranque, para no crearles otra menor encima (ver más abajo). Si se
  // llama la función suelta, cada frecuencia trae el suyo y no cambia nada.
  if (!equiposYaConOrden) equiposYaConOrden = new Set();

  let horasEquipos, estado;
  try {
    [horasEquipos, estado] = await Promise.all([
      cargarHorasEquipos(),
      asegurarHoja(hojaEstado, colsEstado).then(() => leerHojaGenericaCacheada(hojaEstado)),
    ]);
  } catch (e) {
    console.warn(`No se pudo revisar el ${nombre}:`, e.message);
    return { creadas: 0, sembradas: 0, error: e.message };
  }

  // Los equipos sin fuente real de horas (Secadores/Dry Coolers/Tornillo,
  // por ahora) se tratan como 0 h — nunca cruzan el intervalo, así que no
  // generan orden automática hasta tener de dónde leer sus horas reales.
  function horasDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    const n = fila ? Number(fila.HorasActuales) : 0;
    return isNaN(n) ? 0 : n;
  }

  // Arma en memoria TODAS las órdenes que tocan (puede ser más de un
  // equipo cruzando el intervalo al mismo tiempo) y las cambios de base de
  // cada una, y las guarda todas en un solo viaje por hoja al final — en
  // vez de repetir guardarOrdenEnSheets + actualización de estado +
  // notificación equipo por equipo, lo que multiplica las peticiones a
  // Sheets y agota la cuota por minuto cuando varios equipos cruzan su
  // intervalo a la vez (ej. justo después de digitar las horas de todos
  // los equipos por primera vez).
  const actividadesResueltas = await _resolverActividadesInforme(frecuencia, actividadesPorTipo);

  // Hora base: desde donde empieza a contar el sistema para este equipo.
  // Sin ella se asumiria 0 y se generarian ordenes de mantenimientos ya
  // hechos antes de que el equipo entrara al sistema.
  function horaBaseDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    const n = fila ? Number(fila.HoraBaseInformes) : 0;
    return isFinite(n) && n > 0 ? n : 0;
  }

  // Identidades de las ordenes automaticas que ya existen. allOrdenes trae
  // las de Google Sheets, que se cargan antes de esta revision.
  const yaGeneradas = new Set(
    (allOrdenes || []).map(o => o && o.OrigenInforme).filter(Boolean)
  );

  // Números ya usados en este lote: las órdenes se arman todas en
  // memoria antes de subirlas, así que todavía no están en allOrdenes
  // y generarNumeroOrdenUnico no las vería.
  const numerosDelLote = new Set();
  const nuevasOrdenes = [];
  const cambiosEstado = {};
  for (const { tipo } of INFORME_TIPOS_EQUIPO) {
    const actividades = actividadesResueltas[tipo];
    if (!actividades || !actividades.length) continue;
    for (const equipo of INFORME_EQUIPOS_POR_TIPO[tipo]) {
      const horasActuales = horasDe(equipo);

      const filaEstado = estado.find(f => f.Equipo === equipo);
      const tieneBaseGuardada = !!(filaEstado && filaEstado.UltimaGeneracionHoras !== '' && filaEstado.UltimaGeneracionHoras !== undefined);
      const baseGuardada = tieneBaseGuardada ? Number(filaEstado.UltimaGeneracionHoras) : 0;
      const horaBaseUsuario = horaBaseDe(equipo);
      const meta = _ultimaMarcaCumplida(horasActuales, marcas);

      // Si la base quedó pegada por encima de las horas reales (horómetro
      // tecleado de más y corregido luego), se baja a la última marca real
      // cumplida y se persiste la corrección — así el próximo mantenimiento
      // vuelve a caer donde toca en vez de en un número lejano.
      const baseHoras = _baseMantenimientoSaneada(baseGuardada, horasActuales, marcas);
      if (baseHoras !== baseGuardada) cambiosEstado[equipo] = { UltimaGeneracionHoras: String(baseHoras) };

      // Primera vez que el sistema ve este equipo y el usuario no le puso
      // hora base: se SIEMBRA la base con las horas que ya trae y no se
      // genera nada. Si no, un equipo que entra con 24.000 horas recibiria
      // de entrada una orden por la ultima marca cumplida, de un
      // mantenimiento que seguramente ya se hizo. El usuario puede luego
      // corregir la hora base en Configuracion.
      if (!tieneBaseGuardada && !horaBaseUsuario) {
        if (meta !== null) cambiosEstado[equipo] = { UltimaGeneracionHoras: String(meta) };
        continue;
      }

      // Nunca por debajo de la hora base que definio el usuario, ni de la
      // ultima marca ya generada.
      const desde = Math.max(baseHoras, horaBaseUsuario);
      if (meta === null) continue;
      if (meta <= desde) {
        // La hora base ya cubre esta marca: no toca orden, pero el estado
        // tiene que quedar en ella. Si se queda atrás, Plan muestra
        // "¡Toca ya!" en una marca que nunca va a generar orden.
        if (baseHoras < meta) cambiosEstado[equipo] = { UltimaGeneracionHoras: String(meta) };
        continue;
      }

      // Segundo candado, independiente del estado: si ya existe una orden
      // para esta frecuencia, este equipo y esta marca, no se crea otra.
      // Sin esto, cualquier fallo despues de escribir la orden (por
      // ejemplo al guardar sus tareas) dejaba el estado sin avanzar y el
      // siguiente arranque creaba un duplicado — y asi cada vez, hasta que
      // una corrida lograra terminar completa. El estado sí avanza a esa
      // marca: la orden ya está hecha. Antes se quedaba atrás (por ejemplo,
      // si después se guardaba una hora base menor) y Plan seguía mostrando
      // "¡Toca ya!" en una marca ya atendida.
      const origen = frecuencia + '|' + equipo + '|' + meta;
      if (yaGeneradas.has(origen)) {
        cambiosEstado[equipo] = { UltimaGeneracionHoras: String(meta) };
        continue;
      }
      yaGeneradas.add(origen);

      // Este equipo cumplió una marca nueva de esta frecuencia: su estado
      // avanza SIEMPRE, se cree la orden o no. Así, cuando la orden la genera
      // otra frecuencia (ver abajo), esta no vuelve a dispararse después.
      cambiosEstado[equipo] = { UltimaGeneracionHoras: String(meta) };

      // Las marcas de las tres frecuencias NUNCA coinciden (2.000+4.000k /
      // 4.000+8.000k / 8.000k son valores distintos entre sí), así que en cada
      // momento hay una sola marca que toca: la MÁS RECIENTE que cruzó el
      // equipo. Si al registrar las horas se cruzan varias de golpe, manda la
      // de más horas —la que corresponde "ahora"—, no la de mayor jerarquía:
      // a las 27.770 h la marca más reciente es 26.000 (trimestral), no la
      // anual de 24.000 (esa ya pasó) ni la anual siguiente de 32.000 (aún no
      // llega). Las demás frecuencias solo avanzan su estado (arriba) y
      // dispararán cuando su propia marca sea la más reciente.
      const metaMasReciente = Math.max(...Object.values(INFORME_MARCAS)
        .map(mk => _ultimaMarcaCumplida(horasActuales, mk) ?? -Infinity));
      if (meta !== metaMasReciente) continue;
      // Salvaguarda extra: nunca dos órdenes para el mismo equipo en una
      // misma revisión (la marca más reciente ya es única, esto solo blinda).
      if (equiposYaConOrden.has(equipo)) continue;
      equiposYaConOrden.add(equipo);

      const numOrden = generarNumeroOrdenUnico(numerosDelLote);
      nuevasOrdenes.push({
        id: numOrden, NumeroOrden: numOrden,
        Title: tituloCorto + ' ' + equipo,
        Equipo: equipo,
        TipoMantenimiento: 'Preventivo',
        Prioridad: 'Media', Estado: 'Pendiente',
        Responsable: '',
        FechaInicio: _isoLocal(new Date()),
        FechaCreacion: new Date().toISOString(),
        CreadaAutomaticamente: 'SI',
        OrigenInforme: origen,
        tareas: actividades.map(a => ({ descripcion: a.descripcion ? a.actividad + ': ' + a.descripcion : a.actividad, ok: false })),
        repuestos: [], insumos: [],
        _metaHoras: meta,   // solo para el texto de la notificación
      });
    }
  }

  // La siembra de bases ocurre aunque no se genere ninguna orden, y hay
  // que persistirla o se volveria a sembrar en cada inicio de sesion.
  if (!nuevasOrdenes.length) {
    const sembradas = Object.keys(cambiosEstado).length;
    if (sembradas) {
      try { await _actualizarFilasPorClaveEnLote(hojaEstado, colsEstado, 'Equipo', cambiosEstado); }
      catch (e) {
        console.warn(`No se pudo sembrar la base del ${nombre}:`, e.message);
        return { creadas: 0, sembradas: 0, error: e.message };
      }
    }
    return { creadas: 0, sembradas, error: null };
  }

  // Dos celulares que abren la app al mismo tiempo hacen esta misma cuenta y
  // los dos crearían la orden. Se toma el candado de la sede (el mismo del
  // inventario) y, ya con él, se vuelve a leer qué órdenes automáticas hay
  // en la hoja: las que otro alcanzó a crear se descartan aquí.
  let candado = null;
  const hojaCandado = _invSpreadsheetId(operacionActual);
  try { candado = await _invAdquirirLock(hojaCandado); }
  catch (e) { console.warn('Órdenes automáticas sin candado (se sigue con la relectura):', e.message); }
  try {
    const yaEnLaHoja = await _origenesInformeEnSheets();
    for (let i = nuevasOrdenes.length - 1; i >= 0; i--) {
      if (yaEnLaHoja.has(nuevasOrdenes[i].OrigenInforme)) nuevasOrdenes.splice(i, 1);
    }
    if (nuevasOrdenes.length) {
      nuevasOrdenes.forEach(o => allOrdenes.push(o));
      guardarLocal();
      await guardarOrdenesEnSheetsEnLote(nuevasOrdenes);
    }
  } catch (e) {
    console.warn(`No se pudieron guardar las órdenes automáticas del ${nombre}:`, e.message);
    actualizarBadgeNotificaciones();
    return { creadas: 0, sembradas: 0, error: e.message };
  } finally {
    if (candado) await _invLiberarLock(hojaCandado, candado);
  }

  // El estado y las notificaciones van APARTE del guardado de la orden y
  // cada uno en su propio try: son pasos posteriores, y que uno falle no
  // debe impedir el otro ni dejar el estado a medias. Que la orden no se
  // duplique ya no depende de que esto salga bien — de eso se encarga la
  // marca OrigenInforme.
  try {
    await _actualizarFilasPorClaveEnLote(hojaEstado, colsEstado, 'Equipo', cambiosEstado);
  } catch (e) {
    console.warn(`No se pudo avanzar el estado del ${nombre}:`, e.message);
  }

  try {
    await asegurarHoja(SH.notificaciones, NOTIFICACIONES_COLS);
    const filasNotif = nuevasOrdenes.map(o => [
      'NOTIF-' + Date.now() + '-' + Math.floor(Math.random() * 1000) + '-' + o.NumeroOrden,
      new Date().toLocaleString('es-CO'),
      `Se generó automáticamente la orden ${o.NumeroOrden} para ${o.Equipo} (${nombre}, al cumplir las ${Number(o._metaHoras).toLocaleString('es-CO')} horas).`,
      o.NumeroOrden, o.Equipo,
    ]);
    await appendHoja(SH.notificaciones, filasNotif);
  } catch (e) {
    console.warn(`No se pudo notificar la generación del ${nombre}:`, e.message);
  }

  actualizarBadgeNotificaciones();
  return { creadas: nuevasOrdenes.length, sembradas: 0, error: null };
}

/** Las marcas OrigenInforme de las órdenes automáticas que ya están en la
 *  hoja de Órdenes, leídas en el momento (no de la copia en memoria). */
async function _origenesInformeEnSheets() {
  const cols = await asegurarHoja(SH.ordenes, SHEETS_COLS);
  const idx = cols.indexOf('OrigenInforme');
  if (idx < 0) return new Set();
  const letra = numToCol(idx);
  const resp = await fetch(SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId + '/values/'
    + encodeURIComponent(SH.ordenes + '!' + letra + ':' + letra), { headers: { Authorization: 'Bearer ' + googleAccessToken } });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
  if (!resp.ok) throw new Error('No se pudo leer la hoja de Órdenes (HTTP ' + resp.status + ')');
  const d = await resp.json();
  return new Set((d.values || []).slice(1).map(f => String((f && f[0]) || '')).filter(Boolean));
}

/* ── ¿Hace falta revisar los informes por horas en esta carga? ──
 *  Las tres revisiones cuestan del orden de 18 peticiones a Sheets, y
 *  todos los operarios comparten un mismo usuario de Google (el token lo
 *  emite el Apps Script del login), así que esa cuota por minuto es una
 *  sola para toda la planta: repetirlas en cada carga de página es lo que
 *  la agotaba cuando varios entraban a la vez.
 *
 *  Lo único que puede hacer que una orden se venza es que cambien las
 *  horas de un equipo o su hora base. Así que se guarda una huella de esos
 *  datos y, si no cambió nada desde la última revisión completa en este
 *  dispositivo, no hay nada que revisar. La huella sale de la caché que
 *  acaba de llenar _precargarHojasEnCache, o sea que comprobarlo no cuesta
 *  ni una petición.
 *
 *  Ante cualquier duda se revisa: dejar de generar una orden es mucho peor
 *  que gastar unas peticiones de más. */
const HUELLA_HORAS_CLAVE = 'informesHuellaHoras';

function _huellaDeHoras(filas) {
  return (filas || [])
    .map(f => [f.Equipo, f.HorasActuales, f.HoraBaseInformes].join('~'))
    .sort()
    .join('|');
}

// Sube este número cuando cambie cómo decide la revisión, para que cada
// equipo la vuelva a correr una vez aunque las horas no hayan cambiado.
// 2: la revisión adelanta el estado de las marcas que ya tienen orden o que
// cubre la hora base (los "¡Toca ya!" que no se quitaban).
const VERSION_REVISION_INFORMES = 2;

async function _revisionInformesPendiente() {
  try {
    const horas = _huellaDeHoras(await leerHojaGenericaCacheada(SH.horasEquipos));
    if (!horas) return { revisar: true, huella: null };  // sin datos: revisar
    const huella = 'v' + VERSION_REVISION_INFORMES + '#' + horas;
    const guardada = localStorage.getItem(HUELLA_HORAS_CLAVE + ':' + operacionActual);
    return { revisar: huella !== guardada, huella };
  } catch (e) {
    return { revisar: true, huella: null };
  }
}

/** Solo se recuerda la huella cuando las TRES revisiones terminaron sin
 *  error. Si una falló a medias (sin red, cuota agotada), la próxima carga
 *  tiene que volver a intentarlo. */
function _recordarRevisionInformes(huella, resultados) {
  if (!huella) return;
  if (!resultados.every(r => r && !r.error)) return;
  try { localStorage.setItem(HUELLA_HORAS_CLAVE + ':' + operacionActual, huella); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
}

function verificarInformeTrimestralYGenerar(equiposYaConOrden) {
  return _verificarInformePeriodicoYGenerar({
    nombre: 'Informe Cada Trimestral',
    frecuencia: 'trimestral',
    tituloCorto: 'Mantenimiento Trimestral',
    actividadesPorTipo: INFORME_TRIMESTRAL_ACTIVIDADES_POR_TIPO,
    marcas: INFORME_MARCAS.trimestral,
    hojaEstado: SH.informeTrimestralEstado,
    colsEstado: INFORME_TRIMESTRAL_ESTADO_COLS,
    equiposYaConOrden,
  });
}

function verificarInformeSemestralYGenerar(equiposYaConOrden) {
  return _verificarInformePeriodicoYGenerar({
    nombre: 'Informe Cada Semestral',
    frecuencia: 'semestral',
    tituloCorto: 'Mantenimiento Semestral',
    actividadesPorTipo: INFORME_SEMESTRAL_ACTIVIDADES_POR_TIPO,
    marcas: INFORME_MARCAS.semestral,
    hojaEstado: SH.informeSemestralEstado,
    colsEstado: INFORME_SEMESTRAL_ESTADO_COLS,
    equiposYaConOrden,
  });
}

function verificarInformeAnualYGenerar(equiposYaConOrden) {
  return _verificarInformePeriodicoYGenerar({
    nombre: 'Informe Cada Anual',
    frecuencia: 'anual',
    tituloCorto: 'Mantenimiento Anual',
    actividadesPorTipo: INFORME_ANUAL_ACTIVIDADES_POR_TIPO,
    marcas: INFORME_MARCAS.anual,
    hojaEstado: SH.informeAnualEstado,
    colsEstado: INFORME_ANUAL_ESTADO_COLS,
    equiposYaConOrden,
  });
}

let _ultimasNotificacionesCache = [];

/** Abre/cierra el dropdown de notificaciones del header. */
/** Abre/cierra la ventana grande de Notificaciones (antes era un dropdown
 *  chiquito colgando de la campanita; ahora se ve completa en pantalla). */
async function toggleDropdownNotificaciones() {
  const dd = document.getElementById('dropdownNotificaciones');
  if (!dd) return;
  const abrir = dd.style.display !== 'flex';
  dd.style.display = abrir ? 'flex' : 'none';
  document.body.style.overflow = abrir ? 'hidden' : '';
  if (abrir) await _renderDropdownNotificaciones();
}

async function _renderDropdownNotificaciones() {
  const panel = document.getElementById('notificacionesPanelInterno');
  if (!panel) return;
  panel.innerHTML = '<div style="padding:60px 20px;text-align:center;color:var(--text3);font-size:16px">Cargando…</div>';

  let notifs;
  try { notifs = await cargarNotificaciones(); }
  catch (e) {
    panel.innerHTML = `<div style="padding:60px 20px;text-align:center;color:var(--warn-tx);font-size:14px">${esc(e.message)}</div>`;
    return;
  }
  _ultimasNotificacionesCache = notifs;
  notifs.reverse(); // la hoja va en orden de llegada: la más reciente arriba
  const leidas = new Set(_idsNotificacionesLeidas());

  const cabecera = `
    <div style="padding:20px 26px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;gap:12px;position:sticky;top:0;background:var(--surface);z-index:1;border-radius:12px 12px 0 0">
      <div style="font-weight:800;font-size:18px;color:var(--brand)">Notificaciones</div>
      <div style="display:flex;align-items:center;gap:18px">
        <span data-onclick="marcarTodasNotificacionesLeidasClick()" style="font-weight:600;font-size:13px;color:var(--accent2-tx);cursor:pointer">Marcar todas como leídas</span>
        <button data-onclick="toggleDropdownNotificaciones()" title="Cerrar" style="background:none;border:none;color:var(--text3);cursor:pointer;font-size:24px;line-height:1;padding:0">×</button>
      </div>
    </div>`;

  if (!notifs.length) {
    panel.innerHTML = cabecera + _estadoVacio({ icono: 'campana', titulo: 'No hay notificaciones', detalle: 'Cuando el sistema tenga un aviso para ti, aparecerá aquí.' });
    return;
  }

  panel.innerHTML = cabecera + notifs.map(n => {
    const noLeida = !leidas.has(n.ID);
    return `<div data-onclick="marcarNotificacionLeida(${_jsArg(n.ID)}); actualizarBadgeNotificaciones(); _fondo(this, 'transparent'); _quitarDentro(this, '.notif-dot')"
      style="padding:16px 26px;border-bottom:1px solid var(--border);font-size:14px;cursor:pointer;background:${noLeida ? 'var(--brand-light)' : 'transparent'};display:flex;gap:10px;align-items:flex-start">
      ${noLeida ? '<span class="notif-dot" style="width:8px;height:8px;border-radius:50%;background:var(--accent2);margin-top:5px;flex-shrink:0"></span>' : '<span style="width:8px;flex-shrink:0"></span>'}
      <div>
        <div class="texto-base">${esc(n.Mensaje)}</div>
        <div style="color:var(--text3);font-size:12px;margin-top:4px">${esc(n.Fecha)}</div>
      </div>
    </div>`;
  }).join('');
}

function marcarTodasNotificacionesLeidasClick() {
  marcarTodasNotificacionesLeidas(_ultimasNotificacionesCache.map(n => n.ID));
  _renderDropdownNotificaciones();
  actualizarBadgeNotificaciones();
}

/** Actualiza el número rojo de la campanita con la cantidad de
 *  notificaciones no leídas (según el localStorage de este navegador). */
/** El panel lateral se re-dibuja por completo muy seguido (cada
 *  showPanel(), cada cambio de sede...), lo que borra y recrea
 *  #notifBadge cada vez — este estado guarda el último conteo conocido
 *  para que el badge no se resetee a "oculto" en cada uno de esos
 *  redibujados; solo se actualiza de verdad (con una consulta a Sheets)
 *  desde los puntos que ya llamaban a actualizarBadgeNotificaciones(). */
async function actualizarBadgeNotificaciones() {
  if (!operacionAutenticada) return;
  let notifs;
  try { notifs = await cargarNotificaciones(); }
  catch (e) { return; }
  const leidas = new Set(_idsNotificacionesLeidas());
  const noLeidas = notifs.filter(n => !leidas.has(n.ID)).length;
  _notifBadgeEstado = { visible: noLeidas > 0, texto: noLeidas > 99 ? '99+' : String(noLeidas) };
  if (document.getElementById('panel-inicio').classList.contains('active')) _inicioPintarTablero(); // "Por hacer" las cuenta
  const badge = document.getElementById('notifBadge');
  if (!badge) return;
  badge.textContent = _notifBadgeEstado.texto;
  badge.style.display = _notifBadgeEstado.visible ? 'flex' : 'none';
}

/** Arma la tabla de historial de mantenimientos de un equipo, a partir de
 *  las órdenes de trabajo YA CERRADAS que tengan ese equipo — se arma sola,
 *  no hay que registrar nada aparte cada vez que se cierra una orden. */
/** Historial del equipo en la Hoja de Vida: sus órdenes cerradas y los
 *  repuestos que se le cambiaron sin orden (Inventario → Movimientos →
 *  Salida → "Cambio directo en la Hoja de Vida"), del más reciente al más
 *  antiguo. Las órdenes salen de una vez; los cambios directos se leen del
 *  inventario y se agregan cuando llegan. */
async function _renderHistorialOrdenesEquipo(equipo) {
  const cont = document.getElementById('hvdHistorial');
  const ordenes = allOrdenes.filter(o => (o.Equipo||'').trim() === equipo && o.Estado === 'Cerrada');
  const fechaDe = t => { const d = _fechaLocalDesdeString(t || ''); return isNaN(d) ? 0 : d.getTime(); };

  const pintar = (directos, cargando) => {
    const filas = [
      ...ordenes.map(o => ({ fecha: o.FechaCierre || o.FechaInicio || '', orden: o })),
      ...directos.map(c => ({ fecha: c.fecha, directo: c })),
    ].sort((a, b) => fechaDe(b.fecha) - fechaDe(a.fecha));
    if (!filas.length) {
      cont.innerHTML = `<div class="texto-tenue en-linea">${cargando ? 'Cargando historial…' : 'Este equipo todavía no tiene órdenes cerradas ni repuestos cambiados sin orden.'}</div>`;
      return;
    }
    cont.innerHTML = `<table class="ie-table"><thead><tr>
        <th>Fecha</th><th>Realizado por</th><th>Descripción del mantenimiento</th>
        <th>Horas operación</th><th>Costo total</th><th>Orden de trabajo</th>
      </tr></thead><tbody>` +
      filas.map(({ orden: o, directo: c }) => {
        if (c) {
          return String(html`<tr class="hvd-cambio-directo">
          <td>${c.fecha}</td>
          <td>${c.responsable}</td>
          <td>${_textoCambioDirecto(c)}</td>
          <td>—</td>
          <td>${fmtCOP(c.costo)}</td>
          <td><span class="inv-badge info">Sin orden</span></td>
        </tr>`);
        }
        // El costo total de la orden (repuestos + insumos + servicios) ya
        // queda calculado y guardado en CostoReal al cerrarla — usarlo
        // directamente en vez de recalcular solo repuestos evita que el
        // historial del equipo muestre $0 cuando el costo real vino de
        // insumos o servicios en vez de repuestos.
        const costoTotal = Number(o.CostoReal || 0);
        return `<tr>
          <td>${esc(o.FechaCierre || o.FechaInicio || '')}</td>
          <td>${esc(o.EjecutadoPor || o.Responsable || '')}</td>
          <td>${esc(o.Title || '')}${o.ObsCierre ? ' — ' + esc(o.ObsCierre) : ''}</td>
          <td>${esc(o.HorasEquipo || '')}</td>
          <td>${fmtCOP(costoTotal)}</td>
          <td><button class="btn btn-ghost btn-sm" data-onclick="verDetalle(${_jsArg(o.id||o.NumeroOrden)});showPanel('detalle')"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> Ver orden</button></td>
        </tr>`;
      }).join('') + `</tbody></table>`;
  };

  pintar([], true);
  let directos = [];
  try {
    directos = (await _cambiosDirectosHVD(operacionActual)).filter(c => c.equipo === equipo);
  } catch (e) {
    // Sin inventario (o sin señal) quedan las órdenes, que es lo de siempre.
    console.warn('No se pudieron leer los cambios sin orden del equipo:', e.message);
  }
  if (hvdEquipoActual !== equipo || document.getElementById('hvdHistorial') !== cont) return; // se cambió de equipo mientras cargaba
  pintar(directos, false);
}
