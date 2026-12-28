// Reportes técnicos (motor común y cada reporte).
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   CUMPLIMIENTO DE CADA FORMULARIO DE REPORTE TÉCNICO
   (Compresores, Secadores, Drycoolers, Decorado,
   Emergencia, Presión Drycooler) — mismo estilo que
   el Dashboard de cumplimiento por turno: "cumplido"
   apenas se guarda un reporte (no requiere ninguna
   marca aparte), "no cumplido" si para esa fecha
   (+hora, en los formularios que la tienen) no hay
   ningún reporte guardado todavía.
══════════════════════════════════════════════ */
// Mapa de las 6 franjas horarias fijas de los reportes técnicos a su
// hora 24h equivalente, para poder omitir franjas que todavía no han
// llegado hoy (igual criterio que el Dashboard de turnos).
const HORA_REPORTE_A_24H = {
  '6:00 a.m.': '06:00', '10:00 a.m.': '10:00', '2:00 p.m.': '14:00',
  '6:00 p.m.': '18:00', '10:00 p.m.': '22:00', '2:00 a.m.': '02:00',
};

function _sumarDiasIso(iso, dias) {
  const d = new Date(iso + 'T12:00:00');
  d.setDate(d.getDate() + dias);
  return _isoLocal(d);
}
/** El lunes de la semana de esa fecha ("2026-12-23" → "2026-12-21"). */
function _lunesDe(iso) { return _sumarDiasIso(iso, -((new Date(iso + 'T12:00:00').getDay() + 6) % 7)); }
/** El día en que toca un reporte semanal: el lunes o, con dia, tantos días
 *  después (6: el domingo). { nombre, plural, aviso: lo que cabe en el recuadro
 *  de la portada, de(lunes): la fecha de esa semana }. */
function _diaSemanal(semanal) {
  const n = semanal.dia || 0, nombre = Object.values(DIAS_SEMANA_LABEL)[n].toLowerCase();
  return { nombre, plural: nombre.replace(/o$/, 'os'), aviso: (n ? 'Este ' : 'Toca el ') + nombre, de: lunes => _sumarDiasIso(lunes, n) };
}

/** Para ver quién hizo un reporte basta tocar a la altura de su punto: con el
 *  dedo no se atina a un círculo de tres píxeles. */
const _TOQUE_CUMPLIMIENTO = { mode: 'index', intersect: false };

/** Gráfica compacta de cumplimiento para un formulario de reporte técnico
 *  — recibe las filas YA cargadas (allReportesXxx, filtradas sin
 *  "Eliminada") para no repetir la lectura de la hoja. Si `horas` es un
 *  array, cada día se abre en sus franjas horarias fijas (como el
 *  Dashboard de turnos); si es null, es un formulario sin hora (un solo
 *  punto por día, como Presión Drycooler). Se llama al final de cada
 *  inicializarReporteXxx(), que a su vez se vuelve a llamar automáticamente
 *  después de cada guardado exitoso — así el punto de "hoy" pasa a
 *  cumplido apenas se da clic en "Guardar Reporte", sin ninguna marca
 *  aparte.
 *
 *  semanal ({ desde, dia }): un reporte que se hace una vez por semana, los
 *  lunes (las vibraciones) o los domingos (la termografía). Cada punto es una
 *  semana, con la fecha de su día, y cuenta el reporte hecho cualquier día de
 *  ella. No se cobran las semanas anteriores a `desde` (el reporte no
 *  existía) ni la de ahora mientras no pase su día, que todavía está a
 *  tiempo. Con `equipos`, cuentan todos esos, y no solo los del rango; se
 *  nombran con su `unidad`. */
function _renderCumplimientoReporteTecnico(filas, horas, resumenId, canvasId, chartVar, desde, hasta, colEquipo, semanal) {
  const canvas = document.getElementById(canvasId);
  const resumenEl = document.getElementById(resumenId);
  if (!canvas) return;
  if (window[chartVar]) { window[chartVar].destroy(); window[chartVar] = null; }
  const conGrafica = _avisoSinGrafica(canvas);
  if (semanal) desde = _lunesDe(desde);
  const puntoDe = f => semanal ? _lunesDe(f.Fecha) : f.Fecha;
  const [equipoUno, equipoVarios] = semanal?.unidad || ['equipo', 'equipos'];

  // Una hoja puede cubrir varios equipos (p. ej. Compresores tiene 3 de Alta
  // y 4 de Baja), así que la franja no es "sí/no": se mide QUÉ PROPORCIÓN de
  // los equipos se reportó. El denominador son los equipos que aparecen al
  // menos una vez en el rango elegido — así un equipo fuera de servicio
  // durante todo el periodo no castiga el indicador, pero sí se nota cuando
  // un equipo activo se deja de reportar en algunas franjas.
  const dentroRango = (filas || []).filter(f => f.Fecha && puntoDe(f) >= desde && puntoDe(f) <= hasta);
  const equiposDelRango = semanal?.equipos || (colEquipo
    ? [...new Set(dentroRango.map(f => (f[colEquipo] || '').trim()).filter(Boolean))]
    : []);
  const totalEquipos = equiposDelRango.length || 1;

  // clave de franja -> conjunto de equipos distintos reportados en ella,
  // y quién hizo esos reportes (para mostrarlo al pasar por el punto).
  const porFranja = new Map();
  const personasPorFranja = new Map();
  // El técnico que tomó los datos es el del formulario; si escogió "Otras",
  // el nombre quedó escrito a mano en TecnicoOtro. Si por lo que sea no hay
  // técnico, queda quien tenía la sesión abierta al guardar.
  const quienReporto = f => ((f.Tecnico === 'Otras' ? f.TecnicoOtro : f.Tecnico) || f.RegistradoPor || '').trim();
  dentroRango.forEach(f => {
    const k = horas ? (f.Fecha + '|' + f.Hora) : puntoDe(f);
    if (!porFranja.has(k)) porFranja.set(k, new Set());
    porFranja.get(k).add(colEquipo ? (f[colEquipo] || '').trim() : '1');
    const quien = quienReporto(f);
    if (quien) {
      if (!personasPorFranja.has(k)) personasPorFranja.set(k, new Set());
      personasPorFranja.get(k).add(semanal ? `${quien} (${fmtFecha(f.Fecha).slice(0, 5)})` : quien);
    }
  });
  const reportadosEn = k => (porFranja.get(k) ? porFranja.get(k).size : 0);
  const personasEn = k => [...(personasPorFranja.get(k) || [])];

  const ahora = new Date();
  const hoyIso = _isoLocal(ahora);
  const horaAhora = String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');

  // Mismo rango "Desde/Hasta" que la gráfica de turnos, con el mismo tope
  // de 45 días para no armar una gráfica descontrolada por accidente.
  // Las franjas se recorren en ORDEN CRONOLOGICO, no en el de la lista.
  // La lista empieza en 6 a.m. porque asi arranca el turno y deja
  // "2:00 a.m." de ultima; en una grafica de tiempo eso pone la lectura de
  // la madrugada DESPUES de la de las 10 p.m. del mismo dia, como si fuera
  // la mas reciente. Por eso a las 10 de la mañana la ultima marca visible
  // del dia era la de las 2 a.m. y parecia que el sistema exigia un
  // reporte que todavia no tocaba, cuando en realidad ya habia pasado.
  const horasCronologicas = (horas || []).slice()
    .sort((a, b) => (HORA_REPORTE_A_24H[a] || '').localeCompare(HORA_REPORTE_A_24H[b] || ''));

  const fechas = [];
  const cursor = new Date(desde + 'T12:00:00');
  const fin = new Date(hasta + 'T12:00:00');
  const tope = semanal ? 106 : 45; // en semanas, dos años
  while (cursor <= fin && fechas.length < tope) { fechas.push(_isoLocal(cursor)); cursor.setDate(cursor.getDate() + (semanal ? 7 : 1)); }

  const labels = [], valores = [], colores = [], detalles = [], responsables = [];
  let sumaReportados = 0, total = 0;
  // Verde solo si están todos; ámbar si falta alguno; rojo si no hubo ninguno.
  const colorDe = n => n === 0 ? '#b91c1c' : (n >= totalEquipos ? '#15803d' : '#a15c00');
  const agregar = (etiqueta, clave) => {
    const n = Math.min(reportadosEn(clave), totalEquipos);
    labels.push(etiqueta);
    valores.push(Math.round((n / totalEquipos) * 100));
    colores.push(colorDe(n));
    detalles.push(n);
    responsables.push(personasEn(clave));
    total++; sumaReportados += n;
  };
  fechas.forEach(fecha => {
    if (fecha > hoyIso) return;
    if (semanal && reportadosEn(fecha) < (semanal.equipos ? totalEquipos : 1) && (fecha < semanal.desde || _diaSemanal(semanal).de(fecha) >= hoyIso)) return;
    if (horas) {
      horasCronologicas.forEach(hora => {
        if (fecha === hoyIso && (HORA_REPORTE_A_24H[hora] || '00:00') > horaAhora) return;
        agregar(hora.replace(':00 ', '') + ' · ' + fmtFecha(fecha).slice(0, 5), fecha + '|' + hora);
      });
    } else {
      agregar(fmtFecha(semanal ? _diaSemanal(semanal).de(fecha) : fecha).slice(0, 5), fecha);
    }
  });

  if (semanal) canvas.parentElement.hidden = !valores.length;
  if (!valores.length) {
    const dia = semanal && _diaSemanal(semanal), primera = dia && dia.de(semanal.desde);
    const texto = !semanal ? 'Todavía no hay franjas para mostrar.'
      : hoyIso <= primera ? `Todavía no hay ${dentroRango.length ? 'una semana completa' : 'mediciones'}. La primera toca el ${dia.nombre} ${fmtFecha(primera)}.` : 'No hay semanas para mostrar en estas fechas.';
    if (resumenEl) resumenEl.innerHTML = `<div style="color:var(--text3);font-size:12px">${esc(texto)}</div>`;
    return;
  }

  if (conGrafica) window[chartVar] = new Chart(canvas.getContext('2d'), {
    type: 'line',
    data: { labels, datasets: [{
      label: 'Equipos reportados', data: valores,
      borderColor: '#15803d', backgroundColor: 'rgba(21,128,61,.15)',
      fill: true, tension: 0, borderWidth: 2,
      pointRadius: 3, pointHoverRadius: 5,
      pointBackgroundColor: colores, pointBorderColor: '#fff', pointBorderWidth: 1,
    }] },
    options: {
      responsive: true, maintainAspectRatio: false, interaction: _TOQUE_CUMPLIMIENTO,
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: ctx => {
          const n = detalles[ctx.dataIndex];
          const resumen = !colEquipo
            ? ' ' + (n ? '✓ Reporte guardado' : '✗ Sin reporte')
            : (n === 0 ? (semanal?.unidad ? ' ✗ Sin reportes' : ' ✗ Ningún equipo reportado')
                       : ` ${n >= totalEquipos ? '✓ ' : ''}${n} de ${totalEquipos} ${equipoVarios} (${ctx.raw}%)`);
          // Debajo del resumen, quién hizo esos reportes: uno por renglón,
          // que seguidos no caben en el celular y el globo los corta. Hasta
          // siete, los que alcanzan en el alto de la gráfica.
          const quienes = responsables[ctx.dataIndex] || [];
          if (!quienes.length) return resumen;
          const visibles = quienes.length > 7 ? quienes.slice(0, 6) : quienes;
          const resto = quienes.length - visibles.length;
          return [resumen, quienes.length === 1 ? ' Lo hizo:' : ' Lo hicieron:', ...visibles.map(q => ' • ' + q), ...(resto ? [` y ${resto} más`] : [])];
        } } },
      },
      scales: {
        y: { min: 0, max: 105, ticks: { stepSize: 25, callback: v => v + '%' } },
        x: { ticks: { maxRotation: 90, minRotation: 90, autoSkip: false, font: { size: 9 } } },
      },
    },
  });

  if (resumenEl) {
    const posibles = total * totalEquipos;
    const pct = posibles ? Math.round((sumaReportados / posibles) * 100) : 0;
    const color = pct >= 80 ? 'var(--estado-ok-tx)' : (pct >= 50 ? 'var(--estado-alerta-tx)' : 'var(--estado-peligro-tx)');
    const detalle = colEquipo
      ? ` <span style="color:var(--text3);font-weight:400">(${sumaReportados} de ${posibles} reportes · ${totalEquipos} ${totalEquipos === 1 ? equipoUno : equipoVarios} × ${total} ${semanal ? 'semana' : horas ? 'franja' : 'día'}${total === 1 ? '' : 's'})</span>`
      : ` <span style="color:var(--text3);font-weight:400">(${sumaReportados}/${total})</span>`;
    resumenEl.innerHTML = `<span style="font-size:12px;font-weight:600">Cumplimiento: <b style="color:${color}">${pct}%</b>${detalle}</span>`
      + _htmlAvisoRangoRecortado(semanal ? _avisoRangoRecortado(fechas, _lunesDe(hasta), tope, 'semanas') : _avisoRangoRecortado(fechas, hasta, tope));
  }
}

/* ══════════════════════════════════════════════
   REPORTE DE COMPRESORES — solo Zipaquirá.
   Formulario técnico completo (34 mediciones) por
   compresor y hora, calcado del formulario
   "Seguimiento compresores" ya usado en la operación.
══════════════════════════════════════════════ */
let allReportesCompresores = [];

/** Arma el HTML de los campos de medición, agrupados igual que el
 *  formulario original — misma estructura que _htmlCamposEquiposEntregaTurno.
 *  `campos` es REPORTE_COMPRESORES_CAMPOS (Alta) o REPORTE_COMPRESORES_CAMPOS_BAJA,
 *  según el compresor elegido — ver _actualizarCamposMedicionesCompresor.
 *  prefijo: el de los ids del formulario (las lecturas por formato de Perú
 *  usan el de su pestaña). Un campo de texto largo va en un recuadro. */
function _htmlCamposReporteCompresor(existente, campos, prefijo = 'rc') {
  const grupos = [];
  campos.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  // Los formatos armados en la app traen además: una ayuda para el técnico,
  // variables que solo salen según otra (mostrarSi) y cálculos que se llenan
  // solos (ver _formularioDinamico en formatos-equipos.js).
  // Un grupo de muchos puntos de lo mismo (la termografía) va en casillas
  // chicas, varias por renglón: cada una dice solo lo suyo (compacto).
  return grupos.map(g => g.campos.every(c => c.compacto) ? _htmlGrupoCompacto(g, prefijo, existente) : `
    <div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px" data-grupo-campos>
      <div class="titulo-grupo">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
        ${g.campos.map(c => `<div class="field"${c.texto === true ? ' style="grid-column:1/-1"' : ''} data-campo-col="${esc(c.col || c.id)}">
          <label for="${prefijo}_${c.id}">${esc(c.label)}${c.requerido ? ' *' : ''}</label>
          ${c.calculado
            ? `<input id="${prefijo}_${c.id}" class="campo-calculado" readonly tabindex="-1" placeholder="Se calcula solo" value="${esc(existente?.[c.col] || '')}">`
            : c.opciones
              ? `<select id="${prefijo}_${c.id}">${_esOpciones(c.opciones, existente?.[c.col])}</select>`
              : c.texto === true
                ? `<textarea id="${prefijo}_${c.id}" rows="2" placeholder="Opcional">${esc(existente?.[c.col] || '')}</textarea>`
                : _htmlInputMedicion(prefijo + '_' + c.id, c, existente?.[c.col] || '')}
          ${c.ayuda ? `<div class="campo-ayuda">${esc(c.ayuda)}</div>` : ''}
          ${c.hint ? `<div style="font-size:11px;color:var(--text3);margin-top:2px">${esc(c.hint)}</div>` : ''}
        </div>`).join('')}
      </div>
    </div>`).join('');
}

/** Las casillas chicas de un grupo: "CA1" con Arrancador, Entrada de cables…
 *  El lector de pantalla oye también el grupo. */
function _htmlGrupoCompacto(g, prefijo, existente) {
  return `
    <div class="grupo-compacto" data-grupo-campos>
      <div class="titulo-grupo">${esc(g.nombre)}</div>
      <div class="campos-compactos">
        ${g.campos.map(c => `<div class="field" data-campo-col="${esc(c.col)}">
          <label for="${prefijo}_${c.id}"><span class="solo-lector">${esc(g.nombre)}: </span>${esc(c.compacto)}</label>
          ${_htmlInputMedicion(prefijo + '_' + c.id, { ...c, label: (/\[([^\]]+)\]$/.exec(c.label) || [])[1] || c.compacto }, existente?.[c.col] || '')}
          ${c.hint ? `<div class="campo-ayuda">${esc(c.hint)}</div>` : ''}
        </div>`).join('')}
      </div>
    </div>`;
}

/* ── El signo menos en el celular ──
   Las mediciones abren el teclado numérico (más rápido para digitar), pero
   el del iPhone no trae el signo menos: la PDT del filtro (de -10 a -5) no
   se podía escribir (diciembre de 2026). Las variables que pueden ser
   negativas llevan al lado un botón +/− que le cambia el signo a lo
   escrito; con el campo vacío deja el "-" puesto para seguir digitando. */

/** ¿La variable puede ser negativa? Si su rango normal baja de cero, si se
 *  marcó así (negativo: true) o si es un punto de rocío, un vacío o la PDT. */
function _admiteNegativo(c) {
  if (c.negativo !== undefined) return !!c.negativo;
  const rango = _variablesParsearRango(c.hint);
  if (rango && rango.min !== undefined && rango.min < 0) return true;
  return /roc[ií]o|vac[ií]o|\bPDT\b/i.test(c.label || '') && !/^horas/i.test(c.label || '');
}

/** El campo de una medición: un número (y un texto corto si el campo lo es),
 *  con el botón +/− si la variable puede ser negativa. */
function _htmlInputMedicion(id, c, valor) {
  const input = `<input id="${id}" placeholder="${esc(c.label)}" value="${esc(valor)}"${c.texto ? '' : ' inputmode="decimal"'}>`;
  if (c.texto || !_admiteNegativo(c)) return input;
  return `<div class="campo-signo">${input}<button type="button" class="btn-signo" data-onclick="_cambiarSigno(${_jsArg(id)})"`
    + ` aria-label="Cambiar a positivo o negativo: ${esc(c.label)}" title="Positivo o negativo">+/−</button></div>`;
}

/** El botón +/−: le pone o le quita el "-" a lo escrito y deja el cursor al
 *  final, en el campo, para seguir digitando. Avisa del cambio como si se
 *  hubiera escrito (la marca de fuera de rango y los cálculos se ponen al día). */
function _cambiarSigno(id) {
  const el = document.getElementById(id);
  if (!el) return;
  const v = el.value.trim();
  el.value = v.startsWith('-') ? v.slice(1) : '-' + v;
  el.dispatchEvent(new Event('input', { bubbles: true }));
  el.dispatchEvent(new Event('change', { bubbles: true }));
  el.focus();
  try { el.setSelectionRange(el.value.length, el.value.length); } catch (_) { /* un campo que no deja mover el cursor */ }
}

/** Re-renderiza el bloque de mediciones según el compresor elegido (Alta o
 *  Baja Presión tienen paneles de control y mediciones totalmente distintos). */
function _actualizarCamposMedicionesCompresor() {
  const compresor = document.getElementById('rc_compresor').value;
  const campos = compresor ? _camposReporteCompresor(compresor) : [];
  const cont = document.getElementById('rc_camposMediciones');
  cont.innerHTML = compresor ? _htmlCamposReporteCompresor(null, campos) : '';
  _vigilarRangosAlDigitar(cont, campos, 'rc');
  _avanceFormulario(cont);
}

/* ── Avance de los formularios largos (auditoría C3) ──
   El reporte de compresores tiene de 34 a 38 variables seguidas y no se
   sabía cuántas faltaban. Arriba de las variables va un contador ("12 de 38
   variables") con una barra, que queda fijo bajo el encabezado mientras se
   baja por el formulario. Solo en los de 12 variables o más: en uno corto
   se ve todo de una vez. Cuentan las que se digitan o se eligen y están a
   la vista; no las que se calculan solas ni las observaciones. */
const AVANCE_MINIMO_VARIABLES = 12;

/** Los campos que cuentan en el avance del formulario. */
function _camposDelAvance(cont) {
  return [...cont.querySelectorAll('[data-campo-col]')].filter(c => !c.closest('[hidden]'))
    .map(c => c.querySelector('input:not([readonly]), select')).filter(Boolean);
}

/** Pone (o quita, si el formulario es corto) el contador de avance. */
function _avanceFormulario(cont) {
  if (!cont) return;
  cont.querySelector(':scope > .avance-formulario')?.remove();
  cont._avance = null;
  if (_camposDelAvance(cont).length < AVANCE_MINIMO_VARIABLES) return;
  const caja = document.createElement('div');
  caja.className = 'avance-formulario';
  caja.innerHTML = '<span class="avance-texto"></span><span class="avance-barra" role="progressbar" aria-label="Variables digitadas" aria-valuemin="0"><span></span></span>';
  cont.prepend(caja);
  cont._avance = () => {
    const lista = _camposDelAvance(cont), llenos = lista.filter(el => el.value.trim() !== '').length;
    const completo = llenos === lista.length;
    caja.classList.toggle('completo', completo);
    caja.querySelector('.avance-texto').textContent = completo ? `Las ${lista.length} variables están digitadas` : `${llenos} de ${lista.length} variables`;
    const barra = caja.querySelector('.avance-barra');
    barra.setAttribute('aria-valuemax', lista.length); barra.setAttribute('aria-valuenow', llenos);
    barra.firstElementChild.style.width = (lista.length ? llenos / lista.length * 100 : 0) + '%';
  };
  if (!cont.dataset.avance) {
    cont.dataset.avance = '1';
    ['input', 'change'].forEach(t => cont.addEventListener(t, () => cont._avance?.()));
  }
  cont._avance();
}

/* ── Valores fuera del rango normal ──
   Los operarios a veces digitan mal una variable (220 por 2200, un punto
   corrido) y esa lectura dañaba las gráficas de Variables. Al salir de un
   campo con un valor fuera de su rango normal, el campo queda en rojo; al
   guardar se pide revisarlo y, si el valor sí es real, una observación de
   por qué, que queda en el reporte y en la gráfica. */

/** Pone (o quita) la marca roja del campo según su valor y su rango. */
function _marcarCampoFueraDeRango(input, campo) {
  const caja = input.closest('.field');
  if (!caja) return;
  const rango = campo.opciones || campo.texto ? null : _variablesParsearRango(campo.hint);
  const texto = input.value.trim();
  const valor = parseFloat(texto.replace(',', '.'));
  const fuera = !!rango && texto !== '' && isFinite(valor) && _variablesFueraDeRango(valor, rango);
  caja.classList.toggle('fuera-de-rango', fuera);
  if (fuera) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
  let aviso = caja.querySelector('.aviso-fuera-rango');
  if (!fuera) { if (aviso) aviso.remove(); return; }
  if (!aviso) {
    aviso = document.createElement('div');
    aviso.className = 'aviso-fuera-rango';
    aviso.setAttribute('role', 'status');
    caja.appendChild(aviso);
  }
  aviso.textContent = `Fuera del rango normal (${_variablesTextoRango(rango)}): revisa que esté bien digitado.`;
}

/** La marca sale al terminar de escribir (al dejar el campo), no a mitad de
 *  un número; si el campo ya está marcado, se quita apenas queda bien. */
function _vigilarRangosAlDigitar(cont, campos, prefijo) {
  const revisar = e => {
    const campo = campos.find(c => e.target.id === prefijo + '_' + c.id);
    if (campo && (e.type === 'change' || e.target.closest('.fuera-de-rango'))) _marcarCampoFueraDeRango(e.target, campo);
  };
  if (cont._revisarRango) ['change', 'input'].forEach(t => cont.removeEventListener(t, cont._revisarRango));
  cont._revisarRango = revisar;
  ['change', 'input'].forEach(t => cont.addEventListener(t, revisar));
}

/** Antes de guardar: los valores fuera de su rango normal. Pide revisarlos
 *  (casi siempre es un número mal digitado) y, si el técnico confirma que
 *  son reales, una observación de por qué. Devuelve { ok: true, cuantos,
 *  columnas } con lo que se guarda en VariablesFueraRango y
 *  ObservacionFueraRango, o { ok: false, mensaje } si vuelve a corregir o no
 *  escribe la observación (y entonces no se guarda). */
async function _revisarFueraDeRangoReporte(campos, porColumna, prefijo) {
  const fuera = _camposFueraDeRango(campos, porColumna);
  if (!fuera.length) return { ok: true, cuantos: 0, columnas: {} };
  const campoEn = x => document.getElementById(prefijo + '_' + x.campo.id);
  fuera.forEach(x => { if (campoEn(x)) _marcarCampoFueraDeRango(campoEn(x), x.campo); });
  const uno = fuera.length === 1;
  const lista = fuera.map(x => `${x.campo.label}: ${x.valor} (normal ${_variablesTextoRango(x.rango)})`).join(' · ');
  const real = await confirmarAccion({
    titulo: uno ? 'Revisa este valor' : `Revisa estos ${fuera.length} valores`,
    texto: `${uno ? 'Está' : 'Están'} fuera del rango normal: ${lista}. ¿${uno ? 'Lo' : 'Los'} digitaste bien?`,
    aceptar: uno ? 'Sí, el valor es real' : 'Sí, los valores son reales', cancelar: 'Corregir',
  });
  if (!real) {
    campoEn(fuera[0])?.focus();
    return { ok: false, mensaje: `Corrige ${uno ? 'el valor marcado' : 'los valores marcados'} en rojo y vuelve a guardar.` };
  }
  const datos = await pedirDatos({
    titulo: '¿Por qué está fuera de rango?',
    texto: `Para guardar ${uno ? 'este valor' : 'estos valores'} escribe qué pasó: ${lista}.`,
    campos: [{ nombre: 'observacion', etiqueta: 'Observación', tipo: 'textarea', requerido: true,
      placeholder: 'Ej.: el compresor acababa de arrancar; se avisó al supervisor' }],
    aceptar: 'Guardar con la observación',
    validar: d => d.observacion.trim().length < 10 ? 'Explica un poco más qué pasó (al menos 10 letras).' : '',
  });
  if (!datos) return { ok: false, mensaje: 'No se guardó: falta la observación de por qué hay valores fuera de rango.' };
  return { ok: true, cuantos: fuera.length, columnas: {
    VariablesFueraRango: fuera.map(x => `${x.campo.grupo} · ${x.campo.label}: ${x.valor} (normal ${_variablesTextoRango(x.rango)})`).join('; '),
    ObservacionFueraRango: datos.observacion.trim().replace(/\s+/g, ' '),
  } };
}

/** Los campos de medición de ese compresor (los de Alta o los de Baja) que
 *  lleva el reporte de la sede: sin los que la sede omite. */
function _camposReporteCompresor(compresor) {
  const cfg = _reportesTecnicosDe(operacionActual);
  const omitidos = cfg.camposOmitidos || [];
  // Perú: las de su panel. Los Hanwha llevan las mismas en alta y en baja;
  // los Centac, las suyas.
  const lista = cfg.campos === 'peru' ? (_esCentacPeru(compresor) ? REPORTE_COMPRESORES_CAMPOS_PERU_CENTAC : REPORTE_COMPRESORES_CAMPOS_PERU)
    : cfg.campos === 'zipaquira2' ? (_esCompresorIR(compresor) ? REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2_IR : REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2)
    : esCompresorBaja(compresor) ? REPORTE_COMPRESORES_CAMPOS_BAJA : REPORTE_COMPRESORES_CAMPOS;
  const propios = lista.filter(c => !omitidos.includes(c.id));
  // Zipaquirá: un compresor que trabaja para el otro grupo (el CB1, para Alta).
  return cfg.campos ? propios : _conRangosDelCompresor(propios, compresor);
}

function _siguienteCodigoReporteCompresor() {
  return _codigoConsecutivoUnico('RC', allReportesCompresores, 4);
}

/** Técnicos para elegir: en Zipaquirá, la lista del formulario original; en
 *  las demás sedes, los de la operación. En las dos, con los que un admin
 *  agregó y sin los que quitó (ver TÉCNICOS DE LA OPERACIÓN, en equipos.js). */
function _tecnicosReporteCompresores() {
  if (operacionActual === 'zipaquira') return _tecnicosConAjustes('zipaquira', TECNICOS_REPORTE_COMPRESORES);
  return tecnicosDeOperacion(operacionActual);
}

// La lista inicial de técnicos de cada sede (todos los formularios y la
// Entrega de Turno). Después la llevan los admin, sin cambiar el código:
// Histórico por Equipo → "Equipos y técnicos de la operación". Zipaquirá
// usa las listas de sus formularios.
const TECNICOS_REPORTES_POR_SEDE = {
  peru: ['Richard Irrazabal', 'Deyssi Chavez', 'Delmi Barreto', 'Ricardo Porras', 'Jimmy Chavarry',
    'Hernando Delgado', 'Jhon Ramirez', 'Christian Jimenez', 'Carlos Delgado'],
  // Diciembre de 2026: los operarios de la sala. También son la lista de
  // "Entregado por" y "Recibido por" de la Entrega de Turno.
  zipaquira2: ['Yesid Ulloa', 'Carlos Peña', 'Jefry Gomez', 'Cristian Rozo', 'Arlins Vela'],
};

function _llenarTecnicosReporteCompresores() {
  const sel = document.getElementById('rc_tecnico');
  const elegido = sel.value;
  sel.innerHTML = '<option value="">Seleccionar...</option>' +
    _tecnicosReporteCompresores().map(t => `<option value="${esc(t)}">${esc(t)}</option>`).join('') +
    '<option value="Otras">Otras</option>';
  sel.value = elegido;
}

/** La hora que se muestra de un reporte: su franja o, en una sede sin
 *  franjas (Zipaquirá 2), la hora en que se guardó. */
function _horaReporteParaMostrar(r) {
  if (r.Hora) return r.Hora;
  const d = new Date(r.FechaRegistro);
  return isNaN(d) ? '—' : d.toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
}

async function inicializarReporteCompresores() {
  const conHora = _reportesTecnicosDe(operacionActual).conHora;
  document.getElementById('rc_tecnico').value = '';
  _llenarTecnicosReporteCompresores();
  document.getElementById('rc_hora').innerHTML = '<option value="">Seleccionar...</option>' +
    HORAS_REPORTE_COMPRESOR.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');
  document.getElementById('rc_hora').closest('.field').style.display = conHora ? '' : 'none';
  document.getElementById('rc_compresor').innerHTML = '<option value="">Seleccionar...</option>' +
    _gruposCompresoresReporte(operacionActual).map(g => {
      const opciones = g.equipos.map(c => `<option value="${esc(c)}">${esc(c)}</option>`).join('');
      return g.grupo ? `<optgroup label="${esc(g.grupo)}">${opciones}</optgroup>` : opciones;
    }).join('');

  const fechaEl = document.getElementById('rc_fecha');
  if (fechaEl) {
    fechaEl.value = _isoLocal(new Date());
    delete fechaEl.dataset.manual;
    // Con franja, la fecha la pone la hora elegida; sin franja se escoge
    // (hasta hoy).
    fechaEl.readOnly = conHora;
    fechaEl.max = conHora ? '' : _isoLocal(new Date());
    fechaEl.title = conHora ? 'La fecha la pone la hora del reporte que elijas' : '';
  }
  document.getElementById('rc_tecnicoOtroWrap').style.display = 'none';
  document.getElementById('rc_tecnicoOtro').value = '';
  document.getElementById('rc_estadoHoraFecha').value = '';
  document.getElementById('rc_estadoHoraFecha').closest('.field').style.display = _reportesTecnicosDe(operacionActual).sinHoraFechaCompresor ? 'none' : '';
  document.getElementById('rc_importarWrap').style.display = _reportesTecnicosDe(operacionActual).importarSharePoint ? '' : 'none';
  document.getElementById('rc_msg').textContent = '';
  document.getElementById('rc_compresor').value = '';
  _actualizarCamposMedicionesCompresor();
  _inicializarFiltroFechaReporte('rc');
  _onCambioHoraReporte('rc');

  const wrap = document.getElementById('rc_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando reportes...</div>';
  try {
    await asegurarHoja(SH.reporteCompresores, _colsReporteCompresores());
    allReportesCompresores = await _cargarReportesTecnicos('rc', SH.reporteCompresores);
    _llenarTecnicosReporteCompresores();
    renderTablaReportesCompresores();
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

/* ══════════════════════════════════════════════
   MOTOR DE LOS REPORTES TÉCNICOS (auditoría M-02)

   Los 7 reportes técnicos (Compresores, Secadores, Drycoolers, Decorado,
   Emergencia, Presión Drycooler y Máquinas de Formación) tenían cada uno
   su tabla, su documento, su ventana "Ver" y su PDF: casi 30 funciones
   copiadas (unas 600 líneas), y un arreglo en uno había que repetirlo en
   los otros seis. Ahora esas piezas son una sola y cada reporte dice lo
   suyo en REPORTES_TECNICOS_DEF: su título, qué columnas lleva su tabla y
   qué datos van en la línea de arriba del documento. Los grupos de datos
   de cada documento siguen en su _construirHtmlReporte…, que es lo único
   que de verdad cambia entre uno y otro.
══════════════════════════════════════════════ */
const REPORTES_TECNICOS_DEF = {
  compresores: { prefijo: 'rc', funciones: 'Compresor', titulo: 'Reporte de Compresor',
    hoja: () => SH.reporteCompresores, lista: () => allReportesCompresores, poner: f => { allReportesCompresores = f; },
    redibujar: () => renderTablaReportesCompresores(), documento: (r, t) => _construirHtmlReporteCompresor(r, t),
    vacio: 'Todavía no hay reportes de compresores registrados.',
    columnas: [{ titulo: 'Compresor', col: 'Compresor' }], equipo: 'Compresor',
    extra: r => r.EstadoHoraFecha ? '<b>¿Hora/fecha OK?:</b> ' + esc(r.EstadoHoraFecha) : '' },
  secadores: { prefijo: 'rs', funciones: 'Secador', titulo: 'Reporte de Secador',
    hoja: () => SH.reporteSecadores, lista: () => allReportesSecadores, poner: f => { allReportesSecadores = f; },
    redibujar: () => renderTablaReportesSecadores(), documento: (r, t) => _construirHtmlReporteSecador(r, t),
    vacio: 'Todavía no hay reportes de secadores registrados.',
    columnas: [{ titulo: 'Secador', col: 'Secador' }], equipo: 'Secador',
    extra: r => r.ModoCiclo ? '<b>Modo del ciclo:</b> ' + esc(r.ModoCiclo) : '' },
  drycoolers: { prefijo: 'rd', funciones: 'Drycooler', titulo: 'Reporte de Drycooler',
    hoja: () => SH.reporteDrycoolers, lista: () => allReportesDrycoolers, poner: f => { allReportesDrycoolers = f; },
    redibujar: () => renderTablaReportesDrycoolers(), documento: (r, t) => _construirHtmlReporteDrycooler(r, t),
    vacio: 'Todavía no hay reportes de drycoolers registrados.',
    columnas: [{ titulo: 'Drycooler', col: 'Drycooler' }], equipo: 'Drycooler' },
  decorado: { prefijo: 'rdec', funciones: 'Decorado', titulo: 'Reporte de Equipo de Decorado',
    hoja: () => SH.reporteDecorado, lista: () => allReportesDecorado, poner: f => { allReportesDecorado = f; },
    redibujar: () => renderTablaReportesDecorado(), documento: (r, t) => _construirHtmlReporteDecorado(r, t),
    vacio: 'Todavía no hay reportes de equipos de decorado registrados.',
    columnas: [{ titulo: 'Compresor', col: 'Compresor' }], equipo: 'Compresor' },
  emergencia: { prefijo: 're', funciones: 'Emergencia', titulo: 'Reporte de Equipo de Emergencia',
    hoja: () => SH.reporteEmergencia, lista: () => allReportesEmergencia, poner: f => { allReportesEmergencia = f; },
    redibujar: () => renderTablaReportesEmergencia(), documento: (r, t) => _construirHtmlReporteEmergencia(r, t),
    vacio: 'Todavía no hay reportes de equipos de emergencia registrados.',
    columnas: [{ titulo: 'Compresor', col: 'Compresor' }], equipo: 'Compresor' },
  // Presión Drycooler no lleva hora (su formulario no la pide) ni equipo:
  // mide los cuatro drycoolers a la vez.
  presiondrycooler: { prefijo: 'rpd', funciones: 'PresionDrycooler', titulo: 'Presión y Temperatura de Drycooler',
    hoja: () => SH.reportePresionDrycooler, lista: () => allReportesPresionDrycooler, poner: f => { allReportesPresionDrycooler = f; },
    redibujar: () => renderTablaReportesPresionDrycooler(), documento: (r, t) => _construirHtmlReportePresionDrycooler(r, t),
    vacio: 'Todavía no hay reportes registrados.', sinHora: true, rotuloTecnico: 'Reportado por', columnas: [] },
  formacion: { prefijo: 'rmf', funciones: 'MaquinasFormacion', titulo: 'Reporte de Máquina de Formación',
    hoja: () => SH.reporteMaquinasFormacion, lista: () => allReportesMaquinasFormacion, poner: f => { allReportesMaquinasFormacion = f; },
    redibujar: () => renderTablaReportesMaquinasFormacion(), documento: (r, t) => _construirHtmlReporteMaquinasFormacion(r, t),
    vacio: 'Todavía no hay reportes de máquinas de formación registrados.',
    columnas: [{ titulo: 'Máquina', col: 'Maquina', fuerte: true }, { titulo: 'Sección', col: 'Seccion' }, { titulo: 'Referencia', col: 'ReferenciaBotella' }],
    equipo: 'Maquina' },
};

/** Quién hizo el reporte: el de la lista o, si eligió "Otras", el que escribió. */
function _tecnicoDeReporte(r) {
  return r.Tecnico === 'Otras' ? r.TecnicoOtro : r.Tecnico;
}

const _ICONOS_TABLA_REPORTE = {
  ver: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>',
  pdf: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>',
  eliminar: '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>',
};

/** La tabla de reportes de una pestaña: Código, Fecha, Hora, las columnas
 *  del reporte, Técnico y los botones Ver / PDF / Eliminar. En celular se
 *  apila como tarjetas (tabla-datos, ver _rotularCeldasDeTablas). */
function _tablaReporteTecnico(def) {
  const wrap = document.getElementById(def.prefijo + '_tablaWrap');
  if (_traerReportesSiFaltan(def.prefijo, def.hoja(), def.poner, def.redibujar)) return;
  if (!def.lista().length) {
    wrap.innerHTML = `<div class="vacio-tabla">${esc(def.vacio)}</div>`;
    return;
  }
  const filas = _filtrarReportesPorFecha(def.lista(), def.prefijo);
  if (!filas.length) {
    wrap.innerHTML = _estadoVacioFiltroFecha(def.prefijo);
    return;
  }
  const th = (t, centro) => `<th style="padding:8px 10px;text-align:${centro ? 'center' : 'left'};border-bottom:2px solid var(--border)">${t}</th>`;
  const td = (valor, fuerte) => `<td style="padding:7px 10px${fuerte ? ';font-weight:700' : ''}">${esc(valor)}</td>`;
  const p = def.prefijo, i = _ICONOS_TABLA_REPORTE;
  let htmlTexto = `<table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">${th('Código')}${th('Fecha')}${def.sinHora ? '' : th('Hora')}${def.columnas.map(c => th(c.titulo)).join('')}${th('Técnico')}${th('', true)}</tr></thead><tbody>`;
  filas.forEach(r => {
    const cod = _jsArg(r.Codigo);
    htmlTexto += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px;font-family:'Courier New',monospace;font-weight:700;color:var(--brand)">${esc(r.Codigo)}</td>
      ${td(fmtFecha(r.Fecha))}${def.sinHora ? '' : td(_horaReporteParaMostrar(r))}${def.columnas.map(c => td(r[c.col], c.fuerte)).join('')}${td(_tecnicoDeReporte(r))}
      <td style="padding:7px 10px;text-align:center;white-space:nowrap">
        <button aria-label="Ver ${esc(r.Codigo)}" title="Ver" class="btn btn-ghost btn-sm" data-onclick="_accionReporteTecnico('${p}','ver',${cod})">${i.ver}</button>
        <button aria-label="PDF de ${esc(r.Codigo)}" title="Descargar PDF" class="btn btn-ghost btn-sm" data-onclick="_accionReporteTecnico('${p}','pdf',${cod})">${i.pdf}</button>
        <button aria-label="Eliminar ${esc(r.Codigo)}" title="Eliminar" class="btn btn-ghost btn-sm solo-admin" data-onclick="_accionReporteTecnico('${p}','eliminar',${cod})" style="color:var(--danger)">${i.eliminar}</button>
      </td>
    </tr>`;
  });
  htmlTexto += '</tbody></table>';
  wrap.innerHTML = htmlTexto;
}

/** Los botones Ver / PDF / Eliminar de la tabla: llaman a las funciones de
 *  cada reporte por su nombre (verReporteSecador, exportarReporteSecadorPDF,
 *  eliminarReporteSecador…), que también se usan desde otras partes. */
function _accionReporteTecnico(prefijo, accion, codigo) {
  // Las lecturas por formato (Perú) traen sus propias acciones.
  const pestana = _pestanaFormato(prefijo);
  if (pestana) { const fn = _defLecturasFormato(pestana).acciones[accion]; if (fn) fn(codigo); return; }
  const def = Object.values(REPORTES_TECNICOS_DEF).find(d => d.prefijo === prefijo);
  const nombre = def && { ver: 'verReporte', pdf: 'exportarReporte', eliminar: 'eliminarReporte' }[accion];
  if (!nombre) return;
  const fn = window[nombre + def.funciones + (accion === 'pdf' ? 'PDF' : '')];
  if (typeof fn === 'function') fn(codigo);
}

/** Los campos agrupados por su "grupo", en el orden en que aparecen. */
function _agruparCamposReporte(campos) {
  const grupos = [];
  campos.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  return grupos;
}

/** Cada grupo como un recuadro con sus datos; los campos vacíos no salen y
 *  un grupo sin datos tampoco. */
function _htmlGruposReporte(grupos, r) {
  return grupos.map(g => {
    const filas = g.campos.filter(c => (r[c.col] || '').toString().trim());
    if (!filas.length) return '';
    const compacto = g.campos.every(c => c.compacto);
    return `<div style="margin-bottom:14px;border:1px solid var(--border);border-radius:6px;overflow:hidden;page-break-inside:avoid">
      <div style="background:var(--surface2);color:var(--brand);font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.4px;padding:6px 10px">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(${compacto ? 'auto-fill,minmax(92px,1fr)' : 'auto-fit,minmax(150px,1fr)'})">
        ${filas.map(c => {
          // Un número fuera de su rango normal ("Normal: 80 - 120") sale en rojo.
          const rango = c.opciones || c.texto ? null : _variablesParsearRango(c.hint);
          const fuera = rango && _variablesFueraDeRango(parseFloat(String(r[c.col]).replace(',', '.')), rango);
          return `<div style="padding:8px 10px;border-left:1px solid var(--border);font-size:12px">
          <div style="color:var(--text3);font-size:10px;text-transform:uppercase;letter-spacing:.3px;margin-bottom:2px">${esc(compacto ? c.compacto : c.label)}</div>
          <div style="font-weight:700;color:${fuera ? 'var(--estado-peligro-tx)' : 'var(--text)'}"${fuera ? ` title="Fuera de lo normal (${esc(_variablesTextoRango(rango))})"` : ''}>${esc(r[c.col])}${compacto ? ' ' + esc((/\[([^\]]+)\]$/.exec(c.label) || [])[1] || '') : ''}</div>
        </div>`;
        }).join('')}
      </div>
    </div>`;
  }).join('');
}

/** Un recuadro de texto (labores, insumos, observaciones). comoLista: las
 *  labores se guardan separadas por ";" y salen como lista. */
function _htmlBloqueTextoReporte(titulo, contenido, comoLista) {
  const txt = (contenido || '').toString().trim();
  if (!txt) return '';
  const cuerpo = comoLista
    ? `<ul style="margin:0;padding:8px 10px 8px 26px;font-size:12px">${txt.split(';').map(s => s.trim()).filter(Boolean).map(s => `<li>${esc(s)}</li>`).join('')}</ul>`
    : `<div style="padding:8px 10px;font-size:12px;white-space:pre-wrap">${esc(txt)}</div>`;
  return `<div style="margin-bottom:14px;border:1px solid var(--border);border-radius:6px;overflow:hidden;page-break-inside:avoid">
    <div style="background:var(--surface2);color:var(--brand);font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.4px;padding:6px 10px">${esc(titulo)}</div>
    ${cuerpo}
  </div>`;
}

/** El documento de un reporte: título, una línea con la sede, la fecha y la
 *  hora, el equipo, quién lo hizo (y lo que agregue el reporte) y el cuerpo.
 *  conTitulo = false: con un título chico, para ir dentro de otro documento. */
function _htmlDocumentoReporte(def, r, conTitulo, cuerpo) {
  if (conTitulo === undefined) conTitulo = true;
  const titulo = def.titulo + ' — ' + esc(r.Codigo);
  const sede = OPERACIONES[operacionActual]?.nombre || '';
  const hora = def.sinHora ? '' : _horaReporteParaMostrar(r);
  const extra = def.extra ? def.extra(r) : '';
  const datos = [
    sede ? `<b>${esc(sede)}</b>` : '',
    esc(fmtFecha(r.Fecha)) + (hora ? ' · ' + esc(hora) : ''),
    def.equipo ? `<b>${esc(r[def.equipo])}</b>` : '',
    `<b>${def.rotuloTecnico || 'Técnico'}:</b> ${esc(_tecnicoDeReporte(r))}`,
    extra,
  ].filter(Boolean).join(' &nbsp;·&nbsp; ');
  return `
    ${conTitulo ? `<h1 style="color:var(--brand);font-size:18px;text-align:center;margin-bottom:6px">${titulo}</h1>` : `<div style="font-weight:700;color:var(--brand);font-size:13px;margin-bottom:6px">${titulo}</div>`}
    <div style="${conTitulo ? 'text-align:center;' : ''}font-size:13px;color:var(--text2);margin-bottom:16px">${datos}</div>
    ${cuerpo}
  `;
}

/** "Ver": el documento en una ventana de la app. */
function _verReporteTecnico(def, codigo) {
  const r = def.lista().find(x => x.Codigo === codigo);
  if (!r) return;
  const overlay = document.createElement('div');
  overlay.className = 'ventana-fondo';
  overlay.innerHTML = `
    <div class="ventana-caja alta" style="max-width:640px">
      <div class="cabecera-ventana">
        <span>${def.titulo} — ${esc(r.Codigo)}</span>
        <button type="button" class="ventana-cerrar" aria-label="Cerrar" data-onclick="_quitarCercano(this, '.ventana-fondo')">✕</button>
      </div>
      <div class="relleno-20">${def.documento(r)}</div>
    </div>`;
  overlay.addEventListener('click', (ev) => { if (ev.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  _ventanaAccesible(overlay);
}

/** PDF: el documento listo para imprimir o guardar (con la sede en el
 *  título, que es el nombre que propone el navegador al guardarlo). */
function _pdfReporteTecnico(def, codigo) {
  const r = def.lista().find(x => x.Codigo === codigo);
  if (!r) return;
  const ventana = _esNavegadorMovil() ? null : window.open('', '_blank');
  const sede = OPERACIONES[operacionActual] ? ' — ' + esc(OPERACIONES[operacionActual].nombre) : '';
  const htmlTexto = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<title>${def.titulo} — ${esc(r.Codigo)}${sede}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;color:var(--text);margin:0;padding:24px}
  @media print{body{padding:0}}
</style></head><body>
${def.documento(r)}
<script>window.onload=()=>window.print()<\/script>
</body></html>`;
  _entregarDocumentoImprimible(htmlTexto, ventana);
}

function renderTablaReportesCompresores() { _tablaReporteTecnico(REPORTES_TECNICOS_DEF.compresores); }

/** Guarda un reporte — valida que TODOS los campos de medición tengan un
 *  número (igual que el formulario original: rechaza vacíos y valores no
 *  numéricos, pero NO exige que estén dentro del rango "normal", ya que
 *  las instrucciones del formulario dicen explícitamente que un valor
 *  atípico no importa, que se debe registrar tal cual lo arroja el
 *  sistema). "Horas de uso" además debe ser un número entero. */
/** En una sede sin franjas la fecha del reporte se escoge y arranca en hoy.
 *  Si la pantalla quedó abierta de un día a otro (o el celular reabre la app
 *  sin recargarla), "hoy" ya es otro día: se pone al día, y también el límite
 *  del calendario, que si no, no dejaba escoger el día nuevo. Una fecha que
 *  alguien escogió a mano se respeta. */
function _rcActualizarFechaPropuesta() {
  if (_reportesTecnicosDe(operacionActual).conHora) return;
  const fechaEl = document.getElementById('rc_fecha');
  if (!fechaEl) return;
  const hoy = _isoLocal(new Date());
  fechaEl.max = hoy;
  if (fechaEl.dataset.manual !== '1') fechaEl.value = hoy;
}

/** Las mediciones del formulario del Reporte de Compresor, por columna,
 *  validadas: { porColumna, vacios } o { error } con el texto para mostrar.
 *  (Auditoría M-03: estaba dentro de guardarReporteCompresor.) */
function _medicionesReporteCompresor(campos, cfgSede, prefijo = 'rc') {
  const porColumna = {};
  let vacios = 0;
  for (const c of campos) {
    const valor = document.getElementById(prefijo + '_' + c.id).value.trim();
    if (!valor && c.requerido) return { error: `Completa el campo "${c.label}".` };
    // Las observaciones son texto libre y pueden quedar vacías.
    if (c.texto) { if (valor) porColumna[c.col] = valor; continue; }
    // En las sedes con mediciones opcionales, la que quede vacía se guarda vacía.
    if (!valor && cfgSede.medicionesOpcionales) { vacios++; continue; }
    // Lo que se elige de una lista no es un número.
    if (c.opciones) {
      if (!c.opciones.includes(valor)) return { error: `Elige una opción de la lista en "${c.label}".` };
      porColumna[c.col] = valor;
      continue;
    }
    if (!valor || !_esNumeroDecimal(valor)) return { error: `El campo "${c.label}" debe tener un número (usa punto para decimales, no coma).` };
    if ((c.entero || c.id.startsWith('horasUso')) && !Number.isInteger(Number(valor))) {
      return { error: `El campo "${c.entero ? c.label : 'Horas de uso del equipo'}" debe ser un número entero.` };
    }
    porColumna[c.col] = valor;
  }
  return { porColumna, vacios };
}

async function guardarReporteCompresor() {
  const msg = document.getElementById('rc_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde
  _rcActualizarFechaPropuesta();
  const tecnico = document.getElementById('rc_tecnico').value;
  const tecnicoOtro = document.getElementById('rc_tecnicoOtro').value.trim();
  let fecha = document.getElementById('rc_fecha').value;
  const hora = document.getElementById('rc_hora').value;
  const compresor = document.getElementById('rc_compresor').value;
  const cfgSede = _reportesTecnicosDe(operacionActual);
  const conHora = cfgSede.conHora;
  // La pregunta de si la hora y la fecha del compresor están bien no va en todas las sedes.
  const pideHoraFecha = !cfgSede.sinHoraFechaCompresor;
  const estadoHoraFecha = pideHoraFecha ? document.getElementById('rc_estadoHoraFecha').value : '';

  if (!tecnico || (tecnico === 'Otras' && !tecnicoOtro) || !fecha || (conHora && !hora) || !compresor || (pideHoraFecha && !estadoHoraFecha)) {
    const pide = ['técnico', 'fecha', ...(conHora ? ['hora'] : []), 'compresor', ...(pideHoraFecha ? ['si la hora/fecha del compresor están bien'] : [])];
    msg.textContent = `Completa todos los campos: ${pide.slice(0, -1).join(', ')} y ${pide[pide.length - 1]}.`;
    return;
  }

  if (conHora) {
    const fueraDeVentana = _motivoReporteFueraDeVentana(hora);
    if (fueraDeVentana) {
      msg.style.color = 'var(--danger)';
      msg.textContent = fueraDeVentana;
      return;
    }
    fecha = _fechaDeFranjaReporte(hora);
    document.getElementById('rc_fecha').value = fecha;
  } else if (fecha > _isoLocal(new Date())) {
    msg.textContent = 'La fecha del reporte no puede ser posterior a hoy.';
    return;
  }

  const campos = _camposReporteCompresor(compresor);
  const mediciones = _medicionesReporteCompresor(campos, cfgSede);
  if (mediciones.error) { msg.textContent = mediciones.error; return; }
  const { porColumna, vacios } = mediciones;
  // Un valor fuera de su rango normal: se revisa y, si es real, se explica.
  const revision = await _revisarFueraDeRangoReporte(campos, porColumna, 'rc');
  if (!revision.ok) { msg.textContent = revision.mensaje; return; }
  Object.assign(porColumna, revision.columnas);
  const campoHoras = _campoHorometroCompresor(compresor);
  const horasReporte = campoHoras ? porColumna[campoHoras.col] : '';

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  let guardado = false;
  try {
    // Antes de guardar: una lectura de horometro que baja o que pega un
    // salto enorme casi siempre es un tecleo malo, y estas horas mueven
    // las barras del cronograma y disparan las ordenes de trabajo.
    if (!(await _confirmarHorometro(compresor, horasReporte))) { msg.textContent = ''; return; }

    const colsHoja = await asegurarHoja(SH.reporteCompresores, _colsReporteCompresores());
    const codigo = _siguienteCodigoReporteCompresor();
    Object.assign(porColumna, {
      Codigo: codigo, Fecha: fecha, Hora: conHora ? hora : '', Tecnico: tecnico, TecnicoOtro: tecnico === 'Otras' ? tecnicoOtro : '',
      Compresor: compresor, EstadoHoraFecha: estadoHoraFecha,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    });
    const valores = colsHoja.map(col => porColumna[col] ?? '');
    await appendHoja(SH.reporteCompresores, [valores]);
    _invalidarCacheHoja(SH.reporteCompresores);
    guardado = _borradorReporteGuardado('compresores');

    // Las horas del reporte alimentan "Horas de Operación de Equipos".
    const _eqHoras = await _sincronizarHorasDesdeReporte(compresor, horasReporte);
    await inicializarReporteCompresores();
    msg.style.color = 'var(--estado-ok-tx)';
    msg.textContent = 'Reporte guardado correctamente.' + (_eqHoras ? ` Horas de ${_eqHoras} actualizadas.` : '')
      + (vacios ? ` Quedaron ${vacios === 1 ? '1 campo vacío' : vacios + ' campos vacíos'}.` : '')
      + (revision.cuantos ? ` ${revision.cuantos === 1 ? '1 valor quedó' : revision.cuantos + ' valores quedaron'} fuera de rango, con su observación.` : '');
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarReporteCompresor(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar reportes.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este reporte de compresor?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar reporte', peligro: true }))) return;
  const fila = allReportesCompresores.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.reporteCompresores, _colsReporteCompresores());
    await _marcarFilaEliminada(SH.reporteCompresores, colsHoja, fila);
    _invalidarCacheHoja(SH.reporteCompresores);
    await inicializarReporteCompresores();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

/** HTML de un reporte (misma estructura para la vista en pantalla y el PDF).
 *  Usa la lista combinada Alta+Baja y descarta los grupos sin datos, ya que
 *  cada fila solo trae lleno el bloque del tipo de compresor que se reportó. */
function _construirHtmlReporteCompresor(r, conTitulo) {
  // En Perú, los del panel de ese compresor (Hanwha o Centac comparten el
  // nivel de aceite y saldría dos veces). En Zipaquirá 2, los de su formato;
  // un reporte guardado antes de ese formato, con los de Zipaquirá.
  const formato = _reportesTecnicosDe(operacionActual).campos;
  const anterior = formato === 'zipaquira2' && !_tieneDatosEn(r, REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2.concat(REPORTE_COMPRESORES_CAMPOS_ZIPAQUIRA2_IR));
  const campos = formato === 'peru' || (formato === 'zipaquira2' && !anterior) ? _camposReporteCompresor(r.Compresor)
    : _conRangosDelCompresor(REPORTE_COMPRESORES_CAMPOS.concat(REPORTE_COMPRESORES_CAMPOS_BAJA), r.Compresor);
  // Lo que el técnico confirmó fuera de rango, con su observación.
  const fueraDeRango = _htmlBloqueTextoReporte('Valores fuera de rango', r.VariablesFueraRango, true)
    + _htmlBloqueTextoReporte('Observación de los valores fuera de rango', r.ObservacionFueraRango);
  return _htmlDocumentoReporte(REPORTES_TECNICOS_DEF.compresores, r, conTitulo, _htmlGruposReporte(_agruparCamposReporte(campos), r) + fueraDeRango);
}

/** true si la fila tiene algún valor en las columnas de esos campos. */
function _tieneDatosEn(fila, campos) {
  return campos.some(c => String(fila[c.col] ?? '').trim() !== '');
}

/** Las variables que grafica Variables para un compresor (solo números: no
 *  el estado, el nivel de aceite ni las observaciones de Perú). En Zipaquirá
 *  2, si en el rango hay reportes del formato anterior (con las variables de
 *  Zipaquirá), también se grafican esas, rotuladas y solo las que tienen
 *  datos, para no perder lo que ya se había registrado. Sin lecturas (el
 *  catálogo del bot), las del formato actual. */
function _camposVariablesCompresor(equipo, lecturas) {
  // Una lista con `escala` (la carga o descarga de los IR) sí se grafica, en escalón.
  const numericos = lista => lista.filter(c => (c.escala || !c.opciones) && !c.texto);
  const actuales = numericos(_camposReporteCompresor(equipo));
  if (_reportesTecnicosDe(operacionActual).campos !== 'zipaquira2' || !lecturas) return actuales;
  const conDato = c => lecturas.some(f => String(f[c.col] ?? '').trim() !== '');
  const anteriores = numericos(esCompresorBaja(equipo) ? REPORTE_COMPRESORES_CAMPOS_BAJA : REPORTE_COMPRESORES_CAMPOS)
    .filter(conDato).map(c => ({ ...c, id: 'ant_' + c.id, grupo: c.grupo + ' (formato anterior)' }));
  return anteriores.length ? actuales.filter(conDato).concat(anteriores) : actuales;
}

function verReporteCompresor(codigo) { _verReporteTecnico(REPORTES_TECNICOS_DEF.compresores, codigo); }

function exportarReporteCompresorPDF(codigo) { _pdfReporteTecnico(REPORTES_TECNICOS_DEF.compresores, codigo); }

/* ══════════════════════════════════════════════
   IMPORTAR LECTURAS DE SHAREPOINT (Perú)
   Perú anotaba las lecturas de sus compresores en dos listas de SharePoint:
   LECTURA_COMP_HANWHA y LECT_COMP_CENTAC, cada una con los encabezados de
   su panel. El admin exporta una de ellas a Excel o CSV y aquí se
   agregan a la hoja del reporte, como reportes normales: con su código
   RC, su fecha y hora reales y los valores tal cual (punto decimal, sin que
   Google los convierta). IDEJECUCION queda en IdOrigen, así que volver a
   importar el mismo archivo, o uno más nuevo, solo agrega lo que falta.
══════════════════════════════════════════════ */
// Encabezado de la lista (sin tildes, espacios ni signos) → columna de la hoja.
const SHAREPOINT_A_COLUMNA_PERU = {
  tecnicofinalizacion: 'Tecnico', equipo: 'Compresor', estado: 'EstadoCompresor',
  entrfintemp: 'EntradaFinTemp', presiondelsistema: 'PresionSistema', presiondedescarga: 'PresionDescarga',
  valvulaadmisionigv: 'ValvulaIGV', valvuladealiviobov: 'ValvulaBOV',
  presionaceite: 'PresionAceite', temperaturaaceite: 'TempAceite', temperaturadereservadeaceite: 'TempReservaAceite',
  vaciotanquedeaceite: 'VacioTanqueAceite', nivelaceite: 'NivelAceite',
  vibracionetapa1: 'VibracionEtapa1', vibracionetapa2: 'VibracionEtapa2', vibracionetapa3: 'VibracionEtapa3',
  cojinetemotordetemperatura: 'TempCojineteDE', bobinadodemotorrtemperatura: 'TempBobinadoR',
  cojinetemotorndetemperatura: 'TempCojineteNDE', amperajeactuala: 'AmperajeActual',
  comprensorenmarcha: 'HorasEnMarcha', compresorenmarcha: 'HorasEnMarcha',
  comprensorencarga: 'HorasEnCarga', compresorencarga: 'HorasEnCarga',
  reemplazodeaceiterestante: 'ReemplazoAceiteRestante',
  operacionesdelcomprensor: 'OperacionesCompresor', operacionesdelcompresor: 'OperacionesCompresor',
  saturaciondefiltrodeaire: 'SaturacionFiltroAire', presion: 'PresionAire', temperaturadesalidadeaire: 'TempSalidaAire',
  presiondeentrada: 'PresionEntrada', tempdeentrada: 'TempEntrada', presiondesalida: 'PresionSalida', temperaturadesalida: 'TempSalida',
  ip: 'IP', op: 'OP', load: 'LoadPorcentaje', vdc: 'VDC',
  observaciones: 'Observaciones', informacioncomplementaria: 'InfoComplementaria',
};
// La lista de los Centac (LECT_COMP_CENTAC) tiene otros encabezados.
const SHAREPOINT_A_COLUMNA_CENTAC = {
  tecnicofinalizacion: 'Tecnico', equipo: 'Compresor',
  presionsp: 'CPresionSP', presionsistema: 'CPresionSistema', aspiracionabierto: 'CAspiracion', bypassabierto: 'CBypass',
  corriente: 'CCorriente', potencia: 'CPotencia', enmarchahrs: 'CHorasEnMarcha', cargmin: 'CCargMin', carg: 'CCarg', arranque: 'CArranques',
  etapa1presion: 'CEtapa1Presion', etapa1temp: 'CEtapa1Temp', etapa1vib: 'CEtapa1Vib',
  etapa2presion: 'CEtapa2Presion', etapa2temp: 'CEtapa2Temp', etapa2vib: 'CEtapa2Vib',
  etapa3presion: 'CEtapa3Presion', etapa3temp: 'CEtapa3Temp', etapa3vib: 'CEtapa3Vib',
  presiondelaceite: 'CPresionAceite', tempdeaceite: 'CTempAceite', valordetransformacionde: 'CValorTransformacion',
  nivelaceite: 'NivelAceite',
};
const _claveEncabezadoSharePoint = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

/** Las filas del archivo → reportes de la hoja de Perú, con lo que se salta. */
function _lecturasSharePointAReportes(filas) {
  const enc = (filas[0] || []).map(_claveEncabezadoSharePoint);
  const iId = enc.indexOf('idejecucion'), iFecha = enc.indexOf('fecha');
  if (enc.indexOf('equipo') < 0 || (iId < 0 && iFecha < 0)) {
    throw new Error('Este archivo no parece la lista de lecturas de los compresores: le falta la columna "Equipo" o la de la fecha (IDEJECUCION).');
  }
  // Cada lista es de un panel: la de los Centac trae "EN MARCHA HRS"; la de
  // los Hanwha, no. Solo entran las lecturas de los compresores de ese panel.
  const esCentac = enc.includes('enmarchahrs');
  const mapa = esCentac ? SHAREPOINT_A_COLUMNA_CENTAC : SHAREPOINT_A_COLUMNA_PERU;
  const campos = esCentac ? REPORTE_COMPRESORES_CAMPOS_PERU_CENTAC : REPORTE_COMPRESORES_CAMPOS_PERU;
  const permitidos = new Set(_gruposCompresoresReporte('peru').flatMap(g => g.equipos).filter(e => _esCentacPeru(e) === esCentac));
  const opcion = (lista, v) => lista.find(o => o.toLowerCase() === String(v || '').trim().toLowerCase()) || '';
  const textos = new Set(campos.filter(c => c.texto || c.opciones).map(c => c.col));
  const lecturas = [], otros = new Set();
  let sinFecha = 0;
  filas.slice(1).forEach(f => {
    const r = {};
    enc.forEach((clave, i) => { const col = mapa[clave]; if (col && f[i] !== undefined && String(f[i]).trim() !== '') r[col] = String(f[i]).trim(); });
    r.Compresor = String(r.Compresor || '').toUpperCase();
    if (!permitidos.has(r.Compresor)) { if (r.Compresor) otros.add(r.Compresor); return; }
    // IDEJECUCION es la fecha y hora de la lectura: AAAAMMDDhhmmss.
    const id = iId >= 0 ? String(f[iId] || '').trim() : '';
    const m = id.match(/^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})(\d{2})/);
    const fechaCol = iFecha >= 0 ? String(f[iFecha] || '').trim() : '';
    let cuando;
    if (m) cuando = new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5], +m[6]);
    else if (/^\d{4}-\d{2}-\d{2}$/.test(fechaCol)) cuando = new Date(fechaCol + 'T12:00:00');
    if (!cuando || isNaN(cuando)) { sinFecha++; return; }
    if (!esCentac) r.EstadoCompresor = opcion(ESTADOS_COMPRESOR_REPORTE_PERU, r.EstadoCompresor);
    if (r.NivelAceite) r.NivelAceite = opcion(NIVELES_ACEITE_PERU, r.NivelAceite) || r.NivelAceite;
    // Los números de Excel traen la cola del redondeo (0.28999999999999998).
    Object.keys(r).forEach(col => {
      if (textos.has(col) || col === 'Tecnico' || col === 'Compresor') return;
      const n = Number(r[col]);
      if (r[col] !== '' && isFinite(n)) r[col] = String(Number(n.toFixed(4)));
    });
    r.IdOrigen = id || (r.Compresor + '|' + cuando.toISOString());
    r.Fecha = _isoLocal(cuando);
    r.FechaRegistro = cuando.toISOString();
    lecturas.push(r);
  });
  lecturas.sort((a, b) => a.FechaRegistro.localeCompare(b.FechaRegistro));
  return { lecturas, otros: [...otros].sort(), sinFecha, permitidos: [...permitidos], panel: esCentac ? 'Centac' : 'Hanwha' };
}

/** El campo de archivo de "Importar de SharePoint": importa y se vacía,
 *  para poder elegir el mismo archivo otra vez. */
function rcImportarSharePointDesdeCampo(input) {
  const archivo = input.files[0];
  input.value = '';
  return rcImportarSharePoint(archivo);
}

async function rcImportarSharePoint(file) {
  if (!file) return;
  if (!esAdmin()) { alert('Solo un administrador puede importar lecturas.'); return; }
  if (!_reportesTecnicosDe(operacionActual).importarSharePoint) return;
  try {
    const hojas = await _leerHojasDeArchivo(file);
    const hoja = hojas.find(h => (h.filas[0] || []).some(c => _claveEncabezadoSharePoint(c) === 'equipo')) || hojas[0];
    const { lecturas, otros, sinFecha, permitidos, panel } = _lecturasSharePointAReportes(hoja ? hoja.filas : []);
    const colsHoja = await asegurarHoja(SH.reporteCompresores, _colsReporteCompresores());
    _invalidarCacheHoja(SH.reporteCompresores);
    const existentes = await leerHojaGenerica(SH.reporteCompresores) || [];
    const yaEstan = new Set(existentes.map(r => r.IdOrigen).filter(Boolean));
    const vistos = new Set();
    const nuevas = lecturas.filter(r => { if (yaEstan.has(r.IdOrigen) || vistos.has(r.IdOrigen)) return false; vistos.add(r.IdOrigen); return true; });
    const repetidas = lecturas.length - nuevas.length;
    const notas = [
      repetidas ? `${repetidas} ya estaban y no se repiten.` : '',
      otros.length ? `Se saltan las lecturas de ${otros.join(', ')}: este archivo es de los ${panel} (${permitidos.join(', ')}).` : '',
      sinFecha ? `${sinFecha} sin fecha se saltan.` : '',
    ].filter(Boolean).join(' ');
    if (!nuevas.length) { aviso('No hay lecturas nuevas en ese archivo. ' + notas, 'info'); return; }
    const desde = fmtFecha(nuevas[0].Fecha), hasta = fmtFecha(nuevas[nuevas.length - 1].Fecha);
    if (!(await confirmarAccion({
      titulo: `¿Importar ${nuevas.length} lecturas?`,
      texto: `De los compresores ${panel}, del ${desde} al ${hasta}, a los reportes de compresores de ${OPERACIONES[operacionActual].nombre}. ${notas}`.trim(),
      aceptar: 'Importar',
    }))) return;
    const codigos = existentes.slice();
    const quien = 'SharePoint (importó ' + (currentUser?.name || currentUser?.email || 'admin') + ')';
    const filasNuevas = nuevas.map(r => {
      const codigo = _codigoConsecutivoUnico('RC', codigos, 4);
      codigos.push({ Codigo: codigo });
      const fila = { ...r, Codigo: codigo, Hora: '', TecnicoOtro: '', EstadoHoraFecha: '', RegistradoPor: quien, Estado: 'Activo' };
      return colsHoja.map(col => fila[col] ?? '');
    });
    await appendHoja(SH.reporteCompresores, filasNuevas);
    _invalidarCacheHoja(SH.reporteCompresores);
    // El horómetro del Plan: el de la lectura más reciente de cada compresor,
    // si es de las importadas (si ya hay un reporte más nuevo, ese manda).
    const horas = [];
    for (const comp of new Set(nuevas.map(r => r.Compresor))) {
      const colHoras = (_campoHorometroCompresor(comp) || {}).col;
      const ultimaImportada = nuevas.filter(r => r.Compresor === comp && colHoras && r[colHoras]).pop();
      const masNueva = existentes.filter(r => r.Compresor === comp && r.Estado !== 'Eliminada')
        .some(r => String(r.FechaRegistro || '') > (ultimaImportada ? ultimaImportada.FechaRegistro : ''));
      if (ultimaImportada && !masNueva && await _sincronizarHorasDesdeReporte(comp, ultimaImportada[colHoras])) horas.push(comp);
    }
    await inicializarReporteCompresores();
    aviso(`Se importaron ${nuevas.length} lecturas (${desde} a ${hasta}).` + (horas.length ? ` Horas de ${horas.join(', ')} actualizadas.` : '') + (notas ? ' ' + notas : ''), 'exito');
  } catch (e) {
    alert('No se pudieron importar las lecturas: ' + e.message);
  }
}

/* ══════════════════════════════════════════════
   ENTREGA DE TURNO DE LA SALA — Zipaquirá 2.
   Qué compresores quedan operando y cuáles de
   respaldo (y por qué subestación), las bombas
   habilitadas en las líneas de agua, las
   temperaturas y qué bombas de vacío y secadores
   funcionan. Los equipos van en listas, con los de
   la sede, y arrancan con lo de la última entrega
   para cambiar solo lo que cambió; quién entrega y
   recibe y las temperaturas se escriben.
══════════════════════════════════════════════ */
let allEntregasSala = [];

function _siguienteCodigoEntregaSala() {
  return _codigoConsecutivoUnico('ET', allEntregasSala, 3);
}

/** 'ok' (funciona), 'respaldo', 'mal' (fuera de servicio) o '' — da el color. */
function _esCategoria(valor) {
  if (['Operando', 'En funcionamiento', 'Habilitada'].includes(valor)) return 'ok';
  if (valor === 'Respaldo') return 'respaldo';
  if (valor === 'Fuera de servicio') return 'mal';
  return '';
}

function _esOpciones(lista, valor, etiqueta, vacia = 'Seleccionar...') {
  return `<option value="">${esc(vacia)}</option>` + lista.map(v =>
    `<option value="${esc(v)}"${String(valor ?? '') === String(v) ? ' selected' : ''}>${esc(etiqueta ? etiqueta(v) : v)}</option>`).join('');
}

function _htmlCamposEntregaSala(previa) {
  return '<div id="es_resumenCompresores" class="es-resumen"></div>' + _seccionesEntregaSala(operacionActual).map(s => {
    let cuerpo;
    if (s.tipo === 'compresor') {
      cuerpo = `<div class="es-tabla-comp">
        <div class="es-fila-comp es-cab"><span>Compresor</span><span>Estado</span><span>Subestación</span></div>
        ${s.items.map(it => `<div class="es-fila-comp">
          <span class="es-nombre">${esc(it.nombre)}</span>
          <select data-col="${esc(it.col)}" data-tipo="compresor" aria-label="Estado de ${esc(it.etiqueta)}" data-onchange="_esPintarEstado(this)">${_esOpciones(s.estados, previa?.[it.col], null, 'Estado...')}</select>
          <select data-col="${esc(it.colSub)}" aria-label="Subestación de ${esc(it.etiqueta)}" data-onchange="_quitarClase(this, 'es-falta')">${_esOpciones(SUBESTACIONES_ZIPAQUIRA2, previa?.[it.colSub], null, 'Subestación...')}</select>
        </div>`).join('')}
      </div>`;
    } else if (s.tipo === 'temperatura') {
      // Se escriben y cambian de un turno a otro: no se llenan con la entrega anterior.
      cuerpo = `<div class="es-rejilla">${s.items.map(it => `<div class="field"><label>${esc(it.nombre)} (°C)</label>
        <input data-col="${esc(it.col)}" aria-label="${esc(it.etiqueta)}" inputmode="decimal" placeholder="Ej. 28" data-oninput="_quitarClase(this, 'es-falta')"></div>`).join('')}</div>`;
    } else {
      cuerpo = `<div class="es-rejilla">${s.items.map(it => `<div class="field"><label>${esc(it.nombre)}</label>
        <select data-col="${esc(it.col)}" aria-label="${esc(it.etiqueta)}" data-onchange="_esPintarEstado(this)">${_esOpciones(s.estados, previa?.[it.col])}</select></div>`).join('')}</div>`;
    }
    return `<div class="es-seccion"><div class="es-titulo">${esc(s.titulo)}</div>${cuerpo}</div>`;
  }).join('');
}

function _esPintarEstado(sel) {
  sel.dataset.estado = _esCategoria(sel.value);
  sel.classList.remove('es-falta');
  _esActualizarResumen();
}

/** "Operando: 8 · Respaldo: 10 · Fuera de servicio: 4", en vivo. */
function _esActualizarResumen() {
  const el = document.getElementById('es_resumenCompresores');
  if (!el) return;
  const estados = [...document.querySelectorAll('#es_campos select[data-tipo="compresor"]')].map(s => s.value);
  el.textContent = estados.some(Boolean) ? _esTextoConteo(estados) : '';
}

function _esTextoConteo(estados) {
  return ESTADOS_COMPRESOR_TURNO.map(e => `${e}: ${estados.filter(x => x === e).length}`).join(' · ');
}

function _esPintarCampos(previa) {
  document.getElementById('es_campos').innerHTML = _htmlCamposEntregaSala(previa);
  document.querySelectorAll('#es_campos select[data-col]').forEach(s => { s.dataset.estado = _esCategoria(s.value); });
  _esActualizarResumen();
  const aviso = document.getElementById('es_avisoPrevio');
  aviso.style.display = previa ? '' : 'none';
  aviso.textContent = previa
    ? `Se llenó con la última entrega (${fmtFecha(previa.Fecha)}, turno ${previa.TurnoNombre || ''}). Revisa cada equipo y cambia lo que haya cambiado; las temperaturas van vacías.`
    : '';
}

/** Pone la fecha y el turno propuestos de la entrega al día con el reloj. La
 *  pantalla puede quedar abierta de un turno a otro (o el celular reabre la
 *  app sin recargarla): antes seguía proponiendo el turno de cuando se abrió,
 *  y la entrega de la tarde quedaba guardada como de la mañana. Si alguien
 *  ya escogió a mano la fecha o el turno, se respeta. */
function _esActualizarTurnoPropuesto() {
  const selTurno = document.getElementById('es_turno');
  const fechaEl = document.getElementById('es_fecha');
  if (!selTurno || !fechaEl || !selTurno.options.length) return;
  fechaEl.max = _isoLocal(new Date());
  if (selTurno.dataset.manual === '1' || fechaEl.dataset.manual === '1') return;
  const { turno, fecha } = _turnoEntregaSalaPropuesto();
  selTurno.value = turno.id;
  fechaEl.value = fecha;
}

/** La fecha y el turno propuestos de la entrega y del reporte de compresores
 *  de las sedes sin franjas se ponen al día al volver a la app, cada minuto
 *  y al guardar (cada función se cuida de no tocar lo escogido a mano). */
function _actualizarFechasPropuestas() {
  if (_entregaSalaDisponible(operacionActual)) _esActualizarTurnoPropuesto();
  _rcActualizarFechaPropuesta();
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') _actualizarFechasPropuestas(); });
window.addEventListener('focus', _actualizarFechasPropuestas);
// En segundo plano no hace falta: al volver lo pone al día el visibilitychange.
setInterval(() => { if (!document.hidden) _actualizarFechasPropuestas(); }, 60 * 1000);

/** Se llama al abrir la pestaña "Entrega de Turno". */
/** "Entregado por" y "Recibido por": los técnicos de la operación y "Otra
 *  persona", que pide escribir el nombre. Quedan sin elegir. */
function _esLlenarPersonas() {
  const nombres = tecnicosDeOperacion(operacionActual);
  ['es_entregadoPor', 'es_recibidoPor'].forEach(id => {
    const sel = document.getElementById(id);
    sel.innerHTML = '<option value="">Seleccionar...</option>'
      + nombres.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('')
      + '<option value="Otras">Otra persona</option>';
    sel.value = '';
    sel.classList.remove('es-falta');
    const otro = document.getElementById(id + 'Otro');
    otro.value = '';
    otro.classList.remove('es-falta');
    document.getElementById(id + 'OtroWrap').style.display = 'none';
  });
}

/** El nombre de "Entregado por" o "Recibido por": el elegido o, con "Otra
 *  persona", el escrito. */
function _esPersona(id) {
  const v = document.getElementById(id).value;
  return _normalizarNombreOperario(v === 'Otras' ? document.getElementById(id + 'Otro').value : v);
}

async function inicializarEntregaTurnoSala() {
  document.getElementById('es_msg').textContent = '';
  const selTurno = document.getElementById('es_turno');
  selTurno.innerHTML = TURNOS_ENTREGA_SALA.map(t => `<option value="${esc(t.id)}">${esc(t.nombre)} (${esc(t.horaInicio)}–${esc(t.horaFin)})</option>`).join('');
  const fechaEl = document.getElementById('es_fecha');
  delete selTurno.dataset.manual;
  delete fechaEl.dataset.manual;
  // Mientras llegan las entregas se propone con lo que ya se tenga; al llegar
  // se vuelve a calcular (el turno que ya se entregó no se propone otra vez).
  _esActualizarTurnoPropuesto();
  document.getElementById('es_novedades').value = '';
  // Quién entrega y quién recibe se eligen en cada entrega (cambian de un turno a otro).
  _esLlenarPersonas();
  // Los equipos se pintan cuando llega la última entrega, para no borrarle
  // a nadie lo que alcance a elegir mientras tanto.
  document.getElementById('es_campos').innerHTML = '<div style="padding:16px;text-align:center;color:var(--text3)">Cargando la última entrega...</div>';
  document.getElementById('es_avisoPrevio').style.display = 'none';

  const wrap = document.getElementById('es_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando entregas...</div>';
  try {
    await asegurarHoja(SH.entregaTurnoSala, _columnasEntregaSala(operacionActual));
    allEntregasSala = await _cargarReportesTecnicos('es', SH.entregaTurnoSala);
    _esActualizarTurnoPropuesto();
    _esPintarCampos(allEntregasSala[0] || null);
    renderTablaEntregasSala();
  } catch (e) {
    _esPintarCampos(null);
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

async function guardarEntregaTurnoSala() {
  const msg = document.getElementById('es_msg');
  msg.style.color = 'var(--danger)';
  // Con la hora de ahora, no la de cuando se abrió la pantalla (salvo que
  // la fecha o el turno se hayan escogido a mano).
  _esActualizarTurnoPropuesto();
  const fecha = document.getElementById('es_fecha').value;
  const turno = TURNOS_ENTREGA_SALA.find(t => t.id === document.getElementById('es_turno').value);
  const entregaSel = document.getElementById('es_entregadoPor');
  const entregaOtro = document.getElementById('es_entregadoPorOtro');
  // Lo que se marca si falta: la lista o, con "Otra persona", el nombre.
  const entregadoEl = entregaSel.value === 'Otras' ? entregaOtro : entregaSel;
  const entregadoPor = _esPersona('es_entregadoPor');
  const recibidoPor = _esPersona('es_recibidoPor');
  if (!fecha || !turno) { msg.textContent = 'Completa la fecha y el turno.'; return; }
  if (fecha > _isoLocal(new Date())) { msg.textContent = 'La fecha del turno no puede ser posterior a hoy.'; return; }

  const campos = [...document.querySelectorAll('#es_campos [data-col]')];
  if (!campos.length) { msg.textContent = 'Espera a que carguen los equipos.'; return; }
  // Solo quién entrega es obligatorio: los equipos y las temperaturas que
  // queden sin llenar se guardan vacíos.
  [entregaSel, entregaOtro].forEach(el => el.classList.remove('es-falta'));
  entregadoEl.classList.toggle('es-falta', !entregadoPor);
  if (!entregadoPor) {
    msg.textContent = entregaSel.value === 'Otras' ? 'Escribe el nombre de quien entrega el turno.' : 'Elige quién entrega el turno.';
    entregadoEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }
  campos.forEach(c => c.classList.remove('es-falta'));
  const vacios = campos.filter(c => !c.value.trim()).length;
  // Las temperaturas: solo el número en °C (acepta coma o punto para decimales).
  const temperaturas = campos.filter(c => c.tagName === 'INPUT');
  temperaturas.forEach(c => { c.value = c.value.trim().replace(',', '.'); });
  const tempMala = temperaturas.find(c => c.value && !_esNumeroDecimal(c.value));
  if (tempMala) {
    tempMala.classList.add('es-falta');
    msg.textContent = `${tempMala.getAttribute('aria-label')}: escribe solo el número en °C (por ejemplo 28 o 28.5).`;
    tempMala.scrollIntoView({ behavior: 'smooth', block: 'center' });
    return;
  }

  const repetida = allEntregasSala.find(r => r.Fecha === fecha && r.TurnoId === turno.id);
  if (repetida && !(await confirmarAccion({
    titulo: 'Ese turno ya tiene entrega',
    texto: `El turno ${turno.nombre} del ${fmtFecha(fecha)} ya lo entregó ${repetida.EntregadoPor || '—'} (${repetida.Codigo}). ¿Guardar otra entrega para el mismo turno?`,
    aceptar: 'Guardar otra', cancelar: 'Revisar' }))) return;

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';
  let guardado = false;
  try {
    const colsHoja = await asegurarHoja(SH.entregaTurnoSala, _columnasEntregaSala(operacionActual));
    const porColumna = {
      Codigo: _siguienteCodigoEntregaSala(), Fecha: fecha, TurnoId: turno.id, TurnoNombre: turno.nombre,
      EntregadoPor: entregadoPor, RecibidoPor: recibidoPor,
      Novedades: document.getElementById('es_novedades').value.trim(),
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    };
    campos.forEach(c => { porColumna[c.dataset.col] = c.value.trim(); });
    await appendHoja(SH.entregaTurnoSala, [colsHoja.map(c => porColumna[c] ?? '')]);
    _invalidarCacheHoja(SH.entregaTurnoSala);
    guardado = _borradorReporteGuardado('entregaSala');
    await inicializarEntregaTurnoSala();
    msg.style.color = 'var(--estado-ok-tx)';
    // Dice qué turno quedó entregado: si la pantalla propuso uno, que se vea cuál.
    msg.textContent = `Entrega de turno ${porColumna.Codigo} (${turno.nombre}, ${fmtFecha(fecha)}) guardada.`
      + (vacios ? ` Quedaron ${vacios === 1 ? '1 dato vacío' : vacios + ' datos vacíos'}.` : '');
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

const _ENTREGAS_SALA_SIN_FILTRO = 10;

function renderTablaEntregasSala() {
  const wrap = document.getElementById('es_tablaWrap');
  if (_traerReportesSiFaltan('es', SH.entregaTurnoSala, f => { allEntregasSala = f; }, renderTablaEntregasSala)) return;
  if (!allEntregasSala.length) {
    wrap.innerHTML = _estadoVacio({ icono: 'lista', titulo: 'Todavía no hay entregas de turno', detalle: 'La primera que se guarde aparece aquí.' });
    return;
  }
  // Sin fechas se ven las últimas; con Desde/Hasta, ese rango.
  const conFiltro = document.getElementById('es_filtroDesde').value || document.getElementById('es_filtroHasta').value;
  const filas = conFiltro ? _filtrarReportesPorFecha(allEntregasSala, 'es') : allEntregasSala.slice(0, _ENTREGAS_SALA_SIN_FILTRO);
  if (!filas.length) { wrap.innerHTML = _estadoVacioFiltroFecha('es'); return; }
  const colsComp = _seccionesEntregaSala(operacionActual).filter(s => s.tipo === 'compresor').flatMap(s => s.items.map(it => it.col));
  const iconoVer = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle></svg>';
  const iconoPdf = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>';
  const iconoEliminar = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"></polyline><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"></path></svg>';
  const th = (t, centro) => `<th style="padding:8px 10px;text-align:${centro ? 'center' : 'left'};border-bottom:2px solid var(--border)">${t}</th>`;
  let htmlTexto = `<table style="width:100%;border-collapse:collapse;font-size:13px">
    <thead><tr style="background:var(--surface2)">${th('Código')}${th('Fecha')}${th('Turno')}${th('Entregó')}${th('Recibió')}${th('Compresores')}${th('', true)}</tr></thead><tbody>`;
  filas.forEach(r => {
    const estados = colsComp.map(c => r[c]);
    htmlTexto += `<tr style="border-bottom:1px solid var(--border)">
      <td style="padding:7px 10px;font-family:'Courier New',monospace;font-weight:700;color:var(--brand)">${esc(r.Codigo)}</td>
      <td style="padding:7px 10px">${esc(fmtFecha(r.Fecha))}</td>
      <td style="padding:7px 10px">${esc(r.TurnoNombre)}</td>
      <td style="padding:7px 10px">${esc(r.EntregadoPor)}</td>
      <td style="padding:7px 10px">${esc(r.RecibidoPor || '—')}</td>
      <td style="padding:7px 10px;font-size:12px;color:var(--text2)">${esc(_esTextoConteo(estados))}</td>
      <td style="padding:7px 10px;text-align:center;white-space:nowrap">
        <button aria-label="Ver ${esc(r.Codigo)}" class="btn btn-ghost btn-sm" title="Ver" data-onclick="verEntregaSala(${_jsArg(r.Codigo)})">${iconoVer}</button>
        <button aria-label="PDF de ${esc(r.Codigo)}" class="btn btn-ghost btn-sm" title="PDF" data-onclick="exportarEntregaSalaPDF(${_jsArg(r.Codigo)})">${iconoPdf}</button>
        <button aria-label="Eliminar ${esc(r.Codigo)}" class="btn btn-ghost btn-sm solo-admin" title="Eliminar" data-onclick="eliminarEntregaSala(${_jsArg(r.Codigo)})" style="color:var(--danger)">${iconoEliminar}</button>
      </td>
    </tr>`;
  });
  htmlTexto += '</tbody></table>';
  if (!conFiltro && allEntregasSala.length > filas.length) {
    htmlTexto += `<div style="padding:8px 12px;font-size:12px;color:var(--text3)">Se ven las ${filas.length} últimas. Usa Desde/Hasta para ver otras.</div>`;
  }
  wrap.innerHTML = htmlTexto;
}

/** HTML de una entrega (el mismo para la vista en pantalla y el PDF). */
function _construirHtmlEntregaSala(r, conTitulo = true) {
  const estilos = { ok: 'background:var(--estado-ok-bg);color:var(--estado-ok-tx)', respaldo: 'background:var(--brand-light);color:var(--brand)',
    mal: 'background:var(--estado-peligro-bg);color:var(--estado-peligro-tx)', '': 'background:var(--surface2);color:var(--text2)' };
  const chip = v => `<span style="display:inline-block;padding:1px 8px;border-radius:999px;font-weight:700;font-size:11px;${estilos[_esCategoria(v)]}">${esc(v || '—')}</span>`;
  const caja = (titulo, contenido) => `<div style="margin-bottom:12px;border:1px solid var(--border);border-radius:6px;overflow:hidden;page-break-inside:avoid">
      <div style="background:var(--surface2);color:var(--brand);font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.4px;padding:6px 10px">${esc(titulo)}</div>${contenido}</div>`;
  const secciones = _seccionesEntregaSala(operacionActual).map(s => {
    if (s.tipo === 'compresor') {
      return caja(s.titulo, `<table style="width:100%;border-collapse:collapse;font-size:12px">
        <thead><tr><th style="text-align:left;padding:5px 10px;color:var(--text3);font-size:10px">COMPRESOR</th><th style="text-align:left;padding:5px 10px;color:var(--text3);font-size:10px">ESTADO</th><th style="text-align:left;padding:5px 10px;color:var(--text3);font-size:10px">SUBESTACIÓN</th></tr></thead>
        <tbody>${s.items.map(it => `<tr style="border-top:1px solid var(--border)"><td style="padding:5px 10px;font-weight:700">${esc(it.nombre)}</td><td style="padding:5px 10px">${chip(r[it.col])}</td><td style="padding:5px 10px">${esc(r[it.colSub] || '—')}</td></tr>`).join('')}</tbody></table>`);
    }
    const valor = (it) => s.tipo === 'temperatura'
      ? `<b>${r[it.col] !== undefined && r[it.col] !== '' ? esc(r[it.col]) + ' °C' : '—'}</b>` : chip(r[it.col]);
    return caja(s.titulo, `<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr))">${s.items.map(it =>
      `<div style="padding:7px 10px;border-left:1px solid var(--border);font-size:12px"><div style="color:var(--text3);font-size:10px;text-transform:uppercase;letter-spacing:.3px;margin-bottom:3px">${esc(it.nombre)}</div>${valor(it)}</div>`).join('')}</div>`);
  }).join('');
  const titulo = `Entrega de Turno — ${esc(r.Codigo)}`;
  return `
    ${conTitulo ? `<h1 style="color:var(--brand);font-size:18px;text-align:center;margin-bottom:6px">${titulo}</h1>` : ''}
    <div style="${conTitulo ? 'text-align:center;' : ''}font-size:13px;color:var(--text2);margin-bottom:14px">
      <b>${esc(OPERACIONES[operacionActual]?.nombre || '')}</b> &nbsp;·&nbsp; ${esc(fmtFecha(r.Fecha))} · Turno ${esc(r.TurnoNombre)}
      &nbsp;·&nbsp; <b>Entregó:</b> ${esc(r.EntregadoPor || '—')} &nbsp;·&nbsp; <b>Recibió:</b> ${esc(r.RecibidoPor || '—')}
    </div>
    <div style="${conTitulo ? 'text-align:center;' : ''}font-size:12px;color:var(--text2);margin-bottom:12px">Compresores — ${esc(_esTextoConteo(_seccionesEntregaSala(operacionActual).filter(s => s.tipo === 'compresor').flatMap(s => s.items.map(it => r[it.col]))))}</div>
    ${secciones}
    ${r.Novedades ? caja('Novedades del turno', `<div style="padding:8px 10px;font-size:12px;white-space:pre-wrap">${esc(r.Novedades)}</div>`) : ''}
  `;
}

function verEntregaSala(codigo) {
  const r = allEntregasSala.find(x => x.Codigo === codigo);
  if (!r) return;
  const overlay = document.createElement('div');
  overlay.className = 'ventana-fondo';
  overlay.innerHTML = `
    <div class="ventana-caja alta" style="max-width:720px">
      <div class="cabecera-ventana">
        <span>Entrega de Turno — ${esc(r.Codigo)}</span>
        <button type="button" class="ventana-cerrar" aria-label="Cerrar" data-onclick="_quitarCercano(this, '.ventana-fondo')">✕</button>
      </div>
      <div class="relleno-20">${_construirHtmlEntregaSala(r, false)}</div>
    </div>`;
  overlay.addEventListener('click', (ev) => { if (ev.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  _ventanaAccesible(overlay);
}

function exportarEntregaSalaPDF(codigo) {
  const r = allEntregasSala.find(x => x.Codigo === codigo);
  if (!r) return;
  const ventana = _esNavegadorMovil() ? null : window.open('', '_blank');
  const htmlTexto = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<title>Entrega de Turno — ${esc(r.Codigo)}${OPERACIONES[operacionActual] ? ' — ' + esc(OPERACIONES[operacionActual].nombre) : ''}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;color:var(--text);margin:0;padding:24px}
  @media print{body{padding:0}}
</style></head><body>
${_construirHtmlEntregaSala(r)}
<script>window.onload=()=>window.print()<\/script>
</body></html>`;
  _entregarDocumentoImprimible(htmlTexto, ventana, _mensajeEntregaTurno(r));
}

async function eliminarEntregaSala(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar entregas de turno.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar esta entrega de turno?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar entrega', peligro: true }))) return;
  const fila = allEntregasSala.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.entregaTurnoSala, _columnasEntregaSala(operacionActual));
    await _marcarFilaEliminada(SH.entregaTurnoSala, colsHoja, fila);
    _invalidarCacheHoja(SH.entregaTurnoSala);
    // Solo se recarga la lista: el formulario puede estar a medio llenar.
    allEntregasSala = await _cargarReportesTecnicos('es', SH.entregaTurnoSala);
    renderTablaEntregasSala();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

/* ══════════════════════════════════════════════
   REPORTE DE SECADORES — solo Zipaquirá.
   Calcado del formulario "Seguimiento secadores".
   La Torre derecha pide S0 Adsorption + SOLO uno de
   los otros 4 parámetros (el que elija el técnico,
   igual que el control Smart Line real); la Torre
   izquierda y los Datos generales son campos fijos.
══════════════════════════════════════════════ */
let allReportesSecadores = [];

function _siguienteCodigoReporteSecador() {
  return _codigoConsecutivoUnico('RS', allReportesSecadores, 4);
}

/** Arma el HTML de los campos fijos (Torre izquierda + Datos generales),
 *  agrupados igual que los demás formularios de este módulo — incluye al
 *  final el único campo opcional del formulario (PA). */
function _htmlCamposFijosReporteSecador(existente) {
  const grupos = [];
  REPORTE_SECADORES_CAMPOS.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  // PA va al final del grupo "Datos generales".
  grupos.find(g => g.nombre === 'Datos generales').campos.push(REPORTE_SECADORES_CAMPO_OPCIONAL);
  return grupos.map(g => `
    <div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px">
      <div class="titulo-grupo">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
        ${g.campos.map(c => `<div class="field">
          <label for="rs_${c.id}">${esc(c.label)}${c.id === 'pa' ? '' : ' *'}</label>
          <input id="rs_${c.id}" placeholder="${esc(c.label)}" value="${esc(existente?.[c.col] || '')}">
          ${c.hint ? `<div style="font-size:11px;color:var(--text3);margin-top:2px">${esc(c.hint)}</div>` : ''}
        </div>`).join('')}
      </div>
    </div>`).join('');
}

/** Arma el HTML de los campos del panel Friulair/Emergencia — mismo patrón
 *  agrupado que los demás formularios de este módulo. */
function _htmlCamposReporteSecadorFriulair(existente) {
  const grupos = [];
  REPORTE_SECADORES_CAMPOS_FRIULAIR.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  return grupos.map(g => `
    <div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px">
      <div class="titulo-grupo">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
        ${g.campos.map(c => `<div class="field">
          <label for="rs_${c.id}">${esc(c.label)} *</label>
          <input id="rs_${c.id}" placeholder="${esc(c.label)}" value="${esc(existente?.[c.col] || '')}">
        </div>`).join('')}
      </div>
    </div>`).join('');
}

/** Muestra el bloque HOC (Smart Line) o Friulair/Emergencia según el
 *  secador elegido — cada familia tiene un panel de control y mediciones
 *  totalmente distintos. */
function _actualizarBloqueSecador() {
  const secador = document.getElementById('rs_secador').value;
  const esFriulair = esSecadorFriulair(secador);
  document.getElementById('rs_modoCicloWrap').style.display = (secador && !esFriulair) ? '' : 'none';
  document.getElementById('rs_bloqueHOC').style.display = (secador && !esFriulair) ? '' : 'none';
  document.getElementById('rs_bloqueFriulair').innerHTML = (secador && esFriulair) ? _htmlCamposReporteSecadorFriulair(null) : '';
}

/** Al elegir el otro parámetro de la torre derecha, su campo dice cuál es. */
function rsCambiarParametroTorreDerecha(select) {
  document.getElementById('rs_torreDerechaValorSecundarioLabel').textContent = (select.value || 'Otro parámetro') + ' [min]';
}

async function inicializarReporteSecadores() {
  document.getElementById('rs_tecnico').value = '';
  _llenarTecnicosReporte('rs', TECNICOS_REPORTE_SECADORES, false);
  document.getElementById('rs_tecnicoOtroWrap').style.display = 'none';
  document.getElementById('rs_tecnicoOtro').value = '';
  document.getElementById('rs_hora').innerHTML = '<option value="">Seleccionar...</option>' +
    HORAS_REPORTE_SECADOR.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');
  _prepararHoraFechaReporte('rs');
  document.getElementById('rs_secador').innerHTML = _opcionesEquiposReporte('secadores');
  document.getElementById('rs_torreDerechaParametro').innerHTML = '<option value="">Seleccionar...</option>' +
    TORRE_DERECHA_PARAMETROS.map(p => `<option value="${esc(p)}">${esc(p)}</option>`).join('');

  document.getElementById('rs_fecha').value = _isoLocal(new Date());
  document.getElementById('rs_secador').value = '';
  document.getElementById('rs_modoCiclo').value = '';
  document.getElementById('rs_s0Adsorption').value = '';
  document.getElementById('rs_torreDerechaValorSecundario').value = '';
  document.getElementById('rs_torreDerechaValorSecundarioLabel').textContent = 'Otro parámetro [min] *';
  document.getElementById('rs_msg').textContent = '';
  document.getElementById('rs_camposFijos').innerHTML = _htmlCamposFijosReporteSecador(null);
  _actualizarBloqueSecador();

  _inicializarFiltroFechaReporte('rs');
  _onCambioHoraReporte('rs');
  const wrap = document.getElementById('rs_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando reportes...</div>';
  try {
    await asegurarHoja(SH.reporteSecadores, REPORTE_SECADORES_COLS);
    allReportesSecadores = await _cargarReportesTecnicos('rs', SH.reporteSecadores);
    renderTablaReportesSecadores();
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

function renderTablaReportesSecadores() { _tablaReporteTecnico(REPORTES_TECNICOS_DEF.secadores); }

/** Guarda un reporte — misma validación numérica que Reporte de Compresores
 *  (número con punto, no coma) para todos los campos obligatorios; PA (solo
 *  en secadores HOC) es el único que puede quedar vacío. Los secadores
 *  Friulair/Emergencia usan un panel distinto (ver esSecadorFriulair) con
 *  su propio set de campos, todos obligatorios. */
async function guardarReporteSecador() {
  const msg = document.getElementById('rs_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde
  const tecnico = _tecnicoElegidoReporte('rs');
  let fecha = document.getElementById('rs_fecha').value;
  const hora = document.getElementById('rs_hora').value;
  const secador = document.getElementById('rs_secador').value;

  if (!tecnico || !fecha || (_conHoraReporte() && !hora) || !secador) {
    msg.textContent = `Completa todos los campos: técnico, fecha, ${_conHoraReporte() ? 'hora y ' : 'y '}secador.`;
    return;
  }

  const horaFecha = _horaFechaParaGuardar('rs', hora, fecha);
  if (horaFecha.error) { msg.style.color = 'var(--danger)'; msg.textContent = horaFecha.error; return; }
  fecha = horaFecha.fecha;

  const porColumna = {};
  const esFriulair = esSecadorFriulair(secador);

  if (esFriulair) {
    for (const c of REPORTE_SECADORES_CAMPOS_FRIULAIR) {
      const valor = document.getElementById('rs_' + c.id).value.trim();
      if (!valor || !_esNumeroDecimal(valor)) {
        msg.textContent = `El campo "${c.label}" debe tener un número (usa punto para decimales, no coma).`;
        return;
      }
      porColumna[c.col] = valor;
    }
  } else {
    const modoCiclo = document.getElementById('rs_modoCiclo').value;
    const torreDerechaParametro = document.getElementById('rs_torreDerechaParametro').value;
    const s0Adsorption = document.getElementById('rs_s0Adsorption').value.trim();
    const torreDerechaValorSecundario = document.getElementById('rs_torreDerechaValorSecundario').value.trim();

    if (!modoCiclo || !torreDerechaParametro) {
      msg.textContent = 'Completa el modo del ciclo y el parámetro de la torre derecha.';
      return;
    }
    if (!s0Adsorption || !_esNumeroDecimal(s0Adsorption)) {
      msg.textContent = 'El campo "S0 Adsorption [min]" debe tener un número (usa punto para decimales, no coma).';
      return;
    }
    if (!torreDerechaValorSecundario || !_esNumeroDecimal(torreDerechaValorSecundario)) {
      msg.textContent = `El campo "${torreDerechaParametro} [min]" debe tener un número (usa punto para decimales, no coma).`;
      return;
    }

    for (const c of REPORTE_SECADORES_CAMPOS) {
      const valor = document.getElementById('rs_' + c.id).value.trim();
      if (!valor || !_esNumeroDecimal(valor)) {
        msg.textContent = `El campo "${c.label}" debe tener un número (usa punto para decimales, no coma).`;
        return;
      }
      porColumna[c.col] = valor;
    }
    // PA es opcional — solo se valida como número SI se llenó.
    const pa = document.getElementById('rs_pa').value.trim();
    if (pa && !_esNumeroDecimal(pa)) {
      msg.textContent = 'El campo "PA: Presión tanques [bar]" debe ser un número (usa punto para decimales, no coma).';
      return;
    }
    porColumna.PA = pa;
    Object.assign(porColumna, {
      ModoCiclo: modoCiclo, TorreDerechaParametro: torreDerechaParametro,
      S0Adsorption: s0Adsorption, TorreDerechaValorSecundario: torreDerechaValorSecundario,
    });
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  let guardado = false;
  try {
    // Antes de guardar: una lectura de horometro que baja o que pega un
    // salto enorme casi siempre es un tecleo malo, y estas horas mueven
    // las barras del cronograma y disparan las ordenes de trabajo.
    if (!(await _confirmarHorometro(secador, porColumna.FHrS))) { msg.textContent = ''; return; }

    const colsHoja = await asegurarHoja(SH.reporteSecadores, REPORTE_SECADORES_COLS);
    const codigo = _siguienteCodigoReporteSecador();
    Object.assign(porColumna, {
      Codigo: codigo, Fecha: fecha, Hora: horaFecha.hora, Tecnico: tecnico, Secador: secador,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    });
    const valores = colsHoja.map(col => porColumna[col] ?? '');
    await appendHoja(SH.reporteSecadores, [valores]);
    _invalidarCacheHoja(SH.reporteSecadores);
    guardado = _borradorReporteGuardado('secadores');

    // Las horas del reporte alimentan "Horas de Operación de Equipos".
    const _eqHoras = await _sincronizarHorasDesdeReporte(secador, porColumna.FHrS);
    await inicializarReporteSecadores();
    msg.style.color = 'var(--estado-ok-tx)';
    msg.textContent = 'Reporte guardado correctamente.' + (_eqHoras ? ` Horas de ${_eqHoras} actualizadas.` : '');
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarReporteSecador(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar reportes.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este reporte de secador?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar reporte', peligro: true }))) return;
  const fila = allReportesSecadores.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.reporteSecadores, REPORTE_SECADORES_COLS);
    await _marcarFilaEliminada(SH.reporteSecadores, colsHoja, fila);
    _invalidarCacheHoja(SH.reporteSecadores);
    await inicializarReporteSecadores();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

/** HTML de un reporte (misma estructura para la vista en pantalla y el PDF).
 *  Usa la lista combinada HOC+Friulair y descarta los grupos sin datos, ya
 *  que cada fila solo trae lleno el bloque de la familia que se reportó. */
function _construirHtmlReporteSecador(r, conTitulo) {
  const grupos = _agruparCamposReporte(REPORTE_SECADORES_CAMPOS.concat(REPORTE_SECADORES_CAMPOS_FRIULAIR));
  grupos.find(g => g.nombre === 'Datos generales').campos.push(REPORTE_SECADORES_CAMPO_OPCIONAL);
  // Torre derecha va como su propio grupo, primero, con S0 + el parámetro
  // que se haya elegido.
  const torreDerecha = { nombre: 'Torre derecha', campos: [
    { label: 'S0 Adsorption [min]', col: 'S0Adsorption' },
    { label: (r.TorreDerechaParametro || 'Otro parámetro') + ' [min]', col: 'TorreDerechaValorSecundario' },
  ] };
  return _htmlDocumentoReporte(REPORTES_TECNICOS_DEF.secadores, r, conTitulo, _htmlGruposReporte([torreDerecha, ...grupos], r));
}

function verReporteSecador(codigo) { _verReporteTecnico(REPORTES_TECNICOS_DEF.secadores, codigo); }

function exportarReporteSecadorPDF(codigo) { _pdfReporteTecnico(REPORTES_TECNICOS_DEF.secadores, codigo); }

/* ══════════════════════════════════════════════
   REPORTE DE DRYCOOLERS — solo Zipaquirá.
   Calcado del formulario "Seguimiento Drycoolers".
══════════════════════════════════════════════ */
let allReportesDrycoolers = [];

function _htmlCamposReporteDrycooler(existente) {
  const grupos = [];
  REPORTE_DRYCOOLERS_CAMPOS.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  return grupos.map(g => `
    <div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px">
      <div class="titulo-grupo">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
        ${g.campos.map(c => `<div class="field">
          <label for="rd_${c.id}">${esc(c.label)}</label>
          <input id="rd_${c.id}" placeholder="${esc(c.label)}" value="${esc(existente?.[c.col] || '')}">
          ${c.hint ? `<div style="font-size:11px;color:var(--text3);margin-top:2px">${esc(c.hint)}</div>` : ''}
        </div>`).join('')}
      </div>
    </div>`).join('');
}

function _siguienteCodigoReporteDrycooler() {
  return _codigoConsecutivoUnico('RD', allReportesDrycoolers, 4);
}

async function inicializarReporteDrycoolers() {
  document.getElementById('rd_tecnico').value = '';
  _llenarTecnicosReporte('rd', TECNICOS_REPORTE_DRYCOOLERS, true);
  document.getElementById('rd_hora').innerHTML = '<option value="">Seleccionar...</option>' +
    HORAS_REPORTE_DRYCOOLER.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');
  _prepararHoraFechaReporte('rd');
  document.getElementById('rd_drycooler').innerHTML = _opcionesEquiposReporte('drycoolers');

  document.getElementById('rd_fecha').value = _isoLocal(new Date());
  document.getElementById('rd_tecnicoOtroWrap').style.display = 'none';
  document.getElementById('rd_tecnicoOtro').value = '';
  document.getElementById('rd_adiabatico').value = '';
  document.getElementById('rd_entalpico').value = '';
  document.getElementById('rd_bombaRecirculacion').value = '';
  document.getElementById('rd_observaciones').value = '';
  document.getElementById('rd_msg').textContent = '';
  document.getElementById('rd_camposMediciones').innerHTML = _htmlCamposReporteDrycooler(null);

  _inicializarFiltroFechaReporte('rd');
  _onCambioHoraReporte('rd');
  const wrap = document.getElementById('rd_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando reportes...</div>';
  try {
    await asegurarHoja(SH.reporteDrycoolers, REPORTE_DRYCOOLERS_COLS);
    allReportesDrycoolers = await _cargarReportesTecnicos('rd', SH.reporteDrycoolers);
    renderTablaReportesDrycoolers();
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

function renderTablaReportesDrycoolers() { _tablaReporteTecnico(REPORTES_TECNICOS_DEF.drycoolers); }

/** Guarda un reporte — misma validación numérica que los demás reportes
 *  técnicos (punto decimal, no coma) para los 7 campos de medición; los
 *  selects (Adiabático, Entálpico, Bomba) y Observaciones se validan aparte. */
async function guardarReporteDrycooler() {
  const msg = document.getElementById('rd_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde
  const tecnico = document.getElementById('rd_tecnico').value;
  const tecnicoOtro = document.getElementById('rd_tecnicoOtro').value.trim();
  let fecha = document.getElementById('rd_fecha').value;
  const hora = document.getElementById('rd_hora').value;
  const drycooler = document.getElementById('rd_drycooler').value;
  const adiabatico = document.getElementById('rd_adiabatico').value;
  const entalpico = document.getElementById('rd_entalpico').value;
  const bombaRecirculacion = document.getElementById('rd_bombaRecirculacion').value;
  const observaciones = document.getElementById('rd_observaciones').value.trim();

  if (!tecnico || (tecnico === 'Otras' && !tecnicoOtro) || !fecha || (_conHoraReporte() && !hora) || !drycooler || !adiabatico || !entalpico || !bombaRecirculacion) {
    msg.textContent = `Completa todos los campos: técnico, fecha, ${_conHoraReporte() ? 'hora, ' : ''}drycooler, adiabático, entálpico y bomba de recirculación.`;
    return;
  }

  const horaFecha = _horaFechaParaGuardar('rd', hora, fecha);
  if (horaFecha.error) { msg.style.color = 'var(--danger)'; msg.textContent = horaFecha.error; return; }
  fecha = horaFecha.fecha;

  const porColumna = {};
  for (const c of REPORTE_DRYCOOLERS_CAMPOS) {
    const valor = document.getElementById('rd_' + c.id).value.trim();
    if (!valor || !_esNumeroDecimal(valor)) {
      msg.textContent = `El campo "${c.label}" debe tener un número (usa punto para decimales, no coma).`;
      return;
    }
    porColumna[c.col] = valor;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  let guardado = false;
  try {
    const colsHoja = await asegurarHoja(SH.reporteDrycoolers, REPORTE_DRYCOOLERS_COLS);
    const codigo = _siguienteCodigoReporteDrycooler();
    Object.assign(porColumna, {
      Codigo: codigo, Fecha: fecha, Hora: horaFecha.hora, Tecnico: tecnico, TecnicoOtro: tecnico === 'Otras' ? tecnicoOtro : '',
      Drycooler: drycooler, Adiabatico: adiabatico, Entalpico: entalpico, BombaRecirculacion: bombaRecirculacion,
      Observaciones: observaciones,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    });
    const valores = colsHoja.map(col => porColumna[col] ?? '');
    await appendHoja(SH.reporteDrycoolers, [valores]);
    _invalidarCacheHoja(SH.reporteDrycoolers);
    guardado = _borradorReporteGuardado('drycoolers');

    await inicializarReporteDrycoolers();
    msg.style.color = 'var(--estado-ok-tx)'; msg.textContent = 'Reporte guardado correctamente.';
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarReporteDrycooler(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar reportes.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este reporte de drycooler?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar reporte', peligro: true }))) return;
  const fila = allReportesDrycoolers.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.reporteDrycoolers, REPORTE_DRYCOOLERS_COLS);
    await _marcarFilaEliminada(SH.reporteDrycoolers, colsHoja, fila);
    _invalidarCacheHoja(SH.reporteDrycoolers);
    await inicializarReporteDrycoolers();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

function _construirHtmlReporteDrycooler(r, conTitulo) {
  const estados = { nombre: 'Estado del equipo', campos: [
    { label: 'Adiabático', col: 'Adiabatico' },
    { label: 'Entálpico', col: 'Entalpico' },
    { label: 'Bomba de recirculación', col: 'BombaRecirculacion' },
  ] };
  return _htmlDocumentoReporte(REPORTES_TECNICOS_DEF.drycoolers, r, conTitulo,
    _htmlGruposReporte([..._agruparCamposReporte(REPORTE_DRYCOOLERS_CAMPOS), estados], r)
    + _htmlBloqueTextoReporte('Observaciones', r.Observaciones, false));
}

function verReporteDrycooler(codigo) { _verReporteTecnico(REPORTES_TECNICOS_DEF.drycoolers, codigo); }

function exportarReporteDrycoolerPDF(codigo) { _pdfReporteTecnico(REPORTES_TECNICOS_DEF.drycoolers, codigo); }

/* ══════════════════════════════════════════════
   REPORTE DE EQUIPOS DE DECORADO — solo Zipaquirá.
   Calcado del formulario "Seguimiento Equipos de
   Decorado" (compresor FS Curtis).
══════════════════════════════════════════════ */
let allReportesDecorado = [];

function _htmlCamposReporteDecorado(existente) {
  const grupos = [];
  REPORTE_DECORADO_CAMPOS.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  return grupos.map(g => `
    <div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px">
      <div class="titulo-grupo">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
        ${g.campos.map(c => `<div class="field">
          <label for="rdec_${c.id}">${esc(c.label)}</label>
          <input id="rdec_${c.id}" placeholder="${esc(c.label)}" value="${esc(existente?.[c.col] || '')}">
          ${c.hint ? `<div style="font-size:11px;color:var(--text3);margin-top:2px">${esc(c.hint)}</div>` : ''}
        </div>`).join('')}
      </div>
    </div>`).join('');
}

/** Pinta las casillas de una lista de labores. `marcadas` es el texto tal
 *  cual se guarda en la hoja ("Labor A;Labor B") — las que no estén en la
 *  lista oficial (p. ej. datos históricos con un valor raro) se agregan
 *  igual, marcadas, para no perderlas al reeditar. */
function _htmlLaboresDecorado(prefijo, opciones, marcadas) {
  const puestas = String(marcadas || '').split(';').map(s => s.trim()).filter(Boolean);
  const todas = [...opciones, ...puestas.filter(p => !opciones.includes(p))];
  return todas.map((op, i) => `<label style="display:flex;align-items:center;gap:6px;font-size:13px;cursor:pointer">
    <input type="checkbox" class="${prefijo}" value="${esc(op)}" style="width:auto" ${puestas.includes(op) ? 'checked' : ''}>
    <span>${esc(op)}</span>
  </label>`).join('');
}

/** Lee las casillas marcadas de una lista de labores y las une con ";",
 *  igual que el formato del formulario original. */
function _leerLaboresDecorado(prefijo) {
  return Array.from(document.querySelectorAll('input.' + prefijo + ':checked'))
    .map(el => el.value).join(';');
}

function _siguienteCodigoReporteDecorado() {
  return _codigoConsecutivoUnico('RDEC', allReportesDecorado, 4);
}

async function inicializarReporteDecorado() {
  document.getElementById('rdec_tecnico').value = '';
  _llenarTecnicosReporte('rdec', TECNICOS_REPORTE_DECORADO, true);
  document.getElementById('rdec_hora').innerHTML = '<option value="">Seleccionar...</option>' +
    HORAS_REPORTE_DECORADO.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');
  _prepararHoraFechaReporte('rdec');
  document.getElementById('rdec_compresor').innerHTML = _opcionesEquiposReporte('decorado');
  document.getElementById('rdec_nivelAceite').innerHTML = '<option value="">Seleccionar...</option>' +
    NIVELES_ACEITE_DECORADO.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');

  document.getElementById('rdec_fecha').value = _isoLocal(new Date());
  document.getElementById('rdec_tecnicoOtroWrap').style.display = 'none';
  document.getElementById('rdec_tecnicoOtro').value = '';
  document.getElementById('rdec_msg').textContent = '';
  document.getElementById('rdec_camposMediciones').innerHTML = _htmlCamposReporteDecorado(null);
  document.getElementById('rdec_laboresCompresor').innerHTML = _htmlLaboresDecorado('rdec-lab-comp', LABORES_DECORADO_COMPRESOR, '');
  document.getElementById('rdec_laboresSecador').innerHTML   = _htmlLaboresDecorado('rdec-lab-sec',  LABORES_DECORADO_SECADOR,  '');
  document.getElementById('rdec_observaciones').value = '';

  _inicializarFiltroFechaReporte('rdec');
  _onCambioHoraReporte('rdec');
  const wrap = document.getElementById('rdec_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando reportes...</div>';
  try {
    await asegurarHoja(SH.reporteDecorado, REPORTE_DECORADO_COLS);
    allReportesDecorado = await _cargarReportesTecnicos('rdec', SH.reporteDecorado);
    renderTablaReportesDecorado();
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

function renderTablaReportesDecorado() { _tablaReporteTecnico(REPORTES_TECNICOS_DEF.decorado); }

/** Guarda un reporte — misma validación numérica que los demás reportes
 *  técnicos (punto decimal, no coma) para los 13 campos de medición. */
async function guardarReporteDecorado() {
  const msg = document.getElementById('rdec_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde
  const tecnico = document.getElementById('rdec_tecnico').value;
  const tecnicoOtro = document.getElementById('rdec_tecnicoOtro').value.trim();
  let fecha = document.getElementById('rdec_fecha').value;
  const hora = document.getElementById('rdec_hora').value;
  const compresor = document.getElementById('rdec_compresor').value;
  const nivelAceite = document.getElementById('rdec_nivelAceite').value;

  if (!tecnico || (tecnico === 'Otras' && !tecnicoOtro) || !fecha || (_conHoraReporte() && !hora) || !compresor || !nivelAceite) {
    msg.textContent = `Completa todos los campos: técnico, fecha, ${_conHoraReporte() ? 'hora, ' : ''}compresor y nivel de aceite.`;
    return;
  }

  const horaFecha = _horaFechaParaGuardar('rdec', hora, fecha);
  if (horaFecha.error) { msg.style.color = 'var(--danger)'; msg.textContent = horaFecha.error; return; }
  fecha = horaFecha.fecha;

  const porColumna = {};
  for (const c of REPORTE_DECORADO_CAMPOS) {
    const valor = document.getElementById('rdec_' + c.id).value.trim();
    if (!valor || !_esNumeroDecimal(valor)) {
      msg.textContent = `El campo "${c.label}" debe tener un número (usa punto para decimales, no coma).`;
      return;
    }
    porColumna[c.col] = valor;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  let guardado = false;
  try {
    // Antes de guardar: una lectura de horometro que baja o que pega un
    // salto enorme casi siempre es un tecleo malo, y estas horas mueven
    // las barras del cronograma y disparan las ordenes de trabajo.
    if (!(await _confirmarHorometro(compresor, porColumna.HorasTotales))) { msg.textContent = ''; return; }

    const colsHoja = await asegurarHoja(SH.reporteDecorado, REPORTE_DECORADO_COLS);
    const codigo = _siguienteCodigoReporteDecorado();
    Object.assign(porColumna, {
      Codigo: codigo, Fecha: fecha, Hora: horaFecha.hora, Tecnico: tecnico, TecnicoOtro: tecnico === 'Otras' ? tecnicoOtro : '',
      Compresor: compresor, NivelAceite: nivelAceite,
      LaboresCompresor: _leerLaboresDecorado('rdec-lab-comp'),
      LaboresSecador:   _leerLaboresDecorado('rdec-lab-sec'),
      Observaciones:    document.getElementById('rdec_observaciones').value.trim(),
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    });
    const valores = colsHoja.map(col => porColumna[col] ?? '');
    await appendHoja(SH.reporteDecorado, [valores]);
    _invalidarCacheHoja(SH.reporteDecorado);
    guardado = _borradorReporteGuardado('decorado');

    // Las horas del reporte alimentan "Horas de Operación de Equipos".
    const _eqHoras = await _sincronizarHorasDesdeReporte(compresor, porColumna.HorasTotales);
    await inicializarReporteDecorado();
    msg.style.color = 'var(--estado-ok-tx)';
    msg.textContent = 'Reporte guardado correctamente.' + (_eqHoras ? ` Horas de ${_eqHoras} actualizadas.` : '');
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarReporteDecorado(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar reportes.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este reporte de equipo de decorado?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar reporte', peligro: true }))) return;
  const fila = allReportesDecorado.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.reporteDecorado, REPORTE_DECORADO_COLS);
    await _marcarFilaEliminada(SH.reporteDecorado, colsHoja, fila);
    _invalidarCacheHoja(SH.reporteDecorado);
    await inicializarReporteDecorado();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

function _construirHtmlReporteDecorado(r, conTitulo) {
  const grupos = _agruparCamposReporte(REPORTE_DECORADO_CAMPOS);
  // Nivel de aceite se muestra como su propio dato dentro de "Sistema".
  grupos.find(g => g.nombre === 'Sistema').campos.splice(6, 0, { label: 'Nivel de aceite', col: 'NivelAceite' });
  return _htmlDocumentoReporte(REPORTES_TECNICOS_DEF.decorado, r, conTitulo, _htmlGruposReporte(grupos, r)
    + _htmlBloqueTextoReporte('Labores realizadas — Compresor', r.LaboresCompresor, true)
    + _htmlBloqueTextoReporte('Labores realizadas — Secador', r.LaboresSecador, true)
    + _htmlBloqueTextoReporte('Observaciones', r.Observaciones, false));
}

function verReporteDecorado(codigo) { _verReporteTecnico(REPORTES_TECNICOS_DEF.decorado, codigo); }

function exportarReporteDecoradoPDF(codigo) { _pdfReporteTecnico(REPORTES_TECNICOS_DEF.decorado, codigo); }

/* ══════════════════════════════════════════════
   REPORTE DE EQUIPOS DE EMERGENCIA — solo Zipaquirá.
   Calcado del formulario "Seguimiento equipos de
   emergencia" (Outsourcing Proyecto Falcón - O-I
   Zipaquirá).
══════════════════════════════════════════════ */
let allReportesEmergencia = [];

function _htmlCamposReporteEmergencia(existente, campos) {
  const grupos = [];
  campos.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  return grupos.map(g => `
    <div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px">
      <div class="titulo-grupo">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
        ${g.campos.map(c => `<div class="field">
          <label>${esc(c.label)}</label>
          ${c.tipo === 'opciones'
            ? `<select id="re_${c.id}"><option value="">Seleccionar...</option>${c.opciones.map(o =>
                `<option value="${esc(o)}"${existente?.[c.col] === o ? ' selected' : ''}>${esc(o)}</option>`).join('')}</select>`
            : `<input id="re_${c.id}" placeholder="${esc(c.label)}" value="${esc(existente?.[c.col] || '')}">`}
          ${c.hint ? `<div style="font-size:11px;color:var(--text3);margin-top:2px">${esc(c.hint)}</div>` : ''}
        </div>`).join('')}
      </div>
    </div>`).join('');
}

/** El NXD 220 y el IR tienen controladores distintos: al elegir el compresor
 *  se pintan sus campos. El IR pregunta si está en línea (Sí/No) y no lleva
 *  nivel de aceite. */
function _actualizarCamposMedicionesEmergencia() {
  const compresor = document.getElementById('re_compresor').value;
  const ir = esCompresorIR(compresor);
  document.getElementById('re_camposMediciones').innerHTML = compresor
    ? _htmlCamposReporteEmergencia(null, _camposReporteEmergencia(compresor))
    : '<div style="font-size:13px;color:var(--text3);margin-bottom:12px">Elige el compresor para ver sus campos.</div>';
  document.getElementById('re_estadoEquipoLabel').textContent = ir ? '¿Compresor en línea? *' : '¿El equipo se encuentra encendido? *';
  const estado = document.getElementById('re_estadoEquipo');
  const previo = estado.value;
  const opciones = ir ? ESTADOS_EQUIPO_IR : ESTADOS_EQUIPO_EMERGENCIA;
  estado.innerHTML = '<option value="">Seleccionar...</option>' + opciones.map(e => `<option value="${esc(e)}">${esc(e)}</option>`).join('');
  estado.value = opciones.includes(previo) ? previo : '';
  document.getElementById('re_nivelAceiteWrap').style.display = ir ? 'none' : '';
}

function _siguienteCodigoReporteEmergencia() {
  return _codigoConsecutivoUnico('RE', allReportesEmergencia, 4);
}

async function inicializarReporteEmergencia() {
  document.getElementById('re_tecnico').value = '';
  _llenarTecnicosReporte('re', TECNICOS_REPORTE_EMERGENCIA, true);
  document.getElementById('re_hora').innerHTML = '<option value="">Seleccionar...</option>' +
    HORAS_REPORTE_EMERGENCIA.map(h => `<option value="${esc(h)}">${esc(h)}</option>`).join('');
  _prepararHoraFechaReporte('re');
  document.getElementById('re_compresor').innerHTML = _opcionesEquiposReporte('emergencia');
  document.getElementById('re_estadoEquipo').value = '';
  document.getElementById('re_nivelAceite').innerHTML = '<option value="">Seleccionar...</option>' +
    NIVELES_ACEITE_EMERGENCIA.map(n => `<option value="${esc(n)}">${esc(n)}</option>`).join('');

  document.getElementById('re_fecha').value = _isoLocal(new Date());
  document.getElementById('re_tecnicoOtroWrap').style.display = 'none';
  document.getElementById('re_tecnicoOtro').value = '';
  document.getElementById('re_msg').textContent = '';
  _actualizarCamposMedicionesEmergencia();
  document.getElementById('re_camposSecador').innerHTML = REPORTE_EMERGENCIA_CAMPOS_SECADOR.map(c => `<div class="field">
      <label for="re_${c.id}">${esc(c.label)}</label>
      <input id="re_${c.id}" placeholder="${esc(c.label)}">
    </div>`).join('');
  document.getElementById('re_laboresCompresor').innerHTML = _htmlLaboresDecorado('re-lab-comp', LABORES_EMERGENCIA_COMPRESOR, '');
  document.getElementById('re_laboresSecador').innerHTML   = _htmlLaboresDecorado('re-lab-sec',  LABORES_EMERGENCIA_SECADOR,  '');
  document.getElementById('re_insumosUtilizados').value = '';
  document.getElementById('re_observaciones').value = '';
  document.getElementById('re_observacionesSecador').value = '';

  _inicializarFiltroFechaReporte('re');
  _onCambioHoraReporte('re');
  const wrap = document.getElementById('re_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando reportes...</div>';
  try {
    await asegurarHoja(SH.reporteEmergencia, REPORTE_EMERGENCIA_COLS);
    allReportesEmergencia = await _cargarReportesTecnicos('re', SH.reporteEmergencia);
    renderTablaReportesEmergencia();
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

function renderTablaReportesEmergencia() { _tablaReporteTecnico(REPORTES_TECNICOS_DEF.emergencia); }

/** Guarda un reporte — misma validación numérica que los demás reportes
 *  técnicos (punto decimal, no coma) para los campos de medición del
 *  compresor elegido; los de texto y los de lista solo tienen que estar
 *  llenos. */
async function guardarReporteEmergencia() {
  const msg = document.getElementById('re_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde
  const tecnico = document.getElementById('re_tecnico').value;
  const tecnicoOtro = document.getElementById('re_tecnicoOtro').value.trim();
  let fecha = document.getElementById('re_fecha').value;
  const hora = document.getElementById('re_hora').value;
  const compresor = document.getElementById('re_compresor').value;
  const estadoEquipo = document.getElementById('re_estadoEquipo').value;
  const ir = esCompresorIR(compresor);
  const nivelAceite = ir ? '' : document.getElementById('re_nivelAceite').value;

  if (!tecnico || (tecnico === 'Otras' && !tecnicoOtro) || !fecha || (_conHoraReporte() && !hora) || !compresor || !estadoEquipo || (!ir && !nivelAceite)) {
    msg.textContent = ir
      ? `Completa todos los campos: técnico, fecha, ${_conHoraReporte() ? 'hora, ' : ''}compresor y si el compresor está en línea.`
      : `Completa todos los campos: técnico, fecha, ${_conHoraReporte() ? 'hora, ' : ''}compresor, estado del equipo y nivel de aceite.`;
    return;
  }

  const horaFecha = _horaFechaParaGuardar('re', hora, fecha);
  if (horaFecha.error) { msg.style.color = 'var(--danger)'; msg.textContent = horaFecha.error; return; }
  fecha = horaFecha.fecha;

  const porColumna = {};
  for (const c of _camposReporteEmergencia(compresor)) {
    const valor = document.getElementById('re_' + c.id).value.trim();
    if (c.tipo === 'texto' || c.tipo === 'opciones') {
      if (!valor) { msg.textContent = `Completa el campo "${c.label}".`; return; }
    } else if (!valor || !_esNumeroDecimal(valor)) {
      msg.textContent = `El campo "${c.label}" debe tener un número (usa punto para decimales, no coma).`;
      return;
    }
    porColumna[c.col] = valor;
  }

  // Secador: opcional — solo se valida como número lo que sí se llenó.
  for (const c of REPORTE_EMERGENCIA_CAMPOS_SECADOR) {
    const valor = document.getElementById('re_' + c.id).value.trim();
    if (valor && !_esNumeroDecimal(valor)) {
      msg.textContent = `El campo del secador "${c.label}" debe tener un número (usa punto para decimales, no coma).`;
      return;
    }
    porColumna[c.col] = valor;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  let guardado = false;
  try {
    // Antes de guardar: una lectura de horometro que baja o que pega un
    // salto enorme casi siempre es un tecleo malo, y estas horas mueven
    // las barras del cronograma y disparan las ordenes de trabajo.
    if (!(await _confirmarHorometro(compresor, porColumna.RunTime))) { msg.textContent = ''; return; }

    const colsHoja = await asegurarHoja(SH.reporteEmergencia, REPORTE_EMERGENCIA_COLS);
    const codigo = _siguienteCodigoReporteEmergencia();
    Object.assign(porColumna, {
      Codigo: codigo, Fecha: fecha, Hora: horaFecha.hora, Tecnico: tecnico, TecnicoOtro: tecnico === 'Otras' ? tecnicoOtro : '',
      Compresor: compresor, EstadoEquipo: estadoEquipo, NivelAceite: nivelAceite,
      LaboresCompresor: _leerLaboresDecorado('re-lab-comp'),
      LaboresSecador:   _leerLaboresDecorado('re-lab-sec'),
      InsumosUtilizados:     document.getElementById('re_insumosUtilizados').value.trim(),
      Observaciones:         document.getElementById('re_observaciones').value.trim(),
      ObservacionesSecador:  document.getElementById('re_observacionesSecador').value.trim(),
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    });
    const valores = colsHoja.map(col => porColumna[col] ?? '');
    await appendHoja(SH.reporteEmergencia, [valores]);
    _invalidarCacheHoja(SH.reporteEmergencia);
    guardado = _borradorReporteGuardado('emergencia');

    // Las horas del reporte alimentan "Horas de Operación de Equipos".
    const _eqHoras = await _sincronizarHorasDesdeReporte(compresor, porColumna.RunTime);
    await inicializarReporteEmergencia();
    msg.style.color = 'var(--estado-ok-tx)';
    msg.textContent = 'Reporte guardado correctamente.' + (_eqHoras ? ` Horas de ${_eqHoras} actualizadas.` : '');
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarReporteEmergencia(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar reportes.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este reporte de equipo de emergencia?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar reporte', peligro: true }))) return;
  const fila = allReportesEmergencia.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.reporteEmergencia, REPORTE_EMERGENCIA_COLS);
    await _marcarFilaEliminada(SH.reporteEmergencia, colsHoja, fila);
    _invalidarCacheHoja(SH.reporteEmergencia);
    await inicializarReporteEmergencia();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

function _construirHtmlReporteEmergencia(r, conTitulo) {
  const formatoIR = _reporteEmergenciaEnFormatoIR(r);
  const grupos = _agruparCamposReporte(formatoIR ? REPORTE_EMERGENCIA_CAMPOS_IR : REPORTE_EMERGENCIA_CAMPOS);
  if (formatoIR) {
    // Como en su formato, lo primero es si el compresor está en línea.
    grupos[0].campos.unshift({ label: '¿Compresor en línea?', col: 'EstadoEquipo' });
  } else {
    // Estado del equipo y Nivel de aceite se muestran dentro de "Sistema".
    const grupoSistema = grupos.find(g => g.nombre === 'Sistema');
    grupoSistema.campos.unshift({ label: '¿El equipo se encuentra encendido?', col: 'EstadoEquipo' });
    grupoSistema.campos.splice(18, 0, { label: 'Nivel de aceite', col: 'NivelAceite' });
  }
  grupos.push({ nombre: 'Secador', campos: REPORTE_EMERGENCIA_CAMPOS_SECADOR });
  return _htmlDocumentoReporte(REPORTES_TECNICOS_DEF.emergencia, r, conTitulo, _htmlGruposReporte(grupos, r)
    + _htmlBloqueTextoReporte('Labores realizadas — Compresor', r.LaboresCompresor, true)
    + _htmlBloqueTextoReporte('Labores realizadas — Secador', r.LaboresSecador, true)
    + _htmlBloqueTextoReporte('Insumos utilizados', r.InsumosUtilizados, false)
    + _htmlBloqueTextoReporte('Observaciones — Compresor', r.Observaciones, false)
    + _htmlBloqueTextoReporte('Observaciones — Secador', r.ObservacionesSecador, false));
}

function verReporteEmergencia(codigo) { _verReporteTecnico(REPORTES_TECNICOS_DEF.emergencia, codigo); }

function exportarReporteEmergenciaPDF(codigo) { _pdfReporteTecnico(REPORTES_TECNICOS_DEF.emergencia, codigo); }

/* ══════════════════════════════════════════════
   REPORTE DE PRESIÓN Y TEMPERATURA DE DRYCOOLER —
   solo Zipaquirá. Calcado del formulario "Presiones
   y temperatura de Drycooler" — corto: sin hora ni
   selección de equipo, solo fecha + técnico + 5
   mediciones.
══════════════════════════════════════════════ */
let allReportesPresionDrycooler = [];

function _htmlCamposReportePresionDrycooler(existente) {
  return `<div style="border-top:1px solid var(--border);padding-top:12px;margin-bottom:12px">
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(200px,1fr));gap:10px">
      ${REPORTE_PRESION_DRYCOOLER_CAMPOS.map(c => `<div class="field">
        <label for="rpd_${c.id}">${esc(c.label)} *</label>
        <input id="rpd_${c.id}" placeholder="${esc(c.label)}" value="${esc(existente?.[c.col] || '')}">
      </div>`).join('')}
    </div>
  </div>`;
}

function _siguienteCodigoReportePresionDrycooler() {
  return _codigoConsecutivoUnico('RPD', allReportesPresionDrycooler, 4);
}

async function inicializarReportePresionDrycooler() {
  document.getElementById('rpd_tecnico').value = '';
  _llenarTecnicosReporte('rpd', TECNICOS_REPORTE_PRESION_DRYCOOLER, false);
  document.getElementById('rpd_tecnicoOtroWrap').style.display = 'none';
  document.getElementById('rpd_tecnicoOtro').value = '';

  document.getElementById('rpd_fecha').value = _isoLocal(new Date());
  document.getElementById('rpd_msg').textContent = '';
  document.getElementById('rpd_camposMediciones').innerHTML = _htmlCamposReportePresionDrycooler(null);

  _inicializarFiltroFechaReporte('rpd');
  const wrap = document.getElementById('rpd_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando reportes...</div>';
  try {
    await asegurarHoja(SH.reportePresionDrycooler, REPORTE_PRESION_DRYCOOLER_COLS);
    allReportesPresionDrycooler = await _cargarReportesTecnicos('rpd', SH.reportePresionDrycooler);
    renderTablaReportesPresionDrycooler();
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

function renderTablaReportesPresionDrycooler() { _tablaReporteTecnico(REPORTES_TECNICOS_DEF.presiondrycooler); }

async function guardarReportePresionDrycooler() {
  const msg = document.getElementById('rpd_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde
  const fecha = document.getElementById('rpd_fecha').value;
  const tecnico = _tecnicoElegidoReporte('rpd');

  if (!fecha || !tecnico) {
    msg.textContent = 'Completa todos los campos: fecha y quien realiza el reporte.';
    return;
  }

  const porColumna = {};
  for (const c of REPORTE_PRESION_DRYCOOLER_CAMPOS) {
    const valor = document.getElementById('rpd_' + c.id).value.trim();
    if (!valor || !_esNumeroDecimal(valor)) {
      msg.textContent = `El campo "${c.label}" debe tener un número (usa punto para decimales, no coma).`;
      return;
    }
    porColumna[c.col] = valor;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  let guardado = false;
  try {
    const colsHoja = await asegurarHoja(SH.reportePresionDrycooler, REPORTE_PRESION_DRYCOOLER_COLS);
    const codigo = _siguienteCodigoReportePresionDrycooler();
    Object.assign(porColumna, {
      Codigo: codigo, Fecha: fecha, Tecnico: tecnico,
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    });
    const valores = colsHoja.map(col => porColumna[col] ?? '');
    await appendHoja(SH.reportePresionDrycooler, [valores]);
    _invalidarCacheHoja(SH.reportePresionDrycooler);
    guardado = _borradorReporteGuardado('presiondrycooler');

    await inicializarReportePresionDrycooler();
    msg.style.color = 'var(--estado-ok-tx)'; msg.textContent = 'Reporte guardado correctamente.';
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarReportePresionDrycooler(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar reportes.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este reporte de presión?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar reporte', peligro: true }))) return;
  const fila = allReportesPresionDrycooler.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.reportePresionDrycooler, REPORTE_PRESION_DRYCOOLER_COLS);
    await _marcarFilaEliminada(SH.reportePresionDrycooler, colsHoja, fila);
    _invalidarCacheHoja(SH.reportePresionDrycooler);
    await inicializarReportePresionDrycooler();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

function _construirHtmlReportePresionDrycooler(r, conTitulo) {
  return _htmlDocumentoReporte(REPORTES_TECNICOS_DEF.presiondrycooler, r, conTitulo,
    _htmlGruposReporte([{ nombre: 'Mediciones', campos: REPORTE_PRESION_DRYCOOLER_CAMPOS }], r));
}

function verReportePresionDrycooler(codigo) { _verReporteTecnico(REPORTES_TECNICOS_DEF.presiondrycooler, codigo); }

function exportarReportePresionDrycoolerPDF(codigo) { _pdfReporteTecnico(REPORTES_TECNICOS_DEF.presiondrycooler, codigo); }

/* ══════════════════════════════════════════════
   REPORTE DE MÁQUINAS DE FORMACIÓN — solo Zipaquirá.
   Qué referencia de botella corre cada máquina (E1–E4, F1–F3), en qué
   sección, con cuántas cavidades y a qué velocidad.
══════════════════════════════════════════════ */
let allReportesMaquinasFormacion = [];

function _siguienteCodigoReporteMaquinasFormacion() {
  return _codigoConsecutivoUnico('RMF', allReportesMaquinasFormacion, 4);
}

/** La sección depende de la máquina: la lista va del 1 al número de
 *  secciones de esa máquina. Una máquina nueva sin ese número todavía pide
 *  la sección escrita a mano. */
function _actualizarSeccionesMaquinaFormacion() {
  const maquina = document.getElementById('rmf_maquina').value;
  const total = _seccionesMaquinaFormacion(maquina);
  const wrap = document.getElementById('rmf_seccionWrap');
  if (!maquina) {
    wrap.innerHTML = '<select id="rmf_seccion" disabled><option value="">Elige primero la máquina</option></select>';
  } else if (total) {
    wrap.innerHTML = '<select id="rmf_seccion"><option value="">Seleccionar...</option>'
      + Array.from({ length: total }, (_, i) => `<option value="${i + 1}">${i + 1}</option>`).join('') + '</select>';
  } else {
    wrap.innerHTML = '<input id="rmf_seccion" placeholder="Sección">'
      + '<div style="font-size:11px;color:var(--text3);margin-top:2px">Las secciones de esta máquina todavía no están definidas: escríbela.</div>';
  }
}

async function inicializarReporteMaquinasFormacion() {
  const opciones = lista => '<option value="">Seleccionar...</option>' + lista.map(x => `<option value="${esc(x)}">${esc(x)}</option>`).join('');
  document.getElementById('rmf_tecnico').value = '';
  _llenarTecnicosReporte('rmf', TECNICOS_REPORTE_MAQUINAS_FORMACION, true);
  // Sin lista de máquinas de la sede (Perú), la máquina se escribe.
  const maquinas = MAQUINAS_FORMACION_POR_SEDE[operacionActual];
  document.getElementById('rmf_maquinaWrap').innerHTML = maquinas
    ? `<select id="rmf_maquina" data-onchange="_actualizarSeccionesMaquinaFormacion()">${opciones(maquinas)}</select>`
    : '<input id="rmf_maquina" placeholder="Nombre de la máquina" data-oninput="_actualizarSeccionesMaquinaFormacion()">';
  document.getElementById('rmf_cavidades').innerHTML = opciones(CAVIDADES_MAQUINAS_FORMACION);
  const ahora = new Date();
  document.getElementById('rmf_fecha').value = _isoLocal(ahora);
  document.getElementById('rmf_hora').value = String(ahora.getHours()).padStart(2, '0') + ':' + String(ahora.getMinutes()).padStart(2, '0');
  document.getElementById('rmf_tecnicoOtroWrap').style.display = 'none';
  ['rmf_tecnicoOtro', 'rmf_referencia', 'rmf_velocidad', 'rmf_observaciones'].forEach(id => { document.getElementById(id).value = ''; });
  document.getElementById('rmf_msg').textContent = '';
  _actualizarSeccionesMaquinaFormacion();

  _inicializarFiltroFechaReporte('rmf');
  const wrap = document.getElementById('rmf_tablaWrap');
  wrap.innerHTML = '<div class="vacio-tabla">Cargando reportes...</div>';
  try {
    await asegurarHoja(SH.reporteMaquinasFormacion, REPORTE_MAQUINAS_FORMACION_COLS);
    allReportesMaquinasFormacion = await _cargarReportesTecnicos('rmf', SH.reporteMaquinasFormacion);
    renderTablaReportesMaquinasFormacion();
  } catch (e) {
    wrap.innerHTML = `<div class="error-tabla">Error al cargar: ${esc(e.message)}</div>`;
  }
}

function renderTablaReportesMaquinasFormacion() { _tablaReporteTecnico(REPORTES_TECNICOS_DEF.formacion); }

async function guardarReporteMaquinasFormacion() {
  const msg = document.getElementById('rmf_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde
  const val = id => (document.getElementById(id)?.value || '').trim();
  const tecnico = val('rmf_tecnico'), tecnicoOtro = val('rmf_tecnicoOtro');
  const fecha = val('rmf_fecha'), hora = val('rmf_hora');
  if (!tecnico || (tecnico === 'Otras' && !tecnicoOtro) || !fecha || !hora) {
    msg.textContent = 'Completa quién realiza el reporte, la fecha y la hora.';
    return;
  }
  if (fecha > _isoLocal(new Date())) { msg.textContent = 'La fecha no puede ser futura.'; return; }
  const datos = {
    Maquina: val('rmf_maquina'), ReferenciaBotella: val('rmf_referencia'), Seccion: val('rmf_seccion'),
    Cavidades: val('rmf_cavidades'), Velocidad: val('rmf_velocidad'),
  };
  const faltan = [['Maquina', 'la máquina'], ['ReferenciaBotella', 'la referencia de botella'], ['Seccion', 'la sección'],
    ['Cavidades', 'las cavidades'], ['Velocidad', 'la velocidad']].filter(([c]) => !datos[c]).map(([, t]) => t);
  if (faltan.length) {
    msg.textContent = 'Falta ' + (faltan.length > 1 ? faltan.slice(0, -1).join(', ') + ' y ' + faltan[faltan.length - 1] : faltan[0]) + '.';
    return;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';
  let guardado = false;
  try {
    const colsHoja = await asegurarHoja(SH.reporteMaquinasFormacion, REPORTE_MAQUINAS_FORMACION_COLS);
    const fila = {
      Codigo: _siguienteCodigoReporteMaquinasFormacion(), Fecha: fecha, Hora: hora,
      Tecnico: tecnico, TecnicoOtro: tecnico === 'Otras' ? tecnicoOtro : '', ...datos,
      Observaciones: val('rmf_observaciones'),
      RegistradoPor: currentUser?.name || currentUser?.email || 'Sistema',
      FechaRegistro: new Date().toISOString(), Estado: 'Activo',
    };
    await appendHoja(SH.reporteMaquinasFormacion, [colsHoja.map(c => fila[c] ?? '')]);
    _invalidarCacheHoja(SH.reporteMaquinasFormacion);
    guardado = _borradorReporteGuardado('formacion');
    await inicializarReporteMaquinasFormacion();
    // Quien reporta suele registrar varias máquinas seguidas: se le deja elegido.
    document.getElementById('rmf_tecnico').value = tecnico;
    if (tecnico === 'Otras') {
      document.getElementById('rmf_tecnicoOtroWrap').style.display = '';
      document.getElementById('rmf_tecnicoOtro').value = tecnicoOtro;
    }
    msg.style.color = 'var(--estado-ok-tx)'; msg.textContent = `Reporte de ${datos.Maquina} guardado correctamente.`;
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarReporteMaquinasFormacion(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar reportes.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar este reporte de máquina de formación?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar reporte', peligro: true }))) return;
  const fila = allReportesMaquinasFormacion.find(r => r.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.reporteMaquinasFormacion, REPORTE_MAQUINAS_FORMACION_COLS);
    await _marcarFilaEliminada(SH.reporteMaquinasFormacion, colsHoja, fila);
    _invalidarCacheHoja(SH.reporteMaquinasFormacion);
    await inicializarReporteMaquinasFormacion();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

function _construirHtmlReporteMaquinasFormacion(r, conTitulo) {
  const maquina = { nombre: 'Máquina', campos: [
    { label: 'Máquina', col: 'Maquina' }, { label: 'Referencia de botella', col: 'ReferenciaBotella' },
    { label: 'Sección', col: 'Seccion' }, { label: 'Cavidades', col: 'Cavidades' }, { label: 'Velocidad', col: 'Velocidad' },
  ] };
  return _htmlDocumentoReporte(REPORTES_TECNICOS_DEF.formacion, r, conTitulo,
    _htmlGruposReporte([maquina], r) + _htmlBloqueTextoReporte('Observaciones', r.Observaciones, false));
}

function verReporteMaquinasFormacion(codigo) { _verReporteTecnico(REPORTES_TECNICOS_DEF.formacion, codigo); }

function exportarReporteMaquinasFormacionPDF(codigo) { _pdfReporteTecnico(REPORTES_TECNICOS_DEF.formacion, codigo); }

async function guardarEntregaTurno() {
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const fecha = document.getElementById('et_fecha').value;
  const turnoId = document.getElementById('et_turno').value;
  const entregadoPor = document.getElementById('et_entregadoPor').value.trim();
  const recibidoPor = document.getElementById('et_recibidoPor').value.trim();
  const novedadesTurno = document.getElementById('et_novedadesTurno').value.trim();
  const msg = document.getElementById('et_msg');
  msg.style.color = 'var(--danger)'; // un guardado anterior lo dejó en verde

  if (!fecha || !turnoId || !entregadoPor) {
    msg.textContent = 'Completa al menos: fecha, turno y quién entrega (*).';
    return;
  }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Guardando...';

  let guardado = false;
  try {
    const colsHoja = await asegurarHoja(SH.entregaTurno, ENTREGA_TURNO_COLS);
    const turno = cfg.turnos.find(t => t.id === turnoId);
    const codigo = _siguienteCodigoEntregaTurno();
    // Se arma por nombre de columna (no por posición) y se ordena según los
    // encabezados REALES de la hoja: asegurarHoja agrega las columnas nuevas
    // al final, así que el orden del arreglo del código puede no coincidir.
    const porColumna = {
      Codigo: codigo, Fecha: fecha, TurnoId: turnoId, TurnoNombre: turno?.nombre || '',
      EntregadoPor: entregadoPor, RecibidoPor: recibidoPor,
      NovedadesTurno: novedadesTurno, FechaRegistro: new Date().toISOString(), Estado: 'Activa',
    };
    ENTREGA_TURNO_CAMPOS.forEach(c => { porColumna[c.col] = document.getElementById('et_' + c.id).value.trim(); });
    const valores = colsHoja.map(col => porColumna[col] ?? '');
    await appendHoja(SH.entregaTurno, [valores]);
    _invalidarCacheHoja(SH.entregaTurno);
    guardado = _borradorReporteGuardado('entregaTurno');

    msg.style.color = 'var(--estado-ok-tx)'; msg.textContent = 'Entrega guardada correctamente.';
    document.getElementById('et_recibidoPor').value = '';
    document.getElementById('et_novedadesTurno').value = '';
    document.getElementById('et_camposEquipos').innerHTML = _htmlCamposEquiposEntregaTurno(null);
    await inicializarEntregaTurno();
  } catch (e) {
    _mensajeErrorAlGuardar(msg, e, guardado);
  }
}

async function eliminarEntregaTurno(codigo) {
  if (!esAdmin()) { alert('Solo un administrador puede eliminar entregas de turno.'); return; }
  if (!(await confirmarAccion({ titulo: '¿Eliminar esta entrega de turno?', texto: 'Esta acción no se puede deshacer.', aceptar: 'Eliminar entrega', peligro: true }))) return;
  const fila = allEntregasTurno.find(e => e.Codigo === codigo);
  if (!fila) return;
  try {
    const colsHoja = await asegurarHoja(SH.entregaTurno, ENTREGA_TURNO_COLS);
    await _marcarFilaEliminada(SH.entregaTurno, colsHoja, fila);
    _invalidarCacheHoja(SH.entregaTurno);
    await inicializarEntregaTurno();
  } catch (e) {
    alert('Error al eliminar: ' + e.message);
  }
}

/** HTML de una entrega (misma estructura para la vista en pantalla y el PDF) */
function _construirHtmlEntregaTurno(e, conTitulo) {
  if (conTitulo === undefined) conTitulo = true;
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const turno = cfg?.turnos.find(t => t.id === e.TurnoId);
  const grupos = [];
  ENTREGA_TURNO_CAMPOS.forEach(c => {
    let g = grupos.find(x => x.nombre === c.grupo);
    if (!g) { g = { nombre: c.grupo, campos: [] }; grupos.push(g); }
    g.campos.push(c);
  });
  // Cada grupo se ve como una tarjeta con divisiones — un recuadro por
  // campo (etiqueta arriba, valor abajo) — igual que el formulario en el
  // sistema, en vez de una sola línea de texto corrida.
  const gruposHtml = grupos.map(g => {
    const filas = g.campos.filter(c => (e[c.col] || '').trim());
    if (!filas.length) return '';
    return `<div style="margin-bottom:14px;border:1px solid var(--border);border-radius:6px;overflow:hidden;page-break-inside:avoid">
      <div style="background:var(--surface2);color:var(--brand);font-weight:700;font-size:12px;text-transform:uppercase;letter-spacing:.4px;padding:6px 10px">${esc(g.nombre)}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr))">
        ${filas.map(c => `<div style="padding:8px 10px;border-left:1px solid var(--border);font-size:12px">
          <div style="color:var(--text3);font-size:10px;text-transform:uppercase;letter-spacing:.3px;margin-bottom:2px">${esc(c.label)}</div>
          <div style="font-weight:700;color:var(--text)">${esc(e[c.col])}</div>
        </div>`).join('')}
      </div>
    </div>`;
  }).join('');

  return `
    ${conTitulo ? `<h1 style="color:var(--brand);font-size:18px;text-align:center;margin-bottom:6px">Entrega de Turno — ${esc(e.Codigo)}</h1>` : `<div style="font-weight:700;color:var(--brand);font-size:13px;margin-bottom:6px">Entrega de Turno — ${esc(e.Codigo)}</div>`}
    <div style="${conTitulo ? 'text-align:center;' : ''}font-size:13px;color:var(--text2);margin-bottom:16px">
      ${esc(fmtFecha(e.Fecha))} · ${esc(turno?.nombre || e.TurnoNombre)} &nbsp;·&nbsp;
      <b>Entregado por:</b> ${esc(e.EntregadoPor)}${e.RecibidoPor ? ` &nbsp;·&nbsp; <b>Recibido por:</b> ${esc(e.RecibidoPor)}` : ''}
    </div>
    ${gruposHtml}
    ${e.NovedadesTurno ? `<div style="margin-top:14px;border-top:1px solid var(--border);padding-top:10px">
      <div style="font-weight:700;color:var(--brand);font-size:13px;margin-bottom:4px">Novedades de turno</div>
      <div style="font-size:13px;line-height:1.6;white-space:pre-wrap">${esc(e.NovedadesTurno)}</div>
    </div>` : ''}
  `;
}

function verEntregaTurno(codigo) {
  const e = allEntregasTurno.find(x => x.Codigo === codigo);
  if (!e) return;
  const overlay = document.createElement('div');
  overlay.className = 'ventana-fondo';
  overlay.innerHTML = `
    <div class="ventana-caja alta" style="max-width:640px">
      <div class="cabecera-ventana">
        <span>Entrega de Turno — ${esc(e.Codigo)}</span>
        <button type="button" class="ventana-cerrar" aria-label="Cerrar" data-onclick="_quitarCercano(this, '.ventana-fondo')">✕</button>
      </div>
      <div class="relleno-20">${_construirHtmlEntregaTurno(e)}</div>
    </div>`;
  overlay.addEventListener('click', (ev) => { if (ev.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  _ventanaAccesible(overlay);
}

/** El texto que acompaña el PDF de la entrega de turno al compartirlo desde
 *  el iPhone (WhatsApp lo pone debajo del archivo): código, sede, turno, día,
 *  quién entrega y recibe, y las novedades (recortadas si son muy largas).
 *  Sirve para la de Zipaquirá (NovedadesTurno) y para la de la sala de
 *  compresores de Zipaquirá 2 (Novedades). */
function _mensajeEntregaTurno(e) {
  const sede = (typeof OPERACIONES !== 'undefined' && OPERACIONES[operacionActual]?.nombre) || '';
  const turno = CRONOGRAMA_POR_SEDE[operacionActual]?.turnos.find(t => t.id === e.TurnoId)?.nombre || e.TurnoNombre || '';
  const iso = /^\d{4}-\d{2}-\d{2}/.test(e.Fecha || '') ? String(e.Fecha).slice(0, 10) : '';
  const diaSemana = iso ? DIAS_SEMANA_LABEL[_diaSemanaDe(iso)] : '';
  const dia = (diaSemana ? diaSemana + ' ' : '') + fmtFecha(e.Fecha);
  const novedades = String(e.NovedadesTurno || e.Novedades || '').replace(/\s+/g, ' ').trim();
  return [
    'Entrega de turno ' + e.Codigo + (sede ? ' · ' + sede : ''),
    (turno ? turno + ' · ' : '') + dia,
    'Entrega: ' + (e.EntregadoPor || '—') + (e.RecibidoPor ? ' · Recibe: ' + e.RecibidoPor : ''),
    'Novedades: ' + (novedades ? (novedades.length > 300 ? novedades.slice(0, 299) + '…' : novedades) : 'sin novedades'),
  ].join('\n');
}

async function exportarEntregaTurnoPDF(codigo) {
  const e = allEntregasTurno.find(x => x.Codigo === codigo);
  if (!e) return;
  const ventana = _esNavegadorMovil() ? null : window.open('', '_blank');
  const htmlTexto = `<!DOCTYPE html><html lang="es"><head><meta charset="UTF-8">
<title>Entrega de Turno — ${esc(e.Codigo)}</title>
<style>
  body{font-family:Arial,sans-serif;font-size:12px;color:var(--text);margin:0;padding:24px}
  @media print{body{padding:0}}
</style></head><body>
${_construirHtmlEntregaTurno(e)}
<script>window.onload=()=>window.print()<\/script>
</body></html>`;
  _entregarDocumentoImprimible(htmlTexto, ventana, _mensajeEntregaTurno(e));
}
