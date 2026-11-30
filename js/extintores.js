// Recargas de extintores.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   RECARGAS DE EXTINTORES (Hoja de Vida → Otros equipos)
   Cada extintor lleva su lista de fechas de recarga. La siguiente se
   calcula a un año de la última (la recarga es anual) y la lista avisa
   cuáles están vencidos o vencen en los próximos 30 días.
══════════════════════════════════════════════ */
async function _leerRecargasExtintores() {
  await asegurarHoja(SH.recargasExtintores, RECARGAS_EXTINTORES_COLS);
  return leerHojaGenericaCacheada(SH.recargasExtintores);
}

/** { equipo: 'AAAA-MM-DD' de su última recarga } */
function _ultimaRecargaPorEquipo(filas) {
  const ultima = {};
  (filas || []).forEach(f => {
    const fecha = String(f.FechaRecarga || '').slice(0, 10);
    if (f.Equipo && fecha && (!ultima[f.Equipo] || fecha > ultima[f.Equipo])) ultima[f.Equipo] = fecha;
  });
  return ultima;
}

/** Próxima recarga (un año después de la última) y en qué estado está. */
function _estadoRecarga(ultimaIso) {
  if (!ultimaIso) return { estado: 'sin', proxima: '' };
  const d = new Date(ultimaIso + 'T12:00:00');
  if (isNaN(d)) return { estado: 'sin', proxima: '' };
  d.setFullYear(d.getFullYear() + 1);
  const proxima = _isoLocal(d);
  const dias = Math.round((new Date(proxima + 'T12:00:00') - new Date(_isoLocal(new Date()) + 'T12:00:00')) / 86400000);
  return { estado: dias < 0 ? 'vencida' : dias <= 30 ? 'pronto' : 'vigente', proxima, dias };
}

async function _renderRecargasExtintor(equipo) {
  const cont = document.getElementById('hvdRecargas');
  if (!cont) return;
  cont.innerHTML = '<div style="color:var(--text3);font-size:13px">Cargando recargas…</div>';
  let filas;
  try {
    filas = (await _leerRecargasExtintores()).filter(f => f.Equipo === equipo)
      .sort((a, b) => String(b.FechaRecarga).localeCompare(String(a.FechaRecarga)));
  } catch (e) {
    cont.innerHTML = `<div style="color:var(--danger);font-size:13px">No se pudieron leer las recargas: ${esc(e.message)}</div>`;
    return;
  }
  if (hvdEquipoActual !== equipo) return; // se cambió de equipo mientras cargaba
  const est = _estadoRecarga(filas[0] && String(filas[0].FechaRecarga).slice(0, 10));
  const chip = {
    sin:     '<span class="hvd-recarga">Sin recargas registradas</span>',
    vigente: `<span class="hvd-recarga vigente">Próxima recarga: ${esc(fmtFecha(est.proxima))}</span>`,
    pronto:  `<span class="hvd-recarga pronto">Recargar antes del ${esc(fmtFecha(est.proxima))}</span>`,
    vencida: `<span class="hvd-recarga vencida">Recarga vencida desde el ${esc(fmtFecha(est.proxima))}</span>`,
  }[est.estado];
  const admin = esAdmin();
  cont.innerHTML = `
    <div class="hvd-recargas">
      <div class="hvd-recargas-cab">
        <span>RECARGAS DEL EXTINTOR</span>
        ${chip}
      </div>
      <div style="padding:14px 16px">
        ${admin ? `<div class="hvd-recargas-form">
          <div class="field" style="margin:0"><label for="hvdRecargaFecha">Fecha de recarga</label><input type="date" id="hvdRecargaFecha" value="${_isoLocal(new Date())}" max="${_isoLocal(new Date())}" style="margin:0"></div>
          <div class="field" style="margin:0;flex:1;min-width:180px"><label for="hvdRecargaObs">Observación (opcional)</label><input type="text" id="hvdRecargaObs" maxlength="200" placeholder="Ej: recargado por el proveedor" style="margin:0"></div>
          <button type="button" class="btn btn-primary" data-onclick="agregarRecargaExtintor()">Agregar recarga</button>
        </div>
        <div id="hvdRecargaMsg" style="font-size:12px;margin:-4px 0 10px"></div>` : ''}
        ${filas.length ? `<table class="ie-table" style="min-width:0">
          <thead><tr><th style="width:24%">Fecha de recarga</th><th>Observación</th><th style="width:24%">Registró</th>${admin ? '<th style="width:56px"></th>' : ''}</tr></thead>
          <tbody>${filas.map(f => `<tr>
            <td>${esc(fmtFecha(String(f.FechaRecarga).slice(0, 10)))}</td>
            <td style="white-space:pre-wrap;word-break:break-word">${esc(f.Observacion) || '—'}</td>
            <td>${esc(f.RegistradoPor) || '—'}</td>
            ${admin ? `<td style="text-align:center"><button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" title="Eliminar esta recarga" aria-label="Eliminar esta recarga" data-onclick="eliminarRecargaExtintor(${_jsArg(f.Codigo)})">✕</button></td>` : ''}
          </tr>`).join('')}</tbody></table>`
          : _estadoVacio({ icono: 'calendario', titulo: 'Este extintor todavía no tiene recargas', detalle: admin ? 'Agrega la fecha de la última recarga arriba.' : '', compacto: true })}
      </div>
    </div>`;
}

async function agregarRecargaExtintor() {
  if (!esAdmin()) { alert('Solo un administrador puede registrar recargas.'); return; }
  const equipo = hvdEquipoActual;
  const fecha = document.getElementById('hvdRecargaFecha')?.value || '';
  const obs = (document.getElementById('hvdRecargaObs')?.value || '').trim();
  const msg = document.getElementById('hvdRecargaMsg');
  msg.style.color = 'var(--danger)';
  if (!fecha) { msg.textContent = 'Elige la fecha de la recarga.'; return; }
  if (fecha > _isoLocal(new Date())) { msg.textContent = 'La fecha de recarga no puede ser futura.'; return; }
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    const filas = await _leerRecargasExtintores();
    if (filas.some(f => f.Equipo === equipo && String(f.FechaRecarga).slice(0, 10) === fecha)) {
      msg.style.color = 'var(--danger)'; msg.textContent = 'Esa recarga ya está registrada.'; return;
    }
    const cols = await asegurarHoja(SH.recargasExtintores, RECARGAS_EXTINTORES_COLS);
    await appendHoja(SH.recargasExtintores, [_filaSegunEncabezados(cols, {
      Codigo: _codigoConsecutivoUnico('REC', filas, 4), Equipo: equipo, FechaRecarga: fecha, Observacion: obs,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema', FechaRegistro: new Date().toISOString(),
    })]);
    _invalidarCacheHoja(SH.recargasExtintores);
    aviso('Recarga del ' + fmtFecha(fecha) + ' registrada en ' + equipo + '.', 'exito');
    await _renderRecargasExtintor(equipo);
    hvdRenderListaEquipos();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo guardar: ' + e.message;
  }
}

async function eliminarRecargaExtintor(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar recargas.'); return; }
  if (!codigo || !(await confirmarAccion({ titulo: '¿Eliminar esta recarga del registro?', aceptar: 'Eliminar recarga', peligro: true }))) return;
  const equipo = hvdEquipoActual;
  try {
    await asegurarHoja(SH.recargasExtintores, RECARGAS_EXTINTORES_COLS);
    await _borrarFilasHoja(SH.recargasExtintores, await _filasDondeColumnaEs(SH.recargasExtintores, 'Codigo', codigo));
    _invalidarCacheHoja(SH.recargasExtintores);
    await _renderRecargasExtintor(equipo);
    hvdRenderListaEquipos();
  } catch (e) {
    alert('No se pudo eliminar la recarga: ' + e.message);
  }
}

/** HVD de equipos de SEGURIDAD: en vez del historial de órdenes, muestra
 *  las observaciones anuales que se le hayan agregado desde "Agregar
 *  Observación Anual" en Inventario de Equipos (mismo dato, misma hoja
 *  InventarioEquiposObs — aquí solo se filtra por esta codificación). */
async function _renderComentariosEquipoSeguridad(codificacion) {
  const cont = document.getElementById('hvdHistorial');
  cont.innerHTML = '<div style="color:var(--text3);font-size:13px;padding:12px 0">Cargando comentarios…</div>';
  try {
    await asegurarHoja(SH.inventarioEquiposObs, INVENTARIO_EQUIPOS_OBS_COLS);
    const obs = await leerHojaGenericaCacheada(SH.inventarioEquiposObs);
    const comentarios = obs.filter(o => o.Codificacion === codificacion)
      .sort((a, b) => (b.Anio || '').localeCompare(a.Anio || ''));

    if (!comentarios.length) { cont.innerHTML = '<div style="color:var(--text3);font-size:13px;padding:12px 0">Este equipo todavía no tiene comentarios registrados.</div>'; return; }

    cont.innerHTML = `<table class="ie-table"><thead><tr>
        <th style="width:15%">Año</th><th>Comentario</th>
      </tr></thead><tbody>` +
      comentarios.map(c => `<tr>
        <td>${esc(c.Anio) || '—'}</td>
        <td style="white-space:pre-wrap;word-break:break-word">${esc(c.Observaciones) || '—'}</td>
      </tr>`).join('') + `</tbody></table>`;
  } catch (e) {
    cont.innerHTML = `<div style="color:var(--danger);font-size:13px;padding:12px 0">${esc(e.message)}</div>`;
  }
}

/** Saca la lista de equipos únicos que tienen al menos una orden registrada */
function _equiposUnicosConOrdenes() {
  const set = new Set();
  allOrdenes.forEach(o => { if (o.Equipo && o.Equipo.trim()) set.add(o.Equipo.trim()); });
  return [...set].sort((a, b) => a.localeCompare(b));
}

function renderListaEquiposHistorico() {
  const equipos = _equiposUnicosConOrdenes();
  const wrap = document.getElementById('histListaEquipos');

  if (!equipos.length) {
    wrap.innerHTML = _estadoVacio({ icono: 'lista', titulo: 'Todavía no hay equipos con órdenes', compacto: true });
    return;
  }

  wrap.innerHTML = equipos.map(eq => {
    const totalOrdenes = allOrdenes.filter(o => (o.Equipo || '').trim() === eq).length;
    const activo = eq === equipoHistoricoSeleccionado;
    return `
      <div data-onclick="seleccionarEquipoHistorico(${_jsArg(eq)})"
        style="display:flex;align-items:center;gap:8px;padding:11px 14px;cursor:pointer;font-size:13px;
               background:${activo ? 'var(--brand-light)' : 'var(--surface)'};font-weight:${activo ? '700' : '400'};
               border-left:3px solid ${activo ? 'var(--accent)' : 'transparent'};border-bottom:1px solid var(--border)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, '${activo ? 'var(--brand-light)' : 'var(--surface)'}')">
        <span style="flex:1;color:var(--brand);line-height:1.3">${esc(eq)}</span>
        <span class="badge" style="background:var(--surface2);color:var(--text3)">${totalOrdenes}</span>
      </div>`;
  }).join('');
}

/** Filtra la lista de equipos por el texto del buscador (sin tocar el filtro de mes/año) */
function filtrarListaEquiposHistorico() {
  const texto = (document.getElementById('histBuscarEquipo').value || '').toLowerCase().trim();
  const equipos = _equiposUnicosConOrdenes().filter(eq => eq.toLowerCase().includes(texto));
  const wrap = document.getElementById('histListaEquipos');

  if (!equipos.length) {
    wrap.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text3);font-size:13px">Ningún equipo coincide con la búsqueda.</div>';
    return;
  }

  wrap.innerHTML = equipos.map(eq => {
    const totalOrdenes = allOrdenes.filter(o => (o.Equipo || '').trim() === eq).length;
    const activo = eq === equipoHistoricoSeleccionado;
    return `
      <div data-onclick="seleccionarEquipoHistorico(${_jsArg(eq)})"
        style="display:flex;align-items:center;gap:8px;padding:11px 14px;cursor:pointer;font-size:13px;
               background:${activo ? 'var(--brand-light)' : 'var(--surface)'};font-weight:${activo ? '700' : '400'};
               border-left:3px solid ${activo ? 'var(--accent)' : 'transparent'};border-bottom:1px solid var(--border)"
        data-onmouseover="_fondo(this, 'var(--brand-light)')"
        data-onmouseout="_fondo(this, '${activo ? 'var(--brand-light)' : 'var(--surface)'}')">
        <span style="flex:1;color:var(--brand);line-height:1.3">${esc(eq)}</span>
        <span class="badge" style="background:var(--surface2);color:var(--text3)">${totalOrdenes}</span>
      </div>`;
  }).join('');
}

function seleccionarEquipoHistorico(equipo) {
  equipoHistoricoSeleccionado = equipo;
  renderListaEquiposHistorico();
  renderHistoricoEquipoSeleccionado();
}

/** Pinta la tabla de órdenes del equipo elegido, aplicando el filtro de
 *  mes/año, con los repuestos que se le cambiaron sin orden (se leen del
 *  inventario y se agregan cuando llegan). */
async function renderHistoricoEquipoSeleccionado() {
  if (!equipoHistoricoSeleccionado) return;
  const equipo = equipoHistoricoSeleccionado;
  _pintarHistoricoEquipo([]);
  let directos;
  try { directos = (await _cambiosDirectosHVD(operacionActual)).filter(c => c.equipo === equipo); }
  catch (_) { return; } // sin inventario: quedan las órdenes
  if (directos.length && equipoHistoricoSeleccionado === equipo) _pintarHistoricoEquipo(directos);
}

function _pintarHistoricoEquipo(directosEquipo) {
  const mesFiltro  = document.getElementById('histFiltroMes').value;
  const anioFiltro = document.getElementById('histFiltroAnio').value;

  function ordenEnPeriodo(o) {
    if (!mesFiltro && !anioFiltro) return true;
    const fecha = o.FechaInicio || o.FechaCreacion || o.FechaCierre || '';
    if (!fecha) return false;
    const d = _fechaLocalDesdeString(fecha);
    if (isNaN(d)) return false;
    const mes  = String(d.getMonth() + 1).padStart(2, '0');
    const anio = String(d.getFullYear());
    if (mesFiltro  && mes  !== mesFiltro)  return false;
    if (anioFiltro && anio !== anioFiltro) return false;
    return true;
  }

  const ordenes = allOrdenes
    .filter(o => (o.Equipo || '').trim() === equipoHistoricoSeleccionado)
    .filter(ordenEnPeriodo)
    .sort((a, b) => (b.FechaInicio || b.FechaCreacion || '').localeCompare(a.FechaInicio || a.FechaCreacion || ''));
  const directos = directosEquipo.filter(c => ordenEnPeriodo({ FechaInicio: c.fecha }))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)));

  document.getElementById('histTituloEquipo').innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.77-3.77a6 6 0 0 1-7.94 7.94l-6.91 6.91a2.12 2.12 0 0 1-3-3l6.91-6.91a6 6 0 0 1 7.94-7.94l-3.76 3.76z"></path></svg> ' + esc(equipoHistoricoSeleccionado) + ` — ${ordenes.length} orden(es)`
    + (directos.length ? ` y ${directos.length} cambio(s) sin orden` : '');

  const wrap = document.getElementById('histTablaOrdenes');
  if (!ordenes.length && !directos.length) {
    wrap.innerHTML = _estadoVacio({ icono: 'calendario', titulo: 'No hay órdenes de este equipo en ese periodo', detalle: 'Cambia el periodo para ver otras.', compacto: true });
    return;
  }

  const badgeEstado = {
    'Pendiente': 'background:var(--estado-alerta-bg);color:var(--estado-alerta-tx)',
    'En ejecución': 'background:var(--estado-info-bg);color:var(--estado-info-tx)',
    'Cerrada': 'background:var(--estado-ok-bg);color:var(--estado-ok-tx)',
    'Aprobada': 'background:var(--estado-ok-bg);color:var(--estado-ok-tx)',
    'Rechazada': 'background:var(--estado-peligro-bg);color:var(--estado-peligro-tx)',
  };

  let tabla = `<table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">N° Orden</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Título</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Tipo</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Fecha</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Estado</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Costo</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)"></th>
    </tr></thead><tbody>`;

  ordenes.forEach(o => {
    const estilo = badgeEstado[o.Estado] || 'background:#eee;color:var(--text2)';
    const costo  = Number(o.CostoReal || o.CostoTotal || 0);
    tabla += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px;font-family:'Courier New',monospace;font-weight:700;color:var(--brand)">${esc(o.NumeroOrden)}</td>
      <td style="padding:7px 10px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(o.Title)}">${esc(o.Title)}</td>
      <td style="padding:7px 10px">${esc(o.TipoMantenimiento)}</td>
      <td style="padding:7px 10px">${fmtFecha(o.FechaInicio || o.FechaCreacion)}</td>
      <td style="padding:7px 10px;text-align:center"><span class="badge" style="${estilo}">${esc(o.Estado)}</span></td>
      <td style="padding:7px 10px;text-align:center">${costo ? fmtCOP(costo) : '—'}</td>
      <td style="padding:7px 10px;text-align:center"><button class="btn btn-ghost btn-sm" data-onclick="verDetalle(${_jsArg(o.id||o.NumeroOrden)});showPanel('detalle')"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> Ver</button></td>
    </tr>`;
  });

  // Los repuestos cambiados sin orden, al final.
  directos.forEach(c => {
    tabla += html`<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px;color:var(--text3)">Sin orden</td>
      <td style="padding:7px 10px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${_textoCambioDirecto(c)}">${_textoCambioDirecto(c)}</td>
      <td style="padding:7px 10px">—</td>
      <td style="padding:7px 10px">${fmtFecha(c.fecha)}</td>
      <td style="padding:7px 10px;text-align:center"><span class="badge" style="background:var(--estado-info-bg);color:var(--estado-info-tx)">Cambio directo</span></td>
      <td style="padding:7px 10px;text-align:center">${c.costo ? fmtCOP(c.costo) : '—'}</td>
      <td style="padding:7px 10px"></td>
    </tr>`;
  });

  tabla += '</tbody></table>';
  wrap.innerHTML = tabla;
}
