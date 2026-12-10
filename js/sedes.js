// Operaciones (sedes) y catálogo de variables del bot.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   OPERACIONES / SEDES
   Cada operación tiene su PROPIA Google Sheet, para
   que los datos nunca se mezclen entre sedes.
   ► Reemplaza cada spreadsheetId por el ID real de
     la hoja de cálculo de esa sede.
══════════════════════════════════════════════ */
const OPERACIONES = {
  zipaquira: { nombre: 'O-I ZIPAQUIRA',               bandera: '🇨🇴', spreadsheetId: '1_gIoYzZIZeURojSemB5vTtSQ1k4vw4_YfN-G6AjtaYU' },
  zipaquira2:{ nombre: 'CO O-I ZIPAQUIRA 2',           bandera: '🇨🇴', spreadsheetId: '1xM4UFaV1fZ5bEYVVNx55UjbPN9CldQ6ObaZl0EGlF8A' },
  soacha:    { nombre: 'O-I SOACHA',                   bandera: '🇨🇴', spreadsheetId: '1Dv4veJWQPP2tZkYXRXLPo0MQmu8cR843TBO3D0uChP8' },
  antioquia: { nombre: 'SERVICIOTECNICO-ANTIOQUIA',   bandera: '🇨🇴', spreadsheetId: '1cqMzlHEBbzKy9d_GDkVTVarvzL0Es2J1_bSXeKpkHYs' },
  mexico:    { nombre: 'PAVISA-MEXICO',                bandera: '🇲🇽', spreadsheetId: '13kf6xZPfdnxDJmCyKJ0q-1z7ijRak7oMNhzemzq2KpI' },
  peru:      { nombre: 'O-I PERU',                     bandera: '🇵🇪', spreadsheetId: '1SqiKOzrqvMSOAdeoF_8QqzSylh2Rccq7oDh-UpHaEhY' },
};
// Sedes que se están recibiendo de otro operador: tienen la sección
// "Empalme de entrega" (ver EMPALME DE ENTREGA). Va aquí arriba porque el
// menú lateral la consulta al arrancar.
const EMPALME_SEDES = ['zipaquira2'];

// Operación activa (se recuerda entre sesiones en este equipo, solo como
// referencia de cuál mostrar primero en el candado — pero NO da acceso)
// En navegación privada estricta (o con los datos del sitio bloqueados) leer
// el almacenamiento lanza un error: sin el try/catch la app no arrancaba.
let operacionActual = 'zipaquira';
try { operacionActual = localStorage.getItem('operacionActual') || 'zipaquira'; } catch (_) { /* navegador sin almacenamiento: no hay nada que leer */ }
if (!OPERACIONES[operacionActual]) operacionActual = Object.keys(OPERACIONES)[0];
GOOGLE_CONFIG.spreadsheetId = OPERACIONES[operacionActual].spreadsheetId;

// Último conteo conocido de notificaciones no leídas (ver
// actualizarBadgeNotificaciones()) — el panel lateral lo lee en cada
// redibujado para no perder el número mientras no llega una consulta nueva.
let _notifBadgeEstado = { visible: false, texto: '0' };

// Por seguridad, cada vez que se abre el sistema (nueva pestaña/sesión del
// navegador) hay que volver a ingresar la contraseña de la operación, aunque
// ya se haya usado antes en este equipo. sessionStorage se borra al cerrar
// la pestaña, así que esto NO persiste entre sesiones (a diferencia de operacionActual).
let operacionAutenticada = false;
try { operacionAutenticada = sessionStorage.getItem('operacionAutenticada') === operacionActual; } catch (_) { /* navegador sin almacenamiento: no hay nada que leer */ }

// Estado (solo en memoria, se reinicia con cada carga de página) de qué
// grupos del menú lateral (Operaciones/Inventario/Tiempo Real/Plan de
// Mantenimiento) están desplegados. La primera vez que se entra (todavía
// sin autenticar ninguna sede) se ven todos desplegados; una vez se entra
// a una operación, se colapsan solos para mostrar solo la sede activa, y
// la flechita de cada grupo permite volver a desplegarlos manualmente.
/* ══════════════════════════════════════════════
   CATÁLOGO DE VARIABLES PARA EL BOT DE WHATSAPP

   El bot necesita saber cómo se llama cada variable de los reportes y cuál
   es su rango normal, para poder responder "la última lectura de CB1" con
   nombres legibles en vez de columnas como DPT o SAPT.

   Esa definición vive en VARIABLES_APARTADOS, que ya es la fuente única
   que usan las gráficas. En vez de duplicarla en el bot —donde se
   desactualizaría al primer cambio— se publica a una hoja, y el bot la
   lee de ahí.

   Se reescribe sola cuando cambia: cada fila lleva una huella del catálogo
   completo, y basta comparar la de la primera fila para saber si quedó
   vieja. Mientras nadie toque los formularios, no cuesta ninguna escritura.
══════════════════════════════════════════════ */

/** El catálogo completo, armado desde VARIABLES_APARTADOS. Una fila por
 *  cada variable de cada equipo: alta y baja comparten hoja pero miden
 *  cosas distintas, así que el juego de campos depende del equipo. */
function _catalogoDeVariables() {
  const filas = [];
  // Solo los apartados de la sede: el catálogo va a la hoja de esa sede.
  _apartadosVariablesDe(operacionActual).forEach(ap => {
    const equipos = (ap.lista && ap.lista()) || [];
    (ap.fuentes || []).forEach(fuente => {
      const hoja = fuente.hoja();
      equipos.forEach(equipo => {
        const campos = (fuente.campos && fuente.campos(equipo)) || [];
        campos.forEach((c, i) => {
          filas.push({
            hoja: hoja,
            colEquipo: fuente.colEquipo || '',
            equipo: equipo,
            // El operario escribe "CB1", pero en el reporte el equipo se
            // llama "Compresor de Baja Presión #1". Se guardan los dos.
            codigoCorto: EQUIPO_REPORTE_A_HORAS[equipo] || '',
            orden: i + 1,
            grupo: c.grupo || '',
            columna: c.col || '',
            etiqueta: c.label || '',
            rango: c.hint || '',
          });
        });
      });
    });
  });
  return filas;
}

/** Huella corta del catálogo: si cambia una etiqueta, un rango o se agrega
 *  un campo, cambia la huella y toca republicar. */
function _huellaCatalogo(filas) {
  let h = 0;
  // Todo lo que se publica entra en la huella: si solo cambiaba el grupo o
  // el orden de un campo, la hoja no se volvía a escribir y el bot seguía
  // con los grupos viejos.
  const texto = filas.map(f => [f.hoja, f.colEquipo, f.equipo, f.codigoCorto, f.orden, f.grupo, f.columna, f.etiqueta, f.rango].join('|')).join('\n');
  for (let i = 0; i < texto.length; i++) { h = ((h << 5) - h + texto.charCodeAt(i)) | 0; }
  return filas.length + '-' + (h >>> 0).toString(36);
}

/** Publica el catálogo si la hoja está vacía o quedó vieja. Devuelve true
 *  si tuvo que escribir. */
async function publicarCatalogoVariablesSiCambio() {
  const catalogo = _catalogoDeVariables();
  if (!catalogo.length) return false;
  const huella = _huellaCatalogo(catalogo);

  const colsReales = await asegurarHoja(SH.camposReportes, CAMPOS_REPORTES_COLS);
  const yaGuardado = await leerHojaGenericaCacheada(SH.camposReportes);
  // Se comprueba la huella Y el número de filas. Solo la huella no bastaba:
  // si la hoja quedó con las filas duplicadas, la huella de la primera fila
  // sigue siendo la correcta y el catálogo nunca se volvía a escribir — el
  // daño se quedaba ahí hasta el siguiente cambio de formulario.
  if (yaGuardado.length === catalogo.length
      && String(yaGuardado[0].Huella || '') === huella) return false;

  const filas = catalogo.map(f => colsReales.map(col => {
    if (col === 'Hoja') return f.hoja;
    if (col === 'ColumnaEquipo') return f.colEquipo;
    if (col === 'Equipo') return f.equipo;
    if (col === 'CodigoCorto') return f.codigoCorto;
    if (col === 'Orden') return f.orden;
    if (col === 'Grupo') return f.grupo;
    if (col === 'Columna') return f.columna;
    if (col === 'Etiqueta') return f.etiqueta;
    if (col === 'RangoNormal') return f.rango;
    if (col === 'Huella') return huella;
    return '';
  }));

  // Se ESCRIBE SOBRE las celdas exactas en vez de borrar y luego agregar.
  //
  // Con borrar+agregar había una carrera: el día que se despliega un cambio
  // de formulario, si dos operarios abren la app casi a la vez, los dos ven
  // la huella distinta, los dos borran y los dos agregan — y la hoja queda
  // con las 490 filas repetidas. El bot entonces listaba cada variable dos
  // veces, y no se arreglaba solo porque la huella ya coincidía.
  //
  // Escribiendo un rango fijo el problema desaparece sin necesidad de
  // candados: los dos escriben lo mismo en las mismas celdas, así que da
  // igual quién llegue de último. El resultado es idéntico.
  const ultimaCol = numToCol(colsReales.length - 1);
  await sheetsRequest('UPDATE',
    SH.camposReportes + '!A2:' + ultimaCol + (filas.length + 1), filas);

  // Y si el catálogo anterior era más largo (o había quedado duplicado de
  // antes), se limpia lo que sobra debajo. Borrar filas que ya no
  // corresponden se puede repetir sin consecuencia.
  if (yaGuardado.length > filas.length) {
    const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
    await fetch(base + '/values/'
      + encodeURIComponent(SH.camposReportes + '!A' + (filas.length + 2) + ':ZZ') + ':clear',
      { method: 'POST', headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' } });
  }
  _invalidarCacheHoja(SH.camposReportes);
  return true;
}

/** Los apartados de la seccion "Variables" del menu lateral, en el
 *  orden en que se muestran. La clave es la misma del data-vartab del
 *  boton y del id varSub-*, para que agregar un apartado sea tocar solo
 *  esta lista y el HTML del panel. `sedes` dice en cuáles se ve: cada sede
 *  grafica solo los reportes que de verdad tiene. */
const VARIABLES_APARTADOS = [
  { key: 'compresores', label: 'Compresores', sedes: ['zipaquira', 'zipaquira2', 'peru'],
    // Los compresores del reporte de la sede (en Zipaquirá 2, por grupo,
    // igual que su formulario).
    lista: () => _gruposCompresoresReporte(operacionActual).flatMap(g => g.equipos),
    gruposLista: () => _gruposCompresoresReporte(operacionActual),
    // Fuente de datos para graficar el comportamiento de las variables.
    // Los apartados que todavia no la tienen solo listan sus equipos.
    fuentes: [{
      titulo: 'Reporte de Compresores',
      hoja:   () => SH.reporteCompresores,
      colEquipo: 'Compresor',
      horas:  () => HORAS_REPORTE_COMPRESOR,
      // Zipaquirá 2 no anota franja: cada lectura se ubica a la hora en que
      // se guardó el reporte.
      preparar: (filas) => _reportesTecnicosDe(operacionActual).conHora ? filas : _variablesHoraDeRegistro(filas),
      // Alta y Baja comparten hoja pero miden cosas distintas, asi que el
      // juego de campos depende del equipo elegido. Son los mismos campos
      // del formulario de la sede (Zipaquirá 2 tiene su formato, y los
      // reportes de antes se grafican con el anterior).
      campos: (equipo, lecturas) => _camposVariablesCompresor(equipo, lecturas),
    }] },
  { key: 'secadores',   label: 'Secadores', sedes: ['zipaquira'], lista: () => _secadoresReporteZipaquira(),
    fuentes: [{
      titulo: 'Reporte de Secadores',
      hoja:   () => SH.reporteSecadores,
      colEquipo: 'Secador',
      horas:  () => HORAS_REPORTE_SECADOR,
      // Los HOC y los Friulair (y el de Emergencia, que usa el panel
      // Friulair) miden cosas distintas en la misma hoja.
      campos: (equipo) => esSecadorFriulair(equipo) ? REPORTE_SECADORES_CAMPOS_FRIULAIR : REPORTE_SECADORES_CAMPOS_GRAFICA,
    }] },
  { key: 'emergencia',  label: 'Compresores Emergencia', sedes: ['zipaquira'], lista: () => COMPRESORES_EMERGENCIA_LISTA,
    fuentes: [{
      titulo: 'Reporte de Equipos de Emergencia',
      hoja:   () => SH.reporteEmergencia,
      colEquipo: 'Compresor',
      horas:  () => HORAS_REPORTE_EMERGENCIA,
      // El IR tiene su propio formato (otro controlador que el NXD 220).
      campos: (equipo) => esCompresorIR(equipo) ? REPORTE_EMERGENCIA_CAMPOS_IR_GRAFICA : REPORTE_EMERGENCIA_CAMPOS_GRAFICA,
    }] },
  { key: 'decorado',    label: 'Compresores Decorado', sedes: ['zipaquira'], lista: () => COMPRESORES_DECORADO_LISTA,
    fuentes: [{
      titulo: 'Reporte de Equipos de Decorado',
      hoja:   () => SH.reporteDecorado,
      colEquipo: 'Compresor',
      horas:  () => HORAS_REPORTE_DECORADO,
      campos: () => REPORTE_DECORADO_CAMPOS_GRAFICA,
    }] },
  { key: 'drycoolers',  label: 'Drycoolers', sedes: ['zipaquira'], lista: () => DRYCOOLERS_LISTA_REPORTE,
    fuentes: [
      { titulo: 'Reporte de Drycoolers',
        hoja:   () => SH.reporteDrycoolers,
        colEquipo: 'Drycooler',
        horas:  () => HORAS_REPORTE_DRYCOOLER,
        campos: () => REPORTE_DRYCOOLERS_CAMPOS },
      // El formulario "Presion Drycooler" no tiene columna de equipo: cada
      // fila trae las cuatro presiones a la vez (PresionDrycooler1..4). La
      // presion que le corresponde al equipo elegido se saca de SU columna.
      // TemperaturaCA1 no se incluye aqui: es una lectura del compresor
      // CA1, no del drycooler, y repetirla identica bajo los cuatro
      // equipos daria a entender que es una medida de cada uno.
      { titulo: 'Reporte de Presión Drycooler',
        hoja:   () => SH.reportePresionDrycooler,
        colEquipo: null,
        horas:  () => null,
        campos: (equipo) => {
          const n = (String(equipo).match(/\d+/) || [])[0];
          const campo = REPORTE_PRESION_DRYCOOLER_CAMPOS.find(c => c.col === 'PresionDrycooler' + n);
          return campo ? [campo] : [];
        } },
    ] },
  // Variables que no las anota un formulario de equipo sino la Entrega de
  // Turno. No tienen "equipo" al que pertenezcan (son de la planta), así
  // que la lista trae un solo elemento y la fuente no filtra por columna.
  { key: 'auxiliares', label: 'Variables Auxiliares', sedes: ['zipaquira'], lista: () => AUXILIARES_LISTA,
    fuentes: [{
      titulo: 'Entrega de Turno',
      hoja:   () => SH.entregaTurno,
      colEquipo: null,
      horas:  () => ENTREGA_TURNO_HORAS_GRAFICA,
      // La Entrega de Turno no guarda Hora sino TurnoId. Se le pone la hora
      // de inicio de su turno para que el eje quede en orden cronológico y
      // rotulado como en los demás apartados.
      preparar: (filas) => (filas || []).map(f =>
        Object.assign({}, f, { Hora: ENTREGA_TURNO_HORA_DE_TURNO[f.TurnoId] || '' })),
      // Cada "equipo" auxiliar grafica su propio campo de la Entrega de Turno.
      campos: (equipo) => ENTREGA_TURNO_CAMPOS_GRAFICA[equipo] || [],
    }],
    // El bloque extra de "consumo por hora" solo aplica al agua; para los
    // indicadores no se muestra (ver _auxiliaresPromedioPorHora).
    extra: (bloques) => _auxiliaresPromedioPorHora(bloques),
    extraDibujar: () => _auxDibujarPromedio(),
  },
  // La Entrega de Turno de la sala de Zipaquirá 2: una fila por turno con el
  // estado de cada equipo y las dos temperaturas. En vez de un equipo se
  // elige qué parte de la entrega graficar (ver _camposGraficaEntregaSala).
  { key: 'entregasala', label: 'Entrega de Turno', sedes: ['zipaquira2'],
    etiquetaLista: 'Qué graficar',
    lista: () => [ENTREGA_SALA_RESUMEN, ..._seccionesEntregaSala(operacionActual).map(s => s.titulo)],
    fuentes: [{
      titulo: 'Entrega de Turno',
      hoja:   () => SH.entregaTurnoSala,
      colEquipo: null,
      horas:  () => ENTREGA_TURNO_HORAS_GRAFICA,
      sinDatos: 'No hay entregas de turno en el rango de fechas elegido.',
      // Como la de Zipaquirá 1, guarda el turno y no la hora: cada entrega
      // se ubica a la hora en que empieza su turno.
      preparar: (filas) => (filas || []).map(f =>
        Object.assign({}, f, { Hora: ENTREGA_SALA_HORA_DE_TURNO[f.TurnoId] || '' })),
      campos: (seccion) => _camposGraficaEntregaSala(seccion),
    }] },
];

/** Los apartados de Variables que tiene la sede, en su orden (sin las
 *  secciones de lecturas que todavía no tienen formulario). */
function _apartadosVariablesDe(sede) {
  return VARIABLES_APARTADOS.filter(ap => (ap.sedes || []).includes(sede) && !(ap.sinFormulario && ap.sinFormulario()));
}

/* ── Gráficas de la Entrega de Turno de la sala (Zipaquirá 2) ─────────
   Lo que se anota en la entrega es casi todo un estado elegido de lista
   (Operando, Respaldo...), así que se grafica de tres formas:
     · cuántos equipos quedaron en cada estado, turno a turno;
     · el estado de cada equipo, como escalón (abajo "Fuera de servicio",
       arriba el estado de trabajo), para ver cuándo cambió;
     · la subestación por la que estaba cada compresor.
   Las temperaturas son números y se grafican tal cual. */
const ENTREGA_SALA_RESUMEN = 'Resumen del turno';
const ENTREGA_SALA_HORA_DE_TURNO = { manana: '6:00 a.m.', tarde: '2:00 p.m.', noche: '10:00 p.m.' };
// Cómo se lee el conteo del estado "en servicio" de cada tipo de equipo.
const ENTREGA_SALA_EN_SERVICIO = { 'Operando': 'operando', 'Habilitada': 'habilitadas', 'En funcionamiento': 'en funcionamiento' };

/** Cuántos equipos de la sección quedaron en `estado` en esa entrega. Si
 *  no se anotó ninguno de la sección no hay dato (no es lo mismo que cero). */
function _conteoEstadoEntregaSala(fila, seccion, estado) {
  const anotados = seccion.items.filter(it => String(fila[it.col] || '').trim());
  if (!anotados.length) return null;
  return anotados.filter(it => String(fila[it.col]).trim() === estado).length;
}

/** Los campos a graficar de la parte elegida de la entrega, con la misma
 *  forma que los campos de los reportes ({grupo, id, label, col|valor}). */
function _camposGraficaEntregaSala(parte) {
  const secciones = _seccionesEntregaSala(operacionActual);
  const temperaturas = (s) => s.items.map((it, i) => ({ grupo: 'Temperaturas', id: 'esTemp' + i, label: it.etiqueta + ' [°C]', col: it.col }));

  if (parte === ENTREGA_SALA_RESUMEN) {
    // Lo primero que se mira al recibir: las temperaturas y cuántos equipos
    // de cada sección quedaron en servicio.
    const campos = [];
    secciones.filter(s => s.tipo === 'temperatura').forEach(s => campos.push(...temperaturas(s)));
    secciones.filter(s => s.tipo !== 'temperatura').forEach((s, i) => {
      const enServicio = s.estados[0];
      campos.push({ grupo: 'En servicio por sección', id: 'esRes' + i,
        label: `${s.titulo}: ${ENTREGA_SALA_EN_SERVICIO[enServicio] || enServicio.toLowerCase()} (de ${s.items.length})`,
        valor: (f) => _conteoEstadoEntregaSala(f, s, enServicio) });
    });
    return campos;
  }

  const s = secciones.find(x => x.titulo === parte);
  if (!s) return [];
  if (s.tipo === 'temperatura') return temperaturas(s);
  // Escalón de peor a mejor: "Fuera de servicio" abajo, el de trabajo arriba.
  const escala = s.estados.slice().reverse();
  return [
    ...s.estados.map((estado, i) => ({ grupo: 'Cuántos en cada estado', id: 'esCnt' + i,
      label: `${estado} (de ${s.items.length})`, valor: (f) => _conteoEstadoEntregaSala(f, s, estado) })),
    ...s.items.map((it, i) => ({ grupo: 'Estado de cada equipo', id: 'esEq' + i, label: it.etiqueta, col: it.col, escala, escalon: true })),
    // La subestación no va de peor a mejor: es una categoría, y lo que
    // interesa es en cuál estaba y cuándo cambió.
    ...s.items.filter(it => it.colSub).map((it, i) => ({ grupo: 'Subestación de cada compresor', id: 'esSub' + i,
      label: it.etiqueta, col: it.colSub, escala: SUBESTACIONES_ZIPAQUIRA2, categorica: true, escalon: true })),
  ];
}

/** Zipaquirá 2 no anota la franja del reporte: cada lectura sin Hora toma
 *  la hora (local) en que se guardó, para ordenarla y rotularla. */
function _variablesHoraDeRegistro(filas) {
  return (filas || []).map(f => {
    if (String(f.Hora || '').trim()) return f;
    const d = new Date(f.FechaRegistro || '');
    if (isNaN(d.getTime())) return f;
    const h = d.getHours(), m = d.getMinutes();
    return Object.assign({}, f, {
      Hora: `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'a.m.' : 'p.m.'}`,
      _minutos: h * 60 + m,
    });
  });
}

/* ── Variables auxiliares ──────────────────────────────────────────
   Variables que no las anota un formulario de equipo sino la Entrega de
   Turno: el consumo de agua y los indicadores de alta y baja. Cada una se
   grafica igual que las variables de los compresores; el agua además lleva
   el cálculo de consumo por hora. */
const AUXILIARES_LISTA = ['Sistema de agua (Dry Cooler)', 'Indicador de Alta', 'Indicador de Baja'];

// Los tres turnos, con la hora de inicio que se usa para ordenar y rotular.
const ENTREGA_TURNO_HORA_DE_TURNO = {
  turno1: '6:00 a.m.', turno2: '2:00 p.m.', turno3: '10:00 p.m.',
};
const ENTREGA_TURNO_HORAS_GRAFICA = ['6:00 a.m.', '2:00 p.m.', '10:00 p.m.'];

// Un juego de campos por cada "equipo" auxiliar. La Entrega de Turno guarda
// todas las columnas en la misma fila (colEquipo null), así que se elige el
// campo según el equipo seleccionado.
const ENTREGA_TURNO_CAMPOS_GRAFICA = {
  'Sistema de agua (Dry Cooler)': [{ grupo: 'Dry Cooler', id: 'consumoAguaGraf', label: 'Consumo de agua [m³]', col: 'ConsumoAgua' }],
  'Indicador de Alta':            [{ grupo: 'Compresores de Alta', id: 'indicadorAltaGraf', label: 'Indicador de Alta', col: 'IndicadorAlta' }],
  'Indicador de Baja':            [{ grupo: 'Compresores de Baja', id: 'indicadorBajaGraf', label: 'Indicador de Baja', col: 'IndicadorBaja' }],
};

/** Variable de estado del panel: que apartado se esta viendo. Sirve para
 *  que el menu lateral pueda resaltar el que esta abierto. */
let variablesApartadoActual = null;

let sidebarGrupoExpandido = {
  proyectos: false,
  // Reparar hoja, capacidad de las hojas y limpiar caché: se usan poco, van
  // plegadas al final del menú.
  herramientas: false,
  operaciones: !operacionAutenticada,
  variables: !operacionAutenticada,
  inventario: !operacionAutenticada,
  planmantenimiento: !operacionAutenticada,
};

function sidebarToggleGrupo(grupo) {
  sidebarGrupoExpandido[grupo] = !sidebarGrupoExpandido[grupo];
  renderSidebarOperaciones();
}
