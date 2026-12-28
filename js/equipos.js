// Equipos por sede, equipos de las empresas y equipos agregados.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   CAMPO EQUIPO / ACTIVO — "Nueva Orden"
   En SERVICIOTECNICO-ANTIOQUIA primero se elige la empresa y luego su
   equipo (ver EQUIPOS DE LAS EMPRESAS). En las demás operaciones se usa el
   listado de la sede.
══════════════════════════════════════════════ */
const EQUIPOS_LISTADO_GENERAL = {
  'Compresores de Aire':        ['CA1','CA2','CA3','CB1','CB2','CB3','CB4'],
  'Arrancadores':                ['ARRANCADOR CA1','ARRANCADOR CA2','ARRANCADOR CA3','ARRANCADOR CB1','ARRANCADOR CB2','ARRANCADOR CB3','ARRANCADOR CB4'],
  'Secadores':                   ['SCA1','SCA2','SCA3','SCB1','SCB2','SCB3','SCB4'],
  'Compresor Pistón':           ['COMPRESOR PISTON','SCPISTON'],
  'Compresor Portátil':         ['COMPRESOR PORTATIL'],
  'Bombas y Enfriamiento':       ['BOMBA AGUA 1','BOMBA AGUA 2','DRYCOOLER 1','DRYCOOLER 2','DRYCOOLER 3','DRYCOOLER 4'],
  'Infraestructura':             ['INFRAESTRUCTURA PRIMER PISO','INFRAESTRUCTURA SEGUNDO PISO','INFRAESTRUCTURA 3 PISO'],
  'Compresores de Emergencia':   ['COMPRESOR DE EMERGENCIA NX200','COMPRESOR EMERGENCIA IR160','SCEMERGENCIA'],
  'Compresores Decorado':        ['COMPRESOR DECORADO NX55','COMPRESOR DECORADO NX18','SCDECORADO'],
};

// Lista de equipos activos exclusiva de Zipaquirá (no afecta a las demás
// sedes, que siguen usando EQUIPOS_LISTADO_GENERAL mientras no tengan la suya).
const EQUIPOS_ZIPAQUIRA = {
  'Compresores de Aire':        ['CA1','CA2','CA3','CB1','CB2','CB3','CB4'],
  'Arrancadores':                ['ARRANCADOR CA1','ARRANCADOR CA2','ARRANCADOR CA3','ARRANCADOR CB1','ARRANCADOR CB2','ARRANCADOR CB3','ARRANCADOR CB4'],
  'Secadores':                   ['SCA1','SCA2','SCA3','SCB1','SCB2','SCB3','SCB4'],
  'Compresor Pistón':           ['COMPRESOR PISTON','SCPISTON'],
  'Compresor Portátil':         ['COMPRESOR PORTATIL'],
  'Bombas y Enfriamiento':       ['BOMBA AGUA 1','BOMBA AGUA 2','DRYCOOLER 1','DRYCOOLER 2','DRYCOOLER 3','DRYCOOLER 4'],
  'Infraestructura':             ['INFRAESTRUCTURA PRIMER PISO','INFRAESTRUCTURA SEGUNDO PISO','INFRAESTRUCTURA 3 PISO','INFRAESTRUCTURA EMERGENCIA','INFRAESTRUCTURA DECORADO','INFRAESTRUCTURA GENERAL'],
  'Compresores de Emergencia':   ['COMPRESOR DE EMERGENCIA NX200','COMPRESOR EMERGENCIA IR160','SCEMERGENCIA','SCEMERGENCIA2'],
  'Compresores Decorado':        ['COMPRESOR DECORADO NX55','COMPRESOR DECORADO NX18','SCDECORADO'],
  // Los HOC 1/2/3 se retiraron de la lista de equipos (HVD, órdenes e
  // inventario) por pedido. Sus tareas del Plan de Mantenimiento quedan
  // aparte (PLAN_MANTENIMIENTO) y no se tocan.
  'Planta Eléctrica':            ['PLANTA DIESEL'],
  'UPS':                         ['UPS BAJA','UPS ALTA'],
  'Aire de Sellos':              ['SCAIRESELLOS'],
};

// Lista de equipos activos exclusiva de CO O-I Zipaquirá 2. Reemplaza a la
// lista general que tenía mientras no había una propia. Los secadores que
// se repetían de nombre se numeraron (Kaeser 1 y 2) para que cada uno tenga
// su propia hoja de vida e historial. Los grupos de secadores van según la
// presión de su línea: 100 PSI alta y 50 PSI baja.
const EQUIPOS_ZIPAQUIRA2 = {
  'Baja Presión':                ['JOY 2','JOY 3','JOY 4','JOY 5','JOY 7','CB1','CB2','CB3','CB4','TA 18'],
  'Alta Presión':                ['JOY 6','JOY 21','JOY 22','JOY 14','JOY 23','CA1','CA2','CA3','IR 20','IR 15','IR 16','IR 12'],
  'Alta Presión Secadores':      ['Secador Kaeser 1','Secador #3 - Hankinson','Secador Kaeser 2','Secador #4 - Hankinson','Secador Pneumatic Products'],
  'Baja Presión Secadores':      ['Secador #1 - Hankinson','Secador #2 - Hankinson','Secador #5 - Hankinson','Secador General Pneumatics'],
  // La 8 es IR, no Sullair (corregido por la operación, diciembre de 2026).
  'Bombas de Vacío':             ['BOMBA DE VACIO IR 6','BOMBA DE VACIO IR 5','BOMBA DE VACIO IR 4','BOMBA DE VACIO IR 7','BOMBA DE VACIO IR 9',
                                  'BOMBA DE VACIO KAESER 7','BOMBA DE VACIO IR 8','BOMBA DE VACIO SULLAIR 1','BOMBA DE VACIO SULLAIR 2',
                                  'BOMBA DE VACIO SULLAIR 3','BOMBA DE VACIO PNEUMOFORE 10','BOMBA DE VACIO PNEUMOFORE 1',
                                  'BOMBA DE VACIO PNEUMOFORE 2','BOMBA DE VACIO PNEUMOFORE 3'],
};

// Lista de equipos activos exclusiva de O-I Perú, sacada del inventario de
// equipos de su Programa de Mantenimiento 2026 (36 equipos; después se
// sumaron CD3 y las bombas BVS1 a BVS3). Va como la de
// México: [código, marca y modelo]. En las órdenes se guarda el código, que
// es el mismo que usa su plan de mantenimiento por horas.
const EQUIPOS_PERU = {
  'Compresores de Alta': [
    ['CA1', 'Hanwha 900 HP'], ['CA2', 'Hanwha 900 HP'], ['CA3', 'Ingersoll Rand ex Centac 7, 800 HP'],
  ],
  'Compresores de Baja': [
    ['CB1', 'Ingersoll Rand ex Centac 2, 800 HP'], ['CB2', 'Ingersoll Rand ex Centac 3, 800 HP'],
    ['CB3', 'Hanwha 1000 HP'], ['CB4', 'Hanwha 1000 HP'],
  ],
  'Compresores de Emergencia': [
    ['CE1', 'Kaishan KRSP2-300 VSD, 300 HP'], ['CE2', 'FS Curtis NxD220A, 220 kW'],
  ],
  // CD2 es el FS Curtis que llegó en noviembre de 2026; el Ingersoll Rand,
  // que era CD2, pasó a CD3 (así lo numera la planta y sus formatos).
  'Compresores de Decorado': [
    ['CD1', 'FS Curtis NxV55A, 55 kW'], ['CD2', 'FS Curtis V55A'], ['CD3', 'Ingersoll Rand R751-A125'],
  ],
  'Secadores de Alta': [
    ['SCA1', 'Fusheng FR1200WP'], ['SCA2', 'Fusheng FR1200WP'],
    ['SCA3A', 'Ingersoll Rand NVC4800W400'], ['SCA3B', 'Ingersoll Rand NVC4800W400'],
  ],
  'Secadores de Baja': [
    ['SCB1A', 'Kaeser TG980'], ['SCB1B', 'Kaeser TG980'], ['SCB2A', 'Kaeser TG980'], ['SCB2B', 'Kaeser TG980'],
    ['SCB3', 'Fusheng FR2000WP'], ['SCB4', 'Fusheng FR2000WP'],
  ],
  'Secadores de Emergencia': [
    ['SCE1', 'FS Curtis CR1560'], ['SCE2', 'Ingersoll Rand NVC'],
  ],
  'Secadores de Decorado': [
    ['SCDA', 'Risheng RSLF-100-PD'], ['SCDB', 'Risheng RSLF-100-PD'],
  ],
  'Drycoolers': [
    ['D1', 'Güntner S-GFD 090'], ['D2', 'Güntner S-GFD 090'], ['D3', 'Güntner S-GFD 090'], ['D4', 'Güntner S-GFD 090'],
  ],
  // BVS: Sullair; BVP: Pneumofore. BVP1 y BVP2 se llamaban V1 y V2 (su
  // historial se pasó al código nuevo, ver CAMBIOS_DE_CODIGO).
  'Bombas de Vacío': [
    ['BVS1', 'Sullair'], ['BVS2', 'Sullair'], ['BVS3', 'Sullair'],
    ['BVP1', 'Pneumofore UV50 VS90, 90 kW'], ['BVP2', 'Pneumofore UV50 VS90, 90 kW'],
  ],
  'Sistema de Recirculación': [
    ['B1', 'Bomba WEG 30 HP'], ['B2', 'Bomba WEG 30 HP'], ['B3', 'Bomba WEG 30 HP'], ['B4', 'Bomba WEG 30 HP'], ['B5', 'Bomba WEG 30 HP'],
  ],
};

// Lista de equipos activos exclusiva de PAVISA México (no afecta a las demás sedes)
// Agrupada por área real de la planta; cada opción muestra el código y el tipo de equipo.
const EQUIPOS_MEXICO = {
  'Sistema de Enfriamiento (SE)': [
    ['B01','Bomba'], ['B02','Bomba'], ['B03','Bomba'],
    ['SEV01','Variador'], ['SEV02','Variador'], ['SEV03','Variador'],
    ['SED01','Drycooler 1'], ['SED02','Drycooler 2'], ['SED03','Drycooler 3'],
  ],
  'Sistema de Secado (SS)': [
    ['SA','Secador'], ['SB','Secador'], ['SC','Secador'], ['SD','Secador'], ['SE','Secador'],
  ],
  'Sala de Compresores (SC)': [
    ['HW3AP','SM3100'], ['HW1MP','SM5100'], ['HW2MP','SM5100'],
    ['UPSHW3','UPS'], ['UPSHW2','UPS'], ['UPSHW1','UPS'],
    ['KAE03','KAESER'],
  ],
  'Compresores Sala Antigua': [
    ['ZH560',''], ['TA11000',''], ['TAC2000',''], ['QUAT2000',''], ['KAISER Q',''], ['KAISER 2',''],
  ],
  'Infraestructura': [
    ['INFRAESTRUCTURA PISO COMPRESORES',''],
    ['INFRAESTRUCTURA PISO SECADORES',''],
    ['INFRAESTRUCTURA ARRANCADORES',''],
    ['INFRAESTRUCTURA DRYCOOLERS',''],
  ],
};

// Operarios de planta de Zipaquirá — para "¿Quién la realizó?" del
// Cronograma y para las observaciones (llamados de atención). La lista vive
// en la pestaña "OperariosPlanta" de la hoja de la sede y la lleva un admin
// desde Cronograma → Observaciones. Antes estaba escrita aquí, con nombres y
// apellidos en el código público, y cada alta o baja era cambiar el código.
// (No es la pestaña "Operarios": esa tiene los celulares que autoriza el bot
// de WhatsApp y un operario no puede leerla.)
const OPERARIOS_PLANTA_COLS = ['Nombre', 'Activo'];
let _operariosPlanta = null;         // filas de la pestaña, tal como se leyeron
let _operariosPlantaLibro = null;    // de qué sede (hoja) son esas filas
let _operariosPlantaEnVuelo = null;
// Altas y bajas que la app aplica sola en la lista de una sede, para no
// tener que hacerlas a mano. Se aplican una sola vez: mientras falte en la
// hoja alguno de los que entran, se agregan los que faltan (o se reactivan
// si estaban quitados) y se quitan los que salen. Después la lista se lleva
// desde Cronograma → Observaciones como siempre, y lo que haga ahí un admin
// (por ejemplo, volver a activar a alguien) ya no se toca.
const AJUSTES_OPERARIOS_PLANTA = {
  // Noviembre de 2026: los técnicos nuevos de la sala, que ya están en la
  // lista de los reportes técnicos (TECNICOS_REPORTE_COMPRESORES).
  zipaquira: {
    entran: ['Cristofer Ardila', 'Carlos Peña', 'Jhonatan Jimenez', 'Daniel Alarcon', 'Yesid Ulloa'],
    salen: ['George Mazuera', 'Sebastián Rodríguez'],
  },
};

/** Antioquia: al elegir la empresa, la lista de equipos pasa a ser la suya. */
function actualizarEquiposPorEmpresa() {
  const empresaSel = document.getElementById('f_empresa');
  const equipoSel   = document.getElementById('f_equipo');
  if (!empresaSel || !equipoSel) return;
  const equipos = _gruposEquiposParaOrden(operacionActual)[empresaSel.value] || [];
  equipoSel.innerHTML = html`<option value="">Seleccionar equipo...</option>${equipos.map(eq => html`<option value="${eq}">${_equipoSinEmpresa(eq)}</option>`)}`;
}

/** Pinta el campo Equipo según la operación activa. */
/* ══════════════════════════════════════════════
   EQUIPOS POR SEDE — un solo lugar centralizado.
   Cada sede puede tener su propia lista de equipos
   (agrupada, con [código, tipo] como en México) o,
   si todavía no tiene la suya propia, usa la lista
   general compartida (EQUIPOS_LISTADO_GENERAL) como
   respaldo mientras se define.

   Para agregar la lista real de otra sede (Zipaquirá,
   Soacha o Perú), se agrega aquí, con el mismo formato
   que ya tiene EQUIPOS_MEXICO, y una línea más abajo:
     zipaquira: EQUIPOS_ZIPAQUIRA,
══════════════════════════════════════════════ */
/* Otros equipos de cada sede (herramientas y equipos de trabajo en alturas)
   que la Hoja de Vida muestra en "Otros equipos", junto con los que se
   registren en Inventario de Equipos con ese tipo. Cada uno tiene su hoja
   de vida (foto y especificaciones) y su historial de órdenes. deBaja: se
   conserva su hoja de vida, marcada como dada de baja. campos: qué
   especificaciones aplican (a un arnés no le aplican voltaje ni RPM). */
const CAMPOS_HVD_EPP = ['Descripcion', 'Marca', 'Modelo', 'Serie', 'Fabricante', 'FechaPuestaMarcha', 'DatosInteres'];
/* Extintores de Zipaquirá, con la codificación que tienen en la sala.
   extintor: el tipo. Su ficha solo lleva tipo, ubicación y recargas (ver
   extintores.js). anterior: el nombre que tenían antes de la codificación; no se
   ofrece en las órdenes y en la Hoja de Vida solo sale si tiene algo
   guardado (ver _nombresConDatosHVD). */
const _extintor = (nombre, tipo, anterior = false) => ({ nombre, campos: anterior ? CAMPOS_HVD_EPP : [], extintor: tipo, anterior });
const EXTINTORES_ABC_ZIPAQUIRA = [4, 5, 6, 8, 9, 11, 16]; // los demás, hasta el C18, son de CO2
const EXTINTORES_ZIPAQUIRA = [
  ...Array.from({ length: 18 }, (_, i) => _extintor(`Extintor C${i + 1}`, EXTINTORES_ABC_ZIPAQUIRA.includes(i + 1) ? 'ABC (multipropósito)' : 'CO2')),
  ...Array.from({ length: 12 }, (_, i) => _extintor(`Extintor CO2 ${i + 1}`, 'CO2', true)),
  ...Array.from({ length: 6 }, (_, i) => _extintor(`Extintor multipropósito ${i + 1}`, 'ABC (multipropósito)', true)),
];
const OTROS_EQUIPOS_POR_SEDE = {
  zipaquira: [
    { nombre: 'Hidrolavadora' },
    { nombre: 'Pulidora' },
    { nombre: 'Taladro' },
    { nombre: 'Arnés de cuerpo completo 1', campos: CAMPOS_HVD_EPP },
    { nombre: 'Arnés de cuerpo completo 2', campos: CAMPOS_HVD_EPP },
    { nombre: 'Tie off 1', campos: CAMPOS_HVD_EPP },
    { nombre: 'Tie off 2', campos: CAMPOS_HVD_EPP, deBaja: true },
    { nombre: 'Eslinga de restricción', campos: CAMPOS_HVD_EPP },
    { nombre: 'Eslinga en Y 1', campos: CAMPOS_HVD_EPP },
    { nombre: 'Eslinga en Y 2', campos: CAMPOS_HVD_EPP },
    // botiquin: su ficha lleva la lista de insumos (ver botiquines.js).
    ...Array.from({ length: 3 }, (_, i) => ({ nombre: `Botiquín ${i + 1}`, campos: ['Ubicacion', 'DatosInteres'], botiquin: true })),
    ...Array.from({ length: 3 }, (_, i) => ({ nombre: `Camilla ${i + 1}`, campos: ['Ubicacion', 'Descripcion', 'DatosInteres'] })),
    ...EXTINTORES_ZIPAQUIRA,
  ],
};

/** Grupos de equipos para elegir en una orden (y como destino de una salida
 *  de inventario): los de la sede y, al final, sus "Otros equipos" de la
 *  Hoja de Vida, sin los dados de baja ni los nombres anteriores. Así se les pueden hacer órdenes y
 *  esas órdenes salen en su historial. */
function _gruposEquiposParaOrden(sede) {
  const grupos = EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL;
  const otros = (OTROS_EQUIPOS_POR_SEDE[sede] || []).filter(e => !e.deBaja && !e.anterior).map(e => e.nombre);
  return otros.length ? { ...grupos, 'Otros equipos': otros } : grupos;
}

/** El equipo fijo de "Otros equipos" de la sede activa con ese nombre, o null. */
function _otroEquipoFijo(nombre) {
  return (OTROS_EQUIPOS_POR_SEDE[operacionActual] || []).find(e => e.nombre === nombre) || null;
}

const EQUIPOS_POR_SEDE = {
  // Antioquia: sus empresas y sus equipos llegan de la hoja de la sede
  // (ver EQUIPOS DE LAS EMPRESAS). Arranca vacía: sin esto caería a la
  // lista general, que es la de Zipaquirá.
  antioquia: {},
  mexico: EQUIPOS_MEXICO,
  zipaquira: EQUIPOS_ZIPAQUIRA,
  zipaquira2: EQUIPOS_ZIPAQUIRA2,
  // soacha:    EQUIPOS_SOACHA,     // ← pendiente: agregar cuando tengamos su lista real
  peru: EQUIPOS_PERU,
};

/* ══════════════════════════════════════════════
   EQUIPOS DE LAS EMPRESAS (Servicio Técnico Antioquia)

   Antioquia atiende varias empresas, cada una con sus equipos. Esa lista NO
   va en este archivo, que es público en GitHub: serían los clientes y los
   seriales de sus equipos. Vive en la pestaña EquiposEmpresas de la hoja de
   la sede, y un admin la carga desde el Excel "Inventario de equipos por
   planta" (menú → Herramientas → Equipos de las empresas). Las tarifas del
   Excel no se cargan: no hacen falta para las órdenes.

   En la app, cada equipo se llama "<Empresa> · <Equipo>": así no se cruzan
   dos equipos iguales de empresas distintas, y la orden dice de qué empresa
   es. EQUIPOS_POR_SEDE.antioquia queda agrupado por empresa, de modo que el
   editor de órdenes, las salidas de inventario y la Hoja de Vida usan la
   misma lista sin tratarla aparte. Se guarda una copia en el equipo para
   poder hacer órdenes sin señal.
══════════════════════════════════════════════ */
const SEDES_CON_EMPRESAS = ['antioquia'];
const EQUIPOS_EMPRESAS_COLS = ['Empresa', 'Numero', 'Categoria', 'Tipo', 'Equipo', 'Marca', 'Modelo', 'Serial', 'HP', 'CambioEquipo', 'Observaciones'];
const _SEP_EMPRESA = ' · ';
const _LS_EQUIPOS_EMPRESAS = 'equiposEmpresas_';

const _nombreEquipoEmpresa = (empresa, equipo) => String(empresa).trim() + _SEP_EMPRESA + String(equipo).trim();
/** "Planta Uno · Secador KRD30" → "Secador KRD30". */
function _equipoSinEmpresa(valor) {
  const t = String(valor || ''), i = t.indexOf(_SEP_EMPRESA);
  return i >= 0 ? t.slice(i + _SEP_EMPRESA.length) : t;
}
/** La empresa de un equipo de Antioquia ('' si el nombre no la trae). */
function _empresaDeEquipo(valor) {
  const t = String(valor || ''), i = t.indexOf(_SEP_EMPRESA);
  return i >= 0 ? t.slice(0, i) : '';
}

/** Las filas de la pestaña → { empresa: [equipos] }, en el orden del Excel.
 *  Un nombre repetido dentro de la misma empresa se distingue con su serial
 *  (o su número) para que cada opción de la lista sea una sola máquina. */
function _gruposDeEquiposEmpresas(filas, fichas = {}) {
  const grupos = {};
  filas.forEach(f => {
    const empresa = String(f.Empresa || '').trim(), equipo = String(f.Equipo || '').trim();
    if (!empresa || !equipo) return;
    const lista = (grupos[empresa] = grupos[empresa] || []);
    let nombre = _nombreEquipoEmpresa(empresa, equipo);
    if (lista.includes(nombre)) nombre += ' (' + (String(f.Serial || '').trim() || '#' + (f.Numero || lista.length + 1)) + ')';
    if (!lista.includes(nombre)) { lista.push(nombre); fichas[nombre] = f; }
  });
  return grupos;
}

// Los datos de cada equipo (marca, modelo, serial…) por su nombre en la app.
const _FICHAS_EQUIPOS_EMPRESAS = {};

function _aplicarEquiposEmpresas(sede, filas) {
  _FICHAS_EQUIPOS_EMPRESAS[sede] = {};
  EQUIPOS_POR_SEDE[sede] = _gruposDeEquiposEmpresas(filas || [], _FICHAS_EQUIPOS_EMPRESAS[sede]);
  _reaplicarEquiposAgregados(sede); // la lista nueva no trae los agregados a mano
}

/** Lo que la lista de la empresa sabe de un equipo, con los nombres de los
 *  campos de la Hoja de Vida (null si el equipo no está en la lista). */
function _fichaEquipoEmpresa(nombre) {
  const f = (_FICHAS_EQUIPOS_EMPRESAS[operacionActual] || {})[nombre];
  if (!f) return null;
  const datos = [['Categoría', f.Categoria], ['Tipo', f.Tipo], ['Cambio de equipo', f.CambioEquipo], ['Observaciones', f.Observaciones]]
    .filter(([, v]) => String(v || '').trim()).map(([k, v]) => k + ': ' + String(v).trim()).join(' · ');
  return { Descripcion: f.Equipo || '', Marca: f.Marca || '', Modelo: f.Modelo || '', Serie: f.Serial || '', Potencia: f.HP || '', DatosInteres: datos };
}

// Al arrancar: la última lista guardada en este equipo, para no esperar a la
// red (ni necesitarla) antes de poder hacer una orden.
SEDES_CON_EMPRESAS.forEach(sede => {
  try {
    const guardada = JSON.parse(localStorage.getItem(_LS_EQUIPOS_EMPRESAS + sede) || 'null');
    if (Array.isArray(guardada)) _aplicarEquiposEmpresas(sede, guardada);
  } catch (_) { /* sin almacenamiento: se espera a la hoja */ }
});

/** Trae los equipos de las empresas de la sede activa (si la sede los usa) y
 *  vuelve a dibujar la lista de la orden nueva. Si no hay señal, queda la
 *  copia guardada. */
async function cargarEquiposEmpresas() {
  const sede = operacionActual;
  if (!SEDES_CON_EMPRESAS.includes(sede) || !googleAccessToken) return;
  try {
    await asegurarHoja(SH.equiposEmpresas, EQUIPOS_EMPRESAS_COLS);
    const filas = (await _leerHojaGenerica(SH.equiposEmpresas))
      .map(f => Object.fromEntries(EQUIPOS_EMPRESAS_COLS.map(c => [c, String(f[c] ?? '')])));
    if (sede !== operacionActual) return; // se cambió de sede mientras llegaba
    _aplicarEquiposEmpresas(sede, filas);
    try { localStorage.setItem(_LS_EQUIPOS_EMPRESAS + sede, JSON.stringify(filas)); } catch (_) { /* sin almacenamiento */ }
    _repintarConEquiposEmpresas();
  } catch (e) {
    console.warn('No se pudieron cargar los equipos de las empresas:', e.message);
  }
}

/** Lo que está en pantalla con la lista de equipos de la sede, cuando la
 *  lista cambia: la orden nueva, el equipo destino del inventario, las
 *  listas del Histórico y de la Hoja de Vida y, si está abierto, el Plan de
 *  Mantenimiento (Registro o Configuración). */
function _repintarConEquiposEmpresas() {
  inicializarCampoEquipo();
  if (document.getElementById('panel-inventario')?.classList.contains('active')) invPoblarEquipos();
  if (document.getElementById('panel-historico')?.classList.contains('active')) {
    const vista = document.getElementById('histSelectorVista')?.value;
    if (vista === 'equipos') renderListaEquiposHistorico();
    if (vista === 'hvd') hvdRenderListaEquipos();
    if (vista === 'agregar') renderEquiposAgregados();
  }
  if (planMantOperacionActual !== operacionActual) return;
  const activa = document.querySelector('#panel-planmantenimiento.active .inv-subtab.active')?.dataset.pmtab;
  if (activa === 'registro') pmRenderRegistroHoras();
  if (activa === 'configinformes') pmRenderHoraBase();
}

/* ── Cargar la lista desde el Excel ─────────────────────────────────────
   Entiende el Excel "Inventario de equipos por planta": por cada empresa,
   una fila con su nombre, la de la tarifa y una tabla con #, Categoría,
   Tipo, Descripción del Equipo, Marca, Modelo, Serial / Placa, HP, Cambio de
   Equipo y Observaciones. También una sola tabla con una columna Empresa. */
const _COLUMNAS_EXCEL_EQUIPOS = {
  Empresa: ['empresa', 'empresa / planta', 'planta', 'cliente'], Numero: ['#', 'no', 'numero', 'n°', 'nº'],
  Categoria: ['categoria'], Tipo: ['tipo'], Equipo: ['descripcion del equipo', 'descripcion', 'equipo'],
  Marca: ['marca'], Modelo: ['modelo'], Serial: ['serial / placa', 'serial', 'placa', 'serie'], HP: ['hp', 'potencia'],
  CambioEquipo: ['cambio de equipo'], Observaciones: ['observaciones', 'observacion'],
};

/** Lee las hojas de un archivo y devuelve los equipos por empresa, más
 *  cuántas filas repetidas se dejaron una sola vez. */
function _equiposDesdeArchivo(hojas) {
  const equipos = [], vistos = new Set();
  let repetidas = 0;
  hojas.forEach(hoja => {
    const filas = hoja.filas;
    let col = null, empresaBloque = '';
    filas.forEach((fila, k) => {
      const norm = fila.map(c => _normBuscar(c));
      // ¿Es una fila de encabezado? (Categoría y Descripción, o Empresa y Equipo)
      if ((norm.includes('categoria') && norm.some(c => c.startsWith('descripcion'))) || (norm.includes('empresa') && norm.some(c => c.startsWith('equipo') || c.startsWith('descripcion')))) {
        col = {};
        Object.entries(_COLUMNAS_EXCEL_EQUIPOS).forEach(([campo, nombres]) => {
          const i = norm.findIndex(c => nombres.includes(c));
          if (i >= 0) col[campo] = i;
        });
        // La empresa del bloque: la fila de arriba que solo tiene un nombre
        // (saltando la de la tarifa).
        empresaBloque = '';
        for (let j = k - 1; j >= 0; j--) {
          const arriba = filas[j];
          if (/^tarifa/.test(_normBuscar(arriba[0]))) continue;
          if (arriba[0] && arriba.slice(1).every(c => !c)) { empresaBloque = arriba[0].trim(); break; }
          if (arriba.filter(Boolean).length > 1) break;
        }
        return;
      }
      if (!col || /^tarifa/.test(norm[0] || '')) return;
      const v = campo => (col[campo] !== undefined ? String(fila[col[campo]] ?? '').trim() : '');
      const categoria = v('Categoria'), descripcion = v('Equipo');
      if (!categoria && !descripcion) return; // la tarifa, el nombre de la empresa siguiente…
      const empresa = v('Empresa') || empresaBloque;
      if (!empresa) return;
      const equipo = {
        Empresa: empresa, Numero: v('Numero'), Categoria: categoria, Tipo: v('Tipo'),
        Equipo: descripcion || [categoria, v('Tipo'), v('Marca'), v('Modelo')].filter(Boolean).join(' '),
        Marca: v('Marca'), Modelo: v('Modelo'), Serial: v('Serial'), HP: v('HP'),
        CambioEquipo: v('CambioEquipo'), Observaciones: v('Observaciones'),
      };
      const clave = JSON.stringify(EQUIPOS_EMPRESAS_COLS.map(c => equipo[c]));
      if (vistos.has(clave)) { repetidas++; return; }
      vistos.add(clave);
      equipos.push(equipo);
    });
  });
  return { equipos, repetidas };
}

let _equiposEmpresasPorGuardar = null;

function _htmlResumenEquiposEmpresas(grupos) {
  const empresas = Object.keys(grupos);
  if (!empresas.length) return '<div class="cap-sub">Todavía no hay equipos cargados.</div>';
  const total = empresas.reduce((s, e) => s + grupos[e].length, 0);
  return String(html`<div class="cap-sub mb-6">${empresas.length} empresa(s) · ${total} equipo(s)</div>
    <table class="tabla-simple">
      <thead><tr class="fila-cab"><th style="padding:7px 10px;text-align:left">Empresa</th><th style="padding:7px 10px;text-align:right">Equipos</th></tr></thead>
      <tbody>${empresas.map(e => html`<tr class="fila-borde"><td class="celda">${e}</td><td style="padding:7px 10px;text-align:right;font-variant-numeric:tabular-nums">${grupos[e].length}</td></tr>`)}</tbody>
    </table>`);
}

function abrirEquiposEmpresas() {
  if (!esAdmin()) { alert('Solo un administrador puede cargar los equipos.'); return; }
  if (!SEDES_CON_EMPRESAS.includes(operacionActual)) return;
  document.getElementById('equiposEmpresasOverlay')?.remove();
  _equiposEmpresasPorGuardar = null;
  const overlay = document.createElement('div');
  overlay.id = 'equiposEmpresasOverlay';
  overlay.className = 'ventana-fondo arriba';
  overlay.innerHTML = `
    <div role="dialog" aria-modal="true" aria-labelledby="eqEmpTitulo" class="ventana-caja" style="max-width:640px;margin:auto">
      <div class="cabecera-ventana">
        <span id="eqEmpTitulo">Equipos de las empresas — ${esc(OPERACIONES[operacionActual]?.nombre || '')}</span>
        <button type="button" class="ventana-cerrar" data-onclick="_quitarElemento('equiposEmpresasOverlay')" aria-label="Cerrar">✕</button>
      </div>
      <div class="relleno-18-20">
        <p class="cap-sub" style="margin:0 0 12px">Las empresas y sus equipos para las órdenes, la Hoja de Vida y el Dashboard. Se cargan desde el Excel del inventario de equipos por planta; las tarifas no se cargan.</p>
        <div class="cap-titulo mb-6">Lista actual</div>
        <div id="eqEmpActual" style="margin-bottom:16px">${_htmlResumenEquiposEmpresas(EQUIPOS_POR_SEDE[operacionActual] || {})}</div>
        <div class="field"><label for="eqEmpArchivo">Cargar desde Excel (.xlsx o CSV)</label>
          <input id="eqEmpArchivo" type="file" accept=".xlsx,.csv" data-onchange="previsualizarEquiposEmpresas(this)"></div>
        <div id="eqEmpVista"></div>
      </div>
    </div>`;
  overlay.addEventListener('click', ev => { if (ev.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  _ventanaAccesible(overlay);
}

async function previsualizarEquiposEmpresas(input) {
  const vista = document.getElementById('eqEmpVista');
  const file = input.files && input.files[0];
  _equiposEmpresasPorGuardar = null;
  if (!file) { vista.innerHTML = ''; return; }
  vista.innerHTML = '<div class="cap-sub">Leyendo el archivo…</div>';
  try {
    const { equipos, repetidas } = _equiposDesdeArchivo(await _leerHojasDeArchivo(file));
    if (!equipos.length) {
      vista.innerHTML = '<div class="cap-sub texto-peligro">No se encontraron equipos. El archivo necesita una tabla con las columnas Categoría y Descripción del Equipo (o Empresa y Equipo).</div>';
      return;
    }
    _equiposEmpresasPorGuardar = equipos;
    vista.innerHTML = `<div class="cap-titulo" style="margin:4px 0 6px">En el archivo</div>
      ${_htmlResumenEquiposEmpresas(_gruposDeEquiposEmpresas(equipos))}
      ${repetidas ? `<div class="cap-sub mt-6">${repetidas} fila(s) repetida(s) igual en el archivo: se cargan una sola vez.</div>` : ''}
      <button type="button" class="btn btn-primary" style="margin-top:12px" data-onclick="guardarEquiposEmpresas(this)">Guardar esta lista</button>`;
  } catch (e) {
    vista.innerHTML = `<div class="cap-sub texto-peligro">No se pudo leer el archivo: ${esc(e.message)}</div>`;
  }
}

/** Reemplaza la lista de la hoja por la del archivo. Primero escribe la
 *  nueva desde la fila 1 y después borra lo que sobre de la anterior: la
 *  pestaña nunca queda vacía a mitad de camino. */
async function guardarEquiposEmpresas(boton) {
  if (!esAdmin()) { alert('Solo un administrador puede cargar los equipos.'); return; }
  const equipos = _equiposEmpresasPorGuardar;
  if (!equipos || !equipos.length) return;
  const antes = Object.values(EQUIPOS_POR_SEDE[operacionActual] || {}).flat().length;
  if (!(await confirmarAccion({
    titulo: '¿Guardar esta lista de equipos?',
    texto: `Reemplaza la lista actual (${antes} equipos) por la del archivo (${equipos.length} equipos). Las órdenes ya hechas no cambian.`,
    aceptar: 'Guardar lista' }))) return;
  if (boton) { boton.disabled = true; boton.textContent = 'Guardando…'; }
  try {
    await asegurarHoja(SH.equiposEmpresas, EQUIPOS_EMPRESAS_COLS);
    await _reescribirHoja(SH.equiposEmpresas, EQUIPOS_EMPRESAS_COLS, equipos);
    _aplicarEquiposEmpresas(operacionActual, equipos);
    try { localStorage.setItem(_LS_EQUIPOS_EMPRESAS + operacionActual, JSON.stringify(equipos)); } catch (_) { /* sin almacenamiento */ }
    _repintarConEquiposEmpresas();
    document.getElementById('eqEmpActual').innerHTML = _htmlResumenEquiposEmpresas(EQUIPOS_POR_SEDE[operacionActual]);
    document.getElementById('eqEmpVista').innerHTML = '';
    document.getElementById('eqEmpArchivo').value = '';
    _equiposEmpresasPorGuardar = null;
    const n = Object.keys(EQUIPOS_POR_SEDE[operacionActual]).length;
    aviso(`Lista guardada: ${n} empresa(s) y ${equipos.length} equipo(s).`, 'exito');
  } catch (e) {
    aviso('No se pudo guardar la lista: ' + e.message, 'error');
    if (boton) { boton.disabled = false; boton.textContent = 'Guardar esta lista'; }
  }
}

/* ══════════════════════════════════════════════
   EQUIPOS AGREGADOS A LA OPERACIÓN

   La sede compra equipos de vez en cuando. Un admin los agrega en
   Histórico por Equipo → "Equipos y técnicos de la operación": tipo de
   equipo (que decide el grupo), código y, si quiere, marca y modelo.
   Quedan en la pestaña EquiposAgregados de
   la hoja de la sede (con quién y cuándo) y entran a todas las listas de
   equipos de la sede: orden nueva y editor, equipo destino del inventario,
   Hoja de Vida, Histórico, Plan de Mantenimiento y reportes técnicos que
   arman su lista por grupo, y el buscador. Un equipo agregado por error
   se quita (queda la fila, marcada "Quitado"); sus órdenes no se tocan.
   Se guarda una copia en el equipo para poder hacer órdenes sin señal.
══════════════════════════════════════════════ */
const EQUIPOS_AGREGADOS_COLS = ['Grupo', 'Codigo', 'Modelo', 'AgregadoPor', 'Fecha', 'Estado', 'Tipo'];
// Tipos de equipo del formulario. Cada uno va al grupo de la lista de la
// sede que le corresponde (GRUPOS_TIPO_EQUIPO) y, con eso, a los reportes y
// a la Entrega de Turno de ese grupo: un compresor de Alta sale en el
// reporte de compresores con las mediciones de Alta. "Otro tipo" deja
// elegir el grupo (o crear uno). En Antioquia el grupo es la empresa, y el
// tipo solo queda anotado.
const TIPOS_EQUIPO_AGREGAR = [
  { id: 'alta', nombre: 'Compresor de Alta Presión' },
  { id: 'baja', nombre: 'Compresor de Baja Presión' },
  { id: 'secadorAlta', nombre: 'Secador de Alta Presión' },
  { id: 'secadorBaja', nombre: 'Secador de Baja Presión' },
  { id: 'vacio', nombre: 'Bomba de vacío' },
  { id: 'otro', nombre: 'Otro tipo de equipo' },
];
// El grupo de cada tipo en la lista de cada sede. Las sedes que no están
// aquí usan la lista general (la de Zipaquirá). Un grupo que la sede no
// tiene se crea con el primer equipo.
const GRUPOS_TIPO_EQUIPO = {
  zipaquira2: { alta: 'Alta Presión', baja: 'Baja Presión', secadorAlta: 'Alta Presión Secadores', secadorBaja: 'Baja Presión Secadores', vacio: 'Bombas de Vacío' },
  peru: { alta: 'Compresores de Alta', baja: 'Compresores de Baja', secadorAlta: 'Secadores de Alta', secadorBaja: 'Secadores de Baja', vacio: 'Bombas de Vacío' },
  mexico: { alta: 'Sala de Compresores (SC)', baja: 'Sala de Compresores (SC)', secadorAlta: 'Sistema de Secado (SS)', secadorBaja: 'Sistema de Secado (SS)', vacio: 'Bombas de Vacío' },
  general: { alta: 'Compresores de Aire', baja: 'Compresores de Aire', secadorAlta: 'Secadores', secadorBaja: 'Secadores', vacio: 'Bombas de Vacío' },
};
function _grupoDeTipoEquipo(sede, tipo) {
  return (GRUPOS_TIPO_EQUIPO[sede] || GRUPOS_TIPO_EQUIPO.general)[tipo] || '';
}
function _nombreTipoEquipo(tipo) {
  return (TIPOS_EQUIPO_AGREGAR.find(t => t.id === tipo) || {}).nombre || '';
}
/** Los códigos de los equipos agregados a la sede con alguno de esos tipos.
 *  Los reportes de Zipaquirá, que tienen la lista de su formulario, los suman
 *  así (en las demás sedes ya llegan por el grupo). */
function _agregadosDeTipo(sede, tipos) {
  return (_equiposAgregadosFilas[sede] || [])
    .filter(f => f.Estado !== 'Quitado' && tipos.includes(f.Tipo) && String(f.Codigo || '').trim())
    .map(f => String(f.Codigo).trim());
}
const _LS_EQUIPOS_AGREGADOS = 'equiposAgregados_';
// var y no const: _aplicarEquiposEmpresas (más arriba) lo usa ya al arrancar.
var _equiposAgregadosFilas = {};     // sede → filas de la hoja
var _equiposAgregadosAplicados = {}; // sede → [{ grupo, item, grupoNuevo }] (para quitarlos al recargar)

/** Cómo son los equipos en la lista de la sede: 'empresa' (Antioquia,
 *  "Empresa · Equipo"), 'par' ([código, modelo], Perú y México) o 'texto'. */
function _formatoListaSede(sede) {
  if (SEDES_CON_EMPRESAS.includes(sede)) return 'empresa';
  return Object.values(EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL).some(l => l.some(i => Array.isArray(i))) ? 'par' : 'texto';
}

/** El código de un elemento de la lista, en mayúsculas (para comparar). */
function _codigoDeItem(item) {
  return String(Array.isArray(item) ? item[0] : _equipoSinEmpresa(item)).trim().toUpperCase();
}

/** Los códigos que ya tiene la sede, en mayúsculas. */
function _codigosDeSede(sede) {
  return new Set(Object.values(EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL).flat().map(_codigoDeItem));
}

/** Si el equipo ya está en la lista de la sede. En Antioquia dos empresas
 *  pueden tener un equipo con el mismo nombre: ahí cuenta "Empresa · Equipo". */
function _equipoYaEnSede(sede, grupo, codigo) {
  if (_formatoListaSede(sede) === 'empresa') {
    const completo = _nombreEquipoEmpresa(grupo, codigo).toUpperCase();
    return Object.values(EQUIPOS_POR_SEDE[sede] || {}).flat().some(i => String(i).toUpperCase() === completo);
  }
  return _codigosDeSede(sede).has(String(codigo).trim().toUpperCase());
}

function _aplicarEquiposAgregados(sede, filas) {
  // Primero se quita lo que se había puesto (si no, al recargar quedaría doble).
  (_equiposAgregadosAplicados[sede] || []).forEach(({ grupo, item, grupoNuevo }) => {
    const lista = EQUIPOS_POR_SEDE[sede] && EQUIPOS_POR_SEDE[sede][grupo];
    if (!lista) return;
    const i = lista.indexOf(item);
    if (i >= 0) lista.splice(i, 1);
    if (grupoNuevo && !lista.length) delete EQUIPOS_POR_SEDE[sede][grupo];
  });
  _equiposAgregadosAplicados[sede] = [];
  const activas = (filas || []).filter(f => f.Estado !== 'Quitado' && String(f.Codigo || '').trim() && String(f.Grupo || '').trim());
  if (!activas.length) return;
  // Una sede sin lista propia usa la general: se le hace su copia, para no
  // tocar la de las demás.
  if (!EQUIPOS_POR_SEDE[sede]) EQUIPOS_POR_SEDE[sede] = JSON.parse(JSON.stringify(EQUIPOS_LISTADO_GENERAL));
  const formato = _formatoListaSede(sede);
  activas.forEach(f => {
    const grupo = String(f.Grupo).trim(), codigo = String(f.Codigo).trim(), modelo = String(f.Modelo || '').trim();
    if (_equipoYaEnSede(sede, grupo, codigo)) return; // ya está (en la lista fija o agregado antes)
    const grupoNuevo = !EQUIPOS_POR_SEDE[sede][grupo];
    if (grupoNuevo) EQUIPOS_POR_SEDE[sede][grupo] = [];
    const item = formato === 'par' ? [codigo, modelo] : formato === 'empresa' ? _nombreEquipoEmpresa(grupo, codigo) : codigo;
    EQUIPOS_POR_SEDE[sede][grupo].push(item);
    _equiposAgregadosAplicados[sede].push({ grupo, item, grupoNuevo });
  });
}

function _reaplicarEquiposAgregados(sede) {
  if (!_equiposAgregadosFilas || !_equiposAgregadosFilas[sede]) return;
  _equiposAgregadosAplicados[sede] = []; // la lista se armó de nuevo: no hay nada que quitar
  _aplicarEquiposAgregados(sede, _equiposAgregadosFilas[sede]);
}

// Al arrancar: la última lista guardada en este equipo.
Object.keys(OPERACIONES).forEach(sede => {
  try {
    const guardada = JSON.parse(localStorage.getItem(_LS_EQUIPOS_AGREGADOS + sede) || 'null');
    if (Array.isArray(guardada)) { _equiposAgregadosFilas[sede] = guardada; _aplicarEquiposAgregados(sede, guardada); }
  } catch (_) { /* navegador sin almacenamiento: se espera a la hoja */ }
});

/* Con mala señal, lo que un admin agrega se cruza con la lista que todavía
   viene de la hoja: esa lista salió antes y no lo trae. Por eso los guardados
   de equipos y técnicos se anotan aquí, y una lectura que se cruzó con uno se
   descarta y se repite. */
const _guardadosListasSede = {};
function _guardadosListas(sede) { return _guardadosListasSede[sede] = _guardadosListasSede[sede] || { veces: 0, enCurso: null }; }

/** Guarda un cambio de los equipos o los técnicos de la sede. */
function _guardarEnListaSede(sede, guardar) {
  const g = _guardadosListas(sede);
  g.veces++;
  const trabajo = guardar();
  g.enCurso = Promise.allSettled([g.enCurso, trabajo]);
  return trabajo;
}

/** Las filas de una de esas dos hojas, con todo lo que se haya guardado
 *  mientras llegaban; null si ya se cambió de sede. No devuelve nada a mitad
 *  de un guardado: así la pantalla no se repinta con el botón en espera. */
async function _leerListaSede(sede, hoja) {
  const g = _guardadosListas(sede);
  let veces, filas;
  do {
    await g.enCurso;
    if (sede !== operacionActual) return null;
    veces = g.veces;
    filas = await _leerHojaSiExiste(hoja);
  } while (veces !== g.veces);
  return sede === operacionActual ? filas : null;
}

/** Repinta "Equipos y técnicos de la operación" al llegar una lista, sin
 *  borrar lo que se esté escribiendo en sus formularios. */
function _repintarSinBorrarLoEscrito(repintar) {
  const cont = document.getElementById('eqAgrContenido');
  const escrito = cont ? [...cont.querySelectorAll('input[id], select[id]')].map(x => [x.id, x.value]).filter(([, v]) => v) : [];
  const enfocado = cont?.contains(document.activeElement) ? document.activeElement.id : '';
  repintar();
  escrito.forEach(([id, v]) => { const el = document.getElementById(id); if (el) el.value = v; });
  if (document.getElementById('eqAgrTipo')?.value) _eqAgrTipoCambio();
  if (enfocado) document.getElementById(enfocado)?.focus({ preventScroll: true });
}

/** Trae los equipos agregados de la sede activa y los pone en las listas. */
async function cargarEquiposAgregados() {
  const sede = operacionActual;
  if (!googleAccessToken) return;
  try {
    // Solo un admin la crea o le completa columnas: a los demás el proxy no
    // los deja escribirla (es configuración de la sede); la leen tal cual.
    if (esAdmin()) await asegurarHoja(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS);
    const leidas = await _leerListaSede(sede, SH.equiposAgregados);
    if (!leidas) return; // se cambió de sede mientras llegaba
    const filas = leidas.map(f => Object.fromEntries(EQUIPOS_AGREGADOS_COLS.map(c => [c, String(f[c] ?? '')])));
    if (JSON.stringify(filas) === JSON.stringify(_equiposAgregadosFilas[sede])) return; // ya está puesta
    _guardarEquiposAgregadosLocal(sede, filas);
    _repintarSinBorrarLoEscrito(_repintarConEquiposEmpresas);
  } catch (e) {
    _reportarError('equipos agregados a la operación', e);
  }
}

function _guardarEquiposAgregadosLocal(sede, filas) {
  _equiposAgregadosFilas[sede] = filas;
  _aplicarEquiposAgregados(sede, filas);
  try { localStorage.setItem(_LS_EQUIPOS_AGREGADOS + sede, JSON.stringify(filas)); } catch (_) { /* navegador sin almacenamiento */ }
}

/** Histórico por Equipo → "Equipos y técnicos de la operación" (solo
 *  admin): un apartado para los equipos y otro para los técnicos. */
function renderEquiposAgregados() {
  const cont = document.getElementById('eqAgrContenido');
  if (!cont) return;
  if (!puedeConfigurar()) {
    cont.innerHTML = html`<div class="cap-sub">Solo un administrador puede agregar equipos y técnicos a la operación.</div>`;
    return;
  }
  // Un editor ve las dos listas, sin los formularios ni "Quitar".
  const admin = esAdmin();
  const sede = operacionActual;
  const grupos = Object.keys(EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL);
  const formato = _formatoListaSede(sede);
  const empresa = formato === 'empresa';
  const activas = (_equiposAgregadosFilas[sede] || []).filter(f => f.Estado !== 'Quitado' && f.Codigo);
  const rotuloGrupo = empresa ? 'Empresa' : 'Grupo';
  const rotuloCodigo = empresa ? 'Equipo' : 'Código';
  const th = t => html`<th style="padding:7px 10px;text-align:left">${t}</th>`;
  cont.innerHTML = html`
    <section aria-labelledby="eqAgrTitulo">
      <h3 class="cap-titulo" id="eqAgrTitulo" style="margin:0 0 6px">Equipos</h3>
      <p class="cap-sub parrafo-intro">Los equipos que se agreguen aquí entran a todas las listas de equipos de ${OPERACIONES[sede]?.nombre || sede}: órdenes de trabajo, inventario, Hoja de Vida, Histórico, Plan de Mantenimiento y reportes técnicos. El tipo decide dónde sale: un compresor de Alta, por ejemplo, va al reporte de compresores con las mediciones de Alta. Queda registrado quién lo agregó y cuándo.</p>
      ${admin ? html`<div class="rejilla-campos mb-12">
        <div class="field"><label for="eqAgrTipo">Tipo de equipo *</label>
          <select id="eqAgrTipo" data-onchange="_eqAgrTipoCambio()">
            <option value="">Seleccionar…</option>
            ${TIPOS_EQUIPO_AGREGAR.map(t => html`<option value="${t.id}">${t.nombre}</option>`)}
          </select></div>
        <div class="field" id="eqAgrGrupoCampo"${empresa ? '' : html.crudo(' style="display:none"')}><label for="eqAgrGrupo">${rotuloGrupo} *</label>
          <select id="eqAgrGrupo" data-onchange="_eqAgrTipoCambio()">
            <option value="">Seleccionar…</option>
            ${grupos.map(g => html`<option value="${g}">${g}</option>`)}
            <option value="__nuevo">Otro ${rotuloGrupo.toLowerCase()} (nuevo)…</option>
          </select></div>
        <div class="field" id="eqAgrGrupoNuevoCampo" style="display:none"><label for="eqAgrGrupoNuevo">Nombre del ${rotuloGrupo.toLowerCase()} nuevo *</label><input id="eqAgrGrupoNuevo" maxlength="60"></div>
        <div class="field"><label for="eqAgrCodigo">${rotuloCodigo} *</label><input id="eqAgrCodigo" maxlength="60" placeholder="${empresa ? 'Compresor Kaeser SK25' : 'CD4'}"></div>
        ${formato === 'par' ? html`<div class="field"><label for="eqAgrModelo">Marca y modelo</label><input id="eqAgrModelo" maxlength="80" placeholder="FS Curtis V55A"></div>` : ''}
      </div>
      <div id="eqAgrDestino" class="cap-sub" style="margin:-4px 0 10px" aria-live="polite"></div>
      <button type="button" class="btn btn-primary" id="eqAgrBoton" data-onclick="agregarEquipoOperacion()">Agregar a la operación</button>
      <div id="eqAgrMsg" class="cap-sub mt-8" role="status"></div>` : html`<div class="solo-lectura-aviso">Solo lectura: los equipos y técnicos los agrega o quita un administrador.</div>`}
      <div class="cap-titulo" style="margin:18px 0 8px">Equipos agregados (${activas.length})</div>
      ${activas.length ? html`<div class="desplazable"><table class="tabla-datos tabla-simple">
        <thead><tr class="fila-cab">${th(rotuloGrupo)}${th(rotuloCodigo)}${formato === 'par' ? th('Marca y modelo') : ''}${th('Tipo')}${th('Agregado por')}${th('Fecha')}${admin ? html`<th style="padding:7px 10px;text-align:right">Acciones</th>` : ''}</tr></thead>
        <tbody>${activas.map(f => html`<tr class="fila-borde">
          <td class="celda">${f.Grupo}</td><td style="padding:7px 10px;font-weight:600">${f.Codigo}</td>${formato === 'par' ? html`<td class="celda">${f.Modelo || '—'}</td>` : ''}
          <td class="celda">${_nombreTipoEquipo(f.Tipo) || '—'}</td>
          <td class="celda">${f.AgregadoPor}</td><td class="celda">${fmtFecha(f.Fecha)}</td>
          ${admin ? html`<td style="padding:7px 10px;text-align:right"><button type="button" class="btn btn-ghost btn-sm" data-onclick="quitarEquipoAgregado(${html.arg(f.Codigo)})">Quitar</button></td>` : ''}
        </tr>`)}</tbody></table></div>` : html`<div class="cap-sub">Todavía no se ha agregado ningún equipo a esta operación.</div>`}
    </section>
    <hr style="border:0;border-top:1px solid var(--border);margin:24px 0 20px">
    ${_htmlTecnicosOperacion(sede)}`;
}

/** Al elegir el tipo (o el grupo): con "Otro tipo" se elige el grupo; con
 *  los demás, se dice en qué grupo va a quedar. */
function _eqAgrTipoCambio() {
  const sede = operacionActual;
  const empresa = _formatoListaSede(sede) === 'empresa';
  const tipo = document.getElementById('eqAgrTipo').value;
  const conGrupo = empresa || tipo === 'otro';
  const grupoSel = document.getElementById('eqAgrGrupo');
  document.getElementById('eqAgrGrupoCampo').style.display = conGrupo ? '' : 'none';
  document.getElementById('eqAgrGrupoNuevoCampo').style.display = conGrupo && grupoSel.value === '__nuevo' ? '' : 'none';
  const grupo = !empresa && tipo && tipo !== 'otro' ? _grupoDeTipoEquipo(sede, tipo) : '';
  const existe = !!(EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL)[grupo];
  document.getElementById('eqAgrDestino').textContent = grupo
    ? `Va al grupo «${grupo}»${existe ? '' : ', que se crea en esta operación'}.` : '';
}

async function agregarEquipoOperacion() {
  if (!esAdmin()) { alert('Solo un administrador puede agregar equipos.'); return; }
  const sede = operacionActual;
  const msg = document.getElementById('eqAgrMsg');
  const formato = _formatoListaSede(sede);
  const tipo = document.getElementById('eqAgrTipo').value;
  // El grupo lo pone el tipo; con "Otro tipo" (y en Antioquia, la empresa) se elige.
  let grupo = formato === 'empresa' || tipo === 'otro' ? document.getElementById('eqAgrGrupo').value : _grupoDeTipoEquipo(sede, tipo);
  if (grupo === '__nuevo') grupo = document.getElementById('eqAgrGrupoNuevo').value.trim();
  let codigo = document.getElementById('eqAgrCodigo').value.trim().replace(/\s+/g, ' ');
  if (formato !== 'empresa') codigo = codigo.toUpperCase();
  const modelo = (document.getElementById('eqAgrModelo')?.value || '').trim();
  msg.style.color = 'var(--danger)';
  if (!tipo) { msg.textContent = 'Elige el tipo de equipo.'; return; }
  if (!grupo) { msg.textContent = formato === 'empresa' ? 'Elige la empresa del equipo (o escribe el nombre de la empresa nueva).' : 'Elige el grupo del equipo (o escribe el nombre del grupo nuevo).'; return; }
  if (!codigo) { msg.textContent = 'Escribe el código del equipo.'; return; }
  if (formato === 'empresa' && codigo.includes(_SEP_EMPRESA.trim())) { msg.textContent = 'El nombre del equipo no puede llevar el punto medio (·).'; return; }
  if (_equipoYaEnSede(sede, grupo, codigo)) {
    msg.textContent = `${codigo} ya está en la lista de equipos de la operación.`;
    return;
  }
  const boton = document.getElementById('eqAgrBoton');
  boton.disabled = true; msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  const fila = { Grupo: grupo, Codigo: codigo, Modelo: formato === 'par' ? modelo : '', AgregadoPor: currentUser?.name || currentUser?.email || '', Fecha: _isoLocal(new Date()), Estado: 'Activo', Tipo: tipo };
  try {
    await _guardarEnListaSede(sede, async () => {
      const cols = await asegurarHoja(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS);
      const antes = (_equiposAgregadosFilas[sede] || []).find(f => f.Codigo.toUpperCase() === codigo.toUpperCase() && (formato !== 'empresa' || f.Grupo === grupo));
      // Si se había quitado, vuelve la misma fila (no queda repetido en la hoja).
      if (antes) await _actualizarFilaPorClave(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS, 'Codigo', antes.Codigo, { ...fila, Codigo: antes.Codigo });
      else await appendHoja(SH.equiposAgregados, [cols.map(c => fila[c] ?? '')]);
      _invalidarCacheHoja(SH.equiposAgregados);
      const filas = (_equiposAgregadosFilas[sede] || []).filter(f => f !== antes).concat([{ ...fila, Codigo: antes ? antes.Codigo : codigo }]);
      _guardarEquiposAgregadosLocal(sede, filas);
    });
    _repintarConEquiposEmpresas();
    aviso(`${codigo} quedó en todas las listas de equipos de la operación.`, 'exito');
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo agregar: ' + e.message;
    boton.disabled = false;
  }
}

async function quitarEquipoAgregado(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede quitar equipos.'); return; }
  const sede = operacionActual;
  if (!(await confirmarAccion({ titulo: `¿Quitar ${codigo} de las listas?`,
    texto: 'Deja de aparecer en las listas de equipos de la operación. Sus órdenes y su Hoja de Vida no se borran, y se puede volver a agregar.',
    aceptar: 'Quitar', peligro: true }))) return;
  try {
    await _guardarEnListaSede(sede, async () => {
      await _actualizarFilaPorClave(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS, 'Codigo', codigo, { Estado: 'Quitado' });
      _invalidarCacheHoja(SH.equiposAgregados);
      _guardarEquiposAgregadosLocal(sede, (_equiposAgregadosFilas[sede] || []).map(f => f.Codigo === codigo ? { ...f, Estado: 'Quitado' } : f));
    });
    _repintarConEquiposEmpresas();
    aviso(`${codigo} ya no aparece en las listas.`, 'exito');
  } catch (e) {
    aviso('No se pudo quitar: ' + e.message, 'error');
  }
}

/* ══════════════════════════════════════════════
   TÉCNICOS DE LA OPERACIÓN

   Los técnicos que se eligen en los reportes técnicos y en la Entrega de
   Turno, y los que sugiere "Responsable ejecución" de las órdenes. Arranca
   con la lista del código (TECNICOS_REPORTES_POR_SEDE; en Zipaquirá, las de
   sus formularios) y un admin agrega o quita técnicos en Histórico por
   Equipo → "Equipos y técnicos de la operación". Cada cambio queda en la
   pestaña TecnicosOperacion de la hoja de la sede, una fila por técnico:
   Activo (agregado) o Quitado, con quién y cuándo. Solo cuenta esa lista:
   quien escribe su nombre en "Otras" no entra solo, lo agrega un admin. Se
   guarda una copia en el equipo para tener la lista sin señal.
   (No es la lista de "¿Quién la realizó?" del Cronograma ni la de
   Observaciones: esa es OperariosPlanta.)
══════════════════════════════════════════════ */
const TECNICOS_OPERACION_COLS = ['Nombre', 'Estado', 'Por', 'Fecha'];
const _LS_TECNICOS_OPERACION = 'tecnicosOperacion_';
var _tecnicosOperacionFilas = {}; // sede → filas de la hoja

Object.keys(OPERACIONES).forEach(sede => {
  try {
    const guardada = JSON.parse(localStorage.getItem(_LS_TECNICOS_OPERACION + sede) || 'null');
    if (Array.isArray(guardada)) _tecnicosOperacionFilas[sede] = guardada;
  } catch (_) { /* navegador sin almacenamiento: se espera a la hoja */ }
});

/** La lista del código de la sede, antes de lo que agregue o quite un admin. */
function _tecnicosBaseSede(sede) {
  if (sede === 'zipaquira') return [...TECNICOS_REPORTE_COMPRESORES, ...TECNICOS_REPORTE_PRESION_DRYCOOLER];
  return TECNICOS_REPORTES_POR_SEDE[sede] || [];
}

/** Una lista de técnicos (la de un formulario, en su orden) con los que un
 *  admin agregó en la sede y sin los que quitó. Sin repetidos: "Carlos Pena"
 *  es el mismo que "Carlos Peña". */
function _tecnicosConAjustes(sede, base) {
  const filas = _tecnicosOperacionFilas[sede] || [];
  const quitados = new Set(filas.filter(f => f.Estado === 'Quitado').map(f => _claveNombreOperario(f.Nombre)));
  const vistos = new Set();
  const lista = [];
  const sumar = n => {
    n = _normalizarNombreOperario(n);
    const k = _claveNombreOperario(n);
    if (!n || n === 'Otras' || quitados.has(k) || vistos.has(k)) return;
    vistos.add(k);
    lista.push(n);
  };
  base.forEach(sumar);
  filas.filter(f => f.Estado !== 'Quitado').forEach(f => sumar(f.Nombre));
  return lista;
}

/** Los técnicos de la sede, en orden alfabético. */
function tecnicosDeOperacion(sede) {
  return _tecnicosConAjustes(sede, _tecnicosBaseSede(sede)).sort((a, b) => a.localeCompare(b, 'es'));
}

/** Trae los técnicos agregados y quitados de la sede activa. */
async function cargarTecnicosOperacion() {
  const sede = operacionActual;
  if (!googleAccessToken) return;
  try {
    if (esAdmin()) await asegurarHoja(SH.tecnicosOperacion, TECNICOS_OPERACION_COLS); // ver cargarEquiposAgregados
    const leidas = await _leerListaSede(sede, SH.tecnicosOperacion);
    if (!leidas) return; // se cambió de sede mientras llegaba
    const filas = leidas.map(f => Object.fromEntries(TECNICOS_OPERACION_COLS.map(c => [c, String(f[c] ?? '')])))
      .filter(f => f.Nombre.trim());
    if (JSON.stringify(filas) === JSON.stringify(_tecnicosOperacionFilas[sede])) return; // ya está puesta
    _repintarSinBorrarLoEscrito(() => _guardarTecnicosOperacionLocal(sede, filas));
  } catch (e) {
    _reportarError('técnicos de la operación', e);
  }
}

function _guardarTecnicosOperacionLocal(sede, filas) {
  _tecnicosOperacionFilas[sede] = filas;
  try { localStorage.setItem(_LS_TECNICOS_OPERACION + sede, JSON.stringify(filas)); } catch (_) { /* navegador sin almacenamiento */ }
  _llenarListaResponsables();
  if (document.getElementById('histSelectorVista')?.value === 'agregar') renderEquiposAgregados();
}

/** Las sugerencias de "Responsable ejecución" (orden nueva y editor): los
 *  técnicos de la sede. Se puede escribir otro nombre. */
function _llenarListaResponsables() {
  const lista = document.getElementById('listaTecnicosOperacion');
  if (lista) lista.innerHTML = tecnicosDeOperacion(operacionActual).map(n => `<option value="${esc(n)}"></option>`).join('');
}

/** El apartado "Técnicos" de "Equipos y técnicos de la operación". */
function _htmlTecnicosOperacion(sede) {
  const admin = esAdmin(); // un editor ve la lista, sin el formulario ni "Quitar"
  const filas = _tecnicosOperacionFilas[sede] || [];
  const filaDe = n => filas.find(f => _claveNombreOperario(f.Nombre) === _claveNombreOperario(n));
  const tecnicos = tecnicosDeOperacion(sede);
  const quitados = filas.filter(f => f.Estado === 'Quitado').map(f => f.Nombre).sort((a, b) => a.localeCompare(b, 'es'));
  return html`
    <section aria-labelledby="tecOpTitulo">
      <h3 class="cap-titulo" id="tecOpTitulo" style="margin:0 0 6px">Técnicos</h3>
      <p class="cap-sub parrafo-intro">Son los que se eligen en los reportes técnicos y en la Entrega de Turno de ${OPERACIONES[sede]?.nombre || sede}, y los que sugiere "Responsable ejecución" en las órdenes. Quien no esté en la lista se escribe en "Otras", pero no queda en ella: para eso se agrega aquí.</p>
      ${admin ? html`<div class="rejilla-campos mb-12">
        <div class="field"><label for="tecOpNombre">Nombre y apellido *</label><input id="tecOpNombre" maxlength="60" autocomplete="off" placeholder="Nombre Apellido" data-onkeydown="if (event.key === 'Enter') agregarTecnicoOperacion()"></div>
      </div>
      <button type="button" class="btn btn-primary" id="tecOpBoton" data-onclick="agregarTecnicoOperacion()">Agregar técnico</button>
      <div id="tecOpMsg" class="cap-sub mt-8" role="status"></div>` : ''}
      <div class="cap-titulo" style="margin:18px 0 8px">Técnicos de la operación (${tecnicos.length})</div>
      ${tecnicos.length ? html`<div class="desplazable"><table class="tabla-datos tabla-simple">
        <thead><tr class="fila-cab"><th style="padding:7px 10px;text-align:left">Nombre</th><th style="padding:7px 10px;text-align:left">Agregado</th>${admin ? html`<th style="padding:7px 10px;text-align:right">Acciones</th>` : ''}</tr></thead>
        <tbody>${tecnicos.map(n => { const f = filaDe(n); return html`<tr class="fila-borde">
          <td style="padding:7px 10px;font-weight:600">${n}</td>
          <td class="celda">${f ? `${f.Por || '—'} · ${fmtFecha(f.Fecha)}` : 'Desde el inicio'}</td>
          ${admin ? html`<td style="padding:7px 10px;text-align:right"><button type="button" class="btn btn-ghost btn-sm" data-onclick="quitarTecnicoOperacion(${html.arg(n)})">Quitar</button></td>` : ''}
        </tr>`; })}</tbody></table></div>` : html`<div class="cap-sub">Todavía no hay técnicos en esta operación.</div>`}
      ${quitados.length ? html`<div class="cap-sub mt-10">Quitados: ${quitados.join(', ')}.${admin ? ' Para volver a ponerlo, se escribe el nombre y "Agregar técnico".' : ''}</div>` : ''}
    </section>`;
}

/** Guarda en la hoja el cambio de un técnico: si ya tiene fila (agregado o
 *  quitado antes), se actualiza esa; si no, se agrega una. */
function _guardarTecnicoOperacion(sede, fila) { return _guardarEnListaSede(sede, () => _escribirTecnicoOperacion(sede, fila)); }
async function _escribirTecnicoOperacion(sede, fila) {
  const cols = await asegurarHoja(SH.tecnicosOperacion, TECNICOS_OPERACION_COLS);
  const k = _claveNombreOperario(fila.Nombre);
  const antes = (_tecnicosOperacionFilas[sede] || []).find(f => _claveNombreOperario(f.Nombre) === k);
  if (antes) await _actualizarFilaPorClave(SH.tecnicosOperacion, TECNICOS_OPERACION_COLS, 'Nombre', antes.Nombre, { ...fila, Nombre: antes.Nombre });
  else await appendHoja(SH.tecnicosOperacion, [cols.map(c => fila[c] ?? '')]);
  _invalidarCacheHoja(SH.tecnicosOperacion);
  const filas = (_tecnicosOperacionFilas[sede] || []).filter(f => f !== antes).concat([{ ...fila, Nombre: antes ? antes.Nombre : fila.Nombre }]);
  _guardarTecnicosOperacionLocal(sede, filas);
}

/** "yesid  ulloa" → "Yesid Ulloa": cada palabra con mayúscula inicial. */
function _nombrePropio(n) {
  return _normalizarNombreOperario(n).toLowerCase().replace(/(^|[\s'-])(\p{L})/gu, (_, antes, letra) => antes + letra.toUpperCase());
}

async function agregarTecnicoOperacion() {
  if (!esAdmin()) { alert('Solo un administrador puede agregar técnicos.'); return; }
  const sede = operacionActual;
  const msg = document.getElementById('tecOpMsg');
  const nombre = _nombrePropio(document.getElementById('tecOpNombre').value);
  msg.style.color = 'var(--danger)';
  if (!nombre) { msg.textContent = 'Escribe el nombre del técnico.'; return; }
  if (nombre === 'Otras' || !/[a-záéíóúñü]{2}/i.test(nombre)) { msg.textContent = 'Escribe el nombre y el apellido del técnico.'; return; }
  const ya = tecnicosDeOperacion(sede).find(n => _claveNombreOperario(n) === _claveNombreOperario(nombre));
  if (ya) { msg.textContent = `${ya} ya está en la lista de técnicos.`; return; }
  const boton = document.getElementById('tecOpBoton');
  boton.disabled = true; msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    await _guardarTecnicoOperacion(sede, { Nombre: nombre, Estado: 'Activo', Por: currentUser?.name || currentUser?.email || '', Fecha: _isoLocal(new Date()) });
    aviso(`${nombre} quedó en la lista de técnicos.`, 'exito');
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo agregar: ' + e.message;
    boton.disabled = false;
  }
}

async function quitarTecnicoOperacion(nombre) {
  if (!esAdmin()) { alert('Solo un administrador puede quitar técnicos.'); return; }
  const sede = operacionActual;
  if (!(await confirmarAccion({ titulo: `¿Quitar a ${nombre} de la lista de técnicos?`,
    texto: 'Deja de aparecer para elegir en los reportes técnicos y en la Entrega de Turno. Lo que ya registró no cambia, y se puede volver a agregar.',
    aceptar: 'Quitar', peligro: true }))) return;
  try {
    await _guardarTecnicoOperacion(sede, { Nombre: nombre, Estado: 'Quitado', Por: currentUser?.name || currentUser?.email || '', Fecha: _isoLocal(new Date()) });
    aviso(`${nombre} ya no aparece en la lista de técnicos.`, 'exito');
  } catch (e) {
    aviso('No se pudo quitar: ' + e.message, 'error');
  }
}

/* ── Cambios de código de equipos ─────────────────────────────────────
   Cuando un equipo cambia de código (Perú: las bombas V1 y V2 pasaron a
   llamarse BVP1 y BVP2), su historial tiene que seguirlo: las órdenes,
   las horas, la Hoja de Vida, el plan y las salidas de inventario que
   decían el código viejo pasan al nuevo. Lo hace una vez la primera sesión
   de admin en esa sede, y deja constancia en la pestaña CambiosDeCodigo
   (qué, cuántas celdas, quién y cuándo); con la constancia ya no se repite. */
const CAMBIOS_DE_CODIGO = {
  peru: [['V1', 'BVP1'], ['V2', 'BVP2']],
};
const CAMBIOS_DE_CODIGO_COLS = ['Antes', 'Despues', 'Celdas', 'Por', 'Fecha'];
// Las pestañas (de la hoja de la sede) donde hay una columna con el equipo.
const _HOJAS_CON_EQUIPO = () => [
  [SH.ordenes, 'Equipo'], [SH.horasEquipos, 'Equipo'], [SH.planesMantenimiento, 'Equipo'], [SH.notificaciones, 'Equipo'],
  [SH.informeTrimestralEstado, 'Equipo'], [SH.informeSemestralEstado, 'Equipo'], [SH.informeAnualEstado, 'Equipo'],
  [SH.hvdEquipos, 'Equipo'], [SH.hvdRepuestos, 'Equipo'],
];

/** Cambia en una pestaña las celdas de la columna que dicen exactamente un
 *  código viejo. Devuelve cuántas cambió (0 si la pestaña no existe). */
async function _cambiarCodigosEnHoja(spreadsheetId, hoja, columna, cambios) {
  const base = SHEETS_API + '/v4/spreadsheets/' + spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  const r = await fetch(base + '/values/' + encodeURIComponent(hoja + '!A:ZZ'), { headers: hdrs });
  if (r.status === 400) return 0; // la pestaña no existe en esta sede
  if (!r.ok) throw new Error('No se pudo leer ' + hoja + ' (HTTP ' + r.status + ')');
  const valores = (await r.json()).values || [];
  const col = (valores[0] || []).indexOf(columna);
  if (col < 0) return 0;
  const nuevo = Object.fromEntries(cambios);
  const datos = [];
  for (let i = 1; i < valores.length; i++) {
    const v = String((valores[i] || [])[col] ?? '').trim();
    if (nuevo[v]) datos.push({ range: hoja + '!' + numToCol(col) + (i + 1), values: [[nuevo[v]]] });
  }
  if (!datos.length) return 0;
  const w = await fetch(base + '/values:batchUpdate', { method: 'POST', headers: hdrs, body: JSON.stringify({ valueInputOption: 'RAW', data: datos }) });
  if (!w.ok) throw new Error('No se pudo escribir en ' + hoja + ' (HTTP ' + w.status + ')');
  return datos.length;
}

async function _aplicarCambiosDeCodigo() {
  const sede = operacionActual;
  const cambios = CAMBIOS_DE_CODIGO[sede];
  if (!cambios || !esAdmin() || !googleAccessToken || !operacionAutenticada) return;
  try {
    await asegurarHoja(SH.cambiosDeCodigo, CAMBIOS_DE_CODIGO_COLS);
    const hechos = new Set((await _leerHojaGenerica(SH.cambiosDeCodigo)).map(f => f.Antes + '→' + f.Despues));
    const pendientes = cambios.filter(([a, d]) => !hechos.has(a + '→' + d));
    if (!pendientes.length) return;
    const porCambio = Object.fromEntries(pendientes.map(([a]) => [a, 0]));
    const contar = async (id, hoja, col) => {
      for (const par of pendientes) porCambio[par[0]] += await _cambiarCodigosEnHoja(id, hoja, col, [par]);
    };
    for (const [hoja, col] of _HOJAS_CON_EQUIPO()) await contar(GOOGLE_CONFIG.spreadsheetId, hoja, col);
    await contar(_invSpreadsheetId(sede), 'Movimientos', 'Equipo Destino');
    if (sede !== operacionActual) return;
    // La copia de este equipo también.
    const nuevo = Object.fromEntries(pendientes);
    (allOrdenes || []).forEach(o => { if (o && nuevo[String(o.Equipo || '').trim()]) o.Equipo = nuevo[String(o.Equipo).trim()]; });
    _HOJAS_CON_EQUIPO().forEach(([h]) => _invalidarCacheHoja(h));
    const quien = currentUser?.name || currentUser?.email || '';
    await appendHoja(SH.cambiosDeCodigo, pendientes.map(([a, d]) => [a, d, porCambio[a], quien, new Date().toISOString()]));
  } catch (e) {
    _reportarError('cambio de códigos de equipos', e);
  }
}
