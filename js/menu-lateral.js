// Menú lateral, cambio de sede y clave de la sede.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/** Pone el botón ☰ en modo "girado" (sidebar oculto) o normal (visible),
 *  con su propia animación de rotación (ver CSS #btnMenuMovil.girado). */
function actualizarIconoMenuSidebar(sidebarVisible) {
  const btn = document.getElementById('btnMenuMovil');
  if (!btn) return;
  btn.classList.toggle('girado', !sidebarVisible);
  btn.title = sidebarVisible ? 'Ocultar el menú' : 'Mostrar el menú';
}

/** Un solo botón (☰ del header) con dos comportamientos según el ancho:
 *  - Celular/tablet (≤900px): abre/cierra la bandeja deslizante de siempre,
 *    con fondo oscuro detrás.
 *  - Escritorio (>900px): el sidebar es fijo, así que aquí simplemente lo
 *    guarda/oculta (colapsa) o lo vuelve a mostrar, y recuerda esa elección
 *    entre sesiones en localStorage para no tener que repetirla cada vez. */
function toggleSidebarMovil(forzar) {
  const sidebar = document.getElementById('sidebarOperaciones');
  const fondo   = document.getElementById('fondoSidebarMovil');
  if (!sidebar || !fondo) return;

  if (window.innerWidth <= 900) {
    const abrir = (typeof forzar === 'boolean') ? forzar : !sidebar.classList.contains('abierto');
    sidebar.classList.toggle('abierto', abrir);
    fondo.classList.toggle('abierto', abrir);
    actualizarIconoMenuSidebar(abrir);
  } else {
    const colapsar = (typeof forzar === 'boolean') ? !forzar : !document.body.classList.contains('sidebar-colapsado');
    document.body.classList.toggle('sidebar-colapsado', colapsar);
    try { localStorage.setItem('sidebarColapsado', colapsar ? '1' : '0'); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
    actualizarIconoMenuSidebar(!colapsar);
  }
}
// Al elegir cualquier opción dentro de la bandeja (sede, inventario, tab),
// se cierra sola — mejor experiencia que tener que cerrarla a mano.
// (el contenido se re-genera con innerHTML, pero el contenedor de afuera
// nunca cambia, así que este listener puesto una sola vez sigue funcionando).
document.getElementById('sidebarOperaciones')?.addEventListener('click', (e) => {
  // Desplegar o recoger un grupo no es elegir una opción: el menú sigue
  // abierto (el renglón ya se redibujó, pero sigue sabiendo de qué grupo era).
  if (e.target.closest && e.target.closest('[data-grupo]')) return;
  if (window.innerWidth <= 640) toggleSidebarMovil(false);
});

/** El menú se vuelve a dibujar entero: si el foco del teclado estaba en una
 *  opción, vuelve a esa misma (auditoría de accesibilidad A1). */
function _menuDevolverFoco(sidebar, enfocada) {
  if (!enfocada) return;
  [...sidebar.querySelectorAll('[data-onclick]')].find(el => el.getAttribute('data-onclick') === enfocada)?.focus();
}

/** Qué sedes se ven en el menú: todas mientras se elige una (o al tocar
 *  "Cambiar de sede"); si no, solo la sede activa. */
function _sidebarClavesVisibles(grupo) {
  if (sidebarGrupoExpandido[grupo] || !operacionAutenticada) return Object.keys(OPERACIONES);
  return [operacionActual];
}

/** Todo lo que se abre desde el menú. tono: el color de su recuadro (los de
 *  la portada, ver app.css). */
const SIDEBAR_SECCIONES_OPERACION = [
  { key: 'nueva',       label: 'Nueva Orden',          tono: 'verde', icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line>' },
  { key: 'pendientes',  label: 'Pendientes',           tono: 'azul', icon: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>' },
  { key: 'realizadas',  label: 'Realizadas',           tono: 'turquesa', icon: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>' },
  { key: 'lista',       label: 'Todas las Órdenes',    tono: 'marino', icon: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1" ry="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="15" y2="16"></line>' },
  { key: 'dashboard',   label: 'Dashboard',            tono: 'indigo', icon: '<line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line>' },
  { key: 'novedades',   label: 'Novedades',            tono: 'ambar', icon: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"></path>' },
  { key: 'historico',   label: 'Histórico por Equipo', tono: 'violeta', icon: '<polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>' },
  { key: 'cronograma',  label: 'Reportes',           tono: 'marino', icon: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M9 16l2 2 4-4"></path>' },
  // Todos: las ideas del equipo para el sistema (mejoras.js).
  { key: 'mejoras',     label: 'Ideas y mejoras',      tono: 'ambar', icon: '<path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M12 2a7 7 0 0 0-4 12.74V17h8v-2.26A7 7 0 0 0 12 2z"></path>' },
  // Admin y editores: formatos de lectura armados en la app (configuracion.js).
  { key: 'configuracion', label: 'Configuración',      tono: 'gris', icon: '<circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path>' },
  // Solo en las sedes que se están recibiendo (EMPALME_SEDES).
  { key: 'empalme',     label: 'Empalme de entrega',   tono: 'turquesa', icon: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect><path d="M9 14l2 2 4-4"></path>' },
  // Estas se abren con su propia función.
  { key: 'variables',   label: 'Variables',            tono: 'azul', abrir: () => 'abrirVariables()', icon: '<line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line>' },
  { key: 'inventario',  label: 'Inventario',           tono: 'naranja', abrir: () => `abrirInventario('${operacionActual}')`, icon: '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>' },
  { key: 'planmantenimiento', label: 'Plan de Mantenimiento', tono: 'verde', abrir: () => `abrirPlanMantenimiento('${operacionActual}')`, icon: '<rect x="8" y="2" width="8" height="4" rx="1"></rect><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><path d="M12 11v6"></path><path d="M9 14h6"></path>' },
  { key: 'proyectos',   label: 'Proyectos',            tono: 'magenta', abrir: () => 'abrirProyectos()', icon: '<path d="M2 20h20"></path><path d="M5 20V9l5-4 5 4v11"></path><path d="M15 20v-6h4v6"></path><line x1="9" y1="12" x2="11" y2="12"></line><line x1="9" y1="16" x2="11" y2="16"></line>' },
];

/** Cómo van agrupadas. En el celular cada grupo es un mosaico, como la
 *  portada de Reportes; en el computador, una lista. */
const MENU_GRUPOS = [
  { titulo: 'Órdenes', claves: ['nueva', 'pendientes', 'realizadas', 'lista', 'historico', 'dashboard'] },
  { titulo: 'Operación', claves: ['cronograma', 'empalme', 'novedades', 'variables', 'inventario', 'planmantenimiento'] },
  { titulo: 'Más', claves: ['configuracion', 'mejoras', 'proyectos'] },
];

/** Lo que se usa poco: va plegado al final. */
const MENU_HERRAMIENTAS = [
  { abrir: 'repararHoja()', label: 'Reparar hoja', admin: true,
    icon: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path>' },
  { abrir: 'abrirEquiposEmpresas()', label: 'Equipos de las empresas', admin: true, si: () => SEDES_CON_EMPRESAS.includes(operacionActual),
    icon: '<rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="3" y1="10" x2="21" y2="10"></line><line x1="9" y1="10" x2="9" y2="20"></line>' },
  { abrir: 'abrirCapacidadHojas()', label: 'Capacidad de las hojas', admin: true,
    icon: '<ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path>' },
  { abrir: 'revisarScriptsFotos()', label: 'Scripts de fotos', admin: true,
    icon: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle>' },
  { abrir: 'limpiarCacheLocal()', label: 'Limpiar caché',
    icon: '<polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path>' },
];

function _menuSvg(trazos) {
  return html.crudo(`<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${trazos}</svg>`);
}
const _MENU_CANDADO = '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>';

/** ¿Esta persona ve esa opción en la sede activa? Las de la sede necesitan
 *  haber entrado a ella; Proyectos no es de ninguna. */
function _menuSeVe(s) {
  if (s.key === 'proyectos') return esAdmin();
  // El menú de arriba esconde "Nueva Orden" y "Dashboard" al operario con la
  // clase solo-admin; este se arma aparte y aplica la misma regla.
  return operacionAutenticada && _puedeVerPanel(s.key)
    && (s.key !== 'empalme' || _empalmeDisponible(operacionActual))
    && (s.key !== 'configuracion' || puedeConfigurar())
    && (s.key !== 'variables' || _sedeConReportesTecnicos(operacionActual));
}

/** Una opción: su recuadro de color con el dibujo, su nombre y, en
 *  Configuración e Ideas, cuántas cosas esperan al admin. */
function _menuOpcion(s) {
  const activo = document.getElementById('panel-' + s.key)?.classList.contains('active');
  const accion = s.abrir ? s.abrir() : `showPanel('${s.key}')`;
  const pendientes = !esAdmin() ? 0
    : s.key === 'configuracion' ? _cfgPendientes(operacionActual).length
    : s.key === 'mejoras' ? _mejorasNuevas(operacionActual) : 0;
  return html`<button type="button" class="menu-opcion${s.key === 'proyectos' ? ' solo-admin' : ''}" data-tono="${s.tono}" data-onclick="${accion}"${activo ? html` aria-current="page"` : ''}>
      <span class="menu-icono">${_menuSvg(s.icon)}</span><span class="menu-nombre">${s.label}</span>
      ${pendientes ? html`<span class="cfg-contador" title="Cambios por aprobar">${pendientes}</span>` : ''}</button>`;
}

/** La sede: un renglón con la activa, que al tocarlo despliega las demás.
 *  Antes de entrar a una, la lista para elegirla. */
function _menuSede() {
  const filas = _sidebarClavesVisibles('operaciones').filter(k => !operacionAutenticada || k !== operacionActual).map(k => html`
    <button type="button" class="menu-fila" data-onclick="seleccionarOperacion(${JSON.stringify(k)})">${html.crudo(_bandera(OPERACIONES[k].bandera))}
      <span class="menu-nombre">${OPERACIONES[k].nombre}</span>${_menuSvg(_MENU_CANDADO)}</button>`);
  if (!operacionAutenticada) return html`<div class="menu-titulo">Elige una operación</div>${filas}`;
  const op = OPERACIONES[operacionActual], abierta = sidebarGrupoExpandido.operaciones;
  return html`<button type="button" class="menu-sede" data-grupo="operaciones" data-onclick="sidebarToggleGrupo('operaciones')" aria-expanded="${String(!!abierta)}" aria-current="true">
      ${html.crudo(_bandera(op.bandera))}<span class="menu-nombre"><b>${op.nombre}</b> <small>Cambiar de sede</small></span>${_menuSvg('<polyline points="9 18 15 12 9 6"></polyline>')}</button>
    ${filas.length ? html`<div class="menu-sedes">${filas}</div>` : ''}`;
}

/** Celular: arriba del menú lateral van el usuario, el cambio de tema y
 *  "Salir", que ya no caben en el encabezado de una sola fila. En
 *  computador este bloque no se ve: siguen en el encabezado. */
function _sidebarCuentaMovil() {
  // El menú se dibuja una primera vez mientras el script todavía carga,
  // cuando currentUser aún no existe (ni typeof sirve con un let en espera).
  let u = null;
  try { u = currentUser; } catch (_) { /* el menú se dibuja antes de que exista el usuario */ }
  if (!u) return '';
  const rol = googleAccessToken ? _nombreRol() : '';
  return `
    <div class="sidebar-cuenta">
      <div class="sc-usuario">
        <div class="user-avatar">${esc(u.initials || '')}</div>
        <div class="sc-datos">
          <div class="sc-nombre">${esc(u.name || '')}</div>
          ${rol ? `<span class="user-rol">${rol}</span>` : ''}
        </div>
      </div>
      <div class="sc-acciones">
        <button type="button" data-onclick="alternarTema()">
          <span class="sc-tema-oscuro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>Modo oscuro</span>
          <span class="sc-tema-claro"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="5"></circle><line x1="12" y1="1" x2="12" y2="3"></line><line x1="12" y1="21" x2="12" y2="23"></line><line x1="4.22" y1="4.22" x2="5.64" y2="5.64"></line><line x1="18.36" y1="18.36" x2="19.78" y2="19.78"></line><line x1="1" y1="12" x2="3" y2="12"></line><line x1="21" y1="12" x2="23" y2="12"></line><line x1="4.22" y1="19.78" x2="5.64" y2="18.36"></line><line x1="18.36" y1="5.64" x2="19.78" y2="4.22"></line></svg>Modo claro</span>
        </button>
        <button type="button" data-onclick="salirDelSistema()"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>Salir</button>
      </div>
    </div>`;
}

/** Pinta el menú: Inicio y Notificaciones, la sede, las opciones por grupo y,
 *  plegadas, las herramientas. */
function renderSidebarOperaciones() {
  const sidebar = document.getElementById('sidebarOperaciones');
  if (!sidebar) return;
  const enfocada = sidebar.contains(document.activeElement) ? document.activeElement.getAttribute('data-onclick') : null;
  const enInicio = document.getElementById('panel-inicio')?.classList.contains('active');
  const grupos = MENU_GRUPOS.map(g => ({ titulo: g.titulo, opciones: g.claves.map(k => SIDEBAR_SECCIONES_OPERACION.find(s => s.key === k)).filter(_menuSeVe) }))
    .filter(g => g.opciones.length);
  const herramientas = sidebarGrupoExpandido.herramientas;
  sidebar.innerHTML = _sidebarCuentaMovil() + String(html`
    <div class="menu-rapido">
      <button type="button" class="menu-fila" data-onclick="showPanel('inicio')"${enInicio ? html` aria-current="page"` : ''}>${_menuSvg('<path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"></path><polyline points="9 22 9 12 15 12 15 22"></polyline>')}<span class="menu-nombre">Inicio</span></button>
      <button type="button" class="menu-fila" data-onclick="toggleDropdownNotificaciones()">${_menuSvg('<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>')}<span class="menu-nombre">Notificaciones</span>
        <span id="notifBadge" class="menu-avisos" style="display:${_notifBadgeEstado.visible ? 'flex' : 'none'}">${_notifBadgeEstado.texto}</span></button>
    </div>
    ${_menuSede()}
    ${grupos.map(g => html`<div class="menu-titulo">${g.titulo}</div><div class="menu-mosaico${[1, 2, 4].includes(g.opciones.length) ? ' pocas' : ''}">${g.opciones.map(_menuOpcion)}</div>`)}
    <button type="button" class="menu-titulo menu-plegable" data-grupo="herramientas" data-onclick="sidebarToggleGrupo('herramientas')" aria-expanded="${String(!!herramientas)}">Herramientas${_menuSvg('<polyline points="9 18 15 12 9 6"></polyline>')}</button>
    ${herramientas ? MENU_HERRAMIENTAS.filter(h => !h.si || h.si()).map(h => html`<button type="button" class="menu-fila${h.admin ? ' solo-admin' : ''}" data-onclick="${h.abrir}">${_menuSvg(h.icon)}<span class="menu-nombre">${h.label}</span></button>`) : ''}
    <button type="button" class="menu-fila menu-privacidad" data-onclick="abrirPoliticaPrivacidad()" title="Qué datos guarda el sistema, para qué se usan y dónde quedan">${_menuSvg('<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path>')}<span class="menu-nombre">Política de privacidad</span></button>`);
  _menuDevolverFoco(sidebar, enfocada);
}

/** Abre la política de privacidad del sistema —la misma página pública que
 *  se registró en Meta para el bot de WhatsApp— dentro de la propia app.
 *
 *  Se muestra en el visor de documentos en vez de mandar al operario a otra
 *  pestaña: instalada como app, una pestaña nueva lo saca del sistema y en
 *  celular cuesta volver. De paso queda con el botón de descargar, por si
 *  alguien la necesita en PDF. Si por lo que sea no se puede traer el
 *  archivo, se abre como página aparte antes que dejar el botón muerto. */
async function abrirPoliticaPrivacidad() {
  try {
    const respuesta = await fetch('./privacidad.html', { cache: 'no-cache' });
    if (!respuesta.ok) throw new Error('HTTP ' + respuesta.status);
    _mostrarDocumentoEnVisor(await respuesta.text());
  } catch (e) {
    window.open('./privacidad.html', '_blank', 'noopener');
  }
}

/** Pide contraseña antes de cambiar de operación/sede. La clave no vive en
 *  este archivo: el proxy la compara con el hash guardado en la hoja de
 *  inventario de esa sede (Config!A1), sin que ese hash llegue al navegador. */
async function seleccionarOperacion(key) {
  if (!OPERACIONES[key]) return;
  if (key === operacionActual && operacionAutenticada) return; // ya estás adentro esta sesión, nada que hacer

  const pass = await _pedirClaveSede(OPERACIONES[key].nombre);
  if (pass === null) return; // canceló

  let valida;
  try {
    valida = await _validarClaveSede(key, pass);
  } catch (e) {
    alert('⚠️ No se pudo validar la contraseña en este momento (' + e.message + '). Intenta de nuevo.');
    return;
  }
  if (!valida) {
    alert('❌ Contraseña incorrecta.');
    return;
  }
  cambiarOperacion(key);
}

/** Ventana para escribir la clave de una sede. Antes era un prompt() del
 *  navegador, que muestra lo que se escribe a quien esté mirando la
 *  pantalla; aquí es un campo de contraseña. Devuelve la clave, o null si
 *  se cancela. */
function _pedirClaveSede(nombreSede) {
  return new Promise(resolve => {
    const ov = document.createElement('div');
    ov.className = 'ventana-fondo';
    ov.style.zIndex = '9000'; // encima del menú del celular, desde donde se abre
    ov.innerHTML = `
      <form class="ventana-caja" style="max-width:360px;padding:22px">
        <div style="font-size:16px;font-weight:700;color:var(--brand);margin-bottom:6px">Entrar a ${esc(nombreSede)}</div>
        <label for="claveSedeInput" style="display:block;font-size:13px;color:var(--text2);margin-bottom:6px">Contraseña de la sede</label>
        <input id="claveSedeInput" type="password" autocomplete="off" style="width:100%;padding:10px 12px;font-size:16px;border:1.5px solid var(--border);border-radius:8px;box-sizing:border-box">
        <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:16px">
          <button type="button" class="btn btn-ghost" data-accion="cancelar">Cancelar</button>
          <button type="submit" class="btn btn-primary">Entrar</button>
        </div>
      </form>`;
    // Escape se escucha en toda la página, como en confirmarAccion: si el
    // foco salió del campo, igual cierra.
    const teclas = e => { if (e.key === 'Escape') { e.preventDefault(); cerrar(null); } };
    const cerrar = valor => { document.removeEventListener('keydown', teclas, true); ov.remove(); resolve(valor); };
    const form = ov.querySelector('form');
    form.addEventListener('submit', e => { e.preventDefault(); cerrar(ov.querySelector('#claveSedeInput').value); });
    ov.querySelector('[data-accion="cancelar"]').addEventListener('click', () => cerrar(null));
    _clicsDeVentana(ov, () => cerrar(null)); // sin doble clic ni cierre al arrastrar (ver _clicsDeVentana)
    document.addEventListener('keydown', teclas, true);
    document.body.appendChild(ov);
    _ventanaAccesible(ov, { titulo: ov.querySelector('form > div') });
    ov.querySelector('#claveSedeInput').focus();
  });
}

/** Compara la clave ingresada contra el hash guardado en la pestaña "Config"
 *  de la hoja de inventario de esa sede (ver validarClaveSedeDirecto). La
 *  clave real nunca sale del navegador de quien la configuró — esta función
 *  solo recibe true/false. */
async function _validarClaveSede(key, clave) {
  return await validarClaveSedeDirecto(key, clave);
}

/** Cambia de operación/sede: guarda la elección, marca esta sesión del
 *  navegador como autenticada para esa sede, y recarga la app desde cero
 *  para evitar mezclar en memoria datos de una sede con otra. */
function cambiarOperacion(key) {
  if (!OPERACIONES[key]) return;
  try { localStorage.setItem('operacionActual', key); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  try { sessionStorage.setItem('operacionAutenticada', key); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
  location.reload();
}

// Pinta el panel fijo de operaciones al cargar. Espera a que estén todos
// los archivos de la app: usa esc() y funciones de Inventario y de Empalme,
// que vienen en archivos posteriores. DOMContentLoaded llega justo después
// del último (y antes del arranque, que va en "load").
document.addEventListener('DOMContentLoaded', function inicializarOperaciones() {
  renderSidebarOperaciones();
  actualizarIconoMenuSidebar(!document.body.classList.contains('sidebar-colapsado'));
});
