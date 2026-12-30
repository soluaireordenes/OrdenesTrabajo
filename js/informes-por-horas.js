// Configuración de los informes por horas.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   CONFIGURACIÓN DE LOS INFORMES POR HORAS
   Dos cosas que el usuario define y que la
   generación automática de órdenes respeta:
   la hora base de cada equipo y las actividades
   que se escriben en la orden de cada frecuencia.
══════════════════════════════════════════════ */

const INFORME_FRECUENCIAS = [
  { key: 'trimestral', label: 'Trimestral', defaults: () => INFORME_TRIMESTRAL_ACTIVIDADES_POR_TIPO, marcas: () => INFORME_MARCAS.trimestral },
  { key: 'semestral',  label: 'Semestral',  defaults: () => INFORME_SEMESTRAL_ACTIVIDADES_POR_TIPO,  marcas: () => INFORME_MARCAS.semestral },
  { key: 'anual',      label: 'Anual',      defaults: () => INFORME_ANUAL_ACTIVIDADES_POR_TIPO,      marcas: () => INFORME_MARCAS.anual },
];

function pmRenderConfigInformes() {
  pmRenderHoraBase();
  pmRenderActividadesInforme();
}

/** Tabla de hora base por equipo. */
async function pmRenderHoraBase() {
  const cont = document.getElementById('pmHoraBaseContenido');
  if (!cont) return;
  cont.innerHTML = '<div class="texto-tenue">Cargando…</div>';
  let horasEquipos;
  try { horasEquipos = await cargarHorasEquipos(); }
  catch (e) { cont.innerHTML = `<div class="texto-error">${esc(e.message)}</div>`; return; }

  // Se leen tambien las hojas de estado para poder decir, equipo por
  // equipo, que va a hacer el sistema. Sin esto, cuando no aparece una
  // orden esperada no hay forma de saber si es porque no hay horas, porque
  // la base esta mas adelante o porque ya se genero. En una sede que no
  // genera ordenes por horas no hay nada que decir: no se crean ni se leen.
  const generaOrdenes = _pmGeneraOrdenesAutomaticas(planMantOperacionActual);
  const estados = {};
  for (const [key, def] of Object.entries(generaOrdenes ? {
    trimestral: { hoja: SH.informeTrimestralEstado, cols: INFORME_TRIMESTRAL_ESTADO_COLS },
    semestral:  { hoja: SH.informeSemestralEstado,  cols: INFORME_SEMESTRAL_ESTADO_COLS },
    anual:      { hoja: SH.informeAnualEstado,      cols: INFORME_ANUAL_ESTADO_COLS },
  } : {})) {
    try {
      await asegurarHoja(def.hoja, def.cols);
      estados[key] = await leerHojaGenericaCacheada(def.hoja) || [];
    } catch (_) { estados[key] = []; }
  }

  const ordenesAutomaticas = new Set(
    (allOrdenes || []).map(o => o && o.OrigenInforme).filter(Boolean)
  );

  const equipos = _pmGruposEquipos(planMantOperacionActual).flatMap(g => g.equipos);
  if (!equipos.length) { cont.innerHTML = _PM_SIN_EQUIPOS_EMPRESAS; return; }
  const filas = equipos.map(eq => {
    const f = horasEquipos.find(x => x.Equipo === eq) || {};
    const actuales = f.HorasActuales === '' || f.HorasActuales === undefined ? null : Number(f.HorasActuales);
    const base = f.HoraBaseInformes === '' || f.HoraBaseInformes === undefined ? '' : f.HoraBaseInformes;

    let estadoTxt, color = 'var(--text3)';
    if (!generaOrdenes) {
      estadoTxt = 'Esta sede todavía no genera órdenes automáticas';
    } else if (actuales === null || isNaN(actuales) || actuales <= 0) {
      estadoTxt = 'Sin horas registradas — no puede generar nada';
      color = 'var(--estado-peligro-tx)';
    } else {
      const pendientes = [], proximas = [];
      for (const k of ['trimestral', 'semestral', 'anual']) {
        const fe = (estados[k] || []).find(x => x.Equipo === eq);
        const yaGenerada = fe && fe.UltimaGeneracionHoras !== '' && fe.UltimaGeneracionHoras !== undefined
          ? Number(fe.UltimaGeneracionHoras) : null;
        const desde = Math.max(yaGenerada ?? 0, Number(base) || 0);
        const meta = _ultimaMarcaCumplida(actuales, INFORME_MARCAS[k]);
        if (yaGenerada === null && !Number(base)) { proximas.push(`${k} ${_proximaMarca(actuales, INFORME_MARCAS[k]).toLocaleString('es-CO')} h`); continue; }
        // Igual que la generacion, se mira tambien si la orden YA existe:
        // si el estado no alcanzo a avanzar por un fallo, la orden puede
        // estar creada y esta pantalla no debe seguir diciendo "pendiente".
        const yaExiste = meta !== null && ordenesAutomaticas.has(k + '|' + eq + '|' + meta);
        if (meta !== null && meta > desde && !yaExiste) pendientes.push(`${k} (${meta.toLocaleString('es-CO')} h)`);
        else proximas.push(`${k} ${_proximaMarca(Math.max(desde, meta ?? 0), INFORME_MARCAS[k]).toLocaleString('es-CO')} h`);
      }
      if (pendientes.length) { estadoTxt = 'Pendiente al recargar: ' + pendientes.join(', '); color = 'var(--estado-alerta-tx)'; }
      else estadoTxt = 'Al día — próximas: ' + proximas.join(' · ');
    }

    return `<tr class="fila-borde">
      <td style="padding:8px 10px;font-weight:600">${esc(eq)}</td>
      <td style="padding:8px 10px;color:var(--text3)">${actuales === null || isNaN(actuales) ? '—' : actuales.toLocaleString('es-CO') + ' h'}</td>
      <td style="padding:8px 10px"><input type="number" min="0" step="1" id="pmHB_${esc(eq).replace(/[^A-Za-z0-9]/g,'_')}" data-equipo="${esc(eq)}" class="form-control pm-hora-base" style="max-width:150px" value="${esc(String(base))}" placeholder="0"></td>
      <td style="padding:8px 10px;font-size:12px;color:${color}">${esc(estadoTxt)}</td>
    </tr>`;
  }).join('');

  cont.innerHTML = `
    <div class="desplazable">
      <table class="tabla-datos tabla-simple">
        <thead><tr class="fila-cab">
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);color:var(--text3);font-size:12px">Equipo</th>
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);color:var(--text3);font-size:12px">Horas actuales</th>
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);color:var(--text3);font-size:12px">Hora base</th>
          <th style="padding:8px 10px;text-align:left;border-bottom:2px solid var(--border);color:var(--text3);font-size:12px">Qué va a hacer el sistema</th>
        </tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>
    <div style="display:flex;gap:10px;align-items:center;margin-top:14px">
      <button class="btn btn-primary" data-onclick="pmGuardarHoraBase()">Guardar horas base</button>
      <span id="pmHoraBaseMsg" style="font-size:12px"></span>
    </div>`;
  _soloLecturaEditor(cont); // el editor la ve, pero no la cambia
}

async function pmGuardarHoraBase() {
  if (!esAdmin()) { alert('Solo un administrador puede editar el Plan de Mantenimiento.'); return; }
  const msg = document.getElementById('pmHoraBaseMsg');
  const cambios = {};
  for (const el of document.querySelectorAll('.pm-hora-base')) {
    const v = el.value.trim();
    if (v !== '' && (!_esNumeroDecimal(v) || Number(v) < 0)) {
      msg.style.color = 'var(--danger)';
      msg.textContent = `La hora base de ${el.dataset.equipo} debe ser un número positivo.`;
      return;
    }
    cambios[el.dataset.equipo] = { HoraBaseInformes: v === '' ? '' : String(Number(v)) };
  }
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    await _actualizarFilasPorClaveEnLote(SH.horasEquipos, HORAS_EQUIPOS_COLS, 'Equipo', cambios);

    // Poner una hora base significa "recalcula desde aqui", asi que hay que
    // reiniciar tambien el punto desde el que cuenta cada informe.
    //
    // Sin esto la hora base no serviria de nada en el caso mas comun: la
    // primera vez que se abre la app, el sistema siembra la base de cada
    // equipo con sus horas actuales; si despues el usuario pone una hora
    // base ANTERIOR, la generacion toma el mayor de los dos y se queda con
    // la sembrada, de modo que los mantenimientos que quedaron pendientes
    // entre la hora base y hoy nunca se generarian.
    // Una sede que no genera órdenes por horas (Zipaquirá 2) no tiene esos
    // informes: ahí solo se guarda la hora base, sin crear sus pestañas.
    const generaOrdenes = _pmGeneraOrdenesAutomaticas(planMantOperacionActual);
    const reinicios = {};
    Object.entries(cambios).forEach(([equipo, v]) => {
      if (v.HoraBaseInformes !== '') reinicios[equipo] = { UltimaGeneracionHoras: v.HoraBaseInformes };
    });
    if (generaOrdenes && Object.keys(reinicios).length) {
      for (const { hoja, cols } of [
        { hoja: SH.informeTrimestralEstado, cols: INFORME_TRIMESTRAL_ESTADO_COLS },
        { hoja: SH.informeSemestralEstado,  cols: INFORME_SEMESTRAL_ESTADO_COLS },
        { hoja: SH.informeAnualEstado,      cols: INFORME_ANUAL_ESTADO_COLS },
      ]) {
        await asegurarHoja(hoja, cols);
        await _actualizarFilasPorClaveEnLote(hoja, cols, 'Equipo', reinicios);
      }
    }

    await pmRenderHoraBase();
    const m2 = document.getElementById('pmHoraBaseMsg');
    m2.style.color = 'var(--estado-ok-tx)';
    m2.textContent = generaOrdenes
      ? 'Horas base guardadas. Recarga la página para que se generen las órdenes que hayan quedado pendientes.'
      : 'Horas base guardadas.';
  } catch (e) {
    msg.style.color = 'var(--danger)';
    msg.textContent = 'No se pudo guardar: ' + e.message;
  }
}

/** Editor de actividades por frecuencia y tipo de equipo. */
async function pmRenderActividadesInforme(frecuencia, tipo) {
  const cont = document.getElementById('pmActividadesContenido');
  if (!cont) return;
  const selF = document.getElementById('pmActFrecuencia');
  const selT = document.getElementById('pmActTipo');
  frecuencia = frecuencia || (selF && selF.value) || INFORME_FRECUENCIAS[0].key;
  tipo = tipo || (selT && selT.value) || INFORME_TIPOS_EQUIPO[0].tipo;

  // Las actividades solo sirven para las órdenes automáticas; en una sede
  // que no las genera, el editor mostraría equipos de otra sede.
  if (!_pmGeneraOrdenesAutomaticas(planMantOperacionActual)) {
    cont.innerHTML = '<div class="vacio-centrado estrecho">Las actividades de los informes por horas aplican a los equipos de Zipaquirá — todavía no están disponibles para esta sede.</div>';
    return;
  }

  cont.innerHTML = '<div class="texto-tenue">Cargando…</div>';
  let filas = [];
  try {
    await asegurarHoja(SH.informeActividades, INFORME_ACTIVIDADES_COLS);
    filas = await leerHojaGenericaCacheada(SH.informeActividades) || [];
  } catch (e) { cont.innerHTML = `<div class="texto-error">${esc(e.message)}</div>`; return; }

  const propias = filas
    .filter(f => f.Frecuencia === frecuencia && f.TipoEquipo === tipo && (f.Actividad || '').trim())
    .sort((a, b) => Number(a.Orden || 0) - Number(b.Orden || 0))
    .map(f => ({ actividad: f.Actividad || '', descripcion: f.Descripcion || '' }));

  const freqDef = INFORME_FRECUENCIAS.find(f => f.key === frecuencia);
  const porDefecto = (freqDef.defaults()[tipo] || []).map(a => ({ actividad: a.actividad, descripcion: a.descripcion }));
  const usandoDefecto = propias.length === 0;
  const lista = usandoDefecto ? porDefecto : propias;
  const equipos = INFORME_EQUIPOS_POR_TIPO[tipo] || [];
  const marcas = freqDef.marcas();

  cont.innerHTML = `
    <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px">
      <div style="min-width:170px">
        <label for="pmActFrecuencia" class="etiqueta-chica">Frecuencia</label>
        <select id="pmActFrecuencia" class="form-control" data-onchange="pmRenderActividadesInforme(this.value, _valorDe('pmActTipo'))">
          ${INFORME_FRECUENCIAS.map(f => `<option value="${f.key}"${f.key === frecuencia ? ' selected' : ''}>${esc(f.label)}</option>`).join('')}
        </select>
      </div>
      <div style="min-width:210px">
        <label for="pmActTipo" class="etiqueta-chica">Tipo de equipo</label>
        <select id="pmActTipo" class="form-control" data-onchange="pmRenderActividadesInforme(_valorDe('pmActFrecuencia'), this.value)">
          ${INFORME_TIPOS_EQUIPO.map(t => `<option value="${t.tipo}"${t.tipo === tipo ? ' selected' : ''}>${esc(t.nombreTipo)}</option>`).join('')}
        </select>
      </div>
    </div>

    <div style="font-size:12px;color:var(--text2);background:var(--surface2);border-radius:6px;padding:10px 12px;margin-bottom:12px">
      Se aplica a <strong>${equipos.length}</strong> ${equipos.length === 1 ? 'equipo' : 'equipos'}${equipos.length ? ': ' + esc(equipos.join(', ')) : ''}.
      La orden se crea al cumplir ${marcas.primeraHora.toLocaleString('es-CO')} h y luego cada ${marcas.cadaHoras.toLocaleString('es-CO')} h.
      ${usandoDefecto ? '<br><span class="tenue">Ahora mismo usa el checklist por defecto del sistema. Si guardas, quedará esta lista configurada.</span>' : ''}
    </div>

    <div id="pmActLista"></div>
    <div style="display:flex;gap:10px;align-items:center;margin-top:12px;flex-wrap:wrap">
      <button class="btn btn-ghost" data-onclick="pmAgregarActividad()">+ Agregar actividad</button>
      <button class="btn btn-primary" data-onclick="pmGuardarActividades()">Guardar actividades</button>
      ${usandoDefecto ? '' : '<button class="btn btn-ghost" data-onclick="pmRestaurarActividadesPorDefecto()">Volver al checklist por defecto</button>'}
      <span id="pmActMsg" style="font-size:12px"></span>
    </div>`;

  _pmPintarFilasActividad(lista);
  _soloLecturaEditor(cont, { dejar: ['pmActFrecuencia', 'pmActTipo'] });
}

function _pmFilaActividadHtml(a) {
  return `<div class="pm-act-fila" style="display:grid;grid-template-columns:minmax(140px,1fr) minmax(220px,2fr) auto;gap:8px;align-items:start;margin-bottom:8px">
      <input class="form-control pm-act-nombre" placeholder="Actividad" value="${esc(a.actividad || '')}">
      <textarea class="form-control pm-act-desc" rows="2" placeholder="Descripción (opcional)">${esc(a.descripcion || '')}</textarea>
      <button class="btn btn-ghost btn-sm" title="Quitar" data-onclick="_quitarCercano(this, '.pm-act-fila')">✕</button>
    </div>`;
}

function _pmPintarFilasActividad(lista) {
  const cont = document.getElementById('pmActLista');
  if (!cont) return;
  cont.innerHTML = lista.length
    ? lista.map(_pmFilaActividadHtml).join('')
    : '<div style="color:var(--text3);font-size:13px;padding:10px 0">Sin actividades. Agrega al menos una.</div>';
}

function pmAgregarActividad() {
  if (!esAdmin()) return;
  const cont = document.getElementById('pmActLista');
  if (!cont) return;
  if (!cont.querySelector('.pm-act-fila')) cont.innerHTML = '';
  cont.insertAdjacentHTML('beforeend', _pmFilaActividadHtml({}));
}

function pmRestaurarActividadesPorDefecto() {
  if (!esAdmin()) return;
  const frecuencia = document.getElementById('pmActFrecuencia').value;
  const tipo = document.getElementById('pmActTipo').value;
  const def = INFORME_FRECUENCIAS.find(f => f.key === frecuencia).defaults()[tipo] || [];
  _pmPintarFilasActividad(def.map(a => ({ actividad: a.actividad, descripcion: a.descripcion })));
  const msg = document.getElementById('pmActMsg');
  msg.style.color = 'var(--text3)';
  msg.textContent = 'Lista restaurada. Guarda para aplicarla.';
}

async function pmGuardarActividades() {
  if (!esAdmin()) { alert('Solo un administrador puede editar el Plan de Mantenimiento.'); return; }
  const msg = document.getElementById('pmActMsg');
  const frecuencia = document.getElementById('pmActFrecuencia').value;
  const tipo = document.getElementById('pmActTipo').value;

  const lista = [];
  for (const fila of document.querySelectorAll('.pm-act-fila')) {
    const nombre = fila.querySelector('.pm-act-nombre').value.trim();
    const desc = fila.querySelector('.pm-act-desc').value.trim();
    if (!nombre) continue;                       // una fila vacía simplemente no cuenta
    lista.push({ actividad: nombre, descripcion: desc });
  }
  if (!lista.length) {
    msg.style.color = 'var(--danger)';
    msg.textContent = 'Deja al menos una actividad con nombre, o las órdenes saldrían vacías.';
    return;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  const clave = frecuencia + '|' + tipo;
  try {
    const colsHoja = await asegurarHoja(SH.informeActividades, INFORME_ACTIVIDADES_COLS);
    // Se reemplaza el conjunto completo de esa combinación: insertar el
    // nuevo y borrar el viejo es más simple y seguro que casar fila por fila
    // cuando el usuario reordena, agrega y quita en la misma edición. Se
    // inserta PRIMERO: si se borraba primero y el agregado fallaba, esa
    // frecuencia se quedaba sin actividades.
    const viejas = await _filasDondeColumnaEs(SH.informeActividades, 'Clave', clave);
    const filas = lista.map((a, i) => {
      const porColumna = {
        Clave: clave, Frecuencia: frecuencia, TipoEquipo: tipo,
        Orden: String(i + 1), Actividad: a.actividad, Descripcion: a.descripcion,
      };
      return colsHoja.map(c => porColumna[c] ?? '');
    });
    await appendHoja(SH.informeActividades, filas);
    await _borrarFilasHoja(SH.informeActividades, viejas);
    await pmRenderActividadesInforme(frecuencia, tipo);
    const m2 = document.getElementById('pmActMsg');
    m2.style.color = 'var(--estado-ok-tx)';
    m2.textContent = `${lista.length} ${lista.length === 1 ? 'actividad guardada' : 'actividades guardadas'}.`;
  } catch (e) {
    msg.style.color = 'var(--danger)';
    msg.textContent = 'No se pudo guardar: ' + e.message;
  }
}

function pmMostrarSubTab(nombre, { enPortada = false } = {}) {
  const panel = document.getElementById('panel-planmantenimiento');
  // Una pestaña del programa de Zipaquirá en una sede sin él: a Registro
  // (menos la del Programa anual, si la sede tiene el suyo).
  const programaPropio = nombre === 'programa2026' && panel.classList.contains('con-programa-anual');
  if (panel.classList.contains('sin-programa') && !programaPropio && panel.querySelector(`.inv-subtab[data-pmtab="${nombre}"]`)?.classList.contains('pm-programa')) nombre = 'registro';
  panel.querySelectorAll('.inv-subpanel').forEach(p => p.classList.remove('active'));
  panel.querySelectorAll('.inv-subtab').forEach(b => b.classList.remove('active'));
  document.getElementById('pmSub-' + nombre).classList.add('active');
  const tab = panel.querySelector(`.inv-subtab[data-pmtab="${nombre}"]`);
  tab.classList.add('active');
  const lista = _portadaYaCargada('planmantenimiento', nombre, enPortada);
  if (!enPortada) _salirDePortada('planmantenimiento', tab);
  if (lista) return;
  if (nombre === 'registro') pmRenderRegistroHoras();
  if (nombre === 'horas') pmRenderHorasMantenimiento();
  if (nombre === 'programa2026') pmRenderPrograma2026();
  if (nombre === 'informetrimestral') pmRenderInformeTrimestral();
  if (nombre === 'informesemestral') pmRenderInformeSemestral();
  if (nombre === 'informeanual') pmRenderInformeAnual();
  if (nombre === 'configinformes') pmRenderConfigInformes();
}

/** Pinta la tabla-matriz (equipo/actividad × horas) replicando LITERALMENTE
 *  la hoja "Horas_para_mantenimiento" del Excel real del cliente (ver
 *  HORAS_MANTENIMIENTO_REAL_ZIPAQUIRA): mismas categorías, mismos equipos,
 *  misma lista de actividades por categoría, y los mismos puntos de horas
 *  marcados en verde — no se recalculan a partir de una frecuencia, se
 *  copian tal cual. Lo único que sí queda en vivo son las horas actuales y
 *  el % de cada equipo, tomados de la hoja HorasEquipos. */
async function pmRenderHorasMantenimiento() {
  const cont = document.getElementById('pmHorasContenido');
  if (!cont) return;
  cont.innerHTML = '<div class="texto-tenue">Cargando…</div>';

  if (planMantOperacionActual !== 'zipaquira') {
    cont.innerHTML = '<div class="vacio-centrado estrecho">Esta tabla replica el Programa de Mantenimiento real de Zipaquirá — todavía no está disponible para esta sede.</div>';
    return;
  }

  let horasEquipos;
  try {
    horasEquipos = await cargarHorasEquipos();
  } catch (e) {
    cont.innerHTML = `<div class="texto-error">${esc(e.message)}</div>`;
    return;
  }

  function horasDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    if (!fila || fila.HorasActuales === '') return null;
    const n = Number(fila.HorasActuales);
    return isNaN(n) ? null : n;
  }

  // Eje de horas y "vida útil" de referencia, igual que en el Excel real.
  const PASO_HORAS = 2000;
  // 190.000 h es hasta donde llegan las tablas de horas del cliente. Ojo:
  // las marcas verdes del Programa de Mantenimiento real solo están
  // definidas hasta las 120.000 h, así que de ahí en adelante las columnas
  // muestran la frecuencia que les toca pero todavía sin puntos programados.
  const MAX_HORAS = 190000;
  const columnas = [];
  for (let h = PASO_HORAS; h <= MAX_HORAS; h += PASO_HORAS) columnas.push(h);

  // Los colores son los del Excel del cliente y viven en variables CSS
  // (--pm-*), que en modo oscuro pasan a versiones translúcidas.
  const BORDE = '1px solid var(--pm-borde)';
  // Amarillo para las horas de mantenimiento trimestral (2k, 6k, 10k, 14k…):
  // tono fuerte en el encabezado y tono suave en el cuerpo, para que el
  // verde del punto programado siga leyéndose encima.
  const AMARILLO_TRI_TITULO = 'var(--pm-tri-titulo)';
  const AMARILLO_TRI_COLUMNA = 'var(--pm-tri-columna)';
  // Naranja para el semestral: un escalón más intenso que el amarillo del
  // trimestral, para que se lea como una frecuencia mayor y no como otra
  // categoría suelta.
  const NARANJA_SEM_TITULO = 'var(--pm-sem-titulo)';
  const NARANJA_SEM_COLUMNA = 'var(--pm-sem-columna)';
  // Rojo para el anual, cerrando la escala amarillo → naranja → rojo. Se
  // eligió un tono rosado y no un naranja oscuro para que no se confunda
  // con el semestral; de todos modos las dos nunca quedan en columnas
  // vecinas (entre cada semestral y cada anual siempre hay una trimestral).
  const ROJO_ANU_TITULO = 'var(--pm-anu-titulo)';
  const ROJO_ANU_COLUMNA = 'var(--pm-anu-columna)';
  const VERDE_PUNTO = 'var(--pm-verde)';

  // Las tres frecuencias son excluyentes entre sí, así que basta con elegir
  // la primera que aplique.
  function estiloFrecuencia(h) {
    if (esHoraTrimestral(h)) return { titulo: AMARILLO_TRI_TITULO, columna: AMARILLO_TRI_COLUMNA, texto: 'var(--pm-tri-texto)', etiqueta: 'trimestral' };
    if (esHoraSemestral(h))  return { titulo: NARANJA_SEM_TITULO,  columna: NARANJA_SEM_COLUMNA,  texto: 'var(--pm-sem-texto)', etiqueta: 'semestral' };
    if (esHoraAnual(h))      return { titulo: ROJO_ANU_TITULO,     columna: ROJO_ANU_COLUMNA,     texto: 'var(--pm-anu-texto)', etiqueta: 'anual' };
    return null;
  }

  const thCols = columnas.map(h => {
    const f = estiloFrecuencia(h);
    return `<th style="text-align:center;min-width:56px;padding:6px 4px;font-size:11px;color:${f ? f.texto : 'var(--text3)'};font-weight:${f ? '700' : '600'};white-space:nowrap;border:${BORDE};background:${f ? f.titulo : 'transparent'}"${f ? ` title="${h.toLocaleString('es-CO')} h — mantenimiento ${f.etiqueta}"` : ''}>${(h / 1000)}k</th>`;
  }).join('');

  let filas = '';
  HORAS_MANTENIMIENTO_REAL_ZIPAQUIRA.forEach(block => {
    filas += `<tr><td colspan="${columnas.length + 1}" style="font-size:11px;font-weight:700;color:var(--text3);padding:14px 10px 4px;background:var(--surface);border:${BORDE}">${esc(block.categoria)}</td></tr>`;

    block.equipos.forEach(equipo => {
      const horasActuales = horasDe(equipo);
      const pct = horasActuales === null ? null : Math.round((horasActuales / MAX_HORAS) * 100);
      // Barra proporcional a las horas acumuladas, alineada con el eje de
      // horas de la derecha (igual que en el Excel del cliente): la celda de
      // la barra abarca exactamente las mismas columnas que el eje, así que
      // un ancho de X% cae justo sobre la marca de X% del eje.
      const anchoBarra = horasActuales === null ? 0 : Math.max(0, Math.min(100, (horasActuales / MAX_HORAS) * 100));
      filas += `<tr class="fila-cab">
        <td style="padding:6px 10px;white-space:nowrap;position:sticky;left:0;background:var(--surface2);border:${BORDE}"><strong style="font-size:13px">${esc(equipo)}</strong> <span class="nota-tenue">— ${horasActuales === null ? 'sin horas registradas' : horasActuales.toLocaleString('es-CO') + ' h'}${pct === null ? '' : ' (' + pct + '%)'}</span></td>
        <td colspan="${columnas.length}" style="padding:0;border:${BORDE}" title="${esc(equipo)}: ${horasActuales === null ? 'sin horas registradas' : horasActuales.toLocaleString('es-CO') + ' h de ' + MAX_HORAS.toLocaleString('es-CO')}">
          <div style="position:relative;height:16px">
            <div style="position:absolute;top:0;bottom:0;left:0;width:${anchoBarra}%;background:var(--pm-barra);${anchoBarra > 0 ? 'border-right:1px solid var(--pm-barra-borde);' : ''}"></div>
          </div>
        </td>
      </tr>`;
    });

    block.actividades.forEach(act => {
      const marcas = new Set(act.marcas);
      const celdas = columnas.map(h => {
        const f = estiloFrecuencia(h);
        const fondo = marcas.has(h) ? VERDE_PUNTO : (f ? f.columna : 'transparent');
        return `<td style="background:${fondo};border:${BORDE}" title="${h.toLocaleString('es-CO')} h${f ? ' — mantenimiento ' + f.etiqueta : ''}"></td>`;
      }).join('');
      filas += `<tr>
        <td style="padding:6px 12px;font-size:12px;color:var(--text2);white-space:nowrap;position:sticky;left:0;background:var(--surface);border:${BORDE}">${esc(act.nombre)}</td>
        ${celdas}
      </tr>`;
    });
  });

  cont.innerHTML = `
    <div style="display:flex;gap:16px;align-items:center;margin-bottom:10px;font-size:11px;color:var(--text2)">
      <span><span style="display:inline-block;width:10px;height:10px;background:${VERDE_PUNTO};border-radius:2px;margin-right:4px;vertical-align:middle"></span>Punto de mantenimiento programado</span>
      <span><span style="display:inline-block;width:10px;height:10px;background:${AMARILLO_TRI_TITULO};border-radius:2px;margin-right:4px;vertical-align:middle"></span>Horas de mantenimiento trimestral</span>
      <span><span style="display:inline-block;width:10px;height:10px;background:${NARANJA_SEM_TITULO};border-radius:2px;margin-right:4px;vertical-align:middle"></span>Horas de mantenimiento semestral</span>
      <span><span style="display:inline-block;width:10px;height:10px;background:${ROJO_ANU_TITULO};border-radius:2px;margin-right:4px;vertical-align:middle"></span>Horas de mantenimiento anual</span>
    </div>
    <div style="overflow-x:auto;border:1px solid var(--border);border-radius:8px">
      <table style="border-collapse:collapse;width:auto;font-size:12px">
        <thead><tr><th style="text-align:left;padding:8px 12px;font-size:12px;color:var(--text3);white-space:nowrap;min-width:260px;position:sticky;left:0;background:var(--surface);border:${BORDE}">Equipo / Actividad</th>${thCols}</tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>`;
}

/** Pinta la réplica completa de la hoja "Programa 2026" del cliente de la
 *  sede (ver PROGRAMAS_MANTENIMIENTO_POR_SEDE): categoría → equipo → cada
 *  actividad con su responsable (si el Excel lo trae), documento/registro,
 *  frecuencia (tal como está escrita) y los meses en que está programada. */
async function pmRenderPrograma2026(hoy = new Date()) {
  const cont = document.getElementById('pmPrograma2026Contenido');
  if (!cont) return;
  cont.innerHTML = '<div class="texto-tenue">Cargando…</div>';
  const sede = planMantOperacionActual;
  const programa = _pmProgramaVigente(hoy, sede);
  if (!programa) {
    cont.innerHTML = '<div class="vacio-centrado estrecho">Esta sede todavía no tiene cargado su Programa de Mantenimiento.</div>';
    return;
  }
  document.querySelectorAll('.pm-programa-anio').forEach(el => { el.textContent = programa.anio; });
  const conResponsable = programa.actividades.some(a => a.responsable);
  // "CA1 — Hanwha 900 HP" si la lista de equipos de la sede trae el modelo.
  const modeloDe = {};
  Object.values(EQUIPOS_POR_SEDE[sede] || {}).flat().forEach(i => { if (Array.isArray(i) && i[1]) modeloDe[i[0]] = i[1]; });

  let horasEquipos;
  try {
    horasEquipos = await cargarHorasEquipos();
  } catch (e) {
    cont.innerHTML = `<div class="texto-error">${esc(e.message)}</div>`;
    return;
  }

  function horasDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    if (!fila || fila.HorasActuales === '') return null;
    const n = Number(fila.HorasActuales);
    return isNaN(n) ? null : n;
  }

  const MESES = ['ENE', 'FEB', 'MAR', 'ABR', 'MAY', 'JUN', 'JUL', 'AGO', 'SEP', 'OCT', 'NOV', 'DIC'];
  const BORDE = '1px solid var(--pm-borde)';
  const COLS_TOTALES = (conResponsable ? 4 : 3) + MESES.length;

  // Agrupa el listado plano por categoría → equipo, preservando el orden
  // en que aparecen en el Excel.
  const categorias = [];
  const mapaCategorias = new Map();
  programa.actividades.forEach(a => {
    if (!mapaCategorias.has(a.categoria)) {
      const cat = { nombre: a.categoria, equipos: [], mapaEquipos: new Map() };
      mapaCategorias.set(a.categoria, cat);
      categorias.push(cat);
    }
    const cat = mapaCategorias.get(a.categoria);
    if (!cat.mapaEquipos.has(a.equipo)) {
      const eq = { equipo: a.equipo, actividades: [] };
      cat.mapaEquipos.set(a.equipo, eq);
      cat.equipos.push(eq);
    }
    cat.mapaEquipos.get(a.equipo).actividades.push(a);
  });

  const thMeses = MESES.map(m => `<th style="text-align:center;min-width:44px;padding:6px 4px;font-size:11px;color:var(--text3);font-weight:600;border:${BORDE}">${m}</th>`).join('');

  let filas = '';
  categorias.forEach(cat => {
    filas += `<tr><td colspan="${COLS_TOTALES}" style="font-size:11px;font-weight:700;color:var(--text3);padding:14px 10px 4px;background:var(--surface);border:${BORDE}">${esc(cat.nombre)}</td></tr>`;

    cat.equipos.forEach(eq => {
      const horasActuales = horasDe(eq.equipo);
      filas += `<tr class="fila-cab">
        <td colspan="${COLS_TOTALES}" style="padding:6px 10px;border:${BORDE}"><strong style="font-size:13px">${esc(eq.equipo)}</strong>${modeloDe[eq.equipo] ? ` <span style="font-size:12px;color:var(--text2)">— ${esc(modeloDe[eq.equipo])}</span>` : ''}${horasActuales === null ? '' : ` <span class="nota-tenue">— ${horasActuales.toLocaleString('es-CO')} h</span>`}</td>
      </tr>`;

      eq.actividades.forEach(a => {
        const marcasMes = new Set(a.meses);
        const celdasMes = MESES.map(m => `<td style="background:${marcasMes.has(m) ? 'var(--pm-verde)' : 'transparent'};border:${BORDE}"></td>`).join('');
        filas += `<tr>
          <td style="padding:6px 10px;font-size:12px;color:var(--text2);border:${BORDE}">${esc(a.actividad)}</td>
          ${conResponsable ? `<td style="padding:6px 10px;font-size:11px;color:var(--text3);border:${BORDE}">${esc(a.responsable)}</td>` : ''}
          <td style="padding:6px 10px;font-size:11px;color:var(--text3);border:${BORDE}">${esc(a.documento)}</td>
          <td style="padding:6px 10px;font-size:11px;color:var(--text2);white-space:nowrap;border:${BORDE}">${esc(a.frecuencia)}</td>
          ${celdasMes}
        </tr>`;
      });
    });
  });

  // Pasado el año del programa sin que se haya cargado el nuevo, se sigue
  // viendo el último, pero diciendo de qué año es.
  const avisoAnio = programa.esDelAnio ? '' : `<div class="pm-aviso-anio">Todavía no está cargado el Programa de Mantenimiento ${programa.anioActual}: se muestra el de ${programa.anio}. Para cargarlo hace falta el Excel del programa ${programa.anioActual} del cliente.</div>`;
  cont.innerHTML = `${avisoAnio}
    <div style="display:flex;gap:16px;align-items:center;margin-bottom:10px;font-size:11px;color:var(--text2)">
      <span><span style="display:inline-block;width:10px;height:10px;background:var(--pm-verde);border-radius:2px;margin-right:4px;vertical-align:middle"></span>Mes programado</span>
    </div>
    <div style="overflow-x:auto;border:1px solid var(--border);border-radius:8px">
      <table style="border-collapse:collapse;width:auto;font-size:12px">
        <thead><tr>
          <th style="text-align:left;padding:8px 10px;font-size:11px;color:var(--text3);white-space:nowrap;min-width:240px;border:${BORDE}">Actividad</th>
          ${conResponsable ? `<th style="text-align:left;padding:8px 10px;font-size:11px;color:var(--text3);white-space:nowrap;min-width:200px;border:${BORDE}">Responsable</th>` : ''}
          <th style="text-align:left;padding:8px 10px;font-size:11px;color:var(--text3);white-space:nowrap;min-width:180px;border:${BORDE}">Documento / Registro</th>
          <th style="text-align:left;padding:8px 10px;font-size:11px;color:var(--text3);white-space:nowrap;min-width:120px;border:${BORDE}">Frecuencia</th>
          ${thMeses}
        </tr></thead>
        <tbody>${filas}</tbody>
      </table>
    </div>`;
}

// Tipo de equipo seleccionado actualmente en el filtro desplegable de cada
// informe periódico — se recuerda mientras la app sigue abierta.
let _pmInformeTipoSel = { trimestral: 'compresores', semestral: 'compresores', anual: 'compresores' };

function pmCambiarTipoInforme(informeId, tipo) {
  _pmInformeTipoSel[informeId] = tipo;
  if (informeId === 'trimestral') pmRenderInformeTrimestral();
  else if (informeId === 'semestral') pmRenderInformeSemestral();
  else if (informeId === 'anual') pmRenderInformeAnual();
}

/** Pinta el checklist de un informe periódico "por horas" y, para cada
 *  equipo del tipo seleccionado en el filtro, cuántas horas faltan para el
 *  próximo múltiplo — en vivo desde HorasEquipos y la hoja de estado del
 *  informe, las mismas que usa _verificarInformePeriodicoYGenerar() para
 *  generar la orden automática. Usado por pmRenderInformeTrimestral(),
 *  pmRenderInformeSemestral() y pmRenderInformeAnual(). */
async function _pmRenderInformePeriodico(contId, informeId, { nombreCorto, frecuencia, actividadesPorTipo, marcas, hojaEstado, colsEstado }) {
  const cont = document.getElementById(contId);
  if (!cont) return;
  cont.innerHTML = '<div class="texto-tenue">Cargando…</div>';

  if (planMantOperacionActual !== 'zipaquira') {
    cont.innerHTML = `<div class="vacio-centrado estrecho">El ${nombreCorto} aplica a los equipos de Zipaquirá — todavía no está disponible para esta sede.</div>`;
    return;
  }

  let horasEquipos, estado;
  try {
    horasEquipos = await cargarHorasEquipos();
    await asegurarHoja(hojaEstado, colsEstado);
    estado = await leerHojaGenericaCacheada(hojaEstado);
  } catch (e) {
    cont.innerHTML = `<div class="texto-error">${esc(e.message)}</div>`;
    return;
  }

  // Los equipos sin fuente real de horas (Secadores/Dry Coolers/Tornillo,
  // por ahora) se muestran en 0 en vez de "sin datos" — ver nota en
  // INFORME_TIPOS_EQUIPO.
  function horasDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    const n = fila ? Number(fila.HorasActuales) : 0;
    return isNaN(n) ? 0 : n;
  }
  // La hora base que definió el usuario en Configuración: igual que en la
  // revisión automática, las marcas hasta ella no generan orden.
  function horaBaseDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    const n = fila ? Number(fila.HoraBaseInformes) : 0;
    return isFinite(n) && n > 0 ? n : 0;
  }
  // Las órdenes automáticas que ya existen ("trimestral|CA2|8000").
  const yaGeneradas = new Set((allOrdenes || []).map(o => o && o.OrigenInforme).filter(Boolean));

  const tipoSel = _pmInformeTipoSel[informeId] || 'compresores';
  // Se muestran las actividades configuradas por el usuario (o las de por
  // defecto si no configuro ninguna): tiene que ser la misma lista que
  // terminara escrita en la orden, o la pantalla mostraria un checklist y
  // la orden traeria otro.
  const actividades = (await _resolverActividadesInforme(frecuencia, actividadesPorTipo))[tipoSel] || [];
  const equiposDelTipo = INFORME_EQUIPOS_POR_TIPO[tipoSel];

  const filasEquipos = equiposDelTipo.map(equipo => {
    const horasActuales = horasDe(equipo);
    const filaEstado = estado.find(f => f.Equipo === equipo);
    const baseGuardada = filaEstado && filaEstado.UltimaGeneracionHoras !== '' ? Number(filaEstado.UltimaGeneracionHoras) : 0;
    // Una base pegada por encima de las horas reales (horómetro tecleado de
    // más y corregido luego) haría anunciar la próxima orden en un número
    // lejano — se sanea a la última marca real cumplida. Mismo criterio que
    // usa la generación automática, para que pantalla y orden coincidan.
    let baseHoras = _baseMantenimientoSaneada(baseGuardada, horasActuales, marcas);
    // Y al revés: un equipo sin sembrar (base vacía) o con una base tan vieja
    // que quedaría a más de un ciclo de atraso hacía anunciar la próxima orden
    // en la PRIMERA marca (ej. CA2 en 21.426 h mostraba "8.000 h · ¡Toca ya!").
    // No se puede estar más de un ciclo atrasado si el mantenimiento se venía
    // haciendo, así que se asume al día hasta la última marca cumplida —
    // igual que la siembra del generador y que muestran los demás equipos.
    const marcaCumplida = _ultimaMarcaCumplida(horasActuales, marcas);
    if (marcaCumplida !== null && baseHoras < marcaCumplida - marcas.cadaHoras) baseHoras = marcaCumplida;
    // Una marca que ya tiene su orden no vuelve a tocar, aunque el estado se
    // haya quedado atrás (por ejemplo, por una hora base guardada después):
    // la revisión automática tampoco crea otra y adelanta el estado.
    if (marcaCumplida !== null && yaGeneradas.has(informeId + '|' + equipo + '|' + marcaCumplida)) baseHoras = Math.max(baseHoras, marcaCumplida);
    // La proxima orden cae en la siguiente marca DE ESTA frecuencia despues
    // de la base y de la hora base. Tiene que coincidir con lo que decide la
    // generacion automatica: si aqui se sumara un intervalo fijo, o se
    // ignorara la hora base, la pantalla anunciaria una meta distinta de la
    // que realmente dispara la orden (y un "¡Toca ya!" que nunca se quita).
    const proximo = _proximaMarca(Math.max(baseHoras, horaBaseDe(equipo)), marcas);
    const vencido = horasActuales >= proximo;
    const restante = Math.max(0, proximo - horasActuales);
    return `<tr>
      <td><strong>${esc(equipo)}</strong></td>
      <td>${horasActuales.toLocaleString('es-CO')} h</td>
      <td>${proximo.toLocaleString('es-CO')} h</td>
      <td><span class="badge" style="background:${vencido ? 'var(--estado-peligro-bg)' : 'var(--estado-ok-bg)'};color:${vencido ? 'var(--estado-peligro-tx)' : 'var(--estado-ok-tx)'}">${vencido ? '¡Toca ya!' : `faltan ${restante.toLocaleString('es-CO')} h`}</span></td>
    </tr>`;
  }).join('');

  const opcionesTipo = INFORME_TIPOS_EQUIPO.map(t => `<option value="${t.tipo}" ${t.tipo === tipoSel ? 'selected' : ''}>${esc(t.nombreTipo)}</option>`).join('');

  cont.innerHTML = `
    <div style="margin-bottom:14px;display:flex;align-items:center;gap:10px;flex-wrap:wrap">
      <label for="pmTipo-${esc(informeId)}" style="font-size:12px;color:var(--text3);font-weight:600">Tipo de equipo:</label>
      <select id="pmTipo-${esc(informeId)}" data-onchange="pmCambiarTipoInforme(${_jsArg(informeId)}, this.value)" style="min-width:0;max-width:100%;padding:5px 10px;border-radius:6px;border:1px solid var(--border);font-size:13px">
        ${opcionesTipo}
      </select>
      ${tipoSel !== 'compresores' ? '<span class="nota-tenue">Checklist provisional (copia del de Compresores) — horas en 0 hasta tener una fuente de datos real.</span>' : ''}
    </div>
    <div style="margin-bottom:18px">
      <div class="rotulo-tenue">Checklist — al cumplir ${marcas.primeraHora.toLocaleString('es-CO')} h y luego cada ${marcas.cadaHoras.toLocaleString('es-CO')} h</div>
      <table class="ie-table"><thead><tr><th>Actividad</th><th>Descripción</th></tr></thead><tbody>
        ${actividades.map(a => `<tr><td><strong>${esc(a.actividad)}</strong></td><td>${esc(a.descripcion)}</td></tr>`).join('')}
      </tbody></table>
    </div>
    <div>
      <div class="rotulo-tenue">Progreso por equipo</div>
      <table class="ie-table"><thead><tr><th>Equipo</th><th>Horas actuales</th><th>Próxima orden a las</th><th>Estado</th></tr></thead><tbody>
        ${filasEquipos}
      </tbody></table>
    </div>`;
}

function pmRenderInformeTrimestral() {
  return _pmRenderInformePeriodico('pmInformeTrimestralContenido', 'trimestral', {
    nombreCorto: 'Informe Cada Trimestral',
    frecuencia: 'trimestral',
    actividadesPorTipo: INFORME_TRIMESTRAL_ACTIVIDADES_POR_TIPO,
    marcas: INFORME_MARCAS.trimestral,
    hojaEstado: SH.informeTrimestralEstado,
    colsEstado: INFORME_TRIMESTRAL_ESTADO_COLS,
  });
}

function pmRenderInformeSemestral() {
  return _pmRenderInformePeriodico('pmInformeSemestralContenido', 'semestral', {
    nombreCorto: 'Informe Cada Semestral',
    frecuencia: 'semestral',
    actividadesPorTipo: INFORME_SEMESTRAL_ACTIVIDADES_POR_TIPO,
    marcas: INFORME_MARCAS.semestral,
    hojaEstado: SH.informeSemestralEstado,
    colsEstado: INFORME_SEMESTRAL_ESTADO_COLS,
  });
}

function pmRenderInformeAnual() {
  return _pmRenderInformePeriodico('pmInformeAnualContenido', 'anual', {
    nombreCorto: 'Informe Cada Anual',
    frecuencia: 'anual',
    actividadesPorTipo: INFORME_ANUAL_ACTIVIDADES_POR_TIPO,
    marcas: INFORME_MARCAS.anual,
    hojaEstado: SH.informeAnualEstado,
    colsEstado: INFORME_ANUAL_ESTADO_COLS,
  });
}

// ── Sub-navegación del inventario (Dashboard / Nuevo Producto / Movimientos / Stock / Reportes) ──
function invMostrarSubTab(nombre, { enPortada = false } = {}) {
  // Antes esto buscaba en TODA la página, no solo en Inventario. Como las
  // sub-pestañas de Plan de Mantenimiento, Cronograma, Variables y
  // Encargados usan las mismas clases, abrir una pestaña del inventario
  // apagaba de paso la pestaña activa de esos otros paneles, y al volver a
  // ellos aparecían en blanco. Todos los demás paneles ya buscaban dentro
  // del suyo; este se había quedado sin acotar.
  const panel = document.getElementById('panel-inventario');
  if (!panel) return;
  panel.querySelectorAll('.inv-subpanel').forEach(p => p.classList.remove('active'));
  panel.querySelectorAll('.inv-subtab').forEach(b => b.classList.remove('active'));
  const sub = document.getElementById('invSub-' + nombre);
  const tab = panel.querySelector(`.inv-subtab[data-invtab="${nombre}"]`);
  if (!sub || !tab) return;
  sub.classList.add('active');
  tab.classList.add('active');
  const lista = _portadaYaCargada('inventario', nombre, enPortada);
  if (!enPortada) _salirDePortada('inventario', tab);
  if (lista) return;
  if (nombre === 'dashboard') invCargarDashboard();
  if (nombre === 'stock')     invCargarStock();
  if (nombre === 'proveedores') invCargarProveedores();
  if (nombre === 'lotes')     invCargarListaLotes();
  if (nombre === 'producto')  invPoblarProveedores();
  if (nombre === 'reportes')  invPoblarCodigosReporte();
  if (nombre === 'servicios') { invCargarServicios(); invPoblarProveedores(); }
}

/** Lee de la hoja de ÓRDENES de la sede (distinta a la de inventario) los
 *  repuestos/insumos de las órdenes que todavía NO están cerradas, y los
 *  agrupa por producto. Son cantidades "comprometidas": ya se prometieron en
 *  una orden pero aún no se descontaron del stock — el descuento ocurre al
 *  cerrar la orden (ver descontarInventarioPorCierreOrden). */
const _comprometidosPantalla = {}; // sede -> { ms, promesa } (mismo criterio que _stockPantalla)

/** Lee tres hojas enteras de otra hoja de cálculo: antes se hacía en cada
 *  carga del Dashboard de inventario. Ahora se reutiliza 30 s. */
function obtenerRepuestosComprometidos(sede) {
  const c = _comprometidosPantalla[sede];
  if (c && Date.now() - c.ms < STOCK_PANTALLA_MS) return c.promesa;
  const promesa = _leerRepuestosComprometidos(sede);
  _comprometidosPantalla[sede] = { ms: Date.now(), promesa };
  promesa.catch(() => { if (_comprometidosPantalla[sede]?.promesa === promesa) delete _comprometidosPantalla[sede]; });
  return promesa;
}

async function _leerRepuestosComprometidos(sede) {
  const spreadsheetId = OPERACIONES[sede]?.spreadsheetId;
  if (!spreadsheetId) return [];

  const base = SHEETS_API + '/v4/spreadsheets/' + spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken };

  async function leer(hoja) {
    const r = await fetch(base + '/values/' + encodeURIComponent(hoja + '!A:ZZ'), { headers: hdrs });
    if (r.status === 400) return []; // la pestaña todavía no existe en esta sede
    if (r.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado — cierra sesión y vuelve a entrar'); }
    if (!r.ok) throw new Error('No se pudo leer ' + hoja + ' (HTTP ' + r.status + ')');
    const d = await r.json();
    if (!d.values || d.values.length < 2) return [];
    const cols = d.values[0];
    return d.values.slice(1).map(row => _filaComoObjeto(cols, row));
  }

  const [ordenes, repuestos, insumos] = await Promise.all([
    leer(SH.ordenes), leer(SH.repuestos), leer(SH.insumos),
  ]);

  // Órdenes "abiertas" = todo lo que no quedó cerrado/rechazado.
  const ESTADOS_CERRADOS = ['Cerrada', 'Realizada', 'Rechazada'];
  const abiertas = new Map();
  ordenes.forEach(o => {
    if (o.NumeroOrden && !ESTADOS_CERRADOS.includes(o.Estado)) abiertas.set(o.NumeroOrden, o);
  });
  if (!abiertas.size) return [];

  const porProducto = new Map();
  [...repuestos, ...insumos].forEach(it => {
    const orden = abiertas.get(it.NumeroOrden);
    if (!orden) return;
    const cantidad = Number(it.Cantidad) || 0;
    if (cantidad <= 0) return;
    const nombre = (it.Nombre || '').trim();
    const codigo = (it.Codigo || '').trim();
    if (!nombre && !codigo) return;

    const clave = (codigo || nombre).toLowerCase();
    let acc = porProducto.get(clave);
    if (!acc) { acc = { codigo, nombre, cantidad: 0, ordenes: [] }; porProducto.set(clave, acc); }
    acc.cantidad += cantidad;
    if (!acc.ordenes.includes(it.NumeroOrden)) acc.ordenes.push(it.NumeroOrden);
    if (!acc.nombre && nombre) acc.nombre = nombre;
    if (!acc.codigo && codigo) acc.codigo = codigo;
  });

  return [...porProducto.values()].sort((a, b) => b.cantidad - a.cantidad);
}

/** Cruza los comprometidos con el stock actual para mostrar cuánto quedaría
 *  disponible si se cerraran todas las órdenes abiertas. */
function invRenderComprometidos(comprometidos, stock) {
  const cont = document.getElementById('invComprometidos');
  if (!cont) return;
  if (!comprometidos.length) {
    cont.innerHTML = '<div class="texto-tenue">No hay repuestos ni insumos comprometidos en órdenes abiertas.</div>';
    return;
  }

  const porCodigo = new Map(), porNombre = new Map();
  (stock || []).forEach(p => {
    if (p.codigo) porCodigo.set(String(p.codigo).trim().toLowerCase(), p);
    if (p.nombre) porNombre.set(String(p.nombre).trim().toLowerCase(), p);
  });

  const filas = comprometidos.map(c => {
    const prod = (c.codigo && porCodigo.get(c.codigo.toLowerCase()))
              || (c.nombre && porNombre.get(c.nombre.toLowerCase()))
              || null;
    const disponible = prod ? prod.cantidad : null;
    const restante = disponible === null ? null : disponible - c.cantidad;
    const alerta = restante !== null && restante < 0;
    const estado = disponible === null
      ? '<span class="inv-badge neutro">No está en inventario</span>'
      : alerta
        ? `<span class="inv-badge peligro">Faltarían ${Math.abs(restante)}</span>`
        : `<span class="inv-badge ok">Alcanza (quedarían ${restante})</span>`;
    return `<tr>
      <td><strong>${esc(c.codigo || '—')}</strong></td>
      <td>${esc(c.nombre || '—')}</td>
      <td><strong>${c.cantidad}</strong></td>
      <td>${disponible === null ? '—' : disponible}</td>
      <td>${estado}</td>
      <td class="nota-tenue">${esc(c.ordenes.join(', '))}</td>
    </tr>`;
  }).join('');

  cont.innerHTML = `<table class="inv-table"><thead><tr>
      <th>Código Siesa</th><th>Nombre</th><th>Comprometido</th><th>Stock actual</th><th>Estado</th><th>Órdenes</th>
    </tr></thead><tbody>${filas}</tbody></table>`;
}

/** Cuántos productos se acabaron y cuántos están por debajo del mínimo. */
function _invResumenStock(stock) {
  return {
    sinStock: stock.filter(p => p.cantidad <= 0).length,
    bajo: stock.filter(p => p.cantidad > 0 && p.cantidad <= p.stockMin && p.stockMin > 0).length,
  };
}

/** Lo que dice el recuadro grande de la portada de Inventario. El stock se
 *  comparte con el resumen que carga debajo: es la misma lectura. */
async function _invPintarPortada() {
  const sede = inventarioOperacionActual;
  const datos = document.querySelector('#panel-inventario .portada-hero-datos');
  if (!datos || !sede) return;
  const poner = (titulo, linea) => {
    datos.innerHTML = String(html`<span class="portada-hero-titulo">${titulo}</span><span class="portada-hero-linea">${linea}</span>`);
  };
  if (datos.dataset.sede !== sede) { datos.dataset.sede = sede; poner('Resumen del inventario', 'Revisando las existencias…'); }
  try {
    const stock = await _stockInventarioParaPantalla(sede);
    if (sede !== inventarioOperacionActual) return;
    const { sinStock, bajo } = _invResumenStock(stock);
    const productos = n => n.toLocaleString('es-CO') + (n === 1 ? ' producto' : ' productos');
    poner(productos(stock.length), !stock.length ? 'Todavía no hay productos registrados'
      : sinStock || bajo ? [sinStock && `${sinStock} sin stock`, bajo && `${bajo} con stock bajo`].filter(Boolean).join(' · ') : 'Todos con existencias');
  } catch (_) {
    // El motivo ya lo muestra el resumen de abajo: aquí basta con no dejar "Revisando…".
    if (sede === inventarioOperacionActual) { delete datos.dataset.sede; poner('Resumen del inventario', 'No se pudieron leer las existencias'); }
  }
}

/** Al fallar la lectura, los cuadros que no se alcanzaron a llenar lo dicen
 *  en vez de quedarse en "Cargando…". El motivo va arriba, en el aviso. */
function _invCuadrosSinDatos() {
  ['invActividadReciente', 'invDestinoChart', 'invEquiposChart', 'invAlertas', 'invComprometidos'].forEach(id => {
    const el = document.getElementById(id);
    if (el && /^Cargando/.test(el.textContent.trim())) el.innerHTML = '<div class="texto-cargando ajustado">No se pudo cargar</div>';
  });
}

async function invCargarDashboard() {
  const msg = document.getElementById('invMsg');
  try {
    const stock = await _stockInventarioParaPantalla(inventarioOperacionActual);

    const { sinStock, bajo } = _invResumenStock(stock);
    document.getElementById('invKpiTotal').textContent    = stock.length;
    document.getElementById('invKpiSinStock').textContent = sinStock;
    document.getElementById('invKpiBajo').textContent     = bajo;
    // Rojo y ámbar solo cuando hay alguno (auditoría E1)
    document.getElementById('invKpiSinStock').closest('.kpi-lateral')?.classList.toggle('kpi-peligro', sinStock > 0);
    document.getElementById('invKpiBajo').closest('.kpi-lateral')?.classList.toggle('kpi-alerta', bajo > 0);

    const valorRep = stock.filter(p => p.tipo === 'Repuestos').reduce((s,p) => s + p.valorTotal, 0);
    const valorIns = stock.filter(p => p.tipo === 'Insumos').reduce((s,p) => s + p.valorTotal, 0);
    document.getElementById('invKpiValorRep').textContent = fmtCOP(valorRep);
    document.getElementById('invKpiValorIns').textContent = fmtCOP(valorIns);

    const alertas = stock.filter(p => p.cantidad <= 0 || (p.cantidad <= p.stockMin && p.stockMin > 0));
    const cont = document.getElementById('invAlertas');
    if (!alertas.length) {
      cont.innerHTML = '<div style="color:var(--estado-ok-tx);font-size:13px;display:flex;align-items:center;gap:6px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> No hay productos con alertas de stock</div>';
    } else {
      cont.innerHTML = `<table class="inv-table"><thead><tr><th>Código Siesa</th><th>Nombre</th><th>Stock</th><th>Mínimo</th><th>Estado</th></tr></thead><tbody>` +
        alertas.map(p => `<tr><td><strong>${esc(p.codigo)}</strong></td><td>${esc(p.nombre)}</td><td>${p.cantidad}</td><td>${p.stockMin}</td>
          <td><span class="inv-badge ${p.cantidad <= 0 ? 'peligro' : 'alerta'}">${p.cantidad <= 0 ? 'Sin stock' : 'Stock bajo'}</span></td></tr>`).join('') +
        `</tbody></table>`;
    }

    // ── Actividad reciente + Destino de repuestos + Consumo por equipo ──
    // (últimos 3 meses, para no traer todo el historial completo cada vez)
    const desde = new Date(); desde.setMonth(desde.getMonth() - 3);
    const historial = await obtenerHistorialInventarioDirecto(inventarioOperacionActual, {
      fechaDesde: _isoLocal(desde),
      fechaHasta: _isoLocal(new Date()),
    });
    invRenderActividadReciente(historial);
    invRenderDestinoChart(historial);
    invRenderEquiposChart(historial);

    // Repuestos comprometidos en órdenes abiertas — se lee de la hoja de
    // Órdenes de la sede (otra hoja de cálculo), así que va aparte y no
    // bloquea el resto del dashboard si falla.
    const contComp = document.getElementById('invComprometidos');
    try {
      const comprometidos = await obtenerRepuestosComprometidos(inventarioOperacionActual);
      invRenderComprometidos(comprometidos, stock);
    } catch (e) {
      if (contComp) contComp.innerHTML = `<div class="texto-error">No se pudieron cargar los comprometidos: ${esc(e.message)}</div>`;
    }

    msg.textContent = '';
  } catch (e) {
    _invCuadrosSinDatos();
    msg.innerHTML = `<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}`;
  }
}

function invRenderActividadReciente(historial) {
  const cont = document.getElementById('invActividadReciente');
  if (!cont) return;
  if (!historial.length) { cont.innerHTML = '<div class="texto-cargando ajustado">No hay movimientos recientes</div>'; return; }
  const recientes = historial.slice(0, 10);
  const tipoClase = { INGRESO: 'ok', SALIDA: 'peligro', AJUSTE_POSITIVO: 'info', AJUSTE_NEGATIVO: 'alerta' };
  const tipoLabel = { INGRESO:'Ingreso', SALIDA:'Salida', AJUSTE_POSITIVO:'Aj+', AJUSTE_NEGATIVO:'Aj−' };
  cont.innerHTML = `<table class="inv-table"><thead><tr><th>Fecha</th><th>Código Siesa</th><th>Producto</th><th>Tipo</th><th>Cant.</th><th>Destino</th><th>Responsable</th></tr></thead><tbody>` +
    recientes.map(m => {
      return `<tr><td class="nota-tenue">${esc(m.fecha)}</td><td><strong>${esc(m.codigo)}</strong></td>
        <td>${esc(m.producto)}</td>
        <td><span class="inv-badge ${tipoClase[m.tipo] || 'neutro'}">${tipoLabel[m.tipo] || esc(m.tipo)}</span></td>
        <td><strong>${m.cantidad}</strong></td><td>${esc(m.equipo)||'—'}${m.tipoDocumento === INV_DOC_HOJA_VIDA ? ' <span class="inv-badge info">Hoja de Vida</span>' : ''}</td><td>${esc(m.responsable)||'—'}</td></tr>`;
    }).join('') + `</tbody></table>`;
}

function invRenderDestinoChart(historial) {
  const cont = document.getElementById('invDestinoChart');
  if (!cont) return;
  const conteo = {};
  historial.filter(m => m.tipo === 'SALIDA' || m.tipo === 'AJUSTE_NEGATIVO').forEach(m => {
    const eq = m.equipo || '—';
    conteo[eq] = (conteo[eq] || 0) + m.cantidad;
  });
  const orden = Object.entries(conteo).sort((a,b) => b[1]-a[1]).slice(0, 8);
  if (!orden.length) { cont.innerHTML = '<div style="color:var(--text3);font-size:12px;text-align:center;padding:20px">Sin salidas registradas en este período</div>'; return; }
  const max = orden[0][1];
  const colores = ['#001848','#02457A','#015C8C','#018ABE','#4BAAD1','#97CADB','#BFDDE7','#D6EBEE'];
  cont.innerHTML = orden.map(([eq,cant],i) => {
    const pct = Math.round((cant/max)*100);
    const color = colores[i % colores.length];
    return `<div style="margin-bottom:10px">
      <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:3px">
        <span style="font-weight:600;max-width:150px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(eq)}">${esc(eq)}</span>
        <span style="font-weight:700;color:${color}">${cant}</span>
      </div>
      <div style="background:var(--surface2);border-radius:6px;height:8px;overflow:hidden">
        <div style="width:${pct}%;height:100%;background:${color};border-radius:6px"></div>
      </div>
    </div>`;
  }).join('');
}

function invRenderEquiposChart(historial) {
  const cont = document.getElementById('invEquiposChart');
  if (!cont) return;
  const conteo = {};
  historial.filter(m => m.tipo === 'SALIDA' || m.tipo === 'AJUSTE_NEGATIVO').forEach(m => {
    const eq = m.equipo || 'Sin equipo';
    conteo[eq] = (conteo[eq] || 0) + 1;
  });
  const orden = Object.entries(conteo).sort((a,b) => b[1]-a[1]).slice(0, 6);
  if (!orden.length) { cont.innerHTML = '<div style="color:var(--text3);font-size:12px;text-align:center;padding:20px">Sin datos</div>'; return; }
  const total = orden.reduce((s,[,v]) => s+v, 0);
  const colores = ['#001848','#02457A','#015C8C','#018ABE','#4BAAD1','#97CADB'];
  cont.innerHTML = `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px">` + orden.map(([eq,cnt],i) => {
    const pct = Math.round((cnt/total)*100);
    const color = colores[i % colores.length];
    return `<div style="display:flex;align-items:center;gap:10px">
      <div style="width:38px;height:38px;background:${color}18;border-radius:8px;display:flex;align-items:center;justify-content:center;flex-shrink:0">
        <span style="font-size:11px;font-weight:800;color:${color}">${pct}%</span>
      </div>
      <div style="min-width:0">
        <div style="font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap" title="${esc(eq)}">${esc(eq)}</div>
        <div class="nota-tenue">${cnt} movimiento${cnt!==1?'s':''}</div>
      </div>
    </div>`;
  }).join('') + `</div>`;
}

let _proveedoresCache = null;

/** Llena el desplegable de "Proveedor" en Nuevo Producto con los
 *  proveedores ya registrados en la sección de Proveedores. */
/** Puebla el desplegable de proveedores en "Nuevo Producto" y en "Nuevo
 *  Servicio" — ambos leen la MISMA lista de proveedores ya registrados en
 *  la pestaña "Proveedores", así que comparten el mismo caché. */
async function invPoblarProveedores() {
  const selectores = ['invp_proveedor', 'invs_proveedor'].map(id => document.getElementById(id)).filter(Boolean);
  if (!selectores.length) return;
  try {
    if (_proveedoresCache === null) {
      const spreadsheetId = _invSpreadsheetId(inventarioOperacionActual);
      await _invAsegurarHoja(spreadsheetId, 'Proveedores', INV_PROVEEDORES_COLS);
      const filas = await _invGet(spreadsheetId, 'Proveedores!A2:A100000');
      _proveedoresCache = filas.filter(r => r[0]).map(r => r[0]);
    }
    selectores.forEach(sel => {
      const actual = sel.value;
      if (!_proveedoresCache.length) {
        sel.innerHTML = '<option value="">Aún no hay proveedores — regístralos en la pestaña "Proveedores"</option>';
        return;
      }
      sel.innerHTML = '<option value="">Selecciona un proveedor...</option>' +
        _proveedoresCache.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');
      if (_proveedoresCache.includes(actual)) sel.value = actual;
    });
  } catch (e) {
    selectores.forEach(sel => sel.innerHTML = '<option value="">No se pudo cargar la lista de proveedores</option>');
  }
}

async function invRegistrarProducto() {
  const msg = document.getElementById('invMsg');
  const proveedor = document.getElementById('invp_proveedor').value;
  if (!proveedor) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> El proveedor es obligatorio — debes saber quién suministra este producto.'; return; }

  const producto = {
    codigo: document.getElementById('invp_codigo').value.trim(),
    nombre: document.getElementById('invp_nombre').value.trim(),
    unidad: document.getElementById('invp_unidad').value.trim() || 'Unidades',
    stockMin: document.getElementById('invp_stockmin').value,
    ubicacion: document.getElementById('invp_ubicacion').value.trim(),
    proveedor,
    tipo: document.getElementById('invp_tipo').value,
  };
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    await registrarProductoInventarioDirecto(inventarioOperacionActual, producto);
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Producto registrado correctamente.';
    ['invp_codigo','invp_nombre','invp_stockmin','invp_ubicacion'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('invp_unidad').value = 'Unidades';
    document.getElementById('invp_proveedor').value = '';
    _invalidarStockPantalla(); // para que el autocompletado vea el producto nuevo
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  }
}

async function invRegistrarServicio() {
  if (!esAdmin()) { alert('Solo un administrador puede registrar servicios.'); return; }
  const msg = document.getElementById('invsMsg');
  const servicio = {
    codigo: document.getElementById('invs_codigo').value.trim(),
    nombre: document.getElementById('invs_nombre').value.trim(),
    descripcion: document.getElementById('invs_descripcion').value.trim(),
    precioUnitario: document.getElementById('invs_precio').value,
    fecha: document.getElementById('invs_fecha').value,
    proveedor: document.getElementById('invs_proveedor').value,
  };
  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando…';
  try {
    await registrarServicioInventarioDirecto(inventarioOperacionActual, servicio);
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Servicio registrado correctamente.';
    ['invs_codigo','invs_nombre','invs_descripcion','invs_precio'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('invs_proveedor').value = '';
    document.getElementById('invs_fecha').value = _isoLocal(new Date());
    _serviciosInventarioCache = null; // invalida el caché del autocompletado, para que vea el servicio nuevo
    invCargarServicios();
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  }
}

let _invServiciosCacheTabla = [];

async function invCargarServicios() {
  const cont = document.getElementById('invServiciosTabla');
  cont.innerHTML = '<div class="texto-cargando">Cargando…</div>';
  try {
    const servicios = await obtenerServiciosInventarioDirecto(inventarioOperacionActual);
    _invServiciosCacheTabla = servicios;
    invFiltrarServicios();
  } catch (e) {
    cont.innerHTML = `<div class="error-carga"><svg class="nav-icon sin-encoger" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}</div>`;
  }
}

function invFiltrarServicios() {
  const texto = (document.getElementById('invsBuscar').value || '').toLowerCase().trim();
  let lista = _invServiciosCacheTabla.slice();
  if (texto) lista = lista.filter(s => (s.codigo||'').toLowerCase().includes(texto) || (s.nombre||'').toLowerCase().includes(texto));
  invRenderTablaServicios(lista);
}

function invRenderTablaServicios(servicios) {
  const cont = document.getElementById('invServiciosTabla');
  if (!servicios.length) { cont.innerHTML = '<div class="texto-cargando">No hay servicios que coincidan con el filtro</div>'; return; }
  cont.innerHTML = `<table class="inv-table"><thead><tr><th>Código</th><th>Nombre</th><th>Descripción</th><th>Precio actual</th><th>Fecha</th><th>Proveedor</th></tr></thead><tbody>` +
    servicios.map(s => `<tr><td><strong>${esc(s.codigo)}</strong></td><td>${esc(s.nombre)}</td><td>${esc(s.descripcion)||'—'}</td><td class="sin-salto">${fmtCOP(s.precioUnitario)}</td><td>${esc(s.fecha)||'—'}</td><td>${esc(s.proveedor)||'—'}</td></tr>`).join('') +
    `</tbody></table>`;
}

/** Llena el desplegable de "Equipo Destino" en Movimientos con la lista real
 *  de equipos de la sede activa — la MISMA lista que usa Órdenes de Trabajo
 *  (EQUIPOS_POR_SEDE), para que los nombres coincidan exactamente entre los
 *  dos sistemas y no se partan las gráficas de consumo por equipo. Además
 *  se agrega un grupo "Sedes" al final, para cuando una Salida no es un
 *  consumo en un equipo sino un envío de repuestos/insumos a otra sede. */
function invPoblarEquipos() {
  const sel = document.getElementById('invm_equipo');
  if (!sel) return;
  const grupos = _gruposEquiposParaOrden(inventarioOperacionActual);
  const gruposConSedes = { ...grupos, Sedes: ['SEDE ANTIOQUIA', 'SEDE PERÚ', 'SEDE MÉXICO', 'SEDE SOACHA'] };
  sel.innerHTML = '<option value="">Seleccionar equipo...</option>' + _renderOptionsGrupo(gruposConSedes);
}

function invHandleTipoChange() {
  const tipo = document.getElementById('invm_tipo').value;
  const esSalida = tipo === 'SALIDA';
  document.getElementById('invm_grupoEquipo').style.display = esSalida ? 'flex' : 'none';
  document.getElementById('invm_equipoMarca').style.display = esSalida ? 'inline' : 'none';
  document.getElementById('invm_grupoHojaVida').style.display = esSalida ? 'flex' : 'none';
  if (!esSalida) document.getElementById('invm_hojaVida').checked = false;
  // Si se cambia el tipo lejos de "Salida", el equipo destino deja de tener
  // sentido — hay que limpiarlo, no solo ocultarlo. Si no, alguien que
  // primero elige Salida + un equipo y después cambia de opinión a Ingreso
  // termina guardando ese equipo "pegado" a un ingreso, y ese movimiento
  // nunca aparece en Destino de Repuestos / Consumo por Equipo (que solo
  // cuentan Salidas) aunque sí tenga un equipo guardado.
  if (!esSalida) document.getElementById('invm_equipo').value = '';

  const esEntrada = tipo === 'INGRESO' || tipo === 'AJUSTE_POSITIVO';
  document.getElementById('invm_grupoPrecio').style.display = esEntrada ? 'flex' : 'none';
  document.getElementById('invm_precioMarca').style.display = esEntrada ? 'inline' : 'none';
  document.getElementById('invm_grupoDocTipo').style.display = esEntrada ? 'flex' : 'none';
  if (!esEntrada) document.getElementById('invm_grupoDocNumero').style.display = 'none';
}

/** Revela el campo de "Número / Referencia" solo cuando se elige un tipo
 *  de documento — si dice "Sin documento", no hace falta pedir nada más. */
function invHandleTipoDocumentoChange() {
  const tieneDocumento = document.getElementById('invm_tipoDocumento').value !== '';
  document.getElementById('invm_grupoDocNumero').style.display = tieneDocumento ? 'flex' : 'none';
  if (!tieneDocumento) document.getElementById('invm_numeroDocumento').value = '';
}

/* Registrar un movimiento son unos nueve viajes a Sheets (validar el
   producto, tomar el candado, leer toda la hoja de Movimientos para saber
   el stock, escribir la fila, soltar el candado) — en datos móviles, entre
   3 y 6 segundos con el botón activo y solo un "Guardando…" chiquito de
   aviso. Es natural volver a tocarlo creyendo que no registró, y ahí se
   guardaban DOS movimientos: el candado impide que dos escrituras se
   corrompan entre ellas, pero no que la misma persona mande la misma dos
   veces — las pone en fila y las dos quedan. Pasó en producción: un
   ingreso de 1 unidad quedó como 2. */
let _invGuardandoMovimiento = false;

async function invRegistrarMovimiento() {
  const msg = document.getElementById('invMsg');
  if (_invGuardandoMovimiento) return;
  const tipo = document.getElementById('invm_tipo').value;
  const equipo = document.getElementById('invm_equipo').value.trim();
  const responsable = document.getElementById('invm_responsable').value.trim();
  const esEntrada = tipo === 'INGRESO' || tipo === 'AJUSTE_POSITIVO';
  const precio = document.getElementById('invm_precio').value;
  const tipoDocumento = esEntrada ? document.getElementById('invm_tipoDocumento').value : '';
  const numeroDocumento = document.getElementById('invm_numeroDocumento').value.trim();
  const aHojaDeVida = tipo === 'SALIDA' && document.getElementById('invm_hojaVida').checked;

  if (tipo === 'SALIDA' && !equipo) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> Para una salida, el equipo destino es obligatorio.'; return; }
  if (aHojaDeVida && /^SEDE /.test(equipo)) { msg.style.color = 'var(--danger)'; msg.textContent = 'Un envío a otra sede no va a una Hoja de Vida: elige el equipo donde se cambió la pieza, o quita la casilla.'; return; }
  if (!responsable) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> El responsable es obligatorio.'; return; }
  if (esEntrada && !precio) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> Para un ingreso, el precio unitario es obligatorio.'; return; }
  if (tipoDocumento && !numeroDocumento) { msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> Escribe el número o referencia del documento elegido.'; return; }

  // A partir de aquí el botón queda bloqueado hasta que termine, salga
  // bien o mal. Sin esto, un segundo toque durante la espera registraba el
  // movimiento por duplicado.
  _invGuardandoMovimiento = true;
  const btnGuardar = document.getElementById('invmBtnGuardar');
  const btnGuardarHtml = btnGuardar ? btnGuardar.innerHTML : '';
  if (btnGuardar) { btnGuardar.disabled = true; btnGuardar.innerHTML = 'Guardando…'; }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando… no toques el botón otra vez.';
  try {
    await registrarMovimientoInventarioDirecto(inventarioOperacionActual, {
      codigo: document.getElementById('invm_codigo').value.trim(),
      fecha:  document.getElementById('invm_fecha').value,
      tipo,
      cantidad: document.getElementById('invm_cantidad').value,
      precioUnitario: esEntrada ? precio : '',
      tipoDocumento, numeroDocumento: tipoDocumento ? numeroDocumento : '',
      // Un equipo destino solo tiene sentido en una Salida (consumo real de
      // repuesto) — se descarta para cualquier otro tipo aunque el campo
      // (oculto) traiga un valor pegado de una selección anterior, para que
      // nunca se guarde un Ingreso/Ajuste con un equipo que después haga
      // ver el movimiento como "consumo" a medias en el dashboard.
      responsable, equipo: tipo === 'SALIDA' ? equipo : '',
      observaciones: document.getElementById('invm_obs').value.trim(),
      hojaDeVida: aHojaDeVida,
    });
    msg.style.color = 'var(--estado-ok-tx)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> '
      + (aHojaDeVida ? 'Salida registrada. Quedó en la Hoja de Vida de ' + esc(_equipoSinEmpresa(equipo)) + '.' : 'Movimiento registrado correctamente.');
    document.getElementById('invm_hojaVida').checked = false;
    ['invm_codigo','invm_cantidad','invm_precio','invm_responsable','invm_equipo','invm_obs','invm_numeroDocumento'].forEach(id => document.getElementById(id).value = '');
    document.getElementById('invm_tipoDocumento').value = '';
    document.getElementById('invm_grupoDocNumero').style.display = 'none';
    document.getElementById('invm_fecha').value = _isoLocal(new Date());
    _invalidarStockPantalla();
    // Refresca el Dashboard en segundo plano — si ya estaba abierto en otra
    // pestaña del navegador o si el usuario vuelve a él sin recargar toda
    // la app, no debe quedarse mostrando el stock de antes de este
    // movimiento recién guardado.
    invCargarDashboard().catch(() => {});
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.innerHTML = '<svg class="nav-icon icono-13" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line></svg> ' + esc(e.message);
  } finally {
    // Se libera siempre: si falló, el operario tiene que poder reintentar.
    _invGuardandoMovimiento = false;
    if (btnGuardar) { btnGuardar.disabled = false; btnGuardar.innerHTML = btnGuardarHtml; }
  }
}

let _invStockCacheTabla = [];

async function invCargarStock() {
  const cont = document.getElementById('invStockTabla');
  cont.innerHTML = '<div class="texto-cargando">Cargando…</div>';
  try {
    const stock = await _stockInventarioParaPantalla(inventarioOperacionActual);
    _invStockCacheTabla = stock;
    invFiltrarStock();
  } catch (e) {
    cont.innerHTML = `<div class="error-carga"><svg class="nav-icon sin-encoger" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> ${esc(e.message)}</div>`;
  }
}

/** Aplica los filtros (búsqueda, tipo) sobre el stock ya cargado en
 *  caché — no vuelve a pedirle nada a Google Sheets, solo filtra en el
 *  navegador para que sea instantáneo mientras se escribe. */
function invFiltrarStock() {
  const texto = (document.getElementById('invStockBuscar').value || '').toLowerCase().trim();
  const tipo  = document.getElementById('invStockFiltroTipo').value;

  let lista = _invStockCacheTabla.slice();
  if (texto) lista = lista.filter(p => (p.codigo||'').toLowerCase().includes(texto) || (p.nombre||'').toLowerCase().includes(texto));
  if (tipo === '__sinclasificar') lista = lista.filter(p => !p.tipo);
  else if (tipo) lista = lista.filter(p => p.tipo === tipo);

  invRenderTablaStock(lista);
}

function invRenderTablaStock(stock) {
  const cont = document.getElementById('invStockTabla');
  if (!stock.length) { cont.innerHTML = '<div class="texto-cargando">No hay productos que coincidan con el filtro</div>'; return; }
  cont.innerHTML = `<table class="inv-table"><thead><tr><th>Código Siesa</th><th>Nombre</th><th>Tipo</th><th>Unidad</th><th>Ubicación</th><th>Proveedor</th><th>Stock Mín.</th><th>Stock Actual</th><th>Precio Unit.</th><th>Valor Total</th><th>Estado</th></tr></thead><tbody>` +
    stock.map(p => {
      let estado = 'Normal', clase = 'ok';
      if (p.cantidad <= 0) { estado = 'Sin stock'; clase = 'peligro'; }
      else if (p.cantidad <= p.stockMin && p.stockMin > 0) { estado = 'Stock bajo'; clase = 'alerta'; }
      const numLotes = (p.lotes || []).length;
      const notaLotes = numLotes > 1 ? ` <span title="Este producto tiene ${numLotes} lotes con precios distintos — se muestra el del lote más antiguo" style="cursor:help;color:var(--text3);font-size:11px;display:inline-flex;align-items:center;gap:2px">(${numLotes} lotes <svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:11px;height:11px"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line></svg>)</span>` : '';
      return `<tr><td><strong>${esc(p.codigo)}</strong></td><td>${esc(p.nombre)}</td><td>${esc(p.tipo)||'—'}</td><td>${esc(p.unidad)}</td><td>${esc(p.ubicacion)||'—'}</td><td>${esc(p.proveedor)||'—'}</td>
        <td>${p.stockMin}</td><td><strong>${p.cantidad}</strong></td><td><span class="sin-salto">${fmtCOP(p.precioUnitario)}</span>${notaLotes}</td><td><strong class="sin-salto">${fmtCOP(p.valorTotal)}</strong></td>
        <td><span class="inv-badge ${clase}">${estado}</span></td></tr>`;
    }).join('') + `</tbody></table>`;
}
