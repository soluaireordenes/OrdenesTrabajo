/* ══════════════════════════════════════════════
   LECTURAS POR FORMATO DE EQUIPO (Perú; los secadores y las bombas de
   vacío de Zipaquirá 2; y las bombas de vacío y la termografía de Zipaquirá)

   Perú anotaba las lecturas de sus equipos en listas de SharePoint, una
   por tipo de equipo, cada una con las variables de su panel. Aquí está
   cada lista como un formato (FORMATOS_EQUIPOS): qué equipos lo usan y qué
   variables lleva. Las pestañas de Reportes de la sede
   (PESTANAS_FORMATOS_POR_SEDE) juntan los formatos de un mismo tipo de
   equipo: se elige el equipo y el formulario muestra las variables de su
   formato. Cada pestaña guarda en su propia pestaña de la hoja de la sede
   (LecturasSecadores, LecturasDrycoolers…), con una columna por variable.

   Las variables van con los nombres de las listas (corregidas las tildes),
   sin rango normal, y se pueden dejar vacías: solo el estado del equipo es
   obligatorio. Lo que se escribe en una variable numérica tiene que ser un
   número. El horómetro de cada formato (horometro: true) pasa a "Horas de
   Operación" del Plan, como en el reporte de compresores.

   Los compresores de Alta y de Baja (Hanwha y Centac) siguen en su propio
   reporte (REPORTE_COMPRESORES_CAMPOS_PERU y _CENTAC), que ya tenía el
   formato de sus listas.
══════════════════════════════════════════════ */
const ESTADOS_EQUIPO_LECTURA = ['Operando', 'No operando', 'En espera'];
const SI_NO_LECTURA = ['Sí', 'No'];

/** Un campo de un formato. La columna (y el id) llevan el prefijo del
 *  formato: "Estado" o "Nivel de aceite" de un secador Fusheng no se
 *  mezclan con los de un Kaeser, y "Estado" a secas es la columna de si la
 *  fila está activa o eliminada. */
function _campoLectura(prefijo, grupo, nombre, label, extra) {
  return Object.assign({ grupo, id: prefijo + nombre, col: prefijo + nombre, label }, extra || {});
}
function _camposLectura(prefijo, filas) {
  return filas.map(([grupo, nombre, label, extra]) => _campoLectura(prefijo, grupo, nombre, label, extra));
}
const _ESTADO_LECTURA = ['Estado', 'Estado', 'Estado del equipo', { opciones: ESTADOS_EQUIPO_LECTURA, requerido: true }];
const _NIVEL_ACEITE_LECTURA = ['Aceite', 'NivelAceite', 'Nivel de aceite', { opciones: NIVELES_ACEITE_PERU }];
const _INFO_LECTURA = ['Observaciones', 'InfoComplementaria', 'Información complementaria', { texto: true }];
// Lo que se lee del aire en cada secador de Zipaquirá 2.
const _AIRE_SECADOR_Z2 = [
  ['Aire', 'TempEntradaAire', 'Temperatura de aire de entrada [°C]'],
  ['Aire', 'TempSalidaAire', 'Temperatura de aire de salida [°C]'],
  ['Aire', 'PresionEntradaAire', 'Presión de aire de entrada [PSI]'],
  ['Aire', 'PresionSalidaAire', 'Presión de aire de salida [PSI]'],
  ['Secado', 'PuntoRocio', 'Punto de rocío [°C]'],
];

// Las variables de las bombas de vacío de Zipaquirá 2: las IR, la Kaeser y
// las Sullair llevan las tres primeras; las Pneumofore, las de su panel. La
// presión de vacío de las Pneumofore es absoluta (no baja de cero): sin el
// botón +/−.
const _VARIABLES_BOMBA_VACIO = [
  ['Aceite', 'PresionAceite', 'Presión de aceite [PSI]'],
  ['Vacío', 'FiltroVacio', 'Filtro de vacío [inHg]'],
  ['Agua', 'TempAgua', 'Temperatura de agua [°C]'],
];
const _VARIABLES_BOMBA_VACIO_PNEUMOFORE = [
  ['Vacío', 'PresionAbsolutaVacio', 'Presión absoluta de vacío [mbar]', { negativo: false }],
  ['Filtro', 'DiferencialFiltroAdmision', 'Diferencial del filtro de admisión [bar]'],
  ['Aceite', 'TempAceite', 'Temperatura de aceite [°C]'],
];
// Las de Zipaquirá: las del documento "Reporte Bombas de vacío" (diciembre
// de 2026), en su orden y con los nombres de cada panel. Las que ya se
// tomaban siguen en su misma columna (Inlet Filter era "Filtro de vacío" y
// Oil Pressure, "Presión de aceite"). La temperatura de agua de las Sullair
// ya no se toma: queda archivada, solo para las lecturas que la tienen.
const _VARIADOR_PNEUMOFORE = {
  feedback: ['Variador', 'Feedback', 'Feedback [mbar]'], setpoint: ['Variador', 'Setpoint', 'Setpoint [mbar]'],
  frecuencia: ['Variador', 'Frecuencia', 'Frecuencia [Hz]'], par: ['Variador', 'ParMotor', 'Par del motor [%]'],
  intensidad: ['Variador', 'Intensidad', 'Intensidad [A]'], temperatura: ['Variador', 'TempVariador', 'Temperatura [°C]'],
  potencia: ['Variador', 'Potencia', 'Potencia [kW]'],
};
const _HORAS_BOMBA_VACIO = ['Horas', 'HorasServicio', 'Horas de servicio', { horometro: true }];
const _BOMBA_PNEUMOFORE_Z1 = _VARIABLES_BOMBA_VACIO_PNEUMOFORE.map(([, ...v]) => ['Bomba', ...v]);
const _VARIABLES_PNEUMOFORE_Z1 = (v => [..._BOMBA_PNEUMOFORE_Z1,
  v.feedback, v.setpoint, ['Variador', 'LocalFeedback', 'Local Feedback [mbar]'], v.frecuencia, v.par, v.intensidad,
  ['Variador', 'EstadoVariador', 'Estado', { texto: 'linea' }], v.temperatura, v.potencia, _HORAS_BOMBA_VACIO])(_VARIADOR_PNEUMOFORE);
const _VARIABLES_PNEUMOFORE10_Z1 = (v => [..._BOMBA_PNEUMOFORE_Z1,
  v.par, v.setpoint, v.feedback, v.frecuencia, ['Variador', 'VelocidadMotor', 'Velocidad del motor [rpm]'], v.intensidad, v.temperatura,
  ['Variador', 'DriveStatus', 'DriveStatus', { texto: 'linea' }], v.potencia, _HORAS_BOMBA_VACIO])(_VARIADOR_PNEUMOFORE);
const _VARIABLES_SULLAIR_Z1 = [
  ['Panel', 'FiltroVacio', 'Inlet Filter [inHg]', { negativo: true }], ['Panel', 'VacioEntrada', 'Inlet Vacuum [inHg]', { negativo: true }],
  ['Panel', 'PresionAceite', 'Oil Pressure [PSI]'], ['Panel', 'TempDescarga', 'Discharge Temp [°C]'],
  ['Panel', 'FiltroFluido', 'Fluid Filter [PSI]'], ['Panel', 'Separador', 'Separator [PSI]'],
  _HORAS_BOMBA_VACIO,
  ['Agua', 'TempAgua', 'Temperatura de agua [°C]', { archivado: true }],
];

// Medición de vibraciones de las bombas de vacío de Falcon (Zipaquirá,
// diciembre de 2026; ver vibraciones.js): el equipo y su modelo, en el orden
// del documento. De cada una, si está en ON o en OFF y, en ON, lo que da el
// UNI-T UT315A en sus cuatro puntos. Sin rango normal hasta que se conozca.
const VIB_MODELOS = {
  'BOMBA DE VACIO PNEUMOFORE 1': 'UV30 V55', 'BOMBA DE VACIO PNEUMOFORE 2': 'UV30 V55', 'BOMBA DE VACIO PNEUMOFORE 3': 'UV30 V55',
  'BOMBA DE VACIO SULLAIR 1': 'SV 20', 'BOMBA DE VACIO SULLAIR 2': 'SV 20', 'BOMBA DE VACIO SULLAIR 3': 'SV 20',
  // El documento las llama Pneumofore 4 y Kaeser 5; en la app son la 10 y la
  // 7, las mismas bombas.
  'BOMBA DE VACIO PNEUMOFORE 10': 'UV30 V55', 'BOMBA DE VACIO KAESER 7': 'CSV 150',
};
const VIB_COL_ESTADO = 'VibEstado';
/** Las variables de un equipo: si está en ON o en OFF y las mediciones de sus
 *  cuatro puntos. partes: lo que se mide por separado en el mismo equipo (el
 *  motor y el ventilador de un compresor), con un solo ON/OFF. */
const _variablesVibraciones = (estado, partes = ['']) => [['Estado', 'Estado', estado, { opciones: ['ON', 'OFF'], requerido: true }]]
  .concat(partes.flatMap(parte => [1, 2, 3, 4].flatMap(n => {
    const punto = (parte ? parte + ' — ' : '') + 'Punto ' + n;
    return [['Aceleracion', 'Aceleración A [m/s²]'], ['Velocidad', 'Velocidad V [cm/s]'], ['Desplazamiento', 'Desplazamiento D [mm]']]
      .map(([nombre, corto]) => [punto, `${parte}P${n}${nombre}`, `${punto} — ${corto}`, { corto, negativo: false, mostrarSi: { col: VIB_COL_ESTADO, valores: ['ON'] } }]);
  })));
// Los motores del documento "Medición de Vibraciones Falcon" (diciembre de
// 2026), por sección y en su orden. El documento dice IR200: es el IR160 de
// emergencia, y va con el nombre que ya tiene en la app.
const VIB_MOTORES_FALCON = [
  { grupo: 'Drycoolers', equipos: [1, 2, 3, 4].flatMap(d => [1, 2].map(b => `DRYCOOLER ${d} BOMBA ${b}`)) },
  { grupo: 'Compresores de tornillo', equipos: ['COMPRESOR NX220', 'COMPRESOR IR160', 'COMPRESOR NX55', 'COMPRESOR NX18'] },
  { grupo: 'Bombas de recirculación (segundo piso)', equipos: ['BOMBA DE RECIRCULACION 1', 'BOMBA DE RECIRCULACION 2'] },
];
// La termografía del documento "Termografía Operación Falcon" (Zipaquirá,
// diciembre de 2026): la temperatura de cada punto en las cinco ubicaciones,
// en su orden, entre el número de la foto con la que inicia y el de la foto
// con la que finaliza. Cada tablero o equipo es un grupo de casillas chicas
// (compacto: lo que dice cada una). El documento dice IR 200 HP: es el IR160
// de emergencia. Sin rango normal hasta que se conozca.
const TERMOGRAFIA_FALCON = (() => {
  const puntos = (grupo, col, n) => Array.from({ length: n }, (_, i) => [grupo, `${col}P${i + 1}`, `${grupo}, punto ${i + 1} [°C]`, { compacto: `Punto ${i + 1}` }]);
  const uno = (grupo, col) => [[grupo, col, `${grupo} [°C]`, { compacto: 'Temperatura' }]];
  const compresor = (c, ups) => [
    [c, c + 'Arrancador', `Arrancador del ${c} [°C]`, { compacto: 'Arrancador' }],
    [c, c + 'CablesEntrada', `Entrada de cables del arrancador del ${c} [°C]`, { compacto: 'Entrada de cables' }],
    [c, c + 'CablesSalida', `Salida de cables del arrancador del ${c} [°C]`, { compacto: 'Salida de cables' }],
    ...[1, 2, 3].map(n => [c, `${c}Cable${n}`, `Entrada del compresor ${c}, cable ${n} [°C]`, { compacto: `Compresor cable\u00a0${n}` }]),
    ...(ups ? [[c, c + 'UPS', `UPS del ${c} [°C]`, { compacto: 'UPS' }]] : []),
  ];
  return {
    'Primer piso': [...compresor('CA1'), ...compresor('CA2'), ...['CA3', 'CB1', 'CB2', 'CB3', 'CB4'].flatMap(c => compresor(c, true)),
      ...uno('Transformador primer piso', 'TransformadorPiso1'), ...puntos('Tablero de control de compresores', 'TableroCompresores', 4),
      ...puntos('Tablero de secadores', 'TableroSecadores', 2), ...puntos('Tablero de Drycooler', 'TableroDrycooler', 2)],
    'Segundo piso': [...puntos('Tablero de bombas de recirculación', 'TableroRecirculacion', 12), ...puntos('Bombas de recirculación', 'BombasRecirculacion', 2),
      ...[1, 2, 3, 4].flatMap(n => puntos('Secador de baja ' + n, 'SecadorBaja' + n, 6)), ...puntos('Tablero segundo piso', 'TableroPiso2', 2),
      ...uno('Transformador segundo piso', 'TransformadorPiso2'), ...uno('Tablero 110 V segundo piso', 'Tablero110VPiso2'),
      ...[1, 2, 3].flatMap(n => puntos('Tablero de control del HOC ' + n, 'TableroHOC' + n, 3))],
    'Tercer piso': [22, 7, 7, 7].flatMap((n, i) => puntos('Drycooler ' + (i + 1), 'Drycooler' + (i + 1), n)),
    'Sala de emergencia': [...puntos('Tablero de emergencia', 'TableroEmergencia', 7), ...puntos('Transferencia de emergencia', 'TransferenciaEmergencia', 4),
      ...puntos('Compresor NX220', 'NX220', 6), ...puntos('Compresor IR160 (respaldo de emergencia)', 'IR160', 3), ...puntos('Secador de emergencia', 'SecadorEmergencia', 3)],
    'Decorado': [...puntos('Tablero principal de decorado', 'TableroDecorado', 7), ...uno('Secador de decorado', 'SecadorDecorado'),
      ...puntos('Tablero de compresor NXV55', 'TableroNXV55', 6)],
  };
})();
const _formatoTermografia = ubicacion => ({ titulo: 'Termografía ' + ubicacion.toLowerCase(), equipos: [ubicacion], campos: _camposLectura('Ter', [
  ['Foto inicial', 'FotoInicial', 'Número de foto con la que inicia', { texto: 'linea' }], ...TERMOGRAFIA_FALCON[ubicacion],
  ['Foto final', 'FotoFinal', 'Número de foto con la que finaliza', { texto: 'linea' }],
]) });
const _BOMBAS_VACIO_Z2 = marca => EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'].filter(e => marca.test(e));
const FORMATOS_EQUIPOS = {
  // ── Arrancadores (Altronics) de los Hanwha ──
  // La lista decía CA1 a CA4, pero los datos se toman de los cuatro Hanwha:
  // CA1, CA2, CB3 y CB4 (confirmado por la operación, diciembre de 2026).
  arrancadores: { titulo: 'Arrancador Altronics', lista: 'LECTURA_ARRANCADORES', equipos: ['CA1', 'CA2', 'CB3', 'CB4'],
    campos: _camposLectura('Arr', [
      ['Amperaje', 'AmperajeL1', 'Amperaje L1 [A]'], ['Amperaje', 'AmperajeL2', 'Amperaje L2 [A]'], ['Amperaje', 'AmperajeL3', 'Amperaje L3 [A]'],
      ['Voltaje', 'VoltajeL1L2', 'Voltaje L1-L2 [V]'], ['Voltaje', 'VoltajeL2L3', 'Voltaje L2-L3 [V]'], ['Voltaje', 'VoltajeL3L1', 'Voltaje L3-L1 [V]'],
    ]) },

  // ── Secadores ──
  fusheng: { titulo: 'Secador Fusheng', lista: 'LECT_FUSHENG', equipos: ['SCA1', 'SCA2', 'SCB3', 'SCB4'],
    campos: _camposLectura('Fus', [
      _ESTADO_LECTURA,
      ['Eléctrico', 'Amperimetro', 'Amperímetro [A]'], ['Eléctrico', 'Voltimetro', 'Voltímetro [V]'],
      ['Refrigerante', 'PresionDescargaRefrigerante', 'Presión de descarga de refrigerante'],
      ['Refrigerante', 'PresionSuccionRefrigerante', 'Presión de succión de refrigerante'],
      ['Aire', 'PresionEntradaAire', 'Presión de entrada de aire'], ['Aire', 'PresionSalidaAire', 'Presión de salida de aire'],
      ['Aire', 'TempEntradaAire', 'Temperatura de entrada de aire [°C]'], ['Aire', 'TempSalidaAire', 'Temperatura de salida de aire [°C]'],
      ['Agua de enfriamiento', 'TempEntradaAgua', 'Temperatura de entrada de agua de enfriamiento [°C]'],
      ['Agua de enfriamiento', 'TempSalidaAgua', 'Temperatura de salida de agua de enfriamiento [°C]'],
      ['Historial', 'ErrorHistorial', '¿El equipo presenta algún error en el historial?', { opciones: SI_NO_LECTURA }],
      _INFO_LECTURA,
    ]) },
  // SCE1 (FS Curtis CR1560) no tiene lista propia: va con este formato, el de
  // SCE2, el otro secador de emergencia (pedido por la operación).
  secadorIR: { titulo: 'Secador Ingersoll Rand / Emergencia', lista: 'SEC_IR_SOTANO', equipos: ['SCA3A', 'SCA3B', 'SCE1', 'SCE2'],
    campos: _camposLectura('Sir', [
      ['Estado', 'Estado', 'Estado del módulo', { opciones: ESTADOS_EQUIPO_LECTURA, requerido: true }],
      ['Panel', 'ChillerTemp', 'CHLLR TEMP — Temperatura del chiller'],
      ['Panel', 'Compresor', 'COMPRSS — Compresor', { opciones: ['ON', 'OFF'] }],
      ['Panel', 'PDish', 'P DISH — Presión de descarga'], ['Panel', 'TSuction', 'T SUCTION — Temperatura de succión'],
      ['Panel', 'PSuction', 'P SUCTION — Presión de succión'],
      ['Panel', 'CodAlarma', 'Código de alarma', { opciones: ['HI PRESS CO', 'LO PRESS CO', 'HI TEMP ALRM', 'LO TEMP ALRM'] }],
      ['Horas', 'CumDryHr', 'CUM DRY HR — Horas acumuladas del secador', { horometro: true }],
      ['Horas', 'CumCompHr', 'CUM COMP HR — Horas acumuladas del compresor'],
      ['Observaciones', 'Observacion', 'Observación', { texto: true }],
    ]) },
  kaeser: { titulo: 'Secador Kaeser', lista: 'LECT_KAESER', equipos: ['SCB1A', 'SCB1B', 'SCB2A', 'SCB2B'],
    campos: _camposLectura('Kae', [
      _ESTADO_LECTURA,
      ['Presión', 'PresionOcupacion', 'Presión de ocupación actual',
        { opciones: ['Rojo — presión crítica', 'Amarillo — presión alta', 'Verde — presión óptima', 'Azul — presión baja'] }],
      ['Aire', 'TempSalidaAire', 'Temperatura de aire de salida [°C]'], ['Aire', 'TempEntradaAire', 'Temperatura de aire de entrada [°C]'],
      ['Horas', 'HorasServicio', 'Horas de servicio', { horometro: true }], ['Horas', 'HorasCarga', 'Horas de carga'],
      ['Horas', 'HorasVacio', 'Horas de vacío'], ['Horas', 'HorasMotor', 'Horas de trabajo de motor'],
      ['Horas', 'HorasMantenimiento', 'Horas restantes para mantenimiento'],
      ['Energía', 'ConsumoEnergia', 'Consumo acumulado de energía eléctrica [kWh]'],
      ['Errores', 'ErrorHistorial', '¿El equipo presenta algún error en el historial?', { opciones: SI_NO_LECTURA }],
      ['Errores', 'CodigoError', 'Código del error'], ['Errores', 'HorasError', 'Horas de servicio de la última aparición del error'],
      ['Errores', 'FrecuenciaError', 'Frecuencia de aparición del error'],
      ['Errores', 'OtroError', '¿El equipo presenta otro error en el historial?', { opciones: SI_NO_LECTURA }],
      ['Errores', 'CodigoError2', 'Código del error 2'], ['Errores', 'HorasError2', 'Horas de servicio de la última aparición del error 2'],
      ['Errores', 'FrecuenciaError2', 'Frecuencia de aparición del error 2'],
      _INFO_LECTURA,
    ]) },
  risheng: { titulo: 'Secador Risheng', lista: 'LECT_RISHENG', equipos: ['SCDA', 'SCDB'],
    campos: _camposLectura('Ris', [
      _ESTADO_LECTURA,
      ['Secado', 'PuntoRocio', 'Punto de rocío', { opciones: ['Verde', 'Azul', 'Amarillo', 'Rojo'] }],
      ['Secado', 'DeltaTemp', 'Delta de temperatura de entrada y salida (diferencia)'],
      _INFO_LECTURA,
    ]) },

  // ── Compresores de emergencia ──
  kaishan: { titulo: 'Compresor Kaishan (CE1)', lista: 'LECT_KAISHAN_CE1', equipos: ['CE1'],
    campos: _camposLectura('Kai', [
      _ESTADO_LECTURA,
      ['Panel', 'Presion', 'Presión [PSI]'], ['Panel', 'Temperatura', 'Temperatura [°C]'], ['Panel', 'Frecuencia', 'Frecuencia [Hz]'],
      ['Panel', 'Potencia', 'Potencia [HP]'], ['Panel', 'ParVent', 'Par vent [Hz]'], ['Panel', 'PresionSistema', 'Presión de sistema [PSI]'],
      ['Panel', 'DifPresSeparador', 'Dif. pres. sep. A-A [PSI]'], ['Panel', 'TempSistema', 'Temp. sistema [°C]'],
      ['Ventilador', 'VelVentilador', 'Velocidad de ventilador [RPM]'], ['Ventilador', 'FrecVentilador', 'Frecuencia de ventilador [Hz]'],
      ['Ventilador', 'CorrienteVentilador', 'Corriente de ventilador [A]'], ['Ventilador', 'VoltVentilador', 'Voltaje de ventilador [V]'],
      ['Ventilador', 'PotVentilador', 'Potencia de ventilador [HP]'], ['Ventilador', 'EnergiaVentilador', 'Energía eléctrica ventilador [HP/h]'],
      ['Motor', 'VelMotor', 'Velocidad de motor [RPM]'], ['Motor', 'FrecMotor', 'Frecuencia de motor [Hz]'],
      ['Motor', 'CorrienteMotor', 'Corriente de motor [A]'], ['Motor', 'VoltMotor', 'Voltaje de motor [V]'],
      ['Motor', 'PotMotor', 'Potencia de motor [HP]'], ['Motor', 'EnergiaMotor', 'Energía eléctrica motor [HP/h]'],
      ['Motor', 'EnergiaTotalMotor', 'Energía eléctrica total motor [HP/h]'],
      ['Tiempos de uso', 'UsoFiltroAceite', 'Tiempo de uso filtro de aceite [h]'], ['Tiempos de uso', 'UsoFiltroSeparador', 'Tiempo de uso filtro separador [h]'],
      ['Tiempos de uso', 'UsoFiltroAire', 'Tiempo de uso filtro de aire [h]'], ['Tiempos de uso', 'UsoAceite', 'Tiempo de uso aceite [h]'],
      ['Tiempos de uso', 'UsoGrasaMotor', 'Tiempo de uso grasa motor [h]'],
      ['Horas', 'Horometro', 'Horómetro', { horometro: true }],
      _NIVEL_ACEITE_LECTURA,
      ['Historial', 'ErrorReciente', '¿Presenta algún error reciente en el historial?', { opciones: SI_NO_LECTURA }],
      _INFO_LECTURA,
    ]) },
  curtisCE2: { titulo: 'Compresor FS Curtis (CE2)', lista: 'LECT_CURTIS_CE2', equipos: ['CE2'],
    campos: _camposLectura('Cce', [
      _ESTADO_LECTURA,
      ['Panel', 'PresionRed', 'Dis. P — Presión de la red [PSI]'], ['Panel', 'Temperatura', 'Dis. T — Temperatura [°C]'],
      ['Horas', 'HorasServicio', 'Run time — Horas de servicio', { horometro: true }], ['Horas', 'HorasCarga', 'Load time — Horas de carga'],
      ['Panel', 'Carga', 'Load — Estado [%]'],
      ['Separador y aceite', 'PresionTanque', 'Oil tank P — Presión del tanque separador [PSI]'],
      ['Separador y aceite', 'TempTanque', 'Oil tank T — Temperatura del tanque separador [°C]'],
      ['Separador y aceite', 'DifSeparador', 'Separa. P — Diferencial de presión en separador [PSI]'],
      ['Separador y aceite', 'PresionEntradaAceite', 'Inlet oil P — Presión de entrada de aceite [PSI]'],
      ['Separador y aceite', 'TempEntradaAceite', 'Inlet oil T — Temperatura de entrada de aceite [°C]'],
      ['Separador y aceite', 'PresionFiltroAceite', 'OF Inlet P — Presión de entrada filtro de aceite [PSI]'],
      ['Separador y aceite', 'DifFiltroAceite', 'OF Diff P — Presión diferencial filtro de aceite [PSI]'],
      ['Segunda etapa', 'PresionEtapa2', '2nd inlet P — Presión de entrada de segunda etapa [PSI]'],
      ['Segunda etapa', 'TempEtapa2', '2nd inlet T — Temperatura de entrada de segunda etapa [°C]'],
      ['Motor', 'CorrienteA', 'M curr A — Corriente A del motor [A]'], ['Motor', 'CorrienteC', 'M curr C — Corriente C del motor [A]'],
      ['Motor', 'VoltajeA', 'M volt A — Voltaje A del motor [V]'], ['Motor', 'VoltajeC', 'M volt C — Voltaje C del motor [V]'],
      ['Motor', 'Potencia', 'M power — Potencia del motor [kW]'], ['Motor', 'Frecuencia', 'M freq — Frecuencia del motor [Hz]'],
      ['Mantenimiento', 'FiltroAspiracion', 'Air Filter — Filtro de aspiración'], ['Mantenimiento', 'FiltroAceite', 'Oil Filter — Filtro de aceite'],
      ['Mantenimiento', 'SeparadorAceite', 'Oil Sepa. — Separador de aceite'], ['Mantenimiento', 'Aceite', 'Lub. Oil — Aceite'],
      ['Mantenimiento', 'Grasa', 'M Grease — Grasa'], ['Mantenimiento', 'Compresor', 'Airend — Compresor'],
      ['Separador y aceite', 'PresionManometro', 'Presión del tanque (manómetro) [PSI]'],
      _NIVEL_ACEITE_LECTURA,
      ['Historial', 'ErrorReciente', '¿Presenta algún error reciente en el historial?', { opciones: SI_NO_LECTURA }],
      _INFO_LECTURA,
    ]) },

  // ── Compresores de decorado ──
  curtisCD: { titulo: 'Compresor FS Curtis (CD1 y CD2)', lista: 'LECT_CURTIS_CD1', equipos: ['CD1', 'CD2'],
    campos: _camposLectura('Ccd', [
      _ESTADO_LECTURA,
      ['Panel', 'NetPressure', 'Net pressure [PSI]'], ['Panel', 'SystemPressure', 'System pressure [PSI]'], ['Panel', 'Temp', 'Temp. [°C]'],
      ['Eléctrico', 'CurrentA', 'Current A [A]'], ['Eléctrico', 'CurrentB', 'Current B [A]'], ['Eléctrico', 'BusVol', 'Bus Vol [V]'],
      ['Motor', 'MotoFre', 'Moto Fre. [Hz]'], ['Motor', 'MotoCurrent', 'Moto Current [A]'], ['Motor', 'MotoVoltage', 'Moto Voltage [V]'],
      ['Motor', 'MotoPower', 'Moto Power [kW]'], ['Motor', 'MotorStarts', 'Motor Starts'],
      ['Horas', 'Sequence', 'Sequence [Hrs]'], ['Horas', 'TotalRuns', 'Total Runs [Hrs]', { horometro: true }],
      ['Horas', 'LoadRuns', 'Load Runs [Hrs]'], ['Horas', 'LoadChanges', 'Load Changes'],
      ['Servicios', 'AirFilterService', 'Air filter service [Hrs]'], ['Servicios', 'SeparatorService', 'Separator service [Hrs]'],
      ['Servicios', 'OilService', 'Oil service [Hrs]'], ['Servicios', 'OilFilterService', 'Oil filter service [Hrs]'],
      ['Servicios', 'CompressorService', 'Compressor service [Hrs]'], ['Servicios', 'MotorService', 'Motor service [Hrs]'],
      ['Válvula termostática', 'TempValvulaA', 'Temperatura válvula termostática puerto A [°C]'],
      ['Válvula termostática', 'TempValvulaB', 'Temperatura válvula termostática puerto B [°C]'],
      ['Válvula termostática', 'TempValvulaC', 'Temperatura válvula termostática puerto C [°C]'],
      ['Panel', 'PresionManometro', 'Presión del tanque (manómetro) [PSI]'],
      _NIVEL_ACEITE_LECTURA,
      ['Historial', 'ErrorReciente', '¿Presenta algún error reciente en el historial?', { opciones: SI_NO_LECTURA }],
      _INFO_LECTURA,
    ]) },
  irCD3: { titulo: 'Compresor Ingersoll Rand (CD3)', lista: 'LECT_IR_COMP', equipos: ['CD3'],
    campos: _camposLectura('Irc', [
      _ESTADO_LECTURA,
      ['Panel', 'Presion', 'Presión [PSI]'], ['Panel', 'Temperatura', 'Temperatura [°C]'],
      ['Horas', 'HorasEncendido', 'Horas de encendido [Hrs]'], ['Horas', 'HorasFuncionamiento', 'Horas de funcionamiento [Hrs]', { horometro: true }],
      ['Horas', 'HorasCarga', 'Horas en carga [Hrs]'], ['Horas', 'Arranques', 'Arranques'],
      ['Panel', 'PresionDescConj', 'Pr. desc. conj. [PSI]'], ['Panel', 'PresionCarter', 'Pres. cárter [PSI]'],
      ['Panel', 'TempDescAirend', 'Temp. desc. airend [°C]'], ['Panel', 'TempInyeccionAceite', 'Temp. inyec. aceite [°C]'],
      _NIVEL_ACEITE_LECTURA,
      ['Historial', 'ErrorReportar', '¿El equipo presenta algún error que deba reportar?', { opciones: SI_NO_LECTURA }],
      _INFO_LECTURA,
    ]) },

  // ── Bombas de vacío ──
  pneumofore: { titulo: 'Bomba de vacío Pneumofore', lista: 'LECT_PNEUMOFORE', equipos: ['BVP1', 'BVP2'],
    campos: _camposLectura('Pne', [
      _ESTADO_LECTURA,
      ['Panel', 'NetPressure', 'Net Pressure'], ['Panel', 'SetPoint', 'Set Point'],
      ['Panel', 'Id1Status', 'ID1 status', { texto: 'linea' }], ['Panel', 'Id2Status', 'ID2 status', { texto: 'linea' }],
      ['PID', 'ReferenciaPid', 'Referencia 1 PID [mbar]'], ['PID', 'ValorPid', 'Valor actual 1 PID [mbar]'],
      ['Motor', 'Frecuencia', 'Frecuencia de salida [Hz]'], ['Motor', 'Intensidad', 'Intensidad del motor [A]'],
      ['Motor', 'Potencia', 'Potencia eje motor [kW]'], ['Motor', 'TempConversion', 'Temperatura conversión [°C]'],
      ['Vacío', 'Temperatura', 'Temperatura [°C]'], ['Vacío', 'PresionVacio', 'Presión de vacío [bar]'],
      ['Horas', 'Horometro', 'Horómetro', { horometro: true }],
      _NIVEL_ACEITE_LECTURA,
      ['Observaciones', 'InfoAdicional', 'Información adicional', { texto: true }],
    ]) },
  sullair: { titulo: 'Bomba de vacío Sullair', lista: 'LECT_SULLAIR', equipos: ['BVS1', 'BVS2', 'BVS3'],
    campos: _camposLectura('Sul', [
      _ESTADO_LECTURA,
      ['Presiones', 'PresionFiltroEntrada', 'Presión de filtro de entrada [inHg]'], ['Presiones', 'PresionEntradaVacio', 'Presión de entrada de vacío [inHg]'],
      ['Presiones', 'PresionAceite', 'Presión de aceite [PSI]'],
      ['Presiones', 'DifFiltroFluido', 'Diferencia de presión de filtro de fluido [PSID]'],
      ['Presiones', 'DifSeparador', 'Diferencia de presión de separador [PSID]'],
      ['Panel', 'TempDescarga', 'Temperatura de descarga [°C]'], ['Panel', 'CorrienteMotor', 'Corriente de motor [A]'],
      ['Horas', 'Horometro', 'Horómetro', { horometro: true }],
      _NIVEL_ACEITE_LECTURA,
      _INFO_LECTURA,
    ]) },

  // ── Drycoolers ──
  drycooler: { titulo: 'Drycooler Güntner', lista: 'DRYCOOLERS', equipos: ['D1', 'D2', 'D3', 'D4'],
    campos: _camposLectura('Dry', [
      ['Temperaturas', 'Setpoint', 'Setpoint [°C]'], ['Temperaturas', 'OutletTemp', 'Outlet temperature [°C]'],
      ['Temperaturas', 'AmbientTemp', 'Ambient temp [°C]'],
      ['Control', 'ControlValue', 'Control value [%]'], ['Control', 'AirVolume', 'Air volume [%]'],
      ['Control', 'AirVolumeTotal', 'Air volume (total air vc) [%]'], ['Control', 'FanControl', 'Fan control value [%]'],
      ['Agua', 'MinWaterFlow', 'Minimum water flow [L/h]'], ['Agua', 'H2OBase', 'H2O base value [L/h]'],
      ['Agua', 'WaterInletValve', 'Water inlet valve [%]'],
      ['Agua', 'WettingEnabled', 'Wetting enabled', { opciones: SI_NO_LECTURA }],
      ['Drenaje', 'DrainActive', 'Drain active', { opciones: SI_NO_LECTURA }],
      ['Drenaje', 'DrainValveClosed', 'Drain valve closed', { opciones: SI_NO_LECTURA }],
      _INFO_LECTURA,
    ]) },

  // ── Sistema de recirculación ──
  // De cada bomba se anota su presión en psi (confirmado por la operación,
  // diciembre de 2026: no es encendida/apagada).
  bombasDrycoolers: { titulo: 'Bombas de los drycoolers', lista: 'Bombas Drycoolers', equipos: ['Sistema de Recirculación'],
    campos: _camposLectura('Bdr', [
      ['Presiones', 'PresionSalida', 'Presión de salida'], ['Presiones', 'PresionEntrada', 'Presión de entrada'],
      ...[1, 2, 3, 4, 5].map(n => ['Bombas', 'Bomba' + n, 'Presión bomba ' + n + ' [psi]']),
    ]) },
  variadores: { titulo: 'Variador de la bomba', lista: 'LECT_VARIADORES', equipos: ['B1', 'B2', 'B4', 'B5'],
    campos: _camposLectura('Var', [
      ['Variador', 'Amperaje', 'Amperaje [A]'], ['Variador', 'Frecuencia', 'Frecuencia [Hz]'],
    ]) },

  // ── Secadores de Zipaquirá 2 (diciembre de 2026) ──
  // Los nueve (de Alta y de Baja) llevan las mismas variables de aire; el
  // Kaeser 2, además, las de su agua de enfriamiento. Los dos formatos
  // comparten el prefijo: cada variable es una sola columna en la hoja y se
  // grafica igual en todos. Van sin rango normal hasta que se conozcan.
  z2Secadores: { titulo: 'Secador (aire)',
    equipos: EQUIPOS_ZIPAQUIRA2['Alta Presión Secadores'].concat(EQUIPOS_ZIPAQUIRA2['Baja Presión Secadores']).filter(e => e !== 'Secador Kaeser 2'),
    campos: _camposLectura('Sec', _AIRE_SECADOR_Z2) },
  z2SecadorKaeser2: { titulo: 'Secador Kaeser 2 (aire y agua)', equipos: ['Secador Kaeser 2'],
    campos: _camposLectura('Sec', _AIRE_SECADOR_Z2.concat([
      ['Agua de enfriamiento', 'PresionEntradaAgua', 'Presión de agua de entrada [PSI]'],
      ['Agua de enfriamiento', 'TempEntradaAgua', 'Temperatura de agua de entrada [°C]'],
      ['Agua de enfriamiento', 'PresionSalidaAgua', 'Presión de agua de salida [PSI]'],
      ['Agua de enfriamiento', 'TempSalidaAgua', 'Temperatura de agua de salida [°C]'],
    ])) },

  // ── Bombas de vacío de Zipaquirá 2 (diciembre de 2026) ──
  // Las IR, la Kaeser y las Sullair llevan estas tres variables; las
  // Pneumofore, las de su panel (z2BombasVacioPneumofore). Sin rango normal
  // hasta que se conozcan.
  z2BombasVacio: { titulo: 'Bomba de vacío', equipos: EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'].filter(e => !/PNEUMOFORE/i.test(e)),
    campos: _camposLectura('Bvac', _VARIABLES_BOMBA_VACIO) },
  z2BombasVacioPneumofore: { titulo: 'Bomba de vacío Pneumofore', equipos: _BOMBAS_VACIO_Z2(/PNEUMOFORE/i),
    campos: _camposLectura('Bvac', _VARIABLES_BOMBA_VACIO_PNEUMOFORE) },

  // ── Bombas de vacío en Zipaquirá (diciembre de 2026) ──
  // Las Sullair y las Pneumofore de Zipaquirá 2 (los mismos equipos), en la
  // hoja de Zipaquirá y con las variables de su documento. El panel de la
  // Pneumofore 10 es distinto al de las otras tres.
  z1BombasVacioSullair: { titulo: 'Bomba de vacío Sullair', equipos: _BOMBAS_VACIO_Z2(/SULLAIR/i),
    campos: _camposLectura('Bvac', _VARIABLES_SULLAIR_Z1) },
  z1BombasVacioPneumofore: { titulo: 'Bomba de vacío Pneumofore', equipos: _BOMBAS_VACIO_Z2(/PNEUMOFORE [123]$/i),
    campos: _camposLectura('Bvac', _VARIABLES_PNEUMOFORE_Z1) },
  z1BombasVacioPneumofore10: { titulo: 'Bomba de vacío Pneumofore 10', equipos: _BOMBAS_VACIO_Z2(/PNEUMOFORE 10$/i),
    campos: _camposLectura('Bvac', _VARIABLES_PNEUMOFORE10_Z1) },
  z1Vibraciones: { titulo: 'Vibraciones de bomba de vacío', equipos: Object.keys(VIB_MODELOS),
    campos: _camposLectura('Vib', _variablesVibraciones('Estado de la bomba (ON / OFF)')) },
  z1VibracionesBombas: { titulo: 'Vibraciones de bomba', equipos: [...VIB_MOTORES_FALCON[0].equipos, ...VIB_MOTORES_FALCON[2].equipos],
    campos: _camposLectura('Vib', _variablesVibraciones('Estado de la bomba (ON / OFF)')) },
  z1VibracionesCompresor: { titulo: 'Vibraciones de compresor', equipos: VIB_MOTORES_FALCON[1].equipos,
    campos: _camposLectura('Vib', _variablesVibraciones('Estado del compresor (ON / OFF)', ['Motor', 'Ventilador'])) },
  z1TermoPiso1: _formatoTermografia('Primer piso'), z1TermoPiso2: _formatoTermografia('Segundo piso'), z1TermoPiso3: _formatoTermografia('Tercer piso'),
  z1TermoEmergencia: _formatoTermografia('Sala de emergencia'), z1TermoDecorado: _formatoTermografia('Decorado'),
};

// Las pestañas de Reportes con lecturas por formato, por sede. codigo: el
// prefijo de los códigos de sus lecturas (LSE-0001…).
const _ICONO_LECTURA = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 14l4-4"></path><path d="M3.34 19a10 10 0 1 1 17.32 0"></path></svg>';
const PESTANAS_FORMATOS_POR_SEDE = {
  peru: [
    { key: 'larr', label: 'Arrancadores', titulo: 'Lectura de Arrancador', hoja: 'LecturasArrancadores', codigo: 'LAR', formatos: ['arrancadores'] },
    { key: 'lsec', label: 'Secadores', titulo: 'Lectura de Secador', hoja: 'LecturasSecadores', codigo: 'LSE', formatos: ['fusheng', 'secadorIR', 'kaeser', 'risheng'] },
    { key: 'ldry', label: 'Drycoolers', titulo: 'Lectura de Drycooler', hoja: 'LecturasDrycoolers', codigo: 'LDR', formatos: ['drycooler'] },
    { key: 'lrec', label: 'Recirculación', titulo: 'Lectura del Sistema de Recirculación', hoja: 'LecturasRecirculacion', codigo: 'LRE', formatos: ['bombasDrycoolers', 'variadores'] },
    { key: 'ldec', label: 'Decorado', titulo: 'Lectura de Compresor de Decorado', hoja: 'LecturasDecorado', codigo: 'LDE', formatos: ['curtisCD', 'irCD3'] },
    { key: 'leme', label: 'Emergencia', titulo: 'Lectura de Compresor de Emergencia', hoja: 'LecturasEmergencia', codigo: 'LEM', formatos: ['kaishan', 'curtisCE2'] },
    { key: 'lvac', label: 'Bombas de Vacío', titulo: 'Lectura de Bomba de Vacío', hoja: 'LecturasBombasVacio', codigo: 'LBV', formatos: ['pneumofore', 'sullair'] },
  ],
  // Zipaquirá: las bombas de vacío Pneumofore y Sullair, por marca y en el
  // orden de su documento. Sus equipos no están en el Plan de la sede: no
  // cambian cómo se enlazan los horómetros de sus otros reportes.
  zipaquira: [
    { key: 'z1vac', label: 'Bombas de Vacío', titulo: 'Lectura de Bomba de Vacío', hoja: 'LecturasBombasVacio', codigo: 'LBV',
      formatos: ['z1BombasVacioPneumofore', 'z1BombasVacioPneumofore10', 'z1BombasVacioSullair'], sinHorasDelPlan: true,
      gruposEquipos: [{ grupo: 'Pneumofore', equipos: [1, 2, 3, 10].map(n => 'BOMBA DE VACIO PNEUMOFORE ' + n) },
        { grupo: 'Sullair', equipos: _BOMBAS_VACIO_Z2(/SULLAIR/i) }] },
    // Las ocho bombas en un solo reporte (todosALaVez, ver vibraciones.js).
    // Se mide una vez por semana, los sábados, como en el cronograma: su
    // cumplimiento va por semana (semanal), desde la primera después de que se
    // publicó. dia: cuántos días después del lunes.
    { key: 'z1vib', label: 'Vibraciones Bombas de Vacío', titulo: 'Medición de Vibraciones de Vacío Falcon', hoja: 'LecturasVibraciones', codigo: 'VIB',
      formatos: ['z1Vibraciones'], sinHorasDelPlan: true, todosALaVez: true, semanal: { desde: '2026-12-28', dia: 5 },
      instrucciones: 'Con el Vibration Tester UNI-T UT315A, toma la aceleración, la velocidad y el desplazamiento en los cuatro puntos de cada bomba. '
        + 'Solo se mide la bomba que está en funcionamiento (ON); la que esté apagada se deja en OFF.' },
    // Lo mismo con los demás motores: las bombas de los drycoolers, los
    // compresores (motor y ventilador) y las bombas de recirculación, los martes.
    { key: 'z1vdr', label: 'Vibraciones Drycoolers', titulo: 'Medición de Vibraciones Falcon', hoja: 'LecturasVibracionesDrycoolers', codigo: 'VBD',
      formatos: ['z1VibracionesBombas', 'z1VibracionesCompresor'], gruposEquipos: VIB_MOTORES_FALCON, unidad: ['equipo', 'equipos'],
      sinHorasDelPlan: true, todosALaVez: true, semanal: { desde: '2026-12-28', dia: 1 },
      instrucciones: 'Con el Vibration Tester UNI-T UT315A, toma la aceleración, la velocidad y el desplazamiento en los cuatro puntos de cada motor: '
        + 'las bombas de los drycoolers, el motor y el ventilador de los compresores de tornillo y las bombas de recirculación. '
        + 'Solo se mide lo que está en funcionamiento (ON); lo que esté apagado se deja en OFF.' },
    // Cada ubicación se guarda por aparte: donde los demás reportes eligen el
    // equipo, aquí se elige la ubicación (porUbicacion). El cronograma la
    // tiene los domingos.
    { key: 'z1ter', label: 'Termografía', titulo: 'Termografía Operación Falcon', hoja: 'LecturasTermografia', codigo: 'TER',
      formatos: ['z1TermoPiso1', 'z1TermoPiso2', 'z1TermoPiso3', 'z1TermoEmergencia', 'z1TermoDecorado'], sinHorasDelPlan: true,
      porUbicacion: true, unidad: ['ubicación', 'ubicaciones'], semanal: { desde: '2026-12-28', dia: 6 },
      gruposEquipos: [{ grupo: 'Ubicaciones', equipos: Object.keys(TERMOGRAFIA_FALCON) }],
      instrucciones: 'Con la cámara termográfica, escoge la ubicación y escribe la temperatura de cada punto en °C, con el número de la foto con la que inicia y el de la foto con la que finaliza. '
        + 'Cada ubicación se guarda por aparte; el punto que no se pueda medir se deja vacío.' },
  ],
  // gruposEquipos: cómo se eligen los equipos (si no, por formato). Los
  // secadores de la sala, por Alta y Baja Presión, como en sus equipos.
  zipaquira2: [
    { key: 'z2sec', label: 'Secadores', titulo: 'Lectura de Secador', hoja: 'LecturasSecadores', codigo: 'LSE', formatos: ['z2Secadores', 'z2SecadorKaeser2'],
      gruposEquipos: [
        { grupo: 'Alta Presión', equipos: EQUIPOS_ZIPAQUIRA2['Alta Presión Secadores'] },
        { grupo: 'Baja Presión', equipos: EQUIPOS_ZIPAQUIRA2['Baja Presión Secadores'] },
      ] },
    // Las 14 bombas de vacío de la sala, con sus tres variables. (Una
    // pestaña sin formatos muestra que su formulario todavía no está; esta
    // estuvo así hasta que se definieron sus variables.)
    { key: 'z2vac', label: 'Bombas de Vacío', titulo: 'Lectura de Bomba de Vacío', hoja: 'LecturasBombasVacio', codigo: 'LBV', formatos: ['z2BombasVacio', 'z2BombasVacioPneumofore'],
      gruposEquipos: [{ grupo: 'Bombas de Vacío', equipos: EQUIPOS_ZIPAQUIRA2['Bombas de Vacío'] }] },
  ],
};

let _lecturasFormato = {}; // pestaña → lecturas leídas de su hoja

// Variables: cada pestaña es también un apartado de Variables de su sede,
// con sus equipos por formato y las variables numéricas del formato de
// cada uno, más las de lista con `escala` (graficadas como escalón). El
// estado, las listas de Sí/No y los textos no se grafican; una archivada,
// solo si las lecturas de esas fechas la tienen.
// Las lecturas no llevan franja: cada una se ubica a la hora en que se
// guardó. Van en el catálogo de variables del bot como las demás.
// Las pestañas creadas en la app (Configuración) se registran igual, al
// leer la configuración de la sede (_cfgRegistrarApartadosVariables).
function _apartadoVariablesDeFormato(sede, p) {
  const formatos = () => _formatosDePestana(p, sede);
  return {
    key: p.key, label: p.label, sedes: [sede], ...(p.porUbicacion ? { etiquetaLista: 'Ubicación' } : {}),
    // Sin formulario todavía no hay nada que graficar: no sale en Variables.
    sinFormulario: () => !formatos().length,
    lista: () => formatos().flatMap(f => f.equipos),
    gruposLista: () => _gruposEquiposPestana(p, sede),
    fuentes: [{
      titulo: p.titulo, hoja: () => p.hoja, colEquipo: 'Equipo', horas: () => [],
      preparar: filas => _variablesHoraDeRegistro(filas),
      campos: (equipo, lecturas) => ((_formatoDeLectura(p, equipo, '', sede) || {}).campos || []).filter(c => (c.escala || !c.opciones) && !c.texto
        && (!c.archivado || (lecturas || []).some(l => String(l[c.col] ?? '').trim() !== ''))),
    }],
  };
}
Object.entries(PESTANAS_FORMATOS_POR_SEDE).forEach(([sede, pestanas]) => pestanas.forEach(p => {
  VARIABLES_APARTADOS.push(_apartadoVariablesDeFormato(sede, p));
}));

/** Las pestañas de lecturas de la sede: las del sistema y las creadas en
 *  la app (Configuración, ver configuracion.js). */
function _pestanasFormatosDe(sede) { return (PESTANAS_FORMATOS_POR_SEDE[sede] || []).concat(_cfgPestanasLectura(sede)); }
/** Las que ya tienen formulario: las únicas con variables para reglas y alertas. */
function _pestanasConFormularioDe(sede) { return _pestanasFormatosDe(sede).filter(p => !_pestanaSinFormulario(p, sede)); }
function _pestanaFormato(key) { return _pestanasFormatosDe(operacionActual).find(p => p.key === key) || null; }
/** Los formatos de una pestaña: los del sistema (o la versión que se armó en
 *  la app para reemplazarlos) y los creados en la app para esa pestaña. */
function _formatosDePestana(p, sede = operacionActual) {
  const delSistema = (p.formatos || []).map(id => _cfgFormatoQueReemplaza(sede, id) || Object.assign({ id }, FORMATOS_EQUIPOS[id]));
  return delSistema.concat(_cfgFormatosDePestana(sede, p.key));
}
/** ¿La pestaña todavía no tiene formulario (ningún formato)? */
function _pestanaSinFormulario(p, sede = operacionActual) { return !_formatosDePestana(p, sede).length; }

/** Los equipos de la pestaña para elegir, por grupo: los grupos de la
 *  pestaña (Alta y Baja Presión) o, si no los tiene, uno por formato. Solo
 *  los que tienen formato; uno que se agregó a un formato en la app y no
 *  está en ningún grupo va al final, en "Otros". */
function _gruposEquiposPestana(p, sede = operacionActual) {
  const formatos = _formatosDePestana(p, sede);
  if (!p.gruposEquipos) return formatos.map(f => ({ grupo: f.titulo, equipos: f.equipos }));
  const conFormato = formatos.flatMap(f => f.equipos);
  const agrupados = p.gruposEquipos.flatMap(g => g.equipos);
  const otros = conFormato.filter((e, i) => !agrupados.includes(e) && conFormato.indexOf(e) === i);
  return p.gruposEquipos.map(g => ({ grupo: g.grupo, equipos: g.equipos.filter(e => conFormato.includes(e)) }))
    .concat(otros.length ? [{ grupo: 'Otros', equipos: otros }] : []).filter(g => g.equipos.length);
}
/** Las variables que van en el formulario: sin las archivadas (esas solo se
 *  ven en las lecturas viejas). */
function _camposFormulario(f) { return f.campos.filter(c => !c.archivado); }

/* ── Formulario dinámico (formatos armados en la app) ──
   Una variable puede salir solo según lo que se elija en otra (mostrarSi:
   "el motivo, solo si el equipo quedó No operando") y una calculada se
   llena sola con dos de arriba (diferencia, promedio, %…). Lo que no se ve
   no se pide ni se guarda. */

/** Lo escrito en el formulario, por columna. */
function _valoresFormulario(campos, prefijo) {
  const v = {};
  campos.forEach(c => { const el = document.getElementById(prefijo + '_' + c.id); if (el) v[c.col] = String(el.value || '').trim(); });
  return v;
}

/** ¿Se ve la variable? Si depende de otra, esa tiene que verse y tener uno
 *  de los valores que la muestran. */
function _campoVisibleEn(c, porCol, valores, vistos = new Set()) {
  if (!c.mostrarSi) return true;
  const ctl = porCol.get(c.mostrarSi.col);
  if (!ctl || vistos.has(c.col)) return true;
  vistos.add(c.col);
  if (!_campoVisibleEn(ctl, porCol, valores, vistos)) return false;
  const valor = String(valores[ctl.col] ?? '').trim().toLowerCase();
  return c.mostrarSi.valores.some(v => v.toLowerCase() === valor);
}

/** El valor de una variable calculada ('' si le falta alguno de los dos). */
function _calcularCampo(c, valores) {
  const n = k => { const x = parseFloat(String(valores[k] ?? '').replace(',', '.')); return String(valores[k] ?? '').trim() !== '' && isFinite(x) ? x : null; };
  const a = n(c.formula.a), b = n(c.formula.b);
  if (a === null || b === null) return '';
  const r = { resta: a - b, suma: a + b, multiplicacion: a * b, division: b === 0 ? NaN : a / b, promedio: (a + b) / 2,
    porcentaje: b === 0 ? NaN : a / b * 100 }[c.formula.op];
  if (!isFinite(r)) return '';
  return String(Number(r.toFixed(Number.isInteger(c.decimales) ? c.decimales : 2)));
}

/** Deja el formulario "vivo": al escribir o elegir, se muestran u ocultan las
 *  variables con condición y se llenan las calculadas. */
function _formularioDinamico(cont, campos, prefijo) {
  if (!cont) return;
  cont._dinamico = { campos, prefijo };
  if (!cont.dataset.dinamico) {
    cont.dataset.dinamico = '1';
    const alCambiar = () => _actualizarFormularioDinamico(cont);
    cont.addEventListener('input', alCambiar);
    cont.addEventListener('change', alCambiar);
  }
  _actualizarFormularioDinamico(cont);
}

function _actualizarFormularioDinamico(cont) {
  const { campos, prefijo } = cont._dinamico || {};
  if (!campos || !campos.some(c => c.mostrarSi || c.calculado)) return;
  const valores = _valoresFormulario(campos, prefijo);
  const porCol = new Map(campos.map(c => [c.col, c]));
  campos.filter(c => c.calculado).forEach(c => {
    const v = _calcularCampo(c, valores);
    valores[c.col] = v;
    const el = document.getElementById(prefijo + '_' + c.id);
    if (el && el.value !== v) el.value = v;
  });
  campos.forEach(c => {
    const el = cont.querySelector(`[data-campo-col="${CSS.escape(c.col)}"]`);
    if (el) el.hidden = !_campoVisibleEn(c, porCol, valores);
  });
  cont.querySelectorAll('[data-grupo-campos]').forEach(g => { g.hidden = ![...g.querySelectorAll('[data-campo-col]')].some(x => !x.hidden); });
}

/** La última lectura del equipo (antes de esa fecha) con valor en esa columna. */
function _lecturaAnterior(key, equipo, col, fecha) {
  const filas = (_lecturasFormato[key] || []).filter(r => r.Equipo === equipo && String(r[col] ?? '').trim() !== ''
    && isFinite(parseFloat(String(r[col]).replace(',', '.'))) && (!fecha || String(r.Fecha || '') <= fecha));
  filas.sort((a, b) => (String(b.Fecha) + String(b.FechaRegistro)).localeCompare(String(a.Fecha) + String(a.FechaRegistro)));
  return filas[0] ? { valor: parseFloat(String(filas[0][col]).replace(',', '.')), fecha: filas[0].Fecha, codigo: filas[0].Codigo } : null;
}

/** Las validaciones de los formatos armados en la app: { error } si algo no
 *  se puede guardar (fuera de los límites, más decimales de los debidos, un
 *  contador que bajó) y { confirmar: [...] } con lo que cambió mucho desde
 *  la lectura anterior. */
function _validarLecturaFormato(key, equipo, fecha, campos, porColumna) {
  const confirmar = [];
  for (const c of campos) {
    const texto = String(porColumna[c.col] ?? '').trim();
    if (!texto || c.opciones || c.texto) continue;
    const v = parseFloat(texto.replace(',', '.'));
    if (!isFinite(v)) continue;
    const limite = (c.minDuro !== undefined ? c.minDuro : null), techo = (c.maxDuro !== undefined ? c.maxDuro : null);
    if ((limite !== null && v < limite) || (techo !== null && v > techo)) {
      return { error: `"${c.label}" no puede ser ${v}: ${limite !== null && techo !== null ? `va de ${limite} a ${techo}` : limite !== null ? `mínimo ${limite}` : `máximo ${techo}`}.` };
    }
    const dec = (/[.,](\d+)$/.exec(texto) || ['', ''])[1].length;
    if (Number.isInteger(c.decimales) && !c.calculado && dec > c.decimales) {
      return { error: `"${c.label}" lleva ${c.decimales === 0 ? 'un número entero' : 'como mucho ' + c.decimales + (c.decimales === 1 ? ' decimal' : ' decimales')}.` };
    }
    if (!c.noBaja && !c.saltoMax) continue;
    const ant = _lecturaAnterior(key, equipo, c.col, fecha);
    if (!ant) continue;
    if (c.noBaja && v < ant.valor) return { error: `"${c.label}" no puede ser menor que la lectura anterior (${ant.valor} el ${fmtFecha(ant.fecha)}).` };
    if (c.saltoMax && ant.valor !== 0 && Math.abs(v - ant.valor) / Math.abs(ant.valor) * 100 > c.saltoMax) {
      confirmar.push(`${c.label}: ${v} (la anterior fue ${ant.valor}, cambió ${Math.round(Math.abs(v - ant.valor) / Math.abs(ant.valor) * 100)} %)`);
    }
  }
  return { confirmar };
}
/** El formato de una lectura: el de su equipo o, si el equipo ya no está en
 *  ningún formato de la pestaña, el que quedó anotado en la fila. */
function _formatoDeLectura(p, equipo, titulo, sede = operacionActual) {
  const formatos = _formatosDePestana(p, sede);
  return formatos.find(f => f.equipos.includes(equipo)) || formatos.find(f => f.titulo === titulo) || null;
}

/** La configuración de la sede cambió (se publicó un formato): las pestañas
 *  de lecturas en Reportes, Variables y el Dashboard se vuelven a armar. Si
 *  una de ellas estaba abierta, se abre otra vez, ya con lo nuevo. */
function _formatosRehacer() {
  const cron = document.getElementById('panel-cronograma');
  const vars = document.getElementById('panel-variables');
  const cronActiva = cron?.classList.contains('active') ? cron.querySelector('.inv-subtab.active')?.dataset.crontab : '';
  const varsAbierta = !!vars?.classList.contains('active');
  const varsActiva = varsAbierta && !_enPortada('variables') ? variablesApartadoActual : '';
  const eraFormato = k => !!document.querySelector(`[data-pestana-formato="${k}"], [data-variables-formato="${k}"]`);
  const rehacerCron = cronActiva && eraFormato(cronActiva);
  const rehacerVars = varsActiva && eraFormato(varsActiva);
  document.querySelectorAll('[data-pestana-formato], [data-cumplimiento-formato], [data-variables-formato]').forEach(el => el.remove());
  // Una variable nueva es una columna nueva: los encabezados se vuelven a
  // revisar en la próxima lectura que se guarde.
  _pestanasFormatosDe(operacionActual).forEach(p => { delete _cacheEncabezadosHoja[p.hoja]; });
  if (cronActiva) {
    // También con otro reporte abierto o en la portada: sus botones se
    // acaban de quitar y hay que volver a ponerlos.
    _formatosPrepararPestanas();
    if (_pestanasFormatosDe(operacionActual).length) document.getElementById('cronGrupoTecnicos').style.display = '';
    if (rehacerCron) cronMostrarSubTab(cronActiva, { enPortada: _enPortada('cronograma') });
    if (_enPortada('cronograma')) _ponerPortada('cronograma');
  }
  if (rehacerVars) abrirVariables(varsActiva);
  else if (varsAbierta) {
    _formatosPrepararVariables();
    if (_enPortada('variables')) _ponerPortada('variables');
  }
}

/** Las columnas de la hoja de una pestaña: las de siempre y una por cada
 *  variable de sus formatos. Una variable nueva se agrega al final. */
function _colsHojaLecturas(p) {
  const cols = ['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Equipo', 'Formato'];
  _formatosDePestana(p).forEach(f => f.campos.forEach(c => { if (!cols.includes(c.col)) cols.push(c.col); }));
  return cols.concat(['RegistradoPor', 'FechaRegistro', 'Estado']);
}

/** Lo que necesitan la tabla, "Ver" y el PDF comunes de los reportes técnicos. */
function _defLecturasFormato(p) {
  if (p.todosALaVez) return _defVibraciones(p);
  return {
    prefijo: p.key, titulo: p.titulo, hoja: () => p.hoja,
    lista: () => _lecturasFormato[p.key] || [], poner: f => { _lecturasFormato[p.key] = f; },
    redibujar: () => renderTablaLecturasFormato(p.key), documento: (r, t) => _htmlDocumentoLecturaFormato(p, r, t),
    vacio: `Todavía no hay lecturas de ${p.label.toLowerCase()} registradas.`,
    columnas: p.porUbicacion ? [{ titulo: 'Ubicación', col: 'Equipo', fuerte: true }] : [{ titulo: 'Equipo', col: 'Equipo', fuerte: true }, { titulo: 'Formato', col: 'Formato' }], equipo: 'Equipo',
    acciones: { ver: c => verLecturaFormato(p.key, c), pdf: c => exportarLecturaFormatoPDF(p.key, c), eliminar: c => eliminarLecturaFormato(p.key, c) },
  };
}

/** Crea (una vez) los botones y paneles de las pestañas de la sede activa
 *  en Reportes, y sus tarjetas de cumplimiento en el Dashboard; quita los
 *  de otra sede. */
function _formatosPrepararPestanas() {
  const fila = document.querySelector('#cronGrupoTecnicos .cron-grupo-tabs');
  let cursor = document.getElementById('cronSub-formacion');
  if (!fila || !cursor) return;
  const propias = _pestanasFormatosDe(operacionActual);
  document.querySelectorAll('[data-pestana-formato], [data-cumplimiento-formato]').forEach(el => {
    const k = el.dataset.pestanaFormato || el.dataset.cumplimientoFormato;
    if (!propias.some(p => p.key === k)) el.remove();
  });
  const dashboard = document.getElementById('cronDashReportesWrap');
  propias.forEach(p => {
    if (dashboard && !_pestanaSinFormulario(p) && !document.getElementById(p.key + '_cumpResumen')) {
      const tarjeta = document.createElement('div');
      tarjeta.className = 'card mb-16';
      tarjeta.dataset.cumplimientoFormato = p.key;
      tarjeta.innerHTML = String(html`
        <div class="card-head fila-centrada">${html.crudo(_ICONO_LECTURA)} Cumplimiento${p.semanal ? ' semanal' : ''} — ${p.label}</div>
        <div class="card-body relleno-14">
          ${p.semanal ? html`<p class="nota-tenue" style="margin:0 0 8px;text-align:center">Se mide los ${_diaSemanal(p.semanal).plural}; cuenta el reporte hecho cualquier día de esa semana.</p>` : ''}
          <div id="${p.key}_cumpResumen" style="margin-bottom:8px;text-align:center"></div>
          <div style="position:relative;height:200px"><canvas id="chartCumplimiento_${p.key}"></canvas></div>
        </div>`);
      dashboard.appendChild(tarjeta);
    }
  });
  propias.forEach(p => {
    if (!document.getElementById('cronTab-' + p.key)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'inv-subtab';
      b.id = 'cronTab-' + p.key;
      b.dataset.crontab = p.key;
      b.dataset.pestanaFormato = p.key;
      b.setAttribute('data-onclick', `cronMostrarSubTab('${p.key}')`);
      b.innerHTML = _iconoReporte(p.label) + ' ' + esc(p.label);
      fila.appendChild(b);
    }
    let panel = document.getElementById('cronSub-' + p.key);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'cronSub-' + p.key;
      panel.className = 'inv-subpanel';
      panel.dataset.pestanaFormato = p.key;
      panel.innerHTML = String(_htmlPanelLecturasFormato(p));
      cursor.insertAdjacentElement('afterend', panel);
    }
    cursor = panel;
  });
}

/** El cumplimiento de cada pestaña en el Dashboard de Reportes: por día,
 *  qué parte de sus equipos se reportó (los que tienen alguna lectura en el
 *  rango), igual que los demás reportes técnicos de una sede sin franjas. */
function _renderCumplimientoLecturasFormato(desde, hasta) {
  _pestanasFormatosDe(operacionActual).filter(p => !_pestanaSinFormulario(p)).forEach(p => {
    _cargarYRenderCumplimientoReporte(p.hoja, _colsHojaLecturas(p), null, p.key + '_cumpResumen',
      'chartCumplimiento_' + p.key, '_chartCumplimiento_' + p.key, desde, hasta, 'Equipo',
      // Por ubicación, cuentan todas aunque en esas fechas falte alguna del todo.
      p.semanal && p.porUbicacion ? { ...p.semanal, equipos: _gruposEquiposPestana(p).flatMap(g => g.equipos), unidad: p.unidad } : p.semanal);
  });
}

/** Crea (una vez) las pestañas de Variables de la sede activa y quita las
 *  de otra sede: el contenido lo arma _variablesRenderApartado. */
function _formatosPrepararVariables() {
  const primera = document.querySelector('#panel-variables .inv-subtab[data-vartab]');
  let cursor = document.getElementById('varSub-entregasala');
  if (!primera || !cursor) return;
  const propias = _pestanasFormatosDe(operacionActual).filter(p => !_pestanaSinFormulario(p));
  document.querySelectorAll('[data-variables-formato]').forEach(el => {
    if (!propias.some(p => p.key === el.dataset.variablesFormato)) el.remove();
  });
  propias.forEach(p => {
    if (!document.querySelector(`#panel-variables .inv-subtab[data-vartab="${p.key}"]`)) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'inv-subtab';
      b.dataset.vartab = p.key;
      b.dataset.variablesFormato = p.key;
      b.setAttribute('data-onclick', `variablesMostrarSubTab('${p.key}')`);
      b.innerHTML = _iconoReporte(p.label) + ' ' + esc(p.label);
      primera.parentElement.appendChild(b);
    }
    let panel = document.getElementById('varSub-' + p.key);
    if (!panel) {
      panel = document.createElement('div');
      panel.id = 'varSub-' + p.key;
      panel.className = 'inv-subpanel';
      panel.dataset.variablesFormato = p.key;
      panel.innerHTML = String(html`
        <div class="card">
          <div class="card-head fila-centrada">${html.crudo(_ICONO_LECTURA)} ${p.label}</div>
          <div class="card-body relleno-18"><div id="varContenido-${p.key}" class="vacio-centrado"></div></div>
        </div>`);
      cursor.insertAdjacentElement('afterend', panel);
    }
    cursor = panel;
  });
}

/** Una pestaña que todavía no tiene formulario: lo dice y muestra sus equipos. */
function _htmlPanelSinFormulario(p) {
  const grupos = (p.gruposEquipos || []).filter(g => g.equipos.length);
  const total = grupos.reduce((n, g) => n + g.equipos.length, 0);
  return html`
    <div class="card">
      <div class="card-head fila-centrada">${html.crudo(_ICONO_LECTURA)} ${p.label}</div>
      <div class="card-body relleno-18" id="${p.key}_sinFormulario">
        <p style="margin:0 0 6px;font-weight:600">Esta sección todavía no tiene formulario.</p>
        <p class="cap-sub" style="margin:0 0 14px">Cuando se definan las variables que se toman${total ? `, aquí se van a registrar las lecturas de ${total === 1 ? 'este equipo' : `estos ${total} equipos`}` : ''}.</p>
        ${grupos.map(g => html`
          <div style="font-size:12px;font-weight:700;color:var(--text3);margin:0 0 8px">${g.grupo} (${g.equipos.length})</div>
          <ul class="lista-sin-formulario">${g.equipos.map(e => html`<li>${e}</li>`)}</ul>`)}
      </div>
    </div>`;
}

function _htmlPanelLecturasFormato(p) {
  if (_pestanaSinFormulario(p)) return _htmlPanelSinFormulario(p);
  if (p.todosALaVez) return _htmlPanelVibraciones(p);
  const k = p.key;
  // Con grupos (los secadores de Zipaquirá 2), cuántos hay de cada uno; si
  // no, los equipos de cada formato.
  const equipos = p.gruposEquipos ? _gruposEquiposPestana(p).map(g => `${g.equipos.length} de ${g.grupo}`).join(' · ')
    : _formatosDePestana(p).map(f => f.equipos.join(', ')).join(' · ');
  return html`
    <div class="card mb-16">
      <div class="card-head fila-centrada">${html.crudo(_ICONO_LECTURA)} ${p.titulo}</div>
      <div class="card-body relleno-18">
        <p class="cap-sub" style="margin:0 0 12px">${p.instrucciones || `Cada equipo con las variables de su formato (${equipos}).`} Lo marcado con * es obligatorio; lo que se escriba en una medición tiene que ser un número.</p>
        <div class="rejilla-campos">
          <div class="field"><label for="${k}_tecnico">Técnico que realiza la lectura *</label>
            <select id="${k}_tecnico" data-onchange="_mostrarSiValor(this, '${k}_tecnicoOtroWrap', 'Otras')"><option value="">Seleccionar...</option></select></div>
          <div class="field" id="${k}_tecnicoOtroWrap" style="display:none"><label for="${k}_tecnicoOtro">Nombre del técnico</label><input id="${k}_tecnicoOtro" placeholder="Nombre completo"></div>
          <div class="field"><label for="${k}_fecha">Fecha *</label><input type="date" id="${k}_fecha" data-onchange="_marcarDato(this, 'manual', '1')"></div>
          <div class="field"><label for="${k}_equipo">${p.porUbicacion ? 'Ubicación' : 'Equipo'} *</label><select id="${k}_equipo" data-onchange="_lecturaFormatoCambioEquipo('${k}')"></select></div>
        </div>
        <div id="${k}_formato" class="cap-sub" style="margin:2px 0 8px" aria-live="polite"></div>
        <div id="${k}_campos"></div>
        <div id="${k}_msg" class="mensaje-error" role="status"></div>
        <button type="button" id="${k}_btnGuardar" class="btn btn-primary ancho-total" data-onclick="guardarLecturaFormato('${k}')">Guardar lectura</button>
      </div>
    </div>
    <div class="card">
      <div class="card-head fila-centrada">Lecturas registradas</div>
      <div class="card-body barra-filtros">
        <div class="field campo-filtro"><label for="${k}_filtroDesde" class="etiqueta-bloque-12">Desde</label><input type="date" id="${k}_filtroDesde" data-onchange="renderTablaLecturasFormato('${k}')" class="sin-margen"></div>
        <div class="field campo-filtro"><label for="${k}_filtroHasta" class="etiqueta-bloque-12">Hasta</label><input type="date" id="${k}_filtroHasta" data-onchange="renderTablaLecturasFormato('${k}')" class="sin-margen"></div>
      </div>
      <div class="card-body desplazable-x"><div id="${k}_tablaWrap"></div></div>
    </div>`;
}

/** Al abrir la pestaña: el formulario limpio, con la fecha de hoy, y las
 *  lecturas de su hoja. */
async function inicializarLecturaFormato(key) {
  const p = _pestanaFormato(key);
  if (!p || _pestanaSinFormulario(p)) return;
  const k = p.key;
  document.getElementById(k + '_tecnico').value = '';
  // En Zipaquirá, los técnicos de sus demás reportes (en las otras sedes,
  // los de la operación); alguien más, en "Otras".
  _llenarTecnicosReporte(k, TECNICOS_REPORTE_COMPRESORES, true);
  document.getElementById(k + '_tecnicoOtroWrap').style.display = 'none';
  document.getElementById(k + '_tecnicoOtro').value = '';
  const fecha = document.getElementById(k + '_fecha');
  fecha.value = _isoLocal(new Date());
  fecha.max = _isoLocal(new Date());
  delete fecha.dataset.manual;
  if (p.todosALaVez) _vibArmarBombas(p);
  else {
    document.getElementById(k + '_equipo').innerHTML = '<option value="">Seleccionar...</option>'
      + _gruposEquiposPestana(p).map(g => `<optgroup label="${esc(g.grupo)}">${g.equipos.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('')}</optgroup>`).join('');
    _lecturaFormatoCambioEquipo(k);
  }
  document.getElementById(k + '_msg').textContent = '';
  const wrap = document.getElementById(k + '_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando lecturas...</div>';
  try {
    await asegurarHoja(p.hoja, _colsHojaLecturas(p));
    _lecturasFormato[k] = await _cargarReportesTecnicos(k, p.hoja);
    renderTablaLecturasFormato(k);
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">No se pudieron cargar las lecturas: ${esc(e.message)}</div>`;
  }
}

/** Al elegir el equipo: las variables de su formato. */
function _lecturaFormatoCambioEquipo(key) {
  const p = _pestanaFormato(key);
  if (!p) return;
  const equipo = document.getElementById(key + '_equipo').value;
  const f = equipo ? _formatoDeLectura(p, equipo) : null;
  const campos = f ? _camposFormulario(f) : [];
  document.getElementById(key + '_formato').textContent = f && !p.porUbicacion ? `Formato: ${f.titulo} (${campos.length} variables)` : '';
  document.getElementById(key + '_campos').innerHTML = f ? _htmlCamposReporteCompresor(null, campos, key) : '';
  _formularioDinamico(document.getElementById(key + '_campos'), campos, key);
  _avanceFormulario(document.getElementById(key + '_campos'));
}

/** El técnico y la fecha del formulario de una lectura, o { error }. */
function _quienYCuandoLectura(k) {
  const tecnico = document.getElementById(k + '_tecnico').value;
  const tecnicoOtro = _normalizarNombreOperario(document.getElementById(k + '_tecnicoOtro').value);
  const fecha = document.getElementById(k + '_fecha').value;
  if (!tecnico || (tecnico === 'Otras' && !tecnicoOtro)) return { error: 'Elige el técnico que realiza la lectura.' };
  if (!fecha) return { error: 'Escoge la fecha de la lectura.' };
  if (fecha > _isoLocal(new Date())) return { error: 'La fecha de la lectura no puede ser posterior a hoy.' };
  return { tecnico, tecnicoOtro: tecnico === 'Otras' ? tecnicoOtro : '', fecha };
}

async function guardarLecturaFormato(key) {
  const p = _pestanaFormato(key);
  if (!p) return;
  if (p.todosALaVez) return _guardarVibraciones(p);
  const k = p.key;
  const msg = document.getElementById(k + '_msg');
  msg.style.color = 'var(--danger)';
  const { tecnico, tecnicoOtro, fecha, error } = _quienYCuandoLectura(k);
  if (error) { msg.textContent = error; return; }
  const equipo = document.getElementById(k + '_equipo').value;
  if (!equipo) { msg.textContent = p.porUbicacion ? 'Elige la ubicación.' : 'Elige el equipo.'; return; }
  const f = _formatoDeLectura(p, equipo);
  if (!f) { msg.textContent = 'Ese equipo ya no está en ningún formato de esta pestaña: vuelve a elegirlo.'; return; }
  const camposForm = _camposFormulario(f);
  if (camposForm.some(c => !document.getElementById(k + '_' + c.id))) { _lecturaFormatoCambioEquipo(k); msg.textContent = 'El formato de este equipo cambió: revisa las variables y vuelve a guardar.'; return; }
  // Solo lo que se ve (una variable con condición que no aplica no se pide
  // ni se guarda); las calculadas se llenan aquí, con lo escrito.
  const porColCampos = new Map(camposForm.map(c => [c.col, c]));
  const valoresForm = _valoresFormulario(camposForm, k);
  const visibles = camposForm.filter(c => _campoVisibleEn(c, porColCampos, valoresForm));
  const mediciones = _medicionesReporteCompresor(visibles.filter(c => !c.calculado), { medicionesOpcionales: true }, k);
  if (mediciones.error) { msg.textContent = mediciones.error; return; }
  const { porColumna, vacios } = mediciones;
  visibles.filter(c => c.calculado).forEach(c => { const v = _calcularCampo(c, porColumna); if (v !== '') porColumna[c.col] = v; });
  // Un formato sin nada obligatorio (los secadores de Zipaquirá 2) no deja
  // guardar una lectura vacía.
  if (!Object.keys(porColumna).length) { msg.textContent = 'Escribe al menos una variable de la lectura.'; return; }
  const revision = _validarLecturaFormato(k, equipo, fecha, visibles, porColumna);
  if (revision.error) { msg.textContent = revision.error; return; }
  // Lo que se sale del rango normal no se bloquea (puede ser real), pero se
  // pregunta: casi siempre es un número mal escrito.
  const fuera = _camposFueraDeRango(visibles, porColumna);
  const dudas = fuera.map(x => `${x.campo.label}: ${x.valor} (normal ${_variablesTextoRango(x.rango)})`).concat(revision.confirmar);
  if (dudas.length && !(await confirmarAccion({ titulo: fuera.length ? '¿Guardar con valores fuera de lo normal?' : '¿Guardar con un cambio tan grande?',
    texto: dudas.join(' · ') + '. Revisa que estén bien escritos; si lo están, se guardan' + (fuera.length ? ' y quedan marcados.' : '.'),
    aceptar: 'Guardar igual' }))) return;
  // Las reglas automáticas se miran ahora: "cada N" compara con la lectura
  // anterior, que deja de serlo al guardar esta.
  const reglas = typeof _autoReglasQueSeCumplen === 'function' ? _autoReglasQueSeCumplen(operacionActual, p, equipo, fecha, porColumna) : [];
  const campoHoras = visibles.find(c => c.horometro);
  const horas = campoHoras ? porColumna[campoHoras.col] : '';
  const boton = document.getElementById(k + '_btnGuardar');
  boton.disabled = true;
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';
  let guardado = false;
  try {
    if (horas && !(await _confirmarHorometro(equipo, horas))) { msg.textContent = ''; return; }
    const colsHoja = await asegurarHoja(p.hoja, _colsHojaLecturas(p));
    const codigo = _codigoConsecutivoUnico(p.codigo, _lecturasFormato[k] || [], 4);
    Object.assign(porColumna, {
      Codigo: codigo, Fecha: fecha, Hora: '', Tecnico: tecnico, TecnicoOtro: tecnicoOtro,
      Equipo: equipo, Formato: f.titulo,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema', FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    });
    await appendHoja(p.hoja, [colsHoja.map(c => porColumna[c] ?? '')]);
    _invalidarCacheHoja(p.hoja);
    guardado = _borradorReporteGuardado('formato-' + k);
    const equipoHoras = horas ? await _sincronizarHorasDesdeReporte(equipo, horas) : '';
    await inicializarLecturaFormato(k);
    msg.style.color = 'var(--estado-ok-tx)';
    const avisos = typeof _cfgAlertasQueDispara === 'function' ? _cfgAlertasQueDispara(operacionActual, p, equipo, porColumna) : [];
    msg.textContent = `Lectura ${codigo} de ${equipo} guardada.` + (equipoHoras ? ` Horas de ${equipoHoras} actualizadas.` : '')
      + (vacios ? ` Quedaron ${vacios === 1 ? '1 variable vacía' : vacios + ' variables vacías'}.` : '')
      + (fuera.length ? ` ${fuera.length === 1 ? '1 valor quedó' : fuera.length + ' valores quedaron'} fuera de lo normal.` : '')
      + (avisos.length ? ` Se avisa por correo: ${avisos.join(', ')}.` : '');
    if (reglas.length) {
      const textoBase = msg.textContent;
      const textos = await _autoDespuesDeLectura(reglas, { equipo, codigo, fecha });
      msg.textContent = textoBase + (textos.length ? ' Reglas: ' + textos.join(' ') : '');
    }
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  } finally {
    boton.disabled = false;
  }
}

/** Los valores numéricos que se salen del rango normal de su variable
 *  ("Normal: 80 - 120" en la ayuda del campo). */
function _camposFueraDeRango(campos, porColumna) {
  return campos.map(campo => {
    const rango = campo.opciones || campo.texto ? null : _variablesParsearRango(campo.hint);
    const valor = parseFloat(String(porColumna[campo.col] ?? '').replace(',', '.'));
    return { campo, rango, valor };
  }).filter(x => x.rango && isFinite(x.valor) && _variablesFueraDeRango(x.valor, x.rango));
}

function renderTablaLecturasFormato(key) {
  const p = _pestanaFormato(key);
  if (p) _tablaReporteTecnico(_defLecturasFormato(p));
}

/** El documento de una lectura (en pantalla y en PDF): las variables de su
 *  formato agrupadas, sin las vacías, y los textos al final. */
function _htmlDocumentoLecturaFormato(p, r, conTitulo) {
  const f = _formatoDeLectura(p, r.Equipo, r.Formato);
  const campos = f ? f.campos : [];
  const cuerpo = _htmlGruposReporte(_agruparCamposReporte(campos.filter(c => c.texto !== true)), r)
    + campos.filter(c => c.texto === true).map(c => _htmlBloqueTextoReporte(c.label, r[c.col])).join('');
  const def = Object.assign(_defLecturasFormato(p), { extra: x => x.Formato && !p.porUbicacion ? '<b>Formato:</b> ' + esc(x.Formato) : '' });
  return _htmlDocumentoReporte(def, r, conTitulo, cuerpo);
}

function verLecturaFormato(key, codigo) {
  const p = _pestanaFormato(key);
  if (p) _verReporteTecnico(_defLecturasFormato(p), codigo);
}

function exportarLecturaFormatoPDF(key, codigo) {
  const p = _pestanaFormato(key);
  if (p) _pdfReporteTecnico(_defLecturasFormato(p), codigo);
}

async function eliminarLecturaFormato(key, codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar lecturas.'); return; }
  const p = _pestanaFormato(key);
  if (!p) return;
  const que = p.todosALaVez ? 'reporte' : 'lectura';
  if (!(await confirmarAccion({ titulo: `¿Eliminar ${que === 'reporte' ? 'el' : 'la'} ${que} ${codigo}?`, texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar ' + que, peligro: true }))) return;
  // Un reporte de varios equipos a la vez tiene una fila por equipo.
  const filas = (_lecturasFormato[p.key] || []).filter(r => r.Codigo === codigo).slice(0, p.todosALaVez ? undefined : 1);
  if (!filas.length) return;
  try {
    const colsHoja = await asegurarHoja(p.hoja, _colsHojaLecturas(p));
    for (const fila of filas) await _marcarFilaEliminada(p.hoja, colsHoja, fila);
    _invalidarCacheHoja(p.hoja);
    await inicializarLecturaFormato(p.key);
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}
