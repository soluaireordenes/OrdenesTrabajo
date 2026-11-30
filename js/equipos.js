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
  'Bombas de Vacío':             ['BOMBA DE VACIO IR 6','BOMBA DE VACIO IR 5','BOMBA DE VACIO IR 4','BOMBA DE VACIO IR 7','BOMBA DE VACIO IR 9',
                                  'BOMBA DE VACIO KAESER 7','BOMBA DE VACIO SULLAIR 8','BOMBA DE VACIO SULLAIR 1','BOMBA DE VACIO SULLAIR 2',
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
  'Compresores de Decorado': [
    ['CD1', 'FS Curtis NxV55A, 55 kW'], ['CD2', 'Ingersoll Rand R751-A125'], ['CD3', 'FS Curtis V55A'],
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
    // extintor: su hoja de vida lleva el registro de recargas.
    ...Array.from({ length: 12 }, (_, i) => ({ nombre: `Extintor CO2 ${i + 1}`, campos: CAMPOS_HVD_EPP, extintor: true })),
    ...Array.from({ length: 6 }, (_, i) => ({ nombre: `Extintor multipropósito ${i + 1}`, campos: CAMPOS_HVD_EPP, extintor: true })),
  ],
};

/** Grupos de equipos para elegir en una orden (y como destino de una salida
 *  de inventario): los de la sede y, al final, sus "Otros equipos" de la
 *  Hoja de Vida, sin los dados de baja. Así se les pueden hacer órdenes y
 *  esas órdenes salen en su historial. */
function _gruposEquiposParaOrden(sede) {
  const grupos = EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL;
  const otros = (OTROS_EQUIPOS_POR_SEDE[sede] || []).filter(e => !e.deBaja).map(e => e.nombre);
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
  return String(html`<div class="cap-sub" style="margin-bottom:6px">${empresas.length} empresa(s) · ${total} equipo(s)</div>
    <table style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr style="background:var(--surface2)"><th style="padding:7px 10px;text-align:left">Empresa</th><th style="padding:7px 10px;text-align:right">Equipos</th></tr></thead>
      <tbody>${empresas.map(e => html`<tr style="border-bottom:1px solid var(--border)"><td style="padding:7px 10px">${e}</td><td style="padding:7px 10px;text-align:right;font-variant-numeric:tabular-nums">${grupos[e].length}</td></tr>`)}</tbody>
    </table>`);
}

function abrirEquiposEmpresas() {
  if (!esAdmin()) { alert('Solo un administrador puede cargar los equipos.'); return; }
  if (!SEDES_CON_EMPRESAS.includes(operacionActual)) return;
  document.getElementById('equiposEmpresasOverlay')?.remove();
  _equiposEmpresasPorGuardar = null;
  const overlay = document.createElement('div');
  overlay.id = 'equiposEmpresasOverlay';
  overlay.style = 'position:fixed;inset:0;background:rgba(0,0,0,.5);display:flex;align-items:flex-start;justify-content:center;z-index:3000;padding:16px;overflow-y:auto';
  overlay.innerHTML = `
    <div role="dialog" aria-modal="true" aria-labelledby="eqEmpTitulo" style="background:var(--surface);border-radius:12px;max-width:640px;width:100%;margin:auto;box-shadow:0 12px 48px rgba(0,0,0,.3)">
      <div style="background:var(--brand);color:white;padding:14px 20px;font-weight:700;border-radius:12px 12px 0 0;display:flex;justify-content:space-between;align-items:center;gap:10px">
        <span id="eqEmpTitulo">Equipos de las empresas — ${esc(OPERACIONES[operacionActual]?.nombre || '')}</span>
        <button type="button" onclick="document.getElementById('equiposEmpresasOverlay').remove()" aria-label="Cerrar" style="background:none;border:none;color:white;font-size:18px;cursor:pointer">✕</button>
      </div>
      <div style="padding:18px 20px">
        <p class="cap-sub" style="margin:0 0 12px">Las empresas y sus equipos para las órdenes, la Hoja de Vida y el Dashboard. Se cargan desde el Excel del inventario de equipos por planta; las tarifas no se cargan.</p>
        <div class="cap-titulo" style="margin-bottom:6px">Lista actual</div>
        <div id="eqEmpActual" style="margin-bottom:16px">${_htmlResumenEquiposEmpresas(EQUIPOS_POR_SEDE[operacionActual] || {})}</div>
        <div class="field"><label for="eqEmpArchivo">Cargar desde Excel (.xlsx o CSV)</label>
          <input id="eqEmpArchivo" type="file" accept=".xlsx,.csv" onchange="previsualizarEquiposEmpresas(this)"></div>
        <div id="eqEmpVista"></div>
      </div>
    </div>`;
  overlay.addEventListener('click', ev => { if (ev.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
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
      vista.innerHTML = '<div class="cap-sub" style="color:var(--danger)">No se encontraron equipos. El archivo necesita una tabla con las columnas Categoría y Descripción del Equipo (o Empresa y Equipo).</div>';
      return;
    }
    _equiposEmpresasPorGuardar = equipos;
    vista.innerHTML = `<div class="cap-titulo" style="margin:4px 0 6px">En el archivo</div>
      ${_htmlResumenEquiposEmpresas(_gruposDeEquiposEmpresas(equipos))}
      ${repetidas ? `<div class="cap-sub" style="margin-top:6px">${repetidas} fila(s) repetida(s) igual en el archivo: se cargan una sola vez.</div>` : ''}
      <button type="button" class="btn btn-primary" style="margin-top:12px" onclick="guardarEquiposEmpresas(this)">Guardar esta lista</button>`;
  } catch (e) {
    vista.innerHTML = `<div class="cap-sub" style="color:var(--danger)">No se pudo leer el archivo: ${esc(e.message)}</div>`;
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
    const valores = [EQUIPOS_EMPRESAS_COLS, ...equipos.map(e => EQUIPOS_EMPRESAS_COLS.map(c => e[c] ?? ''))];
    const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId + '/values/';
    const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
    const fin = numToCol(EQUIPOS_EMPRESAS_COLS.length - 1);
    const r = await fetch(base + encodeURIComponent(SH.equiposEmpresas + '!A1:' + fin + valores.length) + '?valueInputOption=RAW',
      { method: 'PUT', headers: hdrs, body: JSON.stringify({ values: valores }) });
    if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
    if (!r.ok) throw new Error('Google respondió ' + r.status);
    const sobra = await fetch(base + encodeURIComponent(SH.equiposEmpresas + '!A' + (valores.length + 1) + ':' + fin) + ':clear', { method: 'POST', headers: hdrs, body: '{}' });
    if (!sobra.ok) console.warn('No se pudieron borrar las filas sobrantes de la lista anterior (HTTP ' + sobra.status + ')');
    _invalidarCacheHoja(SH.equiposEmpresas);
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
   Histórico por Equipo → "Agregar equipos a la operación": grupo, código
   y, si quiere, marca y modelo. Quedan en la pestaña EquiposAgregados de
   la hoja de la sede (con quién y cuándo) y entran a todas las listas de
   equipos de la sede: orden nueva y editor, equipo destino del inventario,
   Hoja de Vida, Histórico, Plan de Mantenimiento y reportes técnicos que
   arman su lista por grupo, y el buscador. Un equipo agregado por error
   se quita (queda la fila, marcada "Quitado"); sus órdenes no se tocan.
   Se guarda una copia en el equipo para poder hacer órdenes sin señal.
══════════════════════════════════════════════ */
const EQUIPOS_AGREGADOS_COLS = ['Grupo', 'Codigo', 'Modelo', 'AgregadoPor', 'Fecha', 'Estado'];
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

/** Trae los equipos agregados de la sede activa y los pone en las listas. */
async function cargarEquiposAgregados() {
  const sede = operacionActual;
  if (!googleAccessToken) return;
  try {
    await asegurarHoja(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS);
    const filas = (await _leerHojaGenerica(SH.equiposAgregados))
      .map(f => Object.fromEntries(EQUIPOS_AGREGADOS_COLS.map(c => [c, String(f[c] ?? '')])));
    if (sede !== operacionActual) return; // se cambió de sede mientras llegaba
    _guardarEquiposAgregadosLocal(sede, filas);
    _repintarConEquiposEmpresas();
  } catch (e) {
    _reportarError('equipos agregados a la operación', e);
  }
}

function _guardarEquiposAgregadosLocal(sede, filas) {
  _equiposAgregadosFilas[sede] = filas;
  _aplicarEquiposAgregados(sede, filas);
  try { localStorage.setItem(_LS_EQUIPOS_AGREGADOS + sede, JSON.stringify(filas)); } catch (_) { /* navegador sin almacenamiento */ }
}

/** Histórico por Equipo → "Agregar equipos a la operación". */
function renderEquiposAgregados() {
  const cont = document.getElementById('eqAgrContenido');
  if (!cont) return;
  const sede = operacionActual;
  const grupos = Object.keys(EQUIPOS_POR_SEDE[sede] || EQUIPOS_LISTADO_GENERAL);
  const formato = _formatoListaSede(sede);
  const activas = (_equiposAgregadosFilas[sede] || []).filter(f => f.Estado !== 'Quitado' && f.Codigo);
  const admin = esAdmin();
  const rotuloGrupo = formato === 'empresa' ? 'Empresa' : 'Grupo';
  const rotuloCodigo = formato === 'empresa' ? 'Equipo' : 'Código';
  cont.innerHTML = html`
    <p class="cap-sub" style="margin:0 0 14px">Los equipos que se agreguen aquí entran a todas las listas de equipos de ${OPERACIONES[sede]?.nombre || sede}: órdenes de trabajo, inventario, Hoja de Vida, Histórico, Plan de Mantenimiento y reportes técnicos. Queda registrado quién lo agregó y cuándo.</p>
    ${admin ? html`
    <div class="rejilla-campos" style="margin-bottom:12px">
      <div class="field"><label for="eqAgrGrupo">${rotuloGrupo} *</label>
        <select id="eqAgrGrupo" onchange="document.getElementById('eqAgrGrupoNuevoCampo').style.display = this.value === '__nuevo' ? '' : 'none'">
          <option value="">Seleccionar…</option>
          ${grupos.map(g => html`<option value="${g}">${g}</option>`)}
          <option value="__nuevo">Otro ${rotuloGrupo.toLowerCase()} (nuevo)…</option>
        </select></div>
      <div class="field" id="eqAgrGrupoNuevoCampo" style="display:none"><label for="eqAgrGrupoNuevo">Nombre del ${rotuloGrupo.toLowerCase()} nuevo *</label><input id="eqAgrGrupoNuevo" maxlength="60"></div>
      <div class="field"><label for="eqAgrCodigo">${rotuloCodigo} *</label><input id="eqAgrCodigo" maxlength="60" placeholder="${formato === 'empresa' ? 'Compresor Kaeser SK25' : 'CD4'}"></div>
      ${formato === 'par' ? html`<div class="field"><label for="eqAgrModelo">Marca y modelo</label><input id="eqAgrModelo" maxlength="80" placeholder="FS Curtis V55A"></div>` : ''}
    </div>
    <button type="button" class="btn btn-primary" id="eqAgrBoton" onclick="agregarEquipoOperacion()">Agregar a la operación</button>
    <div id="eqAgrMsg" class="cap-sub" style="margin-top:8px" role="status"></div>` : html`<div class="cap-sub">Solo un administrador puede agregar equipos.</div>`}
    <div class="cap-titulo" style="margin:18px 0 8px">Equipos agregados (${activas.length})</div>
    ${activas.length ? html`<div class="desplazable"><table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr style="background:var(--surface2)"><th style="padding:7px 10px;text-align:left">${rotuloGrupo}</th><th style="padding:7px 10px;text-align:left">${rotuloCodigo}</th>${formato === 'par' ? html`<th style="padding:7px 10px;text-align:left">Marca y modelo</th>` : ''}<th style="padding:7px 10px;text-align:left">Agregado por</th><th style="padding:7px 10px;text-align:left">Fecha</th>${admin ? html`<th style="padding:7px 10px;text-align:right">Acciones</th>` : ''}</tr></thead>
      <tbody>${activas.map(f => html`<tr style="border-bottom:1px solid var(--border)">
        <td style="padding:7px 10px">${f.Grupo}</td><td style="padding:7px 10px;font-weight:600">${f.Codigo}</td>${formato === 'par' ? html`<td style="padding:7px 10px">${f.Modelo || '—'}</td>` : ''}
        <td style="padding:7px 10px">${f.AgregadoPor}</td><td style="padding:7px 10px">${fmtFecha(f.Fecha)}</td>
        ${admin ? html`<td style="padding:7px 10px;text-align:right"><button type="button" class="btn btn-ghost btn-sm" onclick="quitarEquipoAgregado(${html.arg(f.Codigo)})">Quitar</button></td>` : ''}
      </tr>`)}</tbody></table></div>` : html`<div class="cap-sub">Todavía no se ha agregado ningún equipo a esta operación.</div>`}`;
}

async function agregarEquipoOperacion() {
  if (!esAdmin()) { alert('Solo un administrador puede agregar equipos.'); return; }
  const sede = operacionActual;
  const msg = document.getElementById('eqAgrMsg');
  const formato = _formatoListaSede(sede);
  let grupo = document.getElementById('eqAgrGrupo').value;
  if (grupo === '__nuevo') grupo = document.getElementById('eqAgrGrupoNuevo').value.trim();
  let codigo = document.getElementById('eqAgrCodigo').value.trim().replace(/\s+/g, ' ');
  if (formato !== 'empresa') codigo = codigo.toUpperCase();
  const modelo = (document.getElementById('eqAgrModelo')?.value || '').trim();
  msg.style.color = 'var(--danger)';
  if (!grupo) { msg.textContent = 'Elige el grupo del equipo (o escribe el nombre del grupo nuevo).'; return; }
  if (!codigo) { msg.textContent = 'Escribe el código del equipo.'; return; }
  if (formato === 'empresa' && codigo.includes(_SEP_EMPRESA.trim())) { msg.textContent = 'El nombre del equipo no puede llevar el punto medio (·).'; return; }
  if (_equipoYaEnSede(sede, grupo, codigo)) {
    msg.textContent = `${codigo} ya está en la lista de equipos de la operación.`;
    return;
  }
  const boton = document.getElementById('eqAgrBoton');
  boton.disabled = true; msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  const fila = { Grupo: grupo, Codigo: codigo, Modelo: formato === 'par' ? modelo : '', AgregadoPor: currentUser?.name || currentUser?.email || '', Fecha: _isoLocal(new Date()), Estado: 'Activo' };
  try {
    const cols = await asegurarHoja(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS);
    const antes = (_equiposAgregadosFilas[sede] || []).find(f => f.Codigo.toUpperCase() === codigo.toUpperCase() && (formato !== 'empresa' || f.Grupo === grupo));
    // Si se había quitado, vuelve la misma fila (no queda repetido en la hoja).
    if (antes) await _actualizarFilaPorClave(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS, 'Codigo', antes.Codigo, { ...fila, Codigo: antes.Codigo });
    else await appendHoja(SH.equiposAgregados, [cols.map(c => fila[c] ?? '')]);
    _invalidarCacheHoja(SH.equiposAgregados);
    const filas = (_equiposAgregadosFilas[sede] || []).filter(f => f !== antes).concat([{ ...fila, Codigo: antes ? antes.Codigo : codigo }]);
    _guardarEquiposAgregadosLocal(sede, filas);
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
    await _actualizarFilaPorClave(SH.equiposAgregados, EQUIPOS_AGREGADOS_COLS, 'Codigo', codigo, { Estado: 'Quitado' });
    _invalidarCacheHoja(SH.equiposAgregados);
    _guardarEquiposAgregadosLocal(sede, (_equiposAgregadosFilas[sede] || []).map(f => f.Codigo === codigo ? { ...f, Estado: 'Quitado' } : f));
    _repintarConEquiposEmpresas();
    aviso(`${codigo} ya no aparece en las listas.`, 'exito');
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
