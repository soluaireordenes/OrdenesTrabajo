/* ══════════════════════════════════════════════
   DATOS MAESTROS (Configuración → Activos y fallas)

   Lo que la sede sabe de sus equipos, armado sin tocar el código y con las
   mismas versiones, aprobación e historial que el resto de la configuración:

   • ÁRBOL DE ACTIVOS (como en ISO 14224: sede → sistema → equipo →
     componente): de cada equipo, el sistema al que pertenece, dónde está,
     de qué equipo es parte (un motor de una bomba), su criticidad (A, B o
     C), fabricante y modelo. La criticidad sale junto al equipo en las
     órdenes, para atender primero lo que más importa.
   • CATÁLOGO DE FALLAS: los modos de falla de la sede (fuga, vibración,
     no arranca…) con sus causas. Al cerrar una orden correctiva se elige
     el modo y la causa (obligatorio si así se pide), y queda en la orden
     (ModoFalla, CausaFalla) para saber qué falla más y en qué equipos.

   Se carga ANTES de configuracion.js (sus validaciones se usan al leer la
   configuración guardada en el equipo, apenas arranca la app).
══════════════════════════════════════════════ */

const ACT_TIPOS = ['activos', 'fallas'];
const ACT_CRITICIDAD = { A: 'A · Crítico', B: 'B · Importante', C: 'C · Normal' };
const ACT_CAMPOS = ['sistema', 'ubicacion', 'padre', 'criticidad', 'fabricante', 'modelo'];

/* ── Revisión de lo que se lee de la hoja ── */

function _actValidarActivos(d) {
  if (!d || typeof d !== 'object' || !d.equipos || typeof d.equipos !== 'object' || Array.isArray(d.equipos)) return null;
  const equipos = {};
  Object.entries(d.equipos).slice(0, 600).forEach(([eq, f]) => {
    const clave = _cfgTexto(eq, 60);
    if (!clave || !f || typeof f !== 'object') return;
    const fila = { sistema: _cfgTexto(f.sistema, 60), ubicacion: _cfgTexto(f.ubicacion, 60), padre: _cfgTexto(f.padre, 60),
      criticidad: Object.prototype.hasOwnProperty.call(ACT_CRITICIDAD, f.criticidad) ? f.criticidad : '', fabricante: _cfgTexto(f.fabricante, 60), modelo: _cfgTexto(f.modelo, 60) };
    if (ACT_CAMPOS.some(k => fila[k])) equipos[clave] = fila;
  });
  // "Es parte de" solo apunta a otro equipo de la lista y nunca en círculo.
  Object.keys(equipos).forEach(eq => {
    const vistos = new Set([eq]);
    let p = equipos[eq].padre;
    while (p) {
      if (vistos.has(p)) { equipos[eq].padre = ''; break; }
      vistos.add(p);
      p = equipos[p] ? equipos[p].padre : '';
    }
    if (equipos[eq].padre === eq) equipos[eq].padre = '';
  });
  return Object.keys(equipos).length ? { nombre: 'Árbol de activos', equipos } : null;
}

function _actValidarFallas(d) {
  if (!d || typeof d !== 'object' || !Array.isArray(d.modos)) return null;
  const vistos = new Set();
  const modos = d.modos.slice(0, 60).map(m => ({ nombre: _cfgTexto(m && m.nombre, 60), causas: _cfgListaTextos(m && m.causas, 60, 30) }))
    .filter(m => m.nombre && !vistos.has(m.nombre.toLowerCase()) && vistos.add(m.nombre.toLowerCase()));
  return modos.length ? { nombre: 'Catálogo de fallas', modos, exigir: !!d.exigir } : null;
}

function _actValidar(tipo, datos) {
  if (tipo === 'activos') return _actValidarActivos(datos);
  if (tipo === 'fallas') return _actValidarFallas(datos);
  return null;
}

/* ── Lo que se usa en las órdenes ── */

function _actFicha(equipo, sede = operacionActual) {
  const a = _cfgActivos(sede, 'activos')[0];
  return (a && a.Datos.equipos[equipo]) || null;
}

/** La etiqueta de criticidad junto al equipo ('' si no tiene). */
function _actHtmlCriticidad(equipo) {
  const f = _actFicha(equipo);
  if (!f || !f.criticidad) return '';
  return String(html`<span class="badge act-crit act-crit-${f.criticidad.toLowerCase()}" title="Criticidad del equipo: ${ACT_CRITICIDAD[f.criticidad]}">Crit. ${f.criticidad}</span>`);
}

function _actCatalogo(sede = operacionActual) {
  const c = _cfgActivos(sede, 'fallas')[0];
  return c ? c.Datos : null;
}

/** ¿El cierre de esta orden pide el modo de falla? (solo las correctivas). */
function _actPideFalla(o) {
  return !!_actCatalogo() && /correctiv/i.test(String(o && o.TipoMantenimiento || ''));
}

/** Pinta los selectores de modo y causa en el cierre (o los esconde). */
function _actPrepararCierre(o) {
  const caja = document.getElementById('mFallaCaja');
  if (!caja) return;
  const cat = _actCatalogo();
  caja.hidden = !_actPideFalla(o);
  if (caja.hidden) return;
  const modo = document.getElementById('mModoFalla');
  modo.innerHTML = '<option value="">Elegir…</option>' + cat.modos.map(m => `<option value="${esc(m.nombre)}">${esc(m.nombre)}</option>`).join('');
  modo.value = cat.modos.some(m => m.nombre === o.ModoFalla) ? o.ModoFalla : '';
  _actPintarCausas(o.CausaFalla || '');
  document.getElementById('mFallaEtiqueta').textContent = cat.exigir ? 'Modo de falla *' : 'Modo de falla';
}

function _actPintarCausas(elegida = '') {
  const cat = _actCatalogo();
  const modo = document.getElementById('mModoFalla')?.value || '';
  const sel = document.getElementById('mCausaFalla');
  if (!sel || !cat) return;
  const m = cat.modos.find(x => x.nombre === modo);
  sel.innerHTML = '<option value="">' + (m ? 'Elegir…' : 'Primero el modo') + '</option>' + (m ? m.causas.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('') : '');
  sel.value = m && m.causas.includes(elegida) ? elegida : '';
}

/** Lo que el cierre guarda de la falla, o { error }. */
function _actFallaDelCierre(o) {
  if (!_actPideFalla(o)) return { ModoFalla: o.ModoFalla || '', CausaFalla: o.CausaFalla || '' };
  const modo = document.getElementById('mModoFalla')?.value || '';
  const causa = document.getElementById('mCausaFalla')?.value || '';
  const cat = _actCatalogo();
  const m = cat.modos.find(x => x.nombre === modo);
  if (cat.exigir && !m) return { error: 'Elige el modo de falla de esta orden correctiva.' };
  if (cat.exigir && m && m.causas.length && !causa) return { error: 'Elige la causa de la falla.' };
  return { ModoFalla: m ? m.nombre : '', CausaFalla: m && m.causas.includes(causa) ? causa : '' };
}

/** Las fallas registradas en las órdenes del último año, por modo y equipo. */
function _actResumenFallas(ordenes, ahora = Date.now()) {
  const desde = ahora - 365 * 24 * 3600e3;
  const porModo = new Map();
  ordenes.filter(o => o.ModoFalla && Date.parse(o.FechaCierre || o.FechaCreacion || '') >= desde).forEach(o => {
    const x = porModo.get(o.ModoFalla) || { modo: o.ModoFalla, total: 0, equipos: new Map(), causas: new Map() };
    x.total++;
    x.equipos.set(o.Equipo, (x.equipos.get(o.Equipo) || 0) + 1);
    if (o.CausaFalla) x.causas.set(o.CausaFalla, (x.causas.get(o.CausaFalla) || 0) + 1);
    porModo.set(o.ModoFalla, x);
  });
  const top = m => [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, n]) => `${k} (${n})`).join(', ');
  return [...porModo.values()].sort((a, b) => b.total - a.total).map(x => ({ modo: x.modo, total: x.total, equipos: top(x.equipos), causas: top(x.causas) }));
}

/* ── Lo que cambió ── */

function _actCambios(tipo, antes, d) {
  if (tipo === 'fallas') {
    const texto = x => x.modos.map(m => m.nombre + (m.causas.length ? ` (${m.causas.join(', ')})` : '')).join('; ') + (x.exigir ? ' · obligatorio al cerrar' : '');
    return !antes ? [`Catálogo de fallas: ${texto(d)}.`] : texto(antes) === texto(d) ? [] : [`Catálogo de fallas: ${texto(d)} (antes ${texto(antes)}).`];
  }
  const a = (antes && antes.equipos) || {};
  const nombres = { sistema: 'sistema', ubicacion: 'ubicación', padre: 'es parte de', criticidad: 'criticidad', fabricante: 'fabricante', modelo: 'modelo' };
  const out = [];
  [...new Set(Object.keys(a).concat(Object.keys(d.equipos)))].sort().forEach(eq => {
    const x = a[eq] || {}, y = d.equipos[eq] || {};
    const dif = ACT_CAMPOS.filter(k => (x[k] || '') !== (y[k] || '')).map(k => `${nombres[k]} ${y[k] ? '"' + y[k] + '"' : 'vacío'}`);
    if (dif.length) out.push(`${eq}: ${dif.join(', ')}.`);
  });
  return out.length > 10 ? out.slice(0, 9).concat([`… y ${out.length - 9} equipos más.`]) : out;
}

/* ── Pantalla: Configuración → Activos y fallas ── */

function renderCfgActivos() {
  const cont = document.getElementById('cfgActivos');
  if (!cont) return;
  if (_cfgEdicion && _cfgEdicion.sub === 'activos') { cont.innerHTML = String(_cfgEdicion.tipo === 'fallas' ? _actHtmlEditorFallas() : _actHtmlEditorActivos()); return; }
  const sede = operacionActual;
  const arbol = _cfgDe(sede).publicada.find(x => x.Tipo === 'activos');
  const fallas = _cfgDe(sede).publicada.find(x => x.Tipo === 'fallas');
  const propuesta = esAdmin() ? '' : ' (queda como propuesta)';
  const resumen = typeof allOrdenes !== 'undefined' ? _actResumenFallas(allOrdenes) : [];
  cont.innerHTML = String(html`
    <h3 class="cfg-h3">Árbol de activos</h3>
    <p class="cap-sub cfg-p">De cada equipo: a qué sistema pertenece, dónde está, de qué equipo es parte, qué tan crítico es (A, B o C), fabricante y modelo. La criticidad sale junto al equipo en las órdenes.</p>
    <div class="cfg-acciones">
      <button type="button" class="btn btn-primary" data-onclick="cfgEditarActivos()">${arbol ? 'Cambiar' : 'Armar'} el árbol${propuesta}</button>
      ${arbol ? _cfgHtmlEstadoItem(sede, arbol) : ''}
    </div>
    ${arbol && arbol.Estado !== 'Archivado' ? html`<div class="card mb-16"><div class="card-body relleno-14 act-arbol">${_actHtmlArbol(sede, arbol.Datos)}</div></div>` : ''}

    <h3 class="cfg-h3">Catálogo de fallas</h3>
    <p class="cap-sub cfg-p">Los modos de falla de la sede y sus causas. Al cerrar una orden correctiva se elige el modo y la causa: así se sabe qué falla más y en qué equipos.</p>
    <div class="cfg-acciones">
      <button type="button" class="btn btn-primary" data-onclick="cfgEditarFallas()">${fallas ? 'Cambiar' : 'Armar'} el catálogo${propuesta}</button>
      ${fallas ? _cfgHtmlEstadoItem(sede, fallas) : ''}
    </div>
    ${fallas && fallas.Estado !== 'Archivado' ? html`<div class="card mb-16"><div class="card-body relleno-14">
      <ul class="act-modos">${fallas.Datos.modos.map(m => html`<li><b>${m.nombre}</b>${m.causas.length ? html` <span class="cfg-sub">— ${m.causas.join(', ')}</span>` : ''}</li>`)}</ul>
      <div class="cap-sub">${fallas.Datos.exigir ? 'Obligatorio al cerrar una orden correctiva.' : 'Opcional al cerrar una orden correctiva.'}</div></div></div>` : ''}
    ${resumen.length ? html`<h3 class="cfg-h3">Lo que más falla (último año)</h3>
      <div class="card"><div class="card-body relleno-14"><div class="desplazable"><table class="tabla-datos cfg-tabla">
        <thead><tr><th>Modo de falla</th><th class="cfg-der">Órdenes</th><th>Equipos</th><th>Causas</th></tr></thead>
        <tbody>${resumen.map(x => html`<tr><td class="cfg-fuerte">${x.modo}</td><td class="cfg-der">${x.total}</td><td>${x.equipos}</td><td>${x.causas || '—'}</td></tr>`)}</tbody>
      </table></div></div></div>` : ''}`);
}

/** Sede → sistema → equipo → componentes (los que son parte de otro). */
function _actHtmlArbol(sede, d) {
  const todos = _cfgEquiposDeSede(sede);
  const fila = eq => d.equipos[eq] || {};
  const hijos = padre => Object.keys(d.equipos).filter(eq => d.equipos[eq].padre === padre).sort((a, b) => a.localeCompare(b, 'es'));
  const nodo = eq => {
    const f = fila(eq);
    const sub = hijos(eq);
    return html`<li><span class="act-nodo">${eq}${f.criticidad ? html` <span class="badge act-crit act-crit-${f.criticidad.toLowerCase()}">Crit. ${f.criticidad}</span>` : ''}${f.ubicacion || f.fabricante || f.modelo ? html` <span class="cfg-sub">${[f.ubicacion, [f.fabricante, f.modelo].filter(Boolean).join(' ')].filter(Boolean).join(' · ')}</span>` : ''}</span>
      ${sub.length ? html`<ul>${sub.map(nodo)}</ul>` : ''}</li>`;
  };
  const sistemas = new Map();
  todos.forEach(g => g.equipos.forEach(eq => {
    if (fila(eq).padre) return;
    const s = fila(eq).sistema || g.grupo;
    if (!sistemas.has(s)) sistemas.set(s, []);
    sistemas.get(s).push(eq);
  }));
  return html`<div class="act-sede">${OPERACIONES[sede]?.nombre || sede}</div>
    <ul class="act-sistemas">${[...sistemas.entries()].map(([s, eqs]) => html`<li><span class="act-sistema">${s}</span><ul>${eqs.map(nodo)}</ul></li>`)}</ul>`;
}

function _actEditarUnico(tipo, vacio) {
  const item = _cfgDe(operacionActual).publicada.find(x => x.Tipo === tipo);
  if (item && _cfgAvisarPendiente(item.Id)) return;
  _cfgEdicion = item
    ? { sub: 'activos', tipo, id: item.Id, nuevo: false, versionBase: item.Version, datos: JSON.parse(JSON.stringify(_cfgUltimosDatos(item))), volverActivo: item.Estado === 'Archivado' }
    : { sub: 'activos', tipo, id: _cfgNuevoId(), nuevo: true, versionBase: 0, datos: vacio };
  renderCfgActivos();
}

function cfgEditarActivos() { _actEditarUnico('activos', { equipos: {} }); }
function cfgEditarFallas() {
  _actEditarUnico('fallas', { modos: [{ nombre: 'Fuga', causas: ['Empaque dañado', 'Conexión floja'] }, { nombre: 'Vibración alta', causas: ['Rodamiento dañado', 'Desalineación'] },
    { nombre: 'No arranca', causas: ['Falla eléctrica', 'Protección disparada'] }, { nombre: 'Sobrecalentamiento', causas: ['Falta de lubricación', 'Filtro tapado'] }], exigir: false });
}

function _actHtmlEditorActivos() {
  const d = _cfgEdicion.datos, sede = operacionActual;
  const grupos = _cfgEquiposDeSede(sede);
  const todos = grupos.flatMap(g => g.equipos);
  const sistemas = [...new Set(grupos.map(g => g.grupo).concat(Object.values(d.equipos).map(f => f.sistema)).filter(Boolean))];
  const v = (eq, k) => (d.equipos[eq] || {})[k] || '';
  const entrada = (eq, k, ph, extra = '') => html`<input value="${v(eq, k)}" maxlength="60" placeholder="${ph}" aria-label="${k} de ${eq}"${html.crudo(extra)} data-onchange="_actCampo(${html.arg(eq)}, ${html.arg(k)}, this.value)">`;
  return html`
    <div class="card"><div class="card-head">Árbol de activos</div>
      <div class="card-body relleno-18">
        <p class="cap-sub cfg-p">Lo que dejes vacío no se guarda. "Sistema" agrupa los equipos (si no se escribe, va el grupo de la lista de la sede). "Es parte de" arma el árbol: por ejemplo, el motor de una bomba.</p>
        <input id="cfgBuscarEquipo" class="cfg-buscar" placeholder="Buscar equipo…" aria-label="Buscar equipo" data-oninput="_actFiltrar(this.value)">
        <datalist id="actSistemas">${sistemas.map(s => html`<option value="${s}"></option>`)}</datalist>
        <div class="desplazable"><table class="tabla-datos cfg-tabla act-tabla">
          <thead><tr><th>Equipo</th><th>Sistema</th><th>Ubicación</th><th>Es parte de</th><th>Criticidad</th><th>Fabricante</th><th>Modelo</th></tr></thead>
          <tbody>${grupos.map(g => g.equipos.map(eq => html`<tr data-equipo="${eq.toLowerCase()}">
            <td class="cfg-fuerte cfg-nowrap">${eq}</td>
            <td>${entrada(eq, 'sistema', g.grupo, ' list="actSistemas"')}</td>
            <td>${entrada(eq, 'ubicacion', 'Sala de máquinas')}</td>
            <td><select aria-label="Es parte de (${eq})" data-onchange="_actCampo(${html.arg(eq)}, 'padre', this.value)"><option value="">—</option>
              ${todos.filter(x => x !== eq).map(x => html`<option value="${x}"${v(eq, 'padre') === x ? html.crudo(' selected') : ''}>${x}</option>`)}</select></td>
            <td><select aria-label="Criticidad de ${eq}" data-onchange="_actCampo(${html.arg(eq)}, 'criticidad', this.value)"><option value="">—</option>
              ${Object.entries(ACT_CRITICIDAD).map(([k, t]) => html`<option value="${k}"${v(eq, 'criticidad') === k ? html.crudo(' selected') : ''}>${t}</option>`)}</select></td>
            <td>${entrada(eq, 'fabricante', 'Atlas Copco')}</td>
            <td>${entrada(eq, 'modelo', 'GA75')}</td>
          </tr>`))}</tbody>
        </table></div>
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _actCampo(equipo, clave, valor) {
  if (!ACT_CAMPOS.includes(clave)) return;
  const d = _cfgEdicion.datos;
  d.equipos[equipo] = { ...(d.equipos[equipo] || {}), [clave]: String(valor || '').trim() };
}

function _actFiltrar(texto) {
  const t = String(texto || '').trim().toLowerCase();
  document.querySelectorAll('.act-tabla tbody tr').forEach(tr => { tr.hidden = !!t && !tr.dataset.equipo.includes(t); });
}

function _actHtmlEditorFallas() {
  const d = _cfgEdicion.datos;
  return html`
    <div class="card"><div class="card-head">Catálogo de fallas</div>
      <div class="card-body relleno-18">
        <p class="cap-sub cfg-p">Un modo de falla por fila, con sus causas separadas por coma. Lo que ya quedó en órdenes cerradas no cambia.</p>
        <div class="act-modos-editor">${d.modos.map((m, i) => html`<div class="act-modo">
          <div class="field"><label for="actModo${i}">Modo de falla</label><input id="actModo${i}" maxlength="60" value="${m.nombre}" data-onchange="_actModo(${i}, 'nombre', this.value)"></div>
          <div class="field act-causas"><label for="actCausas${i}">Causas (separadas por coma)</label><input id="actCausas${i}" maxlength="900" value="${m.causas.join(', ')}" data-onchange="_actModo(${i}, 'causas', this.value)"></div>
          <button type="button" class="btn btn-ghost btn-sm" data-onclick="_actQuitarModo(${i})">Quitar</button>
        </div>`)}</div>
        <div class="cfg-acciones"><button type="button" class="btn btn-ghost btn-sm" data-onclick="_actAgregarModo()">+ Agregar modo de falla</button></div>
        <label class="cfg-check"><input type="checkbox" id="actExigir"${d.exigir ? html.crudo(' checked') : ''} data-onchange="_actExigir(this.checked)"> Obligatorio al cerrar una orden correctiva</label>
        ${_cfgHtmlPieEditor()}
      </div></div>`;
}

function _actModo(i, clave, valor) {
  const m = _cfgEdicion.datos.modos[i];
  if (!m) return;
  if (clave === 'nombre') m.nombre = String(valor || '').trim();
  if (clave === 'causas') m.causas = String(valor || '').split(',').map(x => x.trim()).filter(Boolean);
}
function _actAgregarModo() { _cfgEdicion.datos.modos.push({ nombre: '', causas: [] }); _cfgRepintarEditor(); }
function _actQuitarModo(i) { _cfgEdicion.datos.modos.splice(i, 1); _cfgRepintarEditor(); }
function _actExigir(si) { _cfgEdicion.datos.exigir = !!si; }

function _actPrepararActivos(sede, e) {
  const datos = _actValidarActivos(e.datos);
  return datos ? { datos } : { error: 'Llena algún dato de al menos un equipo.' };
}

function _actPrepararFallas(sede, e) {
  const nombres = e.datos.modos.map(m => _cfgTexto(m.nombre, 60).toLowerCase()).filter(Boolean);
  if (new Set(nombres).size !== nombres.length) return { error: 'Hay dos modos de falla con el mismo nombre.' };
  const datos = _actValidarFallas(e.datos);
  return datos ? { datos } : { error: 'Escribe al menos un modo de falla.' };
}
