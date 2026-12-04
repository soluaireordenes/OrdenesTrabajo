/* ══════════════════════════════════════════════
   INFORMES Y TABLEROS PROPIOS (Configuración → Informes y tableros)

   • DISEÑO DEL PDF de la orden: título, encabezado (empresa / sede),
     código del documento (FO-MT-01…), color, pie y qué secciones lleva.
     Se ve antes de publicar con "Ver cómo queda".
   • INDICADORES con meta y semáforo: el editor arma los de la sede
     (órdenes cerradas, % a tiempo, tiempo medio para cerrar, % preventivas,
     costo…), con su periodo, filtros y meta; salen arriba en el Dashboard
     en verde (en meta), amarillo (cerca) o rojo (fuera de meta).
   • VISTAS GUARDADAS en "Todas las órdenes": cada quien guarda sus
     filtros con un nombre (en su equipo) y los vuelve a poner con un toque.

   El diseño del PDF y los indicadores van en la configuración de la sede
   (versiones, aprobación, historial). Se carga ANTES de configuracion.js.
══════════════════════════════════════════════ */

const INF_TIPOS = ['pdf', 'kpi'];
const INF_COLORES = { '#02457A': 'Azul', '#0F766E': 'Verde azulado', '#7C2D12': 'Ladrillo', '#334155': 'Gris pizarra', '#6D28D9': 'Violeta' };
const INF_SECCIONES = { identificacion: 'Identificación', responsables: 'Responsables y fechas', cierre: 'Ejecución y cierre', falla: 'Modo y causa de la falla',
  tablas: 'Tareas, repuestos, insumos y servicios', observaciones: 'Observaciones de cierre', seguridad: 'Medidas de seguridad', fotos: 'Registro fotográfico', firmas: 'Firmas' };
const INF_MEDIDAS = {
  cerradas: { nombre: 'Órdenes cerradas', unidad: '', sentido: 'mayor' },
  abiertas: { nombre: 'Órdenes abiertas', unidad: '', sentido: 'menor' },
  vencidas: { nombre: 'Órdenes fuera de tiempo', unidad: '', sentido: 'menor' },
  aTiempo: { nombre: 'Cerradas a tiempo', unidad: '%', sentido: 'mayor' },
  mttr: { nombre: 'Tiempo medio para cerrar', unidad: 'h', sentido: 'menor' },
  preventivas: { nombre: 'Preventivas sobre el total', unidad: '%', sentido: 'mayor' },
  costo: { nombre: 'Costo de las cerradas', unidad: '$', sentido: 'menor' },
  correctivas: { nombre: 'Órdenes correctivas nuevas', unidad: '', sentido: 'menor' },
};
const INF_PERIODOS = { 7: 'Últimos 7 días', 30: 'Últimos 30 días', 90: 'Últimos 90 días', 365: 'Último año' };
const _INF_ABIERTAS = ['Borrador', 'Pendiente', 'Aprobada', 'En ejecución'];

/* ── Revisión de lo que se lee de la hoja ── */

function _infValidarPdf(d) {
  if (!d || typeof d !== 'object') return null;
  const secciones = {};
  Object.keys(INF_SECCIONES).forEach(k => { secciones[k] = !d.secciones || d.secciones[k] !== false; });
  return { nombre: 'Diseño del PDF de la orden', titulo: _cfgTexto(d.titulo, 60) || 'Orden de Trabajo', encabezado: _cfgTexto(d.encabezado, 120),
    codigo: _cfgTexto(d.codigo, 30), pie: _cfgTexto(d.pie, 200), color: Object.prototype.hasOwnProperty.call(INF_COLORES, d.color) ? d.color : '#02457A', secciones };
}

function _infValidarKpi(d) {
  if (!d || typeof d !== 'object' || !Object.prototype.hasOwnProperty.call(INF_MEDIDAS, d.medida)) return null;
  const meta = _cfgNumONulo(d.meta);
  const dias = [7, 30, 90, 365].includes(Number(d.dias)) ? Number(d.dias) : 30;
  const nombre = _cfgTexto(d.nombre, 60) || INF_MEDIDAS[d.medida].nombre;
  if (meta === null) return null;
  return { nombre, medida: d.medida, dias, meta, sentido: d.sentido === 'menor' || d.sentido === 'mayor' ? d.sentido : INF_MEDIDAS[d.medida].sentido,
    tolerancia: Math.min(100, Math.max(0, _cfgNumONulo(d.tolerancia) ?? 10)), tipo: _cfgTexto(d.tipo, 40), criticidad: ['A', 'B', 'C'].includes(d.criticidad) ? d.criticidad : '' };
}

function _infValidar(tipo, datos) {
  if (tipo === 'pdf') return _infValidarPdf(datos);
  if (tipo === 'kpi') return _infValidarKpi(datos);
  return null;
}

/* ── El PDF de la orden ── */

/** El diseño del PDF de la sede (el publicado, o el de siempre). */
function _infPdfDe(sede = operacionActual) {
  const p = _cfgActivos(sede, 'pdf')[0];
  return p ? p.Datos : _infValidarPdf({});
}

/* ── Indicadores ── */

/** Fecha de una orden en milisegundos; una fecha sola ("2026-12-04") cuenta al mediodía. */
function _infFecha(s) {
  const t = String(s || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const [a, m, d] = t.split('-').map(Number); return new Date(a, m - 1, d, 12).getTime(); }
  const v = Date.parse(t);
  return isFinite(v) ? v : NaN;
}

/** El valor de un indicador sobre las órdenes de la sede (null si no hay datos). */
function _infValorKpi(k, ordenes, ahora = Date.now()) {
  const desde = ahora - k.dias * 86400e3;
  const crit = eq => (typeof _actFicha === 'function' ? (_actFicha(eq) || {}).criticidad : '') || '';
  const suyas = ordenes.filter(o => (!k.tipo || o.TipoMantenimiento === k.tipo) && (!k.criticidad || crit(o.Equipo) === k.criticidad));
  const cerradas = suyas.filter(o => o.Estado === 'Cerrada' && _infFecha(o.FechaCierre) >= desde && _infFecha(o.FechaCierre) <= ahora);
  const pct = (a, b) => (b ? Math.round(a / b * 1000) / 10 : null);
  const horasCierre = o => (_infFecha(o.FechaCierre) - _infFecha(o.FechaCreacion)) / 3600e3;
  switch (k.medida) {
    case 'cerradas': return cerradas.length;
    case 'abiertas': return suyas.filter(o => _INF_ABIERTAS.includes(o.Estado || 'Borrador')).length;
    case 'vencidas': return typeof _autoSla === 'function' ? suyas.filter(o => (_autoSla(o, operacionActual, ahora) || {}).vencida).length : null;
    case 'aTiempo': {
      const sla = _cfgActivos(operacionActual, 'sla')[0];
      const medibles = sla ? cerradas.filter(o => sla.Datos.horas[o.Prioridad || 'Media'] && isFinite(horasCierre(o))) : [];
      return pct(medibles.filter(o => horasCierre(o) <= sla.Datos.horas[o.Prioridad || 'Media']).length, medibles.length);
    }
    case 'mttr': {
      const horas = cerradas.map(horasCierre).filter(h => isFinite(h) && h >= 0);
      return horas.length ? Math.round(horas.reduce((a, b) => a + b, 0) / horas.length * 10) / 10 : null;
    }
    case 'preventivas': return pct(cerradas.filter(o => /preventiv/i.test(o.TipoMantenimiento || '')).length, cerradas.length);
    case 'costo': return cerradas.reduce((s, o) => s + (parseFloat(o.CostoReal) || 0), 0);
    case 'correctivas': return suyas.filter(o => /correctiv/i.test(o.TipoMantenimiento || '') && _infFecha(o.FechaCreacion) >= desde).length;
    default: return null;
  }
}

/** verde (en meta), amarillo (cerca: dentro de la tolerancia), rojo o gris (sin datos). */
function _infSemaforo(k, valor) {
  if (valor === null || valor === undefined) return 'gris';
  if (k.sentido === 'mayor' ? valor >= k.meta : valor <= k.meta) return 'verde';
  const margen = Math.abs(k.meta) * k.tolerancia / 100;
  return (k.sentido === 'mayor' ? valor >= k.meta - margen : valor <= k.meta + margen) ? 'amarillo' : 'rojo';
}

function _infTextoValor(k, v) {
  if (v === null || v === undefined) return '—';
  const u = INF_MEDIDAS[k.medida].unidad;
  if (u === '$') return '$' + Math.round(v).toLocaleString('es-CO');
  return v.toLocaleString('es-CO') + (u === '%' ? ' %' : u ? ' ' + u : '');
}

/** Los indicadores de la sede, arriba en el Dashboard. */
function _infPintarTablero() {
  const cont = document.getElementById('kpiTablero');
  if (!cont) return;
  const kpis = operacionActual ? _cfgActivos(operacionActual, 'kpi').map(x => x.Datos) : [];
  cont.hidden = !kpis.length;
  if (!kpis.length) { cont.innerHTML = ''; return; }
  const ordenes = typeof allOrdenes !== 'undefined' ? allOrdenes : [];
  const etiquetas = { verde: 'En meta', amarillo: 'Cerca de la meta', rojo: 'Fuera de meta', gris: 'Sin datos' };
  cont.innerHTML = String(html`
    <div class="kpi-tablero-titulo">Indicadores de la sede</div>
    <div class="kpi-tablero-rejilla">${kpis.map(k => {
      const v = _infValorKpi(k, ordenes);
      const s = _infSemaforo(k, v);
      return html`<div class="inf-kpi inf-kpi-${s}">
        <div class="inf-kpi-nombre">${k.nombre}</div>
        <div class="inf-kpi-valor">${_infTextoValor(k, v)}</div>
        <div class="inf-kpi-meta">Meta ${k.sentido === 'mayor' ? '≥' : '≤'} ${_infTextoValor(k, k.meta)} · ${INF_PERIODOS[k.dias]}${k.tipo ? ' · ' + k.tipo : ''}${k.criticidad ? ' · Crit. ' + k.criticidad : ''}</div>
        <span class="inf-kpi-estado">${etiquetas[s]}</span>
      </div>`;
    })}</div>`);
}

/* ── Vistas guardadas (Todas las órdenes) ── */

const _LS_VISTAS = 'vistasOrdenes_';

function _infVistas() {
  try { const v = JSON.parse(localStorage.getItem(_LS_VISTAS + operacionActual) || '[]'); return Array.isArray(v) ? v.filter(x => x && x.nombre) : []; }
  catch (_) { return []; }
}

function _infGuardarVistas(vistas) {
  try { localStorage.setItem(_LS_VISTAS + operacionActual, JSON.stringify(vistas.slice(0, 20))); return true; } catch (_) { return false; }
}

function pintarVistasOrdenes() {
  const sel = document.getElementById('filtroVista');
  if (!sel) return;
  const vistas = _infVistas();
  sel.innerHTML = '<option value="">Vistas guardadas…</option>' + vistas.map((v, i) => `<option value="${i}">${esc(v.nombre)}</option>`).join('');
  sel.hidden = !vistas.length;
  const borrar = document.getElementById('btnBorrarVista');
  if (borrar) borrar.hidden = true;
}

async function guardarVistaOrdenes() {
  const filtros = { texto: document.getElementById('filtroTexto')?.value || '', estado: document.getElementById('filtroEstado')?.value || '', tipo: document.getElementById('filtroTipo')?.value || '' };
  if (!filtros.texto && !filtros.estado && !filtros.tipo) { aviso('Primero pon algún filtro (búsqueda, estado o tipo) y después guárdalo como vista.', 'advertencia'); return; }
  const datos = await pedirDatos({ titulo: 'Guardar esta vista', texto: 'Queda en este equipo, para volver a poner estos filtros con un toque.', aceptar: 'Guardar',
    campos: [{ nombre: 'nombre', etiqueta: 'Nombre de la vista', placeholder: 'Correctivas abiertas', requerido: true }] });
  if (!datos) return;
  const nombre = String(datos.nombre).trim().slice(0, 40);
  const vistas = _infVistas().filter(v => v.nombre.toLowerCase() !== nombre.toLowerCase());
  vistas.unshift({ nombre, ...filtros });
  if (!_infGuardarVistas(vistas)) { aviso('Este navegador no deja guardar vistas (modo privado o sin espacio).', 'error'); return; }
  pintarVistasOrdenes();
  aviso(`Vista "${nombre}" guardada.`, 'exito');
}

function aplicarVistaOrdenes(i) {
  const v = _infVistas()[Number(i)];
  const borrar = document.getElementById('btnBorrarVista');
  if (borrar) borrar.hidden = !v;
  if (!v) return;
  const poner = (id, valor) => { const el = document.getElementById(id); if (!el) return; if (el.tagName === 'SELECT' && valor && ![...el.options].some(o => o.value === valor)) return; el.value = valor; };
  poner('filtroTexto', v.texto); poner('filtroEstado', v.estado); poner('filtroTipo', v.tipo);
  filtrarOrdenes();
}

async function borrarVistaOrdenes() {
  const sel = document.getElementById('filtroVista');
  const v = _infVistas()[Number(sel?.value)];
  if (!v || !(await confirmarAccion({ titulo: `¿Borrar la vista "${v.nombre}"?`, aceptar: 'Borrar', peligro: true }))) return;
  _infGuardarVistas(_infVistas().filter(x => x.nombre !== v.nombre));
  pintarVistasOrdenes();
}

/* ── Lo que cambió ── */

function _infCambios(tipo, antes, d) {
  if (tipo === 'kpi') {
    const texto = k => `${k.nombre}: ${INF_MEDIDAS[k.medida].nombre.toLowerCase()}, meta ${k.sentido === 'mayor' ? '≥' : '≤'} ${_infTextoValor(k, k.meta)}, ${INF_PERIODOS[k.dias].toLowerCase()}${k.tipo ? ', ' + k.tipo : ''}${k.criticidad ? ', crit. ' + k.criticidad : ''}`;
    return !antes ? [`Indicador nuevo — ${texto(d)}.`] : texto(antes) === texto(d) ? [] : [`Indicador — ${texto(d)} (antes ${texto(antes)}).`];
  }
  const out = [];
  if (!antes) return [`Diseño del PDF: "${d.titulo}"${d.codigo ? ' · ' + d.codigo : ''}, color ${INF_COLORES[d.color].toLowerCase()}.`];
  ['titulo', 'encabezado', 'codigo', 'pie'].forEach(k => { if (antes[k] !== d[k]) out.push(`PDF — ${{ titulo: 'título', encabezado: 'encabezado', codigo: 'código', pie: 'pie' }[k]}: "${d[k] || '(vacío)'}".`); });
  if (antes.color !== d.color) out.push(`PDF — color ${INF_COLORES[d.color].toLowerCase()}.`);
  const quitadas = Object.keys(INF_SECCIONES).filter(k => antes.secciones[k] && !d.secciones[k]).map(k => INF_SECCIONES[k]);
  const puestas = Object.keys(INF_SECCIONES).filter(k => !antes.secciones[k] && d.secciones[k]).map(k => INF_SECCIONES[k]);
  if (quitadas.length) out.push(`PDF — sin: ${quitadas.join(', ')}.`);
  if (puestas.length) out.push(`PDF — con: ${puestas.join(', ')}.`);
  return out;
}

/* ── Pantalla: Configuración → Informes y tableros ── */

function renderCfgInformes() {
  const cont = document.getElementById('cfgInformes');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'informes') { cont.innerHTML = String(_cfgEdicion.tipo === 'pdf' ? _infHtmlEditorPdf() : _infHtmlEditorKpi()); return; }
  const sede = operacionActual;
  const pdf = _cfgDe(sede).publicada.find(x => x.Tipo === 'pdf');
  const kpis = _cfgDe(sede).publicada.filter(x => x.Tipo === 'kpi').sort((a, b) => a.Datos.nombre.localeCompare(b.Datos.nombre, 'es'));
  const propuesta = esAdmin() ? '' : ' (queda como propuesta)';
  const ordenes = typeof allOrdenes !== 'undefined' ? allOrdenes : [];
  cont.innerHTML = String(html`
    <h3 class="cfg-h3">PDF de la orden de trabajo</h3>
    <p class="cap-sub cfg-p">Título, encabezado, código del documento, color, pie y qué secciones lleva el PDF que se descarga o imprime de cada orden.</p>
    <div class="cfg-acciones">
      <button type="button" class="btn btn-primary" data-onclick="cfgEditarPdf()">${pdf ? 'Cambiar' : 'Diseñar'} el PDF${propuesta}</button>
      ${pdf ? _cfgHtmlEstadoItem(sede, pdf) : html`<span class="cap-sub">Hoy sale el de siempre.</span>`}
    </div>
    <h3 class="cfg-h3">Indicadores del Dashboard</h3>
    <p class="cap-sub cfg-p">Cada indicador tiene su meta y sale arriba en el Dashboard en verde (en meta), amarillo (cerca) o rojo (fuera de meta).</p>
    <div class="cfg-acciones"><button type="button" class="btn btn-primary" data-onclick="cfgNuevoKpi()">Nuevo indicador${propuesta}</button></div>
    ${kpis.length ? html`<div class="card"><div class="card-body relleno-14"><div class="desplazable"><table class="tabla-datos cfg-tabla">
      <thead><tr><th>Indicador</th><th>Mide</th><th>Meta</th><th class="cfg-der">Hoy</th><th>Estado</th><th class="cfg-der">Acciones</th></tr></thead>
      <tbody>${kpis.map(it => { const k = it.Datos; const v = it.Estado === 'Archivado' ? null : _infValorKpi(k, ordenes); return html`<tr${it.Estado === 'Archivado' ? html.crudo(' class="cfg-fila-archivada"') : ''}>
        <td class="cfg-fuerte">${k.nombre}</td>
        <td>${INF_MEDIDAS[k.medida].nombre} <span class="cfg-sub">· ${INF_PERIODOS[k.dias]}${k.tipo ? ' · ' + k.tipo : ''}${k.criticidad ? ' · Crit. ' + k.criticidad : ''}</span></td>
        <td class="cfg-nowrap">${k.sentido === 'mayor' ? '≥' : '≤'} ${_infTextoValor(k, k.meta)}</td>
        <td class="cfg-der cfg-nowrap">${it.Estado === 'Archivado' ? '' : html`<span class="inf-punto inf-punto-${_infSemaforo(k, v)}"></span> ${_infTextoValor(k, v)}`}</td>
        <td>${_cfgHtmlEstadoItem(sede, it)}</td>
        <td class="cfg-der cfg-nowrap">${it.Estado === 'Archivado' ? '' : html`<button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgEditarKpi(${html.arg(it.Id)})">Cambiar</button>`}
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="cfgArchivar(${html.arg(it.Id)})">${it.Estado === 'Archivado' ? 'Volver a activar' : 'Archivar'}</button></td>
      </tr>`; })}</tbody></table></div></div></div>` : ''}`);
}

function cfgEditarPdf() {
  const item = _cfgDe(operacionActual).publicada.find(x => x.Tipo === 'pdf');
  if (item && _cfgAvisarPendiente(item.Id)) return;
  _cfgEdicion = item
    ? { sub: 'informes', tipo: 'pdf', id: item.Id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))), volverActivo: item.Estado === 'Archivado' }
    : { sub: 'informes', tipo: 'pdf', id: _cfgNuevoId(), nuevo: true, versionBase: 0,
      datos: { ..._infValidarPdf({}), encabezado: OPERACIONES[operacionActual]?.nombre || '' } };
  renderCfgInformes();
}

function cfgNuevoKpi() {
  _cfgEdicion = { sub: 'informes', tipo: 'kpi', id: _cfgNuevoId(), nuevo: true, versionBase: 0,
    datos: { nombre: '', medida: 'aTiempo', dias: 30, meta: 90, sentido: 'mayor', tolerancia: 10, tipo: '', criticidad: '' } };
  renderCfgInformes();
}

function cfgEditarKpi(id) {
  const item = _cfgItem(operacionActual, id);
  if (!item || _cfgAvisarPendiente(id)) return;
  _cfgEdicion = { sub: 'informes', tipo: 'kpi', id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))) };
  renderCfgInformes();
}

function _infHtmlEditorPdf() {
  const d = _cfgEdicion.datos;
  const campo = (k, etiqueta, max, ph) => html`<div class="field"><label for="infPdf_${k}">${etiqueta}</label><input id="infPdf_${k}" maxlength="${max}" value="${d[k]}" placeholder="${ph}" data-onchange="_cfgEditarValor(${html.arg(k)}, this.value)"></div>`;
  return html`
    <div class="card"><div class="card-head">PDF de la orden de trabajo</div>
      <div class="card-body relleno-18">
        <div class="rejilla-campos">
          ${campo('titulo', 'Título', 60, 'Orden de Trabajo')}
          ${campo('encabezado', 'Encabezado (empresa / sede)', 120, 'SolucionAIRE · Planta')}
          ${campo('codigo', 'Código del documento', 30, 'FO-MT-01 v2')}
          <div class="field"><label for="infPdf_color">Color</label><select id="infPdf_color" data-onchange="_cfgEditarValor('color', this.value)">
            ${Object.entries(INF_COLORES).map(([c, n]) => html`<option value="${c}"${c === d.color ? html.crudo(' selected') : ''}>${n}</option>`)}</select></div>
        </div>
        ${campo('pie', 'Pie de página', 200, 'Documento controlado — no imprimir sin revisar la versión')}
        <fieldset class="cfg-grupo-equipos" style="margin-top:10px"><legend>Secciones</legend>
          ${Object.entries(INF_SECCIONES).map(([k, t]) => html`<label class="cfg-equipo"><input type="checkbox" value="${k}"${d.secciones[k] ? html.crudo(' checked') : ''} data-onchange="_infSeccion(this.value, this.checked)"> ${t}</label>`)}</fieldset>
        <div class="cfg-acciones"><button type="button" class="btn btn-ghost btn-sm" data-onclick="infVerPdf()">Ver cómo queda</button></div>
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _infSeccion(k, si) { if (Object.prototype.hasOwnProperty.call(INF_SECCIONES, k)) _cfgEdicion.datos.secciones[k] = !!si; }

/** "Ver cómo queda": el PDF de la última orden cerrada (o de una de muestra) con el diseño que se está armando. */
function infVerPdf() {
  const cfg = _infValidarPdf(_cfgEdicion.datos);
  const ordenes = typeof allOrdenes !== 'undefined' ? allOrdenes : [];
  const o = ordenes.filter(x => x.Estado === 'Cerrada').slice(-1)[0] || { NumeroOrden: 'OT-MUESTRA', Title: 'Cambio de rodamientos del motor', Equipo: 'Equipo de muestra',
    TipoMantenimiento: 'Correctivo', Prioridad: 'Alta', Estado: 'Cerrada', Responsable: 'Técnico', EjecutadoPor: 'Técnico', FechaInicio: _isoLocal(new Date()),
    FechaCierre: _isoLocal(new Date()), TiempoReal: '2h', ObsCierre: 'Trabajo de muestra para ver el diseño.', ModoFalla: 'Vibración alta', CausaFalla: 'Rodamiento dañado',
    tareas: [{ descripcion: 'Cambiar rodamientos', ok: true }], repuestos: [], insumos: [], servicios: [] };
  _mostrarDocumentoEnVisor(_htmlOrdenPdf(o, '', cfg));
}

function _infHtmlEditorKpi() {
  const d = _cfgEdicion.datos;
  const m = INF_MEDIDAS[d.medida];
  const tipos = typeof _tiposOrdenSede === 'function' ? _tiposOrdenSede() : [];
  return html`
    <div class="card"><div class="card-head">${_cfgEdicion.nuevo ? 'Nuevo indicador' : 'Cambiar el indicador'}</div>
      <div class="card-body relleno-18">
        <div class="rejilla-campos">
          <div class="field"><label for="infKpiMedida">Qué mide *</label><select id="infKpiMedida" data-onchange="_infKpiMedida(this.value)">
            ${Object.entries(INF_MEDIDAS).map(([k, x]) => html`<option value="${k}"${k === d.medida ? html.crudo(' selected') : ''}>${x.nombre}${x.unidad && x.unidad !== '$' ? ` (${x.unidad})` : ''}</option>`)}</select></div>
          <div class="field"><label for="infKpiNombre">Nombre</label><input id="infKpiNombre" maxlength="60" value="${d.nombre}" placeholder="${m.nombre}" data-onchange="_cfgEditarValor('nombre', this.value)"></div>
          <div class="field"><label for="infKpiDias">Periodo</label><select id="infKpiDias" data-onchange="_cfgEditarValor('dias', this.value)">
            ${Object.entries(INF_PERIODOS).map(([k, t]) => html`<option value="${k}"${Number(k) === Number(d.dias) ? html.crudo(' selected') : ''}>${t}</option>`)}</select></div>
        </div>
        <div class="rejilla-campos">
          <div class="field"><label for="infKpiSentido">Está bien cuando es</label><select id="infKpiSentido" data-onchange="_cfgEditarValor('sentido', this.value)">
            <option value="mayor"${d.sentido === 'mayor' ? html.crudo(' selected') : ''}>Mayor o igual a la meta</option>
            <option value="menor"${d.sentido === 'menor' ? html.crudo(' selected') : ''}>Menor o igual a la meta</option></select></div>
          <div class="field"><label for="infKpiMeta">Meta *${m.unidad ? ` (${m.unidad})` : ''}</label><input id="infKpiMeta" inputmode="decimal" value="${d.meta ?? ''}" data-onchange="_cfgAlertaNumero('meta', this.value)"></div>
          <div class="field"><label for="infKpiTolerancia">Amarillo hasta (% de la meta)</label><input id="infKpiTolerancia" inputmode="decimal" value="${d.tolerancia ?? 10}" data-onchange="_cfgAlertaNumero('tolerancia', this.value)"></div>
        </div>
        <div class="rejilla-campos">
          <div class="field"><label for="infKpiTipo">Solo órdenes de tipo</label><select id="infKpiTipo" data-onchange="_cfgEditarValor('tipo', this.value)">
            <option value="">Todos los tipos</option>${tipos.map(t => html`<option value="${t}"${t === d.tipo ? html.crudo(' selected') : ''}>${t}</option>`)}</select></div>
          <div class="field"><label for="infKpiCrit">Solo equipos de criticidad</label><select id="infKpiCrit" data-onchange="_cfgEditarValor('criticidad', this.value)">
            <option value="">Todas</option>${['A', 'B', 'C'].map(c => html`<option value="${c}"${c === d.criticidad ? html.crudo(' selected') : ''}>${c}</option>`)}</select></div>
        </div>
        ${d.medida === 'aTiempo' || d.medida === 'vencidas' ? html`<p class="cap-sub cfg-p">Usa los tiempos de atención de Automatización.</p>` : ''}
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _infKpiMedida(medida) {
  if (!Object.prototype.hasOwnProperty.call(INF_MEDIDAS, medida)) return;
  Object.assign(_cfgEdicion.datos, { medida, sentido: INF_MEDIDAS[medida].sentido });
  _cfgRepintarEditor();
}

function _infPrepararPdf(sede, e) { return { datos: _infValidarPdf(e.datos) }; }

function _infPrepararKpi(sede, e) {
  const d = e.datos;
  if (d.meta === '' || d.meta === null || d.meta === undefined || !isFinite(Number(d.meta))) return { error: 'Escribe la meta (un número; usa punto para decimales).' };
  if (d.tolerancia !== '' && d.tolerancia !== undefined && !(Number(d.tolerancia) >= 0 && Number(d.tolerancia) <= 100)) return { error: 'El amarillo va de 0 a 100 % de la meta.' };
  const datos = _infValidarKpi(d);
  return datos ? { datos } : { error: 'Revisa el indicador: falta algún dato.' };
}
