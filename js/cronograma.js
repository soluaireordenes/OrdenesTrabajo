// Módulo de cronograma y condiciones inseguras.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   MÓDULO: CRONOGRAMA DE ACTIVIDADES DIARIAS
   Checklist de tareas fijas por turno (ver CRONOGRAMA_POR_SEDE) que el
   operario marca como realizadas durante su turno. El historial se guarda
   por FECHA REAL (no sobre una plantilla semanal que se reinicia) en la
   hoja CronogramaRegistros de la hoja de cálculo de la sede activa — así
   queda disponible para el informe descargable de cualquier rango de fechas.
══════════════════════════════════════════════ */

/** Día de la semana (clave de DIAS_SEMANA_ORDEN) de una fecha 'YYYY-MM-DD'
 *  o de un objeto Date, en hora LOCAL. */
function _diaSemanaDe(fechaOrDate) {
  const d = typeof fechaOrDate === 'string' ? new Date(fechaOrDate + 'T12:00:00') : fechaOrDate;
  const idxJs = d.getDay(); // 0=domingo..6=sábado
  return DIAS_SEMANA_ORDEN[(idxJs + 6) % 7]; // rota para que 0=lunes
}

/** Determina, para la sede activa y el instante actual, en qué turno está
 *  el operario y a qué FECHA operativa pertenece ese turno — un turno que
 *  cruza la medianoche (ej. Turno 3: 22:00→06:00) pertenece a la fecha en
 *  que EMPEZÓ, no a la fecha calendario de "ahora" cuando ya es de
 *  madrugada. Devuelve null si la sede no tiene cronograma configurado, o
 *  si ningún turno cubre la hora actual (no debería pasar si los turnos
 *  cubren las 24 horas seguidas). */
function _contextoCronogramaAhora(sede, cronograma) {
  const cfg = cronograma || CRONOGRAMA_POR_SEDE[sede];
  if (!cfg) return null;
  const ahora = new Date();
  const minutosAhora = ahora.getHours() * 60 + ahora.getMinutes();
  for (const turno of cfg.turnos) {
    const [hI, mI] = turno.horaInicio.split(':').map(Number);
    const [hF, mF] = turno.horaFin.split(':').map(Number);
    const inicioMin = hI * 60 + mI, finMin = hF * 60 + mF;
    const cruzaMedianoche = finMin <= inicioMin;
    if (!cruzaMedianoche) {
      if (minutosAhora >= inicioMin && minutosAhora < finMin) {
        return { cfg, turno, fecha: _isoLocal(ahora), diaSemana: _diaSemanaDe(ahora) };
      }
    } else {
      if (minutosAhora >= inicioMin) {
        return { cfg, turno, fecha: _isoLocal(ahora), diaSemana: _diaSemanaDe(ahora) };
      }
      if (minutosAhora < finMin) {
        const fechaInicio = new Date(ahora); fechaInicio.setDate(fechaInicio.getDate() - 1);
        return { cfg, turno, fecha: _isoLocal(fechaInicio), diaSemana: _diaSemanaDe(fechaInicio) };
      }
    }
  }
  return null;
}

/** Lee (con la misma caché corta de leerHojaGenericaCacheada) TODOS los
 *  registros de CronogramaRegistros y los agrupa por Fecha → ActividadId,
 *  colapsados al ÚLTIMO evento de cada actividad (es un log de
 *  marcar/desmarcar que se agrega, nunca se sobrescribe). Se lee la hoja
 *  completa una sola vez incluso si se consultan varias fechas seguidas
 *  (ej. al generar el informe de un rango), en vez de una lectura por
 *  fecha. */
async function _leerTodosRegistrosCronogramaAgrupados() {
  await asegurarHoja(SH.cronogramaRegistros, CRONOGRAMA_REGISTROS_COLS);
  const filas = await leerHojaGenericaCacheada(SH.cronogramaRegistros);
  const porFecha = {};
  filas.forEach(f => {
    if (!f.Fecha || !f.ActividadId) return;
    if (!porFecha[f.Fecha]) porFecha[f.Fecha] = {};
    porFecha[f.Fecha][f.ActividadId] = { realizado: f.Realizado === 'SI', realizadoPor: f.RealizadoPor || '', fechaHora: f.FechaHora || '', horaRealizada: f.HoraRealizada || '', observacion: f.Observacion || '', operariosRealizaron: f.OperariosRealizaron || '', condicionInsegura: f.CondicionInsegura || '' };
  });
  return porFecha;
}

async function obtenerRegistrosCronogramaFecha(fecha) {
  const todos = await _leerTodosRegistrosCronogramaAgrupados();
  return todos[fecha] || {};
}

/* ══════════════════════════════════════════════
   PESTAÑA "CONDICIONES INSEGURAS"
   Lista TODAS las condiciones inseguras reportadas en el cronograma (filas
   de CronogramaRegistros con la columna CondicionInsegura llena), con su
   texto completo —sin recortar— para poder revisarlas. Filtra por mes/año.
══════════════════════════════════════════════ */
let allCondicionesInseguras = [];

/** Devuelve { condicion, observacion } de una fila de CronogramaRegistros.
 *  Los registros NUEVOS traen la condición en su columna propia. Los VIEJOS
 *  (anteriores a esa columna) la guardaban dentro de Observacion con el
 *  prefijo "⚠️ CONDICIÓN INSEGURA: <cond> — <obs>". Aquí se recuperan ambos
 *  para que la pestaña muestre también el histórico. */
function _condicionYObsDeRegistro(f) {
  const col = (f.CondicionInsegura || '').trim();
  const obs = (f.Observacion || '').trim();
  if (col) return { condicion: col, observacion: obs };
  const m = obs.match(/^\s*(?:⚠️\s*)?CONDICI[ÓO]N\s+INSEGURA:\s*([\s\S]*)$/i);
  if (m) {
    const resto = m[1];
    const idx = resto.indexOf(' — ');
    if (idx >= 0) return { condicion: resto.slice(0, idx).trim(), observacion: resto.slice(idx + 3).trim() };
    return { condicion: resto.trim(), observacion: '' };
  }
  return { condicion: '', observacion: obs };
}

async function inicializarCondicionesInseguras() {
  const wrap = document.getElementById('cond_historialWrap');
  if (wrap) wrap.innerHTML = '<div style="padding:24px;text-align:center;color:var(--text3)">Cargando condiciones inseguras…</div>';
  try {
    await asegurarHoja(SH.cronogramaRegistros, CRONOGRAMA_REGISTROS_COLS);
    const filas = await leerHojaGenericaCacheada(SH.cronogramaRegistros);
    allCondicionesInseguras = (filas || [])
      .map(f => { const d = _condicionYObsDeRegistro(f); return Object.assign({}, f, { _condicion: d.condicion, _obs: d.observacion }); })
      .filter(f => f._condicion)
      .sort((a, b) => (b.Fecha || '').localeCompare(a.Fecha || '') || (b.HoraRealizada || '').localeCompare(a.HoraRealizada || ''));
    _poblarFiltroAnioCondiciones();
    renderCondicionesInseguras();
  } catch (e) {
    if (wrap) wrap.innerHTML = `<div style="padding:24px;text-align:center;color:var(--danger)">Error al cargar: ${esc(e.message)}</div>`;
  }
}

function _poblarFiltroAnioCondiciones() {
  const sel = document.getElementById('cond_filtroAnio');
  if (!sel) return;
  const anios = new Set([String(new Date().getFullYear())]);
  allCondicionesInseguras.forEach(f => { if (f.Fecha) anios.add(f.Fecha.slice(0, 4)); });
  const anterior = sel.value;
  sel.innerHTML = '<option value="">Todos los años</option>' +
    Array.from(anios).sort((a, b) => b.localeCompare(a)).map(a => `<option value="${a}">${a}</option>`).join('');
  if (Array.from(sel.options).some(o => o.value === anterior)) sel.value = anterior;
}

function renderCondicionesInseguras() {
  const wrap = document.getElementById('cond_historialWrap');
  if (!wrap) return;
  const mes  = document.getElementById('cond_filtroMes')?.value || '';
  const anio = document.getElementById('cond_filtroAnio')?.value || '';
  const filas = allCondicionesInseguras.filter(f => {
    if (!f.Fecha) return false;
    if (anio && f.Fecha.slice(0, 4) !== anio) return false;
    if (mes && f.Fecha.slice(5, 7) !== mes) return false;
    return true;
  });
  if (!filas.length) {
    wrap.innerHTML = _estadoVacio({ icono: 'escudo', titulo: 'Sin condiciones inseguras en este periodo', detalle: 'Las que se reporten al marcar actividades aparecerán aquí.' });
    return;
  }
  let htmlTexto = `<table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);white-space:nowrap">Fecha</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);white-space:nowrap">Hora</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Actividad</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);white-space:nowrap">Reportó</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Condición insegura</th>
      <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border)">Observación</th>
    </tr></thead><tbody>`;
  filas.forEach(f => {
    htmlTexto += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px;white-space:nowrap">${esc(f.Fecha)}</td>
      <td style="padding:7px 10px;white-space:nowrap">${esc(f.HoraRealizada || '')}</td>
      <td style="padding:7px 10px;min-width:150px">${esc(f.ActividadTexto || f.ActividadId || '')}</td>
      <td style="padding:7px 10px;white-space:nowrap">${esc(f.RealizadoPor || '')}</td>
      <td style="padding:7px 10px;min-width:240px;color:var(--estado-alerta-tx);font-weight:600">${esc(f._condicion)}</td>
      <td style="padding:7px 10px;min-width:180px;color:var(--text2)">${esc(f._obs || '')}</td>
    </tr>`;
  });
  htmlTexto += '</tbody></table>';
  wrap.innerHTML = htmlTexto;
}

/** Para el Dashboard de cumplimiento: agrupa CronogramaRegistros por
 *  Fecha+TurnoId y dice si ese turno quedó "cumplido" ese día — basta con
 *  que UNA sola actividad (o el "Reporte de datos de equipos" de un
 *  checkpoint) haya quedado marcada como realizada, sin importar cuántas
 *  otras no se marcaron o se marcaron como no realizadas. Devuelve un mapa
 *  { 'fecha|turnoId': true/false }. */
async function _leerCumplimientoTurnosCronograma() {
  await asegurarHoja(SH.cronogramaRegistros, CRONOGRAMA_REGISTROS_COLS);
  const filas = await leerHojaGenericaCacheada(SH.cronogramaRegistros);
  const cumplido = {};
  const realizadas = {}; // 'fecha|turno' -> Set de ActividadId realizadas
  filas.forEach(f => {
    if (!f.Fecha || !f.TurnoId) return;
    const key = f.Fecha + '|' + f.TurnoId;
    if (f.Realizado === 'SI') {
      cumplido[key] = true;
      (realizadas[key] = realizadas[key] || new Set()).add(f.ActividadId);
    } else if (!(key in cumplido)) cumplido[key] = false;
  });
  return { cumplido, realizadas };
}

/** Las actividades del cronograma fijo que le tocan a un turno ese día
 *  (sin los reportes de datos ni las adicionales): la base del porcentaje. */
function _actividadesPlaneadasTurno(turno, fecha) {
  const dia = _diaSemanaDe(fecha);
  return turno.checkpoints.flatMap(cp => cp.bloques.filter(b => (b.actividad[dia] || '').trim()).map(b => b.id));
}

/** Se dispara al hacer clic en el checkbox de una actividad — el checkbox
 *  SOLO sirve para marcarla como realizada (se deshabilita apenas se
 *  guarda, no se puede desmarcar). Para reportar que NO se realizó existe
 *  un botón aparte ("✗ No realizado"), ver abrirModalNoRealizadaCronograma. */
function onCambioActividadCronograma(checkboxEl, actividadId, turnoId, fecha) {
  if (checkboxEl.checked) {
    abrirModalMarcarCronograma(checkboxEl, actividadId, turnoId, fecha);
  } else {
    checkboxEl.checked = false; // no debería poder desmarcarse una vez guardada
  }
}

/** Modal para capturar el motivo (obligatorio) por el que una actividad
 *  NO se realizó, antes de guardarla como no realizada. Se abre desde el
 *  botón "✗ No realizado" de la actividad — una vez guardado, tanto el
 *  checkbox como este botón quedan bloqueados de forma permanente. */
function abrirModalNoRealizadaCronograma(actividadId, turnoId, fecha) {
  if (document.getElementById('modalMarcarCronograma')) return;

  const cerrar = () => document.getElementById('modalMarcarCronograma')?.remove();

  const overlay = document.createElement('div');
  overlay.id = 'modalMarcarCronograma';
  overlay.style = 'position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:5000;padding:16px';
  overlay.innerHTML = `
    <div style="background:var(--surface);border-radius:12px;max-width:400px;width:100%;padding:26px 24px;box-shadow:0 12px 48px rgba(0,0,0,.3)">
      <div style="font-weight:800;font-size:16px;color:var(--danger);margin-bottom:16px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> Marcar como NO realizada</div>
      <div class="field" style="margin-bottom:6px">
        <label for="cronModalMotivo" style="margin-bottom:4px;display:block">¿Por qué no se realizó? *</label>
        <textarea id="cronModalMotivo" rows="3" placeholder="Explica brevemente el motivo..." style="width:100%;resize:vertical"></textarea>
      </div>
      <div id="cronModalMotivoError" style="color:var(--danger);font-size:12px;margin-bottom:12px"></div>
      <div style="display:flex;gap:10px;justify-content:flex-end">
        <button class="btn btn-ghost" id="cronModalCancelar">Cancelar</button>
        <button class="btn btn-primary" id="cronModalGuardar">Guardar</button>
      </div>
    </div>`;
  document.body.appendChild(overlay);

  document.getElementById('cronModalCancelar').onclick = () => cerrar();
  document.getElementById('cronModalGuardar').onclick = () => {
    const motivo = document.getElementById('cronModalMotivo').value.trim();
    if (!motivo) {
      document.getElementById('cronModalMotivoError').textContent = 'Este campo es obligatorio.';
      return;
    }
    cerrar();
    marcarActividadCronograma(actividadId, turnoId, fecha, false, '', motivo);
  };
}

/** Asistente de 3 pasos que se abre al marcar una actividad como realizada:
 *   1) Procedimiento (cómo se hace) — hay que confirmar que se leyó.
 *   2) Condiciones inseguras — Sí/No; si Sí, especificar cuál.
 *   3) Quién la realizó y a qué hora (+ observación opcional).
 *  La condición insegura se guarda dentro de la observación con un prefijo
 *  claro, para no cambiar el esquema de la hoja. */
function abrirModalMarcarCronograma(checkboxEl, actividadId, turnoId, fecha) {
  if (document.getElementById('modalMarcarCronograma')) return;
  const ahora = new Date();
  const horaDefault = String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');
  const conOperarios = operacionActual === 'zipaquira';

  // El procedimiento paso a paso viene de PROCEDIMIENTOS_ACTIVIDADES (mapeado
  // por el texto de la actividad). Si la actividad no tiene un procedimiento
  // definido (p. ej. una adicional agregada a mano), se muestra su propia
  // descripción como respaldo.
  const textoActividad = _textoDeActividadCronograma(actividadId, fecha)
    || (checkboxEl.nextElementSibling?.querySelector('div')?.textContent || '').trim();
  const procedimiento = _procedimientoDeActividad(textoActividad) || textoActividad;

  const cerrar = (guardar) => {
    document.getElementById('modalMarcarCronograma')?.remove();
    if (!guardar) checkboxEl.checked = false; // canceló — no queda marcada
  };

  const overlay = document.createElement('div');
  overlay.id = 'modalMarcarCronograma';
  overlay.style = 'position:fixed;inset:0;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;z-index:5000;padding:16px';
  overlay.innerHTML = `
    <div style="background:var(--surface);border-radius:12px;max-width:440px;width:100%;padding:24px;box-shadow:0 12px 48px rgba(0,0,0,.3);max-height:92vh;overflow:auto">
      <div id="cronPasoIndicador" style="font-size:11px;font-weight:700;color:var(--text3);letter-spacing:.4px;margin-bottom:10px">PASO 1 DE 3</div>

      <!-- Paso 1: Procedimiento -->
      <div data-paso="1">
        <div style="font-weight:800;font-size:16px;color:var(--brand);margin-bottom:12px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1" ry="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="15" y2="16"></line></svg> Procedimiento — ¿Cómo se hace?</div>
        <div style="background:var(--surface2);border:1px solid var(--border);border-radius:8px;padding:12px 14px;font-size:13px;line-height:1.55;color:var(--text2);margin-bottom:14px;white-space:pre-wrap">${esc(procedimiento || 'Sin procedimiento detallado para esta actividad.')}</div>
        <label style="display:flex;align-items:flex-start;gap:8px;font-size:13px;cursor:pointer;margin-bottom:4px">
          <input type="checkbox" id="cronProcLeido" style="width:18px;height:18px;flex:none;margin-top:1px;cursor:pointer">
          <span>Confirmo que leí el procedimiento.</span>
        </label>
      </div>

      <!-- Paso 2: Condiciones inseguras -->
      <div data-paso="2" style="display:none">
        <div style="font-weight:800;font-size:16px;color:var(--estado-alerta-tx);margin-bottom:12px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> Condiciones inseguras</div>
        <div style="font-size:13px;margin-bottom:12px">¿Encontró alguna condición insegura?</div>
        <div style="display:flex;gap:10px;margin-bottom:12px">
          <label style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--border);border-radius:8px;padding:10px;cursor:pointer;font-weight:700"><input type="radio" name="cronCondInsegura" value="si" data-onchange="_mostrarElemento('cronCondCualWrap', '')"> Sí</label>
          <label style="flex:1;display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--border);border-radius:8px;padding:10px;cursor:pointer;font-weight:700"><input type="radio" name="cronCondInsegura" value="no" data-onchange="_mostrarElemento('cronCondCualWrap', 'none')"> No</label>
        </div>
        <div id="cronCondCualWrap" style="display:none;margin-bottom:6px">
          <label for="cronCondCual" style="margin-bottom:4px;display:block;font-size:12px;font-weight:700;color:var(--estado-alerta-tx)">¿Cuál? Especifique *</label>
          <textarea id="cronCondCual" rows="2" placeholder="Describa la condición insegura encontrada..." style="width:100%;resize:vertical"></textarea>
        </div>
        <div id="cronCondError" style="color:var(--danger);font-size:12px;margin-top:2px"></div>
      </div>

      <!-- Paso 3: Quién y a qué hora -->
      <div data-paso="3" style="display:none">
        <div style="font-weight:800;font-size:16px;color:var(--brand);margin-bottom:14px;display:flex;align-items:center;gap:8px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> ¿Quién la realizó y a qué hora?</div>
        <div class="field" style="margin-bottom:12px">
          <label for="cronModalHora" style="margin-bottom:4px;display:block">Hora en que se realizó</label>
          <input type="time" id="cronModalHora" value="${horaDefault}" style="margin:0">
        </div>
        ${conOperarios ? `
        <div class="field" style="margin-bottom:12px">
          <label style="margin-bottom:4px;display:block">¿Quién la realizó? <span style="color:var(--text3);font-weight:400">(máximo 3)</span></label>
          <div style="border:1px solid var(--border);border-radius:8px;max-height:170px;overflow:auto;padding:2px">
            <div id="cronModalOperariosLista" style="padding:8px 10px;font-size:12px;color:var(--text3)">Cargando operarios…</div>
          </div>
          <div id="cronModalOperariosMsg" style="color:var(--danger);font-size:11px;margin-top:3px"></div>
        </div>` : ''}
        <div class="field" style="margin-bottom:14px">
          <label for="cronModalObservacion" style="margin-bottom:4px;display:block">Observaciones (opcional)</label>
          <textarea id="cronModalObservacion" rows="3" placeholder="Algo que valga la pena anotar sobre esta actividad..." style="width:100%;resize:vertical"></textarea>
        </div>
      </div>

      <div style="display:flex;gap:10px;justify-content:space-between;margin-top:6px">
        <button class="btn btn-ghost" id="cronModalCancelar">Cancelar</button>
        <div style="display:flex;gap:10px">
          <button class="btn btn-ghost" id="cronModalAtras" style="display:none">Atrás</button>
          <button class="btn btn-primary" id="cronModalSiguiente">Siguiente</button>
          <button class="btn btn-primary" id="cronModalGuardar" style="display:none">Guardar</button>
        </div>
      </div>
    </div>`;
  document.body.appendChild(overlay);
  if (conOperarios) _pintarOperariosModalCronograma();

  let paso = 1;
  const $ = id => document.getElementById(id);
  const mostrarPaso = (n) => {
    paso = n;
    overlay.querySelectorAll('[data-paso]').forEach(d => { d.style.display = (Number(d.getAttribute('data-paso')) === n) ? '' : 'none'; });
    $('cronPasoIndicador').textContent = 'PASO ' + n + ' DE 3';
    $('cronModalAtras').style.display = n > 1 ? '' : 'none';
    $('cronModalSiguiente').style.display = n < 3 ? '' : 'none';
    $('cronModalGuardar').style.display = n === 3 ? '' : 'none';
  };

  $('cronModalCancelar').onclick = () => cerrar(false);
  $('cronModalAtras').onclick = () => mostrarPaso(paso - 1);

  $('cronModalSiguiente').onclick = () => {
    if (paso === 1) {
      if (!$('cronProcLeido').checked) { alert('Debes confirmar que leíste el procedimiento para continuar.'); return; }
      mostrarPaso(2);
    } else if (paso === 2) {
      const opt = overlay.querySelector('input[name="cronCondInsegura"]:checked');
      if (!opt) { $('cronCondError').textContent = 'Indica si hay o no una condición insegura.'; return; }
      if (opt.value === 'si' && !$('cronCondCual').value.trim()) { $('cronCondError').textContent = 'Especifica cuál es la condición insegura.'; return; }
      $('cronCondError').textContent = '';
      mostrarPaso(3);
    }
  };

  $('cronModalGuardar').onclick = () => {
    const hora = $('cronModalHora').value || horaDefault;
    const obsTxt = $('cronModalObservacion').value.trim();
    const opt = overlay.querySelector('input[name="cronCondInsegura"]:checked');
    // La condición insegura ahora se guarda en su PROPIA columna
    // (CondicionInsegura), separada de la observación general.
    const condTxt = (opt && opt.value === 'si') ? $('cronCondCual').value.trim() : '';
    const operariosRealizaron = Array.from(overlay.querySelectorAll('.cronOpChk:checked')).map(c => c.value).join(', ');
    cerrar(true);
    marcarActividadCronograma(actividadId, turnoId, fecha, true, hora, obsTxt, operariosRealizaron, condTxt);
  };

  mostrarPaso(1);
}

/** Llena las casillas de "¿Quién la realizó?" con la lista de operarios de
 *  la hoja, que llega después de abrir el asistente. */
async function _pintarOperariosModalCronograma() {
  const pintar = htmlTexto => { const el = document.getElementById('cronModalOperariosLista'); if (el) el.outerHTML = htmlTexto; };
  try {
    await cargarOperariosPlanta();
    const nombres = operariosPlantaActivos();
    pintar(nombres.length
      ? nombres.map(o => `<label style="display:flex;align-items:center;gap:9px;padding:8px 10px;cursor:pointer;border-radius:6px;font-size:13px"><input type="checkbox" class="cronOpChk" value="${esc(o)}" data-onchange="_limitarOperariosCronCheck()" style="width:18px;height:18px;flex:none;cursor:pointer">${esc(o)}</label>`).join('')
      : '<div style="padding:8px 10px;font-size:12px;color:var(--text3)">Todavía no hay operarios en la lista. Un administrador los agrega en Cronograma → Observaciones.</div>');
  } catch (e) {
    pintar(`<div style="padding:8px 10px;font-size:12px;color:var(--danger)">No se pudo cargar la lista de operarios: ${esc(e.message)}</div>`);
  }
}

/** Los operarios se eligen con casillas (checkboxes). Máximo 3: al llegar a
 *  3 marcadas se deshabilitan las demás; al desmarcar alguna se vuelven a
 *  habilitar. */
function _limitarOperariosCronCheck() {
  const chks = Array.from(document.querySelectorAll('.cronOpChk'));
  const msg = document.getElementById('cronModalOperariosMsg');
  const marcados = chks.filter(c => c.checked).length;
  chks.forEach(c => { if (!c.checked) c.disabled = marcados >= 3; });
  if (msg) msg.textContent = marcados >= 3 ? 'Máximo 3 operarios.' : '';
}

/** Guarda el estado (realizado / no realizado) de una actividad o de un
 *  checkpoint del turno activo — la comprobación de que el turno sigue
 *  activo se repite AQUÍ (no solo al pintar la pantalla): si el modal
 *  quedó abierto y mientras tanto cambió de turno, el intento de guardar
 *  se rechaza igual. Una vez guardado, el checkbox y los botones
 *  "Realizado"/"No realizado" de ese id quedan deshabilitados de forma
 *  PERMANENTE (no hay opción de desmarcar ni de cambiar la decisión). */
async function marcarActividadCronograma(actividadId, turnoId, fecha, realizado, horaRealizada, observacion, operariosRealizaron, condicionInsegura) {
  const ctx = _contextoCronogramaAhora(operacionActual);
  if (!ctx || ctx.turno.id !== turnoId || ctx.fecha !== fecha) {
    alert('Ese turno ya no está activo — no se puede modificar. Actualiza la página para ver el turno actual.');
    return;
  }
  const controles = ['cronCheck_' + actividadId, 'cronBtnReal_' + actividadId, 'cronBtnNoReal_' + actividadId]
    .map(id => document.getElementById(id)).filter(Boolean);
  controles.forEach(el => { el.disabled = true; });
  try {
    const cols = await asegurarHoja(SH.cronogramaRegistros, CRONOGRAMA_REGISTROS_COLS);
    await appendHoja(SH.cronogramaRegistros, [_filaSegunEncabezados(cols, {
      Fecha: fecha, TurnoId: turnoId, ActividadId: actividadId, Realizado: realizado ? 'SI' : 'NO',
      RealizadoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaHora: new Date().toISOString(),
      HoraRealizada: realizado ? (horaRealizada || '') : '',
      Observacion: observacion || '',
      OperariosRealizaron: realizado ? (operariosRealizaron || '') : '',
      ActividadTexto: _textoDeActividadCronograma(actividadId, fecha),
      CondicionInsegura: condicionInsegura || '',
    })]);
    _invalidarCacheHoja(SH.cronogramaRegistros);
    const marcaEl = document.getElementById('cronMarca_' + actividadId);
    if (marcaEl) {
      const quien = currentUser?.name || currentUser?.email || '';
      const htmlCondInsegura = condicionInsegura ? `<div style="font-weight:600;color:var(--estado-alerta-tx);margin-top:2px">${_icono('alerta')} Condición insegura: ${esc(condicionInsegura)}</div>` : '';
      marcaEl.innerHTML = realizado
        ? `<span style="color:var(--estado-ok-tx)">✓ ${esc(quien)} · ${esc(horaRealizada || '')}</span>${operariosRealizaron ? `<div style="font-weight:600;color:var(--text2);margin-top:2px">${_icono('personas')} Realizado por: ${esc(operariosRealizaron)}</div>` : ''}${htmlCondInsegura}${observacion ? `<div style="font-style:italic;font-weight:400;color:var(--text3);margin-top:2px">${_icono('nota')} ${esc(observacion)}</div>` : ''}`
        : `<span style="color:var(--danger)">✗ No realizada — ${esc(quien)}</span>${observacion ? `<div style="font-style:italic;font-weight:400;color:var(--text3);margin-top:2px">${_icono('nota')} Motivo: ${esc(observacion)}</div>` : ''}`;
    }
    // El botón "No realizado" ya no aplica una vez que quedó una decisión
    // guardada (sea cual sea) — se oculta en vez de solo deshabilitarse.
    const btnNoReal = document.getElementById('cronBtnNoReal_' + actividadId);
    if (btnNoReal) btnNoReal.style.display = 'none';
    // Si era un reporte de equipos con cronómetro, se detiene y se marca hecho.
    const timerEl = document.getElementById('cronTimer_' + actividadId);
    if (timerEl) {
      timerEl.removeAttribute('data-hora');
      timerEl.textContent = realizado ? '✓ Reportado' : '✗ No reportado';
      timerEl.style.background = realizado ? 'var(--estado-ok-bg)' : 'var(--estado-peligro-bg)';
      timerEl.style.color = realizado ? 'var(--estado-ok-tx)' : 'var(--estado-peligro-tx)';
    }
  } catch (e) {
    // Falló el guardado — se reactivan los controles para reintentar.
    controles.forEach(el => { el.disabled = false; });
    const checkboxEl = document.getElementById('cronCheck_' + actividadId);
    if (checkboxEl) checkboxEl.checked = false;
    alert('No se pudo guardar: ' + e.message);
  }
}

/** Borra TODAS las filas de una hoja donde la columna dada (por nombre de
 *  encabezado) sea igual al valor dado — recorre de abajo hacia arriba
 *  para no desplazar índices mientras borra (mismo patrón que el borrado
 *  de filas viejas en reemplazarFilasOrden, pero genérico por nombre de
 *  columna en vez de por NumeroOrden en la columna A). */
async function _eliminarFilasPorValorColumna(sheetName, nombreColumna, valor) {
  await _borrarFilasHoja(sheetName, await _filasDondeColumnaEs(sheetName, nombreColumna, valor));
}

/** Números de fila (1-based) donde la columna dada vale exactamente valor. */
async function _filasDondeColumnaEs(sheetName, nombreColumna, valor) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken };
  const r = await fetch(base + '/values/' + encodeURIComponent(sheetName + '!A:ZZ'), { headers: hdrs });
  if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
  if (!r.ok) throw new Error('No se pudo leer ' + sheetName + ' para borrar filas (HTTP ' + r.status + ')');
  const d = await r.json();
  const values = d.values || [];
  if (!values.length) return [];
  const colIdx = values[0].indexOf(nombreColumna);
  if (colIdx < 0) return [];
  const filas = [];
  for (let i = 1; i < values.length; i++) {
    if (values[i] && values[i][colIdx] === valor) filas.push(i + 1); // número de fila real en la hoja (1-based)
  }
  return filas;
}

async function _borrarFilasHoja(sheetName, filasABorrar) {
  if (!filasABorrar || !filasABorrar.length) return;
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };

  const metaResp = await fetch(base + '?fields=sheets.properties', { headers: hdrs });
  const meta = await metaResp.json();
  const sheetId = (meta.sheets || []).find(s => s.properties.title === sheetName)?.properties.sheetId;
  if (sheetId === undefined) return;

  // Un solo batchUpdate con todos los borrados, en vez de una petición por
  // fila: borrar 20 filas pasa de 20 viajes de ida y vuelta a 1. Google
  // aplica las peticiones de un batchUpdate EN ORDEN, así que se mandan de
  // abajo hacia arriba — igual que en el bucle anterior — para que borrar
  // una fila no corra el índice de las que faltan.
  const requests = filasABorrar
    .slice()
    .sort((a, b) => b - a)
    .map(fila => ({ deleteDimension: {
      range: { sheetId, dimension: 'ROWS', startIndex: fila - 1, endIndex: fila }
    }}));

  const delResp = await fetch(base + ':batchUpdate', {
    method: 'POST', headers: hdrs, body: JSON.stringify({ requests })
  });
  if (!delResp.ok) throw new Error('No se pudieron borrar filas de ' + sheetName + ' (HTTP ' + delResp.status + ')');
  _invalidarCacheHoja(sheetName);
}

/** Lee (con la misma caché corta de leerHojaGenericaCacheada) TODAS las
 *  fotos del Cronograma y las agrupa por Fecha → ActividadId → lista de
 *  fotos, igual que _leerTodosRegistrosCronogramaAgrupados. */
async function _leerTodasFotosCronogramaAgrupadas() {
  await asegurarHoja(SH.cronogramaFotos, CRONOGRAMA_FOTOS_COLS);
  const filas = await leerHojaGenericaCacheada(SH.cronogramaFotos);
  const porFecha = {};
  filas.forEach(f => {
    if (!f.Fecha || !f.ActividadId || !f.DriveFileId) return;
    if (!porFecha[f.Fecha]) porFecha[f.Fecha] = {};
    if (!porFecha[f.Fecha][f.ActividadId]) porFecha[f.Fecha][f.ActividadId] = [];
    porFecha[f.Fecha][f.ActividadId].push({ driveFileId: f.DriveFileId, urlVer: f.UrlVer || '', subidoPor: f.SubidoPor || '', fechaHora: f.FechaHora || '' });
  });
  return porFecha;
}

async function obtenerFotosCronogramaFecha(fecha) {
  const todas = await _leerTodasFotosCronogramaAgrupadas();
  return todas[fecha] || {};
}

/** Igual que _leerTodosRegistrosCronogramaAgrupados, pero para las
 *  actividades adicionales — agrupadas por Fecha → TurnoId → lista de
 *  {id, descripcion}. */
async function _leerTodasAdicionalesCronogramaAgrupadas() {
  await asegurarHoja(SH.cronogramaAdicionales, CRONOGRAMA_ADICIONALES_COLS);
  const filas = await leerHojaGenericaCacheada(SH.cronogramaAdicionales);
  const porFecha = {};
  filas.forEach(f => {
    if (!f.Fecha || !f.TurnoId || !f.ActividadId) return;
    if (!porFecha[f.Fecha]) porFecha[f.Fecha] = {};
    if (!porFecha[f.Fecha][f.TurnoId]) porFecha[f.Fecha][f.TurnoId] = [];
    porFecha[f.Fecha][f.TurnoId].push({ id: f.ActividadId, descripcion: f.Descripcion || '' });
  });
  return porFecha;
}

async function obtenerAdicionalesCronogramaFecha(fecha) {
  const todas = await _leerTodasAdicionalesCronogramaAgrupadas();
  return todas[fecha] || {};
}

/** Agrega una actividad adicional (a mano) al turno activo — solo mientras
 *  ese turno sigue siendo el activo en este instante, mismo control que
 *  marcar/desmarcar y subir fotos. */
async function agregarActividadAdicionalCronograma(turnoId, fecha) {
  const input = document.getElementById('cronNuevaAdicional_' + turnoId);
  const descripcion = input?.value.trim();
  if (!descripcion) { alert('Escribe una descripción para la actividad adicional.'); return; }

  const ctx = _contextoCronogramaAhora(operacionActual);
  if (!ctx || ctx.turno.id !== turnoId || ctx.fecha !== fecha) {
    alert('Ese turno ya no está activo — no se puede agregar. Actualiza la página para ver el turno actual.');
    return;
  }

  const actividadId = 'adic_' + Date.now() + '_' + Math.random().toString(36).slice(2, 7);
  input.disabled = true;
  try {
    const cols = await asegurarHoja(SH.cronogramaAdicionales, CRONOGRAMA_ADICIONALES_COLS);
    await appendHoja(SH.cronogramaAdicionales, [_filaSegunEncabezados(cols, {
      Fecha: fecha, TurnoId: turnoId, ActividadId: actividadId, Descripcion: descripcion,
      AgregadoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaHora: new Date().toISOString(),
    })]);
    _invalidarCacheHoja(SH.cronogramaAdicionales);

    const cont = document.getElementById('cronAdicionales_' + turnoId);
    if (cont) {
      const vacio = cont.querySelector('div'); // el aviso "Sin actividades adicionales." si estaba solo
      if (cont.children.length === 0 || (vacio && vacio.textContent.includes('Sin actividades adicionales'))) cont.innerHTML = '';
      cont.insertAdjacentHTML('beforeend', _htmlFilaActividadCronograma(actividadId, descripcion, turnoId, fecha, null, [], true));
    }
    input.value = '';
  } catch (e) {
    alert('No se pudo agregar la actividad: ' + e.message);
  } finally {
    input.disabled = false;
  }
}

/** Sube una foto de una actividad del Cronograma — mismo Apps Script/Drive
 *  por sede que ya usan las fotos de órdenes (ver subirFotoOrden), solo
 *  que la referencia se guarda en la hoja CronogramaFotos en vez de Fotos. */
async function subirFotoCronograma(file, fecha, turnoId, actividadId) {
  if (!file.type.startsWith('image/')) throw new Error('El archivo seleccionado no es una imagen');

  const subidoPor = currentUser?.name || currentUser?.email || '';
  const fechaHora  = new Date().toISOString();
  const codigo = fecha + '_' + actividadId;
  const foto = await _prepararFotoParaSubir(file, `${codigo}_${Date.now()}`);

  const resp = await _postScriptFotos({
    accion: 'subirFoto',
    tipo: 'cronograma',
    codigo,
    nombreArchivo: foto.nombreArchivo,
    mimeType: foto.mimeType,
    base64: foto.base64,
    tareaDescripcion: actividadId,
    subidoPor,
    correo: currentUser?.email || ''
  });
  const data = await resp.json();
  if (!data.ok) throw new Error(data.mensaje || 'Error al subir la foto');

  const cols = await asegurarHoja(SH.cronogramaFotos, CRONOGRAMA_FOTOS_COLS);
  await appendHoja(SH.cronogramaFotos, [_filaSegunEncabezados(cols, {
    Fecha: fecha, TurnoId: turnoId, ActividadId: actividadId, DriveFileId: data.driveFileId,
    UrlVer: data.urlVer, SubidoPor: subidoPor, FechaHora: fechaHora,
  })]);
  _invalidarCacheHoja(SH.cronogramaFotos);

  return { driveFileId: data.driveFileId, urlVer: data.urlVer, subidoPor, fechaHora };
}

/** Maneja el input de archivo del botón de cámara de una actividad. */
async function manejarSubidaFotoCronograma(inputEl, actividadId, turnoId, fecha) {
  const file = inputEl.files && inputEl.files[0];
  if (!file) return;

  const ctx = _contextoCronogramaAhora(operacionActual);
  if (!ctx || ctx.turno.id !== turnoId || ctx.fecha !== fecha) {
    alert('Ese turno ya no está activo — no se puede adjuntar la foto. Actualiza la página para ver el turno actual.');
    inputEl.value = '';
    return;
  }

  const zona = document.getElementById('cronFotos_' + actividadId);
  if (zona) zona.insertAdjacentHTML('beforeend', `<span class="foto-subiendo" style="font-size:11px;color:var(--text3)">Subiendo...</span>`);

  try {
    const foto = await subirFotoCronograma(file, fecha, turnoId, actividadId);
    if (zona) {
      const subiendoEl = zona.querySelector('.foto-subiendo');
      if (subiendoEl) subiendoEl.remove();
      const botonCamara = zona.querySelector('label'); // insertar ANTES del botón de cámara, no después
      const htmlMini = _htmlMiniaturaFotoCronograma(foto, actividadId, fecha, true);
      if (botonCamara) botonCamara.insertAdjacentHTML('beforebegin', htmlMini);
      else zona.insertAdjacentHTML('beforeend', htmlMini);
      _cargarMiniaturasFotosCronograma([foto]);
    }
  } catch (e) {
    alert('❌ No se pudo subir la foto: ' + e.message);
    if (zona) { const s = zona.querySelector('.foto-subiendo'); if (s) s.remove(); }
  } finally {
    inputEl.value = '';
  }
}

/** Borra una foto de una actividad — de Drive (best-effort) y de la hoja
 *  CronogramaFotos (a diferencia de las fotos de órdenes, aquí sí se borra
 *  también la fila, para que no reaparezca al volver a cargar la fecha). */
async function eliminarFotoCronograma(driveFileId, actividadId, fecha, elEl) {
  if (!(await confirmarAccion({ titulo: '¿Eliminar esta foto?', texto: 'Se quita del registro.', aceptar: 'Eliminar foto', peligro: true }))) return;
  try {
    await _postScriptFotos({ accion: 'eliminarFoto', driveFileId, correo: currentUser?.email || '' });
  } catch (e) { console.warn('No se pudo borrar la foto de Drive:', e.message); }

  try {
    await _eliminarFilasPorValorColumna(SH.cronogramaFotos, 'DriveFileId', driveFileId);
    _invalidarCacheHoja(SH.cronogramaFotos);
  } catch (e) {
    alert('La foto se borró de Drive pero no se pudo actualizar el registro: ' + e.message);
  }
  elEl?.closest('.cron-foto-mini')?.remove();
}

/** Miniatura clicable (abre la foto completa) con botón de borrar opcional. */
/** El link de Drive (urlVer) no sirve directo como src de <img> (Drive no
 *  lo entrega como imagen cruda) — igual que en renderFotosOrden, se pinta
 *  un <img> vacío y luego _cargarFotoEnImg() le pide la foto en base64 al
 *  Apps Script y arma un data:URL. Ver _cargarMiniaturasFotosCronograma(). */
function _htmlMiniaturaFotoCronograma(foto, actividadId, fecha, conBorrar) {
  const imgId = 'cronFotoImg_' + foto.driveFileId;
  const aId   = 'cronFotoA_' + foto.driveFileId;
  return `<span class="cron-foto-mini" style="position:relative;display:inline-block;width:52px;height:52px">
    <a id="${esc(aId)}" href="#" target="_blank" rel="noopener" data-visor-foto="${esc(foto.driveFileId)}" data-titulo="Foto de la actividad" data-onclick="return _verFotoEnVisor(this)" aria-label="Ver la foto en grande">
      <img id="${esc(imgId)}" style="width:52px;height:52px;object-fit:cover;border-radius:6px;border:1px solid var(--border);background:var(--surface2)" alt="Foto">
    </a>
    ${conBorrar ? `<button type="button" data-onclick="eliminarFotoCronograma(${_jsArg(foto.driveFileId)},${_jsArg(actividadId)},${_jsArg(fecha)},this)"
        style="position:absolute;top:-6px;right:-6px;width:18px;height:18px;border-radius:50%;background:#b91c1c;color:#fff;border:none;font-size:11px;line-height:1;cursor:pointer">✕</button>` : ''}
  </span>`;
}

/** Dispara la carga real (data:URL vía Apps Script) de cada miniatura ya
 *  insertada en el DOM — llamar después de pintar el HTML que las contiene.
 *  Se cargan en lotes pequeños (no todas a la vez): cuando una vista del día
 *  tiene decenas de fotos, pedirlas todas al tiempo satura el Apps Script
 *  (que limita las ejecuciones simultáneas) y entonces fallaban casi todas.
 *  Primero se precargan los datos en lotes y luego se pintan desde el caché. */
async function _cargarMiniaturasFotosCronograma(fotos) {
  const ids = [...new Set(fotos.map(f => f.driveFileId).filter(Boolean))];
  await _precargarFotosEnLotes(ids, null, 5);
  fotos.forEach(f => {
    const imgEl = document.getElementById('cronFotoImg_' + f.driveFileId);
    const aEl   = document.getElementById('cronFotoA_' + f.driveFileId);
    if (imgEl) _cargarFotoEnImg(f.driveFileId, imgEl, aEl);
  });
}

/** Arma el HTML de un checkpoint (encabezado "Reporte de datos..." + sus
 *  actividades del día); omite bloques sin texto para ese día. */
/** Fila de UNA actividad — checkbox + descripción + marca (✓ nombre·hora +
 *  observación) + fotos. La usan tanto las actividades fijas del cronograma
 *  como las adicionales que se agreguen a mano, para que se vean IGUAL. */
function _htmlFilaActividadCronograma(actividadId, texto, turnoId, fecha, reg, fotosActividad, editable) {
  const marcado = reg?.realizado ? 'checked' : '';
  const quien = reg?.realizadoPor ? esc(reg.realizadoPor) : '';
  const hora = reg?.horaRealizada || (reg?.fechaHora ? new Date(reg.fechaHora).toLocaleTimeString('es-CO', {hour:'2-digit', minute:'2-digit'}) : '');
  let marcaTxt = '';
  if (reg?.realizado) {
    marcaTxt = `<span style="color:var(--estado-ok-tx)">✓ ${quien} · ${esc(hora)}</span>${reg.operariosRealizaron ? `<div style="font-weight:600;color:var(--text2);margin-top:2px">${_icono('personas')} Realizado por: ${esc(reg.operariosRealizaron)}</div>` : ''}${reg.condicionInsegura ? `<div style="font-weight:600;color:var(--estado-alerta-tx);margin-top:2px">${_icono('alerta')} Condición insegura: ${esc(reg.condicionInsegura)}</div>` : ''}${reg.observacion ? `<div style="font-style:italic;font-weight:400;color:var(--text3);margin-top:2px">${_icono('nota')} ${esc(reg.observacion)}</div>` : ''}`;
  } else if (reg) {
    marcaTxt = `<span style="color:var(--danger)">✗ No realizada — ${quien}</span>${reg.observacion ? `<div style="font-style:italic;font-weight:400;color:var(--text3);margin-top:2px">${_icono('nota')} Motivo: ${esc(reg.observacion)}</div>` : ''}`;
  }
  const fotosHtml = (fotosActividad || []).map(f => _htmlMiniaturaFotoCronograma(f, actividadId, fecha, editable)).join('');
  const botonCamara = editable ? `<label style="cursor:pointer;display:inline-flex;align-items:center;justify-content:center;width:52px;height:52px;border:1px dashed var(--border);border-radius:6px;color:var(--text3)" title="Adjuntar foto">
      <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg>
      <input type="file" accept="image/*" style="display:none" data-onchange="manejarSubidaFotoCronograma(this,${_jsArg(actividadId)},${_jsArg(turnoId)},${_jsArg(fecha)})">
    </label>` : '';
  // Una vez que ya hay una decisión guardada (realizada o no), tanto el
  // checkbox como el botón "No realizado" quedan bloqueados — no hay forma
  // de desmarcar ni de cambiar lo ya reportado.
  const puedeMarcar = editable && !reg;
  const botonNoRealizado = puedeMarcar ? `<button type="button" id="cronBtnNoReal_${actividadId}" class="cron-btn-no-realizado"
      data-onclick="abrirModalNoRealizadaCronograma(${_jsArg(actividadId)},${_jsArg(turnoId)},${_jsArg(fecha)})">✗ No realizado</button>` : '';
  // La casilla va dentro de una etiqueta de 44 px: en el celular se le
  // atina con el dedo aunque se vea del mismo tamaño. Su nombre para el
  // lector de pantalla es el texto de la actividad.
  return `<div style="display:flex;gap:10px;align-items:flex-start;padding:10px 14px;border-bottom:1px solid var(--border)">
    <label class="casilla-toque"><input type="checkbox" id="cronCheck_${actividadId}" aria-labelledby="cronTexto_${actividadId}" ${marcado} ${puedeMarcar ? '' : 'disabled'} style="cursor:${puedeMarcar?'pointer':'not-allowed'}"
      data-onchange="onCambioActividadCronograma(this,${_jsArg(actividadId)},${_jsArg(turnoId)},${_jsArg(fecha)})"></label>
    <div style="flex:1">
      <div id="cronTexto_${actividadId}" style="font-size:13px;line-height:1.5">${esc(texto)}</div>
      <div id="cronMarca_${actividadId}" style="font-size:11px;color:var(--estado-ok-tx);font-weight:700;margin-top:3px">${marcaTxt}</div>
      ${botonNoRealizado}
      <div id="cronFotos_${actividadId}" data-galeria style="display:flex;gap:8px;flex-wrap:wrap;margin-top:8px">${fotosHtml}${botonCamara}</div>
    </div>
  </div>`;
}

/** Id estable para el "reporte" de un checkpoint completo (no de una
 *  actividad individual) — se guarda en la misma hoja CronogramaRegistros
 *  como si fuera una actividad más, así se reutiliza toda la lógica de
 *  marcar/desmarcar, el modal de motivo obligatorio y el PDF. */
function _idReporteCheckpoint(turnoId, hora) {
  return turnoId + '_cp_' + hora.replace(':', '');
}

/** El texto de una actividad del cronograma, a partir de su id y la fecha
 *  (nueve de las doce actividades cambian de texto según el día).
 *
 *  Se guarda junto al registro para que la hoja se explique sola: hasta
 *  ahora CronogramaRegistros solo tenía ids como "zpq_t1_6am_2", ilegibles
 *  para quien abra la hoja y para el bot de WhatsApp, que tendría que
 *  duplicar toda la configuración del cronograma para traducirlos — y
 *  quedaría desactualizado en cuanto el cronograma cambiara. */
function _textoDeActividadCronograma(actividadId, fecha) {
  const dia = _diaSemanaDe(fecha);
  // Se busca en el cronograma activo Y, para Zipaquirá, también en el otro
  // (normal/temporal), porque sus bloques tienen ids distintos y una
  // actividad marcada desde cualquiera de las dos pestañas debe guardar su
  // texto correcto.
  const candidatos = [CRONOGRAMA_POR_SEDE[operacionActual]];
  if (operacionActual === 'zipaquira') {
    if (typeof CRONOGRAMA_ZIPAQUIRA !== 'undefined') candidatos.push(CRONOGRAMA_ZIPAQUIRA);
    if (typeof CRONOGRAMA_ZIPAQUIRA_TEMPORAL !== 'undefined') candidatos.push(CRONOGRAMA_ZIPAQUIRA_TEMPORAL);
  }
  for (const cfg of candidatos) {
    if (!cfg) continue;
    for (const turno of cfg.turnos) {
      for (const cp of turno.checkpoints) {
        if (_idReporteCheckpoint(turno.id, cp.hora) === actividadId) {
          return 'Reporte de datos de equipos ' + cp.hora;
        }
        for (const b of cp.bloques) {
          if (b.id === actividadId) return (b.actividad[dia] || '').trim();
        }
      }
    }
  }
  return '';  // adicional agregada a mano: su descripción ya vive en su propia hoja
}

/** Botones "Realizado" / "No realizado" al frente del encabezado de cada
 *  checkpoint. "Realizado" guarda directo con la hora real del clic (no es
 *  editable). "No realizado" abre un espacio de texto EN LA MISMA PÁGINA
 *  (no un modal) para explicar el motivo, obligatorio para guardar. */
function _htmlCheckpointRealizadoControl(checkpointId, turnoId, fecha, reg, editable, grande, hora) {
  let marcaTxt = '';
  if (reg?.realizado) {
    marcaTxt = `<span style="color:var(--estado-ok-tx)">✓ Realizado — ${esc(reg.realizadoPor || '')} · ${esc(reg.horaRealizada || '')}</span>`;
  } else if (reg) {
    marcaTxt = `<span style="color:var(--danger)">✗ No realizado${reg.observacion ? ' — ' + esc(reg.observacion) : ''}</span>`;
  }
  // El "grande" es para el reporte de equipos: botón bien visible para que el
  // operario no se lo pierda (lo pidió así). El chico se usa donde no aplica.
  const estiloBtn = grande
    ? 'font-size:14px;font-weight:800;text-transform:none;padding:9px 20px;border-radius:8px;border:2px solid;background:var(--surface)'
    : 'font-size:11px;font-weight:700;text-transform:none;padding:4px 10px;border-radius:6px;border:1px solid;background:var(--surface)';
  // Una vez que ya quedó una decisión guardada (Realizado o No realizado)
  // ambos botones se bloquean para siempre — no hay forma de desmarcar ni
  // de cambiar lo ya reportado.
  //
  // Además, pasada la hora de la ventana ya no se deja marcar "Realizado"
  // (lo pidió así: si se pasó la hora, que no lo pueda marcar). "No
  // realizado" sí sigue disponible, para poder dejar constancia con el
  // motivo de por qué no se hizo a tiempo.
  const ventanaCerrada = editable && !reg && hora && _estadoVentanaReporte(hora) === 'cerrada';
  const puedeMarcarReal = editable && !reg && !ventanaCerrada;
  const puedeMarcarNoReal = editable && !reg;
  return `<div>
    <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap">
      <button type="button" id="cronBtnReal_${checkpointId}" ${puedeMarcarReal ? '' : 'disabled'} style="${estiloBtn};border-color:var(--estado-ok-tx);color:var(--estado-ok-tx);opacity:${puedeMarcarReal ? '1' : '.5'};cursor:${puedeMarcarReal ? 'pointer' : 'not-allowed'}"
        data-onclick="onClickRealizadoCheckpoint(${_jsArg(checkpointId)},${_jsArg(turnoId)},${_jsArg(fecha)},${_jsArg(hora || '')})">✓ Realizado</button>
      <button type="button" id="cronBtnNoReal_${checkpointId}" ${puedeMarcarNoReal ? '' : 'disabled'} style="${estiloBtn};border-color:var(--danger);color:var(--danger);cursor:${puedeMarcarNoReal ? 'pointer' : 'not-allowed'}"
        data-onclick="onClickNoRealizadoCheckpoint(${_jsArg(checkpointId)})">✗ No realizado</button>
      <span id="cronMarca_${checkpointId}" style="font-size:11px;font-weight:600;text-transform:none">${marcaTxt}</span>
      <span id="cronCerrada_${checkpointId}" style="display:${ventanaCerrada ? '' : 'none'};font-size:11px;font-weight:700;color:var(--estado-peligro-tx);text-transform:none">${_icono('reloj')} Ventana cerrada — ya no se puede marcar como realizado</span>
    </div>
    <div id="cronMotivoWrap_${checkpointId}" style="display:none;margin-top:8px;padding:10px;background:var(--surface);border:1px solid var(--border);border-radius:6px;text-transform:none">
      <label for="cronMotivo_${checkpointId}" style="display:block;margin-bottom:4px;font-size:11px;font-weight:700;color:var(--danger)">¿Por qué no se realizó? *</label>
      <textarea id="cronMotivo_${checkpointId}" rows="2" style="width:100%;resize:vertical;font-size:13px" placeholder="Explica brevemente el motivo..."></textarea>
      <div style="display:flex;gap:8px;justify-content:flex-end;margin-top:6px">
        <button type="button" class="btn btn-ghost" style="font-size:11px;padding:4px 10px" data-onclick="_mostrarElemento('cronMotivoWrap_${checkpointId}', 'none')">Cancelar</button>
        <button type="button" class="btn btn-primary" style="font-size:11px;padding:4px 10px" data-onclick="guardarNoRealizadoCheckpoint(${_jsArg(checkpointId)},${_jsArg(turnoId)},${_jsArg(fecha)})">Guardar</button>
      </div>
    </div>
  </div>`;
}

/** Click en "Realizado" del checkpoint — guarda directo, sin modal, con la
 *  hora real del momento del clic (no editable). */
function onClickRealizadoCheckpoint(checkpointId, turnoId, fecha, horaVentana) {
  // Guarda extra por si el botón se alcanzó a presionar justo cuando la
  // ventana ya se cerró (el tick lo deshabilita, pero esto lo blinda).
  if (horaVentana && _estadoVentanaReporte(horaVentana) === 'cerrada') {
    alert('La ventana para reportar (' + horaVentana + ' – ' + _horaMasUna(horaVentana) + ') ya se cerró. Marca "No realizado" e indica el motivo.');
    return;
  }
  document.getElementById('cronMotivoWrap_' + checkpointId).style.display = 'none';
  const d = new Date();
  const hora = String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0');
  marcarActividadCronograma(checkpointId, turnoId, fecha, true, hora, '');
}

/** Click en "No realizado" del checkpoint — muestra/oculta el espacio para
 *  explicar el motivo, en la misma página (sin modal). */
function onClickNoRealizadoCheckpoint(checkpointId) {
  const wrap = document.getElementById('cronMotivoWrap_' + checkpointId);
  if (!wrap) return;
  wrap.style.display = wrap.style.display === 'none' ? '' : 'none';
  if (wrap.style.display !== 'none') document.getElementById('cronMotivo_' + checkpointId)?.focus();
}

async function guardarNoRealizadoCheckpoint(checkpointId, turnoId, fecha) {
  const ta = document.getElementById('cronMotivo_' + checkpointId);
  const motivo = ta.value.trim();
  if (!motivo) { alert('Escribe el motivo por el que no se realizó.'); return; }
  await marcarActividadCronograma(checkpointId, turnoId, fecha, false, '', motivo);
  document.getElementById('cronMotivoWrap_' + checkpointId).style.display = 'none';
  ta.value = '';
}

/** La hora de fin de la ventana de un reporte: su hora + 1 hora. */
function _horaMasUna(hhmm) {
  const p = String(hhmm || '').split(':');
  const h = ((Number(p[0]) || 0) + 1) % 24;
  return String(h).padStart(2, '0') + ':' + String(Number(p[1]) || 0).padStart(2, '0');
}

/** Estado de la ventana de 1 hora de un reporte para una hora "HH:MM":
 *  'antes'   → todavía no abre,
 *  'abierta' → estamos dentro de la hora (se puede reportar),
 *  'cerrada' → ya se pasó la hora (se bloquea marcar como realizado).
 *  Usa la misma lógica de "ocurrencia más cercana ±12 h" que el cronómetro,
 *  para que la ventana de las 2 a.m. no cuente contra la madrugada que ya
 *  pasó. Si la hora no es válida, no bloquea (devuelve 'abierta'). */
function _estadoVentanaReporte(hora) {
  const p = String(hora || '').split(':');
  const hh = Number(p[0]), mm = Number(p[1]);
  if (isNaN(hh) || isNaN(mm)) return 'abierta';
  const now = new Date();
  const H12 = 12 * 3600000;
  let inicio = new Date(now); inicio.setHours(hh, mm, 0, 0);
  if (inicio - now > H12) inicio = new Date(inicio.getTime() - 86400000);
  else if (now - inicio > H12) inicio = new Date(inicio.getTime() + 86400000);
  const fin = new Date(inicio.getTime() + 3600000);
  if (now < inicio) return 'antes';
  if (now < fin) return 'abierta';
  return 'cerrada';
}

/** El chip del cronómetro de un checkpoint: cuenta atrás del tiempo que queda
 *  dentro de la ventana de 1 hora. Solo se muestra vivo en el turno activo y
 *  mientras no se haya reportado; el tick lo actualiza _actualizarCronometros.
 *  Si ya está reportado o el turno no está activo, no hay cronómetro. */
function _htmlCronometroCheckpoint(checkpointId, hora, reg, editable) {
  if (reg || !editable) return '';
  return `<div class="cron-timer" id="cronTimer_${checkpointId}" data-hora="${esc(hora)}"
    style="font-size:16px;font-weight:800;padding:8px 14px;border-radius:8px;background:var(--surface2);color:var(--brand);white-space:nowrap">${_icono('arena')} …</div>`;
}

function _htmlCheckpointCronograma(checkpoint, diaSemana, registros, editable, turnoId, fecha, fotos) {
  const filas = checkpoint.bloques
    .filter(b => (b.actividad[diaSemana] || '').trim())
    .map(b => _htmlFilaActividadCronograma(b.id, b.actividad[diaSemana], turnoId, fecha, registros[b.id], (fotos && fotos[b.id]) || [], editable))
    .join('');
  if (!filas) return '';
  const checkpointId = _idReporteCheckpoint(turnoId, checkpoint.hora);
  const reg = registros[checkpointId];
  return `<div style="margin-bottom:14px;border:1px solid var(--border);border-radius:12px;overflow:hidden">
    <div style="background:var(--surface2);padding:12px 16px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap">
        <div style="min-width:0">
          <div style="font-weight:800;font-size:16px;color:var(--brand);text-transform:uppercase;letter-spacing:.4px;line-height:1.25">${_icono('lista')} Reporte de datos de los equipos</div>
          <div style="font-size:12px;color:var(--text3);margin-top:2px">Ventana para reportar: ${esc(checkpoint.hora)} – ${esc(_horaMasUna(checkpoint.hora))}</div>
        </div>
        <div style="display:flex;align-items:center;gap:12px;flex-wrap:wrap">
          ${_htmlCronometroCheckpoint(checkpointId, checkpoint.hora, reg, editable)}
          ${_htmlCheckpointRealizadoControl(checkpointId, turnoId, fecha, reg, editable, true, checkpoint.hora)}
        </div>
      </div>
    </div>
    ${filas}
  </div>`;
}

/** Sección de "Actividades adicionales" al final del turno — las que se
 *  agregan a mano (no vienen del cronograma fijo), con la misma estructura
 *  de checkbox/marca/fotos que las demás. Solo se puede agregar mientras el
 *  turno sigue siendo el activo (editable=true). */
function _htmlAdicionalesCronograma(turnoId, fecha, adicionales, registros, fotos, editable) {
  const filas = (adicionales || [])
    .map(a => _htmlFilaActividadCronograma(a.id, a.descripcion, turnoId, fecha, registros[a.id], (fotos && fotos[a.id]) || [], editable))
    .join('');
  const formAgregar = editable ? `<div style="display:flex;gap:8px;padding:10px 14px">
      <input type="text" id="cronNuevaAdicional_${esc(turnoId)}" placeholder="Describe la actividad adicional..." style="flex:1;margin:0" data-onkeydown="if(event.key==='Enter'){event.preventDefault();agregarActividadAdicionalCronograma(${_jsArg(turnoId)},${_jsArg(fecha)});}">
      <button type="button" class="btn btn-primary" style="white-space:nowrap" data-onclick="agregarActividadAdicionalCronograma(${_jsArg(turnoId)},${_jsArg(fecha)})">+ Agregar</button>
    </div>` : '';
  return `<div style="margin-bottom:12px">
    <div style="background:var(--surface2);color:var(--brand);font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.4px;padding:6px 14px">Actividades adicionales</div>
    <div id="cronAdicionales_${esc(turnoId)}">${filas || (editable ? '' : '<div style="padding:10px 14px;color:var(--text3);font-size:12px;font-style:italic">Sin actividades adicionales.</div>')}</div>
    ${formAgregar}
  </div>`;
}

/** Arma el HTML completo de un turno para un día/fecha dados. */
function _htmlTurnoCronograma(turno, diaSemana, fecha, registros, editable, fotos, adicionales) {
  const checkpointsHtml = turno.checkpoints.map(cp => _htmlCheckpointCronograma(cp, diaSemana, registros, editable, turno.id, fecha, fotos)).join('');
  const adicionalesHtml = _htmlAdicionalesCronograma(turno.id, fecha, adicionales, registros, fotos, editable);
  return `<div class="card" style="margin-bottom:14px">
    <div class="card-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px">
      <span>${esc(turno.nombre)} <span style="font-weight:400;color:var(--text3);font-size:12px">(${esc(turno.horaInicio)} – ${esc(turno.horaFin)})</span></span>
      ${editable ? '<span class="badge" style="background:var(--estado-ok-bg);color:var(--estado-ok-tx)">Turno activo ahora</span>' : ''}
    </div>
    <div class="card-body" style="padding:0">${checkpointsHtml || '<div style="padding:14px;color:var(--text3);font-size:13px">Sin actividades para este día.</div>'}${adicionalesHtml}</div>
  </div>`;
}

/** Punto de entrada — se llama al abrir la pestaña Cronograma. */
/** Cambia entre las pestañas "Actividades" y "Observaciones" del
 *  Cronograma. Observaciones carga sus datos de forma perezosa, solo la
 *  primera vez que se entra a esa pestaña (no en cada click). */
