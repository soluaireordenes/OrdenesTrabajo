// Empalme de entrega.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   EMPALME DE ENTREGA
   Al recibir una operación que ya venía funcionando (Zipaquirá 2: planta
   montada, con compresores antiguos) queda registrado cómo se recibió: el
   estado y el horómetro de cada equipo, lo que se encontró mal (hallazgos,
   que se pueden volver órdenes), los repuestos de cada equipo y lo que
   había en bodega. La ficha, los hallazgos y sus fotos van en la hoja de
   órdenes de la sede; los repuestos son los mismos de la Hoja de Vida
   (HVDRepuestos) y la bodega entra al Inventario como ingresos de
   "Inventario inicial". El acta junta todo en un PDF para firmar.
══════════════════════════════════════════════ */
const EMPALME_RECEPCION_COLS = ['Equipo','Estado','Horometro','UltimoMantFecha','UltimoMantDetalle','Documentacion','Observaciones','RecibidoPor','FechaRegistro',
  'Identificacion','CapacidadTipo','Arrancador','Subestacion','TorreEnfriamiento','HojaVida','MantMayores','Garantias','Certificados',
  'RepuestosEntregados','RepuestosCriticosFabricante','MonitoreoTurno',
  // Ficha de los secadores (formato de hoja de vida del secador)
  'TipoEquipo','IdentificacionPlanta','Fabricante','Modelo','NumeroSerie','LugarFabricacion','Ubicacion','PresionOperacion','FechaInstalacion','CodigoActivo',
  'CapacidadNominal','CapacidadMetrica','PresionMaxima','TempMaxEntrada','PresionPrueba','Certificacion',
  'Tension','AmpacidadMinima','ProteccionMaxima','CompresorRLA','CompresorLRA','VentiladorCondensador','CalentadorCarter','RefrigeranteTipo','RefrigeranteCarga',
  'KitsMantenimiento','ContactoFabricante','ServicioTecnicoLocal',
  // Datos de placa de los compresores (van en Recepción)
  'Marca','TipoControl','AnioFabricacion','NumeroEtapas','PresionTrabajo','CapacidadCfm',
  // Datos de placa de las bombas de vacío: la bomba y su motor (diciembre de 2026)
  'TamanoBomba','RpmBomba','PresionDescarga',
  'MotorMarca','MotorId','MotorParte','MotorPotencia','MotorTension','MotorCorriente','MotorRpm','MotorFasesHz','MotorCarcasa',
  'MotorDisenoTipo','MotorFactorServicio','MotorAislamiento','MotorCodigo','MotorEncerramiento','MotorServicio',
  'MotorFactorPotencia','MotorEficiencia','MotorKvar','MotorRodamientoDE','MotorRodamientoODE','MotorPeso','MotorAltitud'];
// Información de cada equipo al recibirlo (Parte 1 del formato de empalme).
// largo: se escribe en un cuadro de varias líneas.
const EMPALME_CAMPOS_FICHA = {
  // Datos de placa del listado de equipos a recibir, en Recepción: los de
  // los compresores (placa) y los de las bombas de vacío, la bomba
  // (placaBomba) y su motor (placaMotor). Marca, tipo, modelo, serial,
  // año y código de activo usan las mismas columnas que los compresores y
  // la ficha de los secadores.
  placa: [
    { col: 'Marca', label: 'Marca' },
    { col: 'Modelo', label: 'Modelo' },
    { col: 'NumeroSerie', label: 'Serial' },
    { col: 'TipoControl', label: 'Tipo de control', ayuda: 'Ej: Intellisys, Quad 2000, Maestro, Vantage' },
    { col: 'AnioFabricacion', label: 'Año de manufactura' },
    { col: 'NumeroEtapas', label: 'Número de etapas' },
    { col: 'PresionTrabajo', label: 'Presión (psig)' },
    { col: 'CapacidadCfm', label: 'Capacidad teórica (cfm)' },
  ],
  placaBomba: [
    { col: 'Marca', label: 'Marca' },
    { col: 'TipoEquipo', label: 'Tipo de máquina', ayuda: 'Ej: reciprocante, de paletas, de tornillo' },
    { col: 'Modelo', label: 'Modelo (tipo en la placa)' },
    { col: 'TamanoBomba', label: 'Tamaño' },
    { col: 'NumeroSerie', label: 'Serial' },
    { col: 'AnioFabricacion', label: 'Año de fabricación' },
    { col: 'RpmBomba', label: 'Velocidad (rpm)' },
    // Unas placas la dan manométrica (psig) y otras absoluta (psia): va con su unidad.
    { col: 'PresionDescarga', label: 'Presión de descarga', ayuda: 'Con la unidad de la placa: psig o psia' },
    { col: 'CodigoActivo', label: 'Código o placa de activo en planta' },
  ],
  placaMotor: [
    { col: 'MotorMarca', label: 'Marca' },
    { col: 'MotorId', label: 'I.D. del motor' },
    { col: 'MotorParte', label: 'Número de parte (P/N)' },
    { col: 'MotorPotencia', label: 'Potencia (HP)' },
    { col: 'MotorTension', label: 'Tensión (V)' },
    { col: 'MotorCorriente', label: 'Corriente nominal (A)' },
    { col: 'MotorRpm', label: 'Velocidad (rpm)' },
    { col: 'MotorFasesHz', label: 'Fases / frecuencia' },
    { col: 'MotorCarcasa', label: 'Carcasa (frame)' },
    { col: 'MotorDisenoTipo', label: 'Diseño NEMA / tipo' },
    { col: 'MotorFactorServicio', label: 'Factor de servicio' },
    { col: 'MotorAislamiento', label: 'Clase de aislamiento' },
    { col: 'MotorCodigo', label: 'Código (kVA con rotor bloqueado)' },
    { col: 'MotorEncerramiento', label: 'Encerramiento' },
    { col: 'MotorServicio', label: 'Servicio / temperatura ambiente' },
    { col: 'MotorFactorPotencia', label: 'Factor de potencia (%)' },
    { col: 'MotorEficiencia', label: 'Eficiencia nominal NEMA / garantizada (%)' },
    { col: 'MotorKvar', label: 'Corrección máxima del factor de potencia (kVAR)' },
    { col: 'MotorRodamientoDE', label: 'Rodamiento lado acople (DE)' },
    { col: 'MotorRodamientoODE', label: 'Rodamiento lado opuesto (ODE)' },
    { col: 'MotorPeso', label: 'Peso (lb)' },
    { col: 'MotorAltitud', label: 'Altitud máxima de operación' },
  ],
  equipo: [
    { col: 'Identificacion', label: 'Identificación', ayuda: 'Marca / modelo / N.° de serie / año' },
    { col: 'CapacidadTipo', label: 'Capacidad y tipo', ayuda: 'CFM, kW; centrífugo, tornillo o reciprocante' },
    { col: 'Arrancador', label: 'Arrancador', ayuda: 'Tipo, marca, estado, protecciones' },
    { col: 'Subestacion', label: 'Subestación de origen / capacidad del transformador' },
    { col: 'TorreEnfriamiento', label: 'Torre de enfriamiento a la que está conectado' },
  ],
  historial: [
    // La que más texto lleva: arranca más alta (y como todas, crece con lo que tenga).
    { col: 'HojaVida', label: 'Hoja de vida', ayuda: 'Mantenimientos previos, fallas registradas', largo: true, filas: 6 },
    { col: 'MantMayores', label: 'Registros de mantenimientos mayores', ayuda: 'Motores, cooler, limpiezas aerodinámicas', largo: true },
  ],
  documentos: [
    { col: 'Garantias', label: 'Garantías vigentes' },
    { col: 'Certificados', label: 'Certificados', ayuda: 'Calibración, válvulas de seguridad, recipientes a presión' },
  ],
  repuestos: [
    { col: 'RepuestosEntregados', label: 'Repuestos entregados físicamente', largo: true },
    { col: 'RepuestosCriticosFabricante', label: 'Repuestos críticos recomendados por el fabricante', largo: true },
  ],
  operacion: [
    { col: 'MonitoreoTurno', label: 'Monitoreo de variables de cada turno', ayuda: 'Qué variables se registran en cada turno y dónde', largo: true },
  ],
};
// Los secadores llevan su propia ficha, con los datos de su hoja de vida
// (identificación, placa, parte eléctrica y de refrigeración, kits y
// contactos) en lugar de "Información del equipo", que es de compresores.
const EMPALME_CAMPOS_SECADOR = {
  identificacion: [
    { col: 'TipoEquipo', label: 'Equipo', ayuda: 'Ej: secador de aire comprimido refrigerado' },
    { col: 'IdentificacionPlanta', label: 'Identificación en planta', ayuda: 'Como dice la etiqueta del tablero' },
    { col: 'Fabricante', label: 'Fabricante', ayuda: 'Ej: SPX Flow – Hankison' },
    { col: 'Modelo', label: 'Modelo' },
    { col: 'NumeroSerie', label: 'Número de serie' },
    { col: 'LugarFabricacion', label: 'Lugar de fabricación' },
    { col: 'Ubicacion', label: 'Ubicación', ayuda: 'Ej: sala de compresores' },
    { col: 'PresionOperacion', label: 'Presión de operación en planta', ayuda: 'PSI' },
    { col: 'FechaInstalacion', label: 'Fecha de instalación' },
    { col: 'CodigoActivo', label: 'Código de activo / SAP' },
  ],
  placa: [
    { col: 'CapacidadNominal', label: 'Capacidad nominal', ayuda: 'Ej: 2500 SCFM @ 100 PSIG y 100 °F' },
    { col: 'CapacidadMetrica', label: 'Capacidad nominal (métrica)', ayuda: 'Ej: 4250 m³/h @ 6,9 bar y 38 °C' },
    { col: 'PresionMaxima', label: 'Presión máxima de trabajo', ayuda: 'PSIG (bar)' },
    { col: 'TempMaxEntrada', label: 'Temperatura máxima de entrada', ayuda: '°F (°C)' },
    { col: 'PresionPrueba', label: 'Presión de prueba de fábrica (lado alto / lado bajo)', ayuda: 'PSIG (bar)' },
    { col: 'Certificacion', label: 'Certificación' },
  ],
  electrico: [
    { col: 'Tension', label: 'Tensión / fases / frecuencia', ayuda: 'Ej: 460 V / 3 / 60 Hz' },
    { col: 'AmpacidadMinima', label: 'Ampacidad mínima del circuito', ayuda: 'A' },
    { col: 'ProteccionMaxima', label: 'Protección máxima (fusible / breaker)', ayuda: 'A y tipo' },
    { col: 'CompresorRLA', label: 'Compresor de refrigeración: corriente nominal (RLA)', ayuda: 'A' },
    { col: 'CompresorLRA', label: 'Compresor de refrigeración: rotor bloqueado (LRA)', ayuda: 'A' },
    { col: 'VentiladorCondensador', label: 'Motor ventilador del condensador', ayuda: 'V / A / W y cantidad' },
    { col: 'CalentadorCarter', label: 'Calentador del cárter', ayuda: 'V / A / W' },
    { col: 'RefrigeranteTipo', label: 'Refrigerante: tipo', ayuda: 'Ej: R-404a' },
    { col: 'RefrigeranteCarga', label: 'Refrigerante: carga', ayuda: 'lb (kg)' },
  ],
  repuestos: [
    { col: 'KitsMantenimiento', label: 'Kits de mantenimiento (referencia del fabricante)', ayuda: 'Ej: kit de mantenimiento MKHES5000D2; kit de servicio del dren 7428278', largo: true },
  ],
  contactos: [
    { col: 'ContactoFabricante', label: 'Fabricante: dirección, web, correo y teléfono', largo: true },
    { col: 'ServicioTecnicoLocal', label: 'Servicio técnico local', ayuda: 'Empresa, teléfono y horario', largo: true },
  ],
};
/* ── Datos de placa ya conocidos (auditoría S-10) ──
   Lo que se sabe de cada equipo por su hoja de vida (placa, kits,
   contactos) o por el listado de equipos a recibir llena los campos de la
   ficha que aún no tienen nada guardado; queda registrado al tocar
   "Guardar ficha". Antes iba escrito aquí, en el código, que es público
   (seriales, datos de placa y contactos). Ahora vive en la pestaña
   DatosPlacaEquipos de la hoja de la sede, y un admin lo carga desde un
   archivo (Recepción de equipos → "Datos de placa de los equipos"). */
const DATOS_PLACA_COLS = (() => {
  const campos = new Set([...Object.values(EMPALME_CAMPOS_FICHA), ...Object.values(EMPALME_CAMPOS_SECADOR)].flat().map(c => c.col));
  return ['Equipo', ...EMPALME_RECEPCION_COLS.filter(c => campos.has(c) || c === 'Observaciones')];
})();

/** Los datos de placa cargados de un equipo: solo los campos que traen algo. */
function _empDatosPlaca(equipo) {
  const fila = (_emp.placa || {})[equipo];
  const out = {};
  if (fila) DATOS_PLACA_COLS.slice(1).forEach(c => { if (String(fila[c] ?? '').trim()) out[c] = String(fila[c]); });
  return out;
}

const _tituloComparable = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
/** Título de columna del archivo → columna de la ficha. Vale el nombre de
 *  la columna (NumeroSerie) o el rótulo de la ficha (Número de serie). */
function _empColumnasDatosPlaca() {
  const mapa = {};
  DATOS_PLACA_COLS.forEach(c => { mapa[_tituloComparable(c)] = c; });
  [...Object.values(EMPALME_CAMPOS_FICHA), ...Object.values(EMPALME_CAMPOS_SECADOR)].flat().forEach(c => {
    if (!mapa[_tituloComparable(c.label)]) mapa[_tituloComparable(c.label)] = c.col;
  });
  return mapa;
}

/** Las hojas del archivo → { filas: [{ Equipo, columna: valor… }], repetidos },
 *  o null si ninguna trae la fila de títulos (Equipo y al menos otra). Un
 *  equipo que viene dos veces junta sus datos. */
function _empInterpretarDatosPlaca(hojas) {
  const mapa = _empColumnasDatosPlaca();
  for (const hoja of hojas) {
    for (let i = 0; i < Math.min(hoja.filas.length, 10); i++) {
      const cols = hoja.filas[i].map(t => mapa[_tituloComparable(t)] || null);
      if (!cols.includes('Equipo') || !cols.some(c => c && c !== 'Equipo')) continue;
      const porEquipo = new Map();
      const repetidos = new Set();
      hoja.filas.slice(i + 1).forEach(f => {
        const fila = {};
        cols.forEach((c, j) => { if (c && String(f[j] ?? '').trim()) fila[c] = String(f[j]).trim(); });
        if (!fila.Equipo) return;
        if (porEquipo.has(fila.Equipo)) { repetidos.add(fila.Equipo); Object.assign(porEquipo.get(fila.Equipo), fila); }
        else porEquipo.set(fila.Equipo, fila);
      });
      return { filas: [...porEquipo.values()], repetidos: [...repetidos] };
    }
  }
  return null;
}

function _empRenderDatosPlaca() {
  const el = document.getElementById('empdpResumen');
  if (!el) return;
  const n = Object.keys(_emp.placa || {}).length;
  el.textContent = n ? `${n} equipo(s) con datos de placa cargados.` : 'Todavía no hay datos de placa cargados.';
}

/** Recepción de equipos → "Cargar archivo": los equipos del archivo (.xlsx o
 *  .csv) quedan con los datos de placa que trae; los demás, como estaban
 *  (antes se reemplazaba todo, y un archivo de un solo equipo borraba los
 *  de los otros). Solo admin. */
async function empCargarDatosPlaca(input) {
  const file = input.files && input.files[0];
  input.value = '';
  if (!file) return;
  if (!esAdmin()) { alert('Solo un administrador puede cargar los datos de placa.'); return; }
  _empMensaje('empdpMsg', 'Leyendo el archivo…');
  let datos;
  try { datos = _empInterpretarDatosPlaca(await _leerHojasDeArchivo(file)); }
  catch (e) { _empMensaje('empdpMsg', `No se pudo leer "${file.name}": ${e.message}`, 'error'); return; }
  if (!datos || !datos.filas.length) {
    _empMensaje('empdpMsg', `No se encontraron datos en "${file.name}". Necesita una fila de títulos con la columna Equipo y al menos otra de la ficha (por ejemplo Modelo o NumeroSerie): descarga el formato.`, 'error');
    return;
  }
  const deLaSede = new Set(_empEquiposSede(operacionActual));
  const fuera = datos.filas.filter(f => !deLaSede.has(f.Equipo)).map(f => f.Equipo);
  const filas = datos.filas.filter(f => deLaSede.has(f.Equipo));
  if (!filas.length) {
    _empMensaje('empdpMsg', `Ningún equipo del archivo está en la lista de la sede (por ejemplo "${fuera[0]}"). El nombre tiene que ser igual al de la lista.`, 'error');
    return;
  }
  const yaCargados = filas.filter(f => (_emp.placa || {})[f.Equipo]).length;
  if (!(await confirmarAccion({
    titulo: `¿Cargar los datos de placa de ${filas.length} equipo(s)?`,
    texto: `${yaCargados ? `Reemplazan los que tenían cargados ${yaCargados === 1 ? 'ese equipo' : `esos ${yaCargados} equipos`}; ` : ''}los demás equipos quedan como estaban. Lo guardado en cada ficha no cambia: estos datos solo llenan lo que la ficha tiene vacío.`
      + (fuera.length ? `\n\nNo están en la lista de equipos de la sede y no se cargan: ${fuera.join(', ')}.` : ''),
    aceptar: 'Cargar datos' }))) { _empMensaje('empdpMsg', ''); return; }
  _empMensaje('empdpMsg', 'Guardando…');
  const combinados = { ...(_emp.placa || {}) };
  filas.forEach(f => { combinados[f.Equipo] = f; });
  try {
    await asegurarHoja(SH.datosPlacaEquipos, DATOS_PLACA_COLS);
    await _reescribirHoja(SH.datosPlacaEquipos, DATOS_PLACA_COLS, Object.values(combinados));
  } catch (e) {
    _empMensaje('empdpMsg', 'No se pudieron guardar: ' + e.message, 'error');
    return;
  }
  _emp.placa = combinados;
  _empRenderDatosPlaca();
  if (_empEquipoActual) empRenderFicha();
  _empMensaje('empdpMsg', `Listo: datos de placa de ${filas.length} equipo(s).`
    + (fuera.length ? ` ${fuera.length} no se cargaron (no están en la lista).` : '')
    + (datos.repetidos.length ? ` Venían repetidos (se juntaron): ${datos.repetidos.join(', ')}.` : ''), 'ok');
}

/** El formato para llenar en Excel: una fila por equipo de la sede, con lo
 *  que ya está cargado (sirve también para corregir y volver a cargar). */
function empFormatoDatosPlaca() {
  const filas = [DATOS_PLACA_COLS, ..._empEquiposSede(operacionActual).map(e => {
    const d = _empDatosPlaca(e);
    return DATOS_PLACA_COLS.map(c => (c === 'Equipo' ? e : d[c] || ''));
  })];
  const celda = v => (/[;"\n\r]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const blob = new Blob(['﻿' + filas.map(f => f.map(celda).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'datos-de-placa-' + operacionActual + '.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
function _empEsSecador(equipo) { return /^secador/i.test(String(equipo || '').trim()); }
function _empEsBombaVacio(equipo) { return /^bomba de vac[ií]o/i.test(String(equipo || '').trim()); }
/** Los datos de placa de Recepción de un equipo: los compresores, los suyos;
 *  las bombas de vacío, los de la bomba y los de su motor (los secadores
 *  traen los suyos en su ficha). */
function _empCamposPlaca(equipo) {
  if (_pmCompresores(operacionActual).includes(equipo)) return EMPALME_CAMPOS_FICHA.placa;
  return _empEsBombaVacio(equipo) ? [...EMPALME_CAMPOS_FICHA.placaBomba, ...EMPALME_CAMPOS_FICHA.placaMotor] : [];
}
/** Todos los campos de texto de la ficha de un equipo, en el orden de la
 *  ficha. En un secador y en una bomba de vacío van al final los de
 *  "Información del equipo": no se muestran, pero si se llenaron antes
 *  siguen saliendo en el acta. */
function _empCamposFicha(equipo) {
  const F = EMPALME_CAMPOS_FICHA, S = EMPALME_CAMPOS_SECADOR;
  if (_empEsSecador(equipo)) return [...S.identificacion, ...S.placa, ...S.electrico, ...F.historial, ...F.documentos, ...F.repuestos, ...S.repuestos, ...S.contactos, ...F.operacion, ...F.equipo];
  if (_empEsBombaVacio(equipo)) return [..._empCamposPlaca(equipo), ...F.historial, ...F.documentos, ...F.repuestos, ...F.operacion, ...F.equipo];
  return [..._empCamposPlaca(equipo), ...F.equipo, ...F.historial, ...F.documentos, ...F.repuestos, ...F.operacion];
}
// Evaluación técnica de los compresores (Parte 2, A. Compresores). El id es
// la clave en la hoja: si se reescribe el texto, lo guardado no se pierde.
const EMPALME_EVALUACION_COMPRESORES = [
  { id: 'aceite',        texto: 'Análisis de aceite (muestra de línea base antes de operar)' },
  { id: 'vibraciones',   texto: 'Medición de vibraciones' },
  { id: 'inspeccion',    texto: 'Inspección visual: fugas, corrosión, aislamiento térmico/acústico' },
  { id: 'arranqueVacio', texto: 'Prueba de arranque en vacío' },
  { id: 'arranqueCarga', texto: 'Prueba de arranque con carga' },
  { id: 'alineacion',    texto: 'Alineación motor-compresor' },
  { id: 'filtrosAire',   texto: 'Estado de filtros de aire' },
  { id: 'filtrosAceite', texto: 'Estado de filtros/separadores de aceite' },
  { id: 'valvulas',      texto: 'Estado general de válvulas e instrumentación local (sensores)' },
  { id: 'drenajes',      texto: 'Estado de drenajes. ¿Funcionan?' },
  { id: 'flujoRespaldo', texto: 'Medición de flujo a los equipos que van a quedar de respaldo (antes y después)' },
];
const EMPALME_ESTADOS_EVALUACION = [
  { valor: 'Bueno', clase: 'operativo' },
  { valor: 'Regular', clase: 'fallas' },
  { valor: 'Malo', clase: 'fuera' },
  { valor: 'No aplica', clase: '' },
];
const EMPALME_EVALUACION_COLS = ['Clave','Equipo','Item','Descripcion','Estado','Observaciones','EvaluadoPor','FechaRegistro'];
const EMPALME_HALLAZGOS_COLS = ['ID','Equipo','Descripcion','Prioridad','Estado','OrdenNumero','RegistradoPor','FechaRegistro'];
const EMPALME_FOTOS_COLS = ['Equipo','DriveFileId','UrlVer','SubidoPor','FechaHora'];
// Mantenimientos anteriores de cada equipo, cargados desde un Excel (Carga:
// el lote de un mismo archivo, para poder deshacerlo).
const EMPALME_MANTENIMIENTOS_COLS = ['ID','Equipo','Fecha','Tipo','Descripcion','Horometro','Responsable','Observaciones','Archivo','Carga','RegistradoPor','FechaRegistro'];
const EMPALME_ESTADOS_EQUIPO = [
  { valor: 'Operativo', clase: 'operativo' },
  { valor: 'Operativo con fallas', clase: 'fallas' },
  { valor: 'Fuera de servicio', clase: 'fuera' },
];
const EMPALME_DOCUMENTOS = ['Manual de operación', 'Manual de mantenimiento', 'Planos'];
const EMPALME_PRIORIDAD_ORDEN = { Alta: 0, Media: 1, Baja: 2 };
const EMPALME_EQUIPO_GENERAL = 'Planta (general)';
const EMPALME_OBS_BODEGA = 'Inventario inicial — empalme de entrega';
const EMPALME_TIPOS_PRODUCTO = ['Repuestos', 'Insumos', 'Herramienta', 'Seguridad'];

let _emp = { recepcion: [], hallazgos: [], fotos: [], repuestos: [], evaluacion: [], mantenimientos: [], placa: {} };
let _empEquipoActual = null;

function _empalmeDisponible(sede) { return EMPALME_SEDES.includes(sede); }

/** Equipos de la sede por grupo, los mismos de las órdenes. */
function _empGruposEquipos(sede) {
  return Object.entries(_gruposEquiposParaOrden(sede)).map(([grupo, items]) => ({
    grupo, equipos: items.map(i => (Array.isArray(i) ? i[0] : i)),
  }));
}
function _empEquiposSede(sede) { return _empGruposEquipos(sede).flatMap(g => g.equipos); }

function _empFicha(equipo) { return _emp.recepcion.find(f => f.Equipo === equipo) || null; }
function _empChipEstado(estado) {
  const clase = (EMPALME_ESTADOS_EQUIPO.find(e => e.valor === estado) || {}).clase;
  return clase ? `<span class="emp-chip ${clase}">${esc(estado)}</span>` : '<span class="emp-chip">Sin recibir</span>';
}
function _empClaseHallazgo(estado) { return estado === 'Resuelto' ? 'resuelto' : estado === 'En orden' ? 'en-orden' : 'abierto'; }
function _empFechaLegible(iso) {
  const d = new Date(iso);
  return isNaN(d) ? (iso || '—') : d.toLocaleString('es-CO', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}
function _empQuien() { return currentUser?.name || currentUser?.email || ''; }
function _empMensaje(id, texto, tipo) {
  const el = document.getElementById(id);
  if (!el) return;
  el.style.color = tipo === 'error' ? 'var(--danger)' : tipo === 'ok' ? 'var(--accent2-tx)' : 'var(--text3)';
  el.textContent = texto;
}

async function _empCargarDatos() {
  await Promise.all([
    asegurarHoja(SH.empalmeRecepcion, EMPALME_RECEPCION_COLS),
    asegurarHoja(SH.empalmeHallazgos, EMPALME_HALLAZGOS_COLS),
    asegurarHoja(SH.empalmeFotos, EMPALME_FOTOS_COLS),
    asegurarHoja(SH.hvdRepuestos, HVD_REPUESTOS_COLS),
    asegurarHoja(SH.empalmeEvaluacion, EMPALME_EVALUACION_COLS),
    asegurarHoja(SH.empalmeMantenimientos, EMPALME_MANTENIMIENTOS_COLS),
    asegurarHoja(SH.datosPlacaEquipos, DATOS_PLACA_COLS),
  ]);
  const [recepcion, hallazgos, fotos, repuestos, evaluacion, mantenimientos, placa] = await Promise.all([
    leerHojaGenericaCacheada(SH.empalmeRecepcion), leerHojaGenericaCacheada(SH.empalmeHallazgos),
    leerHojaGenericaCacheada(SH.empalmeFotos), leerHojaGenericaCacheada(SH.hvdRepuestos),
    leerHojaGenericaCacheada(SH.empalmeEvaluacion), leerHojaGenericaCacheada(SH.empalmeMantenimientos),
    leerHojaGenericaCacheada(SH.datosPlacaEquipos),
  ]);
  const equipos = new Set(_empEquiposSede(operacionActual));
  _emp = {
    recepcion: recepcion.map(f => ({ ...f })), hallazgos: hallazgos.map(h => ({ ...h })),
    fotos: fotos.map(f => ({ ...f })), repuestos: repuestos.filter(r => equipos.has(r.Equipo)).map(r => ({ ...r })),
    evaluacion: evaluacion.map(f => ({ ...f })),
    mantenimientos: mantenimientos.filter(m => m.Equipo).map(m => ({ ...m })),
    placa: Object.fromEntries(placa.filter(f => String(f.Equipo || '').trim()).map(f => [String(f.Equipo).trim(), { ...f }])),
  };
}

/** La evaluación técnica guardada de un equipo, por id de ítem. */
function _empEvaluacion(equipo) {
  const out = {};
  (_emp.evaluacion || []).filter(f => f.Equipo === equipo).forEach(f => { out[f.Item] = f; });
  return out;
}
/** Compresores con los once ítems de la evaluación técnica calificados. */
function _empCompresoresEvaluados() {
  const compresores = _pmCompresores(operacionActual);
  const completos = compresores.filter(e => {
    const ev = _empEvaluacion(e);
    return EMPALME_EVALUACION_COMPRESORES.every(i => ev[i.id]?.Estado);
  });
  return { completos: completos.length, total: compresores.length };
}

async function inicializarPanelEmpalme() {
  document.getElementById('empTitulo').textContent = 'Empalme de entrega — ' + (OPERACIONES[operacionActual]?.nombre || '');
  document.getElementById('empListaEquipos').innerHTML = '<div style="padding:16px;color:var(--text3);font-size:13px">Cargando…</div>';
  document.getElementById('empFicha').innerHTML = '';
  try {
    await _empCargarDatos();
  } catch (e) {
    document.getElementById('empListaEquipos').innerHTML = `<div style="padding:16px;color:var(--danger);font-size:13px">${esc(e.message)}</div>`;
    return;
  }
  await _empActualizarHallazgosSegunOrdenes();
  if (_empEquipoActual && !_empEquiposSede(operacionActual).includes(_empEquipoActual)) _empEquipoActual = null;
  _empLlenarSelectsEquipos();
  _empRenderKpis();
  _empRenderDatosPlaca();
  empMostrarSubTab(document.querySelector('#panel-empalme .inv-subtab.active')?.dataset.emptab || 'recepcion');
}

function empMostrarSubTab(nombre) {
  _rutaSubpestana('empalme', nombre);
  const panel = document.getElementById('panel-empalme');
  panel.querySelectorAll('.inv-subpanel').forEach(p => p.classList.toggle('active', p.id === 'empSub-' + nombre));
  panel.querySelectorAll('.inv-subtab').forEach(b => b.classList.toggle('active', b.dataset.emptab === nombre));
  if (nombre === 'recepcion') { empRenderListaEquipos(); empRenderFicha(); }
  if (nombre === 'hallazgos') empRenderHallazgos();
  if (nombre === 'repuestos') { empCargarRepuestosEquipo(); empRenderRepuestosConsolidado(); }
  if (nombre === 'bodega') {
    if (!document.querySelector('#empb_tbody tr')) empAgregarFilaBodega();
    empRenderBodegaCargada();
  }
}

function _empLlenarSelectsEquipos() {
  const opciones = _empGruposEquipos(operacionActual).map(g => `<optgroup label="${esc(g.grupo)}">${
    g.equipos.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('')}</optgroup>`).join('');
  const selH = document.getElementById('emph_equipo');
  const previoH = selH.value;
  selH.innerHTML = `<option value="${esc(EMPALME_EQUIPO_GENERAL)}">${esc(EMPALME_EQUIPO_GENERAL)}</option>` + opciones;
  if (previoH) selH.value = previoH;
  const selR = document.getElementById('empr_equipo');
  const previoR = selR.value;
  selR.innerHTML = opciones;
  if (previoR) selR.value = previoR;
}

function _empRenderKpis() {
  const equipos = _empEquiposSede(operacionActual);
  const recibidos = equipos.filter(e => _empFicha(e)?.Estado).length;
  const pct = equipos.length ? Math.round(recibidos / equipos.length * 100) : 0;
  const abiertos = _emp.hallazgos.filter(h => (h.Estado || 'Abierto') === 'Abierto').length;
  const enOrden = _emp.hallazgos.filter(h => h.Estado === 'En orden').length;
  const comprar = _emp.repuestos.filter(r => r.Bodega === 'Comprar');
  const criticos = comprar.filter(r => r.Critico === 'SI').length;
  const ev = _empCompresoresEvaluados();
  document.getElementById('empKpis').innerHTML = `
    <div class="emp-kpi">
      <div class="emp-kpi-label">Equipos recibidos</div>
      <div class="emp-kpi-num">${recibidos} <small>de ${equipos.length}</small></div>
      <div class="emp-barra" role="progressbar" aria-label="Equipos recibidos" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100"><span style="width:${pct}%"></span></div>
      ${ev.total ? `<div class="emp-kpi-sub">Evaluación técnica completa: ${ev.completos} de ${ev.total} compresores</div>` : ''}
    </div>
    <div class="emp-kpi">
      <div class="emp-kpi-label">Hallazgos abiertos</div>
      <div class="emp-kpi-num">${abiertos}</div>
      <div class="emp-kpi-sub">${enOrden} en orden de trabajo</div>
    </div>
    <div class="emp-kpi">
      <div class="emp-kpi-label">Repuestos por comprar</div>
      <div class="emp-kpi-num">${comprar.length}</div>
      <div class="emp-kpi-sub">${criticos} ${criticos === 1 ? 'crítico' : 'críticos'}</div>
    </div>`;
}

/* ── 1. Ficha de recepción por equipo ── */

function empRenderListaEquipos() {
  document.getElementById('empListaEquipos').innerHTML = _empGruposEquipos(operacionActual).map(g => `
    <div class="emp-grupo">${esc(g.grupo)}</div>
    ${g.equipos.map(e => `<button type="button" class="emp-equipo${e === _empEquipoActual ? ' activo' : ''}" data-onclick="empSeleccionarEquipo(${_jsArg(e)})">
      <span>${esc(e)}</span>${_empChipEstado(_empFicha(e)?.Estado)}</button>`).join('')}`).join('');
}

function empSeleccionarEquipo(equipo) {
  _empEquipoActual = equipo;
  empRenderListaEquipos();
  empRenderFicha();
  // En celular la ficha queda debajo de la lista: se lleva la vista hasta ella.
  // Se lleva la tarjeta, no la ficha: la tarjeta recorta su contenido
  // (overflow hidden) y con la ficha el margen de arriba no se respetaba.
  if (window.innerWidth <= 720) document.getElementById('empFichaCard')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function _empHtmlFoto(foto) {
  const id = foto.DriveFileId;
  return `<span class="emp-foto"><a id="empFotoA_${esc(id)}" href="#" target="_blank" rel="noopener" title="Ver la foto en grande" data-visor-foto="${esc(id)}" data-titulo="Foto de ${esc(foto.Equipo)}" data-onclick="return _verFotoEnVisor(this)"><img id="empFotoImg_${esc(id)}" alt="Foto de ${esc(foto.Equipo)}"></a>${
    esAdmin() ? `<button type="button" title="Quitar foto" aria-label="Quitar foto" data-onclick="empEliminarFoto(${_jsArg(id)})">✕</button>` : ''}</span>`;
}

async function _empCargarMiniaturas(fotos) {
  const ids = fotos.map(f => f.DriveFileId).filter(Boolean);
  if (!ids.length) return;
  try { await _precargarFotosEnLotes(ids, null, 5); } catch (e) { _reportarError('miniaturas del empalme', e); }
  ids.forEach(id => {
    const img = document.getElementById('empFotoImg_' + id);
    if (img) _cargarFotoEnImg(id, img, document.getElementById('empFotoA_' + id));
  });
}

function empRenderFicha() {
  const cont = document.getElementById('empFicha');
  const equipo = _empEquipoActual;
  if (!equipo) {
    cont.innerHTML = _estadoVacio({ icono: 'lista', titulo: 'Elige un equipo', detalle: 'Toca un equipo de la lista para llenar su ficha de recepción.', compacto: true });
    return;
  }
  const f = _empFicha(equipo) || {};
  const docs = String(f.Documentacion || '').split('|').filter(Boolean);
  // Lo marcado con opciones de antes se sigue viendo, para no perderlo al guardar.
  const opcionesDocs = [...EMPALME_DOCUMENTOS, ...docs.filter(d => !EMPALME_DOCUMENTOS.includes(d))];
  const fotos = _emp.fotos.filter(x => x.Equipo === equipo);
  // Todos son cuadros de texto que crecen con lo que tienen: los cortos
  // arrancan de una línea y, si el texto no cabe, bajan en vez de cortarse.
  // Lo que se sabe del equipo (datos de placa cargados) llena lo que no se ha guardado.
  const fijos = _empDatosPlaca(equipo);
  const precargados = Object.keys(fijos).filter(col => fijos[col] && !String(f[col] || '').trim()).length;
  const campo = c => `<div class="field" style="margin:0${c.largo ? ';grid-column:1/-1' : ''}"><label for="empf_${c.col}">${esc(c.label)}</label><textarea id="empf_${c.col}" class="empf-campo emp-texto" data-col="${c.col}" rows="${c.filas || (c.largo ? 3 : 1)}" placeholder="${esc(c.ayuda || '')}">${esc(String(f[c.col] || '').trim() ? f[c.col] : fijos[c.col] || '')}</textarea></div>`;
  const seccion = (titulo, contenido) => `<div class="emp-seccion">${esc(titulo)}</div><div class="emp-campos">${contenido}</div>`;
  const esSecador = _empEsSecador(equipo), esBomba = _empEsBombaVacio(equipo), S = EMPALME_CAMPOS_SECADOR;
  // En un secador, lo que ya se haya escrito en los campos de compresor
  // (identificación, capacidad…) se sigue viendo, para no perderlo.
  const anteriores = EMPALME_CAMPOS_FICHA.equipo.filter(c => String(f[c.col] || '').trim());
  const avisoPrecargados = precargados
    ? `<div id="empfPrecargados" style="margin-top:14px;padding:8px 12px;font-size:13px;color:var(--text2);background:var(--surface2);border:1px solid var(--border);border-radius:8px">Los datos de placa, kits y contactos ya vienen llenos con la hoja de vida de este equipo. Revísalos y toca <b>Guardar ficha</b> para dejarlos registrados.</div>`
    : '';
  const avisoPlaca = precargados
    ? `<div id="empfPrecargados" style="grid-column:1/-1;padding:8px 12px;font-size:13px;color:var(--text2);background:var(--surface2);border:1px solid var(--border);border-radius:8px">Los datos de placa ya vienen llenos con el listado de equipos a recibir. Revísalos y toca <b>Guardar ficha</b> para dejarlos registrados.</div>`
    : '';
  // Una bomba de vacío no lleva "Información del equipo" (sus datos de placa
  // ya lo dicen): solo sale si quedó algo escrito de antes.
  const infoEquipo = esSecador
    ? `${avisoPrecargados}
      ${seccion('Identificación del equipo', [...S.identificacion, ...anteriores].map(campo).join(''))}
      ${seccion('Datos técnicos de placa', S.placa.map(campo).join(''))}
      ${seccion('Datos eléctricos y de refrigeración', S.electrico.map(campo).join(''))}`
    : esBomba
      ? (anteriores.length ? seccion('Información del equipo', anteriores.map(campo).join('')) : '')
      : seccion('Información del equipo', EMPALME_CAMPOS_FICHA.equipo.map(campo).join(''));
  cont.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:6px">
      <div style="flex:1;font-weight:800;font-size:16px;color:var(--brand)">${esc(equipo)}</div>
      <span id="empfChip">${_empChipEstado(f.Estado)}</span>
    </div>
    ${seccion('Fotos (placa y estado general)', `
      <div style="grid-column:1/-1">
        <div class="emp-fotos" id="empf_fotos" data-galeria>${fotos.map(_empHtmlFoto).join('')}</div>
        <label class="btn btn-ghost emp-foto-agregar"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg> Agregar foto
          <input type="file" accept="image/*" style="display:none" data-onchange="empSubirFoto(this)"></label>
        <div id="empf_fotoMsg" style="font-size:12px;margin-top:4px"></div>
      </div>`)}
    ${seccion('Recepción', `
      <div class="field" style="margin:0"><label for="empf_estado">Estado al recibir *</label>
        <select id="empf_estado"><option value="">Elegir…</option>${EMPALME_ESTADOS_EQUIPO.map(e => `<option${e.valor === f.Estado ? ' selected' : ''}>${e.valor}</option>`).join('')}</select></div>
      <div class="field" style="margin:0"><label for="empf_horometro">Horómetro / horas al momento de entrega</label>
        <input id="empf_horometro" type="number" min="0" step="1" inputmode="numeric" value="${esc(f.Horometro || '')}" placeholder="Si tiene"></div>
      ${esSecador ? '' : avisoPlaca}${esBomba ? '' : _empCamposPlaca(equipo).map(campo).join('')}`)}
    ${esBomba ? seccion('Datos de placa de la bomba', EMPALME_CAMPOS_FICHA.placaBomba.map(campo).join('')) : ''}
    ${esBomba ? seccion('Datos de placa del motor', EMPALME_CAMPOS_FICHA.placaMotor.map(campo).join('')) : ''}
    ${infoEquipo}
    ${seccion('Historial y documentos', `
      ${EMPALME_CAMPOS_FICHA.historial.map(campo).join('')}
      <div class="field" style="margin:0"><label for="empf_mantFecha">Último mantenimiento: fecha</label>
        <input id="empf_mantFecha" type="date" value="${esc(f.UltimoMantFecha || '')}"></div>
      <div class="field" style="margin:0"><label for="empf_mantDetalle">Último mantenimiento: tipo y responsable</label>
        <textarea id="empf_mantDetalle" class="emp-texto" rows="1" placeholder="Ej: preventivo anual, contratista anterior">${esc(f.UltimoMantDetalle || '')}</textarea></div>
      <div class="field" style="margin:0;grid-column:1/-1"><label>Manuales entregados</label>
        <div class="emp-docs">${opcionesDocs.map(d => `<label><input type="checkbox" class="empf-doc" value="${esc(d)}"${docs.includes(d) ? ' checked' : ''}> ${esc(d)}</label>`).join('')}</div></div>
      ${EMPALME_CAMPOS_FICHA.documentos.map(campo).join('')}
      ${_empHtmlBloqueMantenimientos(equipo)}`)}
    ${seccion('Repuestos', [...EMPALME_CAMPOS_FICHA.repuestos, ...(esSecador ? S.repuestos : [])].map(campo).join(''))}
    ${esSecador ? seccion('Contactos de fabricante y servicio', S.contactos.map(campo).join('')) : ''}
    ${seccion('Operación', `
      ${EMPALME_CAMPOS_FICHA.operacion.map(campo).join('')}
      <div class="field" style="margin:0;grid-column:1/-1"><label for="empf_obs">Observaciones</label>
        <textarea id="empf_obs" class="emp-texto" rows="3" placeholder="Fugas, ruidos, presiones o temperaturas que marcaba, lo que se vea">${esc(String(f.Observaciones || '').trim() ? f.Observaciones : fijos.Observaciones || '')}</textarea></div>`)}
    ${_pmCompresores(operacionActual).includes(equipo) ? _empHtmlEvaluacion(equipo) : ''}
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:18px">
      <button class="btn btn-primary" id="empfBtnGuardar" data-onclick="empGuardarFicha()">Guardar ficha</button>
      <button class="btn btn-ghost" data-onclick="empNuevoHallazgoDe(${_jsArg(equipo)})">Registrar un hallazgo de este equipo</button>
      <span id="empfMsg" style="font-size:13px"></span>
    </div>
    ${f.RecibidoPor ? `<div style="font-size:12px;color:var(--text3);margin-top:10px">Última actualización: ${esc(f.RecibidoPor)} · ${esc(_empFechaLegible(f.FechaRegistro))}</div>` : ''}`;
  _empAjustarAltos(cont.querySelectorAll('textarea.emp-texto'));
  _empVigilarAltos(cont);
  _empCargarMiniaturas(fotos);
}

/** Pone cada cuadro de texto de la ficha (.emp-texto) del alto de lo que
 *  tiene, sin mover la página. Los que no se ven (ficha oculta) no se pueden
 *  medir: se miden cuando aparecen (_empVigilarAltos). */
function _empAjustarAltos(textos) {
  textos = [...textos].filter(t => t.offsetWidth);
  if (!textos.length) return;
  const pagina = document.scrollingElement, y = pagina.scrollTop;
  textos.forEach(t => { t.style.height = 'auto'; });
  const altos = textos.map(t => t.scrollHeight + t.offsetHeight - t.clientHeight);
  textos.forEach((t, i) => { t.style.height = altos[i] + 'px'; });
  // Solo si la página se movió al medir: escribir scrollTop aunque sea con
  // el mismo valor corta el desplazamiento suave hasta la ficha, y en el
  // celular el primer equipo tocado se quedaba sin mostrar su ficha.
  if (pagina.scrollTop !== y) pagina.scrollTop = y;
}

/** Una sola vez por contenedor: al escribir crece el cuadro, y cuando la
 *  ficha cambia de ancho (girar el celular, otra pestaña que la ocultaba) se
 *  vuelven a medir todos, porque el texto parte las líneas en otro lugar. */
let _empFichaVigilada = null;
function _empVigilarAltos(cont) {
  if (_empFichaVigilada === cont) return;
  _empFichaVigilada = cont;
  cont.addEventListener('input', e => { if (e.target.matches('textarea.emp-texto')) _empAjustarAltos([e.target]); });
  let ancho = 0;
  new ResizeObserver(([r]) => {
    const w = Math.round(r.contentRect.width);
    if (w === ancho) return;
    ancho = w;
    _empAjustarAltos(cont.querySelectorAll('textarea.emp-texto'));
  }).observe(cont);
}

/** Tabla de la evaluación técnica de un compresor: cada ítem con su estado
 *  y observaciones. */
function _empHtmlEvaluacion(equipo) {
  const ev = _empEvaluacion(equipo);
  return `<div class="emp-seccion">Evaluación técnica del compresor</div>
    <div style="overflow-x:auto">
      <table class="dyn-table emp-tabla-evaluacion">
        <thead><tr><th>Ítem a verificar</th><th style="width:150px">Estado</th><th>Observaciones</th></tr></thead>
        <tbody>${EMPALME_EVALUACION_COMPRESORES.map(item => {
          const fila = ev[item.id] || {};
          return `<tr data-item="${esc(item.id)}">
            <td style="padding:6px 8px;font-size:13px">${esc(item.texto)}</td>
            <td><select data-campo="estado" aria-label="Estado: ${esc(item.texto)}"><option value="">Sin evaluar</option>${
              EMPALME_ESTADOS_EVALUACION.map(e => `<option${e.valor === fila.Estado ? ' selected' : ''}>${e.valor}</option>`).join('')}</select></td>
            <td><textarea data-campo="observaciones" class="emp-texto" rows="1" aria-label="Observaciones: ${esc(item.texto)}" placeholder="Valores medidos, qué se vio">${esc(fila.Observaciones || '')}</textarea></td>
          </tr>`;
        }).join('')}</tbody>
      </table>
    </div>`;
}

/** Guarda la evaluación técnica en pantalla: un renglón por ítem en
 *  EmpalmeEvaluacion (clave "equipo|ítem"). Los ítems en blanco que nunca se
 *  calificaron no se escriben. */
async function _empGuardarEvaluacion(equipo) {
  const filasPantalla = [...document.querySelectorAll('.emp-tabla-evaluacion tbody tr')];
  if (!filasPantalla.length) return;
  const ev = _empEvaluacion(equipo);
  const ahora = new Date().toISOString();
  const cambios = {};
  filasPantalla.forEach(tr => {
    const id = tr.dataset.item;
    const item = EMPALME_EVALUACION_COMPRESORES.find(i => i.id === id);
    const estado = tr.querySelector('[data-campo="estado"]').value;
    const obs = tr.querySelector('[data-campo="observaciones"]').value.trim();
    const antes = ev[id];
    if (!antes && !estado && !obs) return;
    if (antes && antes.Estado === estado && (antes.Observaciones || '') === obs) return;
    cambios[equipo + '|' + id] = { Equipo: equipo, Item: id, Descripcion: item.texto, Estado: estado, Observaciones: obs, EvaluadoPor: _empQuien(), FechaRegistro: ahora };
  });
  if (!Object.keys(cambios).length) return;
  await _actualizarFilasPorClaveEnLote(SH.empalmeEvaluacion, EMPALME_EVALUACION_COLS, 'Clave', cambios);
  Object.entries(cambios).forEach(([clave, datos]) => {
    const existente = (_emp.evaluacion || []).find(f => f.Clave === clave);
    if (existente) Object.assign(existente, datos); else (_emp.evaluacion = _emp.evaluacion || []).push({ Clave: clave, ...datos });
  });
}

/** Si el equipo lleva horas en el Plan de Mantenimiento (los compresores y,
 *  en Zipaquirá 2, las bombas de vacío). */
function _empLlevaHoras(equipo) {
  return _pmGruposEquipos(operacionActual).some(g => g.equipos.includes(equipo));
}

/** El horómetro con que se recibe un equipo del Plan queda como su hora base en el
 *  Plan de Mantenimiento: desde ahí se cuentan sus mantenimientos. Si sus
 *  horas actuales no tienen otra fuente (están vacías o son las de la ficha
 *  anterior), también se ponen, para que el Registro no se quede en blanco. */
async function _empPasarHorometro(equipo, horas, horometroAnterior) {
  const filas = await cargarHorasEquipos();
  const fila = filas.find(f => f.Equipo === equipo);
  const actuales = fila ? String(fila.HorasActuales || '') : '';
  const cambios = { HoraBaseInformes: String(horas) };
  if (!actuales || actuales === String(horometroAnterior || '')) {
    cambios.HorasActuales = String(horas);
    cambios.UltimaActualizacion = new Date().toLocaleString('es-CO');
  }
  await _actualizarFilasPorClaveEnLote(SH.horasEquipos, HORAS_EQUIPOS_COLS, 'Equipo', { [equipo]: cambios });
}

async function empGuardarFicha() {
  const equipo = _empEquipoActual;
  if (!equipo) return;
  const estado = document.getElementById('empf_estado').value;
  const horometro = document.getElementById('empf_horometro').value.trim();
  if (!estado) { _empMensaje('empfMsg', 'Elige el estado en que se recibió el equipo.', 'error'); return; }
  if (horometro && (!_esNumeroDecimal(horometro) || Number(horometro) < 0)) {
    _empMensaje('empfMsg', 'El horómetro va en horas, solo con números (sin puntos de miles).', 'error');
    return;
  }
  const anterior = _empFicha(equipo);
  const datos = {
    Estado: estado, Horometro: horometro,
    UltimoMantFecha: document.getElementById('empf_mantFecha').value,
    UltimoMantDetalle: document.getElementById('empf_mantDetalle').value.trim(),
    Documentacion: [...document.querySelectorAll('.empf-doc:checked')].map(c => c.value).join('|'),
    Observaciones: document.getElementById('empf_obs').value.trim(),
    RecibidoPor: _empQuien(), FechaRegistro: new Date().toISOString(),
  };
  document.querySelectorAll('#empFicha .empf-campo').forEach(el => { datos[el.dataset.col] = el.value.trim(); });
  const btn = document.getElementById('empfBtnGuardar');
  btn.disabled = true;
  _empMensaje('empfMsg', 'Guardando…');
  try {
    await _actualizarFilaPorClave(SH.empalmeRecepcion, EMPALME_RECEPCION_COLS, 'Equipo', equipo, datos);
    await _empGuardarEvaluacion(equipo);
    let extra = '';
    if (horometro && _empLlevaHoras(equipo)) {
      await _empPasarHorometro(equipo, Number(horometro), anterior?.Horometro);
      extra = ' El horómetro quedó en el Plan de Mantenimiento.';
    }
    if (anterior) Object.assign(anterior, datos); else _emp.recepcion.push({ Equipo: equipo, ...datos });
    _empMensaje('empfMsg', 'Ficha guardada.' + extra, 'ok');
    const chip = document.getElementById('empfChip');
    if (chip) chip.innerHTML = _empChipEstado(estado);
    empRenderListaEquipos();
    _empRenderKpis();
  } catch (e) {
    _empMensaje('empfMsg', 'No se pudo guardar: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

/* ── Mantenimientos anteriores desde un Excel ──
   En "Historial y documentos" de la ficha, un administrador sube el Excel
   con los mantenimientos que se le hicieron a los equipos antes del empalme
   y quedan todos registrados de una vez (pestaña EmpalmeMantenimientos).
   Las columnas se reconocen por su título; si el archivo trae varios
   equipos, cada fila va al suyo. Antes de guardar se muestra qué se va a
   registrar, qué ya estaba y qué filas tienen problemas. */
// Los archivos del empalme traen EQUIPOS, FECHA, AÑO, ACTIVIDADES
// REALIZADAS (la descripción), HORÓMETRO y OBSERVACIONES: así se llaman
// también en la app.
const EMPALME_MANT_ETIQUETAS = { Equipo: 'Equipos', Fecha: 'Fecha', Anio: 'Año', Tipo: 'Tipo', Descripcion: 'Actividades realizadas', Horometro: 'Horómetro', Responsable: 'Responsable', Observaciones: 'Observaciones' };
// Palabras con que se reconoce cada columna en el título (sin tildes ni
// mayúsculas). Si un título trae palabras de dos columnas, gana la que va
// primero en el título: "Descripción del equipo" es la descripción. El año
// tiene que ser el título entero ("Año"), para no confundirlo con "mano de obra".
const EMPALME_MANT_COLUMNAS = [
  { campo: 'Fecha', palabras: ['fecha'] },
  { campo: 'Anio', palabras: ['ano', 'anio', 'year'], entero: true },
  { campo: 'Horometro', palabras: ['horometro', 'horas'] },
  { campo: 'Tipo', palabras: ['tipo'], salvo: ['equipo'] },
  { campo: 'Observaciones', palabras: ['observacion', 'nota', 'comentario'] },
  { campo: 'Responsable', palabras: ['responsable', 'tecnico', 'realizado por', 'realizo', 'ejecutado por', 'ejecuto', 'empresa', 'contratista', 'proveedor'] },
  { campo: 'Equipo', palabras: ['equipo', 'activo', 'maquina', 'compresor'] },
  { campo: 'Descripcion', palabras: ['descripcion', 'actividad', 'trabajo', 'detalle', 'labor', 'tarea', 'servicio', 'mantenimiento'] },
];
let _empImportacion = null; // lo leído del archivo, mientras se revisa antes de registrar

function _empNormTexto(s) { return _normBuscar(s).replace(/[^a-z0-9]+/g, ' ').trim(); }
function _empNormEquipo(s) { return _normBuscar(s).replace(/[^a-z0-9]/g, ''); }
/** Lo que hace a un mantenimiento "el mismo": equipo, fecha y qué se hizo. */
function _empClaveMant(m) { return [m.Equipo, m.Fecha, _empNormTexto(m.Tipo), _empNormTexto(m.Descripcion)].join('|'); }
function _empMantenimientosDe(equipo) {
  return _emp.mantenimientos.filter(m => m.Equipo === equipo).sort((a, b) => (b.Fecha || '').localeCompare(a.Fecha || ''));
}

/** La fila de títulos (entre las 15 primeras, por si arriba hay un título
 *  del documento) y la columna de cada dato. Hace falta Fecha y Descripción
 *  o Tipo. */
function _empEncabezadoMantenimientos(filas) {
  for (let i = 0; i < Math.min(filas.length, 15); i++) {
    const columnas = {}, titulos = {};
    const fechas = [];
    filas[i].forEach((celda, j) => {
      const h = _empNormTexto(celda);
      if (!h || h.length > 60) return;
      let mejor = null, pos = Infinity;
      EMPALME_MANT_COLUMNAS.forEach(d => {
        if ((d.salvo || []).some(w => h.includes(w))) return;
        const p = d.entero ? (d.palabras.includes(h) ? 0 : Infinity) : Math.min(...d.palabras.map(w => h.indexOf(w)).filter(x => x >= 0));
        if (p < pos) { pos = p; mejor = d; }
      });
      if (!mejor) return;
      if (mejor.campo === 'Fecha') fechas.push([j, h]);
      else if (!(mejor.campo in columnas)) { columnas[mejor.campo] = j; titulos[mejor.campo] = String(celda).trim(); }
    });
    // Entre varias fechas, la del mantenimiento, no la del próximo ni la del registro.
    if (fechas.length) {
      columnas.Fecha = (fechas.find(([, h]) => !/proxim|siguiente|registro|creacion|program/.test(h)) || fechas[0])[0];
      titulos.Fecha = String(filas[i][columnas.Fecha]).trim();
    }
    if ('Fecha' in columnas && ('Descripcion' in columnas || 'Tipo' in columnas)) return { indice: i, columnas, titulos };
  }
  return null;
}

/** Una función que dice qué equipo de la sede nombra un texto (null si no
 *  nombra ninguno o nombra varios). "CA-1" es CA1; "Compresor JOY 2" es
 *  JOY 2 si adentro hay un solo equipo, contando por palabras enteras:
 *  "JOY 20" no es JOY 2. Si así no sale, el equipo que tenga todas sus
 *  palabras en el texto, en cualquier orden y sin ceros a la izquierda:
 *  "BOMBA DE VACIO 01 PNEUMOFORE" es BOMBA DE VACIO PNEUMOFORE 1, y "BV"
 *  es "bomba de vacío". */
function _empReconocedorEquipos(sede) {
  const equipos = _empEquiposSede(sede);
  const porNombre = new Map(equipos.map(e => [_empNormEquipo(e), e]));
  const palabrasDe = s => _empNormTexto(s).replace(/\bbv\b/g, 'bomba de vacio').split(' ').filter(Boolean)
    .map(w => (/^\d+$/.test(w) ? String(+w) : w));
  const conPalabras = equipos.map(e => ({ e, palabras: palabrasDe(e) }));
  return texto => {
    const n = _empNormEquipo(texto);
    if (!n) return null;
    if (porNombre.has(n)) return porNombre.get(n);
    const sueltas = _empNormTexto(texto).split(' ');
    const dentro = new Set();
    sueltas.forEach((_, i) => {
      let junto = '';
      for (let j = i; j < sueltas.length; j++) { junto += sueltas[j]; if (porNombre.has(junto)) dentro.add(junto); }
    });
    const finales = [...dentro].filter(k => ![...dentro].some(o => o !== k && o.includes(k)));
    if (finales.length) return finales.length === 1 ? porNombre.get(finales[0]) : null;
    const delTexto = new Set(palabrasDe(texto));
    const todas = conPalabras.filter(x => x.palabras.every(w => delTexto.has(w)));
    const mas = Math.max(0, ...todas.map(x => x.palabras.length));
    const mejores = todas.filter(x => x.palabras.length === mas);
    return mejores.length === 1 ? mejores[0].e : null;
  };
}

/** Lo leído del archivo, ya revisado: los mantenimientos listos para
 *  registrar, cuántos ya estaban o venían repetidos y las filas con
 *  problemas. Cada leído trae su fila, el mantenimiento (m) y lo que decía
 *  el archivo del equipo y de la fecha. */
function _empRevisarLeidos(leidos, existentes) {
  const yaRegistrados = new Set((existentes || []).map(_empClaveMant));
  const vistos = new Set();
  const listos = [], problemas = [];
  let repetidos = 0, duplicados = 0;
  for (const { fila, m, textoEquipo, fechaTexto, sinEquipo } of leidos) {
    if (!m.Equipo) { problemas.push({ fila, motivo: sinEquipo || (textoEquipo ? `el equipo "${textoEquipo}" no está en la lista de la sede` : 'no dice el equipo') }); continue; }
    if (!m.Fecha) { problemas.push({ fila, motivo: fechaTexto ? `la fecha "${fechaTexto}" no se reconoce` : 'no tiene fecha' }); continue; }
    if (!m.Tipo && !m.Descripcion) { problemas.push({ fila, motivo: 'no dice qué se hizo' }); continue; }
    const clave = _empClaveMant(m);
    if (yaRegistrados.has(clave)) { repetidos++; continue; }
    if (vistos.has(clave)) { duplicados++; continue; }
    vistos.add(clave);
    listos.push(m);
  }
  return { listos, repetidos, duplicados, problemas };
}

/** Las filas del archivo como mantenimientos: los listos para registrar,
 *  cuántos ya estaban y las filas con problemas. Si ninguna hoja trae la
 *  fila de títulos, se lee como historial por fechas
 *  (_empInterpretarHistorial). null si tampoco. */
function _empInterpretarMantenimientos(hojas, equipoActual, existentes, nombreArchivo = '') {
  let hoja = null, enc = null;
  for (const h of hojas) { enc = _empEncabezadoMantenimientos(h.filas); if (enc) { hoja = h; break; } }
  const reconocer = _empReconocedorEquipos(operacionActual);
  if (!enc) return _empInterpretarHistorial(hojas, equipoActual, existentes, nombreArchivo, reconocer);
  const c = enc.columnas;
  const conEquipo = 'Equipo' in c;
  const val = (fila, campo) => (campo in c ? String(fila[c[campo]] ?? '').trim() : '');
  const leidos = [];
  let equipoAnterior = '';
  for (let i = enc.indice + 1; i < hoja.filas.length; i++) {
    const fila = hoja.filas[i];
    let textoEquipo = conEquipo ? val(fila, 'Equipo') : '';
    // Celdas combinadas: el equipo queda escrito solo en la primera fila del grupo.
    if (conEquipo) { if (textoEquipo) equipoAnterior = textoEquipo; else textoEquipo = equipoAnterior; }
    const fechaTexto = val(fila, 'Fecha');
    const m = {
      Equipo: conEquipo ? reconocer(textoEquipo) : equipoActual, Fecha: _empFechaConAnio(fechaTexto, val(fila, 'Anio')),
      Tipo: val(fila, 'Tipo'), Descripcion: val(fila, 'Descripcion'),
      Horometro: _empNumeroPegado(val(fila, 'Horometro').replace(/[^\d.,]/g, '')),
      Responsable: val(fila, 'Responsable'), Observaciones: val(fila, 'Observaciones'),
    };
    if (!fechaTexto && !m.Tipo && !m.Descripcion) continue; // totales, notas sueltas
    leidos.push({ fila: hoja.numeros[i], m, textoEquipo, fechaTexto });
  }
  return { hoja: hojas.length > 1 ? hoja.nombre : '', columnas: c, titulos: enc.titulos, ..._empRevisarLeidos(leidos, existentes), sinColumnaEquipo: !conEquipo };
}

/** Un historial escrito por fechas, como el de las bombas de vacío: arriba
 *  el nombre del equipo y debajo cada fecha en su renglón ("Mayo 27/2024")
 *  seguida de lo que se hizo, una actividad por renglón. Cada fecha es un
 *  mantenimiento con las actividades que tiene debajo (si la fecha trae
 *  texto al lado, en la misma fila, también cuenta). Cada hoja es de un
 *  equipo: el que nombre su título, el nombre de la hoja o el del archivo;
 *  si ninguno lo nombra y es la única hoja con fechas, el equipo abierto.
 *  null si ninguna hoja trae fechas en su propio renglón. */
function _empInterpretarHistorial(hojas, equipoActual, existentes, nombreArchivo, reconocer) {
  // Una fecha sola: a lo sumo una palabra (el mes), sin contar "de".
  const fechaSola = t => (t.length <= 30
    && (_normBuscar(t).match(/[a-z]{2,}/g) || []).filter(w => w !== 'de' && w !== 'del').length <= 1 ? _fechaDeTexto(t) : '');
  const conFechas = hojas.map(h => {
    const renglones = h.filas.map((f, i) => {
      const celdas = f.filter(Boolean);
      const fecha = fechaSola(celdas[0] || '');
      return { fila: h.numeros[i], fecha, fechaTexto: fecha ? celdas[0] : '', texto: (fecha ? celdas.slice(1) : celdas).join(' ').trim() };
    });
    return { h, renglones, primera: renglones.findIndex(r => r.fecha) };
  }).filter(x => x.primera >= 0);
  if (!conFechas.length) return null;
  const archivo = String(nombreArchivo || '').replace(/\.[a-z0-9]+$/i, '');
  const unaSola = conFechas.length === 1;
  const leidos = [], porHoja = [];
  conFechas.forEach(({ h, renglones, primera }) => {
    const dondeBuscar = [
      ...renglones.slice(0, primera).map(r => [r.texto, 'titulo']), [h.nombre, 'hoja'], ...(unaSola ? [[archivo, 'archivo']] : []),
    ];
    let equipo = null, origen = '';
    for (const [texto, o] of dondeBuscar) { if ((equipo = reconocer(texto))) { origen = o; break; } }
    if (!equipo && unaSola) { equipo = equipoActual; origen = 'abierto'; }
    porHoja.push({ hoja: h.nombre, equipo, origen });
    const sinEquipo = equipo ? '' : `la hoja "${h.nombre}" no dice de qué equipo es`;
    let actual = null;
    renglones.slice(primera).forEach(r => {
      if (r.fecha) {
        actual = { fila: r.fila, fechaTexto: r.fechaTexto, sinEquipo, lineas: [],
          m: { Equipo: equipo, Fecha: r.fecha, Tipo: '', Descripcion: '', Horometro: '', Responsable: '', Observaciones: '' } };
        leidos.push(actual);
      }
      const linea = r.texto.replace(/[\s,;.]+$/, '');
      if (linea) actual.lineas.push(linea);
    });
  });
  leidos.forEach(l => { l.m.Descripcion = l.lineas.join('\n'); });
  return { hoja: '', columnas: {}, titulos: {}, porFechas: porHoja, ..._empRevisarLeidos(leidos, existentes), sinColumnaEquipo: false };
}

/** La fecha de una fila, con el año de la columna AÑO si el archivo la
 *  trae: manda ella, porque la FECHA muchas veces se ve sin año ("15-mar")
 *  y Excel le guarda por debajo el año en que se escribió. También sirve
 *  cuando la FECHA está escrita sin año ("15/03", "15 de marzo"). */
function _empFechaConAnio(fechaTexto, anioTexto) {
  const t = String(anioTexto || '').trim().replace(/\.0+$/, '');
  const anio = /^\d{4}$/.test(t) ? +t : /^\d{2}$/.test(t) ? 2000 + +t : null;
  const fecha = _fechaDeTexto(fechaTexto);
  if (!anio || anio < 1980 || anio > 2100) return fecha;
  if (fecha) return _fechaDeTexto(anio + fecha.slice(4)); // '' si no existe (29 de febrero)
  const s = String(fechaTexto || '').trim();
  return s ? _fechaDeTexto(s + (/^\d{1,2}[-/.]\d{1,2}$/.test(s) ? '/' : ' ') + anio) : '';
}

function _empFmtHorometro(h) {
  return _esNumeroDecimal(String(h)) ? Number(h).toLocaleString('es-CO') + ' h' : String(h);
}

function _empHtmlBloqueMantenimientos(equipo) {
  const n = _empMantenimientosDe(equipo).length;
  return `<div class="field emp-mant" style="margin:0;grid-column:1/-1">
    <label>Mantenimientos anteriores <span id="empf_mantCuenta" class="emp-mant-cuenta">${n ? '(' + n + ')' : ''}</span></label>
    <div id="empf_mantLista">${_empHtmlListaMantenimientos(equipo)}</div>
    <div class="emp-mant-acciones solo-admin">
      <label class="btn btn-ghost"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="17 8 12 3 7 8"></polyline><line x1="12" y1="3" x2="12" y2="15"></line></svg> Subir Excel o historial de mantenimientos
        <input type="file" accept=".xlsx,.csv,.xls,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv" style="display:none" data-onchange="empLeerExcelMantenimientos(this)"></label>
      <button type="button" class="btn btn-ghost" data-onclick="empFormatoMantenimientos()"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line></svg> Formato de ejemplo</button>
    </div>
    <div class="emp-mant-ayuda solo-admin">Excel (.xlsx) o CSV con una fila de títulos: <b>EQUIPOS</b>, <b>FECHA</b>, <b>AÑO</b>, <b>ACTIVIDADES REALIZADAS</b>, <b>HORÓMETRO</b> y <b>OBSERVACIONES</b>. Horómetro y observaciones pueden ir vacíos. El año sale de la columna AÑO; si la FECHA ya lo trae, AÑO puede faltar. Sin la columna EQUIPOS, todo queda en ${esc(equipo)}. También sirve el historial de un equipo: su nombre arriba y cada fecha en su renglón ("Mayo 27/2024") con lo que se hizo debajo. Antes de registrar se ve qué entra.</div>
    <div id="empf_mantImport"></div>
  </div>`;
}

/** Tabla de mantenimientos. Tipo, Horómetro, Responsable y Observaciones
 *  salen solo si alguno los trae: no tiene caso una columna llena de rayas. */
function _empTablaMantenimientos(lista, { conEquipo = false, quitar = false } = {}) {
  const hay = campo => lista.some(m => String(m[campo] || '').trim());
  const cols = [
    conEquipo && { titulo: 'Equipos', celda: m => `<td>${esc(m.Equipo)}</td>` },
    { titulo: 'Fecha', celda: m => `<td class="num">${esc(fmtFecha(m.Fecha))}</td>` },
    hay('Tipo') && { titulo: 'Tipo', celda: m => `<td>${esc(m.Tipo || '—')}</td>` },
    { titulo: 'Actividades realizadas', celda: m => `<td class="emp-mant-desc">${esc(m.Descripcion || '—')}</td>` },
    hay('Horometro') && { titulo: 'Horómetro', celda: m => `<td class="num">${m.Horometro ? esc(_empFmtHorometro(m.Horometro)) : '—'}</td>` },
    hay('Responsable') && { titulo: 'Responsable', celda: m => `<td>${esc(m.Responsable || '—')}</td>` },
    hay('Observaciones') && { titulo: 'Observaciones', celda: m => `<td>${esc(m.Observaciones || '—')}</td>` },
    quitar && { titulo: '', celda: m => `<td><button type="button" class="emp-mant-quitar" title="Quitar" aria-label="Quitar el mantenimiento del ${esc(fmtFecha(m.Fecha))}" data-onclick="empEliminarMantenimiento(${_jsArg(m.ID)})">✕</button></td>` },
  ].filter(Boolean);
  return `<table class="emp-tabla"><thead><tr>${cols.map(c => c.titulo ? `<th>${c.titulo}</th>` : '<th><span class="solo-lector">Quitar</span></th>').join('')}</tr></thead>
    <tbody>${lista.map(m => `<tr>${cols.map(c => c.celda(m)).join('')}</tr>`).join('')}</tbody></table>`;
}

function _empHtmlListaMantenimientos(equipo) {
  const lista = _empMantenimientosDe(equipo);
  if (!lista.length) return '<div class="emp-mant-vacio">Todavía no hay mantenimientos registrados de este equipo.</div>';
  return `<div class="emp-mant-lista">${_empTablaMantenimientos(lista, { quitar: esAdmin() })}</div>`;
}

function _empRefrescarMantenimientos() {
  const equipo = _empEquipoActual;
  const lista = document.getElementById('empf_mantLista');
  if (!equipo || !lista) return;
  lista.innerHTML = _empHtmlListaMantenimientos(equipo);
  const n = _empMantenimientosDe(equipo).length;
  document.getElementById('empf_mantCuenta').textContent = n ? '(' + n + ')' : '';
}

async function empLeerExcelMantenimientos(input) {
  const file = input.files && input.files[0];
  input.value = '';
  const equipo = _empEquipoActual;
  const cont = document.getElementById('empf_mantImport');
  if (!file || !equipo || !cont) return;
  if (!esAdmin()) { alert('Solo un administrador puede cargar mantenimientos desde un archivo.'); return; }
  _empImportacion = null;
  cont.innerHTML = '<div class="emp-import"><div class="mut">Leyendo el archivo…</div></div>';
  let imp;
  try {
    imp = _empInterpretarMantenimientos(await _leerHojasDeArchivo(file), equipo, _emp.mantenimientos, file.name);
  } catch (e) {
    cont.innerHTML = `<div class="emp-import error">No se pudo leer "${esc(file.name)}": ${esc(e.message)}</div>`;
    return;
  }
  if (!imp) {
    cont.innerHTML = `<div class="emp-import error">No se encontraron mantenimientos en "${esc(file.name)}". El archivo necesita una fila de títulos con al menos <b>FECHA</b> y <b>ACTIVIDADES REALIZADAS</b> (si trae varios equipos, también <b>EQUIPOS</b>), o ser un historial con cada fecha en su renglón y debajo lo que se hizo. Mira el formato de ejemplo.</div>`;
    return;
  }
  _empImportacion = { ...imp, archivo: file.name, equipo };
  cont.innerHTML = _empHtmlVistaPreviaMantenimientos(_empImportacion);
}

function _empHtmlVistaPreviaMantenimientos(imp) {
  const n = imp.listos.length;
  const porEquipo = {};
  imp.listos.forEach(m => { porEquipo[m.Equipo] = (porEquipo[m.Equipo] || 0) + 1; });
  // Con el nombre que tienen en el archivo, para que se reconozcan.
  const columnas = Object.entries(imp.columnas).sort((a, b) => a[1] - b[1])
    .map(([campo, col]) => `${(imp.titulos || {})[campo] || EMPALME_MANT_ETIQUETAS[campo]} (${numToCol(col)})`).join(', ');
  const muestra = imp.listos.slice(0, 8);
  const p = imp.problemas;
  return `<div class="emp-import">
    <div class="emp-import-titulo">${esc(imp.archivo)}${imp.hoja ? ` · hoja "${esc(imp.hoja)}"` : ''}</div>
    <div class="mut">${imp.porFechas ? _empHtmlEquiposHistorial(imp) : `Columnas: ${esc(columnas)}${imp.sinColumnaEquipo ? ` · sin columna de equipo: todo va a <b>${esc(imp.equipo)}</b>` : ''}`}</div>
    <ul class="emp-import-resumen">
      <li><b>${n}</b> ${n === 1 ? 'mantenimiento listo' : 'mantenimientos listos'} para registrar${n ? ': ' + Object.entries(porEquipo).map(([e, k]) => `${esc(e)} (${k})`).join(', ') : ''}.</li>
      ${imp.repetidos ? `<li>${imp.repetidos} ya ${imp.repetidos === 1 ? 'estaba registrado' : 'estaban registrados'}: no se repite${imp.repetidos === 1 ? '' : 'n'}.</li>` : ''}
      ${imp.duplicados ? `<li>${imp.duplicados} ${imp.duplicados === 1 ? 'fila está repetida' : 'filas están repetidas'} en el archivo: se registra una sola vez.</li>` : ''}
      ${p.length ? `<li class="emp-import-problemas">${p.length} ${p.length === 1 ? 'fila no se puede registrar' : 'filas no se pueden registrar'}:<ul>${
        p.slice(0, 12).map(x => `<li>Fila ${x.fila}: ${esc(x.motivo)}.</li>`).join('')}${p.length > 12 ? `<li>… y ${p.length - 12} más.</li>` : ''}</ul></li>` : ''}
    </ul>
    ${n ? `<div style="overflow-x:auto">${_empTablaMantenimientos(muestra, { conEquipo: true })}</div>${n > muestra.length ? `<div class="mut">… y ${n - muestra.length} más.</div>` : ''}` : ''}
    <div class="emp-import-acciones">
      ${n ? `<button type="button" class="btn btn-primary" id="empMantBtnRegistrar" data-onclick="empRegistrarMantenimientosImportados()">Registrar ${n} ${n === 1 ? 'mantenimiento' : 'mantenimientos'}</button>` : ''}
      <button type="button" class="btn btn-ghost" data-onclick="empCancelarImportacionMantenimientos()">${n ? 'Cancelar' : 'Cerrar'}</button>
      <span id="empMantMsg" style="font-size:13px"></span>
    </div>
  </div>`;
}

/** De qué equipo es cada hoja de un historial por fechas, y por qué. */
function _empHtmlEquiposHistorial(imp) {
  const por = { titulo: 'lo dice el título', hoja: 'lo dice el nombre de la hoja', archivo: 'lo dice el nombre del archivo' };
  const deHoja = x => (x.origen === 'abierto' ? `el archivo no dice de qué equipo es: todo va a <b>${esc(x.equipo)}</b>`
    : x.equipo ? `<b>${esc(x.equipo)}</b> (${por[x.origen]})` : 'no dice de qué equipo es');
  const hojas = imp.porFechas;
  return 'Historial por fechas: cada fecha es un mantenimiento con lo que tiene escrito debajo · '
    + (hojas.length === 1 ? (hojas[0].origen === 'abierto' ? '' : 'Equipo: ') + deHoja(hojas[0])
      : hojas.map(x => `hoja "${esc(x.hoja)}": ${deHoja(x)}`).join('; '));
}

function empCancelarImportacionMantenimientos() {
  _empImportacion = null;
  const cont = document.getElementById('empf_mantImport');
  if (cont) cont.innerHTML = '';
}

async function empRegistrarMantenimientosImportados() {
  const imp = _empImportacion;
  if (!imp || !imp.listos.length || !esAdmin()) return;
  const btn = document.getElementById('empMantBtnRegistrar');
  if (btn) btn.disabled = true;
  _empMensaje('empMantMsg', 'Registrando…');
  try {
    const cols = await asegurarHoja(SH.empalmeMantenimientos, EMPALME_MANTENIMIENTOS_COLS);
    // Lo que haya registrado otro equipo mientras tanto tampoco se repite.
    const enHoja = (await leerHojaGenerica(SH.empalmeMantenimientos)).filter(m => m.Equipo);
    const claves = new Set(enHoja.map(_empClaveMant));
    const carga = 'C' + Date.now().toString(36).toUpperCase();
    const ahora = new Date().toISOString();
    const nuevos = imp.listos.filter(m => !claves.has(_empClaveMant(m))).map((m, i) => ({
      ID: carga + '-' + String(i + 1).padStart(4, '0'), ...m,
      Archivo: imp.archivo, Carga: carga, RegistradoPor: _empQuien(), FechaRegistro: ahora,
    }));
    // Todos en una sola petición, sin importar cuántos sean.
    if (nuevos.length) await appendHoja(SH.empalmeMantenimientos, nuevos.map(m => _filaSegunEncabezados(cols, m)));
    _emp.mantenimientos = enHoja.concat(nuevos);
    const fichas = await _empActualizarUltimoMantenimiento(nuevos);
    _empImportacion = null;
    const porEquipo = new Set(nuevos.map(m => m.Equipo)).size;
    // Si todo fue a otro equipo (el que dice el archivo), se dice a cuál: en la lista del abierto no sale.
    const otro = porEquipo === 1 && nuevos[0].Equipo !== imp.equipo ? nuevos[0].Equipo : '';
    document.getElementById('empf_mantImport').innerHTML = `<div class="emp-import ok">
      <div><b>${nuevos.length}</b> ${nuevos.length === 1 ? 'mantenimiento registrado' : 'mantenimientos registrados'}${porEquipo > 1 ? ` en ${porEquipo} equipos` : otro ? ` en ${esc(otro)}` : ''}${
        fichas ? `; el último mantenimiento quedó en la ficha de ${fichas === 1 ? '1 equipo' : fichas + ' equipos'}` : ''}.</div>
      ${nuevos.length ? `<div class="emp-import-acciones"><button type="button" class="btn btn-ghost" data-onclick="empDeshacerCargaMantenimientos(${_jsArg(carga)})">Deshacer esta carga</button></div>` : ''}
    </div>`;
    _empRefrescarMantenimientos();
  } catch (e) {
    if (btn) btn.disabled = false;
    _empMensaje('empMantMsg', 'No se pudo registrar: ' + e.message, 'error');
  }
}

/** La fecha y el detalle de "Último mantenimiento" de cada ficha pasan al
 *  más reciente de lo cargado, si es más nuevo que lo que tenía. Devuelve a
 *  cuántos equipos se les cambió. */
async function _empActualizarUltimoMantenimiento(nuevos) {
  const ultimo = {};
  nuevos.forEach(m => { if (!ultimo[m.Equipo] || m.Fecha > ultimo[m.Equipo].Fecha) ultimo[m.Equipo] = m; });
  const cambios = {};
  Object.entries(ultimo).forEach(([equipo, m]) => {
    const f = _empFicha(equipo);
    if (f?.UltimoMantFecha && f.UltimoMantFecha >= m.Fecha) return;
    // Las actividades de un historial vienen una por renglón: aquí van en uno solo.
    const hecho = String(m.Tipo || m.Descripcion).replace(/\s*\n\s*/g, '; ');
    cambios[equipo] = { UltimoMantFecha: m.Fecha, UltimoMantDetalle: [hecho, m.Responsable].filter(Boolean).join(' — ').slice(0, 140) };
  });
  if (!Object.keys(cambios).length) return 0;
  await _actualizarFilasPorClaveEnLote(SH.empalmeRecepcion, EMPALME_RECEPCION_COLS, 'Equipo', cambios);
  Object.entries(cambios).forEach(([equipo, datos]) => {
    const f = _empFicha(equipo);
    if (f) Object.assign(f, datos); else _emp.recepcion.push({ Equipo: equipo, ...datos });
    if (equipo === _empEquipoActual) {
      const fecha = document.getElementById('empf_mantFecha'), detalle = document.getElementById('empf_mantDetalle');
      if (fecha) fecha.value = datos.UltimoMantFecha;
      if (detalle) { detalle.value = datos.UltimoMantDetalle; _empAjustarAltos([detalle]); }
    }
  });
  return Object.keys(cambios).length;
}

async function empDeshacerCargaMantenimientos(carga) {
  if (!esAdmin()) return;
  const cuantos = _emp.mantenimientos.filter(m => m.Carga === carga).length;
  if (!(await confirmarAccion({
    titulo: `¿Quitar ${cuantos === 1 ? 'el mantenimiento' : 'los ' + cuantos + ' mantenimientos'} de esta carga?`,
    texto: 'Se borran del registro. La fecha de último mantenimiento de las fichas se queda como está.',
    aceptar: 'Quitar la carga', peligro: true }))) return;
  try {
    await eliminarFilasDondeCumple(SH.empalmeMantenimientos, f => f.Carga === carga);
    _emp.mantenimientos = _emp.mantenimientos.filter(m => m.Carga !== carga);
    document.getElementById('empf_mantImport').innerHTML = `<div class="emp-import">Se quitó la carga (${cuantos} ${cuantos === 1 ? 'mantenimiento' : 'mantenimientos'}).</div>`;
    _empRefrescarMantenimientos();
  } catch (e) {
    alert('No se pudo quitar la carga: ' + e.message);
  }
}

async function empEliminarMantenimiento(id) {
  if (!esAdmin()) return;
  const m = _emp.mantenimientos.find(x => x.ID === id);
  if (!m) return;
  if (!(await confirmarAccion({ titulo: '¿Quitar este mantenimiento?', texto: fmtFecha(m.Fecha) + ' · ' + (m.Tipo || m.Descripcion), aceptar: 'Quitar', peligro: true }))) return;
  try {
    await eliminarFilasDondeCumple(SH.empalmeMantenimientos, f => f.ID === id);
    _emp.mantenimientos = _emp.mantenimientos.filter(x => x.ID !== id);
    _empRefrescarMantenimientos();
  } catch (e) {
    alert('No se pudo quitar: ' + e.message);
  }
}

/** Un CSV de ejemplo con las columnas de los archivos del empalme (Excel lo abre). */
function empFormatoMantenimientos() {
  const equipo = _empEquipoActual || _empEquiposSede(operacionActual)[0] || 'Equipo';
  const filas = [
    ['EQUIPOS', 'FECHA', 'AÑO', 'ACTIVIDADES REALIZADAS', 'HORÓMETRO', 'OBSERVACIONES'],
    [equipo, '15/03/2024', '2024', 'Cambio de filtros de aire y aceite', '42500', ''],
    [equipo, '02/09/2024', '2024', 'Cambio de sello del enfriador', '44010', 'Fuga en el enfriador'],
  ];
  const celda = v => (/[;"\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v);
  const blob = new Blob(['\uFEFF' + filas.map(f => f.map(celda).join(';')).join('\r\n')], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'formato-mantenimientos.csv';
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function empSubirFoto(input) {
  const file = input.files && input.files[0];
  const equipo = _empEquipoActual;
  input.value = '';
  if (!file || !equipo) return;
  _empMensaje('empf_fotoMsg', 'Subiendo foto…');
  try {
    if (!file.type.startsWith('image/')) throw new Error('El archivo elegido no es una imagen.');
    const codigo = 'EMPALME_' + equipo.replace(/[^A-Za-z0-9]+/g, '_');
    const foto = await _prepararFotoParaSubir(file, `${codigo}_${Date.now()}`);
    const subidoPor = _empQuien();
    const resp = await _postScriptFotos({
      accion: 'subirFoto', tipo: 'empalme', codigo, nombreArchivo: foto.nombreArchivo, mimeType: foto.mimeType,
      base64: foto.base64, tareaDescripcion: 'Empalme de entrega — ' + equipo, subidoPor, correo: currentUser?.email || '',
    });
    const data = await resp.json();
    if (!data.ok) throw new Error(data.mensaje || 'No se pudo subir la foto.');
    const fila = { Equipo: equipo, DriveFileId: data.driveFileId, UrlVer: data.urlVer || '', SubidoPor: subidoPor, FechaHora: new Date().toISOString() };
    const cols = await asegurarHoja(SH.empalmeFotos, EMPALME_FOTOS_COLS);
    await appendHoja(SH.empalmeFotos, [_filaSegunEncabezados(cols, fila)]);
    _emp.fotos.push(fila);
    _empMensaje('empf_fotoMsg', '');
    // Se agrega la miniatura sin volver a pintar la ficha: lo que ya se
    // escribió en el formulario y no se ha guardado no se pierde.
    if (_empEquipoActual === equipo) {
      document.getElementById('empf_fotos')?.insertAdjacentHTML('beforeend', _empHtmlFoto(fila));
      _empCargarMiniaturas([fila]);
    }
  } catch (e) {
    _empMensaje('empf_fotoMsg', 'No se pudo subir la foto: ' + e.message, 'error');
  }
}

async function empEliminarFoto(driveFileId) {
  if (!esAdmin()) { alert('Solo un administrador puede quitar fotos.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Quitar esta foto de la ficha?', aceptar: 'Quitar foto', peligro: true }))) return;
  try { await _postScriptFotos({ accion: 'eliminarFoto', driveFileId, correo: currentUser?.email || '' }); }
  catch (e) { console.warn('No se pudo borrar la foto de Drive:', e.message); }
  try {
    await eliminarFilasDondeCumple(SH.empalmeFotos, f => f.DriveFileId === driveFileId);
    _emp.fotos = _emp.fotos.filter(f => f.DriveFileId !== driveFileId);
    document.getElementById('empFotoImg_' + driveFileId)?.closest('.emp-foto')?.remove();
  } catch (e) {
    alert('No se pudo quitar la foto del registro: ' + e.message);
  }
}

/* ── 2. Hallazgos ── */

function empNuevoHallazgoDe(equipo) {
  empMostrarSubTab('hallazgos');
  document.getElementById('emph_equipo').value = equipo;
  document.getElementById('emph_descripcion').focus();
}

async function empRegistrarHallazgo() {
  const descripcion = document.getElementById('emph_descripcion').value.trim();
  if (!descripcion) { _empMensaje('emphMsg', 'Escribe qué se encontró.', 'error'); return; }
  const azar = new Uint8Array(2);
  crypto.getRandomValues(azar);
  const fila = {
    ID: 'H-' + Date.now().toString(36).toUpperCase() + Array.from(azar).map(b => b.toString(36).toUpperCase()).join(''),
    Equipo: document.getElementById('emph_equipo').value || EMPALME_EQUIPO_GENERAL,
    Descripcion: descripcion, Prioridad: document.getElementById('emph_prioridad').value || 'Media',
    Estado: 'Abierto', OrdenNumero: '', RegistradoPor: _empQuien(), FechaRegistro: new Date().toISOString(),
  };
  const btn = document.getElementById('emphBtnRegistrar');
  btn.disabled = true;
  _empMensaje('emphMsg', 'Guardando…');
  try {
    const cols = await asegurarHoja(SH.empalmeHallazgos, EMPALME_HALLAZGOS_COLS);
    await appendHoja(SH.empalmeHallazgos, [_filaSegunEncabezados(cols, fila)]);
    _emp.hallazgos.push(fila);
    document.getElementById('emph_descripcion').value = '';
    _empMensaje('emphMsg', 'Hallazgo registrado.', 'ok');
    empRenderHallazgos();
    _empRenderKpis();
  } catch (e) {
    _empMensaje('emphMsg', 'No se pudo registrar el hallazgo: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

function empRenderHallazgos() {
  const cont = document.getElementById('empHallazgosLista');
  const filtro = document.getElementById('emph_filtro').value;
  const lista = _emp.hallazgos
    .filter(h => filtro === 'pendientes' ? h.Estado !== 'Resuelto' : (!filtro || (h.Estado || 'Abierto') === filtro))
    .sort((a, b) => (EMPALME_PRIORIDAD_ORDEN[a.Prioridad] ?? 3) - (EMPALME_PRIORIDAD_ORDEN[b.Prioridad] ?? 3)
      || String(b.FechaRegistro).localeCompare(String(a.FechaRegistro)));
  if (!lista.length) {
    cont.innerHTML = _estadoVacio({
      icono: 'listo', compacto: true,
      titulo: _emp.hallazgos.length ? 'No hay hallazgos con ese filtro' : 'Todavía no hay hallazgos',
      detalle: _emp.hallazgos.length ? '' : 'Lo que se encuentre mal al recibir la planta se registra arriba.',
    });
    return;
  }
  const admin = esAdmin();
  cont.innerHTML = `<table class="emp-tabla"><thead><tr><th>Prioridad</th><th>Equipo</th><th>Qué se encontró</th><th>Estado</th><th>Registrado</th>${admin ? '<th><span class="solo-lector">Acciones</span></th>' : ''}</tr></thead><tbody>
    ${lista.map(h => `<tr>
      <td><span class="emp-chip ${esc(String(h.Prioridad || '').toLowerCase())}">${esc(h.Prioridad || '—')}</span></td>
      <td style="white-space:nowrap;font-weight:600">${esc(h.Equipo || '—')}</td>
      <td style="min-width:220px;white-space:pre-line">${esc(h.Descripcion)}</td>
      <td><span class="emp-chip ${_empClaseHallazgo(h.Estado)}">${esc(h.Estado || 'Abierto')}</span>${h.OrdenNumero
        ? `<div style="margin-top:4px"><a href="#" data-onclick="verDetalle(${_jsArg(h.OrdenNumero)});showPanel('detalle');return false" style="font-size:12px;color:var(--accent-tx);font-weight:600">${esc(h.OrdenNumero)}</a></div>` : ''}</td>
      <td style="font-size:12px;color:var(--text3);white-space:nowrap">${esc(h.RegistradoPor || '—')}<br>${esc(_empFechaLegible(h.FechaRegistro))}</td>
      ${admin ? `<td><div class="emp-acciones">${h._creandoOrden
        ? '<button class="btn btn-ghost btn-sm" disabled>Creando orden…</button>'
        : `${(h.Estado || 'Abierto') === 'Abierto' ? `<button class="btn btn-ghost btn-sm" data-onclick="empCrearOrdenDeHallazgo(${_jsArg(h.ID)})">Crear orden</button>` : ''}
        ${h.Estado !== 'Resuelto' ? `<button class="btn btn-ghost btn-sm" data-onclick="empMarcarHallazgoResuelto(${_jsArg(h.ID)})">Resuelto</button>` : ''}`}
      </div></td>` : ''}
    </tr>`).join('')}</tbody></table>`;
}

/** Convierte un hallazgo en una orden correctiva pendiente, con el hallazgo
 *  como tarea, y deja anotado el número de la orden en el hallazgo. */
async function empCrearOrdenDeHallazgo(id) {
  if (!esAdmin()) { alert('Solo un administrador puede crear órdenes.'); return; }
  const h = _emp.hallazgos.find(x => x.ID === id);
  if (!h || (h.Estado || 'Abierto') !== 'Abierto') return;
  if (!(await confirmarAccion({ titulo: `¿Crear una orden correctiva para ${h.Equipo}?`, texto: 'La orden lleva este hallazgo como tarea.', aceptar: 'Crear orden' }))) return;
  // Mientras se guarda, la fila muestra "Creando orden…" en vez de los
  // botones: con señal lenta el botón seguía igual y un segundo toque creaba
  // otra orden para el mismo hallazgo.
  h._creandoOrden = true;
  empRenderHallazgos();
  try {
    await _empCrearOrdenDeHallazgo(h);
  } finally {
    delete h._creandoOrden;
    empRenderHallazgos();
    _empRenderKpis();
  }
}

async function _empCrearOrdenDeHallazgo(h) {
  const id = h.ID;
  const numOrden = generarNumeroOrdenUnico();
  const orden = {
    id: numOrden, NumeroOrden: numOrden,
    Title: h.Descripcion.length > 120 ? h.Descripcion.slice(0, 117) + '…' : h.Descripcion,
    Equipo: h.Equipo, TipoMantenimiento: 'Correctivo', Prioridad: h.Prioridad || 'Media', Estado: 'Pendiente',
    SolicitadaPor: _empQuien(), FechaInicio: _isoLocal(new Date()),
    Observaciones: `Hallazgo ${h.ID} del empalme de entrega, registrado por ${h.RegistradoPor || '—'} el ${_empFechaLegible(h.FechaRegistro)}.`,
    UserEmail: currentUser?.email || '', CostoTotal: 0, FechaCreacion: new Date().toISOString(),
    tareas: [{ descripcion: h.Descripcion, tiempoReal: '', ok: false, responsable: '' }],
    repuestos: [], insumos: [], servicios: [],
  };
  allOrdenes.push(orden);
  guardarLocal();
  try {
    try { await guardarOrdenEnSheets(orden); }
    catch (e) { await guardarOrdenEnSheets(orden, { reintento: true }); } // un segundo intento sin duplicar lo ya guardado
    orden._enSheets = true;
    guardarLocal();
  } catch (e) {
    allOrdenes = allOrdenes.filter(o => o !== orden);
    guardarLocal();
    alert('No se pudo crear la orden: ' + e.message);
    return;
  }
  try {
    await _actualizarFilaPorClave(SH.empalmeHallazgos, EMPALME_HALLAZGOS_COLS, 'ID', id, { Estado: 'En orden', OrdenNumero: numOrden });
    Object.assign(h, { Estado: 'En orden', OrdenNumero: numOrden });
    aviso(`Orden ${numOrden} creada con el hallazgo.`, 'exito');
  } catch (e) {
    alert(`La orden ${numOrden} quedó creada, pero no se pudo anotar en el hallazgo: ${e.message}`);
  }
}

/** Pone al día los hallazgos "En orden" con su orden: quedan Resuelto
 *  cuando la orden se cierra (Realizada o Cerrada), y vuelven a Abierto,
 *  para poder crearles otra, cuando la orden se eliminó. Antes se quedaban
 *  "En orden" hasta que alguien los marcara a mano, y el de una orden
 *  eliminada mostraba un número que ya no existía. Se revisa al abrir el
 *  empalme y al armar el acta, y los cambios van a la hoja en una sola
 *  escritura. Si no se puede escribir, quedan como estaban y se intenta la
 *  próxima vez. */
async function _empActualizarHallazgosSegunOrdenes() {
  const enOrden = () => _emp.hallazgos.filter(h => h.Estado === 'En orden');
  // La orden que no aparece pudo crearse en otro equipo después de la
  // última lectura de este: antes de reabrir nada se vuelven a leer las
  // órdenes, y si esa lectura falla no se reabre ninguno.
  let ordenesAlDia = false;
  const numeros = () => new Set(allOrdenes.map(o => o.NumeroOrden));
  if (enOrden().some(h => !numeros().has(h.OrdenNumero))) {
    const lecturaAnterior = _ultimaCargaOrdenesMs;
    await cargarOrdenes();
    ordenesAlDia = _ultimaCargaOrdenesMs !== lecturaAnterior;
  }
  const estadoOrden = new Map(allOrdenes.map(o => [o.NumeroOrden, o.Estado]));
  const cambios = {};
  enOrden().forEach(h => {
    const estado = estadoOrden.get(h.OrdenNumero);
    if (['Realizada', 'Cerrada'].includes(estado)) cambios[h.ID] = { Estado: 'Resuelto' };
    else if (estado === undefined && ordenesAlDia) cambios[h.ID] = { Estado: 'Abierto', OrdenNumero: '' };
  });
  if (!Object.keys(cambios).length) return;
  try {
    await _actualizarFilasPorClaveEnLote(SH.empalmeHallazgos, EMPALME_HALLAZGOS_COLS, 'ID', cambios);
    _emp.hallazgos.forEach(h => { if (cambios[h.ID]) Object.assign(h, cambios[h.ID]); });
  } catch (e) {
    console.warn('No se pudieron poner al día los hallazgos con su orden:', e.message);
  }
}

async function empMarcarHallazgoResuelto(id) {
  if (!esAdmin()) { alert('Solo un administrador puede cerrar hallazgos.'); return; }
  const h = _emp.hallazgos.find(x => x.ID === id);
  if (!h || !(await confirmarAccion({ titulo: '¿Marcar este hallazgo como resuelto?', aceptar: 'Marcar como resuelto' }))) return;
  try {
    await _actualizarFilaPorClave(SH.empalmeHallazgos, EMPALME_HALLAZGOS_COLS, 'ID', id, { Estado: 'Resuelto' });
    h.Estado = 'Resuelto';
    empRenderHallazgos();
    _empRenderKpis();
  } catch (e) {
    alert('No se pudo actualizar el hallazgo: ' + e.message);
  }
}

/* ── 3. Repuestos críticos ── */

function empCargarRepuestosEquipo() {
  const cont = document.getElementById('emprEditor');
  const equipo = document.getElementById('empr_equipo').value;
  if (!equipo) { cont.innerHTML = ''; return; }
  const repuestos = _emp.repuestos.filter(r => r.Equipo === equipo)
    .sort((a, b) => (Number(a['#']) || 0) - (Number(b['#']) || 0)).map(_repuestoDeFila);
  cont.innerHTML = _htmlTablaRepuestos('empr_tbody', repuestos) + (esAdmin()
    ? `<div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-top:10px">
        <button class="btn-add-row" data-onclick="hvdAgregarFilaRepuesto('empr_tbody')">+ Agregar repuesto</button>
        <button class="btn btn-primary" id="emprBtnGuardar" data-onclick="empGuardarRepuestos()">Guardar repuestos</button>
        <span id="emprMsg" style="font-size:13px"></span>
      </div>`
    : '<div style="font-size:13px;color:var(--text3);margin-top:10px">Solo lectura — un administrador puede editar los repuestos.</div>');
  if (esAdmin() && !repuestos.length) hvdAgregarFilaRepuesto('empr_tbody');
}

async function empGuardarRepuestos() {
  if (!esAdmin()) return;
  const equipo = document.getElementById('empr_equipo').value;
  const repuestos = _leerRepuestosEditorHVD('empr_tbody') || [];
  const btn = document.getElementById('emprBtnGuardar');
  btn.disabled = true;
  _empMensaje('emprMsg', 'Guardando…');
  try {
    await _guardarRepuestosHVD(equipo, repuestos);
    _invalidarCacheHoja(SH.hvdRepuestos);
    _emp.repuestos = _emp.repuestos.filter(r => r.Equipo !== equipo).concat(repuestos.map((r, i) => ({
      Equipo: equipo, '#': String(i + 1), Codigo: r.codigo, Nombre: r.nombre, Cantidad: r.cantidad, Ubicacion: '',
      Observacion: r.observacion, NumeroParte: r.numeroParte, Critico: r.critico ? 'SI' : '', Bodega: r.bodega, Proveedor: r.proveedor,
    })));
    _empMensaje('emprMsg', 'Repuestos guardados. También se ven en la Hoja de Vida del equipo.', 'ok');
    empRenderRepuestosConsolidado();
    _empRenderKpis();
  } catch (e) {
    _empMensaje('emprMsg', 'No se pudo guardar: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

/** Repuestos de todos los equipos que cumplen el filtro, críticos primero. */
function _empRepuestosFiltrados(filtro) {
  const orden = _empEquiposSede(operacionActual);
  return _emp.repuestos
    .filter(r => (r.Codigo || r.Nombre) && (filtro === 'comprar' ? r.Bodega === 'Comprar' : filtro === 'criticos' ? r.Critico === 'SI' : true))
    .sort((a, b) => (a.Critico === 'SI' ? 0 : 1) - (b.Critico === 'SI' ? 0 : 1) || orden.indexOf(a.Equipo) - orden.indexOf(b.Equipo));
}

function empRenderRepuestosConsolidado() {
  const cont = document.getElementById('emprConsolidado');
  const filtro = document.getElementById('empr_filtro').value;
  const lista = _empRepuestosFiltrados(filtro);
  if (!lista.length) {
    cont.innerHTML = _estadoVacio({
      icono: 'caja', compacto: true,
      titulo: filtro === 'comprar' ? 'No hay repuestos por comprar' : filtro === 'criticos' ? 'No hay repuestos marcados como críticos' : 'Todavía no hay repuestos',
      detalle: 'Se llena con los repuestos de cada equipo, arriba.',
    });
    return;
  }
  cont.innerHTML = `<table class="emp-tabla"><thead><tr><th>Equipo</th><th>Código</th><th>Repuesto</th><th>N° de parte</th><th>Cantidad</th><th>Bodega</th><th>Proveedor</th></tr></thead><tbody>
    ${lista.map(r => `<tr>
      <td style="white-space:nowrap;font-weight:600">${esc(r.Equipo)}</td>
      <td class="num">${esc(r.Codigo || '—')}</td>
      <td>${esc(r.Nombre || '—')}${r.Critico === 'SI' ? ' <span class="emp-chip alta">Crítico</span>' : ''}</td>
      <td>${esc(r.NumeroParte || '—')}</td>
      <td class="num">${esc(r.Cantidad || '—')}</td>
      <td>${r.Bodega ? `<span class="emp-chip ${r.Bodega === 'Comprar' ? 'abierto' : 'resuelto'}">${esc(r.Bodega)}</span>` : '<span class="emp-chip">Por confirmar</span>'}</td>
      <td>${esc(r.Proveedor || '—')}</td>
    </tr>`).join('')}</tbody></table>`;
}

/* ── 4. Conteo inicial de bodega ── */

function _empHtmlFilaBodega(p) {
  p = p || {};
  const td = 'style="padding:4px 6px"';
  return `<tr>
    <td ${td}><input data-campo="codigo" aria-label="Código" value="${esc(p.codigo || '')}" placeholder="FA-001" style="text-transform:uppercase" data-oninput="_aMayusculas(this)"></td>
    <td ${td}><input data-campo="nombre" aria-label="Nombre del producto" value="${esc(p.nombre || '')}" placeholder="Nombre del producto"></td>
    <td ${td}><input data-campo="cantidad" aria-label="Cantidad" type="number" min="0" step="any" inputmode="decimal" value="${esc(p.cantidad || '')}"></td>
    <td ${td}><input data-campo="unidad" aria-label="Unidad" value="${esc(p.unidad || 'Unidades')}"></td>
    <td ${td}><input data-campo="precio" aria-label="Precio" type="number" min="0" step="any" inputmode="decimal" value="${esc(p.precio || '')}" placeholder="Opcional"></td>
    <td ${td}><input data-campo="ubicacion" aria-label="Ubicación" value="${esc(p.ubicacion || '')}" placeholder="Opcional"></td>
    <td ${td}><select data-campo="tipo" aria-label="Tipo de producto">${EMPALME_TIPOS_PRODUCTO.map(t => `<option${t === (p.tipo || 'Repuestos') ? ' selected' : ''}>${t}</option>`).join('')}</select></td>
    <td style="padding:4px 6px;text-align:center"><button class="btn-del-row" title="Quitar fila" aria-label="Quitar fila" data-onclick="_quitarCercano(this, 'tr')">✕</button></td>
  </tr>`;
}

function empAgregarFilaBodega(p) {
  document.getElementById('empb_tbody').insertAdjacentHTML('beforeend', _empHtmlFilaBodega(p));
}

/** Un número tal como llega de un Excel en español: "1.200,5", "$ 85.000"
 *  o "85000". Devuelve el texto listo para Number(), o '' si está vacío. */
function _empNumeroPegado(v) {
  let s = String(v || '').replace(/[$\s]/g, '');
  if (!s) return '';
  if (s.includes('.') && s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
  else if (s.includes(',')) s = s.replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  return s;
}

/** Filas pegadas desde Excel (columnas separadas por tabulador): Código,
 *  Nombre, Cantidad, Unidad, Precio unitario, Ubicación. Si la primera fila
 *  es el encabezado, se salta. */
function _empParsearPegadoBodega(texto) {
  return String(texto || '').split(/\r?\n/)
    .map(linea => linea.split('\t').map(c => c.trim()))
    .filter(c => c.some(Boolean))
    .filter((c, i) => !(i === 0 && /c[oó]digo/i.test(c[0] || '')))
    .map(c => ({
      codigo: (c[0] || '').toUpperCase(), nombre: c[1] || '', cantidad: _empNumeroPegado(c[2]),
      unidad: c[3] || 'Unidades', precio: _empNumeroPegado(c[4]), ubicacion: c[5] || '',
    }));
}

function empPegarBodega() {
  const ta = document.getElementById('empb_pegar');
  const filas = _empParsearPegadoBodega(ta.value);
  if (!filas.length) { alert('No hay filas para pasar. Copia las celdas en Excel y pégalas en el cuadro.'); return; }
  // Las filas que están vacías se quitan antes de agregar las pegadas.
  document.querySelectorAll('#empb_tbody tr').forEach(tr => {
    const conDatos = [...tr.querySelectorAll('input')].some(i => i.dataset.campo !== 'unidad' && i.value.trim());
    if (!conDatos) tr.remove();
  });
  filas.forEach(empAgregarFilaBodega);
  ta.value = '';
  const det = ta.closest('details');
  if (det) det.open = false;
  aviso(`${filas.length} ${filas.length === 1 ? 'producto pasado' : 'productos pasados'} a la tabla. Revísalos y dale "Cargar al inventario".`, 'info');
}

function _empLeerBodega() {
  return [...document.querySelectorAll('#empb_tbody tr')].map((tr, i) => {
    const v = c => (tr.querySelector(`[data-campo="${c}"]`)?.value || '').trim();
    return { fila: i + 1, codigo: v('codigo').toUpperCase(), nombre: v('nombre'), cantidad: v('cantidad'),
             unidad: v('unidad') || 'Unidades', precio: v('precio'), ubicacion: v('ubicacion'), tipo: v('tipo') };
  }).filter(p => p.codigo || p.nombre || p.cantidad);
}

/** Problemas de la tabla de bodega antes de cargarla, uno por línea. */
function _empErroresBodega(items) {
  const errores = [];
  const vistos = new Map();
  items.forEach(p => {
    if (!p.codigo || !p.nombre) errores.push(`Fila ${p.fila}: falta el código o el nombre.`);
    if (!_esNumeroDecimal(p.cantidad) || Number(p.cantidad) <= 0) errores.push(`Fila ${p.fila}: la cantidad debe ser un número mayor que cero.`);
    if (p.precio && (!_esNumeroDecimal(p.precio) || Number(p.precio) < 0)) errores.push(`Fila ${p.fila}: el precio debe ser un número.`);
    if (p.codigo && vistos.has(p.codigo)) errores.push(`Fila ${p.fila}: el código ${p.codigo} ya está en la fila ${vistos.get(p.codigo)}.`);
    else if (p.codigo) vistos.set(p.codigo, p.fila);
  });
  return errores;
}

async function empCargarBodega() {
  if (!esAdmin()) { alert('Solo un administrador puede cargar el inventario inicial.'); return; }
  const msg = document.getElementById('empbMsg');
  const items = _empLeerBodega();
  if (!items.length) { _empMensaje('empbMsg', 'Agrega al menos un producto.', 'error'); return; }
  const errores = _empErroresBodega(items);
  if (errores.length) {
    msg.style.color = 'var(--danger)';
    msg.innerHTML = errores.slice(0, 5).map(esc).join('<br>') + (errores.length > 5 ? `<br>Y ${errores.length - 5} más.` : '');
    return;
  }
  // Lo que ya entró como inventario inicial no se vuelve a cargar: antes,
  // pegar la misma lista dos veces dejaba el stock al doble sin ningún aviso.
  const btn = document.getElementById('empbBtnCargar');
  btn.disabled = true;
  _empMensaje('empbMsg', 'Revisando lo que ya está cargado…');
  let yaCargados;
  try {
    yaCargados = new Set((await _empMovimientosBodegaInicial(operacionActual)).map(m => String(m.codigo).trim().toUpperCase()));
  } catch (e) {
    _empMensaje('empbMsg', 'No se pudo revisar lo que ya está cargado: ' + e.message, 'error');
    btn.disabled = false;
    return;
  }
  const repetidos = items.filter(p => yaCargados.has(p.codigo)).map(p => p.codigo);
  const nuevos = items.filter(p => !yaCargados.has(p.codigo));
  const listaRepetidos = repetidos.length > 8 ? `${repetidos.slice(0, 8).join(', ')} y ${repetidos.length - 8} más` : repetidos.join(', ');
  const comoCorregir = 'Si una cantidad cambió, corrígela con un ajuste en Inventario › Movimientos.';
  if (!nuevos.length) {
    _empMensaje('empbMsg', `${items.length === 1 ? 'Ese producto ya se cargó' : 'Todos esos productos ya se cargaron'} como inventario inicial (${listaRepetidos}); no se cargó nada otra vez. ${comoCorregir}`, 'error');
    btn.disabled = false;
    return;
  }
  _empMensaje('empbMsg', '');
  const nombreSede = OPERACIONES[operacionActual]?.nombre || '';
  const confirmado = await confirmarAccion({
    titulo: `¿Cargar ${nuevos.length} ${nuevos.length === 1 ? 'producto' : 'productos'} al inventario de ${nombreSede}?`,
    texto: 'Entran como inventario inicial.' + (repetidos.length
      ? ` ${repetidos.length === 1 ? 'Este ya se cargó antes y no se vuelve' : 'Estos ya se cargaron antes y no se vuelven'} a cargar: ${listaRepetidos}.` : ''),
    aceptar: nuevos.length === 1 ? 'Cargar producto' : 'Cargar productos' });
  if (!confirmado) { btn.disabled = false; return; }
  _empMensaje('empbMsg', 'Cargando… no cierres la página.');
  try {
    const r = await registrarConteoInicialInventarioDirecto(operacionActual, nuevos, _empQuien());
    document.getElementById('empb_tbody').innerHTML = '';
    empAgregarFilaBodega();
    _empMensaje('empbMsg', `Listo: ${r.ingresos} ${r.ingresos === 1 ? 'producto cargado' : 'productos cargados'} al inventario (${r.productosNuevos} ${r.productosNuevos === 1 ? 'nuevo' : 'nuevos'} en el catálogo).`
      + (repetidos.length ? ` No se repitieron los que ya estaban: ${listaRepetidos}. ${comoCorregir}` : ''), 'ok');
    empRenderBodegaCargada();
  } catch (e) {
    _empMensaje('empbMsg', 'No se pudo cargar: ' + e.message, 'error');
  } finally {
    btn.disabled = false;
  }
}

async function _empMovimientosBodegaInicial(sede) {
  return (await obtenerHistorialInventarioDirecto(sede, { tipo: 'INGRESO' })).filter(m => m.observaciones === EMPALME_OBS_BODEGA);
}

async function empRenderBodegaCargada() {
  const cont = document.getElementById('empbCargado');
  cont.innerHTML = '<div style="padding:16px;color:var(--text3);font-size:13px">Cargando…</div>';
  let movs;
  try { movs = await _empMovimientosBodegaInicial(operacionActual); }
  catch (e) { cont.innerHTML = `<div style="padding:16px;color:var(--danger);font-size:13px">${esc(e.message)}</div>`; return; }
  if (!movs.length) {
    cont.innerHTML = _estadoVacio({ icono: 'caja', compacto: true, titulo: 'Todavía no se ha cargado nada', detalle: 'Lo que se cargue arriba aparece aquí y en el Inventario de la sede.' });
    return;
  }
  cont.innerHTML = `<table class="emp-tabla"><thead><tr><th>Código</th><th>Producto</th><th>Cantidad</th><th>Precio unitario</th><th>Fecha</th><th>Cargado por</th></tr></thead><tbody>
    ${movs.map(m => `<tr>
      <td class="num">${esc(m.codigo)}</td><td>${esc(m.producto)}</td>
      <td class="num">${esc(m.cantidad.toLocaleString('es-CO'))}</td>
      <td class="num">${m.precioUnitario ? esc('$' + m.precioUnitario.toLocaleString('es-CO')) : '—'}</td>
      <td class="num">${esc(fmtFecha(m.fecha))}</td><td>${esc(m.responsable || '—')}</td>
    </tr>`).join('')}</tbody></table>`;
}

/* ── 5. Acta de empalme ── */

async function descargarActaEmpalme() {
  // En computador la pestaña se abre YA, antes de esperar datos, o el
  // navegador la bloquea como pop-up (ver descargarOrdenPDF).
  const ventana = _esNavegadorMovil() ? null : window.open('', '_blank');
  let bodega = null;
  try {
    await _empCargarDatos();
    await _empActualizarHallazgosSegunOrdenes();
    try { bodega = await _empMovimientosBodegaInicial(operacionActual); } catch (_) { bodega = null; }
  } catch (e) {
    if (ventana) { try { ventana.close(); } catch (_) { /* la ventana ya se cerró */ } }
    alert('No se pudo armar el acta: ' + e.message);
    return;
  }
  _empRenderKpis();
  _entregarDocumentoImprimible(_htmlActaEmpalme(operacionActual, bodega), ventana);
}

/** El acta en HTML, con lo que haya en _emp. bodega: los ingresos del
 *  conteo inicial, o null si no se pudo leer el inventario. */
function _htmlActaEmpalme(sede, bodega) {
  const nombreSede = OPERACIONES[sede]?.nombre || sede;
  const grupos = _empGruposEquipos(sede);
  const equipos = grupos.flatMap(g => g.equipos);
  const cuantos = estado => equipos.filter(e => (_empFicha(e)?.Estado || '') === estado).length;
  const sinRecibir = equipos.filter(e => !_empFicha(e)?.Estado).length;
  const hallazgos = [..._emp.hallazgos].sort((a, b) => (EMPALME_PRIORIDAD_ORDEN[a.Prioridad] ?? 3) - (EMPALME_PRIORIDAD_ORDEN[b.Prioridad] ?? 3));
  const comprar = _empRepuestosFiltrados('comprar');
  const v = x => esc(x || '—');

  const tablaEquipos = grupos.map(g => `
    <div class="grupo">${esc(g.grupo)}</div>
    <table><thead><tr><th style="width:15%">Equipo</th><th style="width:13%">Estado</th><th style="width:10%">Horómetro</th><th style="width:18%">Último mantenimiento</th><th style="width:17%">Manuales entregados</th><th>Observaciones</th></tr></thead><tbody>
    ${g.equipos.map(e => {
      const f = _empFicha(e) || {};
      const fotos = _emp.fotos.filter(x => x.Equipo === e).length;
      return `<tr><td><b>${esc(e)}</b></td><td>${v(f.Estado || 'Sin recibir')}</td>
        <td class="num">${f.Horometro ? esc(Number(f.Horometro).toLocaleString('es-CO')) + ' h' : '—'}</td>
        <td>${f.UltimoMantFecha ? esc(fmtFecha(f.UltimoMantFecha)) : '—'}${f.UltimoMantDetalle ? '<br><span class="mut">' + esc(f.UltimoMantDetalle) + '</span>' : ''}</td>
        <td>${v(String(f.Documentacion || '').split('|').filter(Boolean).join(', '))}</td>
        <td>${v(f.Observaciones)}${fotos ? `<br><span class="mut">${fotos} ${fotos === 1 ? 'foto' : 'fotos'} en el sistema</span>` : ''}</td></tr>`;
    }).join('')}</tbody></table>`).join('');

  // Detalle por equipo: solo los campos que se llenaron y, en los
  // compresores, los ítems de la evaluación técnica que tienen calificación.
  const compresores = new Set(_pmCompresores(sede));
  const detalle = equipos.map(e => {
    const f = _empFicha(e) || {};
    const llenos = _empCamposFicha(e).filter(c => String(f[c.col] || '').trim());
    const ev = _empEvaluacion(e);
    const items = compresores.has(e) ? EMPALME_EVALUACION_COMPRESORES.filter(i => ev[i.id]?.Estado || ev[i.id]?.Observaciones) : [];
    // Los mantenimientos anteriores cargados del Excel: cuántos y de qué fechas.
    const mants = _empMantenimientosDe(e);
    const filaMants = mants.length ? `<tr><th>Mantenimientos anteriores registrados</th><td>${mants.length}${mants.length > 1
      ? `, del ${esc(fmtFecha(mants[mants.length - 1].Fecha))} al ${esc(fmtFecha(mants[0].Fecha))}` : `, del ${esc(fmtFecha(mants[0].Fecha))}`}</td></tr>` : '';
    if (!llenos.length && !items.length && !filaMants) return '';
    return `<div class="equipo-detalle">
      <div class="grupo">${esc(e)}${f.Estado ? ' · ' + esc(f.Estado) : ''}</div>
      ${llenos.length || filaMants ? `<table class="kv"><tbody>${llenos.map(c => `<tr><th>${esc(c.label)}</th><td style="white-space:pre-line">${esc(f[c.col])}</td></tr>`).join('')}${filaMants}</tbody></table>` : ''}
      ${items.length ? `<table><thead><tr><th>Evaluación técnica</th><th style="width:12%">Estado</th><th style="width:38%">Observaciones</th></tr></thead><tbody>
        ${items.map(i => `<tr><td>${esc(i.texto)}</td><td>${v(ev[i.id].Estado)}</td><td>${v(ev[i.id].Observaciones)}</td></tr>`).join('')}</tbody></table>` : ''}
    </div>`;
  }).join('');
  const evaluados = equipos.filter(e => compresores.has(e) && EMPALME_EVALUACION_COMPRESORES.every(i => _empEvaluacion(e)[i.id]?.Estado)).length;
  const mantenimientos = _emp.mantenimientos.filter(m => equipos.includes(m.Equipo)).length;

  const tablaHallazgos = hallazgos.length
    ? `<table><thead><tr><th style="width:10%">Prioridad</th><th style="width:15%">Equipo</th><th>Qué se encontró</th><th style="width:16%">Estado</th></tr></thead><tbody>
      ${hallazgos.map(h => `<tr><td>${v(h.Prioridad)}</td><td>${v(h.Equipo)}</td><td style="white-space:pre-line">${v(h.Descripcion)}</td>
        <td>${v(h.Estado || 'Abierto')}${h.OrdenNumero ? '<br><span class="mut">' + esc(h.OrdenNumero) + '</span>' : ''}</td></tr>`).join('')}</tbody></table>`
    : '<p class="mut">No se registraron hallazgos.</p>';

  const tablaComprar = comprar.length
    ? `<table><thead><tr><th>Equipo</th><th>Código</th><th>Repuesto</th><th>N° de parte</th><th>Cantidad</th><th>Proveedor</th></tr></thead><tbody>
      ${comprar.map(r => `<tr><td>${v(r.Equipo)}</td><td>${v(r.Codigo)}</td><td>${v(r.Nombre)}${r.Critico === 'SI' ? ' <b>(crítico)</b>' : ''}</td>
        <td>${v(r.NumeroParte)}</td><td class="num">${v(r.Cantidad)}</td><td>${v(r.Proveedor)}</td></tr>`).join('')}</tbody></table>`
    : '<p class="mut">No hay repuestos marcados para comprar.</p>';

  const tablaBodega = bodega === null
    ? '<p class="mut">No se pudo leer el inventario al generar el acta.</p>'
    : bodega.length
      ? `<table><thead><tr><th>Código</th><th>Producto</th><th>Cantidad</th><th>Precio unitario</th></tr></thead><tbody>
        ${bodega.map(m => `<tr><td>${v(m.codigo)}</td><td>${v(m.producto)}</td><td class="num">${esc(m.cantidad.toLocaleString('es-CO'))}</td>
          <td class="num">${m.precioUnitario ? esc('$' + m.precioUnitario.toLocaleString('es-CO')) : '—'}</td></tr>`).join('')}</tbody></table>`
      : '<p class="mut">No se cargó inventario inicial de bodega.</p>';

  const fecha = new Date().toLocaleDateString('es-CO', { day: 'numeric', month: 'long', year: 'numeric' });
  return `<!DOCTYPE html><html lang="es"><head>
<meta charset="UTF-8">
<title>Acta de empalme — ${esc(nombreSede)}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;color:#222;margin:0;padding:24px}
  h1{font-size:18px;color:#02457A;margin:0 0 4px}
  .sub{font-size:11px;color:#666;margin-bottom:18px}
  .section-title{background:#e8eef7;color:#02457A;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:6px 10px;margin:18px 0 10px;border-left:3px solid #02457A}
  .grupo{font-size:11px;font-weight:700;color:#02457A;text-transform:uppercase;margin:12px 0 6px}
  .equipo-detalle{page-break-inside:avoid;margin-bottom:8px}
  table.kv th{background:#f0f3f8;color:#02457A;width:32%;text-transform:none;font-size:11px}
  .resumen{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}
  .dato{padding:8px 10px;background:#f5f5f5;border-radius:6px}
  .dato b{display:block;font-size:18px;color:#02457A}
  table{width:100%;border-collapse:collapse;margin-bottom:10px;page-break-inside:auto}
  tr{page-break-inside:avoid}
  th{background:#02457A;color:#fff;padding:5px 8px;text-align:left;font-size:10px;text-transform:uppercase}
  td{padding:5px 8px;border-bottom:1px solid #e5e5e5;vertical-align:top}
  td.num{white-space:nowrap}
  .mut{color:#777;font-size:11px}
  .firmas{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:50px;page-break-inside:avoid}
  .firma .linea{height:50px;border-bottom:1px solid #333;margin-bottom:6px}
  .footer{margin-top:30px;padding-top:10px;border-top:1px solid #ddd;font-size:10px;color:#aaa;text-align:center}
  @media print{body{padding:0}}
</style>
</head><body>
<h1>Acta de empalme de entrega — ${esc(nombreSede)}</h1>
<div class="sub">Generada el ${esc(fecha)} por ${v(_empQuien())}</div>

<div class="section-title">Resumen</div>
<div class="resumen">
  <div class="dato"><b>${equipos.length - sinRecibir} de ${equipos.length}</b>equipos recibidos</div>
  <div class="dato"><b>${cuantos('Operativo')}</b>operativos</div>
  <div class="dato"><b>${cuantos('Operativo con fallas')}</b>operativos con fallas</div>
  <div class="dato"><b>${cuantos('Fuera de servicio')}</b>fuera de servicio</div>
  <div class="dato"><b>${hallazgos.length}</b>hallazgos (${hallazgos.filter(h => h.Estado !== 'Resuelto').length} sin resolver)</div>
  <div class="dato"><b>${comprar.length}</b>repuestos por comprar</div>
  <div class="dato"><b>${bodega ? bodega.length : '—'}</b>productos en bodega</div>
  <div class="dato"><b>${sinRecibir}</b>equipos sin recibir</div>
  ${compresores.size ? `<div class="dato"><b>${evaluados} de ${compresores.size}</b>compresores con evaluación técnica completa</div>` : ''}
  ${mantenimientos ? `<div class="dato"><b>${mantenimientos}</b>mantenimientos anteriores registrados</div>` : ''}
</div>

<div class="section-title">Estado de los equipos al recibir</div>
${tablaEquipos}

${detalle ? `<div class="section-title">Detalle por equipo</div>\n${detalle}` : ''}

<div class="section-title">Hallazgos</div>
${tablaHallazgos}

<div class="section-title">Repuestos por comprar</div>
${tablaComprar}

<div class="section-title">Inventario inicial de bodega</div>
${tablaBodega}

<div class="firmas">
  <div class="firma"><div class="linea"></div><b>Entrega</b><div class="mut">Nombre, cargo y empresa</div></div>
  <div class="firma"><div class="linea"></div><b>Recibe</b><div class="mut">Nombre, cargo y empresa</div></div>
</div>

<div class="footer">Acta de empalme · ${esc(nombreSede)} · Sistema de Órdenes de Trabajo · ${esc(new Date().toLocaleString('es-CO'))}</div>
<script>window.onload=()=>window.print()<\/script>
</body></html>`;
}
