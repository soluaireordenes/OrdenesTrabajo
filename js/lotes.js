// Lotes de inventario.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════════════════════
   LOTES — historial de precios y fechas de ingreso por producto
══════════════════════════════════════════════════════════════ */
let _lotesListaCache = [];
let _lotesProductoActual = null;

async function invCargarListaLotes() {
  const cont = document.getElementById('lotesListaProductos');
  cont.innerHTML = '<div style="padding:16px;color:var(--text3);font-size:13px">Cargando…</div>';
  try {
    _lotesListaCache = await obtenerTodosLosLotesInventario(inventarioOperacionActual);
    invFiltrarListaLotes();
  } catch (e) {
    cont.innerHTML = `<div style="padding:16px;color:var(--danger);font-size:13px;display:flex;align-items:center;gap:6px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}</div>`;
  }
}

function invFiltrarListaLotes() {
  const texto = (document.getElementById('lotesBuscarProducto').value || '').toLowerCase().trim();
  const cont = document.getElementById('lotesListaProductos');
  const lista = texto
    ? _lotesListaCache.filter(p => p.codigo.toLowerCase().includes(texto) || p.nombre.toLowerCase().includes(texto))
    : _lotesListaCache;

  if (!lista.length) { cont.innerHTML = _estadoVacio({ icono: 'caja', titulo: 'No hay productos para mostrar', detalle: 'Revisa la búsqueda o el filtro de tipo.', compacto: true }); return; }

  cont.innerHTML = lista.map(p => {
    const activo = p.codigo === _lotesProductoActual;
    const resumen = p.tipo === 'servicio'
      ? `${p.lotes.length} precio${p.lotes.length!==1?'s':''} registrado${p.lotes.length!==1?'s':''}`
      : `${p.lotes.length} lote${p.lotes.length!==1?'s':''} · ${p.lotes.filter(l => l.restante > 0.0001).length} disponible${p.lotes.filter(l => l.restante > 0.0001).length!==1?'s':''}`;
    return `<div onclick="invSeleccionarProductoLotes(${_jsArg(p.codigo)})"
        style="padding:11px 16px;cursor:pointer;border-bottom:1px solid var(--border);
               background:${activo ? 'var(--surface2)' : 'transparent'}"
        onmouseover="this.style.background='var(--surface2)'"
        onmouseout="this.style.background='${activo ? 'var(--surface2)' : 'transparent'}'">
        <div style="font-weight:700;font-size:13px;color:${activo ? 'var(--brand)' : 'inherit'}">${esc(p.codigo)} ${p.tipo === 'servicio' ? '<span class="inv-badge" style="background:var(--brand-light);color:var(--brand);font-weight:700">Servicio</span>' : ''}</div>
        <div style="font-size:12px;color:var(--text3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(p.nombre)}</div>
        <div style="font-size:11px;color:var(--text3);margin-top:2px">${resumen}</div>
      </div>`;
  }).join('');
}

function invSeleccionarProductoLotes(codigo) {
  _lotesProductoActual = codigo;
  invFiltrarListaLotes(); // para resaltar el elegido en la lista

  const producto = _lotesListaCache.find(p => p.codigo === codigo);
  document.getElementById('lotesTitulo').innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.59 13.41L13.42 20.58a2 2 0 0 1-2.83 0L2 12V2h10l8.59 8.59a2 2 0 0 1 0 2.82z"></path><line x1="7" y1="7" x2="7.01" y2="7"></line></svg> Lotes de ' + esc(codigo) + (producto ? ' — ' + esc(producto.nombre) : '');
  const cont = document.getElementById('lotesContenido');

  if (!producto || !producto.lotes.length) {
    cont.innerHTML = `<div style="color:var(--text3);font-size:13px;text-align:center;padding:30px">Este ${producto && producto.tipo === 'servicio' ? 'servicio todavía no tiene ningún precio registrado' : 'producto todavía no tiene ningún ingreso registrado'}.</div>`;
    return;
  }

  if (producto.tipo === 'servicio') {
    cont.innerHTML = `
      <div style="display:flex;gap:20px;flex-wrap:wrap;margin-bottom:18px;font-size:13px">
        <div><span style="color:var(--text3)">Precios registrados:</span> <strong>${producto.lotes.length}</strong></div>
        <div><span style="color:var(--text3)">Precio vigente:</span> <strong>${fmtCOP(producto.lotes[producto.lotes.length-1].precio)}</strong></div>
      </div>
      <table class="ie-table"><thead><tr>
          <th>#</th><th>Fecha</th><th>Precio</th><th>Proveedor</th><th>Descripción</th><th>Estado</th>
        </tr></thead><tbody>` +
      producto.lotes.map((l, i) => {
        const vigente = i === producto.lotes.length - 1;
        return `<tr>
          <td><strong>${i+1}</strong></td>
          <td>${esc(l.fecha)||'—'}</td>
          <td>${fmtCOP(l.precio)}</td>
          <td>${esc(l.proveedor)||'—'}</td>
          <td>${esc(l.descripcion)||'—'}</td>
          <td><span class="inv-badge" style="background:${vigente ? 'var(--estado-ok-bg)' : 'var(--surface2)'};color:${vigente ? 'var(--estado-ok-tx)' : 'var(--text3)'}">${vigente ? 'Vigente' : 'Histórico'}</span></td>
        </tr>`;
      }).join('') + `</tbody></table>`;
    return;
  }

  const valorTotalDisponible = producto.lotes.reduce((s,l) => s + l.restante * l.precio, 0);
  cont.innerHTML = `
    <div style="display:flex;gap:20px;flex-wrap:wrap;margin-bottom:18px;font-size:13px">
      <div><span style="color:var(--text3)">Total de lotes:</span> <strong>${producto.lotes.length}</strong></div>
      <div><span style="color:var(--text3)">Con existencia:</span> <strong>${producto.lotes.filter(l=>l.restante>0.0001).length}</strong></div>
      <div><span style="color:var(--text3)">Valor total disponible:</span> <strong>${fmtCOP(valorTotalDisponible)}</strong></div>
    </div>
    <table class="ie-table"><thead><tr>
        <th>#</th><th>Fecha de Ingreso</th><th>Cantidad Ingresada</th><th>Precio Unitario</th><th>Facturación</th><th>Restante</th><th>Valor del Lote</th><th>Estado</th>
      </tr></thead><tbody>` +
    producto.lotes.map((l, i) => {
      const agotado = l.restante <= 0.0001;
      const factura = l.tipoDocumento ? `${esc(l.tipoDocumento)}${l.numeroDocumento ? ' Nº ' + esc(l.numeroDocumento) : ''}` : '—';
      return `<tr>
        <td><strong>Lote ${i+1}</strong>${i===0 && !agotado ? ' <span style="font-size:11px;color:var(--estado-ok-tx)">(próximo a usar)</span>' : ''}</td>
        <td>${esc(l.fecha)}</td>
        <td>${l.cantidadOriginal} ${esc(producto.unidad)}</td>
        <td>${fmtCOP(l.precio)}</td>
        <td style="white-space:nowrap">${factura}</td>
        <td><strong>${Math.round(l.restante*100)/100}</strong> ${esc(producto.unidad)}</td>
        <td>${fmtCOP(Math.round(l.restante * l.precio * 100)/100)}</td>
        <td><span class="inv-badge" style="background:${agotado ? 'var(--estado-peligro-bg)' : 'var(--estado-ok-bg)'};color:${agotado ? 'var(--estado-peligro-tx)' : 'var(--estado-ok-tx)'}">${agotado ? 'Agotado' : 'Disponible'}</span></td>
      </tr>`;
    }).join('') + `</tbody></table>`;
}

/** Llena el desplegable de "Código Siesa" en Reportes con todos los
 *  productos ya registrados en esta sede (reutiliza el mismo stock que ya
 *  usa el Dashboard/Stock, así no vuelve a leer la hoja si ya estaba
 *  cacheado), para poder filtrar el historial de movimientos por un solo
 *  producto sin tener que escribir su código de memoria. */
async function invPoblarCodigosReporte() {
  const sel = document.getElementById('invr_codigo');
  if (!sel) return;
  const actual = sel.value;
  try {
    const stock = await _stockInventarioParaPantalla(inventarioOperacionActual);
    sel.innerHTML = '<option value="">Todos los productos</option>' +
      stock.map(p => `<option value="${esc(p.codigo)}">${esc(p.codigo)} — ${esc(p.nombre)}</option>`).join('');
    if (stock.some(p => p.codigo === actual)) sel.value = actual;
  } catch (e) {
    sel.innerHTML = '<option value="">No se pudo cargar la lista de productos</option>';
  }
}

async function invCargarHistorial() {
  const cont = document.getElementById('invHistorialTabla');
  cont.innerHTML = '<div style="color:var(--text3);font-size:13px">Cargando…</div>';
  try {
    const filtros = {
      fechaDesde: document.getElementById('invr_desde').value,
      fechaHasta: document.getElementById('invr_hasta').value,
      tipo: document.getElementById('invr_tipo').value,
      codigo: document.getElementById('invr_codigo').value,
    };
    const historial = await obtenerHistorialInventarioDirecto(inventarioOperacionActual, filtros);
    if (!historial.length) { cont.innerHTML = '<div style="color:var(--text3);font-size:13px">No hay movimientos en el período seleccionado</div>'; return; }
    const tipoLabel = { INGRESO:'Ingreso', SALIDA:'Salida', AJUSTE_POSITIVO:'Ajuste +', AJUSTE_NEGATIVO:'Ajuste −' };
    cont.innerHTML = `<table class="inv-table"><thead><tr><th>Fecha</th><th>Código Siesa</th><th>Producto</th><th>Tipo</th><th>Cant.</th><th>Destino</th><th>Responsable</th><th>Documento</th><th>Observaciones</th></tr></thead><tbody>` +
      historial.map(m => {
        const doc = m.tipoDocumento ? `${esc(m.tipoDocumento)}${m.numeroDocumento ? ' Nº ' + esc(m.numeroDocumento) : ''}` : '—';
        return `<tr><td>${esc(m.fecha)}</td><td><strong>${esc(m.codigo)}</strong></td><td>${esc(m.producto)}</td><td>${tipoLabel[m.tipo] || esc(m.tipo)}</td>
        <td>${m.cantidad}</td><td>${esc(m.equipo)||'—'}</td><td>${esc(m.responsable)||'—'}</td><td>${doc}</td><td>${esc(m.observaciones)}</td></tr>`;
      }).join('') +
      `</tbody></table>`;
  } catch (e) {
    cont.innerHTML = `<div style="color:var(--danger);font-size:13px;display:flex;align-items:center;gap:6px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}</div>`;
  }
}

const INV_PROVEEDORES_COLS = ['Nombre','Contacto','CiudadPais','Direccion','Tipo','InsumoRepuestoServicio'];

async function invRegistrarProveedor() {
  if (!esAdmin()) { alert('Solo un administrador puede registrar proveedores.'); return; }
  const msg = document.getElementById('provMsg');
  const nombre = document.getElementById('prov_nombre').value.trim();
  if (!nombre) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> El nombre del proveedor es obligatorio.'; return; }

  const fila = [
    nombre,
    document.getElementById('prov_contacto').value.trim(),
    document.getElementById('prov_ciudadpais').value.trim(),
    document.getElementById('prov_direccion').value.trim(),
    document.getElementById('prov_tipo').value,
    document.getElementById('prov_insumo').value.trim(),
  ];

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    const spreadsheetId = _invSpreadsheetId(inventarioOperacionActual);
    await _invAsegurarHoja(spreadsheetId, 'Proveedores', INV_PROVEEDORES_COLS);
    await _invAppend(spreadsheetId, 'Proveedores', [fila]);
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Proveedor registrado correctamente.';
    ['prov_nombre','prov_contacto','prov_ciudadpais','prov_direccion','prov_insumo'].forEach(id => document.getElementById(id).value = '');
    invCargarProveedores();
    _proveedoresCache = null; // para que Nuevo Producto vea este proveedor nuevo
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  }
}

let _proveedoresTablaCache = [];

async function invCargarProveedores() {
  const cont = document.getElementById('provTabla');
  cont.innerHTML = '<div style="padding:16px;color:var(--text3);font-size:13px">Cargando…</div>';
  try {
    const spreadsheetId = _invSpreadsheetId(inventarioOperacionActual);
    await _invAsegurarHoja(spreadsheetId, 'Proveedores', INV_PROVEEDORES_COLS);
    const filas = await _invGet(spreadsheetId, 'Proveedores!A2:F100000');
    _proveedoresTablaCache = filas.filter(r => r[0]).map(r => ({
      nombre: r[0]||'', contacto: r[1]||'', ciudadPais: r[2]||'', direccion: r[3]||'', tipo: r[4]||'', insumo: r[5]||''
    }));
    invFiltrarProveedores();
  } catch (e) {
    cont.innerHTML = `<div style="padding:16px;color:var(--danger);font-size:13px;display:flex;align-items:center;gap:6px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="flex-shrink:0"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}</div>`;
  }
}

/** Filtra la tabla de proveedores ya cargada por tipo — instantáneo, sin
 *  volver a pedirle nada a Google Sheets. */
function invFiltrarProveedores() {
  const tipo = document.getElementById('provFiltroTipo').value;
  const lista = tipo ? _proveedoresTablaCache.filter(p => p.tipo === tipo) : _proveedoresTablaCache;
  _renderTablaProveedores(lista);
}

function _renderTablaProveedores(proveedores) {
  const cont = document.getElementById('provTabla');
  if (!proveedores.length) { cont.innerHTML = _estadoVacio({ icono: 'buscar', titulo: 'No hay proveedores con ese filtro', compacto: true }); return; }
  cont.innerHTML = `<table class="ie-table"><thead><tr><th>Nombre Proveedor</th><th>Número Contacto</th><th>Ciudad / País</th><th>Dirección</th><th>Tipo</th><th>Qué provee</th></tr></thead><tbody>` +
    proveedores.map(p => `<tr>
      <td><strong>${esc(p.nombre)}</strong></td>
      <td>${esc(p.contacto)}</td>
      <td>${esc(p.ciudadPais)}</td>
      <td>${esc(p.direccion)}</td>
      <td>${esc(p.tipo)}</td>
      <td>${esc(p.insumo)}</td>
    </tr>`).join('') + `</tbody></table>`;
}
