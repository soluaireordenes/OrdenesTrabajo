/* ══════════════════════════════════════════════
   MEDICIÓN DE VIBRACIONES (Zipaquirá, operación Falcon)

   Dos reportes calcados de los documentos de la operación (diciembre de
   2026): el de las ocho bombas de vacío, y el de las bombas de los
   drycoolers, los compresores de tornillo y las bombas de recirculación.
   Cada uno es un solo reporte con la fecha, el técnico y todos sus equipos.
   De cada equipo se dice si está en ON o en OFF y, si está en ON, la
   aceleración, la velocidad y el desplazamiento de sus cuatro puntos (en un
   compresor, los del motor y los del ventilador).

   Cada una es una pestaña de lecturas por formato (formatos-equipos.js) marcada con
   todosALaVez: en pantalla van todos los equipos juntos y se guardan de una
   vez, pero en su hoja queda una fila por equipo, con el mismo código. Así
   cada equipo se grafica en Variables como las demás lecturas, y la tabla,
   "Ver", el PDF y Eliminar tratan todas las filas como un solo reporte. En
   el código, "bomba" es cualquiera de esos equipos.
══════════════════════════════════════════════ */

/** Las bombas del reporte, en el orden del documento. */
function _vibEquipos(p) { return _gruposEquiposPestana(p).flatMap(g => g.equipos); }
/** "BOMBA DE VACIO PNEUMOFORE 1" → "PNEUMOFORE 1", para los mensajes. */
function _vibNombreCorto(equipo) { return String(equipo || '').replace(/^BOMBA DE VACIO\s+/i, ''); }
/** El nombre de una medición dentro de su punto (sin repetir "Punto 1"). */
function _vibNombreCampo(c) { return c.corto || c.label; }

function _htmlPanelVibraciones(p) {
  const k = p.key;
  return html`
    <div class="card mb-16">
      <div class="card-head fila-centrada">${html.crudo(_ICONO_LECTURA)} ${p.titulo}</div>
      <div class="card-body relleno-18">
        <p class="cap-sub" style="margin:0 0 12px">${p.instrucciones}</p>
        <div class="rejilla-campos">
          <div class="field"><label for="${k}_fecha">Fecha *</label><input type="date" id="${k}_fecha" data-onchange="_marcarDato(this, 'manual', '1')"></div>
          <div class="field"><label for="${k}_tecnico">Técnico *</label>
            <select id="${k}_tecnico" data-onchange="_mostrarSiValor(this, '${k}_tecnicoOtroWrap', 'Otras')"><option value="">Seleccionar...</option></select></div>
          <div class="field" id="${k}_tecnicoOtroWrap" style="display:none"><label for="${k}_tecnicoOtro">Nombre del técnico</label><input id="${k}_tecnicoOtro" placeholder="Nombre completo"></div>
        </div>
        <div id="${k}_campos"></div>
        <div id="${k}_msg" class="mensaje-error" role="status"></div>
        <button type="button" id="${k}_btnGuardar" class="btn btn-primary ancho-total" data-onclick="guardarLecturaFormato('${k}')">Guardar reporte</button>
      </div>
    </div>
    <div class="card">
      <div class="card-head fila-centrada">Reportes registrados</div>
      <div class="card-body barra-filtros">
        <div class="field campo-filtro"><label for="${k}_filtroDesde" class="etiqueta-bloque-12">Desde</label><input type="date" id="${k}_filtroDesde" data-onchange="renderTablaLecturasFormato('${k}')" class="sin-margen"></div>
        <div class="field campo-filtro"><label for="${k}_filtroHasta" class="etiqueta-bloque-12">Hasta</label><input type="date" id="${k}_filtroHasta" data-onchange="renderTablaLecturasFormato('${k}')" class="sin-margen"></div>
      </div>
      <div class="card-body desplazable-x"><div id="${k}_tablaWrap"></div></div>
    </div>`;
}

/** Las bombas en el formulario: cada una con su ON/OFF; sus puntos salen al
 *  elegir ON (mostrarSi, ver _formularioDinamico). Los campos llevan el
 *  número de la bomba en el id: z1vib_0_VibP1Aceleracion. */
function _vibArmarBombas(p) {
  const cont = document.getElementById(p.key + '_campos');
  const equipos = _vibEquipos(p);
  const medida = (prefijo, c) => {
    // "Aceleración A [m/s²]": el nombre y, debajo, la letra del equipo y la unidad.
    const [, nombre, letra, unidad] = /^(.*?)(?:\s([A-Z]))?(?:\s*\[([^\]]+)\])?$/.exec(_vibNombreCampo(c));
    const detalle = [letra, unidad].filter(Boolean).join(' · ');
    return html`<div class="field vib-medida" data-campo-col="${c.col}">
      <label for="${prefijo}_${c.id}">${nombre}${detalle ? html` <small>${detalle}</small>` : ''}</label>
      ${c.opciones ? html`<select id="${prefijo}_${c.id}">${html.crudo(_esOpciones(c.opciones, ''))}</select>`
        : c.texto === true ? html`<textarea id="${prefijo}_${c.id}" rows="2"></textarea>`
          : html`<input id="${prefijo}_${c.id}"${c.texto ? '' : html.crudo(' inputmode="decimal"')} autocomplete="off">`}
    </div>`;
  };
  const armar = (equipo, i) => {
    const prefijo = `${p.key}_${i}`, campos = _camposFormulario(_formatoDeLectura(p, equipo));
    const estado = campos.find(c => c.col === VIB_COL_ESTADO);
    const modelo = VIB_MODELOS[equipo];
    return html`<fieldset class="vib-bomba" id="${prefijo}_bomba">
      <legend class="solo-lector">${equipo}</legend>
      <div class="vib-cabecera">
        <div class="vib-nombre" aria-hidden="true">${equipo}${modelo ? html`<small>${modelo}</small>` : ''}</div>
        ${estado ? html`<div class="vib-estado" data-campo-col="${estado.col}">
          <label for="${prefijo}_${estado.id}" class="solo-lector">${estado.label}</label>
          <select id="${prefijo}_${estado.id}" data-onchange="_vibCambioEstado(this)">${html.crudo(_esOpciones(estado.opciones, '', '', 'ON / OFF *'))}</select>
        </div>` : ''}
      </div>
      ${_agruparCamposReporte(campos.filter(c => c !== estado)).map((g, n) => html`
        <div class="vib-punto" role="group" aria-labelledby="${prefijo}_g${n}" data-grupo-campos>
          <div class="titulo-grupo" id="${prefijo}_g${n}">${g.nombre}</div>
          <div class="vib-medidas">${g.campos.map(c => medida(prefijo, c))}</div>
        </div>`)}
    </fieldset>`;
  };
  // Con secciones (gruposEquipos), cada una con su título.
  cont.innerHTML = String(html`${_gruposEquiposPestana(p).map(g => html`
    ${p.gruposEquipos ? html`<h3 class="vib-seccion">${g.grupo}</h3>` : ''}
    ${g.equipos.map(e => armar(e, equipos.indexOf(e)))}`)}`);
  equipos.forEach((equipo, i) => _formularioDinamico(document.getElementById(`${p.key}_${i}_bomba`),
    _camposFormulario(_formatoDeLectura(p, equipo)), `${p.key}_${i}`));
  _avanceFormulario(cont);
}

/** Al elegir ON u OFF: el color de la bomba y el contador de avance, que
 *  solo cuenta las mediciones de las que están en ON. */
function _vibCambioEstado(select) {
  const bomba = select.closest('.vib-bomba');
  if (!bomba) return;
  bomba.dataset.estado = select.value;
  _avanceFormulario(bomba.parentElement);
}

/** Lo que falta por medir en una bomba en ON: "PNEUMOFORE 1 (Punto 3 y Punto 4)". */
function _vibFaltantes({ equipo, visibles, porColumna }) {
  const grupos = _agruparCamposReporte(visibles.filter(c => c.texto !== true && !c.calculado))
    .filter(g => g.campos.some(c => porColumna[c.col] === undefined)).map(g => g.nombre);
  if (!grupos.length) return '';
  if (grupos.length > 4) return `${_vibNombreCorto(equipo)} (${grupos.length} puntos)`;
  return `${_vibNombreCorto(equipo)} (${grupos.length > 1 ? grupos.slice(0, -1).join(', ') + ' y ' + grupos.at(-1) : grupos[0]})`;
}

/** Las bombas del formulario, validadas: { lecturas } o { error, campo }
 *  con el texto para mostrar y el campo al que hay que volver. */
function _vibLeerFormulario(p, fecha) {
  const bombas = _vibEquipos(p).map((equipo, i) => {
    const f = _formatoDeLectura(p, equipo);
    return { equipo, formato: f.titulo, campos: _camposFormulario(f), prefijo: `${p.key}_${i}` };
  });
  if (bombas.some(b => b.campos.some(c => !document.getElementById(`${b.prefijo}_${c.id}`)))) {
    _vibArmarBombas(p);
    return { error: 'El formato de este reporte cambió: revisa las mediciones y vuelve a guardar.' };
  }
  const sinEstado = bombas.filter(b => b.campos.some(c => c.col === VIB_COL_ESTADO && !document.getElementById(`${b.prefijo}_${c.id}`).value));
  if (sinEstado.length) {
    return { error: `Di si ${sinEstado.length === 1 ? 'está' : 'están'} en ON o en OFF: ${sinEstado.map(b => _vibNombreCorto(b.equipo)).join(', ')}.`,
      campo: `${sinEstado[0].prefijo}_${VIB_COL_ESTADO}` };
  }
  const confirmar = [];
  for (const b of bombas) {
    const valores = _valoresFormulario(b.campos, b.prefijo), porCol = new Map(b.campos.map(c => [c.col, c]));
    b.visibles = b.campos.filter(c => _campoVisibleEn(c, porCol, valores));
    // De a una: así se sabe en cuál está el error, para volver a ella.
    b.porColumna = {};
    for (const c of b.visibles.filter(x => !x.calculado)) {
      const m = _medicionesReporteCompresor([c], { medicionesOpcionales: true }, b.prefijo);
      if (m.error) return { error: `${_vibNombreCorto(b.equipo)}: ${m.error}`, campo: `${b.prefijo}_${c.id}` };
      Object.assign(b.porColumna, m.porColumna);
    }
    b.visibles.filter(c => c.calculado).forEach(c => { const v = _calcularCampo(c, b.porColumna); if (v !== '') b.porColumna[c.col] = v; });
    const revision = _validarLecturaFormato(p.key, b.equipo, fecha, b.visibles, b.porColumna);
    if (revision.error) return { error: `${_vibNombreCorto(b.equipo)}: ${revision.error}` };
    b.fuera = _camposFueraDeRango(b.visibles, b.porColumna);
    b.fuera.forEach(x => confirmar.push(`${_vibNombreCorto(b.equipo)}, ${x.campo.label}: ${x.valor} (normal ${_variablesTextoRango(x.rango)})`));
    revision.confirmar.forEach(t => confirmar.push(`${_vibNombreCorto(b.equipo)}, ${t}`));
  }
  return { lecturas: bombas, confirmar, faltan: bombas.map(_vibFaltantes).filter(Boolean) };
}

/** Guarda el reporte: una fila por bomba, todas con el mismo código y en una
 *  sola escritura (o quedan todas o no queda ninguna). La llama
 *  guardarLecturaFormato. */
async function _guardarVibraciones(p) {
  const k = p.key;
  const msg = document.getElementById(k + '_msg');
  msg.style.color = 'var(--danger)';
  const quien = _quienYCuandoLectura(k);
  if (quien.error) { msg.textContent = quien.error; return; }
  const { lecturas, error, campo, confirmar, faltan } = _vibLeerFormulario(p, quien.fecha);
  if (error) {
    msg.textContent = error;
    const el = campo && document.getElementById(campo);
    if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: 'center' }); aviso(error, 'error'); }
    return;
  }
  // Un punto al que no se pudo llegar no bloquea el reporte, pero se pregunta.
  if (faltan.length && !(await confirmarAccion({ titulo: '¿Guardar con mediciones sin llenar?',
    texto: `Faltan datos en: ${faltan.join('; ')}. Lo que esté apagado se deja en OFF.`, aceptar: 'Guardar así', cancelar: 'Seguir llenando' }))) return;
  if (confirmar.length && !(await confirmarAccion({ titulo: '¿Guardar con estos valores?',
    texto: confirmar.join(' · ') + '. Revisa que estén bien escritos; si lo están, se guardan.', aceptar: 'Guardar igual' }))) return;
  const reglas = lecturas.map(b => ({ equipo: b.equipo,
    cumplidas: typeof _autoReglasQueSeCumplen === 'function' ? _autoReglasQueSeCumplen(operacionActual, p, b.equipo, quien.fecha, b.porColumna) : [] }))
    .filter(x => x.cumplidas.length);
  const boton = document.getElementById(k + '_btnGuardar');
  boton.disabled = true;
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';
  let guardado = false;
  try {
    const colsHoja = await asegurarHoja(p.hoja, _colsHojaLecturas(p));
    const codigo = _codigoConsecutivoUnico(p.codigo, _lecturasFormato[k] || [], 4);
    const comunes = { Codigo: codigo, Fecha: quien.fecha, Hora: '', Tecnico: quien.tecnico, TecnicoOtro: quien.tecnicoOtro,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema', FechaRegistro: new Date().toISOString(), Estado: 'Activo' };
    await appendHoja(p.hoja, lecturas.map(b => {
      const fila = { ...b.porColumna, ...comunes, Equipo: b.equipo, Formato: b.formato };
      return colsHoja.map(c => fila[c] ?? '');
    }));
    _invalidarCacheHoja(p.hoja);
    guardado = _borradorReporteGuardado('formato-' + k);
    await inicializarLecturaFormato(k);
    const avisos = typeof _cfgAlertasQueDispara === 'function'
      ? [...new Set(lecturas.flatMap(b => _cfgAlertasQueDispara(operacionActual, p, b.equipo, b.porColumna)))] : [];
    msg.style.color = 'var(--estado-ok-tx)';
    msg.textContent = `Reporte ${codigo} guardado: ${_vibResumen(p, lecturas.map(b => b.porColumna))}.`
      + (faltan.length ? ` Quedó sin llenar: ${faltan.join('; ')}.` : '')
      + (avisos.length ? ` Se avisa por correo: ${avisos.join(', ')}.` : '');
    for (const { equipo, cumplidas } of reglas) {
      const textos = await _autoDespuesDeLectura(cumplidas, { equipo, codigo, fecha: quien.fecha });
      if (textos.length) msg.textContent += ` ${_vibNombreCorto(equipo)}: ${textos.join(' ')}`;
    }
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  } finally {
    boton.disabled = false;
  }
}

/** Cómo se cuentan sus equipos: "1 bomba", "8 bombas". */
function _vibUnidad(p) { return p.unidad || ['bomba', 'bombas']; }
/** "6 bombas en ON y 2 en OFF". */
function _vibResumen(p, filas) {
  const on = filas.filter(r => r[VIB_COL_ESTADO] === 'ON').length, off = filas.length - on;
  const bombas = n => `${n} ${_vibUnidad(p)[n === 1 ? 0 : 1]}`;
  return !off ? `${bombas(on)} en ON` : !on ? `${bombas(off)} en OFF` : `${bombas(on)} en ON y ${off} en OFF`;
}

/** Las filas de la hoja (una por bomba) juntas por reporte. */
function _vibReportes(p) {
  const porCodigo = new Map();
  (_lecturasFormato[p.key] || []).forEach(r => {
    if (!porCodigo.has(r.Codigo)) porCodigo.set(r.Codigo, { ...r, filas: [] });
    porCodigo.get(r.Codigo).filas.push(r);
  });
  return [...porCodigo.values()].map(r => ({ ...r, Resumen: _vibResumen(p, r.filas) }));
}

/** Lo que necesitan la tabla, "Ver" y el PDF comunes de los reportes técnicos. */
function _defVibraciones(p) {
  return {
    prefijo: p.key, titulo: p.titulo, hoja: () => p.hoja,
    lista: () => _vibReportes(p), poner: f => { _lecturasFormato[p.key] = f; },
    redibujar: () => renderTablaLecturasFormato(p.key), documento: (r, t) => _htmlDocumentoVibraciones(p, r, t),
    vacio: 'Todavía no hay reportes de vibraciones registrados.',
    columnas: [{ titulo: _vibUnidad(p)[1].replace(/^./, x => x.toUpperCase()), col: 'Resumen' }], extra: r => esc(r.Resumen),
    acciones: { ver: c => verLecturaFormato(p.key, c), pdf: c => exportarLecturaFormatoPDF(p.key, c), eliminar: c => eliminarLecturaFormato(p.key, c) },
  };
}

/** El documento del reporte: un recuadro por bomba con la tabla de sus
 *  puntos (o "En OFF"). Con un formato rearmado en la app, sus variables
 *  salen por grupos como en las demás lecturas. */
function _htmlDocumentoVibraciones(p, r, conTitulo) {
  const orden = _vibEquipos(p), lugar = e => (orden.indexOf(e) + 1) || orden.length + 1;
  // Celdas angostas: en el celular, la tabla cabe completa (los dígitos no se cortan).
  const celda = 'padding:5px 4px;border-top:1px solid var(--border);font-size:12px';
  const cabecera = celda + ';color:var(--text3);font-size:10px;font-weight:600';
  // Con una letra ancha o un celular angosto, los títulos se parten por sílabas
  // y la tabla sigue cabiendo completa.
  const titulo = c => esc(c).replace(/ (\S+ \[)/, '<br>$1')
    .replace('Aceleración', 'Acele<wbr>ración').replace('Velocidad', 'Velo<wbr>cidad').replace('Desplazamiento', 'Despla<wbr>zamiento');
  // "Motor — Punto 1": en un compresor, el motor y el ventilador van cada uno
  // bajo su título, y la fila dice solo el punto.
  const parteDe = g => g.nombre.includes(' — ') ? g.nombre.split(' — ')[0] : '';
  const parteNueva = (grupos, n) => parteDe(grupos[n]) && (n === 0 || parteDe(grupos[n - 1]) !== parteDe(grupos[n]));
  const orilla = (i, total) => i === total - 1 ? ';padding-right:8px' : '';
  const cuerpo = r.filas.slice().sort((a, b) => lugar(a.Equipo) - lugar(b.Equipo)).map(fila => {
    const f = _formatoDeLectura(p, fila.Equipo, fila.Formato);
    const campos = (f ? f.campos : []).filter(c => c.col !== VIB_COL_ESTADO);
    const estado = fila[VIB_COL_ESTADO] || '', apagada = estado === 'OFF';
    const grupos = _agruparCamposReporte(campos);
    const columnas = campos.every(c => c.corto) ? [...new Set(campos.map(c => c.corto))] : [];
    const contenido = apagada ? `<div style="${celda};padding-left:10px;color:var(--text3)">En OFF: sin medición.</div>`
      : !columnas.length ? `<div style="padding:10px 10px 0">${_htmlGruposReporte(grupos, fila)}</div>`
        : `<div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse">
          <thead><tr><th style="${cabecera};padding-left:10px;text-align:left">Punto</th>${columnas.map((c, i) => `<th style="${cabecera};text-align:right${orilla(i, columnas.length)}">${titulo(c)}</th>`).join('')}</tr></thead>
          <tbody>${grupos.map((g, n) => `${parteNueva(grupos, n) ? `<tr><th colspan="${columnas.length + 1}" style="${celda};padding-left:10px;text-align:left;color:var(--brand)">${esc(parteDe(g))}</th></tr>` : ''}<tr><td style="${celda};padding-left:10px;white-space:nowrap">${esc(parteDe(g) ? g.nombre.slice(parteDe(g).length + 3) : g.nombre)}</td>${columnas.map((col, i) => {
            const c = g.campos.find(x => x.corto === col), v = c ? String(fila[c.col] ?? '').trim() : '';
            return `<td style="${celda};text-align:right;font-weight:700;font-variant-numeric:tabular-nums${orilla(i, columnas.length)}">${v ? esc(v) : '—'}</td>`;
          }).join('')}</tr>`).join('')}</tbody></table></div>`;
    return `<div style="border:1px solid var(--border);border-radius:6px;overflow:hidden">
      <div style="background:var(--surface2);color:var(--brand);font-weight:700;font-size:12px;padding:6px 10px">${esc(fila.Equipo)}${VIB_MODELOS[fila.Equipo] ? ' · ' + esc(VIB_MODELOS[fila.Equipo]) : ''}${estado ? ' — ' + esc(estado) : ''}</div>
      ${contenido}
    </div>`;
  });
  // En la hoja, dos bombas por fila (las ocho de vacío caben en una página); en
  // pantalla, una. Cada fila es un bloque que no se parte entre dos páginas: el
  // PDF que se arma en el iPhone empuja la fila entera a la hoja siguiente.
  const filas = [];
  for (let i = 0; i < cuerpo.length; i += 2) filas.push(cuerpo.slice(i, i + 2).join(''));
  return _htmlDocumentoReporte(_defVibraciones(p), r, conTitulo,
    filas.map(f => `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:12px;align-items:start;margin-bottom:12px;page-break-inside:avoid;break-inside:avoid">${f}</div>`).join(''));
}
