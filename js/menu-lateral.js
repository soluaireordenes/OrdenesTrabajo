// Menú lateral, cambio de sede y clave de la sede.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/** Pinta la lista fija de operaciones en el panel lateral izquierdo */
/** Abre/cierra la bandeja de "Operaciones/Inventario" en celular.
 *  Sin argumento: alterna. Con true/false: fuerza abrir/cerrar. */
/** Pone el botón ☰ en modo "girado" (sidebar oculto) o normal (visible),
 *  con su propia animación de rotación (ver CSS #btnMenuMovil.girado). */
function actualizarIconoMenuSidebar(sidebarVisible) {
  const btn = document.getElementById('btnMenuMovil');
  if (!btn) return;
  btn.classList.toggle('girado', !sidebarVisible);
  btn.title = sidebarVisible ? 'Ocultar sedes e inventario' : 'Mostrar sedes e inventario';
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

/* ── El menú con el teclado (auditoría de accesibilidad A1) ──
   Las filas del menú son bloques con clic (div), no botones: con el teclado
   no se llegaba a ellas y el lector de pantalla no las anunciaba. Al
   dibujar el menú, cada fila que hace algo queda como botón (se llega con
   Tab, se anuncia como botón) y Enter o Espacio la activan como un clic. La
   fila abierta se marca como la actual (aria-current). El aspecto no cambia. */
document.getElementById('sidebarOperaciones')?.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' && e.key !== ' ') return;
  const fila = e.target.closest && e.target.closest('[role="button"][data-onclick]');
  if (!fila || fila.matches('button, a')) return;
  e.preventDefault();
  fila.click();
});

/** Deja las filas del menú usables con el teclado y, si el foco estaba en
 *  una fila antes de redibujarlo, lo devuelve a esa misma fila. */
function _menuConTeclado(sidebar, enfocada) {
  sidebar.querySelectorAll('[data-onclick]').forEach(el => {
    if (el.matches('button, a, input, select, textarea, summary')) return;
    el.setAttribute('role', 'button');
    el.tabIndex = 0;
  });
  // Las de candado (sin clic) también se anuncian, como botones que todavía no se pueden usar; su título dice por qué.
  sidebar.querySelectorAll('div[title^="Primero entra"]:not([data-onclick])').forEach(el => {
    el.setAttribute('role', 'button');
    el.setAttribute('aria-disabled', 'true');
  });
  if (enfocada) {
    const misma = [...sidebar.querySelectorAll('[data-onclick]')].find(el => el.getAttribute('data-onclick') === enfocada);
    if (misma) misma.focus();
  }
}

/** Ícono de flecha (chevron) para colapsar/desplegar un grupo del menú
 *  lateral — apunta hacia abajo si está desplegado, hacia la derecha si
 *  está colapsado. */
function _sidebarChevron(expandido) {
  return `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;flex-shrink:0;transition:transform .15s;transform:rotate(${expandido ? '0' : '-90'}deg)"><polyline points="6 9 12 15 18 9"></polyline></svg>`;
}

/** Encabezado de grupo del menú lateral, clickeable para colapsar/
 *  desplegar ese grupo. */
function _sidebarEncabezadoGrupo(grupo, titulo, iconoSvg) {
  const expandido = sidebarGrupoExpandido[grupo];
  return `<div data-onclick="sidebarToggleGrupo('${grupo}')" data-grupo="${grupo}" aria-expanded="${expandido}"
      style="padding:10px 16px 6px;font-size:11px;font-weight:700;letter-spacing:1px;color:var(--text3);
             text-transform:uppercase;display:flex;align-items:center;gap:6px;cursor:pointer;justify-content:space-between">
      <span style="display:flex;align-items:center;gap:6px">${iconoSvg} ${titulo}</span>
      ${_sidebarChevron(expandido)}
    </div>`;
}

/** Determina qué sedes mostrar dentro de un grupo: todas si está
 *  desplegado (o si todavía no se ha entrado a ninguna operación esta
 *  sesión), o solo la sede activa si está colapsado — así el menú deja de
 *  verse tan largo una vez ya se entró a una operación. */
function _sidebarClavesVisibles(grupo) {
  if (sidebarGrupoExpandido[grupo] || !operacionAutenticada) return Object.keys(OPERACIONES);
  return [operacionActual];
}

/** Las 7 secciones de trabajo (antes en la barra horizontal superior) —
 *  ahora se listan anidadas bajo la Operación activa en el panel lateral,
 *  para que al entrar a una sede se "habiliten" ahí mismo sus secciones. */
const SIDEBAR_SECCIONES_OPERACION = [
  { key: 'nueva',       label: 'Nueva Orden',          icon: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="12" y1="18" x2="12" y2="12"></line><line x1="9" y1="15" x2="15" y2="15"></line>' },
  { key: 'pendientes',  label: 'Pendientes',           icon: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>' },
  { key: 'realizadas',  label: 'Realizadas',           icon: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>' },
  { key: 'lista',       label: 'Todas las Órdenes',    icon: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1" ry="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="15" y2="16"></line>' },
  { key: 'dashboard',   label: 'Dashboard',            icon: '<line x1="18" y1="20" x2="18" y2="10"></line><line x1="12" y1="20" x2="12" y2="4"></line><line x1="6" y1="20" x2="6" y2="14"></line>' },
  { key: 'novedades',   label: 'Novedades',            icon: '<path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"></path>' },
  { key: 'historico',   label: 'Histórico por Equipo', icon: '<polyline points="1 4 1 10 7 10"></polyline><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"></path>' },
  { key: 'cronograma',  label: 'Reportes',           icon: '<rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line><path d="M9 16l2 2 4-4"></path>' },
  // Todos: las ideas del equipo para el sistema (mejoras.js).
  { key: 'mejoras',     label: 'Ideas y mejoras',      icon: '<path d="M9 18h6"></path><path d="M10 22h4"></path><path d="M12 2a7 7 0 0 0-4 12.74V17h8v-2.26A7 7 0 0 0 12 2z"></path>' },
  // Admin y editores: formatos de lectura armados en la app (configuracion.js).
  { key: 'configuracion', label: 'Configuración',      icon: '<line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line>' },
  // Solo en las sedes que se están recibiendo (EMPALME_SEDES).
  { key: 'empalme',     label: 'Empalme de entrega',   icon: '<path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"></path><rect x="8" y="2" width="8" height="4" rx="1" ry="1"></rect><path d="M9 14l2 2 4-4"></path>' },
];

function _sidebarSeccionesOperacion() {
  // Las pestañas de arriba esconden "Nueva Orden" y "Dashboard" al operario
  // con la clase solo-admin; este menú se arma aparte y tiene que aplicar
  // la misma regla, o el operario ve dos entradas que después no le abren.
  return SIDEBAR_SECCIONES_OPERACION.filter(s => _puedeVerPanel(s.key)
    && (s.key !== 'empalme' || _empalmeDisponible(operacionActual))
    && (s.key !== 'configuracion' || puedeConfigurar())).map(s => {
    const activo = document.getElementById('panel-' + s.key)?.classList.contains('active');
    // Configuración: cuántos cambios esperan aprobación (para el admin).
    // (El menú se dibuja una primera vez antes de que cargue configuracion.js.)
    const pendientes = !esAdmin() ? 0
      : s.key === 'configuracion' && typeof _cfgPendientes === 'function' ? _cfgPendientes(operacionActual).length
      : s.key === 'mejoras' && typeof _mejorasNuevas === 'function' ? _mejorasNuevas(operacionActual) : 0;
    return `
      <div data-onclick="showPanel('${s.key}')"${activo ? ' aria-current="page"' : ''}
        style="display:flex;align-items:center;gap:9px;padding:9px 16px 9px 38px;cursor:pointer;font-size:13px;
               color:${activo ? 'var(--brand)' : 'var(--text2)'};background:${activo ? 'var(--brand-light)' : 'transparent'};font-weight:${activo ? '700' : '400'};
               border-left:3px solid ${activo ? 'var(--accent)' : 'transparent'}"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, '${activo ? 'var(--brand-light)' : 'transparent'}')">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;flex-shrink:0">${s.icon}</svg>
        <span style="flex:1;line-height:1.25">${s.label}</span>
        ${pendientes ? `<span class="cfg-contador" title="Cambios por aprobar">${pendientes}</span>` : ''}
      </div>`;
  }).join('');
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

/** Abre el módulo (Inventario o Plan de Mantenimiento) de la sede, desde
 *  su fila del menú lateral. */
function _abrirSedeDeModulo(modulo, key) {
  if (modulo === 'inventario') return abrirInventario(key);
  if (modulo === 'planmantenimiento') return abrirPlanMantenimiento(key);
}

/** Menú lateral: una fila por sede en un módulo de la sede (Inventario,
 *  Plan de Mantenimiento). Solo se abre la de la sede activa, ya con su
 *  clave; las demás salen con candado. */
function _sidebarSedesDeModulo(modulo, prefijo, actual, panel) {
  return _sidebarClavesVisibles(modulo).map(key => {
      const op = OPERACIONES[key];
    const habilitado = key === operacionActual && operacionAutenticada;
    const activo = key === actual && document.getElementById(panel)?.classList.contains('active');
    return `
      <div ${habilitado ? `data-onclick="_abrirSedeDeModulo('${modulo}', '${key}')"` : ''}${activo ? ' aria-current="page"' : ''}
        title="${habilitado ? '' : 'Primero entra a esa operación con su contraseña en la sección de arriba'}"
        style="display:flex;align-items:center;gap:10px;padding:11px 16px;font-size:13px;
               cursor:${habilitado ? 'pointer' : 'not-allowed'};
               color:${habilitado ? (activo ? 'var(--brand)' : 'var(--text2)') : 'var(--text3)'};
               background:${activo ? 'var(--brand-light)' : 'transparent'};font-weight:${activo ? '700' : '400'}"
        ${habilitado ? `data-onmouseover="_fondo(this, 'var(--brand-light)')" data-onmouseout="_fondo(this, '${activo ? 'var(--brand-light)' : 'transparent'}')"` : ''}>
        ${_bandera(op.bandera)}
        <span style="flex:1;line-height:1.25">${prefijo} ${esc(op.nombre)}</span>
        ${habilitado ? '' : '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:14px;height:14px;flex-shrink:0"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>'}
      </div>`;
  }).join('');
}

/** Menú lateral: el grupo Variables, en las sedes con reportes técnicos. */
function _sidebarVariables() {
  return _sedeConReportesTecnicos(operacionActual) ? `${_sidebarEncabezadoGrupo('variables', 'Variables', '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;flex-shrink:0"><line x1="4" y1="21" x2="4" y2="14"></line><line x1="4" y1="10" x2="4" y2="3"></line><line x1="12" y1="21" x2="12" y2="12"></line><line x1="12" y1="8" x2="12" y2="3"></line><line x1="20" y1="21" x2="20" y2="16"></line><line x1="20" y1="12" x2="20" y2="3"></line><line x1="1" y1="14" x2="7" y2="14"></line><line x1="9" y1="8" x2="15" y2="8"></line><line x1="17" y1="16" x2="23" y2="16"></line></svg>')}
    ${(sidebarGrupoExpandido.variables ? _apartadosVariablesDe(operacionActual) : []).map(ap => {
      const habilitado = operacionAutenticada;
      const activo = ap.key === variablesApartadoActual && document.getElementById('panel-variables')?.classList.contains('active');
      return `
        <div ${habilitado ? `data-onclick="abrirVariables('${ap.key}')"` : ''}${activo ? ' aria-current="page"' : ''}
          title="${habilitado ? '' : 'Primero entra a una operación con su contraseña en la sección de arriba'}"
          style="display:flex;align-items:center;gap:10px;padding:11px 16px;font-size:13px;
                 cursor:${habilitado ? 'pointer' : 'not-allowed'};
                 color:${habilitado ? (activo ? 'var(--brand)' : 'var(--text2)') : 'var(--text3)'};
                 background:${activo ? 'var(--brand-light)' : 'transparent'};font-weight:${activo ? '700' : '400'}"
          ${habilitado ? `data-onmouseover="_fondo(this, 'var(--brand-light)')" data-onmouseout="_fondo(this, '${activo ? 'var(--brand-light)' : 'transparent'}')"` : ''}>
          <span style="flex:1;line-height:1.25;padding-left:22px">${esc(ap.label)}</span>
        </div>`;
    }).join('')}
    <div style="border-top:1px solid var(--border);margin:8px 0"></div>` : '';
}

/** Menú lateral: lo que hay dentro de Herramientas (si está desplegado). */
function _sidebarHerramientas() {
  return sidebarGrupoExpandido.herramientas ? `
      <div data-onclick="repararHoja()" class="solo-admin"
        style="display:flex;align-items:center;gap:10px;padding:10px 16px 10px 24px;cursor:pointer;font-size:13px;color:var(--text2)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, 'transparent')">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;flex-shrink:0"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg>
        <span style="flex:1;line-height:1.25">Reparar hoja</span>
      </div>
      ${SEDES_CON_EMPRESAS.includes(operacionActual) ? `<div data-onclick="abrirEquiposEmpresas()" class="solo-admin"
        style="display:flex;align-items:center;gap:10px;padding:10px 16px 10px 24px;cursor:pointer;font-size:13px;color:var(--text2)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, 'transparent')">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;flex-shrink:0"><rect x="3" y="4" width="18" height="16" rx="2"></rect><line x1="3" y1="10" x2="21" y2="10"></line><line x1="9" y1="10" x2="9" y2="20"></line></svg>
        <span style="flex:1;line-height:1.25">Equipos de las empresas</span>
      </div>` : ''}
      <div data-onclick="abrirCapacidadHojas()" class="solo-admin"
        style="display:flex;align-items:center;gap:10px;padding:10px 16px 10px 24px;cursor:pointer;font-size:13px;color:var(--text2)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, 'transparent')">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;flex-shrink:0"><ellipse cx="12" cy="5" rx="9" ry="3"></ellipse><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"></path><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"></path></svg>
        <span style="flex:1;line-height:1.25">Capacidad de las hojas</span>
      </div>
      <div data-onclick="revisarScriptsFotos()" class="solo-admin"
        style="display:flex;align-items:center;gap:10px;padding:10px 16px 10px 24px;cursor:pointer;font-size:13px;color:var(--text2)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, 'transparent')">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;flex-shrink:0"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
        <span style="flex:1;line-height:1.25">Scripts de fotos</span>
      </div>
      <div data-onclick="limpiarCacheLocal()"
        style="display:flex;align-items:center;gap:10px;padding:10px 16px 10px 24px;cursor:pointer;font-size:13px;color:var(--text2)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, 'transparent')">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;flex-shrink:0"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>
        <span style="flex:1;line-height:1.25">Limpiar caché</span>
      </div>
    ` : '';
}

function renderSidebarOperaciones() {
  const sidebar = document.getElementById('sidebarOperaciones');
  if (!sidebar) return;
  const enfocada = sidebar.contains(document.activeElement) ? document.activeElement.getAttribute('data-onclick') : null;

  const items = _sidebarClavesVisibles('operaciones').map(key => {
    const op = OPERACIONES[key];
    // "Activa/desbloqueada" solo si es la sede actual Y ya se autenticó en ESTA sesión del navegador
    const activo = key === operacionActual && operacionAutenticada;
    return `
      <div data-onclick="seleccionarOperacion('${key}')"${activo ? ' aria-current="true"' : ''}
        style="display:flex;align-items:center;gap:10px;padding:11px 16px;cursor:pointer;font-size:13px;
               color:${activo ? 'var(--brand)' : 'var(--text2)'};background:${activo ? 'var(--brand-light)' : 'transparent'};font-weight:${activo ? '700' : '400'};
               border-left:3px solid ${activo ? 'var(--accent)' : 'transparent'}"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, '${activo ? 'var(--brand-light)' : 'transparent'}')">
        ${_bandera(op.bandera)}
        <span style="flex:1;line-height:1.25">${esc(op.nombre)}</span>
        ${activo ? '' : '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;flex-shrink:0"><rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path></svg>'}
      </div>${activo ? _sidebarSeccionesOperacion() : ''}`;
  }).join('');

  // Con la lista recogida solo se ve la sede activa, y no se notaba que las
  // demás seguían ahí: había quien creía que no podía entrar a otra sede.
  // Este renglón despliega la lista.
  const otrasSedes = Object.keys(OPERACIONES).length - 1;
  const cambiarSede = (operacionAutenticada && !sidebarGrupoExpandido.operaciones && otrasSedes > 0) ? `
      <div data-onclick="sidebarToggleGrupo('operaciones')" data-grupo="operaciones" title="Ver las demás sedes para entrar a otra"
        style="display:flex;align-items:center;gap:8px;padding:10px 16px;cursor:pointer;font-size:13px;font-weight:600;color:var(--brand)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, 'transparent')">
        <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;flex-shrink:0;stroke:var(--accent)"><polyline points="17 1 21 5 17 9"></polyline><path d="M3 11V9a4 4 0 0 1 4-4h14"></path><polyline points="7 23 3 19 7 15"></polyline><path d="M21 13v2a4 4 0 0 1-4 4H3"></path></svg>
        <span style="flex:1;line-height:1.25;white-space:nowrap">Cambiar de sede</span>
        <span title="${otrasSedes} sedes más" style="font-size:11px;font-weight:700;background:var(--brand-light);color:var(--brand);border-radius:12px;padding:1px 7px">+${otrasSedes}</span>
      </div>` : '';

  sidebar.innerHTML = `${_sidebarCuentaMovil()}
    <div data-onclick="showPanel('inicio')"${document.getElementById('panel-inicio')?.classList.contains('active') ? ' aria-current="page"' : ''}
      style="display:flex;align-items:center;gap:10px;padding:13px 16px;cursor:pointer;font-size:13px;font-weight:700;
             color:${document.getElementById('panel-inicio')?.classList.contains('active') ? 'var(--brand)' : 'var(--text2)'};background:${document.getElementById('panel-inicio')?.classList.contains('active') ? 'var(--brand-light)' : 'transparent'};
             border-left:3px solid ${document.getElementById('panel-inicio')?.classList.contains('active') ? 'var(--accent)' : 'transparent'}"
      data-onmouseover="_fondo(this, 'var(--brand-light)')"
      data-onmouseout="_fondo(this, '${document.getElementById('panel-inicio')?.classList.contains('active') ? 'var(--brand-light)' : 'transparent'}')">
      <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:18px;height:18px;flex-shrink:0"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>
      <span style="flex:1;line-height:1.25">Sistema Optimizado</span>
    </div>
    <div data-onclick="toggleDropdownNotificaciones()"
      style="display:flex;align-items:center;gap:10px;padding:10px 16px;cursor:pointer;font-size:13px;color:var(--text2);position:relative"
      data-onmouseover="_fondo(this, 'var(--brand-light)')"
      data-onmouseout="_fondo(this, 'transparent')">
      <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:16px;height:16px;flex-shrink:0"><path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path></svg>
      <span style="flex:1;line-height:1.25">Notificaciones</span>
      <span id="notifBadge" style="display:${_notifBadgeEstado.visible ? 'flex' : 'none'};background:var(--danger);color:#fff;border-radius:50%;min-width:16px;height:16px;font-size:10px;font-weight:800;align-items:center;justify-content:center;padding:0 3px;line-height:1;flex-shrink:0">${esc(_notifBadgeEstado.texto)}</span>
    </div>
    <div style="border-top:1px solid var(--border);margin:8px 0"></div>
    <div class="solo-admin">
    ${_sidebarEncabezadoGrupo('proyectos', 'Proyectos', '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px"><path d="M2 20h20"></path><path d="M5 20V9l5-4 5 4v11"></path><path d="M15 20v-6h4v6"></path><line x1="9" y1="12" x2="11" y2="12"></line><line x1="9" y1="16" x2="11" y2="16"></line></svg>')}
    ${sidebarGrupoExpandido.proyectos ? `
      <div data-onclick="abrirProyectos()"${document.getElementById('panel-proyectos')?.classList.contains('active') ? ' aria-current="page"' : ''}
        title="Flujo de caja y avance de obra — hoja de Google independiente de las sedes"
        style="display:flex;align-items:center;gap:10px;padding:11px 16px;font-size:13px;cursor:pointer;
               color:${document.getElementById('panel-proyectos')?.classList.contains('active') ? 'var(--brand)' : 'var(--text2)'};
               background:${document.getElementById('panel-proyectos')?.classList.contains('active') ? 'var(--brand-light)' : 'transparent'};
               font-weight:${document.getElementById('panel-proyectos')?.classList.contains('active') ? '700' : '400'}">
        <span style="flex:1;line-height:1.25;padding-left:22px">Panel gerencial</span>
      </div>` : ''}
    <div style="border-top:1px solid var(--border);margin:8px 0"></div>
    </div>
    ${_sidebarEncabezadoGrupo('operaciones', 'Operaciones', '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px"><circle cx="12" cy="12" r="10"></circle><line x1="2" y1="12" x2="22" y2="12"></line><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"></path></svg>')}
    ${items}${cambiarSede}
    <div data-onclick="abrirPoliticaPrivacidad()"
      title="Qué datos guarda el sistema, para qué se usan y dónde quedan"
      style="display:flex;align-items:center;gap:10px;padding:10px 16px;cursor:pointer;font-size:13px;color:var(--text3)"
      data-onmouseover="_fondo(this, 'var(--brand-light)')"
      data-onmouseout="_fondo(this, 'transparent')">
      <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:15px;height:15px;flex-shrink:0"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path></svg>
      <span style="flex:1;line-height:1.25">Política de privacidad</span>
    </div>
    <div style="border-top:1px solid var(--border);margin:8px 0"></div>
    ${_sidebarVariables()}
    ${_sidebarEncabezadoGrupo('inventario', 'Inventario', '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg>')}
    ${_sidebarSedesDeModulo('inventario', 'INV', inventarioOperacionActual, 'panel-inventario')}
    <div style="border-top:1px solid var(--border);margin:8px 0"></div>
    ${_sidebarEncabezadoGrupo('planmantenimiento', 'Plan de Mantenimiento', '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg>')}
    ${_sidebarSedesDeModulo('planmantenimiento', 'PLAN', planMantOperacionActual, 'panel-planmantenimiento')}
    <div style="border-top:1px solid var(--border);margin:8px 0"></div>
    ${_sidebarEncabezadoGrupo('herramientas', 'Herramientas', '<svg class="nav-icon" style="width:13px;height:13px" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.6a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>')}
    ${_sidebarHerramientas()}`;
  _menuConTeclado(sidebar, enfocada);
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
    ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.5);z-index:9000;display:flex;align-items:center;justify-content:center;padding:16px';
    ov.innerHTML = `
      <form style="background:var(--surface);color:var(--text);border-radius:12px;max-width:360px;width:100%;padding:22px;box-shadow:0 12px 40px rgba(0,0,0,.3)">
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
