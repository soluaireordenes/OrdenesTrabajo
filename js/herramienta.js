// Inventario de herramienta por turno.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   INVENTARIO DE HERRAMIENTA POR TURNO
   Los operarios revisan las 128 herramientas; por rapidez solo marcan las
   que faltan o están mal (el resto se asume completo). Cada guardado deja un
   reporte del turno (RESUMEN) + una fila por cada faltante, para saber qué
   hace falta o si quedó completa.
══════════════════════════════════════════════ */
let _invhCargado = false;
let allInventarioHerramientaReg = [];
let allInventarioHerramientaDet = [];   // filas de detalle (FALTANTE) para "Ver inspección"

function _turnoActualPorHora() {
  const h = new Date().getHours();
  if (h >= 6 && h < 14) return 'Turno 1 (6am-2pm)';
  if (h >= 14 && h < 22) return 'Turno 2 (2pm-10pm)';
  return 'Turno 3 (10pm-6am)';
}

async function inicializarInventarioHerramienta() {
  const fechaEl = document.getElementById('invh_fecha');
  if (fechaEl && !fechaEl.value) fechaEl.value = _isoLocal(new Date());
  const turnoEl = document.getElementById('invh_turno');
  if (turnoEl && !_invhCargado) turnoEl.value = _turnoActualPorHora();
  const respEl = document.getElementById('invh_responsable');
  if (respEl && !respEl.value) respEl.value = currentUser?.name || '';
  renderInventarioHerramienta();   // pinta la lista (todas completas)
  _recalcularResumenInvh();
  _invhCargado = true;

  const wrap = document.getElementById('invh_historialWrap');
  if (wrap) wrap.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text3)">Cargando historial…</div>';
  try {
    await asegurarHoja(SH.inventarioHerramienta, INVENTARIO_HERRAMIENTA_COLS);
    const filas = await _leerHojaGenerica(SH.inventarioHerramienta);
    allInventarioHerramientaReg = (filas || []).filter(f => f.Tipo === 'RESUMEN')
      .sort((a, b) => (b.FechaHora || '').localeCompare(a.FechaHora || ''));
    allInventarioHerramientaDet = (filas || []).filter(f => f.Tipo === 'FALTANTE');
    renderHistorialInvh();
  } catch (e) {
    if (wrap) wrap.innerHTML = `<div style="padding:18px;text-align:center;color:var(--danger)">Error al cargar historial: ${esc(e.message)}</div>`;
  }
}

/** La lista de herramientas, una sección plegable por categoría (auditoría
 *  R-05). Antes se armaban de una vez las 128 filas con sus botones y
 *  campos (unos 3.000 elementos), pesado de recorrer en un celular. Ahora
 *  cada categoría arma sus filas la primera vez que se abre, y abrir una
 *  cierra la anterior: se revisa una caja a la vez. Lo que no se abre cuenta
 *  como completo, igual que antes; lo marcado en una categoría se conserva
 *  al cerrarla y su cabecera dice cuántas quedaron con novedad. */
function renderInventarioHerramienta() {
  const cont = document.getElementById('invh_lista');
  if (!cont) return;
  cont.innerHTML = INVENTARIO_HERRAMIENTA.map((grupo, i) => `<details class="card invh-grupo" name="invhGrupos" data-grupo="${i}" data-ontoggle="_invhAlAbrirGrupo(this)" style="margin-bottom:12px">
    <summary class="card-head" style="font-size:13px">
      <span>${esc(grupo.cat)} <span style="font-weight:400;color:var(--text3)">(${grupo.items.length})</span></span>
      <span id="invh_nov_${i}"></span>
    </summary>
    <div class="card-body" id="invh_grupo_${i}" style="padding:0"></div>
  </details>`).join('');
}

/** Al abrir una categoría: arma sus filas (solo la primera vez) y la deja a
 *  la vista, porque al cerrarse la de arriba todo se corre. */
function _invhAlAbrirGrupo(det) {
  if (!det.open) return;
  _invhPintarGrupo(Number(det.dataset.grupo));
  try { det.querySelector('summary').scrollIntoView({ block: 'nearest' }); } catch (_) { /* sin desplazar */ }
}

/** En qué categoría (posición en INVENTARIO_HERRAMIENTA) está la herramienta n. */
function _invhGrupoDe(n) {
  return INVENTARIO_HERRAMIENTA.findIndex(g => g.items.some(it => it.n === n));
}

/** Abre la categoría de la herramienta n (para mostrar lo que hay que corregir). */
function _invhAbrirGrupoDe(n) {
  const det = document.querySelector('#invh_lista details[data-grupo="' + _invhGrupoDe(n) + '"]');
  if (det && !det.open) { det.open = true; _invhAlAbrirGrupo(det); }
}

function _invhPintarGrupo(i) {
  const cuerpo = document.getElementById('invh_grupo_' + i);
  const grupo = INVENTARIO_HERRAMIENTA[i];
  if (!cuerpo || !grupo || cuerpo.dataset.listo) return;
  let htmlTexto = '';
  grupo.items.forEach(it => {
    const sub = [it.medida, it.marca].filter(Boolean).join(' · ');
    htmlTexto += `<div id="invh_row_${it.n}" style="display:flex;align-items:flex-start;gap:10px;padding:9px 14px;border-bottom:1px solid var(--border);flex-wrap:wrap">
      <div style="flex:1;min-width:160px">
        <div style="font-size:13px;font-weight:600">${it.n}. ${esc(it.nombre)}</div>
        <div style="font-size:11px;color:var(--text3)">${sub ? esc(sub) + ' · ' : ''}Esperadas: ${it.cant}</div>
      </div>
      <div style="display:flex;gap:6px;white-space:nowrap">
        <button type="button" id="invh_btnC_${it.n}" class="btn btn-sm" data-onclick="_invhMarcarCompleta(${it.n})" style="white-space:nowrap">✓ Completa</button>
        <button type="button" id="invh_btnI_${it.n}" class="btn btn-sm" data-onclick="_invhMarcarIncompleta(${it.n})" style="white-space:nowrap">✗ Incompleta</button>
      </div>
      <div id="invh_falta_${it.n}" style="display:none;flex-basis:100%;gap:8px;align-items:center;flex-wrap:wrap;padding-top:6px">
        <label style="font-size:11px;color:var(--text2)">Faltan: <input type="number" id="invh_faltan_${it.n}" min="1" max="${it.cant}" value="${it.cant}" style="width:70px;margin:0" data-oninput="_recalcularResumenInvh()"></label>
        <span style="font-size:11px;color:var(--text3)">de ${it.cant}</span>
        <input type="text" id="invh_prob_${it.n}" placeholder="¿Qué pasa? (dañada, perdida…)" style="flex:1;min-width:160px;margin:0">
      </div>
    </div>`;
  });
  cuerpo.innerHTML = htmlTexto;
  cuerpo.dataset.listo = '1';
  // Todas arrancan marcadas como "Completa".
  grupo.items.forEach(it => _invhPintarEstado(it.n, 'completa'));
}

/** Pinta los dos botones (Completa / Incompleta) de una herramienta según el
 *  estado elegido y muestra u oculta el campo de "cuántas faltan". */
function _invhPintarEstado(n, estado) {
  const btnC = document.getElementById('invh_btnC_' + n);
  const btnI = document.getElementById('invh_btnI_' + n);
  const falta = document.getElementById('invh_falta_' + n);
  const row = document.getElementById('invh_row_' + n);
  if (!btnC || !btnI || !falta || !row) return;
  // Ambos botones siempre se ven como recuadros; el seleccionado se rellena
  // con su color (verde = completa, rojo = incompleta) y el otro queda en su
  // versión clara, para que la diferencia sea evidente de un vistazo.
  const compO = 'background:#15803d;color:#fff;border:1px solid #15803d';
  const compOff = 'background:var(--estado-ok-bg);color:var(--estado-ok-tx);border:1px solid var(--estado-ok-borde)';
  const incO = 'background:#b91c1c;color:#fff;border:1px solid #b91c1c';
  const incOff = 'background:var(--estado-peligro-bg);color:var(--estado-peligro-tx);border:1px solid var(--estado-peligro-borde)';
  const base = 'white-space:nowrap;';
  if (estado === 'incompleta') {
    btnC.style.cssText = base + compOff;
    btnI.style.cssText = base + incO;
    falta.style.display = 'flex';
    row.classList.add('fila-incompleta');
  } else {
    btnC.style.cssText = base + compO;
    btnI.style.cssText = base + incOff;
    falta.style.display = 'none';
    row.classList.remove('fila-incompleta');
  }
}

function _invhMarcarCompleta(n) {
  _invhPintarEstado(n, 'completa');
  _recalcularResumenInvh();
}

function _invhMarcarIncompleta(n) {
  _invhPintarEstado(n, 'incompleta');
  const inp = document.getElementById('invh_faltan_' + n);
  if (inp) { try { inp.focus(); inp.select(); } catch (e) { /* el elemento ya no está en pantalla */ } }
  _recalcularResumenInvh();
}

function _invhFaltantesActuales() {
  const res = [];
  INVENTARIO_HERRAMIENTA.forEach(g => g.items.forEach(it => {
    const falta = document.getElementById('invh_falta_' + it.n);
    if (!falta || falta.style.display === 'none') return;
    const f = Number(document.getElementById('invh_faltan_' + it.n)?.value);
    const faltan = isNaN(f) ? 0 : Math.min(it.cant, Math.max(0, f));
    res.push({ n: it.n, nombre: it.nombre, medida: it.medida, cant: it.cant,
               encontradas: Math.max(0, it.cant - faltan), faltan,
               problema: (document.getElementById('invh_prob_' + it.n)?.value || '').trim() });
  }));
  return res;
}

function _recalcularResumenInvh() {
  const falt = _invhFaltantesActuales();
  // Cada categoría dice en su cabecera cuántas quedaron con novedad, para
  // que se vea aunque esté cerrada.
  const porGrupo = {};
  falt.forEach(f => { const g = _invhGrupoDe(f.n); porGrupo[g] = (porGrupo[g] || 0) + 1; });
  INVENTARIO_HERRAMIENTA.forEach((g, i) => {
    const nov = document.getElementById('invh_nov_' + i);
    if (nov) nov.innerHTML = porGrupo[i]
      ? `<span class="badge" style="background:var(--estado-peligro-bg);color:var(--estado-peligro-tx);text-transform:none;letter-spacing:0">${porGrupo[i]} con novedad</span>` : '';
  });
  const el = document.getElementById('invh_resumen');
  if (!el) return;
  if (!falt.length) {
    el.innerHTML = '<span style="color:var(--estado-ok-tx)">' + _icono('ok') + ' Inventario COMPLETO (128 herramientas)</span>';
    return;
  }
  const unidades = falt.reduce((s, f) => s + f.faltan, 0);
  el.innerHTML = `<span style="color:var(--estado-peligro-tx)">${_icono('alerta')} ${falt.length} herramienta${falt.length === 1 ? '' : 's'} con novedad · faltan ${unidades} unidad${unidades === 1 ? '' : 'es'}</span>`;
}

async function guardarInventarioHerramienta() {
  const msg = document.getElementById('invh_msg');
  const btn = document.getElementById('invh_btnGuardar');
  const fecha = document.getElementById('invh_fecha').value;
  const turno = document.getElementById('invh_turno').value;
  const responsable = (document.getElementById('invh_responsable').value || '').trim() || currentUser?.name || 'Sistema';
  msg.style.color = 'var(--danger)'; msg.textContent = '';
  if (!fecha || !turno) { msg.textContent = 'Completa la fecha y el turno.'; return; }
  const faltantes = _invhFaltantesActuales();
  for (const f of faltantes) {
    if (f.faltan < 1) {
      msg.textContent = `En "${f.nombre}": si marcaste Incompleta, indica cuántas faltan (1 o más) o vuelve a marcarla como Completa.`;
      _invhAbrirGrupoDe(f.n);
      try { document.getElementById('invh_faltan_' + f.n).focus(); } catch (_) { /* sin foco */ }
      return;
    }
  }
  const completo = faltantes.length === 0;
  btn.disabled = true; const orig = btn.innerHTML; btn.textContent = 'Guardando…';
  try {
    await asegurarHoja(SH.inventarioHerramienta, INVENTARIO_HERRAMIENTA_COLS);
    const fh = new Date().toISOString();
    const filas = [[fecha, turno, responsable, fh, 'RESUMEN', completo ? 'SI' : 'NO', String(faltantes.length), '', '', '', '', '', '', '']];
    faltantes.forEach(f => filas.push([fecha, turno, responsable, fh, 'FALTANTE', 'NO', '', String(f.n), f.nombre, f.medida || '', String(f.cant), String(f.encontradas), String(f.faltan), f.problema]));
    await appendHoja(SH.inventarioHerramienta, filas);
    _invalidarCacheHoja(SH.inventarioHerramienta);
    _invhCargado = false; // para que al re-render se reseteen las marcas
    await inicializarInventarioHerramienta();
    msg.style.color = 'var(--estado-ok-tx)';
    msg.textContent = completo ? 'Inventario COMPLETO guardado.' : `Guardado con ${faltantes.length} novedad(es).`;
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo guardar: ' + e.message;
  } finally {
    btn.disabled = false; btn.innerHTML = orig;
  }
}

function renderHistorialInvh() {
  const wrap = document.getElementById('invh_historialWrap');
  if (!wrap) return;
  const filas = allInventarioHerramientaReg;
  if (!filas.length) {
    wrap.innerHTML = '<div style="padding:18px;text-align:center;color:var(--text3)">Aún no hay inventarios registrados.</div>';
    return;
  }
  let htmlTexto = `<table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);white-space:nowrap">Fecha</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Turno</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Responsable</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Estado</th>
      <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Inspección</th>
    </tr></thead><tbody>`;
  filas.forEach(f => {
    const completo = f.Completo === 'SI';
    const n = Number(f.TotalFaltantes || 0);
    htmlTexto += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px;white-space:nowrap">${esc(f.Fecha)}</td>
      <td style="padding:7px 10px">${esc(f.Turno)}</td>
      <td style="padding:7px 10px">${esc(f.RegistradoPor || '')}</td>
      <td style="padding:7px 10px;text-align:center">${completo ? '<span style="color:var(--estado-ok-tx);font-weight:700">' + _icono('ok') + ' Completo</span>' : `<span style="color:var(--estado-peligro-tx);font-weight:700">${_icono('alerta')} ${n} novedad${n === 1 ? '' : 'es'}</span>`}</td>
      <td style="padding:7px 10px;text-align:center"><button type="button" class="btn btn-ghost btn-sm" data-onclick="verInventarioInvh(${_jsArg(f.FechaHora)})" style="white-space:nowrap">${_icono('ojo')} Ver</button></td>
    </tr>`;
  });
  htmlTexto += '</tbody></table>';
  wrap.innerHTML = htmlTexto;
}

/** Abre una ventana con el detalle de una inspección de inventario del turno:
 *  qué herramientas tuvieron novedad, cuántas faltaron y qué pasó con cada una. */
function verInventarioInvh(fechaHora) {
  const resumen = allInventarioHerramientaReg.find(f => f.FechaHora === fechaHora);
  if (!resumen) { alert('No se encontró esa inspección.'); return; }
  const completo = resumen.Completo === 'SI';
  const dets = allInventarioHerramientaDet
    .filter(f => f.FechaHora === fechaHora)
    .sort((a, b) => Number(a.HerramientaN || 0) - Number(b.HerramientaN || 0));

  let cuerpo;
  if (completo || !dets.length) {
    cuerpo = `<div style="padding:22px;text-align:center;color:var(--estado-ok-tx);font-weight:600">${_icono('ok')} Inventario COMPLETO<div style="color:var(--text3);font-weight:400;font-size:13px;margin-top:4px">Todas las herramientas estaban completas en este turno.</div></div>`;
  } else {
    let filas = '';
    dets.forEach(d => {
      const prob = (d.Problema || '').trim();
      const estado = prob
        ? `<span style="color:var(--estado-peligro-tx);font-weight:700">${_icono('alerta')} ${esc(prob)}</span>`
        : '<span style="color:var(--estado-ok-tx);font-weight:700">✓ Sin novedad reportada</span>';
      filas += `<tr style="border-bottom:1px solid var(--border)">
        <td style="padding:7px 10px;text-align:center;white-space:nowrap">${esc(d.HerramientaN)}</td>
        <td style="padding:7px 10px">${esc(d.Herramienta)}${d.Medida ? ` <span style="color:var(--text3)">· ${esc(d.Medida)}</span>` : ''}</td>
        <td style="padding:7px 10px;text-align:center">${esc(d.CantEsperada)}</td>
        <td style="padding:7px 10px;text-align:center">${esc(d.CantEncontrada)}</td>
        <td style="padding:7px 10px;text-align:center;color:var(--estado-peligro-tx);font-weight:700">${esc(d.Faltan)}</td>
        <td style="padding:7px 10px">${estado}</td>
      </tr>`;
    });
    cuerpo = `<div style="overflow-x:auto">
      <table style="width:100%;border-collapse:collapse;font-size:13px">
        <thead><tr style="background:var(--surface2)">
          <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">#</th>
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Herramienta</th>
          <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Esperadas</th>
          <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Encontradas</th>
          <th style="padding:8px 10px;text-align:center;border-bottom:2px solid var(--border)">Faltan</th>
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Estado</th>
        </tr></thead><tbody>${filas}</tbody>
      </table></div>`;
  }

  const estado = completo
    ? '<span style="color:var(--estado-ok-tx);font-weight:700">' + _icono('ok') + ' Completo</span>'
    : `<span style="color:var(--estado-peligro-tx);font-weight:700">${_icono('alerta')} ${esc(resumen.TotalFaltantes || dets.length)} novedad(es)</span>`;

  const ov = document.createElement('div');
  ov.className = 'invh-modal-ov ventana-fondo arriba';
  ov.style.zIndex = '9999';
  ov.innerHTML = `<div class="ventana-caja" style="max-width:760px;margin:auto">
      <div style="display:flex;align-items:center;gap:12px;padding:16px 18px;border-bottom:1px solid var(--border)">
        <div style="flex:1">
          <div style="font-size:16px;font-weight:800;color:var(--brand)">Inspección de inventario</div>
          <div style="font-size:13px;color:var(--text3);margin-top:2px">${esc(resumen.Fecha)} · ${esc(resumen.Turno)} · ${esc(resumen.RegistradoPor || '')} · ${estado}</div>
        </div>
        <button type="button" class="btn btn-ghost btn-sm" data-onclick="_quitarCercano(this, '.invh-modal-ov')" style="white-space:nowrap">✕ Cerrar</button>
      </div>
      <div style="padding:10px 14px 16px">${cuerpo}</div>
    </div>`;
  ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
  document.body.appendChild(ov);
  _ventanaAccesible(ov, { titulo: 'Inspección de inventario' });
}

/** Deja la pestaña elegida a la vista en su fila (en celular la fila se
 *  desliza de lado; en pantalla ancha no hace nada). Si la elegida cabe
 *  desde el comienzo, la fila abre en la primera pestaña; si no, se corre
 *  lo justo, más el ancho de la flecha del borde. Antes la centraba, y la
 *  fila abría con la primera cortada (auditoría C2). */
function _mostrarPestanaEnFila(tab) {
  const fila = tab && tab.closest('.subtabs');
  if (!fila) return;
  if (fila.scrollWidth > fila.clientWidth + 1 && tab.offsetWidth) {
    const margen = 44;   // el ancho de la flecha del borde
    const desde = tab.offsetLeft, hasta = tab.offsetLeft + tab.offsetWidth;
    // Si cabe desde el comienzo, la fila va al comienzo (también cuando se
    // midió mientras la pantalla cambiaba de ancho y quedó corrida).
    if (hasta <= fila.clientWidth) fila.scrollLeft = 0;
    else if (desde < fila.scrollLeft) fila.scrollLeft = Math.max(0, desde - margen);
    else if (hasta > fila.scrollLeft + fila.clientWidth) fila.scrollLeft = hasta + margen - fila.clientWidth;
  }
  _sombrasSubtabs(fila);
}

/** Difumina el borde de la fila por donde quedan más pestañas. El margen
 *  interno de cada lado no cuenta: con solo ese espacio vacío por ver, no
 *  hay ninguna pestaña tapada. */
function _sombrasSubtabs(fila) {
  const sobra = fila.scrollWidth - fila.clientWidth;
  let izq = false, der = false;
  if (sobra > 1) {
    const cs = getComputedStyle(fila);
    izq = fila.scrollLeft > (parseFloat(cs.paddingLeft) || 0) + 1;
    der = fila.scrollLeft < sobra - (parseFloat(cs.paddingRight) || 0) - 1;
  }
  fila.classList.toggle('mas-izq', izq);
  fila.classList.toggle('mas-der', der);
}

/** Prepara todas las filas de subpestañas: el difuminado sigue al
 *  deslizarlas; y cuando una fila aparece, cambia de tamaño o cambia la
 *  pestaña elegida (por un toque, un enlace o el botón atrás), la elegida
 *  queda a la vista. Así no hay que acordarse de hacerlo en cada módulo. */
function _prepararSubtabs() {
  document.querySelectorAll('.subtabs').forEach(fila => {
    if (fila.dataset.subtabsListas) return;
    fila.dataset.subtabsListas = '1';
    // Una fila sin pestaña elegida (en Reportes, la elegida está en el otro
    // grupo) vuelve al comienzo, para que no quede con la primera cortada.
    const alDia = () => {
      const activa = fila.querySelector('.inv-subtab.active');
      if (activa) { _mostrarPestanaEnFila(activa); return; }
      fila.scrollLeft = 0;
      _sombrasSubtabs(fila);
    };
    fila.addEventListener('scroll', () => _sombrasSubtabs(fila), { passive: true });
    if (window.ResizeObserver) new ResizeObserver(alDia).observe(fila);
    new MutationObserver(cambios => {
      if (cambios.some(c => c.target !== fila)) alDia();
    }).observe(fila, { subtree: true, attributes: true, attributeFilter: ['class', 'style'] });
  });
}
if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', _prepararSubtabs);
else _prepararSubtabs();

/** El checklist del turno que se está cargando, para saber cuándo llegó. */
let _cronChecklist = Promise.resolve();

/** Abre un reporte. Con enPortada solo lo deja listo debajo de la portada
 *  (el del turno, al entrar): así abre al instante. */
function cronMostrarSubTab(nombre, { enPortada = false } = {}) {
  // Los llamados de atención a operarios son solo para admin (la pestaña ya
  // está oculta para el operario; esto cubre cualquier otro camino).
  if (nombre === 'observaciones' && !esAdmin()) nombre = 'temporal';
  if (nombre === 'actividades' && operacionActual !== 'zipaquira') nombre = 'temporal';
  if (nombre === 'entregasala' && !_entregaSalaDisponible(operacionActual)) nombre = 'temporal';
  // Una pestaña de lecturas por formato (Perú): solo la de la sede activa.
  if (!document.getElementById('cronSub-' + nombre)) _formatosPrepararPestanas();
  if (!document.getElementById('cronSub-' + nombre)) nombre = 'temporal';
  const panel = document.getElementById('panel-cronograma');
  panel.querySelectorAll('.inv-subpanel').forEach(p => p.classList.remove('active'));
  panel.querySelectorAll('.inv-subtab').forEach(b => b.classList.remove('active'));
  document.getElementById('cronSub-' + nombre).classList.add('active');
  const tab = panel.querySelector(`.inv-subtab[data-crontab="${nombre}"]`);
  tab.classList.add('active');
  const lista = _portadaYaCargada('cronograma', nombre, enPortada);
  if (!enPortada) _salirDePortada('cronograma', tab);
  _mostrarPestanaEnFila(tab);
  _avanceAbrir(nombre);
  if (lista) return;
  if (nombre === 'observaciones') inicializarObservacionesOperarios();
  if (nombre === 'condiciones') inicializarCondicionesInseguras();
  if (nombre === 'herramienta') inicializarInventarioHerramienta();
  if (nombre === 'dashboard') inicializarDashboardCronograma();
  if (nombre === 'entregasala') inicializarEntregaTurnoSala().then(_cronPintarPortada);
  if (nombre === 'compresores') inicializarReporteCompresores();
  if (nombre === 'formacion') inicializarReporteMaquinasFormacion();
  if (nombre === 'secadores') inicializarReporteSecadores();
  if (nombre === 'drycoolers') inicializarReporteDrycoolers();
  if (nombre === 'decorado') inicializarReporteDecorado();
  if (nombre === 'emergencia') inicializarReporteEmergencia();
  if (nombre === 'presiondrycooler') inicializarReportePresionDrycooler();
  if (_pestanaFormato(nombre)) inicializarLecturaFormato(nombre);
}

/* ── Cronómetro de los reportes de equipos ──
   Cada reporte tiene una ventana de 1 hora (6–7am, 10–11am, 2–3pm, 6–7pm,
   10–11pm, 2–3am). El chip muestra cuánto queda dentro de esa hora; cambia de
   verde a naranja (≤15 min) a rojo (≤5 min) y a "Tiempo agotado" al pasarse. */
let _cronometroCheckpointsTimer = null;

function _fmtCuentaRegresiva(ms) {
  const s = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(s / 60), ss = s % 60;
  return (m < 10 ? '0' : '') + m + ':' + (ss < 10 ? '0' : '') + ss;
}

function _actualizarCronometrosCheckpoints() {
  const timers = document.querySelectorAll('.cron-timer[data-hora]');
  if (!timers.length) {
    if (_cronometroCheckpointsTimer) { clearInterval(_cronometroCheckpointsTimer); _cronometroCheckpointsTimer = null; }
    return;
  }
  // Con la app en segundo plano no se pinta nada (ahorra batería); al volver
  // se pone al día de una vez (ver el visibilitychange de abajo).
  if (document.hidden) return;
  const now = new Date();
  const H12 = 12 * 3600000;
  timers.forEach(el => {
    const p = (el.getAttribute('data-hora') || '').split(':');
    const hh = Number(p[0]), mm = Number(p[1]);
    if (isNaN(hh) || isNaN(mm)) return;
    // La ocurrencia de esa hora más cercana a "ahora" (±12 h): así el reporte
    // de las 2 a.m. cuenta hacia el 2 a.m. de mañana cuando el turno arranca
    // de noche, y no hacia el de esta madrugada que ya pasó.
    let inicio = new Date(now); inicio.setHours(hh, mm, 0, 0);
    if (inicio - now > H12) inicio = new Date(inicio.getTime() - 86400000);
    else if (now - inicio > H12) inicio = new Date(inicio.getTime() + 86400000);
    const fin = new Date(inicio.getTime() + 3600000);
    let txt, bg, color;
    if (now < inicio) {
      txt = _icono('reloj') + ' Abre a las ' + esc(el.getAttribute('data-hora')); bg = 'var(--brand-light)'; color = 'var(--brand)';
    } else if (now < fin) {
      txt = _icono('arena') + ' Quedan ' + _fmtCuentaRegresiva(fin - now);
      const min = (fin - now) / 60000;
      if (min <= 5)       { bg = 'var(--estado-peligro-bg)'; color = 'var(--estado-peligro-tx)'; }
      else if (min <= 15) { bg = 'var(--estado-alerta-bg)'; color = 'var(--estado-alerta-tx)'; }
      else                { bg = 'var(--estado-ok-bg)'; color = 'var(--estado-ok-tx)'; }
    } else {
      txt = _icono('reloj') + ' Tiempo agotado'; bg = 'var(--estado-peligro-bg)'; color = 'var(--estado-peligro-tx)';
    }
    el.innerHTML = txt; el.style.background = bg; el.style.color = color;
    // Al cerrarse la ventana, bloquear en vivo el botón "Realizado" del
    // checkpoint correspondiente (si es un cronómetro de checkpoint) y
    // mostrar el aviso de ventana cerrada — sin tener que recargar el panel.
    if (el.id && el.id.indexOf('cronTimer_') === 0) {
      const cpId = el.id.slice('cronTimer_'.length);
      const btnReal = document.getElementById('cronBtnReal_' + cpId);
      if (btnReal && now >= fin && !btnReal.disabled) {
        btnReal.disabled = true; btnReal.style.opacity = '.5'; btnReal.style.cursor = 'not-allowed';
        const aviso = document.getElementById('cronCerrada_' + cpId);
        if (aviso) aviso.style.display = '';
      }
    }
    // Chip de un formulario de reporte (rc_cronTimer, rs_cronTimer, …): al
    // cerrarse la ventana se deshabilita el botón "Guardar Reporte" de esa
    // sección y se muestra el aviso; mientras siga abierta (o antes de la
    // hora) el botón queda activo.
    else if (el.id && /_cronTimer$/.test(el.id)) {
      const prefijo = el.id.slice(0, -('_cronTimer'.length));
      const btn = document.getElementById(prefijo + '_btnGuardar');
      if (btn) {
        const cerrada = now >= fin;
        const bloqueado = cerrada || now < inicio; // todavía no abre, o ya cerró
        btn.disabled = bloqueado;
        btn.style.opacity = bloqueado ? '.5' : '';
        btn.style.cursor = bloqueado ? 'not-allowed' : '';
        const aviso = document.getElementById(prefijo + '_avisoCerrado');
        if (aviso) aviso.style.display = cerrada ? '' : 'none';
      }
    }
  });
}

function _iniciarCronometrosCheckpoints() {
  if (_cronometroCheckpointsTimer) clearInterval(_cronometroCheckpointsTimer);
  _actualizarCronometrosCheckpoints();
  _cronometroCheckpointsTimer = setInterval(_actualizarCronometrosCheckpoints, 1000);
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && _cronometroCheckpointsTimer) _actualizarCronometrosCheckpoints();
});

/** Los formularios de reporte (Compresores, Secadores, Drycoolers, Decorado,
 *  Emergencia) traen un menú "Hora en la que se realiza el reporte" con las
 *  franjas en formato a.m./p.m. Este chip muestra, al lado, el mismo
 *  cronómetro de cuenta atrás del cronograma: al elegir una franja se traduce
 *  a 24 h y se apunta el data-hora del chip, y el tick global (el mismo que
 *  mueve los cronómetros del cronograma) se encarga de la cuenta regresiva.
 *  Presión Drycooler no tiene franjas horarias (es un reporte por día), así
 *  que no lleva cronómetro. */
/** Por qué no se puede guardar ahora un reporte de esa franja, o '' si sí
 *  se puede (backstop de guardado, además del botón deshabilitado en vivo).
 *  Antes solo se frenaba la franja ya cerrada: la que todavía no abría (por
 *  ejemplo la de las 6 p.m., elegida a las 7 a.m.) se guardaba igual. */
function _motivoReporteFueraDeVentana(horaValue) {
  const hhmm = HORA_REPORTE_A_24H[horaValue] || '';
  const estado = hhmm ? _estadoVentanaReporte(hhmm) : 'abierta';
  if (estado === 'cerrada') return 'La hora de este reporte (' + horaValue + ') ya pasó. La sección está cerrada y no se puede guardar.';
  if (estado === 'antes') return 'El reporte de las ' + horaValue + ' todavía no abre: se puede guardar desde esa hora y durante una hora.';
  return '';
}

/** La fecha del reporte es la del día de su franja (la ocurrencia más
 *  cercana a ahora, igual que el cronómetro): la de las 2 a.m. que se hace
 *  de madrugada es de hoy, aunque el formulario se haya abierto anoche.
 *  Antes la fecha se podía cambiar a mano y la ventana horaria la ignoraba. */
function _fechaDeFranjaReporte(horaValue) {
  const hhmm = HORA_REPORTE_A_24H[horaValue] || '';
  const p = hhmm.split(':');
  const now = new Date();
  if (p.length !== 2) return _isoLocal(now);
  let inicio = new Date(now); inicio.setHours(Number(p[0]), Number(p[1]), 0, 0);
  if (inicio - now > 12 * 3600000) inicio = new Date(inicio.getTime() - 86400000);
  else if (now - inicio > 12 * 3600000) inicio = new Date(inicio.getTime() + 86400000);
  return _isoLocal(inicio);
}

function _onCambioHoraReporte(prefijo) {
  const chip = document.getElementById(prefijo + '_cronTimer');
  if (!chip) return;
  const sel = document.getElementById(prefijo + '_hora');
  const hhmm = HORA_REPORTE_A_24H[sel && sel.value] || '';
  if (hhmm) {
    chip.setAttribute('data-hora', hhmm);
    const fechaEl = document.getElementById(prefijo + '_fecha');
    if (fechaEl) fechaEl.value = _fechaDeFranjaReporte(sel.value);
  } else {
    // Sin franja elegida no hay contra qué medir: se muestra el aviso de
    // "elige la hora" y se libera el formulario (el botón queda activo; la
    // validación normal ya exige elegir la hora antes de guardar).
    chip.setAttribute('data-hora', '');
    chip.innerHTML = _icono('arena') + ' Selecciona la hora del reporte';
    chip.style.background = 'var(--brand-light)';
    chip.style.color = 'var(--brand)';
    const btn = document.getElementById(prefijo + '_btnGuardar');
    if (btn) { btn.disabled = false; btn.style.opacity = ''; btn.style.cursor = ''; }
    const aviso = document.getElementById(prefijo + '_avisoCerrado');
    if (aviso) aviso.style.display = 'none';
  }
  _iniciarCronometrosCheckpoints();
}

/** Entrar a Reportes: arma lo de la sede y muestra la portada. Con seguirEn
 *  (al actualizar deslizando) se queda en ese reporte. */
async function inicializarPanelCronograma(seguirEn = '') {
  // La Entrega de Turno va arriba de las actividades, dentro de la misma
  // sección — por ahora solo aplica a Zipaquirá (los equipos del reporte
  // —CA, CB, NX220, IR160, etc.— son específicos de esa operación), igual
  // que "Observaciones". Los reportes técnicos (Compresores, Máquinas de
  // Formación, Secadores, Drycoolers, Decorado, Emergencia, Presión
  // Drycooler) van según la sede: ver REPORTES_TECNICOS_POR_SEDE.
  const wrapEntrega = document.getElementById('cronEntregaTurnoWrap');
  const wrapHistorial = document.getElementById('cronEntregasHistorialWrap');
  const tabObservaciones = document.getElementById('cronTabObservaciones');
  const tabCondiciones = document.getElementById('cronTabCondiciones');
  const tabHerramienta = document.getElementById('cronTabHerramienta');
  const tabCompresores = document.getElementById('cronTabCompresores');
  const tabSecadores = document.getElementById('cronTabSecadores');
  const tabDrycoolers = document.getElementById('cronTabDrycoolers');
  const tabDecorado = document.getElementById('cronTabDecorado');
  const tabEmergencia = document.getElementById('cronTabEmergencia');
  const tabPresionDrycooler = document.getElementById('cronTabPresionDrycooler');
  const tabFormacion = document.getElementById('cronTabFormacion');
  // "Actividades 🔒" solo trae el aviso del trabajo en alturas de Zipaquirá:
  // en las demás sedes no aplica.
  const tabActividades = document.getElementById('cronTabActividades');
  const mostrarEntrega = operacionActual === 'zipaquira';
  if (tabActividades) tabActividades.style.display = mostrarEntrega ? '' : 'none';
  if (wrapEntrega) wrapEntrega.style.display = mostrarEntrega ? '' : 'none';
  if (wrapHistorial) wrapHistorial.style.display = mostrarEntrega ? '' : 'none';
  const conObservaciones = SEDES_OBSERVACIONES_TURNO.includes(operacionActual);
  if (tabObservaciones) tabObservaciones.style.display = conObservaciones ? '' : 'none';
  if (tabCondiciones) tabCondiciones.style.display = conObservaciones ? '' : 'none';
  if (tabHerramienta) tabHerramienta.style.display = mostrarEntrega ? '' : 'none';
  const atajoEntrega = document.getElementById('cronAtajoEntrega');
  if (atajoEntrega) atajoEntrega.style.display = mostrarEntrega ? '' : 'none';
  // Los reportes técnicos, los que tenga la sede (REPORTES_TECNICOS_POR_SEDE),
  // y sus lecturas por formato (Perú), que se crean aquí.
  _formatosPrepararPestanas();
  const tecnicos = _reportesTecnicosDe(operacionActual).pestanas.concat(_pestanasFormatosDe(operacionActual).map(p => p.key));
  const pestanasTecnicas = { compresores: tabCompresores, secadores: tabSecadores, drycoolers: tabDrycoolers, decorado: tabDecorado,
    emergencia: tabEmergencia, presiondrycooler: tabPresionDrycooler, formacion: tabFormacion };
  Object.entries(pestanasTecnicas).forEach(([nombre, tab]) => { if (tab) tab.style.display = tecnicos.includes(nombre) ? '' : 'none'; });
  const grupoTecnicos = document.getElementById('cronGrupoTecnicos');
  if (grupoTecnicos) grupoTecnicos.style.display = tecnicos.length ? '' : 'none';
  // La entrega de turno de la sala de compresores (Zipaquirá 2), con sus equipos.
  const conEntregaSala = _entregaSalaDisponible(operacionActual);
  const tabEntregaSala = document.getElementById('cronTabEntregaSala');
  if (tabEntregaSala) tabEntregaSala.style.display = conEntregaSala ? '' : 'none';
  const dashReportesWrap = document.getElementById('cronDashReportesWrap');
  if (dashReportesWrap) dashReportesWrap.style.display = _conCumplimientoReportes() ? '' : 'none';
  // Solo las tarjetas de los reportes que tiene la sede.
  Object.entries(CUMPLIMIENTO_REPORTES_TECNICOS).forEach(([pestana, c]) => {
    const tarjeta = document.getElementById(c.resumen)?.closest('.card');
    if (tarjeta) tarjeta.style.display = _reportesConGrafica().includes(pestana) ? '' : 'none';
  });
  // Sin cronograma no hay día que consultar ni informe que armar: esas dos
  // tarjetas solo dejaban formularios que no llevaban a nada.
  const conCronograma = !!CRONOGRAMA_POR_SEDE[operacionActual];
  ['cronConsultaCard', 'cronInformeCard'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = conCronograma ? '' : 'none';
  });
  if (mostrarEntrega) inicializarEntregaTurno();
  // Se entra por la portada, con el reporte principal de la sede ya cargando
  // debajo: "Actividades Temporales" (la pestaña "Actividades" está
  // deshabilitada mientras se corrigen en campo las condiciones de alturas).
  // Zipaquirá 2 no tiene cronograma (sus actividades del turno estarían
  // vacías): el suyo es la entrega de turno. Una sede sin cronograma ni
  // entrega, pero con reportes técnicos, el primero de ellos.
  if (seguirEn) cronMostrarSubTab(seguirEn);
  else {
    cronMostrarSubTab(conEntregaSala ? 'entregasala' : (!conCronograma && tecnicos.length ? tecnicos[0] : 'temporal'), { enPortada: true });
    _ponerPortada('cronograma');
    _rutaPortada('cronograma');
  }

  // Checklist de trabajo (cronograma activo: el temporal si está habilitado).
  // La pestaña "Actividades" (cronograma normal) está deshabilitada con un
  // aviso mientras dura el modo temporal, así que no se renderiza nada ahí.
  _cronChecklist = _renderChecklistCronograma('cronogramaContenido', CRONOGRAMA_POR_SEDE[operacionActual], true);
  _cronChecklist.then(_cronPintarPortada);
}

/** Pinta el checklist del turno actual de un cronograma dado en el contenedor
 *  indicado. editable=false lo deja en modo consulta (sin casillas/botones).
 *  El selector de turno del informe solo se llena desde el checklist de
 *  trabajo (contId 'cronogramaContenido'); los nombres de turno son iguales
 *  en ambos cronogramas. */
async function _renderChecklistCronograma(contId, cfg, editable) {
  const cont = document.getElementById(contId);
  if (!cont) return;
  if (!cfg) {
    cont.innerHTML = `<div class="card"><div class="card-body" style="padding:20px;text-align:center;color:var(--text3)">
      Esta sede todavía no tiene un cronograma de actividades configurado.
    </div></div>`;
    return;
  }
  cont.innerHTML = '<div style="padding:20px;text-align:center;color:var(--text3)">Cargando…</div>';

  if (contId === 'cronogramaContenido') {
    const selTurno = document.getElementById('cronInformeTurno');
    if (selTurno) {
      selTurno.innerHTML = '<option value="">Todos los turnos</option>' +
        cfg.turnos.map(t => `<option value="${esc(t.id)}">${esc(t.nombre)} (${esc(t.horaInicio)}–${esc(t.horaFin)})</option>`).join('');
    }
  }

  const ctx = _contextoCronogramaAhora(operacionActual, cfg);
  if (!ctx) {
    cont.innerHTML = `<div class="card"><div class="card-body" style="padding:20px;text-align:center;color:var(--text3)">
      Ningún turno configurado cubre la hora actual.
    </div></div>`;
    return;
  }

  try {
    const [registros, fotos, adicionalesFecha] = await Promise.all([
      obtenerRegistrosCronogramaFecha(ctx.fecha),
      obtenerFotosCronogramaFecha(ctx.fecha),
      obtenerAdicionalesCronogramaFecha(ctx.fecha),
    ]);
    const avisoConsulta = !editable
      ? `<div style="margin-bottom:12px;padding:10px 14px;border:1px solid var(--estado-alerta-borde);background:var(--estado-alerta-bg);border-radius:12px;font-size:13px;color:var(--estado-alerta-tx)"><strong>Solo consulta.</strong> Este es el cronograma normal (incluye actividades en alturas). El trabajo se marca en la pestaña <strong>“Actividades Temporales”</strong>.</div>`
      : '';
    cont.innerHTML = `
      ${avisoConsulta}
      <div style="margin-bottom:14px;padding:14px 18px;background:linear-gradient(135deg,var(--brand-fondo) 0%,#1a4a8a 100%);border-radius:12px;color:#fff">
        <div style="font-size:12px;text-transform:uppercase;letter-spacing:1px;opacity:.85">Tu turno ahora</div>
        <div style="font-size:20px;font-weight:800">${esc(ctx.turno.nombre)} · ${esc(DIAS_SEMANA_LABEL[ctx.diaSemana])} ${esc(fmtFecha(ctx.fecha))}</div>
      </div>
      ${_htmlTurnoCronograma(ctx.turno, ctx.diaSemana, ctx.fecha, registros, editable, fotos, adicionalesFecha[ctx.turno.id])}
      ${cfg.nota ? `<div class="card" style="margin-bottom:14px"><div class="card-body" style="padding:12px 16px;font-size:12px;color:var(--text3);font-style:italic">${_icono('info')} ${esc(cfg.nota)}</div></div>` : ''}
    `;
    _cargarMiniaturasFotosCronograma(Object.values(fotos).flat());
    if (editable) _iniciarCronometrosCheckpoints();
  } catch (e) {
    cont.innerHTML = `<div class="card"><div class="card-body" style="padding:20px;text-align:center;color:var(--danger)">Error cargando el cronograma: ${esc(e.message)}</div></div>`;
  }
}

/** Prepara el rango de fechas por defecto (últimos 14 días) la primera vez
 *  que se entra a la pestaña Dashboard, y dispara el primer render. */
function inicializarDashboardCronograma() {
  const desdeEl = document.getElementById('cronDashDesde');
  const hastaEl = document.getElementById('cronDashHasta');
  if (desdeEl && !desdeEl.value) {
    // Por defecto, últimos 7 días (21 puntos = 3 turnos × 7 días) — con
    // todas las etiquetas visibles (ver renderDashboardCronograma), un
    // rango más largo por defecto se vería demasiado apretado.
    const hoy = new Date();
    const hace7 = new Date(hoy); hace7.setDate(hace7.getDate() - 6);
    desdeEl.value = _isoLocal(hace7);
    hastaEl.value = _isoLocal(hoy);
  }
  renderDashboardCronograma();
  if (_conCumplimientoReportes()) _renderTodosCumplimientosReportesTecnicos();
}

/** Carga y grafica el cumplimiento de los 6 formularios de reporte técnico
 *  dentro del Dashboard — cada uno lee su propia hoja (no depende de que
 *  esa pestaña se haya visitado antes, a diferencia de cuando este mismo
 *  cálculo vivía dentro de cada formulario). */
async function _cargarYRenderCumplimientoReporte(sheetName, cols, horas, resumenId, canvasId, chartVar, desde, hasta, colEquipo, semanal) {
  const sede = operacionActual; // las tarjetas son las mismas en todas: lo que llegue tarde de otra no se pinta
  try {
    await asegurarHoja(sheetName, cols);
    // Solo el tramo de fechas que se está mirando (ver _leerReportesDelRango):
    // antes se bajaba la hoja entera y se filtraba después.
    // Un reporte semanal cuenta su semana completa, de lunes a domingo.
    const [ini, fin] = semanal ? [_lunesDe(desde), _sumarDiasIso(_lunesDe(hasta), 6)] : [desde, hasta];
    const filas = (await _leerReportesDelRango(sheetName, ini, fin)).filter(f => f.Estado !== 'Eliminada');
    await _cargarGraficas();
    if (sede !== operacionActual) return;
    _renderCumplimientoReporteTecnico(filas, horas, resumenId, canvasId, chartVar, desde, hasta, colEquipo, semanal);
  } catch (e) {
    if (sede !== operacionActual) return;
    const resumenEl = document.getElementById(resumenId);
    if (resumenEl) resumenEl.innerHTML = `<div style="color:var(--danger);font-size:12px">Error: ${esc(e.message)}</div>`;
  }
}

/** Las gráficas de cumplimiento del Dashboard, una por reporte técnico
 *  (Máquinas de Formación, solo en las sedes con cumplimientoFormacion; y en
 *  la portada nunca se da por atrasada: libre). Se leen al usarlas: las constantes de
 *  cada reporte van más abajo en el archivo. */
const CUMPLIMIENTO_REPORTES_TECNICOS = {
  compresores:      { resumen: 'rc_cumpResumen',   canvas: 'chartCumplimientoRc',   chart: '_chartCumplimientoRc',   hoja: () => SH.reporteCompresores,      cols: () => _colsReporteCompresores(),      horas: () => HORAS_REPORTE_COMPRESOR,   equipo: 'Compresor' },
  secadores:        { resumen: 'rs_cumpResumen',   canvas: 'chartCumplimientoRs',   chart: '_chartCumplimientoRs',   hoja: () => SH.reporteSecadores,        cols: () => REPORTE_SECADORES_COLS,         horas: () => HORAS_REPORTE_SECADOR,     equipo: 'Secador' },
  drycoolers:       { resumen: 'rd_cumpResumen',   canvas: 'chartCumplimientoRd',   chart: '_chartCumplimientoRd',   hoja: () => SH.reporteDrycoolers,       cols: () => REPORTE_DRYCOOLERS_COLS,        horas: () => HORAS_REPORTE_DRYCOOLER,   equipo: 'Drycooler' },
  decorado:         { resumen: 'rdec_cumpResumen', canvas: 'chartCumplimientoRdec', chart: '_chartCumplimientoRdec', hoja: () => SH.reporteDecorado,         cols: () => REPORTE_DECORADO_COLS,          horas: () => HORAS_REPORTE_DECORADO,    equipo: 'Compresor' },
  emergencia:       { resumen: 're_cumpResumen',   canvas: 'chartCumplimientoRe',   chart: '_chartCumplimientoRe',   hoja: () => SH.reporteEmergencia,       cols: () => REPORTE_EMERGENCIA_COLS,        horas: () => HORAS_REPORTE_EMERGENCIA,  equipo: 'Compresor' },
  presiondrycooler: { resumen: 'rpd_cumpResumen',  canvas: 'chartCumplimientoRpd',  chart: '_chartCumplimientoRpd',  hoja: () => SH.reportePresionDrycooler, cols: () => REPORTE_PRESION_DRYCOOLER_COLS, horas: () => null,                      equipo: null },
  formacion:        { resumen: 'rmf_cumpResumen',  canvas: 'chartCumplimientoRmf',  chart: '_chartCumplimientoRmf',  hoja: () => SH.reporteMaquinasFormacion, cols: () => REPORTE_MAQUINAS_FORMACION_COLS, horas: () => null,                    equipo: 'Maquina', libre: true },
};

/** ¿La sede muestra el cumplimiento de sus reportes técnicos en el Dashboard? */
function _conCumplimientoReportes() { return !!_reportesTecnicosDe(operacionActual).cumplimiento; }
/** Los reportes técnicos de la sede que llevan gráfica en el Dashboard. */
function _reportesConGrafica() {
  const cfg = _reportesTecnicosDe(operacionActual);
  return cfg.cumplimiento ? cfg.pestanas.filter(p => CUMPLIMIENTO_REPORTES_TECNICOS[p] && (p !== 'formacion' || cfg.cumplimientoFormacion)) : [];
}

/** Usa el mismo rango "Desde/Hasta" del filtro de arriba del Dashboard para
 *  las gráficas de cumplimiento de los reportes técnicos de la sede. Con
 *  franjas (Zipaquirá) se mide por franja; sin franjas (Perú), por día:
 *  cuántos de sus equipos se reportaron ese día. */
function _renderTodosCumplimientosReportesTecnicos() {
  const desde = document.getElementById('cronDashDesde')?.value;
  const hasta = document.getElementById('cronDashHasta')?.value;
  if (!desde || !hasta || desde > hasta) return;
  const cfg = _reportesTecnicosDe(operacionActual);
  _reportesConGrafica().forEach(pestana => {
    const c = CUMPLIMIENTO_REPORTES_TECNICOS[pestana];
    _cargarYRenderCumplimientoReporte(c.hoja(), c.cols(), cfg.conHora ? c.horas() : null, c.resumen, c.canvas, c.chart, desde, hasta, c.equipo);
  });
  // Y las lecturas por formato de la sede (Perú).
  _renderCumplimientoLecturasFormato(desde, hasta);
}

/** Aviso para cuando un rango de fechas se cortó por el tope de días.
 *  Antes se recortaba en silencio y parecía que el resto no tenía datos. */
function _avisoRangoRecortado(fechas, hasta, tope, unidad = 'días') {
  if (!fechas.length || fechas[fechas.length - 1] >= hasta) return '';
  return `Se muestran solo los primeros ${tope} ${unidad} (hasta el ${fmtFecha(fechas[fechas.length - 1])}). Para ver el resto, elige un rango más corto.`;
}

function _htmlAvisoRangoRecortado(aviso) {
  return aviso ? `<div style="flex-basis:100%;margin-top:6px;font-size:12px;color:var(--estado-alerta-tx)">${_icono('alerta')} ${esc(aviso)}</div>` : '';
}

/** Gráfica de cumplimiento por turno: un punto por cada combinación
 *  turno+fecha del rango seleccionado (1 = se marcó al menos una actividad
 *  como realizada ese turno, 0 = ninguna) — igual estilo que la gráfica de
 *  "Días entre Eventos de Novedad" (línea con relleno y marcadores), pero
 *  cayendo a 0 en vez de suavizarse, porque es un valor binario. Los
 *  turnos que todavía no han empezado (hoy, más adelante en el día) se
 *  omiten en vez de contarlos como "no cumplidos" antes de tiempo. */
/** Si la librería de gráficas no cargó (la primera vez sin buena señal), el
 *  cuadro de la gráfica dice por qué está vacío y se encoge; los números
 *  del cumplimiento se muestran igual. Antes el Dashboard de Reportes
 *  quedaba en blanco, sin números ni explicación. Devuelve si hay con qué
 *  dibujar. */
function _avisoSinGrafica(canvas) {
  const caja = canvas.parentElement;
  const hayLibreria = typeof Chart !== 'undefined';
  if (caja.dataset.alto === undefined) caja.dataset.alto = caja.style.height;
  caja.style.height = hayLibreria ? caja.dataset.alto : 'auto';
  canvas.style.display = hayLibreria ? '' : 'none';
  let aviso = caja.querySelector('.aviso-sin-grafica');
  if (hayLibreria) { aviso?.remove(); return true; }
  if (!aviso) {
    aviso = document.createElement('div');
    aviso.className = 'aviso-sin-grafica';
    aviso.textContent = 'La gráfica no cargó (sin conexión o señal débil). Los números de arriba están completos; recarga con señal para ver la gráfica.';
    caja.appendChild(aviso);
  }
  return false;
}

/** La gráfica de turnos: cumplido o no. etiqueta: lo que dice cada punto. */
function _dibujarCumplimientoTurnos(canvas, labels, valores, colores, etiqueta) {
  window._chartCumplimientoTurnos = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{
      label: 'Cumplimiento del turno', data: valores,
      borderColor: '#15803d', backgroundColor: 'rgba(21,128,61,.15)',
      fill: true, tension: 0, stepped: false, borderWidth: 2.5,
      pointRadius: 4, pointHoverRadius: 6,
      pointBackgroundColor: colores, pointBorderColor: '#fff', pointBorderWidth: 1.5,
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: _TOQUE_CUMPLIMIENTO,
      plugins: { legend: { display: false }, tooltip: { callbacks: { label: etiqueta } } },
      scales: {
        y: { min: -0.1, max: 1.1, ticks: { stepSize: 1, callback: v => (v === 1 ? 'Cumplido' : v === 0 ? 'No cumplido' : '') } },
        // autoSkip:false — con autoSkip encendido, Chart.js decide cuáles
        // etiquetas mostrar y omite algunas index de forma pareja (ej. 1
        // de cada 2), lo que rompe visualmente la agrupación T1/T2/T3 de
        // cada día (se ven mezcladas entre días distintos). Mostrando
        // todas, cada día siempre aparece con sus 3 turnos seguidos.
        x: { ticks: { maxRotation: 90, minRotation: 90, autoSkip: false, font: { size: 10 } } },
      },
    },
  });
}

/** Zipaquirá 2 no tiene cronograma: su turno se cumple con la Entrega de
 *  Turno, y cada punto dice quién entregó y quién recibió. Un turno sin
 *  entrega cuenta cuando se cierra, dos horas después de terminar (ver
 *  _turnoEntregaSalaPropuesto); antes todavía está a tiempo. */
async function _renderCumplimientoEntregasSala(canvas, resumenEl) {
  const desde = document.getElementById('cronDashDesde')?.value, hasta = document.getElementById('cronDashHasta')?.value, sede = operacionActual;
  const conGrafica = _avisoSinGrafica(canvas);
  const decir = texto => { if (resumenEl) resumenEl.innerHTML = String(html`<div class="nota-tenue">${texto}</div>`); };
  if (!desde || !hasta || desde > hasta) return;
  decir('Cargando…');
  try {
    await asegurarHoja(SH.entregaTurnoSala, _columnasEntregaSala(sede));
    const entregas = (await _leerReportesDelRango(SH.entregaTurnoSala, desde, hasta)).filter(f => f.Estado !== 'Eliminada');
    if (sede !== operacionActual) return;
    if (window._chartCumplimientoTurnos) { window._chartCumplimientoTurnos.destroy(); window._chartCumplimientoTurnos = null; }
    const ahora = new Date(), fechas = [], puntos = [];
    for (let f = desde; f <= hasta && f <= _isoLocal(ahora) && fechas.length < 45; f = _sumarDiasIso(f, 1)) fechas.push(f);
    const cuenta = TURNOS_ENTREGA_SALA.map(t => ({ ...t, hechas: 0, total: 0 }));
    fechas.forEach(fecha => cuenta.forEach(t => {
      const suyas = entregas.filter(e => e.Fecha === fecha && e.TurnoId === t.id);
      const cierra = new Date(`${fecha}T${t.horaInicio.padStart(5, '0')}:00`);
      cierra.setMinutes(cierra.getMinutes() + 8 * 60 + ENTREGA_SALA_MINUTOS_PARA_ENTREGAR);
      if (!suyas.length && ahora < cierra) return;
      t.total++; if (suyas.length) t.hechas++;
      puntos.push({ etiqueta: `${t.nombre} · ${fmtFecha(fecha).slice(0, 5)}`, suyas });
    }));
    if (!puntos.length) { decir('Todavía no hay turnos para mostrar.'); return; }
    if (conGrafica) _dibujarCumplimientoTurnos(canvas, puntos.map(p => p.etiqueta), puntos.map(p => (p.suyas.length ? 1 : 0)), puntos.map(p => (p.suyas.length ? '#15803d' : '#b91c1c')), ctx => {
      const { suyas } = puntos[ctx.dataIndex], nombres = col => [...new Set(suyas.map(e => (e[col] || '').trim()).filter(Boolean))].join(', ');
      if (!suyas.length) return ' ✗ Sin entrega de turno';
      return [' ✓ Turno entregado', ...[['Entregó: ', nombres('EntregadoPor')], ['Recibió: ', nombres('RecibidoPor')]].filter(x => x[1]).map(x => ' ' + x.join(''))];
    });
    if (resumenEl) {
      resumenEl.innerHTML = String(html`${cuenta.filter(t => t.total).map(t => {
        const pct = Math.round((t.hechas / t.total) * 100);
        return html`<span class="cumplimiento-turno">${t.nombre}: <b class="${pct >= 80 ? 'bien' : pct >= 50 ? 'regular' : 'mal'}">${pct}%</b> con entrega (${t.hechas}/${t.total})</span>`;
      })}`) + _htmlAvisoRangoRecortado(_avisoRangoRecortado(fechas, hasta < _isoLocal(ahora) ? hasta : _isoLocal(ahora), 45));
    }
  } catch (e) {
    if (sede === operacionActual && resumenEl) resumenEl.innerHTML = String(html`<div style="color:var(--danger);font-size:13px">Error cargando el dashboard: ${e.message}</div>`);
  }
}

async function renderDashboardCronograma() {
  const canvas = document.getElementById('chartCumplimientoTurnos');
  const resumenEl = document.getElementById('cronDashResumen');
  if (!canvas) return;
  await _cargarGraficas(); // Chart.js bajo demanda: _avisoSinGrafica ya sabe si hay con qué dibujar
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  if (window._chartCumplimientoTurnos) { window._chartCumplimientoTurnos.destroy(); window._chartCumplimientoTurnos = null; }
  const titulo = document.getElementById('cronDashTurnosTitulo'), conEntregas = _entregaSalaDisponible(operacionActual);
  if (titulo) titulo.textContent = conEntregas ? 'Cumplimiento — Entrega de turno' : 'Cumplimiento de actividades por turno';
  if (conEntregas) return _renderCumplimientoEntregasSala(canvas, resumenEl);
  if (!cfg) {
    if (resumenEl) resumenEl.innerHTML = '<div style="color:var(--text3);font-size:13px">Esta sede todavía no tiene un cronograma de actividades configurado.</div>';
    return;
  }
  const conGrafica = _avisoSinGrafica(canvas);
  const desde = document.getElementById('cronDashDesde')?.value;
  const hasta = document.getElementById('cronDashHasta')?.value;
  if (!desde || !hasta || desde > hasta) return;

  if (resumenEl) resumenEl.innerHTML = '<div style="color:var(--text3);font-size:13px">Cargando…</div>';

  try {
    const { cumplido, realizadas } = await _leerCumplimientoTurnosCronograma();
    const ahora = new Date();
    const hoyIso = _isoLocal(ahora);
    const horaAhora = String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');

    // Tope de 45 días (× 3 turnos = hasta 135 puntos) para no armar una
    // gráfica descontrolada por accidente, igual criterio que el informe PDF.
    const fechas = [];
    const cursor = new Date(desde + 'T12:00:00');
    const fin = new Date(hasta + 'T12:00:00');
    while (cursor <= fin && fechas.length < 45) {
      fechas.push(_isoLocal(cursor));
      cursor.setDate(cursor.getDate() + 1);
    }

    const labels = [], valores = [], colores = [], detalle = [];
    // "Cumplido" sigue siendo marcar al menos una actividad (así se acordó),
    // pero eso solo hace ver el indicador más alto de lo real: por eso se
    // lleva también cuántas de las actividades planeadas se hicieron.
    const totalesPorTurno = {}; // turnoId -> { cumplidos, total, hechas, planeadas }
    cfg.turnos.forEach(t => { totalesPorTurno[t.id] = { nombre: t.nombre, cumplidos: 0, total: 0, hechas: 0, planeadas: 0 }; });

    fechas.forEach(fecha => {
      cfg.turnos.forEach(turno => {
        // Si el turno todavía no ha empezado hoy, no cuenta ni a favor ni
        // en contra — simplemente no aparece todavía en la gráfica.
        if (fecha === hoyIso && turno.horaInicio > horaAhora) return;
        if (fecha > hoyIso) return;
        const key = fecha + '|' + turno.id;
        const val = cumplido[key] === true ? 1 : 0;
        const planeadas = _actividadesPlaneadasTurno(turno, fecha);
        const hechas = planeadas.filter(id => realizadas[key]?.has(id)).length;
        labels.push(turno.nombre.replace('Turno ', 'T') + ' · ' + fmtFecha(fecha).slice(0, 5));
        valores.push(val);
        colores.push(val ? '#15803d' : '#b91c1c');
        detalle.push({ hechas, planeadas: planeadas.length });
        const tot = totalesPorTurno[turno.id];
        tot.total++;
        if (val) tot.cumplidos++;
        tot.hechas += hechas;
        tot.planeadas += planeadas.length;
      });
    });

    if (!valores.length) {
      if (resumenEl) resumenEl.innerHTML = '<div style="color:var(--text3);font-size:13px">No hay turnos que ya hayan ocurrido en el rango seleccionado.</div>';
      return;
    }

    if (conGrafica) _dibujarCumplimientoTurnos(canvas, labels, valores, colores, ctx => {
      const d = detalle[ctx.dataIndex];
      const actividades = d && d.planeadas ? ` (${d.hechas} de ${d.planeadas} actividades, ${Math.round(d.hechas / d.planeadas * 100)}%)` : '';
      return ' ' + (ctx.raw ? '✓ Cumplido — se marcó al menos una actividad' : '✗ No cumplido — ninguna actividad marcada') + actividades;
    });

    if (resumenEl) {
      resumenEl.innerHTML = Object.values(totalesPorTurno).map(t => {
        const pct = t.total ? Math.round((t.cumplidos / t.total) * 100) : 0;
        const color = pct >= 80 ? 'var(--estado-ok-tx)' : (pct >= 50 ? 'var(--estado-alerta-tx)' : 'var(--estado-peligro-tx)');
        const pctAct = t.planeadas ? Math.round((t.hechas / t.planeadas) * 100) : null;
        const colorAct = pctAct === null ? 'var(--text3)' : pctAct >= 80 ? 'var(--estado-ok-tx)' : (pctAct >= 50 ? 'var(--estado-alerta-tx)' : 'var(--estado-peligro-tx)');
        return `<span style="background:var(--surface2);border-radius:12px;padding:5px 14px;font-size:12px;font-weight:600">
          ${esc(t.nombre)}: <b style="color:${color}">${pct}%</b> cumplimiento (${t.cumplidos}/${t.total})${pctAct === null ? '' : ` · <b style="color:${colorAct}">${pctAct}%</b> de las actividades (${t.hechas}/${t.planeadas})`}
        </span>`;
      }).join('') + _htmlAvisoRangoRecortado(_avisoRangoRecortado(fechas, hasta, 45));
    }
  } catch (e) {
    if (resumenEl) resumenEl.innerHTML = `<div style="color:var(--danger);font-size:13px">Error cargando el dashboard: ${esc(e.message)}</div>`;
  }
}

/** Consulta de solo lectura: ver el cronograma completo (los 3 turnos) de
 *  cualquier fecha pasada — para revisar qué se marcó y qué no. */
async function consultarCronogramaFecha() {
  const fecha = document.getElementById('cronConsultaFecha')?.value;
  const cont = document.getElementById('cronogramaConsultaResultado');
  if (!cont) return;
  if (!fecha) { cont.innerHTML = ''; return; }
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  if (!cfg) return;
  cont.innerHTML = '<div style="padding:14px;text-align:center;color:var(--text3)">Cargando…</div>';
  try {
    const diaSemana = _diaSemanaDe(fecha);
    const [registros, fotos, adicionalesFecha] = await Promise.all([
      obtenerRegistrosCronogramaFecha(fecha),
      obtenerFotosCronogramaFecha(fecha),
      obtenerAdicionalesCronogramaFecha(fecha),
    ]);
    cont.innerHTML = cfg.turnos.map(t => _htmlTurnoCronograma(t, diaSemana, fecha, registros, false, fotos, adicionalesFecha[t.id])).join('');
    _cargarMiniaturasFotosCronograma(Object.values(fotos).flat());
  } catch (e) {
    cont.innerHTML = `<div style="padding:14px;color:var(--danger)">Error: ${esc(e.message)}</div>`;
  }
}

/** Cuántas fotos entran en el informe por cada actividad. Cada foto va
 *  embebida en base64 dentro del documento, así que una actividad con
 *  muchas engorda el archivo y lo vuelve lento de abrir sin aportar gran
 *  cosa: las demás siempre se pueden ver en el sistema. */
const INFORME_MAX_FOTOS_POR_ACTIVIDAD = 6;

/** Tiempo máximo que el informe espera por las fotos antes de armarse con
 *  las que ya llegaron (ver descargarInformeCronograma). */
const INFORME_TIEMPO_MAX_FOTOS_MS = 45000;

/** Achica una foto (data:URL) a `maxLado` px por su lado mayor y la
 *  re-comprime como JPEG, en el propio navegador. Si algo falla, devuelve la
 *  original para no perder la foto. */
function _reducirFotoParaInforme(dataUrl, maxLado) {
  return new Promise(resolve => {
    try {
      const img = new Image();
      img.onload = () => {
        try {
          const escala = Math.min(1, maxLado / Math.max(img.width, img.height));
          const w = Math.max(1, Math.round(img.width * escala));
          const h = Math.max(1, Math.round(img.height * escala));
          const c = document.createElement('canvas');
          c.width = w; c.height = h;
          c.getContext('2d').drawImage(img, 0, 0, w, h);
          resolve(c.toDataURL('image/jpeg', 0.75));
        } catch (e) { resolve(dataUrl); }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    } catch (e) { resolve(dataUrl); }
  });
}

/** Descarga un informe PDF (nueva pestaña + imprimir, igual patrón que
 *  descargarOrdenPDF) con lo marcado/no marcado en un rango de fechas. */
/* Informe de Actividades Diarias (auditoría M-03: antes una sola función
   con complejidad 59). descargarInformeCronograma coordina; cada paso es
   una función aparte. */

/** Los días del informe, de "desde" a "hasta" (máximo 62). */
function _fechasInformeCronograma(desde, hasta) {
  // Tope de 62 días para no armar un informe descontrolado por accidente.
  const fechas = [];
  const cursor = new Date(desde + 'T12:00:00');
  const fin = new Date(hasta + 'T12:00:00');
  while (cursor <= fin && fechas.length < 62) {
    fechas.push(_isoLocal(cursor));
    cursor.setDate(cursor.getDate() + 1);
  }
  return fechas;
}

/** Baja (con tiempo máximo) y achica las fotos que van a salir en el
 *  informe. Devuelve { driveFileId: dataURL reducida }. */
async function _fotosInformeCronograma(fechas, todasLasFotos, btn) {
  // Las fotos se bajan TODAS de una vez antes de armar el documento.
  // Antes se pedían actividad por actividad, encadenadas: en Zipaquirá son
  // 17 esperas por día, o más de 500 para un mes, cada una un viaje al
  // Apps Script — un informe mensual con fotos podía tardar minutos y
  // parecer congelado. _obtenerDataUrlFoto guarda cada foto en caché, así
  // que después de esta precarga las llamadas de abajo son instantáneas.
  const idsFotos = [];
  for (const fecha of fechas) {
    for (const lista of Object.values(todasLasFotos[fecha] || {})) {
      // Solo las que de verdad van a salir en el documento — bajar las
      // demás sería gastar peticiones en fotos que nadie va a ver.
      for (const f of (lista || []).slice(0, INFORME_MAX_FOTOS_POR_ACTIVIDAD)) {
        if (f && f.driveFileId) idsFotos.push(f.driveFileId);
      }
    }
  }
  // Se bajan UNA sola vez, a resolución completa (las miniaturas del Apps
  // Script resultaron lentas y trababan el informe), 10 en paralelo.
  //
  // El Apps Script puede tardar mucho en contestar (comparte su cupo de
  // ejecuciones con todos los usuarios), así que la fase de fotos tiene un
  // TIEMPO MÁXIMO: al cumplirse, el informe se arma con las fotos que ya
  // llegaron en vez de quedarse "Generando…" indefinidamente. Las que sigan
  // en camino terminan en segundo plano y quedan en caché para la próxima.
  // Con la casilla "Incluir fotos" desmarcada se omite todo esto.
  const conFotos = document.getElementById('cronInformeConFotos')?.checked !== false;
  const idsUnicos = conFotos ? [...new Set(idsFotos)] : [];
  if (idsUnicos.length) {
    if (btn) btn.innerHTML = `Generando informe… (fotos 0/${idsUnicos.length})`;
    let esperandoFotos = true; // las que lleguen tarde no deben tocar el botón
    const precarga = _precargarFotosEnLotes(idsUnicos, (hechas, total) => {
      if (btn && esperandoFotos) btn.innerHTML = `Generando informe… (fotos ${hechas}/${total})`;
    }, 10);
    await Promise.race([precarga, new Promise(r => setTimeout(r, INFORME_TIEMPO_MAX_FOTOS_MS))]);
    esperandoFotos = false;
  }
  // Luego se achican en el propio navegador (en el informe se ven a 160 px):
  // el documento queda liviano y se abre/imprime rápido, en vez de cargar
  // decenas de fotos de varios MB cada una. Armar las actividades usa SOLO
  // este mapa — ya no vuelve a pedir nada al servidor (antes, una foto que
  // había fallado se volvía a pedir en cada actividad, con su tope de
  // tiempo, y el informe parecía colgado).
  if (btn) btn.innerHTML = 'Generando informe… (preparando fotos)';
  const fotosInforme = {};
  await Promise.all(idsUnicos.map(async id => {
    const original = _fotoDataUrlCache[id];
    if (original) fotosInforme[id] = await _reducirFotoParaInforme(original, 480);
  }));
  if (btn) btn.innerHTML = 'Generando informe…';
  return fotosInforme;
}

// Arma las 1-2 filas de la tabla (texto+estado+detalle+observaciones, y
// debajo las fotos si tiene) para UNA actividad — la usan tanto las
// fijas del cronograma como las adicionales agregadas a mano.
function _filasActividadInforme(id, texto, registros, fotosFecha, fotosInforme, conteo) {
  const reg = registros[id];
  if (conteo) conteo[reg?.realizado ? 'realizadas' : reg ? 'noRealizadas' : 'sinMarcar']++;
  const estado = reg?.realizado ? `<span style="color:var(--estado-ok-tx)">${_icono('ok')} Realizado</span>`
    : (reg ? `<span style="color:var(--estado-peligro-tx)">${_icono('error')} No realizado</span>` : `<span style="color:var(--text3)">${_icono('pendiente')} No marcado</span>`);
  const hora = reg?.horaRealizada || (reg?.fechaHora ? new Date(reg.fechaHora).toLocaleTimeString('es-CO') : '');
  const detalle = reg?.realizado
    ? `${esc(reg.realizadoPor)} · ${esc(hora)}${reg.operariosRealizaron ? ' — Realizado por: ' + esc(reg.operariosRealizaron) : ''}`
    : (reg ? esc(reg.realizadoPor) : '—');
  const obs = reg?.observacion ? esc(reg.observacion) + (reg.realizado ? '' : ' (motivo)') : '';
  // Traer cada foto como data:URL para que quede embebida en el PDF
  // descargado y se vea aunque luego se abra sin internet (igual que
  // las fotos y firmas de descargarOrdenPDF). Solo las primeras
  // INFORME_MAX_FOTOS_POR_ACTIVIDAD: cada foto va embebida en base64,
  // así que una actividad con muchas engorda el informe sin aportar.
  const fotosActividad = fotosFecha[id] || [];
  const fotosMostradas = fotosActividad.slice(0, INFORME_MAX_FOTOS_POR_ACTIVIDAD);
  const sobrantes = fotosActividad.length - fotosMostradas.length;
  const fotosDataUrls = fotosMostradas.map(f => fotosInforme[f.driveFileId] || '');
  const filas = [`<tr><td style="width:42%">${esc(texto)}</td><td>${estado}</td><td style="font-size:10px;color:var(--text2)">${detalle}</td><td style="font-size:10px;color:var(--text2);font-style:italic">${obs}</td></tr>`];
  // Las fotos van en su propia fila debajo de la actividad (no en una
  // columna angosta al lado) para que se vean grandes.
  const fotosOk = fotosDataUrls.filter(Boolean);
  if (fotosOk.length) {
    filas.push(`<tr><td colspan="4" style="padding-top:0;border-bottom:1px solid #eee">
      <div style="display:flex;flex-wrap:wrap;gap:8px;padding:4px 0 8px 0">
        ${fotosOk.map(url => `<img src="${esc(url)}" style="width:160px;height:160px;object-fit:cover;border-radius:6px;border:1px solid #ddd">`).join('')}
      </div>
      ${sobrantes > 0 ? `<div style="font-size:10px;color:var(--text2);font-style:italic;padding-bottom:8px">
        Esta actividad tiene ${sobrantes} foto${sobrantes === 1 ? '' : 's'} más; en el informe se incluyen las primeras ${INFORME_MAX_FOTOS_POR_ACTIVIDAD}. Las demás se ven en el sistema.
      </div>` : ''}
    </td></tr>`);
  }
  return filas;
}

/** Las secciones del informe: por día y turno, la entrega de turno y la
 *  tabla de actividades (las del cronograma de ese día y las adicionales).
 *  Si se le da `conteo`, suma ahí cuántas quedaron realizadas, no
 *  realizadas y sin marcar (para el mensaje que acompaña el PDF). */
async function _seccionesInformeCronograma(fechas, datos, turnoIdFiltro, fotosInforme, conteo = null) {
  const { todosLosRegistros, todasLasFotos, todasLasAdicionales, todasLasEntregas } = datos;
  // Cada fecha pudo trabajarse con el cronograma normal o con el temporal
  // (sus bloques tienen ids distintos: zpq_... vs tmp_...). Se elige el
  // cronograma cuyos bloques coinciden con los registros de esa fecha, así el
  // informe sale correcto sin importar cuál esté activo ahora mismo.
  const _candidatosCrono = (operacionActual === 'zipaquira' && typeof CRONOGRAMA_ZIPAQUIRA_TEMPORAL !== 'undefined')
    ? [CRONOGRAMA_ZIPAQUIRA_TEMPORAL, CRONOGRAMA_ZIPAQUIRA]
    : [CRONOGRAMA_POR_SEDE[operacionActual]];
  const _setsCrono = _candidatosCrono.map(c => {
    const s = new Set();
    (c.turnos || []).forEach(t => t.checkpoints.forEach(cp => cp.bloques.forEach(b => s.add(b.id))));
    return { c, ids: s };
  });
  const cronogramaDeFecha = (registros) => {
    const ids = Object.keys(registros || {});
    for (const sc of _setsCrono) { if (ids.some(id => sc.ids.has(id))) return sc.c; }
    return _candidatosCrono[_candidatosCrono.length - 1]; // por defecto, el normal
  };

  let seccionesHtml = '';
  for (const fecha of fechas) {
    const diaSemana = _diaSemanaDe(fecha);
    const registros = todosLosRegistros[fecha] || {};
    const fotosFecha = todasLasFotos[fecha] || {};
    const adicionalesFecha = todasLasAdicionales[fecha] || {};
    const entregasFecha = todasLasEntregas[fecha] || {};
    const cfgFecha = cronogramaDeFecha(registros);
    const turnosFecha = turnoIdFiltro ? cfgFecha.turnos.filter(t => t.id === turnoIdFiltro) : cfgFecha.turnos;
    for (const turno of turnosFecha) {
      const bloques = turno.checkpoints.flatMap(cp => cp.bloques).filter(b => (b.actividad[diaSemana] || '').trim());
      const adicionales = adicionalesFecha[turno.id] || [];
      const entregas = entregasFecha[turno.id] || [];
      if (!bloques.length && !adicionales.length && !entregas.length) continue;
      const filas = [];
      for (const cp of turno.checkpoints) {
        const bloquesCp = cp.bloques.filter(b => (b.actividad[diaSemana] || '').trim());
        if (!bloquesCp.length) continue;
        const checkpointId = _idReporteCheckpoint(turno.id, cp.hora);
        filas.push(...await _filasActividadInforme(checkpointId, 'Reporte de datos de equipos ' + cp.hora, registros, fotosFecha, fotosInforme, conteo));
        for (const b of bloquesCp) filas.push(...await _filasActividadInforme(b.id, _textoConSeccionDeFiltros(b.actividad[diaSemana], fecha), registros, fotosFecha, fotosInforme, conteo));
      }
      for (const a of adicionales) filas.push(...await _filasActividadInforme(a.id, a.descripcion, registros, fotosFecha, fotosInforme, conteo));
      // La entrega de turno va primero (arriba), y después las actividades —
      // quien entrega el turno es quien marca lo realizado.
      const entregaHtml = entregas.map(ent => `<div style="margin-bottom:14px;padding:12px 14px;background:var(--surface2);border-radius:6px;border:1px solid var(--border)">${_construirHtmlEntregaTurno(ent, false)}</div>`).join('');
      seccionesHtml += `<div class="section-title">${esc(turno.nombre)} — ${esc(DIAS_SEMANA_LABEL[diaSemana])} ${esc(fmtFecha(fecha))}</div>
        ${entregaHtml}
        ${(bloques.length || adicionales.length) ? `<table><thead><tr><th>Actividad</th><th>Estado</th><th>Detalle</th><th>Observaciones</th></tr></thead><tbody>${filas.join('')}</tbody></table>` : ''}`;
    }
  }
  return seccionesHtml;
}

/** El documento imprimible del informe. */
function _documentoInformeCronograma(desde, hasta, fechas, turnoIdFiltro, turnosAIncluir, seccionesHtml) {
  const htmlTexto = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<title>Actividades Diarias — ${esc(desde)} a ${esc(hasta)}</title>
<style>
body{font-family:Arial,sans-serif;font-size:12px;color:#222;margin:0;padding:24px}
h1{font-size:18px;color:#02457A;margin-bottom:4px}
.sub{font-size:11px;color:#666;margin-bottom:20px}
table{width:100%;border-collapse:collapse;margin-bottom:18px}
th{background:#02457A;color:#fff;padding:6px 10px;text-align:left;font-size:11px;text-transform:uppercase}
td{padding:6px 10px;border-bottom:1px solid #eee;font-size:12px;vertical-align:top}
.section-title{background:#e8eef7;color:#02457A;font-size:11px;font-weight:700;text-transform:uppercase;letter-spacing:1px;padding:6px 10px;margin-bottom:8px;margin-top:16px;border-left:3px solid #02457A}
@media print{body{padding:0}}
</style></head><body>
<h1>Actividades Diarias</h1>
<div class="sub">${esc(fmtFecha(desde))} a ${esc(fmtFecha(fechas[fechas.length - 1] || hasta))}${turnoIdFiltro ? ' · ' + esc(turnosAIncluir[0].nombre) : ''} · Generado el ${new Date().toLocaleString('es-CO')}</div>
${_avisoRangoRecortado(fechas, hasta, 62) ? `<div class="sub" style="color:var(--estado-alerta-tx)">${_icono('alerta')} ${esc(_avisoRangoRecortado(fechas, hasta, 62))}</div>` : ''}
${seccionesHtml || '<p>No hay actividades configuradas para este rango.</p>'}
<script>window.onload=()=>window.print()<\/script>
</body></html>`;
  return htmlTexto;
}

/** El texto que acompaña el PDF al compartirlo desde el iPhone (WhatsApp lo
 *  pone debajo del archivo): sede, turno, día y cuántas actividades se
 *  hicieron. Ej.: "Actividades diarias · O-I ZIPAQUIRA / Turno 2 · Lunes
 *  15/12/2026 / 14 realizadas · 1 no realizada · 2 sin marcar". */
function _mensajeInformeCronograma(desde, ultimo, turnoIdFiltro, turnosAIncluir, conteo) {
  const sede = (typeof OPERACIONES !== 'undefined' && OPERACIONES[operacionActual]?.nombre) || '';
  const dias = desde === ultimo ? DIAS_SEMANA_LABEL[_diaSemanaDe(desde)] + ' ' + fmtFecha(desde) : fmtFecha(desde) + ' a ' + fmtFecha(ultimo);
  const turno = turnoIdFiltro ? turnosAIncluir[0].nombre : 'Todos los turnos';
  const cuenta = (n, uno, varios) => n + ' ' + (n === 1 ? uno : varios);
  const total = conteo.realizadas + conteo.noRealizadas + conteo.sinMarcar;
  const resumen = total ? [cuenta(conteo.realizadas, 'realizada', 'realizadas'), cuenta(conteo.noRealizadas, 'no realizada', 'no realizadas'),
    conteo.sinMarcar + ' sin marcar'].join(' · ') : 'Sin actividades en este rango';
  return ['Actividades diarias' + (sede ? ' · ' + sede : ''), turno + ' · ' + dias, resumen].join('\n');
}

async function descargarInformeCronograma(boton) {
  const desde = document.getElementById('cronInformeDesde')?.value;
  const hasta = document.getElementById('cronInformeHasta')?.value;
  const turnoIdFiltro = document.getElementById('cronInformeTurno')?.value || '';
  if (!desde || !hasta) { alert('Selecciona la fecha inicial y final del informe.'); return; }
  if (desde > hasta) { alert('La fecha inicial no puede ser posterior a la final.'); return; }
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  if (!cfg) { alert('Esta sede no tiene cronograma configurado.'); return; }
  const turnosAIncluir = turnoIdFiltro ? cfg.turnos.filter(t => t.id === turnoIdFiltro) : cfg.turnos;
  if (!turnosAIncluir.length) { alert('Turno no válido.'); return; }

  // En computador, abrir la pestaña YA (antes de cualquier await) para que
  // el navegador no la bloquee como pop-up. En celular va al visor interno.
  const ventana = _esNavegadorMovil() ? null : window.open('', '_blank');

  // Armar el informe puede tardar (lee varios días y baja cada foto). Sin
  // aviso, en el celular parece que el botón "no hace nada".
  const btn = boton || document.getElementById('btnDescargarInformeCron');
  const btnHtml = btn ? btn.innerHTML : '';
  if (btn) { btn.disabled = true; btn.innerHTML = 'Generando informe…'; }

  try {
    const fechas = _fechasInformeCronograma(desde, hasta);

    if (btn) btn.innerHTML = 'Leyendo actividades…';
    const [todosLosRegistros, todasLasFotos, todasLasAdicionales, todasLasEntregas] = await Promise.all([
      _leerTodosRegistrosCronogramaAgrupados(),
      _leerTodasFotosCronogramaAgrupadas(),
      _leerTodasAdicionalesCronogramaAgrupadas(),
      operacionActual === 'zipaquira' ? _leerTodasEntregasTurnoAgrupadas() : Promise.resolve({}),
    ]);

    const fotosInforme = await _fotosInformeCronograma(fechas, todasLasFotos, btn);
    const conteo = { realizadas: 0, noRealizadas: 0, sinMarcar: 0 };
    const seccionesHtml = await _seccionesInformeCronograma(fechas, { todosLosRegistros, todasLasFotos, todasLasAdicionales, todasLasEntregas }, turnoIdFiltro, fotosInforme, conteo);
    const htmlTexto = _documentoInformeCronograma(desde, hasta, fechas, turnoIdFiltro, turnosAIncluir, seccionesHtml);
    _entregarDocumentoImprimible(htmlTexto, ventana, _mensajeInformeCronograma(desde, fechas[fechas.length - 1] || hasta, turnoIdFiltro, turnosAIncluir, conteo));
  } catch (e) {
    if (ventana) ventana.close();
    console.error('descargarInformeCronograma:', e);
    alert('No se pudo generar el informe: ' + e.message);
  } finally {
    if (btn) { btn.disabled = false; btn.innerHTML = btnHtml; }
  }
}
