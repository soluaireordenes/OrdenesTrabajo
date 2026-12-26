// Estado global, arranque, navegación, Inicio, modo oscuro y listas largas.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   ESTADO GLOBAL
══════════════════════════════════════════════ */
let currentUser = { name: 'Cargando...', email: '', initials: '...' };
let currentOrderId = null;
let allOrdenes = [];
// Caché-primero: cuándo se refrescó por última vez de Sheets y por cuánto
// tiempo se considera "fresco" (no se vuelve a leer al cambiar de pestaña).
let _ultimaCargaOrdenesMs = 0;
const FRESCURA_ORDENES_MS = 25000; // 25 s
let ordenDetalleId = null;   // orden abierta en el panel de detalle
let isTeams = false;
let sigPad = null;
let isDrawing = false, drawCtx = null, drawCanvas = null;
let googleAccessToken = null;

/** salir=true es el botón "Salir": quien entre después en el mismo equipo
 *  tiene que volver a poner la clave de sede. Cuando la sesión solo venció
 *  ("Volver a iniciar sesión") se conserva, porque es la misma persona. */
/* ── Salir del sistema ──
   Al salir se borra la copia local de las órdenes de este equipo (trae
   nombres, observaciones y las firmas de las órdenes recientes: en un
   celular o PC compartido la podía leer cualquiera), MENOS las que todavía
   no suben, que son su única copia. Y si hay órdenes sin subir, primero se
   intenta subirlas y, si no hay señal, se avisa cuántas quedan. */
const PREFIJO_COPIA_LOCAL_ORDENES = 'ordenesTrabajo_v1_';

/** Las copias locales de órdenes de este equipo (una por sede), ya leídas. */
function _copiasLocalesDeOrdenes() {
  const copias = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const clave = localStorage.key(i);
      if (!clave || !clave.startsWith(PREFIJO_COPIA_LOCAL_ORDENES)) continue;
      let lista = [];
      try { lista = JSON.parse(localStorage.getItem(clave) || '[]'); } catch (_) { /* copia local dañada: se toma como vacía */ }
      copias.push({ clave, lista: Array.isArray(lista) ? lista : [] });
    }
  } catch (_) { /* navegador sin almacenamiento: no hay nada que leer */ }
  return copias;
}

/** Cuántas órdenes de este equipo todavía no suben, en todas sus sedes. */
function _ordenesSinSubirEnEsteEquipo() {
  return _copiasLocalesDeOrdenes().reduce((n, c) => n + c.lista.filter(o => o && o._pendienteSync).length, 0);
}

/** Deja en cada copia local solo las órdenes que no han subido. */
function _limpiarCopiasLocalesAlSalir() {
  _copiasLocalesDeOrdenes().forEach(({ clave, lista }) => {
    const pendientes = lista.filter(o => o && o._pendienteSync);
    try {
      if (pendientes.length) localStorage.setItem(clave, JSON.stringify(pendientes));
      else localStorage.removeItem(clave);
    } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  });
  // La lista de equipos de las empresas (clientes y seriales) tampoco se
  // queda en un equipo del que ya se salió.
  SEDES_CON_EMPRESAS.forEach(sede => { try { localStorage.removeItem(_LS_EQUIPOS_EMPRESAS + sede); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ } });
  // Ni los reportes que quedaron a medias.
  _borrarTodosLosBorradores();
}

/** El botón "Salir". */
async function salirDelSistema() {
  if (_ordenesSinSubirEnEsteEquipo() && googleAccessToken) {
    try { await intentarSincronizarPendientes(); } catch (_) { /* sin señal: abajo se cuentan las que quedan y se avisa */ }
  }
  const quedan = _ordenesSinSubirEnEsteEquipo();
  if (quedan && !(await confirmarAccion({
    titulo: quedan === 1 ? 'Hay 1 orden sin subir' : `Hay ${quedan} órdenes sin subir`,
    texto: 'No se pudieron subir porque no hay señal. Si sales, quedan guardadas solo en este equipo y se suben cuando vuelvas a entrar aquí. Si te quedas, se suben solas apenas vuelva la señal.',
    aceptar: 'Salir de todas formas', cancelar: 'Quedarme' }))) return;
  cerrarSesion(true);
}

function cerrarSesion(salir) {
  if (salir === true) _limpiarCopiasLocalesAlSalir();
  try {
    sessionStorage.removeItem('gUser');
    sessionStorage.removeItem('gToken');
    sessionStorage.removeItem('docPinDocumento');
    sessionStorage.removeItem('docPinPin');
    if (salir === true) { sessionStorage.removeItem('operacionAutenticada'); sessionStorage.removeItem('paseSede'); }
  } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  googleAccessToken = null;
  location.reload();
}

/* ══════════════════════════════════════════════
   TABLAS LEGIBLES EN CELULAR

   El CSS de .tabla-apilada convierte cada fila en una tarjeta con pares
   "rótulo: valor", y el rótulo sale de aquí: se copia del <thead> de la
   propia tabla.

   Se hace en un solo lugar, mirando lo que se va dibujando, en vez de
   dentro de cada función que arma una tabla: son más de veinte, y encima
   hay filas que se agregan sobre la marcha (los repuestos de una orden
   nueva, por ejemplo). Así ninguna se queda por fuera, ni las que se
   agreguen después.
══════════════════════════════════════════════ */
const TABLAS_APILABLES = 'table.ie-table, table.inv-table, table.dyn-table, table.tabla-datos, table.proy-table, table.emp-tabla';

function _rotularCeldasDeTablas(raiz) {
  (raiz || document).querySelectorAll(TABLAS_APILABLES).forEach(tabla => {
    // Los PDF y los informes que se abren en el visor son documentos para
    // imprimir en hoja carta, no pantallas: ahí una tabla apilada estaría
    // fuera de lugar y además se llevaría el formato del papel.
    if (tabla.closest('.visor-doc')) return;
    const filaEncabezado = tabla.querySelector('thead tr');
    if (!filaEncabezado) return;
    const rotulos = Array.from(filaEncabezado.children).map(th => th.textContent.trim());
    tabla.classList.add('tabla-apilada');
    tabla.querySelectorAll('tbody tr').forEach(fila => {
      const celdas = Array.from(fila.children);
      // Una fila con una celda que abarca varias columnas no es una fila de
      // datos: es un total o un "no hay nada registrado". Sus celdas no
      // corresponden a ningún encabezado, así que van todas sin rótulo.
      if (celdas.some(c => c.colSpan > 1)) return;
      celdas.forEach((celda, i) => {
        if (celda.hasAttribute('data-rotulo')) return;
        if (rotulos[i]) celda.setAttribute('data-rotulo', rotulos[i]);
      });
    });
  });
}

/** Vigila lo que se dibuja en la página para rotular cada tabla nueva.
 *  Solo mira si se agregaron o quitaron elementos (childList), no los
 *  atributos, de modo que poner los rótulos no vuelve a despertarlo. */
function _vigilarTablasParaCelular() {
  let pendiente = false;
  new MutationObserver(() => {
    if (pendiente) return;
    pendiente = true;
    requestAnimationFrame(() => { pendiente = false; _rotularCeldasDeTablas(); });
  }).observe(document.body, { childList: true, subtree: true });
  _rotularCeldasDeTablas();
}

/* ══════════════════════════════════════════════
   UN TOQUE, UNA VEZ

   Los botones que escriben esperan a la red ANTES de escribir: verificar el
   stock, asegurar que la hoja tenga sus columnas, avisar de un horómetro
   raro. En los datos de la planta eso son segundos, y en esos segundos la
   pantalla no cambia. El operario cree que no pasó nada y vuelve a tocar.

   El segundo toque entra mientras el primero sigue en camino, encuentra el
   mismo estado de antes y hace el trabajo otra vez. Al cerrar una orden eso
   descuenta el inventario DOS VECES —la orden todavía no figura como
   cerrada cuando entra el segundo toque, así que la comprobación de "ya
   estaba cerrada" no lo detiene—, y al guardar un reporte deja dos filas
   del mismo equipo a la misma hora, que después salen como dos puntos en
   las gráficas y como un cumplimiento inflado.

   En vez de repetir la misma guarda dentro de cada función —son veinte, y
   la siguiente que se agregue nacería sin ella—, se envuelven todas aquí.
   Mientras una siga en camino, otra llamada a esa misma función no hace
   nada. No se toca lo que cada una hace: solo se le pone la puerta.
══════════════════════════════════════════════ */

// Solo las que ESCRIBEN. Las que únicamente leen y vuelven a pintar
// (variablesGraficar, pmRenderRegistroHoras, hvdSeleccionarEquipo) se dejan
// libres: repetirlas no daña nada y bloquearlas sí estorbaría.
const FUNCIONES_DE_UN_SOLO_TOQUE = [
  'guardarOrden', 'guardarEdicion', 'guardarCierre', 'marcarRealizada',
  'guardarEntregaTurno', 'guardarNovedad', 'guardarObservacionOperario',
  'agregarObservacionEquipo', 'invRegistrarProveedor', 'pmGuardarActividades',
  'guardarReporteCompresor', 'guardarReporteSecador', 'guardarReporteDrycooler',
  'guardarReporteDecorado', 'guardarReporteEmergencia', 'guardarReportePresionDrycooler', 'guardarReporteMaquinasFormacion',
  'eliminarFotoOrden', 'eliminarFotoCronograma',
  'eliminarFechaRacha', 'registrarNovedadRacha',
  'invRegistrarProducto', 'invRegistrarServicio', 'registrarInventarioEquipo',
  'hvdGuardarSpecs', 'pmGuardarHoraBase', 'eliminarOrdenCompleta', 'invRegistrarDescuentosPendientes',
  'proyGuardarAvances', 'proyNuevoProyecto', 'proyNuevoAlcance', 'proyNuevoPago',
  'proyBorrarAlcance', 'proyBorrarPago', 'proyBorrarAvance',
  'agregarRecargaExtintor', 'eliminarRecargaExtintor',
  'empRegistrarMantenimientosImportados', 'empDeshacerCargaMantenimientos', 'empEliminarMantenimiento',
  'empCrearOrdenDeHallazgo',
];

const DOBLE_TOQUE_MAX_MS = 5 * 60 * 1000;
function _protegerContraDobleToque(nombres) {
  nombres.forEach(nombre => {
    const original = window[nombre];
    if (typeof original !== 'function') {
      // Si alguien renombra una función y olvida esta lista, que se note en
      // la consola en vez de dejar el botón desprotegido en silencio.
      console.warn('Doble toque: no existe la función ' + nombre);
      return;
    }
    let enVuelo = false, desde = 0;
    window[nombre] = function (...args) {
      if (enVuelo) {
        // Se dice, para que no parezca que la app se trabó. Y si lleva más de
        // DOBLE_TOQUE_MAX_MS (algo que nunca respondió, aunque las peticiones
        // ya tienen tope de tiempo), se deja intentar otra vez.
        if (Date.now() - desde < DOBLE_TOQUE_MAX_MS) {
          aviso('Todavía se está procesando lo anterior: espera la respuesta.', 'info', { guardar: false });
          return;
        }
      }
      enVuelo = true; desde = Date.now();
      let resultado;
      try {
        resultado = original.apply(this, args);
      } catch (e) {
        enVuelo = false;
        throw e;
      }
      // Las que son async devuelven una promesa: la puerta se abre cuando
      // termine, salga bien o mal. Las que no, ya terminaron.
      if (resultado && typeof resultado.then === 'function') {
        return resultado.then(
          valor => { enVuelo = false; return valor; },
          error => { enVuelo = false; throw error; }
        );
      }
      enVuelo = false;
      return resultado;
    };
  });
}

/* ══════════════════════════════════════════════
   INICIALIZACIÓN
══════════════════════════════════════════════ */
window.addEventListener('load', async () => {
  // Antes de cualquier otra cosa, y aunque todavía no se haya entrado:
  // las tablas se dibujan después del login y todas tienen que quedar
  // rotuladas para poder apilarse en el celular.
  _vigilarTablasParaCelular();

  // Aquí, y no antes: al dispararse "load" ya se ejecutaron todos los
  // bloques <script>, así que todas las funciones a proteger existen.
  _protegerContraDobleToque(FUNCIONES_DE_UN_SOLO_TOQUE);
  // Lo que se va escribiendo en los reportes se guarda en el celular hasta
  // que se guarda el reporte (utilidades.js).
  _instalarBorradores();

  // La dirección con la que se abrió (enlace directo): queda guardada si
  // antes hay que entrar o escribir la clave de la sede. La pantalla de
  // arranque es Inicio, el primer paso del historial.
  const rutaPedida = _rutaPedidaAlAbrir();
  _rutaNavegar('inicio', { reemplazar: true });

  // Verificar sesión guardada (login por Documento + PIN — ver
  // loginConDocumentoPinClick()). El token en sí no viene de un OAuth
  // propio del operario: lo entrega el Apps Script tras validar su
  // documento+PIN, pero de ahí en adelante se usa exactamente igual que
  // cualquier token de Google.
  // La franja de "sin conexión" se activa antes del login: es útil incluso
  // en la pantalla de acceso y no depende de haber entrado a una sede.
  _iniciarAvisoOffline();
  _aplicarTemaGuardado(); // pinta el ícono del botón de tema según lo guardado
  _mostrarAvisoPendiente();

  try {
    const savedUser  = sessionStorage.getItem('gUser');
    const savedToken = sessionStorage.getItem('gToken');
    if (savedUser && savedToken) {
      currentUser = JSON.parse(savedUser);
      googleAccessToken = savedToken; // ahora es el pase de sesión del proxy
      usuarioRol = _rolValido(sessionStorage.getItem('gRol'));
    }
  } catch (_) { /* almacenamiento bloqueado: se muestra el login */ }
  _aplicarRolUI(); // oculta acciones de admin si el usuario es operario

  if (!googleAccessToken) {
    mostrarLoginOverlay();
    _ocultarPantallaCarga();
    return;
  }
  // Se abrió la app con el pase ya vencido (12 horas desde que se entró):
  // antes arrancaba igual y la primera vez que se guardaba algo salía la
  // ventana de sesión vencida, con el reporte ya escrito. Se pide el PIN
  // de una vez; lo que quedó a medias en un reporte vuelve con su borrador.
  if (_paseVencido(googleAccessToken)) {
    googleAccessToken = null;
    try { sessionStorage.removeItem('gToken'); } catch (_) { /* almacenamiento bloqueado: no había copia */ }
    mostrarLoginOverlay();
    const docEl = document.getElementById('loginDocumento');
    const errEl = document.getElementById('loginError');
    if (docEl && currentUser && currentUser.email) docEl.value = currentUser.email;
    if (errEl) errEl.textContent = 'Tu sesión de 12 horas terminó: escribe tu PIN para seguir.';
    _ocultarPantallaCarga();
    return;
  }
  if (_paseDebeCambiarPin(googleAccessToken)) {
    mostrarLoginOverlay();
    _ocultarPantallaCarga();
    _crearPinNuevo('');
    return;
  }

  // Sesión activa — iniciar app
  initSignaturePad();
  initDefaultRows();
  inicializarCampoEquipo();

  allOrdenes = cargarLocal();
  actualizarContadorTab && actualizarContadorTab();
  mostrarIndicadorStorage(false);

  document.getElementById('userName').textContent     = currentUser.name;
  document.getElementById('userInitials').textContent = currentUser.initials;
  document.getElementById('f_solicitadaPor').value    = currentUser.name;
  renderSaludoInicio();
  _ocultarPantallaCarga(); // lo que falta (órdenes de Sheets) llega con sus propios avisos de carga

  // Solo precarga datos de Sheets si ya estás autenticado en una sede esta sesión
  // (evita traer datos de la operación sin haber puesto la contraseña primero).
  if (operacionAutenticada) {
    document.body.classList.add('autenticado'); // habilita la barra inferior móvil
    _ajustarAccesosDeLaSede();
    cargarOrdenes().then(() => {
      renderPendientes();
      renderKpisInicio(); // resumen de un vistazo en Inicio
      // Un enlace directo manda; si no hay, volver a la última pestaña usada.
      if (rutaPedida) { _usarRutaPendiente(); _irARuta(rutaPedida, { empujar: true }); }
      else _irAPanelInicialRecordado();
      // Si quedaron órdenes sin subir de una sesión anterior sin internet, reintenta ahora.
      intentarSincronizarPendientes();
      // Revisa los planes de mantenimiento de esta sede y genera las
      // órdenes que ya toquen — no bloquea el resto de la app mientras
      // corre, y cualquier falla queda solo en consola.
      // Apagado a pedido del cliente (2026-07-29): el Plan de Mantenimiento
      // y sus checklists todavía no están bien definidos, así que por ahora
      // no se debe generar ninguna orden automática — pon esta constante en
      // true cuando el plan ya esté listo para generarlas de nuevo.
      if (GENERAR_ORDENES_PLANES_MANTENIMIENTO) {
        verificarPlanesMantenimientoYGenerar().catch(e => console.warn('Planes de mantenimiento:', e.message));
      }
      // Solo en la sede con informes por horas (Zipaquirá): en las demás,
      // esta revisión y el catálogo de variables del bot creaban pestañas
      // que esa sede no usa y costaban una lectura en cada arranque.
      if (GENERAR_ORDENES_INFORMES_POR_HORAS && _pmGeneraOrdenesAutomaticas(operacionActual)) {
        // Las hojas que van a leer los tres informes se traen de una vez:
        // asi la revision completa cuesta 1 lectura en vez de 5.
        _precargarHojasEnCache(
          [SH.horasEquipos, SH.informeTrimestralEstado, SH.informeSemestralEstado, SH.informeAnualEstado, SH.informeActividades, SH.camposReportes],
          { [SH.horasEquipos]: HORAS_EQUIPOS_COLS,
            [SH.informeTrimestralEstado]: INFORME_TRIMESTRAL_ESTADO_COLS,
            [SH.informeSemestralEstado]: INFORME_SEMESTRAL_ESTADO_COLS,
            [SH.informeAnualEstado]: INFORME_ANUAL_ESTADO_COLS,
            [SH.informeActividades]: INFORME_ACTIVIDADES_COLS,
            [SH.camposReportes]: CAMPOS_REPORTES_COLS }
        ).finally(async () => {
          // El catálogo de variables para el bot viaja en ese mismo
          // batchGet, así que comprobar si quedó viejo no cuesta ninguna
          // lectura. Solo escribe cuando de verdad cambió un formulario.
          publicarCatalogoVariablesSiCambio()
            .catch(e => console.warn('Catálogo de variables:', e.message));

          // Si ninguna hora ni hora base cambió desde la última revisión
          // completa, no hay nada que generar y las tres revisiones se
          // saltan enteras — son unas 18 peticiones a Sheets contra una
          // cuota que toda la planta comparte. Comprobarlo no cuesta
          // ninguna petición: sale de la caché recién precargada.
          const { revisar, huella } = await _revisionInformesPendiente();
          if (!revisar) return;
          // Se espera a que terminen las tres para volver a pintar Pendientes:
          // antes se lanzaban sin esperar y la lista ya estaba dibujada cuando
          // llegaban las ordenes nuevas, asi que no aparecian hasta la
          // siguiente recarga y parecia que la generacion no funcionaba.
          //
          // Van EN SERIE compartiendo un set de equipos ya atendidos: si al
          // registrar las horas se cruzan varias marcas de golpe, cada equipo
          // recibe una sola orden —la de la marca MÁS RECIENTE en horas, la
          // que toca "ahora"— en vez de una por cada frecuencia. Cuál gana no
          // depende del orden en que corran (lo decide la marca más reciente,
          // ver _verificarInformePeriodicoYGenerar), el set es solo una
          // salvaguarda extra contra dobles.
          const equiposYaConOrden = new Set();
          const res = [];
          res.push(await verificarInformeAnualYGenerar(equiposYaConOrden).catch(e => { console.warn('Informe Cada Anual:', e.message); return null; }));
          res.push(await verificarInformeSemestralYGenerar(equiposYaConOrden).catch(e => { console.warn('Informe Cada Semestral:', e.message); return null; }));
          res.push(await verificarInformeTrimestralYGenerar(equiposYaConOrden).catch(e => { console.warn('Informe Cada Trimestral:', e.message); return null; }));
          const creadas = res.reduce((n, x) => n + ((x && x.creadas) || 0), 0);
          if (creadas) {
            renderPendientes();
            actualizarContadorTab && actualizarContadorTab();
          }
          _recordarRevisionInformes(huella, res);
        });
      }
    });
    actualizarBadgeNotificaciones();
  }
});

/* ══════════════════════════════════════════════
   NAVEGACIÓN
══════════════════════════════════════════════ */

const PANELES_DE_DATOS = ['nueva', 'pendientes', 'realizadas', 'lista', 'dashboard', 'novedades', 'historico', 'cronograma', 'empalme', 'configuracion', 'mejoras'];

/** Desliza la barrita naranja de abajo del menú superior hasta la pestaña
 *  activa (o la esconde si no hay ninguna, como en la pantalla de Inicio). */
function actualizarIndicadorNavTab() {
  const ind = document.getElementById('navTabIndicator');
  if (!ind) return;
  const activo = document.querySelector('.nav-tab.active');
  if (!activo) { ind.style.width = '0'; return; }
  ind.style.width = activo.offsetWidth + 'px';
  ind.style.transform = `translateX(${activo.offsetLeft}px)`;
}
window.addEventListener('resize', actualizarIndicadorNavTab);

/* ── Rutas: botón "atrás" y enlaces directos (auditoría N-01 y N-02) ──
   Cada pantalla tiene su dirección con #: #/pendientes,
   #/cronograma/compresores, #/orden/OT-2026-001. Abrir una pantalla la suma
   al historial del navegador, así el botón o el gesto "atrás" del celular
   vuelve a la anterior en vez de cerrar la app. Si hay una ventana abierta
   (o el menú del celular), "atrás" la cierra primero. Cambiar de subpestaña
   cambia la dirección sin sumar un paso (atrás no recorre pestaña por
   pestaña). Abrir la app con una dirección lleva a esa pantalla, también
   después de iniciar sesión y escribir la clave de la sede. */
let _rutaActual = '';
let _rutaPorHistorial = false;

function _rutaDeHash(hash = location.hash) {
  const r = String(hash || '').replace(/^#\/?/, '');
  try { return decodeURIComponent(r); } catch (_) { return r; }
}
function _hashDeRuta(ruta) { return '#/' + String(ruta).split('/').map(encodeURIComponent).join('/'); }

/** Pone la dirección de la pantalla que se abre: un paso nuevo en el
 *  historial, o el mismo paso si se llegó con "atrás" o se pide reemplazar.
 *  Volver a abrir el panel en el que ya se está no suma pasos. El paso que
 *  se da desde una portada queda marcado (desdePortada), y la marca sigue
 *  al cambiar de una pestaña a otra (ver _rutaPortada, en portada.js). */
function _rutaNavegar(ruta, { reemplazar = false, desdePortada = false } = {}) {
  if (!ruta || ruta === _rutaActual) return;
  if (!ruta.includes('/') && _rutaActual.split('/')[0] === ruta && !reemplazar) return;
  _rutaActual = ruta;
  try {
    if (reemplazar || _rutaPorHistorial || !location.hash) {
      const marcado = !!history.state?.desdePortada && ruta.includes('/') && String(history.state.ruta).split('/')[0] === ruta.split('/')[0];
      history.replaceState({ ruta, desdePortada: marcado }, '', _hashDeRuta(ruta));
    } else history.pushState({ ruta, desdePortada }, '', _hashDeRuta(ruta));
  } catch (_) { /* el navegador no deja cambiar la dirección (archivo local): se sigue sin ruta */ }
}
/** La subpestaña va en la dirección del panel en el que se está. */
function _rutaSubpestana(panel, sub) {
  if (sub && _rutaActual.split('/')[0] === panel) _rutaNavegar(panel + '/' + sub, { reemplazar: true });
}

/** Lleva a la pantalla de una dirección. Con "atrás" no suma pasos al
 *  historial; al abrir la app con un enlace, sí (para poder volver a Inicio). */
function _irARuta(ruta, { empujar = false } = {}) {
  const [camino, consulta] = String(ruta || '').split('?');
  const [panel, sub] = camino.split('/');
  _rutaPorHistorial = !empujar;
  try {
    if (panel === 'nueva' && consulta) _abrirOrdenDesdeEnlace(new URLSearchParams(consulta));
    // De una pestaña a su portada: no se vuelve a abrir la pantalla, para no
    // perder lo que se dejó a medias en ella.
    else if (!sub && panel !== 'cronograma' && PORTADAS[panel] && document.querySelector(`#panel-${panel}.active.con-portada`)) irAPortada(panel);
    else if (panel === 'orden' && sub) {
      if (allOrdenes.some(o => o.NumeroOrden === sub || String(o.id) === sub)) verDetalle(sub);
      else { aviso('La orden ' + sub + ' no está en esta sede o todavía no ha cargado.', 'info'); showPanel('lista'); }
    } else if (panel === 'inventario') { abrirInventario(operacionActual); if (sub) invMostrarSubTab(sub); }
    else if (panel === 'planmantenimiento') { abrirPlanMantenimiento(operacionActual); if (sub) pmMostrarSubTab(sub); }
    else if (panel === 'variables') abrirVariables(sub || undefined);
    else if (panel === 'proyectos') { abrirProyectos(); if (sub) proyMostrarSubTab(sub); }
    else if (panel && panel !== 'detalle' && document.getElementById('panel-' + panel)) {
      showPanel(panel);
      if (sub && panel === 'cronograma') cronMostrarSubTab(sub);
      if (sub && panel === 'empalme') empMostrarSubTab(sub);
      if (sub && panel === 'configuracion') cfgMostrarSubTab(sub);
    } else showPanel('inicio');
  } finally { _rutaPorHistorial = false; }
}

/** El enlace del correo de nivel de aceite (avisos-aceite-apps-script.gs):
 *  #/nueva?sede=peru&equipo=CB3&aceite=Medio bajo&lectura=RC-0012&fecha=…
 *  abre "Nueva orden" con el equipo, la descripción y la tarea de llenado de
 *  aceite ya escritos, para revisarla y guardarla. Prioridad Alta si el nivel
 *  quedó en "Bajo". Es solo para admin, como "Nueva orden", y de su sede.
 *  El de las alertas de Configuración (avisos-lecturas-apps-script.gs) trae
 *  en cambio aviso, descripcion, detalle y prioridad (ver _llenarOrdenDeAviso). */
async function _abrirOrdenDesdeEnlace(params) {
  const sede = params.get('sede') || '';
  if (sede && sede !== operacionActual) {
    aviso(`Este enlace es de ${OPERACIONES[sede]?.nombre || sede}. Entra a esa operación y vuelve a abrirlo.`, 'info');
    showPanel('inicio');
    return;
  }
  await showPanel('nueva');
  if (!document.getElementById('panel-nueva')?.classList.contains('active')) return; // operario o sin sede
  const equipo = (params.get('equipo') || '').trim();
  const nivel = (params.get('aceite') || '').trim();
  const lectura = (params.get('lectura') || '').trim();
  const fecha = (params.get('fecha') || '').trim();
  const sel = document.getElementById('f_equipo');
  if (sel && equipo) {
    if (![...sel.options].some(o => o.value === equipo)) aviso(`El equipo ${equipo} no está en la lista de esta operación: elígelo a mano.`, 'info');
    else { sel.value = equipo; sel.dispatchEvent(new Event('change')); }
  }
  if (!nivel && params.get('aviso')) { _llenarOrdenDeAviso(params, equipo, lectura, fecha); return; }
  document.getElementById('f_descripcion').value = 'Llenado de aceite' + (equipo ? ' — ' + equipo : '');
  document.getElementById('f_tipo').value = 'Preventivo';
  document.getElementById('f_prioridad').value = /^bajo$/i.test(nivel) ? 'Alta' : 'Media';
  const obs = document.getElementById('f_observaciones');
  if (obs && nivel) obs.value = `Nivel de aceite en "${nivel}"` + (lectura ? ` en la lectura ${lectura}` : '') + (fecha ? ` del ${fmtFecha(fecha)}` : '') + '.';
  // La tarea: si ya hay una de llenado de aceite (otro enlace abierto antes
  // sin guardar), se cambia a este equipo en vez de sumar otra.
  const tareas = document.getElementById('tbody_tareas');
  if (tareas) {
    let celda = [...tareas.querySelectorAll('tr > td:first-child input[type="text"]')].find(i => /^llenado de aceite/i.test(i.value));
    if (!celda) { addRow('tbody_tareas', 'tarea'); celda = tareas.lastElementChild.querySelector('input[type="text"]'); }
    celda.value = 'Llenado de aceite' + (equipo ? ' de ' + equipo : '');
  }
  aviso('La orden de llenado de aceite quedó lista para revisar y guardar.', 'info');
}

/** Nueva orden desde el correo de una alerta: la descripción, la prioridad,
 *  lo que marcó la lectura en observaciones y una tarea para revisarlo. */
function _llenarOrdenDeAviso(params, equipo, lectura, fecha) {
  const limpio = (v, n) => String(v || '').replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, n);
  const aviso_ = limpio(params.get('aviso'), 60);
  const descripcion = limpio(params.get('descripcion'), 200) || (aviso_ + (equipo ? ' — ' + equipo : ''));
  const detalle = limpio(params.get('detalle'), 200);
  const prioridad = params.get('prioridad');
  document.getElementById('f_descripcion').value = descripcion;
  document.getElementById('f_tipo').value = 'Correctivo';
  if (['Media', 'Alta', 'Urgente', 'Baja'].includes(prioridad)) document.getElementById('f_prioridad').value = prioridad;
  const obs = document.getElementById('f_observaciones');
  if (obs) obs.value = `Alerta "${aviso_}"` + (detalle ? `: ${detalle}` : '') + (lectura ? ` en la lectura ${lectura}` : '') + (fecha ? ` del ${fmtFecha(fecha)}` : '') + '.';
  const tareas = document.getElementById('tbody_tareas');
  if (tareas) {
    const vacia = [...tareas.querySelectorAll('tr > td:first-child input[type="text"]')].find(i => !i.value.trim());
    let celda = vacia;
    if (!celda) { addRow('tbody_tareas', 'tarea'); celda = tareas.lastElementChild.querySelector('input[type="text"]'); }
    celda.value = 'Revisar ' + (detalle || aviso_) + (equipo ? ' en ' + equipo : '');
  }
  aviso('La orden de la alerta quedó lista para revisar y guardar.', 'info');
}

/** La ventana de la app que está encima de todo (fija y a pantalla
 *  completa), si hay una. La entrada, la de sesión vencida y la pantalla de
 *  carga no se cierran con "atrás". */
const _NO_SE_CIERRAN_CON_ATRAS = ['loginOverlay', 'pantallaCarga', 'modalSesionExpirada', 'fondoSidebarMovil'];
function _ventanaAbierta() {
  const abiertas = [...document.body.children].filter(el => {
    if (_NO_SE_CIERRAN_CON_ATRAS.includes(el.id)) return false;
    const cs = getComputedStyle(el);
    if (cs.position !== 'fixed' || cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width >= innerWidth * 0.9 && r.height >= innerHeight * 0.9;
  });
  return abiertas[abiertas.length - 1] || null;
}
/** Cierra la ventana de encima (como Escape, o con su Cancelar / Cerrar /
 *  ✕, para que quien la abrió se entere) o el menú del celular. */
function _cerrarVentanaOMenu() {
  const v = _ventanaAbierta();
  if (v) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
    if (v.isConnected && getComputedStyle(v).display !== 'none') _cerrarVentanaDe(v);
    return true;
  }
  const menu = document.getElementById('sidebarOperaciones');
  if (menu && menu.classList.contains('abierto')) { toggleSidebarMovil(false); return true; }
  return false;
}

window.addEventListener('popstate', () => {
  if (document.getElementById('loginOverlay')) return; // en la entrada no hay a dónde volver
  if (_cerrarVentanaOMenu()) {
    // "Atrás" se usó para cerrar: la pantalla sigue siendo la misma.
    if (_rutaActual) { try { history.pushState({ ruta: _rutaActual }, '', _hashDeRuta(_rutaActual)); } catch (_) { /* el navegador no deja cambiar la dirección (archivo local): se sigue sin ruta */ } }
    return;
  }
  const destino = _rutaDeHash() || 'inicio';
  if (destino === _rutaActual) return;
  _irARuta(destino);
});

/** La dirección con la que se abrió la app (o la que quedó pendiente
 *  mientras se iniciaba sesión o se escribía la clave de la sede). */
function _rutaPedidaAlAbrir() {
  let ruta = _rutaDeHash();
  try {
    if (!ruta || ruta === 'inicio') ruta = sessionStorage.getItem('rutaPendiente') || '';
    if (ruta && ruta !== 'inicio') sessionStorage.setItem('rutaPendiente', ruta);
  } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  return ruta === 'inicio' ? '' : ruta;
}
function _usarRutaPendiente() {
  try { sessionStorage.removeItem('rutaPendiente'); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
}

async function showPanel(name) {
  // Sin importar qué sede quedó guardada de antes, hay que volver a entrar
  // con contraseña cada vez que se abre el sistema (sessionStorage, no localStorage).
  if (PANELES_DE_DATOS.includes(name) && !operacionAutenticada) {
    alert('🔒 Primero selecciona e ingresa la contraseña de una operación en el panel izquierdo.');
    showPanel('inicio');
    return;
  }

  // Nueva orden y Dashboard: solo administradores (los operarios ni ven las
  // pestañas; esto cubre cualquier otra forma de llegar).
  if (!_puedeVerPanel(name)) {
    alert('Esta sección es solo para administradores.');
    return;
  }
  // Configuración: admin y editores (el proxy no deja escribir a nadie más).
  if (name === 'configuracion' && !puedeConfigurar()) {
    alert('Esta sección es para administradores y editores.');
    return;
  }
  if (name === 'empalme' && !_empalmeDisponible(operacionActual)) {
    alert('El empalme de entrega solo está abierto para las sedes que se están recibiendo.');
    return;
  }

  _rutaNavegar(name);
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  document.getElementById('panel-' + name).classList.add('active');
  if (name === 'inicio') _mapaCuandoSeVea();
  const tabs = { nueva:0, pendientes:1, realizadas:2, lista:3, dashboard:4, novedades:5, historico:6, cronograma:7, inicio:-1 };
  const t = document.querySelectorAll('.nav-tab')[tabs[name]];
  if (t) t.classList.add('active');
  actualizarIndicadorNavTab();

  // Recordar la última pestaña abierta (de la barra superior) para volver a
  // ella la próxima vez que se entre a la app. No se guarda "inicio".
  if (name !== 'inicio' && (name in tabs)) {
    try { localStorage.setItem('ultimoPanel', name); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  }
  _actualizarBottomNav(name);

  if (name === 'inicio')       renderKpisInicio();
  if (name === 'nueva')        inicializarCampoEquipo();
  if (name === 'pendientes')   _mostrarOrdenesCacheFirst(renderPendientes);
  if (name === 'realizadas')   _mostrarOrdenesCacheFirst(renderRealizadas);
  if (name === 'lista')        _mostrarOrdenesCacheFirst(filtrarOrdenes);
  if (name === 'dashboard')    cargarDashboard();
  if (name === 'novedades')    inicializarPanelNovedades();
  if (name === 'historico')    inicializarPanelHistorico();
  if (name === 'cronograma')   inicializarPanelCronograma();
  if (name === 'empalme')      inicializarPanelEmpalme();
  if (name === 'configuracion') inicializarPanelConfiguracion();
  if (name === 'mejoras')      inicializarPanelMejoras();
  if (typeof renderSidebarOperaciones === 'function') renderSidebarOperaciones();
}

/** Caché-primero para las pestañas de órdenes: pinta al instante lo que ya
 *  está en memoria (allOrdenes viene de localStorage/última carga) y solo
 *  vuelve a leer Sheets si los datos no están frescos (> FRESCURA_ORDENES_MS)
 *  o si aún no hay nada. El refresco ocurre por detrás y re-pinta al terminar,
 *  sin bloquear el cambio de pestaña. */
function _mostrarOrdenesCacheFirst(render) {
  const hayDatos = allOrdenes.length > 0;
  if (hayDatos) render(); // instantáneo desde memoria
  const fresco = hayDatos && (Date.now() - _ultimaCargaOrdenesMs) < FRESCURA_ORDENES_MS;
  if (fresco) return; // no releer: los datos están recientes
  cargarOrdenes().then(render); // refresco en segundo plano
}

/** Al abrir la app (ya autenticado), lleva a la última pestaña que se estaba
 *  usando. Pendientes es caso especial: ya se cargó y renderizó en el
 *  arranque, así que solo se hace visible sin volver a leer Sheets. Para las
 *  demás se usa showPanel, que las carga/inicializa. Si no hay una guardada
 *  (o es inválida), se queda en "inicio" como siempre. */
function _irAPanelInicialRecordado() {
  let ultimo = null;
  try { ultimo = localStorage.getItem('ultimoPanel'); } catch (_) { /* navegador sin almacenamiento: no hay nada que leer */ }
  if (!ultimo || ultimo === 'inicio' || !document.getElementById('panel-' + ultimo)) return;
  if (PANELES_SOLO_ADMIN.includes(ultimo) && !esAdmin()) return; // un operario no vuelve a una sección de admin
  if (ultimo === 'pendientes') {
    _rutaNavegar('pendientes');
    document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
    document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
    document.getElementById('panel-pendientes').classList.add('active');
    const t = document.querySelectorAll('.nav-tab')[1];
    if (t) t.classList.add('active');
    actualizarIndicadorNavTab();
    _actualizarBottomNav('pendientes');
    return;
  }
  showPanel(ultimo);
}

/** Resalta el botón de la barra inferior (móvil) según el panel activo. Sus
 *  botones apuntan a paneles principales; cronograma también resalta cuando
 *  se está en cualquiera de sus sub-secciones (reportes). */
function _actualizarBottomNav(name) {
  const nav = document.getElementById('bottomNav');
  if (!nav) return;
  nav.querySelectorAll('button').forEach(b => {
    b.classList.toggle('activo', b.getAttribute('data-panel') === name);
  });
}

/* ══════════════════════════════════════════════
   KPIs DE INICIO (resumen operativo de un vistazo)
   Cuatro tarjetas con lo que más importa a diario: órdenes pendientes,
   urgentes sin cerrar, realizadas este mes y novedades del mes. Se calculan
   con los datos ya cargados en memoria (allOrdenes / allNovedades) y cada
   tarjeta lleva a su sección. Se llama al mostrar Inicio y tras cargar datos.
══════════════════════════════════════════════ */
/** "Buenos días, Ana" según la hora, con la fecha y una línea sobre las
 *  órdenes pendientes de la sede. Antes de entrar a una sede, invita a
 *  elegir una. */
function renderSaludoInicio() {
  const cont = document.getElementById('saludoInicio');
  if (!cont) return;
  const nombre = (googleAccessToken && currentUser && currentUser.name) ? String(currentUser.name).trim().split(/\s+/)[0] : '';
  if (!nombre) { cont.style.display = 'none'; return; }
  const primerNombre = nombre.charAt(0).toUpperCase() + nombre.slice(1).toLowerCase();
  const ahora = new Date();
  const h = ahora.getHours();
  const saludo = h >= 5 && h < 12 ? 'Buenos días' : h >= 12 && h < 19 ? 'Buenas tardes' : 'Buenas noches';
  const fecha = ahora.toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' });

  let linea;
  if (!operacionAutenticada) {
    linea = 'Elige una operación en el menú para empezar.';
  } else {
    const sede = OPERACIONES[operacionActual]?.nombre || '';
    const ordenes = Array.isArray(allOrdenes) ? allOrdenes : [];
    const pendientes = ordenes.filter(o => ['Pendiente', 'Aprobada', 'En ejecución', 'Borrador'].includes(o.Estado));
    const urgentes = pendientes.filter(o => o.Prioridad === 'Urgente').length;
    linea = !pendientes.length
      ? `Todo al día: no hay órdenes pendientes en ${sede}.`
      : `Hay ${pendientes.length} ${pendientes.length === 1 ? 'orden pendiente' : 'órdenes pendientes'} en ${sede}`
        + (urgentes ? `, ${urgentes} ${urgentes === 1 ? 'urgente' : 'urgentes'}.` : '.');
  }
  cont.innerHTML = `<div><h1>${esc(saludo)}, ${esc(primerNombre)}</h1><p>${esc(linea)}</p></div>
    <div class="saludo-fecha">${esc(fecha)}</div>`;
  cont.style.display = '';
}

/** Quita la pantalla de carga. El logo y el saludo se quedan a la vista un
 *  segundo completo, contado desde que terminan de aparecer (antes el logo
 *  salía volando cuando el saludo apenas acababa de asomarse).
 *  Si se entra a la app, el logo no desaparece: el fondo se desvanece y el
 *  mismo logo vuela, encogiéndose, hasta el del encabezado, que aparece justo
 *  cuando llega (no hay corte entre la carga y la app). Si lo que sigue es la
 *  pantalla de ingreso, si el encabezado no se ve o si el teléfono pide
 *  reducir el movimiento, solo se desvanece. */
const CARGA_VISTA_MS = 1000;   // el tiempo que se queda completa
const CARGA_ENTRADA_TOPE_MS = 3000; // si el saludo no termina de aparecer (pestaña en segundo plano), no se espera más
const CARGA_VUELO_MS = 700;
function _ocultarPantallaCarga() {
  const p = document.getElementById('pantallaCarga');
  if (!p || p.classList.contains('oculta') || p.classList.contains('saliendo')) return;
  const sinMovimiento = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const falta = () => {
    const completa = window._pantallaCargaCompleta, pintada = Date.now() - (window._pantallaCargaDesde || 0);
    if (completa) return CARGA_VISTA_MS - (Date.now() - completa);
    if (!sinMovimiento && pintada < CARGA_ENTRADA_TOPE_MS) return 50; // todavía está apareciendo
    return CARGA_VISTA_MS - pintada;
  };
  const salir = () => {
    const ms = falta();
    if (ms > 0) { setTimeout(salir, ms); return; }
    const desvanecer = () => { p.classList.add('oculta'); setTimeout(() => p.remove(), 400); };
    const logo = p.querySelector('.carga-logo');
    const destino = document.querySelector('.app-header .header-logo-img');
    const r0 = logo && logo.getBoundingClientRect();
    const r1 = destino && destino.getBoundingClientRect();
    if (!r0 || !r1 || !r0.width || !r1.width || document.getElementById('loginOverlay')
      || typeof logo.animate !== 'function' || sinMovimiento) {
      desvanecer();
      return;
    }
    const dx = (r1.left + r1.width / 2) - (r0.left + r0.width / 2);
    const dy = (r1.top + r1.height / 2) - (r0.top + r0.height / 2);
    const k = r1.width / r0.width;
    let listo = false;
    const terminar = () => {
      if (listo) return;
      listo = true;
      destino.style.visibility = '';
      p.remove();
    };
    destino.style.visibility = 'hidden'; // el del encabezado aparece cuando el otro llega
    logo.style.animation = 'none';
    p.classList.add('saliendo');
    try {
      p.querySelectorAll('.carga-halo, .carga-saludo').forEach(el => el.animate(
        [{ opacity: getComputedStyle(el).opacity }, { opacity: 0 }], { duration: 250, easing: 'ease-out', fill: 'forwards' }));
      logo.animate([{ transform: 'none' }, { transform: `translate(${dx}px, ${dy}px) scale(${k})` }],
        { duration: CARGA_VUELO_MS, easing: 'cubic-bezier(.65, 0, .25, 1)', fill: 'forwards' })
        .finished.then(terminar, terminar);
    } catch (_) { terminar(); }
    setTimeout(terminar, CARGA_VUELO_MS + 300); // por si la animación no avisa (pestaña en segundo plano)
  };
  salir();
}

function renderKpisInicio() {
  renderSaludoInicio();
  const cont = document.getElementById('kpisInicio');
  if (!cont) return;
  // Sin operación autenticada no hay datos que resumir: se oculta.
  if (!operacionAutenticada) { cont.style.display = 'none'; return; }

  const ordenes   = Array.isArray(allOrdenes)   ? allOrdenes   : [];
  const novedades = Array.isArray(allNovedades) ? allNovedades : [];

  const estadosPend = ['Pendiente', 'Aprobada', 'En ejecución', 'Borrador'];
  const pendientes  = ordenes.filter(o => estadosPend.includes(o.Estado));
  const urgentes    = pendientes.filter(o => o.Prioridad === 'Urgente');

  const ahora = new Date();
  const mesAct = ahora.getFullYear() + '-' + String(ahora.getMonth() + 1).padStart(2, '0');
  const _mes = f => (f || '').slice(0, 7) === mesAct;
  const realizadasMes = ordenes.filter(o =>
    ['Cerrada', 'Realizada'].includes(o.Estado) && _mes(o.FechaCierre || o.FechaFin));
  const novedadesMes  = novedades.filter(n => _mes(n.FechaEvento));

  const svg = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">' + d + '</svg>';
  const iReloj   = svg('<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>');
  const iAlerta  = svg('<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>');
  const iCheck   = svg('<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>');
  const iNota    = svg('<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"></path>');

  const tarjeta = (num, label, icono, onclick, alerta) =>
    `<button class="kpi-card${alerta ? ' kpi-alerta' : ''}" data-onclick="${onclick}">
       <div class="kpi-top">${icono}<span class="kpi-label">${label}</span></div>
       <div class="kpi-num">${num}</div>
     </button>`;

  cont.innerHTML =
    tarjeta(pendientes.length, 'Órdenes pendientes', iReloj, "showPanel('pendientes')") +
    tarjeta(urgentes.length, 'Urgentes sin cerrar', iAlerta, "showPanel('pendientes')", urgentes.length > 0) +
    tarjeta(realizadasMes.length, 'Realizadas este mes', iCheck, "showPanel('realizadas')") +
    tarjeta(novedadesMes.length, 'Novedades del mes', iNota, "showPanel('novedades')");
  cont.style.display = 'grid';
  renderAccesosInicio(pendientes.length);
}

/** Accesos directos de Inicio: "Reporte de esta hora" dice qué ventana de
 *  reporte del turno está corriendo (o la próxima) y "Mis pendientes",
 *  cuántas órdenes hay. El texto de la ventana se refresca cada minuto
 *  mientras se está en Inicio. */
let _accesosInicioReloj = null;
function renderAccesosInicio(pendientes) {
  const cont = document.getElementById('accesosInicio');
  if (!cont) return;
  if (!operacionAutenticada) { cont.style.display = 'none'; return; }
  const elP = document.getElementById('accesoPendientes');
  if (elP) elP.textContent = !pendientes ? 'Todo al día' : pendientes === 1 ? '1 orden por ejecutar' : pendientes + ' órdenes por ejecutar';
  const pintarVentana = () => {
    if (_empalmeDisponible(operacionActual)) return; // ese acceso lleva al empalme (_ajustarAccesosDeLaSede)
    const elR = document.getElementById('accesoReporte');
    if (elR) elR.textContent = _textoVentanaReporteAhora();
  };
  pintarVentana();
  cont.style.display = '';
  if (!_accesosInicioReloj) {
    _accesosInicioReloj = setInterval(() => {
      if (!document.hidden && document.getElementById('panel-inicio')?.classList.contains('active')) pintarVentana();
    }, 60000);
  }
}

/** "Turno 2 · ventana 14:00 – 15:00" si hay una ventana de reporte abierta,
 *  o la próxima del turno; sin cronograma, un texto general. */
function _textoVentanaReporteAhora() {
  let ctx = null;
  try { ctx = _contextoCronogramaAhora(operacionActual, CRONOGRAMA_POR_SEDE[operacionActual]); } catch (e) { _reportarError('ventana del cronograma', e); }
  if (!ctx) return 'Actividades del turno y reportes de equipos';
  return `${ctx.turno.nombre} · ${_textoVentanaTurno(ctx)}`;
}
function _textoVentanaTurno(ctx) {
  const horas = (ctx.turno.checkpoints || []).map(c => c.hora).filter(Boolean);
  const abierta = horas.find(h => _estadoVentanaReporte(h) === 'abierta');
  if (abierta) return `ventana ${abierta} – ${_horaMasUna(abierta)}`;
  const proxima = horas.find(h => _estadoVentanaReporte(h) === 'antes');
  if (proxima) return `próxima ventana ${proxima}`;
  return 'actividades del turno';
}

/** Una sede que se está recibiendo (Zipaquirá 2) no tiene cronograma: en
 *  Reportes no hay nada que hacer y su trabajo del día es el empalme. Ahí
 *  el acceso principal de Inicio y el botón "Reportes" de la barra de abajo
 *  del celular llevan al empalme. Se llama una vez al entrar a la sede. */
function _ajustarAccesosDeLaSede() {
  if (!_empalmeDisponible(operacionActual)) return;
  const icono = SIDEBAR_SECCIONES_OPERACION.find(s => s.key === 'empalme').icon;
  const boton = document.querySelector('#bottomNav button[data-panel="cronograma"]');
  if (boton) {
    boton.setAttribute('data-panel', 'empalme');
    boton.setAttribute('data-onclick', "showPanel('empalme')");
    boton.title = 'Empalme de entrega';
    boton.querySelector('svg').innerHTML = icono;
    boton.querySelector('span').textContent = 'Empalme';
  }
  const acceso = document.getElementById('accesoReporteBtn');
  if (acceso) {
    acceso.setAttribute('data-onclick', "showPanel('empalme')");
    acceso.querySelector('.acceso-icono svg').innerHTML = icono;
    acceso.querySelector('.acceso-titulo').textContent = 'Empalme de entrega';
    document.getElementById('accesoReporte').textContent = 'Recepción de equipos, hallazgos y repuestos';
  }
}

/* ══════════════════════════════════════════════
   AVISO DE SIN CONEXIÓN
   Muestra una franja fija cuando el dispositivo pierde internet, para que el
   operario sepa que sigue trabajando offline (los cambios se guardan solos y
   se sincronizan al volver la señal, como ya hace el sistema).
══════════════════════════════════════════════ */
function _actualizarAvisoOffline() {
  const aviso = document.getElementById('avisoOffline');
  if (!aviso) return;
  const sinRed = (typeof navigator !== 'undefined' && 'onLine' in navigator) ? !navigator.onLine : false;
  aviso.classList.toggle('visible', sinRed);
  document.body.classList.toggle('offline', sinRed);
}
function _iniciarAvisoOffline() {
  window.addEventListener('online', _actualizarAvisoOffline);
  window.addEventListener('offline', _actualizarAvisoOffline);
  _actualizarAvisoOffline();
}

/* ══════════════════════════════════════════════
   MODO OSCURO
   Alterna entre claro y oscuro poniendo data-theme en <html>. Sin una
   elección guardada, sigue al teléfono o al computador (auditoría de
   accesibilidad C1: antes abría siempre en claro, y en el turno de noche,
   con el teléfono en oscuro, deslumbraba), también si este cambia con la
   app abierta. Elegir con el botón el contrario del teléfono se recuerda
   (localStorage); volver al del teléfono deja de nuevo el automático. El
   tema ya se aplica antes de pintar con un script en <head> para que no
   haya destello.
══════════════════════════════════════════════ */
function _temaActual() {
  return document.documentElement.getAttribute('data-theme') === 'dark' ? 'dark' : 'light';
}
const _MEDIA_OSCURO = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
/** El tema del teléfono o del computador. */
function _temaDelEquipo() { return _MEDIA_OSCURO && _MEDIA_OSCURO.matches ? 'dark' : 'light'; }
/** El tema elegido con el botón ('dark' o 'light'), o '' si va el del equipo. */
function _temaElegido() {
  let t = '';
  try { t = localStorage.getItem('tema') || ''; } catch (_) { /* navegador sin almacenamiento: va el del equipo */ }
  return t === 'dark' || t === 'light' ? t : '';
}
/** Pone el tema y deja al día lo que se pinta según él (ícono, barra del
 *  navegador, mapa y gráficas). */
function _ponerTema(tema) {
  document.documentElement.setAttribute('data-theme', tema);
  _iconoTema(tema);
  if (_mapaOperacionInstancia) { try { renderMapaOperacion(); } catch (e) { _reportarError('mapa al cambiar el tema', e); } }
  _coloresGraficas();
  // Las gráficas de Proyectos llevan los colores de su paleta: se redibujan.
  const subProy = document.querySelector('#panel-proyectos.active .proy-subpanel.active');
  if (subProy) { try { proyMostrarSubTab(subProy.id.replace('proySub-', '')); } catch (e) { _reportarError('Proyectos al cambiar el tema', e); } }
}
// El teléfono pasa a oscuro (o a claro) con la app abierta: si no se eligió
// otro con el botón, la app lo sigue.
if (_MEDIA_OSCURO && _MEDIA_OSCURO.addEventListener) {
  _MEDIA_OSCURO.addEventListener('change', () => { if (!_temaElegido()) _ponerTema(_temaDelEquipo()); });
}
function _iconoTema(tema) {
  // La barra del navegador (o de la app instalada) toma el color del
  // encabezado: antes quedaba blanca también en modo oscuro.
  const barra = document.querySelector('meta[name="theme-color"]');
  if (barra) barra.setAttribute('content', tema === 'dark' ? '#1b212a' : '#ffffff');
  const btn = document.getElementById('btnTema');
  if (!btn) return;
  // En claro se ofrece pasar a oscuro (luna); en oscuro, pasar a claro (sol).
  if (tema === 'dark') {
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg><span style="font-size:11px;font-weight:700">Claro</span>';
  } else {
    btn.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg><span style="font-size:11px;font-weight:700">Oscuro</span>';
  }
}
function alternarTema() {
  const nuevo = _temaActual() === 'dark' ? 'light' : 'dark';
  // El mismo del equipo = automático (se borra la elección); el contrario se recuerda.
  try {
    if (nuevo === _temaDelEquipo()) localStorage.removeItem('tema');
    else localStorage.setItem('tema', nuevo);
  } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  _ponerTema(nuevo);
}
/* Gráficas con nombre (auditoría V-04): cada gráfica dice qué muestra y
   sus datos principales a quien usa lector de pantalla, en vez de ser un
   dibujo mudo. Va como complemento de Chart.js, así vale para todas. */
function _tituloDeGrafica(chart) {
  const t = chart.options?.plugins?.title;
  if (t && t.display !== false && t.text) return Array.isArray(t.text) ? t.text.join(' ') : String(t.text);
  const c = chart.canvas;
  const cab = c.closest('.card')?.querySelector('.card-head') || c.closest('section, .proy-sec')?.querySelector('h2, h3');
  return (cab?.textContent || '').replace(/\s+/g, ' ').trim();
}
function _resumenDeGrafica(chart) {
  const d = chart.data || {};
  const etiquetas = (d.labels || []).map(String);
  const sets = (d.datasets || []).filter(s => !s.hidden);
  const num = v => (v && typeof v === 'object' ? (v.y ?? v.r ?? '') : v);
  const fmt = v => { const n = Number(num(v)); return isFinite(n) ? n.toLocaleString('es-CO', { maximumFractionDigits: 2 }) : String(num(v) ?? ''); };
  if (['pie', 'doughnut', 'polarArea'].includes(chart.config.type) && sets[0]) {
    return etiquetas.map((e, i) => e + ': ' + fmt(sets[0].data[i])).join(', ');
  }
  return sets.slice(0, 4).map(s => {
    const datos = s.data || [];
    const ultimo = datos.length ? fmt(datos[datos.length - 1]) : '';
    return (s.label || 'Serie') + ': ' + datos.length + ' dato(s)' + (ultimo !== '' ? ', el último ' + ultimo + (etiquetas.length ? ' (' + etiquetas[etiquetas.length - 1] + ')' : '') : '');
  }).join('. ') + (sets.length > 4 ? '. Y ' + (sets.length - 4) + ' serie(s) más.' : '');
}
const _COMPLEMENTO_GRAFICA_ACCESIBLE = {
  id: 'graficaAccesible',
  afterUpdate(chart) {
    try {
      const c = chart.canvas;
      if (!c) return;
      const titulo = _tituloDeGrafica(chart);
      const texto = ((titulo ? 'Gráfica: ' + titulo + '. ' : 'Gráfica. ') + _resumenDeGrafica(chart)).slice(0, 400);
      c.setAttribute('role', 'img');
      c.setAttribute('aria-label', texto);
    } catch (_) { /* el nombre nunca debe impedir que se dibuje la gráfica */ }
  },
};

/* ── Chart.js bajo demanda (auditoría R-02) ──
   La librería de gráficas (vendor/chart-4.4.0.umd.js, unos 200 KB) ya no
   se baja ni se interpreta al abrir la app: se pide la primera vez que una
   pantalla va a dibujar una gráfica (Dashboard, Novedades, Variables,
   Proyectos, Dashboard de Reportes, consumo del inventario). Queda en el
   caché del service worker, así que también hay gráficas sin señal. */
let _cargaGraficas = null;      // la promesa mientras baja (o ya resuelta)
let _graficasFallaron = false;  // no se pudo bajar: se muestra el aviso de siempre
/** Pide Chart.js si todavía no está. La promesa da true si quedó lista y
 *  false si no se pudo bajar (nunca falla). */
function _cargarGraficas() {
  if (typeof Chart !== 'undefined') return Promise.resolve(true);
  if (!_cargaGraficas) {
    _cargaGraficas = new Promise(listo => {
      const s = document.createElement('script');
      s.src = 'vendor/chart-4.4.0.umd.js';
      s.onload = () => { _graficasFallaron = false; _coloresGraficas(); listo(true); };
      s.onerror = () => { s.remove(); _graficasFallaron = true; listo(false); };
      document.head.appendChild(s);
    });
  }
  return _cargaGraficas;
}
// Si no se pudo bajar por falta de señal, al volver la señal se intenta otra vez.
window.addEventListener('online', () => {
  if (typeof Chart === 'undefined' && _graficasFallaron) { _cargaGraficas = null; _graficasFallaron = false; }
});
/** Para las vistas que dibujan sin esperar: ¿ya está Chart.js? Si no, lo
 *  pide y, cuando llega (o no se pudo), llama a redibujar para que la vista
 *  quede con su gráfica (o con el aviso de que no cargó). */
function _graficasListas(redibujar) {
  if (typeof Chart !== 'undefined') return true;
  if (!_graficasFallaron) _cargarGraficas().then(() => redibujar());
  return false;
}

/** Letra y líneas de las gráficas (Chart.js) según el tema. Con las de
 *  fábrica (gris #666 y líneas negras al 10 %) las etiquetas apenas se leían
 *  en modo oscuro. Las gráficas ya dibujadas se actualizan. */
function _coloresGraficas() {
  if (typeof Chart === 'undefined') return;
  try { if (!Chart.registry.plugins.get('graficaAccesible')) Chart.register(_COMPLEMENTO_GRAFICA_ACCESIBLE); } catch (_) { /* Chart.js viejo: sin nombre */ }
  Chart.defaults.color = getComputedStyle(document.documentElement).getPropertyValue('--text2').trim() || '#666';
  Chart.defaults.borderColor = _temaActual() === 'dark' ? 'rgba(255,255,255,.1)' : 'rgba(0,0,0,.1)';
  Object.values(Chart.instances || {}).forEach(g => { try { g.update('none'); } catch (_) { /* la gráfica ya no está en pantalla */ } });
}
function _aplicarTemaGuardado() {
  const tema = _temaElegido() || _temaDelEquipo();
  document.documentElement.setAttribute('data-theme', tema);
  _iconoTema(tema);
}

/** "Saltar al contenido" (auditoría de accesibilidad A4): lleva el foco al
 *  título de la pantalla abierta, o a la región principal si no tiene, sin
 *  pasar por el encabezado ni el menú. */
function _saltarAlContenido() {
  const principal = document.getElementById('contenido');
  if (!principal) return;
  const titulo = principal.querySelector('.panel.active h1');
  const destino = titulo || principal;
  if (titulo && !titulo.hasAttribute('tabindex')) titulo.setAttribute('tabindex', '-1');
  destino.focus();
  destino.scrollIntoView({ block: 'start' });
}

/* ── Buscador global (auditoría N-04): órdenes, novedades, equipos,
   productos del inventario y reportes técnicos desde un solo campo, en
   cualquier pantalla. Busca en lo que ya está cargado; al abrirse trae en
   segundo plano el stock de la sede y los reportes recientes que falten (los
   mismos que trae la pantalla de Reportes), y vuelve a buscar cuando
   llegan. ── */
let _buscarProductos = [];
function abrirBuscadorGlobal() {
  const ov = document.getElementById('overlayBuscar');
  if (!ov) return;
  ov.classList.add('abierto');
  const inp = document.getElementById('buscarInput');
  if (inp) { inp.value = ''; setTimeout(() => inp.focus(), 30); }
  document.getElementById('buscarResultados').innerHTML = '<div class="texto-cargando holgado">Escribe al menos 2 letras…</div>';
  _precargarParaBuscar();
}

/** Lo que el buscador necesita y quizá no se ha cargado: el stock de la
 *  sede y los reportes técnicos recientes. Si algo falla, se busca con lo
 *  que haya. */
function _precargarParaBuscar() {
  if (!googleAccessToken || !operacionAutenticada) return;
  const sede = operacionActual;
  const otraVez = () => {
    const inp = document.getElementById('buscarInput');
    if (inp && inp.value && document.getElementById('overlayBuscar')?.classList.contains('abierto')) _ejecutarBusquedaGlobal(inp.value);
  };
  _stockInventarioParaPantalla(sede)
    .then(stock => { if (sede === operacionActual) { _buscarProductos = stock || []; otraVez(); } })
    .catch(e => _reportarError('buscador: stock', e));
  _reportesTecnicosDe(sede).pestanas.forEach(clave => {
    const def = REPORTES_TECNICOS_DEF[clave];
    if (!def || _reportesCubiertosDesde[def.hoja()] !== undefined || def.lista().length) return; // ya están
    _cargarReportesTecnicos(def.prefijo, def.hoja())
      .then(filas => { if (sede === operacionActual && !def.lista().length) { def.poner(filas); otraVez(); } })
      .catch(e => _reportarError('buscador: ' + def.titulo, e));
  });
}
function cerrarBuscadorGlobal() {
  document.getElementById('overlayBuscar')?.classList.remove('abierto');
}

/** Normaliza para buscar sin importar mayúsculas ni tildes ("presion"
 *  encuentra "presión"). */
function _normBuscar(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

function _ejecutarBusquedaGlobal(qRaw) {
  const q = _normBuscar(qRaw).trim();
  const cont = document.getElementById('buscarResultados');
  if (!cont) return;
  if (q.length < 2) { cont.innerHTML = '<div class="texto-cargando holgado">Escribe al menos 2 letras…</div>'; return; }

  const res = [];
  const listaOrdenes = (typeof allOrdenes !== 'undefined' && Array.isArray(allOrdenes)) ? allOrdenes : [];
  const listaNovedades = (typeof allNovedades !== 'undefined' && Array.isArray(allNovedades)) ? allNovedades : [];
  listaOrdenes.forEach(o => {
    const hay = _normBuscar([o.NumeroOrden, o.Title, o.Equipo].filter(Boolean).join(' '));
    if (hay.includes(q)) res.push({ tipo: 'orden', chip: 'Orden', valor: o.NumeroOrden || o.id, titulo: (o.NumeroOrden || '') + ' · ' + (o.Title || ''), sub: (o.Equipo || '') + (o.Estado ? ' — ' + o.Estado : '') });
  });
  listaNovedades.forEach(n => {
    const hay = _normBuscar([n.Codigo, n.Titulo].filter(Boolean).join(' '));
    if (hay.includes(q)) res.push({ tipo: 'novedad', chip: 'Novedad', valor: n.Codigo || '', titulo: (n.Codigo || '') + (n.Titulo ? ' · ' + n.Titulo : ''), sub: n.FechaEvento || '' });
  });
  (typeof _listaEquiposPlanaSede === 'function' ? _listaEquiposPlanaSede() : []).forEach(e => {
    if (_normBuscar(e).includes(q)) res.push({ tipo: 'equipo', chip: 'Equipo', valor: e, titulo: e, sub: 'Hoja de vida' });
  });
  // Productos del inventario de la sede (por código Siesa o nombre).
  _buscarProductos.forEach(p => {
    if (!_normBuscar(p.codigo + ' ' + p.nombre).includes(q)) return;
    res.push({ tipo: 'producto', chip: 'Producto', valor: p.codigo, titulo: p.codigo + ' · ' + p.nombre,
      sub: 'Stock: ' + Number(p.cantidad).toLocaleString('es-CO') + ' ' + (p.unidad || '') + (p.ubicacion ? ' — ' + p.ubicacion : '') });
  });
  // Reportes técnicos de la sede (por código, equipo, técnico o fecha).
  _reportesTecnicosDe(operacionActual).pestanas.forEach(clave => {
    const def = REPORTES_TECNICOS_DEF[clave];
    if (!def) return;
    def.lista().forEach(r => {
      if (!r || !r.Codigo || r.Estado === 'Eliminada') return;
      const equipo = def.equipo ? r[def.equipo] : '';
      if (!_normBuscar([r.Codigo, equipo, r.Tecnico, r.Fecha].filter(Boolean).join(' ')).includes(q)) return;
      res.push({ tipo: 'reporte', chip: 'Reporte', valor: def.prefijo + '|' + r.Codigo,
        titulo: r.Codigo + (equipo ? ' · ' + equipo : ''), sub: def.titulo + (r.Fecha ? ' — ' + fmtFecha(r.Fecha) : '') + (r.Tecnico ? ' — ' + r.Tecnico : '') });
    });
  });

  if (!res.length) { cont.innerHTML = html`<div class="texto-cargando holgado">Sin resultados para "${qRaw}".</div>`; return; }
  const top = res.slice(0, 40);
  cont.innerHTML = html`${top.map(r => html`
    <button class="buscar-item" data-tipo="${r.tipo}" data-valor="${String(r.valor)}" data-onclick="_clicResultadoBusqueda(this.dataset.tipo, this.dataset.valor)">
      <span class="buscar-chip">${r.chip}</span>
      <span style="min-width:0"><span style="font-weight:600;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${r.titulo}</span>${r.sub ? html`<span class="nota-tenue">${r.sub}</span>` : ''}</span>
    </button>`)}${res.length > top.length ? html`<div style="padding:10px 14px;color:var(--text3);font-size:12px">Mostrando ${top.length} de ${res.length}. Escribe más para afinar.</div>` : ''}`;
}

function _clicResultadoBusqueda(tipo, valor) {
  cerrarBuscadorGlobal();
  if (tipo === 'orden') { verDetalle(valor); return; }
  if (tipo === 'novedad') {
    showPanel('novedades');
    setTimeout(() => { const el = document.getElementById('novBuscar'); if (el) { el.value = valor; filtrarNovedadesUI(); } }, 120);
    return;
  }
  if (tipo === 'equipo') {
    showPanel('historico');
    setTimeout(() => {
      const s = document.getElementById('histSelectorVista');
      if (s) { s.value = 'hvd'; histCambiarVista(); }
      if (typeof hvdSeleccionarEquipo === 'function') hvdSeleccionarEquipo(valor);
    }, 150);
    return;
  }
  if (tipo === 'producto') {
    abrirInventario(operacionActual);
    invMostrarSubTab('stock');
    const inp = document.getElementById('invStockBuscar');
    if (inp) { inp.value = valor; if (_invStockCacheTabla.length) invFiltrarStock(); } // si el stock aún carga, el filtro se aplica al llegar
    return;
  }
  if (tipo === 'reporte') {
    const i = valor.indexOf('|');
    _accionReporteTecnico(valor.slice(0, i), 'ver', valor.slice(i + 1));
  }
}

/** Placeholders de carga (skeletons) — dan sensación de rapidez mientras
 *  llegan los datos, en vez de una pantalla en blanco o un "Cargando…". */
function _htmlSkeletonOrdenes(n) {
  let h = '<div style="padding:12px 0" aria-hidden="true">';
  for (let i = 0; i < (n || 4); i++) {
    h += `<div class="skel-card">
      <div class="skel skel-linea" style="width:42%;height:15px"></div>
      <div class="skel skel-linea" style="width:78%"></div>
      <div class="skel skel-linea" style="width:60%"></div>
    </div>`;
  }
  return h + '</div>';
}
function _htmlSkeletonTabla(filas, cols) {
  let h = '<div style="padding:12px 14px" aria-hidden="true">';
  for (let i = 0; i < (filas || 6); i++) {
    h += '<div style="display:flex;gap:10px;margin-bottom:10px">';
    for (let j = 0; j < (cols || 4); j++) h += `<div class="skel skel-linea" style="flex:1;height:14px"></div>`;
    h += '</div>';
  }
  return h + '</div>';
}

/* ══════════════════════════════════════════════
   RENDERIZADO INCREMENTAL (rendimiento en listas largas)
   En vez de pintar de golpe cientos de tarjetas/filas —lo que traba el
   celular—, se pintan por lotes: un primer bloque de inmediato y el resto
   a medida que el operario se acerca al final con el scroll. Así la lista
   aparece al instante aunque tenga años de historia. Cada contenedor
   recuerda su "observador" para cancelarlo al re-renderizar.
══════════════════════════════════════════════ */
const _INCR_LOTE = 30;
const _incrObservers = new WeakMap();

/**
 * @param {HTMLElement} contenedor  Elemento donde van los items (div o <tbody>).
 * @param {Array} items             Datos ya filtrados/ordenados.
 * @param {(item, i:number)=>string} htmlDeItem  Devuelve el HTML de un item.
 * @param {{lote?:number, tag?:string, cols?:number}} opts
 *        tag: 'div' (por defecto) o 'tr' cuando el contenedor es un <tbody>.
 *        cols: nº de columnas (colspan) para el botón "mostrar más" en tablas.
 */
function _montarListaIncremental(contenedor, items, htmlDeItem, opts) {
  opts = opts || {};
  const lote = opts.lote || _INCR_LOTE;
  const tag  = opts.tag || 'div';
  const cols = opts.cols || 1;

  // Cancela cualquier observador de un render anterior en este contenedor.
  const prev = _incrObservers.get(contenedor);
  if (prev && prev.io) { try { prev.io.disconnect(); } catch (_) { /* ya estaba desconectado */ } }
  _incrObservers.delete(contenedor);

  contenedor.innerHTML = '';
  let idx = 0;

  // Botón/fila "mostrar más": sirve de disparador de scroll y de respaldo
  // manual si el observador no está disponible.
  const btn = document.createElement(tag);
  btn.className = 'incr-mas';
  function textoBtn() {
    const restan = items.length - idx;
    const n = Math.min(lote, restan);
    const etiqueta = '▾ Mostrar ' + n + ' más (' + restan + ' restantes)';
    if (tag === 'tr') {
      btn.innerHTML = '<td colspan="' + cols + '" style="text-align:center;padding:14px;cursor:pointer;color:var(--brand);font-weight:600">' + etiqueta + '</td>';
    } else {
      btn.style.cssText = 'text-align:center;padding:12px;margin:8px 0;cursor:pointer;color:var(--brand);font-weight:600;border:1px dashed var(--border);border-radius:12px';
      btn.textContent = etiqueta;
    }
  }

  function pintarLote() {
    if (idx >= items.length) return;
    const fin = Math.min(idx + lote, items.length);
    let buf = '';
    for (let k = idx; k < fin; k++) buf += htmlDeItem(items[k], k);
    btn.insertAdjacentHTML('beforebegin', buf);
    idx = fin;
    if (idx >= items.length) {
      if (io) { try { io.disconnect(); } catch (_) { /* ya estaba desconectado */ } }
      _incrObservers.delete(contenedor);
      btn.remove();
    } else {
      textoBtn();
    }
  }

  // Sigue pintando lotes mientras el botón siga cerca de la ventana visible
  // (p. ej. en pantallas grandes que muestran varios lotes de una vez).
  function rellenarSiVisible() {
    if (idx >= items.length) return;
    const r = btn.getBoundingClientRect();
    const vh = window.innerHeight || document.documentElement.clientHeight || 0;
    if (r.top < vh + 400) {
      pintarLote();
      if (idx < items.length) requestAnimationFrame(rellenarSiVisible);
    }
  }

  contenedor.appendChild(btn);
  textoBtn();
  btn.addEventListener('click', () => { pintarLote(); rellenarSiVisible(); });

  let io = null;
  if ('IntersectionObserver' in window) {
    io = new IntersectionObserver((entradas) => {
      if (entradas.some(e => e.isIntersecting)) rellenarSiVisible();
    }, { rootMargin: '400px 0px' });
    io.observe(btn);
  }
  _incrObservers.set(contenedor, { io, btn });

  pintarLote();        // primer lote inmediato
  rellenarSiVisible(); // completa si caben más en pantalla
}

/** Vuelve a cargar el panel que está activo (lo usa el "deslizar para
 *  actualizar"). Reutiliza showPanel, que ya recarga cada sección. */
function refrescarPanelActual() {
  const activo = document.querySelector('.panel.active');
  if (!activo) return;
  const name = activo.id.replace('panel-', '');
  _ultimaCargaOrdenesMs = 0; // forzar relectura de Sheets aunque esté "fresco"
  if (name === 'inicio') { if (operacionAutenticada) cargarOrdenes().then(renderPendientes); return; }
  // Dentro de un reporte se actualiza ese reporte, sin volver a la portada.
  if (name === 'cronograma' && !_enPortada('cronograma')) { inicializarPanelCronograma(activo.querySelector('.inv-subtab.active')?.dataset.crontab); return; }
  if (name === 'configuracion' && !_enPortada('configuracion')) { inicializarPanelConfiguracion(_cfgSubActual); return; }
  showPanel(name);
}

/** Deslizar hacia abajo desde el tope para actualizar (solo táctil/móvil).
 *  Solo se activa cuando la página está en el tope y se arrastra hacia abajo,
 *  para no interferir con el desplazamiento normal. */
(function initPullToRefresh() {
  if (!('ontouchstart' in window)) return;
  const UMBRAL = 70, MAX = 90;
  let startY = 0, pulling = false, dist = 0, ind = null;
  const scroller = () => document.scrollingElement || document.documentElement;
  function getInd() {
    if (!ind) {
      ind = document.createElement('div');
      ind.id = 'ptrIndicador';
      ind.innerHTML = '<span id="ptrTxt">↓ Desliza para actualizar</span>';
      document.body.appendChild(ind);
    }
    return ind;
  }
  document.addEventListener('touchstart', e => {
    if (e.touches.length === 1 && scroller().scrollTop <= 0) { startY = e.touches[0].clientY; pulling = true; dist = 0; }
    else pulling = false;
  }, { passive: true });
  document.addEventListener('touchmove', e => {
    if (!pulling) return;
    dist = e.touches[0].clientY - startY;
    if (dist <= 0 || scroller().scrollTop > 0) { pulling = false; getInd().style.height = '0'; return; }
    e.preventDefault();
    getInd().style.height = Math.min(MAX, dist * 0.5) + 'px';
    document.getElementById('ptrTxt').textContent = dist >= UMBRAL ? '↑ Suelta para actualizar' : '↓ Desliza para actualizar';
  }, { passive: false });
  document.addEventListener('touchend', () => {
    if (!pulling) return;
    const activar = dist >= UMBRAL;
    if (activar) {
      getInd().style.height = '38px';
      document.getElementById('ptrTxt').textContent = 'Actualizando…';
      try { refrescarPanelActual(); } catch (e) { _reportarError('deslizar para actualizar', e); }
      setTimeout(() => { getInd().style.height = '0'; }, 800);
    } else {
      getInd().style.height = '0';
    }
    pulling = false; dist = 0;
  }, { passive: true });
})();
