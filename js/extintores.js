// Recargas de extintores.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   EXTINTORES (Hoja de Vida → Otros equipos)
   La ficha de un extintor lleva su tipo, su ubicación, sus recargas y
   cuándo toca la próxima. La recarga es anual: al registrar una, la próxima
   queda a un año. También se puede escribir la de la etiqueta, que solo
   trae el mes (sirve hasta el último día de ese mes). La lista y las
   notificaciones avisan cuáles están vencidos o vencen en 30 días.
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

const EXTINTOR_EN_RECARGA = 'En recarga';
const _MES_Y_ANIO = /\b(ene(?:ro)?|feb(?:rero)?|mar(?:zo)?|abr(?:il)?|may(?:o)?|jun(?:io)?|jul(?:io)?|ago(?:sto)?|sep(?:t|tiembre)?|set(?:iembre)?|oct(?:ubre)?|nov(?:iembre)?|dic(?:iembre)?)(?![a-záéíóúñ])\.?[\s\-/.]*(?:del?\s+)?(\d{4}|\d{2})(?!\d)/i;

/** La próxima recarga escrita en un texto: { vence, antes }. vence:
 *  'AAAA-MM-DD' si trae el día, 'AAAA-MM' si solo trae el mes, 'En recarga',
 *  o '' si no hay; antes: lo que va escrito antes. Entiende "marzo 2027",
 *  "Marzo27", "15 de marzo de 2027", "15/03/2027", "03/2027", "2027-03". */
function _venceDeTexto(texto) {
  const s = String(texto || '');
  let r = s.match(/\ben\s+recarga\b/i);
  if (r) return { vence: EXTINTOR_EN_RECARGA, antes: s.slice(0, r.index) };
  r = s.match(/\b(?:\d{1,2}[-/]\d{1,2}[-/](?:\d{4}|\d{2})|\d{4}-\d{1,2}-\d{1,2})\b/);
  if (r) return { vence: _fechaDeTexto(r[0]), antes: s.slice(0, r.index) };
  let a, m, antes;
  if ((r = s.match(_MES_Y_ANIO))) {
    [m, a, antes] = [_MESES_TEXTO[r[1].slice(0, 3).toLowerCase()], +r[2], s.slice(0, r.index)];
    // El día solo si va al comienzo o después de un separador: en "Piso 1
    // marzo 2027", el 1 es del piso.
    const dia = antes.match(/(?:^|[;,|\t])\s*(\d{1,2})\s*(?:de\s*)?$/i);
    const fecha = dia && _fechaDeTexto(`${dia[1]}/${m}/${a}`);
    if (fecha) return { vence: fecha, antes: antes.slice(0, dia.index) };
  } else if ((r = s.match(/\b(\d{4})-(\d{1,2})\b/))) [a, m] = [+r[1], +r[2]];
  else if ((r = s.match(/\b(\d{1,2})[-/](\d{4}|\d{2})\b/))) [m, a] = [+r[1], +r[2]];
  if (a < 100) a += 2000;
  if (!r || !(m >= 1 && m <= 12) || a < 2000 || a > 2099) return { vence: '', antes: s };
  return { vence: a + '-' + String(m).padStart(2, '0'), antes: s.slice(0, r.index) };
}

/** 'AAAA-MM' → "marzo de 2027"; con día, "15/03/2027". */
function _textoVence(vence) {
  const [a, m, d] = String(vence || '').split('-').map(Number);
  if (!a || !m) return String(vence || '');
  return d ? fmtFecha(vence) : new Date(a, m - 1, 1).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
}
/** El último día en que sirve: el de la fecha o el último de su mes. */
function _limiteDeVence(vence) {
  if (/^\d{4}-\d{2}-\d{2}$/.test(vence)) return vence;
  const r = String(vence || '').match(/^(\d{4})-(\d{2})$/);
  return r ? _isoLocal(new Date(+r[1], +r[2], 0, 12)) : '';
}

/** { equipo: { ubicacion, vence } } de la hoja de la sede. */
function _datosPorExtintor(filas) {
  return Object.fromEntries((filas || []).filter(f => f.Equipo).map(f => [f.Equipo, { ubicacion: String(f.Ubicacion || ''), vence: _venceDeTexto(f.Vence).vence }]));
}
async function _leerDatosExtintores(sinCache = false) {
  await asegurarHoja(SH.datosExtintores, DATOS_EXTINTORES_COLS);
  return _datosPorExtintor(await (sinCache ? leerHojaGenerica : leerHojaGenericaCacheada)(SH.datosExtintores));
}
/** Los de un extintor para su ficha, o null si no se pudieron leer: así no
 *  se muestran los campos vacíos y nadie los guarda en blanco sin querer. */
async function _datosDeExtintor(equipo) {
  try { return (await _leerDatosExtintores(true))[equipo] || { ubicacion: '', vence: '' }; }
  catch (e) { _reportarError('datos del extintor', e); return null; }
}
function _firmaDatosExtintor(datos) {
  return { ...datos, ActualizadoPor: currentUser?.name || currentUser?.email || 'Sistema', FechaActualizacion: new Date().toISOString() };
}

/** Los campos de la ficha del extintor, o '' si no aplican. */
function _htmlCamposExtintor(fijo, datos, soloLectura, sinLeer) {
  if (!fijo || !fijo.extintor) return '';
  const lectura = html.crudo(soloLectura ? ' readonly' : '');
  return String(html`<div class="field ancho-completo"><label for="hvdTipoExtintor">Tipo de extintor</label><input id="hvdTipoExtintor" value="${fijo.extintor}" readonly style="background:var(--surface2)"></div>
    ${datos ? html`<div class="field ancho-completo"><label for="hvdUbicacionExtintor">Ubicación</label><input id="hvdUbicacionExtintor" maxlength="80" value="${datos.ubicacion}" placeholder="Ej: Piso 1"${lectura}></div>
    <div class="field ancho-completo"><label for="hvdVenceExtintor">Próxima recarga</label><input id="hvdVenceExtintor" maxlength="40" value="${_textoVence(datos.vence)}" placeholder="Ej: marzo 2027, o En recarga"${lectura}></div>` : ''}
    ${sinLeer ? html`<div class="texto-error">No se pudieron leer la ubicación y la próxima recarga. Vuelve a abrir esta ficha.</div>` : ''}`);
}

/** Lo escrito en esos campos, para guardarlo: null si no están en pantalla.
 *  Lanza el aviso si la próxima recarga no se entiende. */
function _leerCamposExtintor() {
  const ubicacion = document.getElementById('hvdUbicacionExtintor'), vence = document.getElementById('hvdVenceExtintor');
  if (!ubicacion || !vence) return null;
  const v = _venceDeTexto(vence.value).vence;
  if (vence.value.trim() && !v) throw new Error('En "Próxima recarga" escribe el mes y el año (por ejemplo marzo 2027), la fecha completa o "En recarga".');
  return { Ubicacion: ubicacion.value.trim(), Vence: v };
}

/** Lee la lista pegada, un extintor por renglón: su código, dónde está y
 *  cuándo le toca la recarga ("C1; Piso 1; marzo 2027"). Si trae el tipo, se salta.
 *  Devuelve { cambios: { equipo: { Ubicacion, Vence } }, error }. */
function _extintoresDeTexto(texto) {
  const cambios = {};
  for (const renglon of String(texto || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean)) {
    const r = renglon.match(/^(?:extintor\s*)?c\s*(\d{1,2})(?!\d)(.*)$/i);
    const equipo = r && _otroEquipoFijo('Extintor C' + Number(r[1]));
    if (!equipo) return { error: `No reconozco el extintor de este renglón: "${renglon}".` };
    const { vence, antes } = _venceDeTexto(r[2]);
    if (!vence) return { error: `Falta el mes y el año, o "En recarga", en este renglón: "${renglon}".` };
    if (cambios[equipo.nombre]) return { error: `El ${equipo.nombre} está dos veces en la lista.` };
    const ubicacion = antes.replace(/^[\s;,|:-]*(?:(?:co2|co₂|abc|multiprop[oó]sito)(?![a-z0-9]))?/i, '')
      .split(/[;,|\t]+/).map(x => x.replace(/^[\s:-]+|[\s:-]+$/g, '')).filter(Boolean).join(', ');
    cambios[equipo.nombre] = { ...(ubicacion ? { Ubicacion: ubicacion } : {}), Vence: vence };
  }
  return { cambios, error: Object.keys(cambios).length ? '' : 'Pega la lista, un extintor por renglón.' };
}

async function cargarDatosExtintores() {
  if (!esAdmin()) { alert('Solo un administrador puede cargar los datos de los extintores.'); return; }
  const datos = await pedirDatos({
    titulo: 'Ubicación y próxima recarga de los extintores', aceptar: 'Guardar lista',
    texto: 'Un extintor por renglón: código, ubicación y cuándo le toca la recarga. Los que no estén en la lista no cambian.',
    campos: [{ nombre: 'lista', etiqueta: 'La lista', tipo: 'textarea', filas: 8, maximo: 4000, requerido: true, placeholder: 'C1; Piso 1; marzo 2027\nC2; Piso 1; En recarga' }],
    validar: d => _extintoresDeTexto(d.lista).error,
  });
  if (!datos) return;
  const { cambios } = _extintoresDeTexto(datos.lista);
  const cuantos = Object.keys(cambios).length;
  Object.keys(cambios).forEach(e => { cambios[e] = _firmaDatosExtintor(cambios[e]); });
  try {
    await _actualizarFilasPorClaveEnLote(SH.datosExtintores, DATOS_EXTINTORES_COLS, 'Equipo', cambios);
    aviso(cuantos === 1 ? 'Se actualizó 1 extintor.' : `Se actualizaron ${cuantos} extintores.`, 'exito');
    if (cambios[hvdEquipoActual]) await hvdSeleccionarEquipo(hvdEquipoActual); else await hvdRenderListaEquipos();
    _avisarRecargasExtintores();
  } catch (e) {
    alert('No se pudo guardar la lista: ' + e.message);
  }
}

/** Guarda la próxima recarga y la muestra en la ficha abierta. */
async function _cambiarProximaRecarga(equipo, vence) {
  await _actualizarFilaPorClave(SH.datosExtintores, DATOS_EXTINTORES_COLS, 'Equipo', equipo, _firmaDatosExtintor({ Vence: vence }));
  const campo = document.getElementById('hvdVenceExtintor');
  if (campo && hvdEquipoActual === equipo) campo.value = _textoVence(vence);
}
/** Al registrar una recarga, la próxima pasa a un año después (si avanza:
 *  registrar una recarga vieja no la devuelve). */
async function _avanzarProximaRecarga(equipo, fechaRecarga) {
  const actual = (await _leerDatosExtintores(true))[equipo]?.vence || '';
  const nueva = _estadoRecarga(fechaRecarga).proxima;
  if (nueva && nueva > _limiteDeVence(actual)) await _cambiarProximaRecarga(equipo, nueva);
}
/** Al quitar una recarga registrada por error, si la próxima salió de ella
 *  vuelve a la de la recarga que quede (o queda vacía). */
async function _devolverProximaRecarga(equipo, fechaQuitada, quedan) {
  const actual = (await _leerDatosExtintores(true))[equipo]?.vence || '';
  if (actual && actual === _estadoRecarga(fechaQuitada).proxima) await _cambiarProximaRecarga(equipo, _estadoRecarga(_ultimaRecargaPorEquipo(quedan)[equipo]).proxima);
}

/** En qué estado está un extintor: por la próxima recarga de su ficha y, si
 *  no la tiene, por la última que se registró. */
function _estadoExtintor(vence, ultimaIso) {
  if (vence === EXTINTOR_EN_RECARGA) return { estado: 'recarga', proxima: '' };
  return vence ? _estadoPorFecha(_limiteDeVence(vence)) : _estadoRecarga(ultimaIso);
}
function _estadoPorFecha(proxima) {
  const dias = Math.round((new Date(proxima + 'T12:00:00') - new Date(_isoLocal(new Date()) + 'T12:00:00')) / 86400000);
  return { estado: dias < 0 ? 'vencida' : dias <= 30 ? 'pronto' : 'vigente', proxima, dias };
}

/** Próxima recarga (un año después de la última) y en qué estado está. */
function _estadoRecarga(ultimaIso) {
  if (!ultimaIso) return { estado: 'sin', proxima: '' };
  const d = new Date(ultimaIso + 'T12:00:00');
  if (isNaN(d)) return { estado: 'sin', proxima: '' };
  d.setFullYear(d.getFullYear() + 1);
  return _estadoPorFecha(_isoLocal(d));
}

async function _renderRecargasExtintor(equipo) {
  const cont = document.getElementById('hvdRecargas');
  if (!cont) return;
  cont.innerHTML = '<div class="texto-tenue">Cargando recargas…</div>';
  let filas, vence = '';
  try {
    vence = (await _leerDatosExtintores())[equipo]?.vence || '';
    filas = (await _leerRecargasExtintores()).filter(f => f.Equipo === equipo)
      .sort((a, b) => String(b.FechaRecarga).localeCompare(String(a.FechaRecarga)));
  } catch (e) {
    cont.innerHTML = `<div class="texto-error">No se pudieron leer las recargas: ${esc(e.message)}</div>`;
    return;
  }
  if (hvdEquipoActual !== equipo) return; // se cambió de equipo mientras cargaba
  const est = _estadoExtintor(vence, filas[0] && String(filas[0].FechaRecarga).slice(0, 10));
  // Con el día se dice "el 15/03/2027"; si solo se sabe el mes, "marzo de 2027".
  const cuando = _textoVence(vence || est.proxima), conDia = /^\d/.test(cuando);
  const chip = {
    sin:     '<span class="hvd-recarga">Sin recargas registradas</span>',
    recarga: '<span class="hvd-recarga pronto">En recarga</span>',
    vigente: `<span class="hvd-recarga vigente">Próxima recarga: ${esc(cuando)}</span>`,
    pronto:  `<span class="hvd-recarga pronto">Recargar antes ${conDia ? 'del' : 'de que termine'} ${esc(cuando)}</span>`,
    vencida: `<span class="hvd-recarga vencida">Recarga vencida desde ${conDia ? 'el ' : ''}${esc(cuando)}</span>`,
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
          <div class="field" style="margin:0"><label for="hvdRecargaFecha">Fecha de recarga</label><input type="date" id="hvdRecargaFecha" value="${_isoLocal(new Date())}" max="${_isoLocal(new Date())}" data-onchange="_mostrarProximaRecarga()" style="margin:0"></div>
          <div class="field" style="margin:0;flex:1;min-width:180px"><label for="hvdRecargaObs">Observación (opcional)</label><input type="text" id="hvdRecargaObs" maxlength="200" placeholder="Ej: recargado por el proveedor" style="margin:0"></div>
          <button type="button" class="btn btn-primary" data-onclick="agregarRecargaExtintor()">Agregar recarga</button>
        </div>
        <div id="hvdRecargaProxima" class="hvd-recarga-proxima"></div>
        <div id="hvdRecargaMsg" style="font-size:12px;margin:-4px 0 10px"></div>` : ''}
        ${filas.length ? `<table class="ie-table" style="min-width:0">
          <thead><tr><th style="width:22%">Fecha de recarga</th><th style="width:22%">Próxima recarga</th><th>Observación</th><th style="width:20%">Registró</th>${admin ? '<th style="width:56px"><span class="solo-lector">Acciones</span></th>' : ''}</tr></thead>
          <tbody>${filas.map(f => `<tr>
            <td>${esc(fmtFecha(String(f.FechaRecarga).slice(0, 10)))}</td>
            <td>${esc(fmtFecha(_estadoRecarga(String(f.FechaRecarga).slice(0, 10)).proxima))}</td>
            <td style="white-space:pre-wrap;word-break:break-word">${esc(f.Observacion) || '—'}</td>
            <td>${esc(f.RegistradoPor) || '—'}</td>
            ${admin ? `<td style="text-align:center"><button type="button" class="btn btn-ghost btn-sm" style="color:var(--danger)" title="Eliminar esta recarga" aria-label="Eliminar esta recarga" data-onclick="eliminarRecargaExtintor(${_jsArg(f.Codigo)})">✕</button></td>` : ''}
          </tr>`).join('')}</tbody></table>`
          : _estadoVacio({ icono: 'calendario', titulo: 'Este extintor todavía no tiene recargas', detalle: admin ? 'Agrega la fecha de la última recarga arriba.' : '', compacto: true })}
      </div>
    </div>`;
  _mostrarProximaRecarga();
}

/** Debajo del formulario, cuándo toca volver a recargar con la fecha elegida. */
function _mostrarProximaRecarga() {
  const el = document.getElementById('hvdRecargaProxima');
  if (!el) return;
  const { proxima } = _estadoRecarga(document.getElementById('hvdRecargaFecha').value);
  el.textContent = proxima ? `Con esta fecha, toca volver a recargarlo el ${fmtFecha(proxima)}.` : '';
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
    try { await _avanzarProximaRecarga(equipo, fecha); }
    catch (e) { alert('La recarga quedó registrada, pero no se pudo cambiar la próxima recarga de la ficha: ' + e.message); }
    await _renderRecargasExtintor(equipo);
    hvdRenderListaEquipos();
    _avisarRecargasExtintores();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo guardar: ' + e.message;
  }
}

async function eliminarRecargaExtintor(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar recargas.'); return; }
  if (!codigo || !(await confirmarAccion({ titulo: '¿Eliminar esta recarga del registro?', aceptar: 'Eliminar recarga', peligro: true }))) return;
  const equipo = hvdEquipoActual;
  try {
    const filas = (await _leerRecargasExtintores()).filter(f => f.Equipo === equipo);
    await _borrarFilasHoja(SH.recargasExtintores, await _filasDondeColumnaEs(SH.recargasExtintores, 'Codigo', codigo));
    _invalidarCacheHoja(SH.recargasExtintores);
    const quitada = filas.find(f => f.Codigo === codigo);
    if (quitada) await _devolverProximaRecarga(equipo, String(quitada.FechaRecarga).slice(0, 10), filas.filter(f => f !== quitada));
    await _renderRecargasExtintor(equipo);
    hvdRenderListaEquipos();
    _avisarRecargasExtintores();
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
  cont.innerHTML = '<div class="texto-tenue en-linea">Cargando comentarios…</div>';
  try {
    await asegurarHoja(SH.inventarioEquiposObs, INVENTARIO_EQUIPOS_OBS_COLS);
    const obs = await leerHojaGenericaCacheada(SH.inventarioEquiposObs);
    const comentarios = obs.filter(o => o.Codificacion === codificacion)
      .sort((a, b) => (b.Anio || '').localeCompare(a.Anio || ''));

    if (!comentarios.length) { cont.innerHTML = '<div class="texto-tenue en-linea">Este equipo todavía no tiene comentarios registrados.</div>'; return; }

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

  let tabla = `<table class="tabla-datos tabla-simple">
    <thead><tr class="fila-cab">
      <th class="celda-cab">N° Orden</th>
      <th class="celda-cab">Título</th>
      <th class="celda-cab">Tipo</th>
      <th class="celda-cab">Fecha</th>
      <th class="celda-cab centrada">Estado</th>
      <th class="celda-cab centrada">Costo</th>
      <th class="celda-cab centrada"><span class="solo-lector">Acciones</span></th>
    </tr></thead><tbody>`;

  ordenes.forEach(o => {
    const estilo = badgeEstado[o.Estado] || 'background:var(--surface2);color:var(--text2)';
    const costo  = Number(o.CostoReal || o.CostoTotal || 0);
    tabla += `<tr class="fila-borde">
      <td style="padding:7px 10px;font-family:'Courier New',monospace;font-weight:700;color:var(--brand)">${esc(o.NumeroOrden)}</td>
      <td style="padding:7px 10px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(o.Title)}">${esc(o.Title)}</td>
      <td class="celda">${esc(o.TipoMantenimiento)}</td>
      <td class="celda">${fmtFecha(o.FechaInicio || o.FechaCreacion)}</td>
      <td class="celda centrada"><span class="badge" style="${estilo}">${esc(o.Estado)}</span></td>
      <td class="celda centrada">${costo ? fmtCOP(costo) : '—'}</td>
      <td class="celda centrada"><button class="btn btn-ghost btn-sm" data-onclick="verDetalle(${_jsArg(o.id||o.NumeroOrden)});showPanel('detalle')"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg> Ver</button></td>
    </tr>`;
  });

  // Los repuestos cambiados sin orden, al final.
  directos.forEach(c => {
    tabla += html`<tr class="fila-borde">
      <td style="padding:7px 10px;color:var(--text3)">Sin orden</td>
      <td style="padding:7px 10px;max-width:220px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${_textoCambioDirecto(c)}">${_textoCambioDirecto(c)}</td>
      <td class="celda">—</td>
      <td class="celda">${fmtFecha(c.fecha)}</td>
      <td class="celda centrada"><span class="badge" style="background:var(--estado-info-bg);color:var(--estado-info-tx)">Cambio directo</span></td>
      <td class="celda centrada">${c.costo ? fmtCOP(c.costo) : '—'}</td>
      <td class="celda"></td>
    </tr>`;
  });

  tabla += '</tbody></table>';
  wrap.innerHTML = tabla;
}

/* ── Notificaciones ──
   Una cuando faltan 30 días para la recarga y otra cuando se vence. Quedan
   en la hoja Notificaciones de la sede, así que las ven todos. Los que
   tienen la misma fecha van juntos en una sola. El ID dice el estado, la
   fecha y los extintores ("EXT|pronto|2027-03|C1,C2"): con eso no se
   repiten, aunque revisen varios celulares. */
function _avisosDeRecarga(extintores, datos, ultimas, yaAvisados) {
  const grupos = {};
  extintores.forEach(eq => {
    const { vence = '', ubicacion = '' } = datos[eq.nombre] || {};
    const est = _estadoExtintor(vence, ultimas[eq.nombre]);
    if (est.estado !== 'pronto' && est.estado !== 'vencida') return;
    const clave = `EXT|${est.estado}|${vence || est.proxima}|`, codigo = eq.nombre.replace('Extintor ', '');
    if (yaAvisados.has(clave + codigo)) return;
    (grupos[clave] = grupos[clave] || { estado: est.estado, fecha: vence || est.proxima, equipos: [] }).equipos.push({ codigo, texto: codigo + (ubicacion ? ` (${ubicacion})` : '') });
  });
  return Object.entries(grupos).sort(([, a], [, b]) => a.fecha.localeCompare(b.fecha)).map(([clave, g]) => {
    const uno = g.equipos.length === 1, cuando = _textoVence(g.fecha), conDia = /^\d/.test(cuando);
    // Con todos por su nombre: aquí no sirve "C1, C2 y 9 más".
    const quien = uno ? 'el extintor ' + g.equipos[0].texto : 'los extintores ' + g.equipos.slice(0, -1).map(x => x.texto).join(', ') + ' y ' + g.equipos[g.equipos.length - 1].texto;
    const Mensaje = g.estado === 'vencida'
      ? `Recarga vencida desde ${conDia ? 'el ' : ''}${cuando}: ${quien}. ${uno ? 'Hay que recargarlo' : 'Hay que recargarlos'} ya.`
      : `Recarga próxima, ${conDia ? 'el ' : 'en '}${cuando}: ${quien}. ${uno ? 'Prográmala' : 'Prográmalas'} antes de que ${uno ? 'se venza' : 'se venzan'}.`;
    return { ID: clave + g.equipos.map(x => x.codigo).join(), Mensaje, Equipo: uno ? 'Extintor ' + g.equipos[0].codigo : '' };
  });
}

/** Mira las recargas de la sede y deja las notificaciones que falten. Una
 *  vez al día en cada celular, y también al cambiar una fecha (yaMismo). */
async function revisarRecargasExtintores(yaMismo = false) {
  const sede = operacionActual, marca = 'extintoresRevisados_' + sede, hoy = _isoLocal(new Date());
  const extintores = (OTROS_EQUIPOS_POR_SEDE[sede] || []).filter(e => e.extintor && !e.anterior);
  if (!extintores.length) return;
  try { if (!yaMismo && localStorage.getItem(marca) === hoy) return; } catch (_) { /* sin almacenamiento: se revisa */ }
  // Las tres hojas en una sola petición: esto corre al entrar, cuando la app
  // más lecturas hace.
  const hojas = await _leerVariasHojasEnUnaPeticion([SH.datosExtintores, SH.recargasExtintores, SH.notificaciones],
    { [SH.datosExtintores]: DATOS_EXTINTORES_COLS, [SH.recargasExtintores]: RECARGAS_EXTINTORES_COLS, [SH.notificaciones]: NOTIFICACIONES_COLS });
  const filasDe = nombre => hojas[nombre].slice(1).map(fila => _filaComoObjeto(hojas[nombre][0], fila, {}));
  const datos = _datosPorExtintor(filasDe(SH.datosExtintores)), recargas = filasDe(SH.recargasExtintores), notificaciones = filasDe(SH.notificaciones);
  const yaAvisados = new Set(notificaciones.flatMap(n => {
    const [ext, estado, fecha, codigos] = String(n.ID || '').split('|');
    return ext === 'EXT' ? String(codigos || '').split(',').map(c => `EXT|${estado}|${fecha}|${c}`) : [];
  }));
  const nuevas = _avisosDeRecarga(extintores, datos, _ultimaRecargaPorEquipo(recargas), yaAvisados);
  if (operacionActual !== sede) return; // se cambió de sede mientras leía
  if (nuevas.length) {
    const cols = await asegurarHoja(SH.notificaciones, NOTIFICACIONES_COLS);
    await appendHoja(SH.notificaciones, nuevas.map(n => _filaSegunEncabezados(cols, { ...n, Fecha: new Date().toLocaleString('es-CO'), NumeroOrden: '' })));
    actualizarBadgeNotificaciones();
  }
  try { localStorage.setItem(marca, hoy); } catch (_) { /* sin almacenamiento: se revisa otra vez al entrar */ }
}
function _avisarRecargasExtintores(yaMismo = true) {
  revisarRecargasExtintores(yaMismo).catch(e => _reportarError('notificaciones de los extintores', e));
}
