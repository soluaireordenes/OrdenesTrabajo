// Paneles de pendientes y realizadas, editor de orden, PDF y CSV.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   PANEL PENDIENTES
══════════════════════════════════════════════ */
function renderPendientes() {
  const txt  = (document.getElementById('filtroPendTxt')?.value || '').toLowerCase();
  const tipo = document.getElementById('filtroPendTipo')?.value || '';

  const estadosPendientes = ['Pendiente', 'Aprobada', 'En ejecución', 'Borrador'];
  const items = allOrdenes.filter(o => {
    if (!estadosPendientes.includes(o.Estado)) return false;
    if (tipo && o.TipoMantenimiento !== tipo) return false;
    if (txt && !((o.Title||'').toLowerCase().includes(txt) ||
                 (o.NumeroOrden||'').toLowerCase().includes(txt) ||
                 (o.Equipo||'').toLowerCase().includes(txt))) return false;
    return true;
  });

  const div = document.getElementById('pendientesContainer');
  // Update counter on tab
  actualizarContadorTab();
  // Las que se pasaron del tiempo de atención de su prioridad.
  const resumenSla = document.getElementById('pendSla');
  const fuera = typeof _autoFueraDeTiempo === 'function' ? _autoFueraDeTiempo(items) : 0;
  if (resumenSla) { resumenSla.hidden = !fuera; resumenSla.textContent = fuera ? `${fuera === 1 ? '1 orden está' : fuera + ' órdenes están'} fuera del tiempo de atención.` : ''; }

  if (!items.length) {
    div.innerHTML = _estadoVacio({ icono: 'listo', titulo: 'No hay órdenes pendientes', detalle: 'Todo al día. Las órdenes nuevas aparecerán aquí.' });
    return;
  }

  _montarListaIncremental(div, items, o => {
    const isAprobada = o.Estado === 'Aprobada' || o.Estado === 'En ejecución';
    return `
    <div class="pend-item ${isAprobada ? 'aprobada' : ''}" id="pend-${esc(o.id||o.NumeroOrden)}">
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:5px;flex-wrap:wrap">
          <span class="order-num">${esc(o.NumeroOrden||'—')}</span>
          <span class="badge ${badgeClass(o.Estado)}">${esc(o.Estado||'Borrador')}</span>
          ${o.Prioridad==='Urgente' ? '<span class="badge" style="background:var(--estado-peligro-bg);color:var(--estado-peligro-tx);display:inline-flex;align-items:center;gap:4px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg> Urgente</span>' : ''}
          ${typeof _autoHtmlSla === 'function' ? _autoHtmlSla(o) : ''}
        </div>
        <div style="font-size:13px;font-weight:600;margin-bottom:3px">${esc(o.Title||'Sin descripción')}</div>
        <div class="order-meta">
          <span><strong>${esc(o.Equipo||'—')}</strong>${typeof _actHtmlCriticidad === 'function' ? ' ' + _actHtmlCriticidad(o.Equipo) : ''}</span>
          <span>${esc(o.TipoMantenimiento||'—')}</span>
          <span>Responsable: ${esc(o.Responsable||'—')}</span>
          <span>Inicio: ${fmtFecha(o.FechaInicio)}</span>
        </div>
      </div>
      <div class="item-actions">
        <button class="btn btn-ghost btn-sm" data-onclick="verDetalle(${_jsArg(o.id||o.NumeroOrden)});showPanel('detalle')"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> Ver</button>
        <button class="btn btn-borde-ok btn-sm solo-admin" data-onclick="marcarRealizada(${_jsArg(o.id||o.NumeroOrden)})"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Realizada</button>
        <button class="btn btn-primary btn-sm" data-onclick="showPanel('pendientes');abrirModalCompletar(${_jsArg(o.id||o.NumeroOrden)})"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"></path></svg> Completar</button>
      </div>
    </div>`;
  });
}

/* ══════════════════════════════════════════════
   PANEL REALIZADAS
══════════════════════════════════════════════ */
function renderRealizadas() {
  const txt  = (document.getElementById('filtroRealTxt')?.value || '').toLowerCase();
  const tipo = document.getElementById('filtroRealTipo')?.value || '';

  const estadosRealizados = ['Cerrada', 'Rechazada'];
  const items = allOrdenes.filter(o => {
    if (!estadosRealizados.includes(o.Estado) && o.Estado !== 'Realizada') return false;
    if (tipo && o.TipoMantenimiento !== tipo) return false;
    if (txt && !((o.Title||'').toLowerCase().includes(txt) ||
                 (o.NumeroOrden||'').toLowerCase().includes(txt) ||
                 (o.Equipo||'').toLowerCase().includes(txt))) return false;
    return true;
  });

  const div = document.getElementById('realizadasContainer');
  actualizarContadorTab();

  if (!items.length) {
    div.innerHTML = _estadoVacio({ icono: 'lista', titulo: 'Todavía no hay órdenes realizadas', detalle: 'Cuando se cierre una orden, aparecerá aquí.' });
    return;
  }

  _montarListaIncremental(div, items, o => `
    <div class="done-item">
      <div style="flex:1;min-width:0">
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:5px;flex-wrap:wrap">
          <span class="order-num">${esc(o.NumeroOrden||'—')}</span>
          <span class="badge ${badgeClass(o.Estado)}">${esc(o.Estado||'—')}</span>
          ${o.Prioridad==='Urgente' ? '<span class="badge" style="background:var(--estado-peligro-bg);color:var(--estado-peligro-tx);display:inline-flex;align-items:center;gap:4px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg> Urgente</span>' : ''}
        </div>
        <div style="font-size:13px;font-weight:600;margin-bottom:3px">${esc(o.Title||'Sin descripción')}</div>
        <div class="order-meta">
          <span><strong>${esc(o.Equipo||'—')}</strong></span>
          <span>${esc(o.TipoMantenimiento||'—')}</span>
          <span>Ejecutado por: ${esc(o.EjecutadoPor||o.Responsable||'—')}</span>
          <span>Cierre: ${fmtFecha(o.FechaCierre||o.FechaFin)}</span>
          ${o.CostoReal ? `<span>Costo real: <strong>$${Number(o.CostoReal).toLocaleString('es-CO')}</strong></span>` : ''}
        </div>
        ${o.ObsCierre ? `<div style="margin-top:6px;font-size:12px;color:var(--text2);font-style:italic;display:flex;align-items:center;gap:5px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;flex-shrink:0"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4Z"></path></svg> ${esc(o.ObsCierre.slice(0,120))}${o.ObsCierre.length>120?'…':''}</div>` : ''}
      </div>
      <div class="item-actions">
        <button class="btn btn-ghost btn-sm" data-onclick="verDetalle(${_jsArg(o.id||o.NumeroOrden)});showPanel('detalle')"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> Ver</button>
        <button class="btn btn-primary btn-sm" data-onclick="descargarOrdenPDF(${_jsArg(o.id||o.NumeroOrden)})"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line><polyline points="10 9 9 9 8 9"></polyline></svg> Descargar PDF</button>
      </div>
    </div>`);
}

function actualizarContadorTab() {
  const pendCount = allOrdenes.filter(o =>
    ['Pendiente','Aprobada','En ejecución','Borrador'].includes(o.Estado)
  ).length;
  const realCount = allOrdenes.filter(o =>
    ['Cerrada','Realizada','Rechazada'].includes(o.Estado)
  ).length;

  // Update tab labels with counters (mismos íconos SVG del HTML original —
  // hay que repetirlos aquí porque esta función reemplaza todo el innerHTML
  // del botón para poder agregarle el contador).
  const iconoPendientes = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline></svg>';
  const iconoRealizadas = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg>';
  const tabs = document.querySelectorAll('.nav-tab');
  if (tabs[1]) tabs[1].innerHTML = `${iconoPendientes} <span class="nav-tab-text">Pendientes</span>${pendCount ? ` <span class="count-badge">${pendCount}</span>` : ''}`;
  if (tabs[2]) tabs[2].innerHTML = `${iconoRealizadas} <span class="nav-tab-text">Realizadas</span>${realCount ? ` <span class="count-badge green">${realCount}</span>` : ''}`;
}

/* ══════════════════════════════════════════════
   EDITOR COMPLETO DE ORDEN PENDIENTE
══════════════════════════════════════════════ */
let modalOrdenId = null;

// Fecha de guardado de la orden cuando se abrió el editor (auditoría D-03).
let _versionOrdenEnEditor = '';

function abrirModalCompletar(id) {
  const o = allOrdenes.find(x => String(x.id) === String(id) || x.NumeroOrden === id);
  if (!o) return;
  modalOrdenId = id;
  _versionOrdenEnEditor = o.ActualizadoEn || '';

  // Mostrar subpanel editor, ocultar lista
  document.getElementById('subpanel-pend-lista').style.display = 'none';
  document.getElementById('subpanel-pend-editor').style.display = 'block';
  window.scrollTo({ top: 0, behavior: 'smooth' });

  // Cabecera
  document.getElementById('editOrdenNum').textContent  = o.NumeroOrden || id;
  document.getElementById('editOrdenBadge').innerHTML  = `<span class="badge ${badgeClass(o.Estado)}">${esc(o.Estado||'—')}</span>`;
  document.getElementById('editOrdenTitle').textContent      = o.Title || '—';
  document.getElementById('editOrdenNumHeader').textContent  = o.NumeroOrden || id;
  document.getElementById('editOrdenTimelineWrap').innerHTML = renderTimeline(o.Estado);
  renderFotosOrden(o, 'e_galeria-fotos-orden', false);

  // ── 1. Identificación
  document.getElementById('e_descripcion').value   = o.Title || '';
  const selEquipo = document.getElementById('e_equipo');
  selEquipo.innerHTML = '<option value="">Seleccionar equipo...</option>' + _renderOptionsGrupo(_gruposEquiposParaOrden(operacionActual));
  // Si el equipo de la orden ya no está en la lista (por ejemplo, se dio de
  // baja), se agrega para no perderlo: si no, al guardar quedaba en blanco.
  if (o.Equipo && ![...selEquipo.options].some(op => op.value === o.Equipo)) {
    selEquipo.insertAdjacentHTML('beforeend', `<option value="${esc(o.Equipo)}">${esc(o.Equipo)}</option>`);
  }
  selEquipo.value = o.Equipo || '';
  document.getElementById('e_tipo').value           = o.TipoMantenimiento || '';
  document.getElementById('e_prioridad').value      = o.Prioridad || 'Media';
  document.getElementById('e_solicitadaPor').value  = o.SolicitadaPor || '';
  document.getElementById('e_autorizadaPor').value  = o.AutorizadaPor || '';

  // ── 2. Responsables y fechas
  document.getElementById('e_responsable').value   = o.Responsable || '';
  document.getElementById('e_fechaInicio').value   = o.FechaInicio ? o.FechaInicio.slice(0,10) : '';
  document.getElementById('e_supervisor').value    = o.Supervisor || '';
  document.getElementById('e_fechaFin').value      = o.FechaFin ? o.FechaFin.slice(0,10) : '';

  // ── 3. Tareas
  const eTareas = document.getElementById('e_tbody_tareas');
  eTareas.innerHTML = '';
  const tareas = o.tareas && o.tareas.length ? o.tareas : [{descripcion:'',tiempoReal:'',ok:false,responsable:''},{descripcion:'',tiempoReal:'',ok:false,responsable:''},{descripcion:'',tiempoReal:'',ok:false,responsable:''}];
  tareas.forEach(t => {
    const tr = document.createElement('tr');
    tr.className = 'tr-tarea-principal';
    tr.innerHTML = `
      <td><input type="text" placeholder="Descripción de la tarea" value="${esc(t.descripcion||'')}"></td>
      <td><input type="text" placeholder="Ej: 30m o 2h" value="${esc(t.tiempoReal||'')}" data-oninput="autocalcularCierre()"></td>
      <td style="text-align:center"><input type="checkbox" style="width:auto;transform:scale(1.3)" ${t.ok?'checked':''} data-onchange="actualizarEstadoPorTareasEditor()"></td>
      <td><input type="text" placeholder="Técnico" value="${esc(t.responsable||'')}"></td>
      <td style="text-align:center">
        <label style="cursor:pointer;font-size:16px" title="Adjuntar foto a esta tarea">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg><input type="file" accept="image/*" style="display:none"
            data-onchange="manejarSubidaFotoTarea(this)">
        </label>
      </td>
      <td><button class="btn-del-row" data-onclick="_quitarFilaYSiguiente(this); autocalcularCierre()">✕</button></td>`;
    eTareas.appendChild(tr);
    eTareas.appendChild(_crearFilaObservacionFantasma(t.observacionFantasma || ''));
  });

  // ── 4. Repuestos
  const eRep = document.getElementById('e_tbody_repuestos');
  eRep.innerHTML = '';
  const repuestos = o.repuestos && o.repuestos.length ? o.repuestos : [{codigo:'',nombre:'',cantidad:'',unidades:'und',costoUnitario:''},{codigo:'',nombre:'',cantidad:'',unidades:'und',costoUnitario:''}];
  repuestos.forEach(r => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" placeholder="COD-001" value="${esc(r.codigo||'')}" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarProductoEnInventario(this,'codigo')"></td>
      <td><input type="text" placeholder="Nombre" value="${esc(r.nombre||'')}" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarProductoEnInventario(this,'nombre')">
        <div class="rep-ins-hint" style="display:none;font-size:10px;color:var(--estado-alerta-tx);margin-top:2px"></div>
      </td>
      <td><input type="number" placeholder="0" min="0" step="any" value="${esc(r.cantidad||'')}" data-oninput="validarCantidadFIFO(this)"></td>
      <td><select>
        ${['und','m','Lt','kg','gl','Ft'].map(u=>`<option value="${u}" ${r.unidades===u?'selected':''}>${u}</option>`).join('')}
      </select></td>
      <td><input type="number" placeholder="0.00" min="0" step="0.01" value="${esc(r.costoUnitario||r.costoUnit||'')}" data-oninput="autocalcularCierre()"></td>
      <td><button class="btn-del-row" data-onclick="_quitarCercano(this, 'tr'); recalcularTodosLosFIFO()">✕</button></td>`;
    eRep.appendChild(tr);
  });

  // ── 5. Insumos
  const eIns = document.getElementById('e_tbody_insumos');
  eIns.innerHTML = '';
  const insumos = o.insumos && o.insumos.length ? o.insumos : [{codigo:'',nombre:'',cantidad:'',unidades:'und',costoUnitario:''},{codigo:'',nombre:'',cantidad:'',unidades:'und',costoUnitario:''}];
  insumos.forEach(i => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" placeholder="COD-001" value="${esc(i.codigo||'')}" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarProductoEnInventario(this,'codigo')"></td>
      <td><input type="text" placeholder="Nombre" value="${esc(i.nombre||'')}" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarProductoEnInventario(this,'nombre')">
        <div class="rep-ins-hint" style="display:none;font-size:10px;color:var(--estado-alerta-tx);margin-top:2px"></div>
      </td>
      <td><input type="number" placeholder="0" min="0" step="any" value="${esc(i.cantidad||'')}" data-oninput="validarCantidadFIFO(this)"></td>
      <td><select>
        ${['und','m','Lt','kg','gl','Ft'].map(u=>`<option value="${u}" ${i.unidades===u?'selected':''}>${u}</option>`).join('')}
      </select></td>
      <td><input type="number" placeholder="0.00" min="0" step="0.01" value="${esc(i.costoUnitario||i.costoUnit||'')}" data-oninput="autocalcularCierre()"></td>
      <td><button class="btn-del-row" data-onclick="_quitarCercano(this, 'tr'); recalcularTodosLosFIFO()">✕</button></td>`;
    eIns.appendChild(tr);
  });

  // ── 6. Servicios
  const eServ = document.getElementById('e_tbody_servicios');
  eServ.innerHTML = '';
  const servicios = o.servicios && o.servicios.length ? o.servicios : [{codigo:'',nombre:'',cantidad:'',unidades:'und',costoUnitario:''}];
  servicios.forEach(s => {
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" placeholder="SERV-001" value="${esc(s.codigo||'')}" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarServicioEnInventario(this,'codigo')"></td>
      <td><input type="text" placeholder="Nombre" value="${esc(s.nombre||'')}" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarServicioEnInventario(this,'nombre')">
        <div class="rep-ins-hint" style="display:none;font-size:10px;color:var(--estado-alerta-tx);margin-top:2px"></div>
      </td>
      <td><input type="number" placeholder="0" min="0" step="any" value="${esc(s.cantidad||'')}" data-oninput="autocalcularCierre()"></td>
      <td><select>
        ${['und','horas','visita','m'].map(u=>`<option value="${u}" ${s.unidades===u?'selected':''}>${u}</option>`).join('')}
      </select></td>
      <td><input type="number" placeholder="0.00" min="0" step="0.01" value="${esc(s.costoUnitario||s.costoUnit||'')}" data-oninput="autocalcularCierre()"></td>
      <td><button class="btn-del-row" data-onclick="_quitarCercano(this, 'tr'); autocalcularCierre()">✕</button></td>`;
    eServ.appendChild(tr);
  });

  // ── 7. Seguridad
  document.getElementById('e_seguridad').value     = o.MedidasSeguridad || '';
  document.getElementById('e_observaciones').value = o.Observaciones || '';

  // ── 7. Firma original del solicitante
  const firmaWrap = document.getElementById('e_firmaCreadorWrap');
  if (o.FirmaCreador) {
    firmaWrap.innerHTML = `<img src="${_srcFirma(o.FirmaCreador)}" style="max-height:70px;max-width:100%;object-fit:contain">`;
  } else {
    firmaWrap.innerHTML = '<span style="color:var(--text3);font-size:12px;font-style:italic">No registrada</span>';
  }

  // ── 8. Campos de cierre
  document.getElementById('mFechaEjecucion').value = o.FechaCierre ? o.FechaCierre.slice(0,10) : _isoLocal(new Date());
  document.getElementById('mEjecutadoPor').value   = o.EjecutadoPor || o.Responsable || currentUser.name;
  document.getElementById('mTiempoReal').value     = o.TiempoReal || '';
  document.getElementById('mCostoReal').value      = o.CostoReal || '';
  document.getElementById('mHorasEquipo').value    = o.HorasEquipo || '';
  document.getElementById('mObsCierre').value      = o.ObsCierre || '';
  if (typeof _actPrepararCierre === 'function') _actPrepararCierre(o);
  document.getElementById('alertEditor').className = 'alert';

  // Init firma nueva solicitante
  setTimeout(() => {
    const c  = document.getElementById('e_sigCanvas');
    const cx = c.getContext('2d');
    cx.clearRect(0,0,c.width,c.height);
    cx.strokeStyle = '#02457A'; cx.lineWidth = 2;
    cx.lineCap = 'round'; cx.lineJoin = 'round';
    setupCanvasEvents(c, cx);

    // Init firma cierre
    const c2  = document.getElementById('sigCierre');
    const cx2 = c2.getContext('2d');
    cx2.clearRect(0,0,c2.width,c2.height);
    if (o.FirmaCierre) {
      const img = new Image();
      img.onload = () => cx2.drawImage(img, 0, 0, c2.width, c2.height);
      img.src = o.FirmaCierre;
    }
    cx2.strokeStyle = '#02457A'; cx2.lineWidth = 2;
    cx2.lineCap = 'round'; cx2.lineJoin = 'round';
    setupCanvasEvents(c2, cx2);

    // Tiempo Total y Costo Total del cierre, calculados solos a partir de
    // las tareas y los repuestos/insumos que ya tiene la orden.
    autocalcularCierre();
  }, 80);
}

/* ── Cambia el Estado automáticamente al marcar/desmarcar tareas
      en el editor de "Completar": Pendiente/Aprobada -> En ejecución
      al marcar la primera tarea; vuelve atrás si se desmarcan todas. ── */
async function actualizarEstadoPorTareasEditor() {
  const o = allOrdenes.find(x => String(x.id) === String(modalOrdenId) || x.NumeroOrden === modalOrdenId);
  if (!o) return;

  const checks = Array.from(document.getElementById('e_tbody_tareas').querySelectorAll('input[type="checkbox"]'));
  const completadas = checks.filter(c => c.checked).length;
  const hayAlgunaOk = completadas > 0;

  if (hayAlgunaOk && !o.EstadoAntesEjecucion && o.Estado !== 'En ejecución' && o.Estado !== 'Cerrada') {
    o.EstadoAntesEjecucion = o.Estado;
  }

  let nuevoEstado = o.Estado;
  if (hayAlgunaOk && o.Estado !== 'En ejecución' && o.Estado !== 'Cerrada') {
    nuevoEstado = 'En ejecución';
  } else if (!hayAlgunaOk && o.Estado === 'En ejecución') {
    nuevoEstado = o.EstadoAntesEjecucion || 'Pendiente';
    o.EstadoAntesEjecucion = null;
  }

  if (nuevoEstado !== o.Estado) {
    o.Estado = nuevoEstado;
    guardarLocal();

    // Reflejar en el encabezado del editor
    document.getElementById('editOrdenBadge').innerHTML       = `<span class="badge ${badgeClass(o.Estado)}">${esc(o.Estado||'—')}</span>`;
    document.getElementById('editOrdenTimelineWrap').innerHTML = renderTimeline(o.Estado);

    try {
      if (o.NumeroOrden && googleAccessToken) {
        await actualizarOrdenEnSheets(o.NumeroOrden, { Estado: o.Estado });
      }
    } catch(e) { console.warn('No se pudo actualizar Estado en Sheets:', e.message); }

    actualizarContadorTab();
    if (typeof renderPendientes === 'function') renderPendientes();
  }
}

function volverListaPendientes() {
  document.getElementById('subpanel-pend-editor').style.display = 'none';
  document.getElementById('subpanel-pend-lista').style.display  = 'block';
  modalOrdenId = null;
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function clearEditSig() {
  const c = document.getElementById('e_sigCanvas');
  c.getContext('2d').clearRect(0,0,c.width,c.height);
}

function clearSigCierre() {
  const c = document.getElementById('sigCierre');
  c.getContext('2d').clearRect(0,0,c.width,c.height);
}

function leerEditorDatos() {
  const tareas = Array.from(document.getElementById('e_tbody_tareas').querySelectorAll('tr.tr-tarea-principal')).map(tr => {
    const ins = tr.querySelectorAll('input,select');
    const filaObs = tr.nextElementSibling; // la fila de observación fantasma, siempre justo debajo
    const obsInput = filaObs && filaObs.classList.contains('tr-tarea-obs') ? filaObs.querySelector('.input-obs-fantasma') : null;
    return { descripcion: ins[0]?.value||'',
             tiempoReal: ins[1]?.value||'', ok: ins[2]?.checked||false,
             responsable: ins[3]?.value||'', observacionFantasma: obsInput?.value||'' };
  }).filter(t => t.descripcion);

  const repuestos = Array.from(document.getElementById('e_tbody_repuestos').querySelectorAll('tr')).map(tr => {
    const ins = tr.querySelectorAll('input,select');
    return { codigo: ins[0]?.value||'', nombre: ins[1]?.value||'',
             cantidad: ins[2]?.value||'', unidades: ins[3]?.value||'und',
             costoUnitario: ins[4]?.value||'0' };
  }).filter(r => r.nombre);

  const insumos = Array.from(document.getElementById('e_tbody_insumos').querySelectorAll('tr')).map(tr => {
    const ins = tr.querySelectorAll('input,select');
    return { codigo: ins[0]?.value||'', nombre: ins[1]?.value||'',
             cantidad: ins[2]?.value||'', unidades: ins[3]?.value||'und',
             costoUnitario: ins[4]?.value||'0' };
  }).filter(i => i.nombre);

  const servicios = Array.from(document.getElementById('e_tbody_servicios').querySelectorAll('tr')).map(tr => {
    const ins = tr.querySelectorAll('input,select');
    return { codigo: ins[0]?.value||'', nombre: ins[1]?.value||'',
             cantidad: ins[2]?.value||'', unidades: ins[3]?.value||'und',
             costoUnitario: ins[4]?.value||'0' };
  }).filter(s => s.nombre);

  return {
    Title:             document.getElementById('e_descripcion').value.trim(),
    Equipo:            document.getElementById('e_equipo').value.trim(),
    TipoMantenimiento: document.getElementById('e_tipo').value,
    Prioridad:         document.getElementById('e_prioridad').value,
    SolicitadaPor:     document.getElementById('e_solicitadaPor').value.trim(),
    AutorizadaPor:     document.getElementById('e_autorizadaPor').value.trim(),
    Responsable:       document.getElementById('e_responsable').value.trim(),
    FechaInicio:       document.getElementById('e_fechaInicio').value,
    Supervisor:        document.getElementById('e_supervisor').value.trim(),
    FechaFin:          document.getElementById('e_fechaFin').value,
    MedidasSeguridad:  document.getElementById('e_seguridad').value.trim(),
    Observaciones:     document.getElementById('e_observaciones').value.trim(),
    tareas, repuestos, insumos, servicios,
  };
}

/** Tras un choque de ediciones: trae la orden como quedó en la hoja y la
 *  vuelve a abrir en el editor, con un aviso de quién la cambió. */
async function _abrirOrdenTrasConflicto(numeroOrden, quien) {
  [SH.ordenes, SH.tareas, SH.repuestos, SH.insumos, SH.servicios].forEach(h => _invalidarCacheHoja(h));
  try { await cargarOrdenes(); } catch (_) { /* se abre con lo que haya */ }
  const o = allOrdenes.find(x => x.NumeroOrden === numeroOrden);
  if (o) abrirModalCompletar(o.id || o.NumeroOrden);
  aviso('La orden ' + numeroOrden + ' se abrió con los cambios de ' + (quien || 'la otra persona') + '. Haz los tuyos y vuelve a guardar.', 'info');
}

async function guardarEdicion() {
  const alerta = document.getElementById('alertEditor');
  const datos  = leerEditorDatos();

  if (!datos.Title || !datos.Equipo) {
    alerta.className = 'alert alert-err show';
    alerta.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> Descripción y Equipo son obligatorios.';
    return;
  }

  const o = allOrdenes.find(x => String(x.id) === String(modalOrdenId) || x.NumeroOrden === modalOrdenId);

  // Si la orden YA estaba cerrada, ya descontó sus repuestos/insumos al
  // cerrarse. Guardamos cómo estaban ANTES de aplicar los cambios para, al
  // final, ajustar en el inventario solo la diferencia (ver más abajo). En una
  // orden todavía abierta no se toca nada: descontará al cerrarse.
  const estabaDescontada = !!o && ['Cerrada', 'Realizada'].includes(o.Estado);
  const materialesAntes = estabaDescontada
    ? { repuestos: JSON.parse(JSON.stringify(o.repuestos || [])), insumos: JSON.parse(JSON.stringify(o.insumos || [])) }
    : null;

  if (o) Object.assign(o, datos);

  // Nueva firma si se dibujó
  const nuevaFirma = sigDataUrl('e_sigCanvas');
  if (nuevaFirma && o) o.FirmaCreador = nuevaFirma;

  guardarLocal(); // 💾 Persistir en localStorage

  // Actualizar en Google Sheets. Si falla, se dice: el cambio quedó solo en
  // este equipo y al recargar se pierde.
  try {
    if (!googleAccessToken) throw new Error('no hay sesión');
    if (o && o.NumeroOrden) {
      const camposEdicion = {
        Title:             datos.Title,
        Equipo:            datos.Equipo,
        TipoMantenimiento: datos.TipoMantenimiento,
        Prioridad:         datos.Prioridad,
        SolicitadaPor:     datos.SolicitadaPor,
        AutorizadaPor:     datos.AutorizadaPor,
        Responsable:       datos.Responsable,
        FechaInicio:       datos.FechaInicio,
        Supervisor:        datos.Supervisor,
        FechaFin:          datos.FechaFin,
        MedidasSeguridad:  datos.MedidasSeguridad,
        Observaciones:     datos.Observaciones,
        tareas:            datos.tareas    || [],
        repuestos:         datos.repuestos || [],
        insumos:           datos.insumos   || [],
        servicios:         datos.servicios || [],
        FirmaCreador:      o.FirmaCreador || '',
      };
      try {
        await actualizarOrdenEnSheets(o.NumeroOrden, camposEdicion, { versionEsperada: _versionOrdenEnEditor });
      } catch (e) {
        // Otra persona guardó la orden mientras se editaba (auditoría D-03):
        // se pregunta en vez de borrar lo suyo sin aviso.
        if (!e.conflicto) throw e;
        const encima = await confirmarAccion({
          titulo: 'Otra persona cambió esta orden',
          texto: e.message + ' Si guardas, lo que hay en este editor reemplaza lo suyo. Si no, se abre la orden con sus cambios para que hagas los tuyos encima.',
          aceptar: 'Guardar mis cambios encima', cancelar: 'Ver sus cambios',
        });
        if (!encima) { await _abrirOrdenTrasConflicto(o.NumeroOrden, e.conflicto.por); return; }
        await actualizarOrdenEnSheets(o.NumeroOrden, camposEdicion, { versionEsperada: e.conflicto.en });
      }
      _versionOrdenEnEditor = o.ActualizadoEn || '';
      guardarLocal();
    }
  } catch(e) {
    alerta.className = 'alert alert-err show';
    alerta.textContent = 'No se guardó en Google Sheets (' + e.message + '). Los cambios quedaron solo en este equipo y se pierden al recargar: revisa la conexión y vuelve a tocar Guardar.';
    alerta.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // Si la orden ya había descontado (estaba cerrada) y cambiaron sus
  // repuestos/insumos, ajustar en el inventario SOLO la diferencia: descontar
  // lo que se agregó y devolver lo que se quitó. Sin esto, subir una cantidad
  // después de cerrar mostraba el número nuevo pero el inventario se quedaba
  // con el viejo (y bajarla no devolvía nada).
  let resumenAjuste = '';
  if (estabaDescontada && o && _materialesCambiaron(materialesAntes, { repuestos: o.repuestos, insumos: o.insumos })) {
    try {
      alerta.className = 'alert show';
      alerta.textContent = 'Ajustando el inventario con los cambios...';
      resumenAjuste = _resumenAjusteEdicionInventario(await _ajustarInventarioPorEdicionOrden(o, materialesAntes));
    } catch (e) { console.warn('No se pudo ajustar el inventario por la edición:', e.message); }
  }

  alerta.className = 'alert alert-ok show';
  alerta.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Cambios guardados correctamente.'
    + (resumenAjuste ? '<div style="margin-top:6px;font-weight:400;white-space:pre-line">' + esc(resumenAjuste) + '</div>' : '');
  setTimeout(() => { alerta.className = 'alert'; }, resumenAjuste ? 6000 : 3000);
}

/** Convierte un texto de tiempo tipo "2h 30min", "1h", "45min" o solo "3"
 *  (se asume horas) a minutos totales — tolera los formatos que la gente
 *  ya escribe a mano en el campo de Tiempo Real de cada tarea. */
function _parsearTiempoAMinutos(texto) {
  if (!texto) return 0;
  texto = texto.toString().toLowerCase().trim();
  const mHoras = texto.match(/(\d+(?:[.,]\d+)?)\s*h/);
  const mMin   = texto.match(/(\d+(?:[.,]\d+)?)\s*m/);
  let horas = 0, minutos = 0;
  if (mHoras) horas = parseFloat(mHoras[1].replace(',','.'));
  if (mMin)   minutos = parseFloat(mMin[1].replace(',','.'));
  if (!mHoras && !mMin) {
    const soloNumero = parseFloat(texto.replace(',','.'));
    if (!isNaN(soloNumero)) horas = soloNumero;
  }
  return Math.round(horas * 60 + minutos);
}

function _formatearMinutosATiempo(totalMinutos) {
  if (!totalMinutos) return '0min';
  const h = Math.floor(totalMinutos / 60);
  const m = Math.round(totalMinutos % 60);
  if (h > 0 && m > 0) return `${h}h ${m}min`;
  if (h > 0) return `${h}h`;
  return `${m}min`;
}

/** Suma el "Tiempo Real" de todas las tareas y el costo de todos los
 *  repuestos/insumos de la orden, y llena Tiempo Total y Costo Total del
 *  cierre automáticamente — la persona los puede ajustar a mano si hace
 *  falta, esto solo deja un punto de partida ya calculado. */
function autocalcularCierre() {
  const filasTarea = document.querySelectorAll('#e_tbody_tareas tr.tr-tarea-principal');
  let minutosTotal = 0;
  filasTarea.forEach(tr => {
    const ins = tr.querySelectorAll('input,select');
    minutosTotal += _parsearTiempoAMinutos(ins[1]?.value); // [1] = Tiempo Real de la tarea
  });
  const campoTiempo = document.getElementById('mTiempoReal');
  if (campoTiempo) campoTiempo.value = _formatearMinutosATiempo(minutosTotal);

  let costoTotal = 0;
  ['e_tbody_repuestos','e_tbody_insumos','e_tbody_servicios'].forEach(tbodyId => {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    Array.from(tbody.querySelectorAll('tr')).forEach(tr => {
      const ins = tr.querySelectorAll('input,select');
      const cantidad  = parseFloat(ins[2]?.value) || 0; // [2] = Cantidad
      const costoUnit = parseFloat(ins[4]?.value) || 0; // [4] = Costo Unitario
      costoTotal += cantidad * costoUnit;
    });
  });
  const campoCosto = document.getElementById('mCostoReal');
  if (campoCosto) campoCosto.value = costoTotal.toFixed(2);
}

/** Antes de cerrar una orden, revisa que haya stock suficiente en el
 *  inventario de la sede para cada repuesto/insumo que la orden va a
 *  descontar (misma coincidencia por código o nombre que usa el descuento
 *  automático). Si algo pide más de lo disponible, lo reporta — esto se
 *  usa para BLOQUEAR el cierre antes de guardar nada, no después. */
async function verificarStockSuficiente(o) {
  const items = [
    ...(Array.isArray(o.repuestos) ? o.repuestos : []),
    ...(Array.isArray(o.insumos)   ? o.insumos   : []),
  ].filter(it => (it.nombre || it.codigo) && Number(it.cantidad) > 0);

  const faltantes = [];
  if (!items.length) return faltantes;

  let stock;
  try {
    stock = await obtenerStockInventarioDirecto(operacionActual);
  } catch (e) {
    return faltantes; // si ni se puede consultar el inventario, no bloquea — mismo criterio que el descuento automático
  }

  const porCodigo = new Map();
  const porNombre = new Map();
  (stock || []).forEach(p => {
    if (p.codigo) porCodigo.set(String(p.codigo).trim().toLowerCase(), p);
    if (p.nombre) porNombre.set(String(p.nombre).trim().toLowerCase(), p);
  });

  // Se suma por producto: si el mismo repuesto viene en dos filas (o como
  // repuesto y como insumo), cada fila por separado cabía en el stock pero
  // juntas no, y el segundo descuento fallaba con la orden ya cerrada.
  const pedidoPorProducto = new Map();
  for (const it of items) {
    const codigoBuscado = (it.codigo || '').trim().toLowerCase();
    const nombreBuscado = (it.nombre || '').trim().toLowerCase();
    const producto = (codigoBuscado && porCodigo.get(codigoBuscado))
                   || (nombreBuscado && porNombre.get(nombreBuscado))
                   || null;
    if (!producto) continue; // no está en inventario — no bloquea, mismo criterio de siempre
    const k = String(producto.codigo);
    const prev = pedidoPorProducto.get(k) || { producto, pedido: 0 };
    prev.pedido += Number(it.cantidad) || 0;
    pedidoPorProducto.set(k, prev);
  }
  pedidoPorProducto.forEach(({ producto, pedido }) => {
    if (pedido > producto.cantidad) {
      faltantes.push({ nombre: producto.nombre || producto.codigo, pedido: Math.round(pedido * 100) / 100, disponible: producto.cantidad });
    }
  });
  return faltantes;
}

async function guardarCierre() {
  autocalcularCierre(); // recalcula con los datos más recientes, por si se agregó algo después de abrir
  const fechaEj  = document.getElementById('mFechaEjecucion').value;
  const ejecutor = document.getElementById('mEjecutadoPor').value.trim();
  const obs      = document.getElementById('mObsCierre').value.trim();
  const alerta   = document.getElementById('alertEditor');

  if (!fechaEj || !ejecutor || !obs) {
    alerta.className = 'alert alert-err show';
    alerta.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> En la sección de Cierre: Fecha, Ejecutado por y Observaciones son obligatorios.';
    document.getElementById('mObsCierre').scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  // Guardar todos los cambios del editor directamente
  const datos = leerEditorDatos();
  const o = allOrdenes.find(x => String(x.id) === String(modalOrdenId) || x.NumeroOrden === modalOrdenId);
  let resumenInventario = '';
  if (o) {
    const yaEstabaCerrada = o.Estado === 'Cerrada';

    // Lo que la sede exige para cerrar (Configuración → Automatización).
    const falta = !yaEstabaCerrada && typeof _autoFaltaParaCerrar === 'function' ? _autoFaltaParaCerrar({ ...o, ...datos }, {
      firma: sigDataUrl('sigCierre'), horas: document.getElementById('mHorasEquipo').value, tiempo: document.getElementById('mTiempoReal').value, ..._autoTareasDelEditor() }) : '';
    // El modo y la causa de la falla (catálogo de fallas de la sede).
    const falla = typeof _actFallaDelCierre === 'function' ? _actFallaDelCierre({ ...o, ...datos }) : {};
    if (falta || falla.error) {
      alerta.className = 'alert alert-err show';
      alerta.textContent = falta || falla.error;
      alerta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    // Antes de cerrar (solo la primera vez), verificar que haya stock
    // suficiente para cada repuesto/insumo — si algo pide más de lo que
    // hay disponible, NO se deja cerrar la orden.
    if (!yaEstabaCerrada) {
      alerta.className = 'alert alert-err show';
      alerta.textContent = 'Verificando stock disponible en inventario...';
      const faltantes = await verificarStockSuficiente({ ...o, ...datos });
      if (faltantes.length) {
        alerta.className = 'alert alert-err show';
        alerta.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> No se puede cerrar la orden — stock insuficiente en inventario: ' +
          faltantes.map(f => `${esc(f.nombre)} (pediste ${esc(f.pedido)}, solo hay ${esc(f.disponible)})`).join(' · ');
        alerta.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return;
      }
      alerta.className = '';
      alerta.textContent = '';
    }

    // Copia de cómo estaba la orden, para dejarla igual si Google no recibe
    // el cierre.
    const antes = JSON.parse(JSON.stringify(o));

    Object.assign(o, datos);
    const nuevaFirma = sigDataUrl('e_sigCanvas');
    if (nuevaFirma) o.FirmaCreador = nuevaFirma;

    // Aplicar cierre
    const costoReal   = parseFloat(document.getElementById('mCostoReal').value) || 0;
    const tiempoReal  = document.getElementById('mTiempoReal').value;
    const horasEquipo = document.getElementById('mHorasEquipo').value;
    const firmaCierre = sigDataUrl('sigCierre');

    o.Estado       = 'Cerrada';
    o.FechaCierre  = fechaEj;
    o.EjecutadoPor = ejecutor;
    o.ObsCierre    = obs;
    o.CostoReal    = costoReal;
    o.TiempoReal   = tiempoReal;
    o.HorasEquipo  = horasEquipo;
    if (firmaCierre) o.FirmaCierre = firmaCierre;
    if (falla.ModoFalla !== undefined) { o.ModoFalla = falla.ModoFalla; o.CausaFalla = falla.CausaFalla; }

    guardarLocal();

    try {
      if (!googleAccessToken) throw new Error('no hay sesión');
      if (o.NumeroOrden) {
        await actualizarOrdenEnSheets(o.NumeroOrden, {
          Estado:       'Cerrada',
          EjecutadoPor: ejecutor,
          ObsCierre:    obs,
          CostoReal:    costoReal,
          FechaCierre:  fechaEj,
          TiempoReal:   tiempoReal,
          HorasEquipo:  horasEquipo,
          ModoFalla:    o.ModoFalla || '',
          CausaFalla:   o.CausaFalla || '',
          tareas:       o.tareas    || [],
          repuestos:    o.repuestos || [],
          insumos:      o.insumos   || [],
          servicios:    o.servicios || [],
          FirmaCreador: o.FirmaCreador || '',
          FirmaCierre:  o.FirmaCierre || '',
        });
      }
    } catch(e) {
      // Google no recibió el cierre: la orden vuelve a como estaba en este
      // equipo y NO se descuenta nada del inventario (antes se descontaba
      // igual, y al recargar la orden aparecía abierta; cerrarla otra vez
      // descontaba dos veces). El formulario queda lleno para reintentar.
      Object.keys(o).forEach(k => { if (!(k in antes)) delete o[k]; });
      Object.assign(o, antes);
      guardarLocal();
      alerta.className = 'alert alert-err show';
      alerta.textContent = 'No se pudo cerrar la orden en Google Sheets (' + e.message + '). No se descontó nada del inventario. Revisa la conexión y vuelve a tocar Cerrar.';
      alerta.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }

    // Descontar repuestos/insumos del inventario — solo la primera vez que se cierra
    if (!yaEstabaCerrada) {
      try {
        const res = await descontarInventarioPorCierreOrden(o);
        resumenInventario = _resumenDescuentoInventario(res);
      } catch(e) { console.warn('No se pudo descontar del inventario:', e.message); }
    } else if (_materialesCambiaron(antes, { repuestos: o.repuestos, insumos: o.insumos })) {
      // Ya estaba cerrada (por ejemplo, la marcaron "Realizada" mientras este
      // editor seguía abierto): ya descontó, así que solo se ajusta la
      // diferencia con lo que cambió aquí, igual que en guardarEdicion.
      try {
        resumenInventario = _resumenAjusteEdicionInventario(await _ajustarInventarioPorEdicionOrden(o, antes));
      } catch(e) { console.warn('No se pudo ajustar el inventario por la edición:', e.message); }
    }
  }

  alerta.className = 'alert alert-ok show';
  alerta.textContent = 'Orden marcada como Realizada exitosamente.' + (resumenInventario ? '\n' + resumenInventario : '');

  setTimeout(() => {
    volverListaPendientes();
    actualizarContadorTab();
    renderPendientes();
  }, resumenInventario ? 3200 : 1400);
}

/* ══════════════════════════════════════════════
   ENTREGA DE DOCUMENTOS IMPRIMIBLES (PDF)
══════════════════════════════════════════════ */

/** ¿Estamos en un celular/tablet? En esos navegadores la pestaña nueva con
 *  una URL blob: no se puede imprimir: Chrome de Android la manda al visor
 *  de descargas o la deja en blanco, y Safari de iOS bloquea la navegación.
 *  Por eso ahí el documento se muestra dentro de la propia app. */
function _esNavegadorMovil() {
  return /Android|iPhone|iPad|iPod|Mobile|Silk/i.test(navigator.userAgent || '')
      || (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.platform || ''));
}

/** Devuelve la posición de la "}" que cierra el bloque abierto en `desde`. */
function _finDeBloqueCss(css, desde) {
  let nivel = 1;
  for (let i = desde; i < css.length; i++) {
    if (css[i] === '{') nivel++;
    else if (css[i] === '}' && --nivel === 0) return i;
  }
  return css.length;
}

/** Encierra el CSS del documento dentro del visor: cada selector queda
 *  prefijado y `body` pasa a ser la hoja. Así el documento se puede pegar
 *  en la misma página sin dañar el estilo de la app. */
function _scopearCss(css, scope) {
  let salida = '', i = 0;
  while (i < css.length) {
    const resto = css.slice(i);
    const media = /^\s*(@media[^{]*)\{/.exec(resto);
    if (media) {
      const inicio = i + media[0].length;
      const fin = _finDeBloqueCss(css, inicio);
      salida += media[1] + '{' + _scopearCss(css.slice(inicio, fin), scope) + '}';
      i = fin + 1;
      continue;
    }
    const regla = /^([^{}]*)\{/.exec(resto);
    if (!regla) break;
    const inicio = i + regla[0].length;
    const fin = _finDeBloqueCss(css, inicio);
    const selectores = regla[1].split(',').map(s => {
      s = s.trim();
      if (!s) return '';
      return (s === 'body' || s === 'html') ? scope : scope + ' ' + s;
    }).filter(Boolean).join(', ');
    if (selectores) salida += selectores + '{' + css.slice(inicio, fin) + '}';
    i = fin + 1;
  }
  return salida;
}

/** Muestra el documento a pantalla completa dentro de la app, con un botón
 *  "Descargar PDF". El documento se pega en la propia página (no en un
 *  iframe: los celulares imprimen el iframe recortado a lo que se ve) y la
 *  impresión se dispara desde el toque del usuario, que es lo único que los
 *  navegadores de celular respetan siempre. */
function _mostrarDocumentoEnVisor(htmlTexto, mensaje = '') {
  const titulo = (htmlTexto.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || 'Documento';
  const cssDoc = [...htmlTexto.matchAll(/<style[^>]*>([\s\S]*?)<\/style>/gi)].map(m => m[1]).join('\n');
  const cuerpo = ((htmlTexto.match(/<body[^>]*>([\s\S]*)<\/body>/i) || [null, htmlTexto])[1] || '')
    .replace(/<script[\s\S]*?<\/script>/gi, '');

  const overlay = document.createElement('div');
  overlay.className = 'visor-doc';
  overlay.innerHTML = `
    <div class="visor-doc-barra">
      <span class="visor-doc-titulo">${esc(titulo)}</span>
      <button class="btn btn-success" type="button" data-accion="imprimir">Descargar PDF</button>
      <button class="btn btn-secondary" type="button" data-accion="cerrar">Cerrar</button>
    </div>
    <div class="visor-doc-hoja"></div>`;

  const estilo = document.createElement('style');
  estilo.textContent = _scopearCss(cssDoc, '.visor-doc-hoja');
  overlay.appendChild(estilo);
  overlay.querySelector('.visor-doc-hoja').innerHTML = cuerpo;

  document.body.appendChild(overlay);
  document.body.classList.add('imprimiendo-doc');

  overlay.querySelector('[data-accion="cerrar"]').onclick = () => {
    overlay.remove();
    document.body.classList.remove('imprimiendo-doc');
  };
  const boton = overlay.querySelector('[data-accion="imprimir"]');
  if (_esIPhoneOIPad()) { _prepararPdfEnVisor(overlay, boton, titulo, mensaje); return; }
  boton.onclick = () => {
    // El @media print deja solo la hoja: la barra y el resto de la app se
    // ocultan, así que imprimir la página entrega justo el documento.
    try { window.print(); }
    catch (e) { alert('No se pudo abrir la impresión: ' + e.message); }
  };
}

/* ── PDF en iPhone y iPad ──
   En la app instalada en la pantalla de inicio, Safari no imprime:
   window.print() no hace nada y "Descargar PDF" parecía muerto (diciembre
   de 2026, con la entrega de turno). En iPhone y iPad el PDF se arma aquí
   mismo (html2pdf, en vendor/, que se trae la primera vez que hace falta y
   después queda guardado) apenas se abre el visor, y el botón lo entrega
   con "Compartir" de Apple: Guardar en Archivos, WhatsApp, correo…
   Se prepara antes del toque porque Safari solo abre "Compartir" en el
   momento mismo de tocar. */
let _cargaLibreriaPdf = null;
function _cargarLibreriaPdf() {
  if (typeof html2pdf !== 'undefined') return Promise.resolve(true);
  if (!_cargaLibreriaPdf) {
    _cargaLibreriaPdf = new Promise(listo => {
      const s = document.createElement('script');
      s.src = 'vendor/html2pdf-0.10.2.bundle.min.js';
      s.onload = () => listo(true);
      s.onerror = () => { s.remove(); _cargaLibreriaPdf = null; listo(false); };
      document.head.appendChild(s);
    });
  }
  return _cargaLibreriaPdf;
}

/** ¿iPhone o iPad? (el iPad nuevo se presenta como Mac con pantalla táctil). */
function _esIPhoneOIPad() {
  return /iPhone|iPad|iPod/i.test(navigator.userAgent || '')
      || (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.platform || ''));
}

/** El nombre del archivo: el título del documento en letras simples (sin
 *  tildes, la raya como guion y sin los signos que un sistema de archivos no
 *  acepta): con tildes o rayas, algunos navegadores descartan el nombre y el
 *  archivo sale como "download". */
function _nombreArchivoPdf(titulo) {
  const texto = new DOMParser().parseFromString(titulo, 'text/html').documentElement.textContent || 'Documento';
  return texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2013\u2014]/g, '-').replace(/[^\x20-\x7E]/g, '')
    .replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim().slice(0, 120) + '.pdf';
}

/** El PDF (A4) de la hoja del visor, con los saltos de página del documento.
 *  Se dibuja una copia: html2pdf la pone a ancho de hoja A4 (en el celular
 *  la hoja del visor mide lo que mide la pantalla y el PDF saldría angosto)
 *  y sin el desplazamiento de la pantalla, que la correría a un lado. */
async function _pdfDeHoja(hoja, nombre) {
  if (!(await _cargarLibreriaPdf())) throw new Error('no se pudo cargar el generador de PDF; revisa la conexión');
  const copia = hoja.cloneNode(true);
  copia.style.cssText = 'width:auto;padding:0;overflow:visible;flex:none;background:#fff';
  const blob = await html2pdf().set({
    margin: [10, 10, 12, 10], filename: nombre,
    image: { type: 'jpeg', quality: 0.95 },
    // La ventana con que se dibuja mide lo que el área útil de la hoja A4
    // (190 mm = 718 px): más ancha, la hoja queda centrada y sale corrida.
    html2canvas: { scale: 2, backgroundColor: '#ffffff', scrollX: 0, scrollY: 0, windowWidth: 718 },
    jsPDF: { unit: 'mm', format: 'a4', orientation: 'portrait' },
    pagebreak: { mode: ['css', 'legacy'], avoid: ['tr', 'img'] },
  }).from(copia).outputPdf('blob');
  return new File([blob], nombre, { type: 'application/pdf' });
}

/** Entrega el PDF con "Compartir" si el celular deja compartir archivos; si
 *  no, como descarga. Cerrar "Compartir" sin elegir nada no es un error.
 *  `mensaje`, si lo hay, va como texto junto al archivo: WhatsApp lo pone
 *  debajo del PDF (sin él, pone solo el nombre del archivo). */
async function _entregarPdf(archivo, mensaje = '') {
  if (navigator.canShare && navigator.canShare({ files: [archivo] })) {
    const datos = { files: [archivo], title: archivo.name };
    if (mensaje) datos.text = mensaje;
    try { await navigator.share(datos); }
    catch (e) { if (e.name !== 'AbortError') throw e; }
    return;
  }
  const url = URL.createObjectURL(archivo);
  const a = document.createElement('a');
  a.href = url; a.download = archivo.name;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

/** El botón del visor en iPhone y iPad: "Preparando PDF…" mientras se arma y
 *  "Descargar PDF" cuando está listo. Si no se pudo (sin conexión la primera
 *  vez), tocarlo lo vuelve a intentar. */
function _prepararPdfEnVisor(overlay, boton, titulo, mensaje = '') {
  const nombre = _nombreArchivoPdf(titulo);
  let archivo = null, preparando = null;
  const preparar = () => {
    boton.disabled = true; boton.textContent = 'Preparando PDF…';
    preparando = _pdfDeHoja(overlay.querySelector('.visor-doc-hoja'), nombre)
      .then(f => { archivo = f; boton.textContent = 'Descargar PDF'; })
      .catch(e => {
        boton.textContent = 'Reintentar PDF';
        if (typeof _reportarError === 'function') _reportarError('PDF en iPhone', e);
        if (overlay.isConnected) alert('No se pudo preparar el PDF: ' + e.message + '.');
      })
      .finally(() => { boton.disabled = false; preparando = null; });
  };
  boton.onclick = () => {
    if (preparando) return;
    if (!archivo) { preparar(); return; }
    _entregarPdf(archivo, mensaje).catch(e => alert('No se pudo entregar el PDF: ' + e.message));
  };
  preparar();
}

/** Punto único por donde salen TODOS los PDF del sistema: en computador
 *  abre la pestaña ya reservada con el documento (auto-imprime), y en
 *  celular usa el visor interno con botón de descarga. `mensaje` es el texto
 *  que acompaña el PDF al compartirlo desde el iPhone (hoy lo traen el informe
 *  de Actividades Diarias y las entregas de turno, la de Zipaquirá y la de la
 *  sala de Zipaquirá 2). */
/* Los documentos para imprimir son papel: van siempre con la paleta clara de
   la marca. En la ventana nueva las variables de la app (var(--brand)...) no
   existen, y los títulos de los reportes técnicos salían negros y los bordes
   no se veían; en el visor del celular, con el modo oscuro puesto, salía
   texto claro sobre la hoja blanca. Va en "body" para que el visor, que
   cambia body por su hoja, la aplique ahí. */
const CSS_PALETA_PAPEL = 'body{--brand:#02457A;--brand-fondo:#02457A;--brand-dark:#001848;--brand-light:#D6EBEE;--brand-mid:#97CADB;'
  + '--accent:#018ABE;--accent2:#2f9e52;--warn:#d9663f;--danger:#c62828;--pending:#8a8785;--surface:#ffffff;'
  + '--surface2:#f2f5f9;--bg:#f6f8fb;--border:#e6eaf1;--text:#2b2e33;--text2:#666b73;--text3:#6b7079;'
  + '--estado-ok-bg:#e6f4ea;--estado-ok-tx:#137638;--estado-alerta-bg:#fff4e0;--estado-alerta-tx:#b45309;'
  + '--estado-peligro-bg:#fde8e8;--estado-peligro-tx:#b91c1c;--nota-bg:#fffbea;--nota-borde:#d4a72c;--nota-tx:#7c5c00}'
  // Lo que en la app es solo para el lector de pantalla tampoco va en el papel.
  + '.solo-lector{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0);white-space:nowrap}';

function _conPaletaDePapel(htmlTexto) {
  const estilo = '<style>' + CSS_PALETA_PAPEL + '</style>';
  return /<head[^>]*>/i.test(htmlTexto) ? htmlTexto.replace(/<head[^>]*>/i, m => m + estilo) : estilo + htmlTexto;
}

function _entregarDocumentoImprimible(htmlTexto, ventana, mensaje = '') {
  htmlTexto = _conPaletaDePapel(htmlTexto);
  if (ventana && !_esNavegadorMovil()) {
    const url = URL.createObjectURL(new Blob([htmlTexto], { type: 'text/html;charset=utf-8' }));
    ventana.location.href = url;
    setTimeout(() => URL.revokeObjectURL(url), 60000);
    return;
  }
  if (ventana) { try { ventana.close(); } catch (e) { /* la ventana ya se cerró */ } }
  _mostrarDocumentoEnVisor(htmlTexto, mensaje);
}

/** Tareas, repuestos, insumos y servicios de una orden, como tablas para el
 *  PDF/impresión — lo mismo que se ve en el detalle de la orden. La
 *  observación interna de cada tarea NO va: es una nota para el equipo y no
 *  hace parte del reporte que se comparte. */
function _tablasOrdenParaPdf(o) {
  const lista = v => {
    if (Array.isArray(v)) return v;
    if (typeof v === 'string') { try { const x = JSON.parse(v); return Array.isArray(x) ? x : []; } catch (e) { return []; } }
    return [];
  };
  const tareas = lista(o.tareas).filter(t => (t.descripcion || '').trim() || (t.responsable || '').trim());
  let htmlTexto = '<div class="section-title">Tareas</div>';
  htmlTexto += tareas.length
    ? '<table><thead><tr><th>Descripción</th><th>T. real</th><th style="text-align:center">Hecha</th><th>Responsable</th></tr></thead><tbody>'
      + tareas.map(t => `<tr><td>${esc(t.descripcion || '—')}</td><td>${esc(t.tiempoReal || '—')}</td>`
        + `<td style="text-align:center">${t.ok ? 'Sí' : 'No'}</td><td>${esc(t.responsable || '—')}</td></tr>`).join('')
      + '</tbody></table>'
    : '<div style="padding:8px 10px;color:#888;font-style:italic;margin-bottom:16px">No se registraron tareas.</div>';

  const materiales = (titulo, items) => {
    items = items.filter(i => (i.nombre || '').trim() || (i.codigo || '').trim());
    if (!items.length) return '';
    let total = 0;
    const filas = items.map(i => {
      const cant = Number(i.cantidad || 0), costo = Number(i.costoUnitario || i.costoUnit || 0);
      total += cant * costo;
      return `<tr><td>${esc(i.codigo || '—')}</td><td>${esc(i.nombre || '—')}</td><td style="text-align:right">${esc(String(i.cantidad || 0))}</td>`
        + `<td>${esc(i.unidades || 'und')}</td><td style="text-align:right">${fmtCOP(costo)}</td><td style="text-align:right">${fmtCOP(cant * costo)}</td></tr>`;
    }).join('');
    return `<div class="section-title">${titulo}</div><table><thead><tr><th>Código</th><th>Nombre</th><th style="text-align:right">Cant.</th>`
      + `<th>Unidad</th><th style="text-align:right">Costo unit.</th><th style="text-align:right">Subtotal</th></tr></thead><tbody>${filas}`
      + `<tr><td colspan="5" style="text-align:right;font-weight:700">Total</td><td style="text-align:right;font-weight:700">${fmtCOP(total)}</td></tr></tbody></table>`;
  };
  return htmlTexto + materiales('Repuestos', lista(o.repuestos)) + materiales('Insumos', lista(o.insumos)) + materiales('Servicios', lista(o.servicios));
}

/* ══════════════════════════════════════════════
   DESCARGAR PDF DE ORDEN REALIZADA
══════════════════════════════════════════════ */
async function descargarOrdenPDF(id) {
  const o = allOrdenes.find(x => String(x.id) === String(id) || x.NumeroOrden === id);
  if (!o) return;

  // En computador abrimos la pestaña YA (antes de cualquier "await"): si se
  // abre después de esperar datos, el navegador la bloquea como pop-up. En
  // celular no se abre pestaña — el documento va al visor interno.
  const ventana = _esNavegadorMovil() ? null : window.open('', '_blank');

  // Traer cada foto como data:URL ANTES de armar el documento, para que
  // quede embebida en el archivo descargado (igual que las firmas) y se
  // vea aunque luego se abra sin internet.
  let fotosHtml = '';
  if (Array.isArray(o.fotos) && o.fotos.length) {
    const fotosConDataUrl = await Promise.all(
      o.fotos.map(async f => ({ ...f, dataUrl: await _obtenerDataUrlFoto(f.driveFileId) }))
    );
    fotosHtml = `<div class="section-title">Registro Fotográfico</div>
<div style="display:flex;flex-wrap:wrap;gap:14px;margin-bottom:16px">
  ${fotosConDataUrl.map(f => `
    <div style="width:260px;text-align:center;page-break-inside:avoid">
      <div style="width:100%;height:220px;border:1px solid #ddd;border-radius:6px;background:var(--surface);display:flex;align-items:center;justify-content:center;overflow:hidden">
        ${f.dataUrl
          ? `<img src="${f.dataUrl}" style="max-width:100%;max-height:100%;object-fit:contain">`
          : `<span style="font-size:11px;color:var(--danger);display:inline-flex;align-items:center;gap:4px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> No se pudo cargar esta foto${_htmlMotivoFotoFallida(f.driveFileId)}</span>`}
      </div>
      ${f.tareaDescripcion ? `<div style="font-size:10px;color:#666;margin-top:4px">${esc(f.tareaDescripcion)}</div>` : ''}
    </div>`).join('')}
</div>`;
  }

  // El diseño del PDF de la sede (Configuración → Informes y tableros).
  const cfg = typeof _infPdfDe === 'function' ? _infPdfDe() : null;
  _entregarDocumentoImprimible(_htmlOrdenPdf(o, fotosHtml, cfg), ventana);
}

/** Una sección de datos del PDF: título y pares etiqueta / valor (ya escapados). */
function _pdfCaja(titulo, campos) {
  return `<div class="section-title">${titulo}</div>
<div class="grid">
${campos.map(([etiqueta, valor]) => `  <div class="field"><div class="label">${etiqueta}</div><div class="val">${valor}</div></div>`).join('\n')}
</div>`;
}

function _pdfTexto(titulo, texto) {
  return `<div class="section-title">${titulo}</div>
<div style="padding:10px;background:#f5f5f5;border-radius:6px;margin-bottom:16px;white-space:pre-wrap;font-size:12px">${esc(texto || '—')}</div>`;
}

/** Las secciones del PDF de la orden que el diseño de la sede deja ver. */
function _pdfSeccionesOrden(o, fotosHtml, ver) {
  const t = v => esc(v || '—');
  const partes = [];
  if (ver('identificacion')) partes.push(_pdfCaja('Identificación', [['Descripción', t(o.Title)], ['Equipo / Activo', t(o.Equipo)], ['Tipo de mantenimiento', t(o.TipoMantenimiento)],
    ['Prioridad', t(o.Prioridad)], ['Solicitada por', t(o.SolicitadaPor)], ['Autorizada por', t(o.AutorizadaPor)]]));
  if (ver('responsables')) partes.push(_pdfCaja('Responsables y Fechas', [['Responsable', t(o.Responsable)], ['Fecha inicio', fmtFecha(o.FechaInicio)],
    ['Supervisor', t(o.Supervisor)], ['Fecha fin estimada', fmtFecha(o.FechaFin)]]));
  if (ver('cierre')) partes.push(_pdfCaja('Ejecución y Cierre', [['Ejecutado por', t(o.EjecutadoPor || o.Responsable)], ['Fecha de cierre', fmtFecha(o.FechaCierre || o.FechaFin)],
    ['Tiempo real empleado', t(o.TiempoReal)], ['Costo real total', o.CostoReal ? '$' + Number(o.CostoReal).toLocaleString('es-CO') : '—']]));
  if (ver('falla') && (o.ModoFalla || o.CausaFalla)) partes.push(_pdfCaja('Falla', [['Modo de falla', t(o.ModoFalla)], ['Causa', t(o.CausaFalla)]]));
  if (ver('tablas')) partes.push(_tablasOrdenParaPdf(o));
  if (ver('observaciones')) partes.push(_pdfTexto('Observaciones de cierre', o.ObsCierre || o.Observaciones));
  if (ver('seguridad')) partes.push(_pdfTexto('Medidas de Seguridad', o.MedidasSeguridad));
  if (ver('fotos')) partes.push(fotosHtml);
  if (ver('firmas')) partes.push(_bloqueFirmaPdf(o, 'FirmaCreador', 'Firma del solicitante') + _bloqueFirmaPdf(o, 'FirmaCierre', 'Firma del técnico ejecutor'));
  return partes.join('\n\n');
}

/** El documento de una orden (para imprimir o guardar en PDF). Con `cfg`
 *  (el diseño de la sede, ya revisado: el color es uno de la lista) cambian
 *  el título, el encabezado, el código, el color, el pie y las secciones. */
function _htmlOrdenPdf(o, fotosHtml = '', cfg = null) {
  const ver = k => !cfg || cfg.secciones[k] !== false;
  const color = cfg ? cfg.color : '#02457A';
  // La sede va en el documento: Zipaquirá 1 y 2 tienen equipos con el mismo
  // nombre (CA1, CB1…), y un PDF reenviado o impreso no decía de cuál era.
  const nombreSede = OPERACIONES[operacionActual]?.nombre || '';
  return `<!DOCTYPE html><html lang="es"><head>
<meta charset="UTF-8">
<title>Orden ${esc(o.NumeroOrden)}${nombreSede ? ' — ' + esc(nombreSede) : ''}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;color:#222;margin:0;padding:24px}
  h1{font-size:18px;color:${color};margin-bottom:4px}
  .encabezado{font-size:12px;font-weight:700;color:#444;margin-bottom:2px}
  .sub{font-size:11px;color:#666;margin-bottom:20px}
  table{width:100%;border-collapse:collapse;margin-bottom:16px}
  th{background:${color};color:#fff;padding:6px 10px;text-align:left;font-size:11px;text-transform:uppercase}
  td{padding:6px 10px;border-bottom:1px solid #eee;font-size:12px}
  .label{font-size:10px;color:#888;text-transform:uppercase;font-weight:700;margin-bottom:2px}
  .val{font-size:13px;font-weight:600;color:#222}
  .grid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:16px}
  .field{padding:8px;background:#f5f5f5;border-radius:6px}
  .section-title{background:#f1f3f6;color:${color};font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:6px 10px;margin-bottom:10px;border-left:3px solid ${color}}
  .badge{display:inline-block;padding:2px 10px;border-radius:12px;font-size:11px;font-weight:700;background:#dff6dd;color:var(--estado-ok-tx)}
  .footer{margin-top:30px;padding-top:10px;border-top:1px solid #ddd;font-size:10px;color:#aaa;text-align:center}
  @media print{body{padding:0}}
</style>
</head><body>
${cfg && cfg.encabezado ? `<div class="encabezado">${esc(cfg.encabezado)}</div>` : ''}
<h1>${esc(cfg ? cfg.titulo : 'Orden de Trabajo')} — ${esc(o.NumeroOrden||'—')}</h1>
<div class="sub">${nombreSede ? '<b>' + esc(nombreSede) + '</b> · ' : ''}${cfg && cfg.codigo ? esc(cfg.codigo) + ' · ' : ''}Generada el ${new Date().toLocaleString('es-CO')} · <span class="badge">${esc(o.Estado)}</span></div>

${_pdfSeccionesOrden(o, fotosHtml, ver)}

<div class="footer">${cfg && cfg.pie ? esc(cfg.pie) + '<br>' : ''}${esc(o.NumeroOrden||'—')}${nombreSede ? ' · ' + esc(nombreSede) : ''} · Sistema de Órdenes de Trabajo · ${new Date().toLocaleString('es-CO')}</div>
<script>window.onload=()=>window.print()<\/script>
</body></html>`;
}

/* ══════════════════════════════════════════════
   EXPORTAR CSV DE REALIZADAS
══════════════════════════════════════════════ */
function exportarRealizadasCSV() {
  const realizadas = allOrdenes.filter(o => ['Cerrada','Realizada','Rechazada'].includes(o.Estado));
  if (!realizadas.length) { alert('No hay órdenes realizadas para exportar.'); return; }
  _descargarCsvOrdenes(realizadas, 'ordenes_realizadas_' + _isoLocal(new Date()) + '.csv');
}

/** Arma y descarga el CSV de una lista de órdenes (separado por ";" y con
 *  BOM, para que Excel en español lo abra con tildes y en columnas). Un
 *  texto que empiece por = + - @ se antepone con ' para que Excel no lo
 *  ejecute como fórmula. */
function _descargarCsvOrdenes(ordenes, nombreArchivo) {
  const cols = ['NumeroOrden','Title','Equipo','TipoMantenimiento','Prioridad','Estado',
                 'SolicitadaPor','Responsable','EjecutadoPor','FechaInicio','FechaCierre',
                 'TiempoReal','CostoReal','ObsCierre'];
  const celda = v => {
    let t = String(v ?? '');
    if (/^[=+\-@]/.test(t)) t = "'" + t;
    return '"' + t.replace(/"/g, '""') + '"';
  };
  const header = cols.join(';');
  const rows = ordenes.map(o => cols.map(c => celda(o[c])).join(';'));
  const csv  = '\uFEFF' + [header, ...rows].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href = url; a.download = nombreArchivo;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ══════════════════════════════════════════════
   FILAS DINÁMICAS
══════════════════════════════════════════════ */
/** Crea la fila de "observación fantasma" que va debajo de cada tarea, en el
 *  editor (donde también se cierra la orden). Sirve para anotar por qué una
 *  tarea puntual no se pudo ejecutar (ej. no llegó el repuesto a tiempo).
 *  Es una nota INTERNA: se guarda y queda como constancia en la vista de la
 *  orden (incluso ya cerrada, ver verDetalle), pero NO se incluye en el PDF ni
 *  en la impresión, que son el reporte para compartir. Antes desaparecía de la
 *  vista al cerrar; ahora se conserva. */
function _crearFilaObservacionFantasma(valor) {
  const tr = document.createElement('tr');
  tr.className = 'tr-tarea-obs';
  // Campo del comentario interno de la tarea. Va bien visible y rotulado
  // JUSTO debajo de su tarea, para que el comentario ("por qué no se
  // ejecutó") se escriba aquí y no en la descripción — si se escribe en la
  // descripción termina saliendo como texto de la foto.
  tr.innerHTML = `
    <td colspan="6" style="padding:4px 8px 12px 8px;background:var(--nota-bg);border-left:3px solid var(--nota-borde)">
      <div style="font-size:11px;font-weight:700;color:var(--nota-tx);margin-bottom:3px">Observación</div>
      <input type="text" class="input-obs-fantasma" placeholder=""
        value="${esc(valor||'')}" style="width:100%;font-size:12px;border:1px solid var(--nota-borde);background:var(--surface)">
    </td>`;
  return tr;
}

function addRow(tbodyId, tipo) {
  const tbody = document.getElementById(tbodyId);
  const tr = document.createElement('tr');
  if (tipo === 'tarea') {
    tr.className = 'tr-tarea-principal';
    tr.innerHTML = `
      <td><input type="text" placeholder="Descripción de la tarea"></td>
      <td><input type="text" placeholder="Ej: 30m o 2h" ${tbodyId==='e_tbody_tareas' ? 'data-oninput="autocalcularCierre()"' : ''}></td>
      <td style="text-align:center"><input type="checkbox" style="width:auto;transform:scale(1.3)" ${tbodyId==='e_tbody_tareas' ? 'data-onchange="actualizarEstadoPorTareasEditor()"' : ''}></td>
      <td><input type="text" placeholder="Técnico"></td>
      ${tbodyId==='e_tbody_tareas' ? `<td style="text-align:center">
        <label style="cursor:pointer;font-size:16px" title="Adjuntar foto a esta tarea">
          <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="vertical-align:-3px"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg><input type="file" accept="image/*" style="display:none"
            data-onchange="manejarSubidaFotoTarea(this)">
        </label>
      </td>` : ''}
      <td><button class="btn-del-row" data-onclick="${tbodyId === 'e_tbody_tareas' ? '_quitarFilaYSiguiente(this); autocalcularCierre()' : '_quitarCercano(this, &#39;tr&#39;)'}">✕</button></td>`;
    tbody.appendChild(tr);
    if (tbodyId === 'e_tbody_tareas') tbody.appendChild(_crearFilaObservacionFantasma(''));
    return;
  } else if (tipo === 'servicio') {
    // Los servicios no tienen stock/lotes — el código solo autocompleta el
    // nombre (y el precio de referencia si está registrado), sin la
    // validación de disponibilidad FIFO que sí aplica a repuestos/insumos.
    tr.innerHTML = `
      <td><input type="text" placeholder="SERV-001" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarServicioEnInventario(this,'codigo')"></td>
      <td><input type="text" placeholder="Nombre" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarServicioEnInventario(this,'nombre')">
        <div class="rep-ins-hint" style="display:none;font-size:10px;color:var(--estado-alerta-tx);margin-top:2px"></div>
      </td>
      <td><input type="number" placeholder="0" min="0" step="any" data-oninput="autocalcularCierre()"></td>
      <td>
        <select>
          <option value="und">und</option><option value="horas">horas</option>
          <option value="visita">visita</option><option value="m">m</option>
        </select>
      </td>
      <td><input type="number" placeholder="0.00" min="0" step="0.01" data-oninput="autocalcularCierre()"></td>
      <td><button class="btn-del-row" data-onclick="_quitarCercano(this, 'tr'); autocalcularCierre()">✕</button></td>`;
  } else {
    tr.innerHTML = `
      <td><input type="text" placeholder="COD-001" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarProductoEnInventario(this,'codigo')"></td>
      <td><input type="text" placeholder="Nombre" style="text-transform:uppercase" data-oninput="_aMayusculas(this)" data-onblur="buscarProductoEnInventario(this,'nombre')">
        <div class="rep-ins-hint" style="display:none;font-size:10px;color:var(--estado-alerta-tx);margin-top:2px"></div>
      </td>
      <td><input type="number" placeholder="0" min="0" step="any" data-oninput="validarCantidadFIFO(this)"></td>
      <td>
        <select>
          <option value="und">und</option><option value="m">m</option>
          <option value="Lt">Lt</option><option value="kg">kg</option>
          <option value="gl">gl</option><option value="Ft">Ft</option>
        </select>
      </td>
      <td><input type="number" placeholder="0.00" min="0" step="0.01" data-oninput="autocalcularCierre()"></td>
      <td><button class="btn-del-row" data-onclick="_quitarCercano(this, 'tr'); recalcularTodosLosFIFO()">✕</button></td>`;
  }
  tbody.appendChild(tr);
}
