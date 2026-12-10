// Módulo de inventario.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   MÓDULO DE INVENTARIO
══════════════════════════════════════════════ */
function abrirInventario(opKey) {
  if (!operacionAutenticada) {
    alert('🔒 Primero selecciona e ingresa la contraseña de una operación en el panel izquierdo.');
    showPanel('inicio');
    return;
  }
  if (opKey !== operacionActual) {
    alert('🔒 Solo puedes abrir el inventario de la sede activa: ' + OPERACIONES[operacionActual].nombre);
    return;
  }
  inventarioOperacionActual = opKey;

  _rutaNavegar('inventario');
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  _actualizarBottomNav(null); // ninguno de los botones de la barra inferior (celular) lleva aquí
  document.getElementById('panel-inventario').classList.add('active');
  document.getElementById('invTituloVista').innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line></svg> INV ' + esc(OPERACIONES[opKey].nombre);

  document.body.classList.add('inv-activo');

  document.getElementById('invm_fecha').value = _isoLocal(new Date());
  document.getElementById('invs_fecha').value = _isoLocal(new Date());
  invHandleTipoChange();
  invPoblarEquipos();
  invMostrarSubTab('dashboard');

  renderSidebarOperaciones();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/** Pinta la lista de equipos de un apartado de Variables.
 *
 *  Los equipos NO se escriben aquí: se leen de las mismas listas que ya
 *  usan los formularios de reporte del Cronograma
 *  (COMPRESORES_LISTA_REPORTE, SECADORES_LISTA_REPORTE, etc.), para que
 *  agregar o renombrar un equipo en un solo sitio se refleje en los dos
 *  lados y no puedan quedar desalineados.
 *
 *  Las variables de cada equipo todavía no están definidas, así que por
 *  ahora cada fila deja el espacio listo y lo dice explícitamente en vez
 *  de mostrar campos inventados. */
function _variablesRenderApartado(key) {
  const cont = document.getElementById('varContenido-' + key);
  if (!cont) return;
  const ap = VARIABLES_APARTADOS.find(a => a.key === key);
  const equipos = ap && typeof ap.lista === 'function' ? (ap.lista() || []) : [];

  // Los apartados que ya tienen fuente de datos muestran el explorador de
  // variables. Se pinta una sola vez por sede: si se volviera a pintar en
  // cada cambio de pestaña se borraria el equipo y las fechas ya elegidos;
  // pero al cambiar de sede cambian los equipos y hay que rehacerlo.
  if (ap && ap.fuentes && ap.fuentes.length) {
    if (cont.dataset.listo !== operacionActual) {
      const opcion = e => `<option value="${esc(e)}">${esc(e)}</option>`;
      const grupos = typeof ap.gruposLista === 'function' ? (ap.gruposLista() || []) : [];
      const opciones = grupos.some(g => g.grupo)
        ? grupos.map(g => `<optgroup label="${esc(g.grupo)}">${g.equipos.map(opcion).join('')}</optgroup>`).join('')
        : equipos.map(opcion).join('');
      cont.innerHTML = `
        <div style="display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end;margin-bottom:8px">
          <div style="flex:2;min-width:220px">
            <label for="varEquipo-${key}" style="display:block;font-size:11px;color:var(--text3);margin-bottom:4px">${esc(ap.etiquetaLista || 'Equipo')}</label>
            <select id="varEquipo-${key}" class="form-control">
              ${opciones}
            </select>
          </div>
          <div style="flex:1;min-width:140px">
            <label for="varDesde-${key}" style="display:block;font-size:11px;color:var(--text3);margin-bottom:4px">Desde</label>
            <input type="date" id="varDesde-${key}" class="form-control">
          </div>
          <div style="flex:1;min-width:140px">
            <label for="varHasta-${key}" style="display:block;font-size:11px;color:var(--text3);margin-bottom:4px">Hasta</label>
            <input type="date" id="varHasta-${key}" class="form-control">
          </div>
          <button class="btn btn-primary" data-onclick="variablesGraficar('${key}')">Ver comportamiento</button>
        </div>
        <div id="varMsg-${key}" style="font-size:12px;min-height:16px;margin-bottom:6px"></div>
        <div id="varGraficas-${key}" style="color:var(--text3);font-size:13px;text-align:center;padding:26px 0">
          ${ap.etiquetaLista ? 'Elige qué graficar y un rango de fechas.' : 'Elige un equipo y un rango de fechas para ver el comportamiento de sus variables.'}
        </div>`;
      cont.dataset.listo = operacionActual;
    }
    return;
  }

  if (!equipos.length) {
    cont.innerHTML = '<div style="color:var(--text3);font-size:13px;text-align:center;padding:26px 0">Todavía no hay equipos configurados para este apartado.</div>';
    return;
  }

  const filas = equipos.map((equipo, i) => `
    <tr style="border-bottom:1px solid var(--border)">
      <td style="padding:10px 12px;color:var(--text3);font-size:12px;width:38px">${i + 1}</td>
      <td style="padding:10px 12px;font-weight:600;color:var(--text)">${esc(equipo)}</td>
      <td style="padding:10px 12px;color:var(--text3);font-size:13px">Sin variables definidas</td>
    </tr>`).join('');

  cont.innerHTML = `
    <div style="color:var(--text3);font-size:13px;margin-bottom:10px">
      ${equipos.length} ${equipos.length === 1 ? 'equipo' : 'equipos'} en ${esc(ap.label)}
    </div>
    <div style="overflow-x:auto">
      <table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:13px">
        <thead>
          <tr style="background:var(--surface2)">
            <th style="padding:8px 12px;text-align:left;border-bottom:2px solid var(--border);color:var(--text3);font-size:12px">#</th>
            <th style="padding:8px 12px;text-align:left;border-bottom:2px solid var(--border);color:var(--text3);font-size:12px">Equipo</th>
            <th style="padding:8px 12px;text-align:left;border-bottom:2px solid var(--border);color:var(--text3);font-size:12px">Variables</th>
          </tr>
        </thead>
        <tbody>${filas}</tbody>
      </table>
    </div>`;
}

/** Interpreta el "rango normal" que ya viene escrito en el `hint` de cada
 *  campo de los formularios de reporte ("Normal: 120–230", "Normal: menor
 *  que 35", "Normal: ≤110"...). Sirve para marcar en la gráfica las
 *  lecturas que se salen de lo esperado, sin tener que volver a escribir
 *  los rangos en otro sitio.
 *
 *  Solo cuentan los rangos etiquetados como "Normal" (y los "Menor que X"
 *  sueltos de otros formularios): "Ingresar entre 0 y 100" es un límite de
 *  digitación del campo, no un rango sano de operación, y tomarlo como tal
 *  marcaría como anómalo un valor perfectamente normal.
 *
 *  Devuelve {min?, max?} o null si el hint no describe un rango. */
function _variablesParsearRango(hint) {
  if (!hint) return null;
  const t = String(hint).replace(/[–—]/g, '-').trim();
  const m = t.match(/^Normal:\s*(.+)$/i);
  const cuerpo = m ? m[1].trim() : (/^Menor que\s/i.test(t) ? t : null);
  if (!cuerpo) return null;
  const N = '(-?\\d+(?:[.,]\\d+)?)';
  const num = x => parseFloat(String(x).replace(',', '.'));
  let r;
  if ((r = cuerpo.match(new RegExp('^' + N + '\\s*(?:-|a)\\s*' + N + '$', 'i'))))
    return { min: num(r[1]), max: num(r[2]) };
  if ((r = cuerpo.match(new RegExp('^(?:menor\\s+o\\s+igual\\s+que|menor\\s+que|≤|<=?)\\s*' + N + '$', 'i'))))
    return { max: num(r[1]) };
  if ((r = cuerpo.match(new RegExp('^(?:mayor\\s+o\\s+igual\\s+(?:que|a)|mayor\\s+(?:que|a)|≥|>=?)\\s*' + N + '$', 'i'))))
    return { min: num(r[1]) };
  return null;
}

function _variablesFueraDeRango(valor, rango) {
  if (!rango || !isFinite(valor)) return false;
  if (rango.min !== undefined && valor < rango.min) return true;
  if (rango.max !== undefined && valor > rango.max) return true;
  return false;
}

/** Las líneas de "Observación: …" de un punto fuera de rango que la trae
 *  (cortadas para que el recuadro de la gráfica no se salga de la pantalla). */
function _variablesObservacionDePunto(observacion, valor, rango) {
  if (!observacion || !_variablesFueraDeRango(valor, rango)) return '';
  const lineas = [];
  let linea = 'Observación:';
  observacion.split(/\s+/).forEach(palabra => {
    if ((linea + ' ' + palabra).length > 44) { lineas.push(linea); linea = palabra; } else linea += ' ' + palabra;
  });
  return lineas.concat(linea);
}

function _variablesTextoRango(rango) {
  if (!rango) return '';
  if (rango.min !== undefined && rango.max !== undefined) return `${rango.min} – ${rango.max}`;
  if (rango.max !== undefined) return `≤ ${rango.max}`;
  return `≥ ${rango.min}`;
}

// Instancias de Chart.js vivas del panel de Variables — hay que destruirlas
// antes de volver a dibujar o se acumulan (una por variable y por render).
let _variablesCharts = [];
// Grupo al que pertenece cada grafica, en el mismo orden que _variablesCharts.
// Lo usa el filtro para saber cuales volver a dimensionar al mostrarlas.
let _variablesChartsGrupo = [];
function _variablesDestruirCharts() {
  _variablesCharts.forEach(c => { try { c.destroy(); } catch (_) { /* la gráfica ya no está en pantalla */ } });
  _variablesCharts = [];
  _variablesChartsGrupo = [];
  if (typeof _auxDestruirChartPromedio === 'function') _auxDestruirChartPromedio();
}

/* ── Consumo de agua por hora ──────────────────────────────────────
   El consumo se anota UNA vez por turno, así que para saber cuánto se
   gasta por hora hay que repartirlo entre las horas del turno. Pero hay
   dos formas de anotarlo y dan cuentas distintas:

     · "consumo del turno" — lo gastado en esas horas → por hora = valor / horas
     · "lectura del contador" — un acumulado que solo sube → hay que restarle
       la lectura anterior y repartir esa diferencia entre las horas que
       pasaron de verdad entre las dos lecturas.

   Cuál de las dos es no se puede saber mirando el código, así que se
   deduce del propio dato (un contador nunca baja) y se deja un selector
   para corregirlo de un clic si la deducción no acierta. */
let _auxPuntosConsumo = null;
let _auxModoForzado   = null;
// La gráfica del promedio se redibuja cada vez que se cambia el selector.
// Se guarda aparte para poder destruirla: si solo se quitaba el <canvas>
// del DOM, cada cambio dejaba un Chart vivo apuntando a un canvas que ya
// no existe (seis cambios, seis gráficas colgadas en la memoria del
// celular).
let _auxChartPromedio = null;

function _auxDestruirChartPromedio() {
  if (_auxChartPromedio) { try { _auxChartPromedio.destroy(); } catch (_) { /* la gráfica ya no está en pantalla */ } }
  _auxChartPromedio = null;
}

/** Duración real del turno en horas, tomada del cronograma de la sede. */
function _auxHorasDeTurno(turnoId) {
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const t = cfg && cfg.turnos && cfg.turnos.find(x => x.id === turnoId);
  if (!t || !t.horaInicio || !t.horaFin) return 8;
  const min = s => Number(s.slice(0, 2)) * 60 + Number(s.slice(3, 5));
  let d = min(t.horaFin) - min(t.horaInicio);
  if (d <= 0) d += 24 * 60;          // el turno cruza la medianoche
  return d / 60;
}

/** Momento real de la lectura: la fecha del registro con la hora de inicio
 *  de su turno. Sirve para medir cuántas horas pasaron entre dos lecturas
 *  aunque falten turnos por el medio. */
function _auxMomentoLectura(fecha, turnoId) {
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const t = cfg && cfg.turnos && cfg.turnos.find(x => x.id === turnoId);
  const hhmm = (t && t.horaInicio) || '06:00';
  const d = new Date(fecha + 'T' + hhmm + ':00');
  return isNaN(d) ? null : d;
}

function _auxNombreTurno(f) {
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const t = cfg && cfg.turnos && cfg.turnos.find(x => x.id === f.TurnoId);
  return (t && t.nombre) || f.TurnoNombre || f.TurnoId || '—';
}

/** Un contador nunca retrocede. Con pocas lecturas la señal no es fiable,
 *  así que por debajo de cuatro se asume lo más común: consumo del turno. */
function _auxModoDetectado(puntos) {
  if (puntos.length < 4) return 'turno';
  const subeSiempre = puntos.every((p, i) => i === 0 || p.valor >= puntos[i - 1].valor);
  const alguoSubio  = puntos.some((p, i) => i > 0 && p.valor > puntos[i - 1].valor);
  return (subeSiempre && alguoSubio) ? 'contador' : 'turno';
}

// Los tres turnos, en orden dentro del día. La ranura siguiente a turno3
// es el turno1 del día siguiente.
const _AUX_ORDEN_TURNOS = ['turno1', 'turno2', 'turno3'];

function _auxNombreTurnoId(turnoId) {
  const cfg = CRONOGRAMA_POR_SEDE[operacionActual];
  const t = cfg && cfg.turnos && cfg.turnos.find(x => x.id === turnoId);
  return (t && t.nombre) || turnoId || '—';
}

/** La ranura (fecha × turno) que sigue a la dada, cada 8 horas. */
function _auxSiguienteRanura(fecha, turnoId) {
  const i = _AUX_ORDEN_TURNOS.indexOf(turnoId);
  if (i < 0) return null;
  if (i < _AUX_ORDEN_TURNOS.length - 1) return { fecha, turnoId: _AUX_ORDEN_TURNOS[i + 1] };
  const d = new Date(fecha + 'T00:00:00');
  d.setDate(d.getDate() + 1);
  return { fecha: _isoLocal(d), turnoId: 'turno1' };
}

/** Consumo por hora de cada turno, recorriendo TODAS las ranuras (fecha ×
 *  turno) entre la primera y la última lectura, no solo las que tienen dato.
 *
 *  Reglas pedidas por la operación:
 *   · Cada turno dura 8 horas fijas, así que el consumo por hora es siempre
 *     "lo consumido ÷ 8", no dividido entre las horas que pasaron.
 *   · Un turno sin registro se muestra en 0 (no hubo lectura, no hubo dato).
 *   · Con un contador, la diferencia se toma contra la última lectura BUENA;
 *     lo consumido durante los turnos que no se registraron queda recogido en
 *     el primer turno que sí se registró (los sin registro van en 0). Así el
 *     total del periodo se conserva.
 *   · Una lectura de contador que aparece por debajo de la anterior es un
 *     error de digitación: se muestra en 0 y se marca como sospechosa para
 *     avisar que hay algo que corregir en la hoja. */
function _auxConsumoPorHora(puntos, modo) {
  if (!puntos.length) return [];

  const porRanura = new Map();
  puntos.forEach(p => porRanura.set(p.fecha + '|' + p.turnoId, p));

  // Lecturas de contador que retroceden: dedazos. Se apartan.
  const malas = new Set();
  if (modo === 'contador') {
    let ultimaBuena = null;
    puntos.forEach(p => {
      if (ultimaBuena && p.valor < ultimaBuena.valor) { malas.add(p); return; }
      ultimaBuena = p;
    });
  }

  const primero = puntos[0], ultimo = puntos[puntos.length - 1];
  const claveFin = ultimo.fecha + '|' + ultimo.turnoId;
  const salida = [];
  let ranura = { fecha: primero.fecha, turnoId: primero.turnoId };
  let prevBuena = null;       // última lectura de contador confiable
  let vaciosSeguidos = 0;     // turnos sin registro desde la última lectura buena
  let guardia = 0;

  while (guardia++ < 5000) {
    const clave = ranura.fecha + '|' + ranura.turnoId;
    const lect = porRanura.get(clave);
    const nombre = _auxNombreTurnoId(ranura.turnoId);
    const horas = _auxHorasDeTurno(ranura.turnoId);
    const base = { fecha: ranura.fecha, turnoId: ranura.turnoId, turno: nombre };

    if (!lect) {
      // Turno sin registro → 0.
      salida.push(Object.assign(base, { consumo: 0, horas, porHora: 0, faltante: true }));
      vaciosSeguidos++;
    } else if (modo === 'contador') {
      if (malas.has(lect)) {
        salida.push(Object.assign(base, { valor: lect.valor, consumo: 0, horas, porHora: 0, sospechoso: true }));
        vaciosSeguidos++;
      } else if (!prevBuena) {
        // Primera lectura: es la línea de base, todavía no hay diferencia.
        salida.push(Object.assign(base, { valor: lect.valor, consumo: null, horas: null, porHora: null }));
        prevBuena = lect;
        vaciosSeguidos = 0;
      } else {
        const consumo = lect.valor - prevBuena.valor;
        salida.push(Object.assign(base, {
          valor: lect.valor, consumo, horas, porHora: horas > 0 ? consumo / horas : null,
          absorbe: vaciosSeguidos,   // cuántos turnos sin registro recoge esta barra
        }));
        prevBuena = lect;
        vaciosSeguidos = 0;
      }
    } else {
      // Modo "consumo del turno": cada lectura es su propio turno.
      if (lect.valor < 0) salida.push(Object.assign(base, { valor: lect.valor, consumo: null, horas: null, porHora: null, sospechoso: true }));
      else salida.push(Object.assign(base, { valor: lect.valor, consumo: lect.valor, horas, porHora: horas > 0 ? lect.valor / horas : null }));
      vaciosSeguidos = 0;
    }

    if (clave === claveFin) break;
    const sig = _auxSiguienteRanura(ranura.fecha, ranura.turnoId);
    if (!sig) break;
    ranura = sig;
  }
  return salida;
}

function _auxiliaresPromedioPorHora(bloques) {
  const bloque = (bloques || [])[0];
  // El cálculo de consumo por hora solo tiene sentido para el agua (un
  // contador acumulado). Los indicadores de alta/baja son texto libre y no
  // se restan, así que para ellos no se muestra este bloque.
  const esAgua = (bloque && bloque.campos || []).some(c => c.col === 'ConsumoAgua');
  if (!esAgua) {
    // Indicadores de Alta / Baja: no se calcula consumo por hora (no es un
    // contador acumulado), pero sí el PROMEDIO de los valores del rango de
    // fechas elegido, con mínimo, máximo, cuántos datos, tendencia, promedio
    // por turno y comparación con el periodo anterior.
    _auxPuntosConsumo = null;
    const campo = (bloque && bloque.campos && bloque.campos[0]) || null;
    if (!campo) return '';
    // Las lecturas vienen ya ordenadas cronológicamente por variablesGraficar.
    const pares = ((bloque && bloque.lecturas) || [])
      .map(f => ({ val: parseFloat(String(f[campo.col] ?? '').replace(',', '.')), turno: _auxNombreTurno(f) }))
      .filter(p => isFinite(p.val));
    if (!pares.length) return '';
    const valores = pares.map(p => p.val);
    const prom = valores.reduce((s, v) => s + v, 0) / valores.length;

    // Tendencia: promedio de la primera mitad vs la segunda (hace falta un
    // mínimo de datos para que signifique algo).
    let tendencia = null;
    if (pares.length >= 4) {
      const m = Math.floor(pares.length / 2);
      const avg = arr => arr.reduce((s, v) => s + v, 0) / arr.length;
      const p1 = avg(valores.slice(0, m));
      const p2 = avg(valores.slice(valores.length - m));
      tendencia = { dif: p2 - p1, pct: p1 !== 0 ? (p2 - p1) / p1 * 100 : 0 };
    }

    // Promedio por turno (1/2/3).
    const grupos = {};
    pares.forEach(p => { (grupos[p.turno] = grupos[p.turno] || []).push(p.val); });
    const porTurno = Object.keys(grupos).map(t => ({
      turno: t, prom: grupos[t].reduce((s, v) => s + v, 0) / grupos[t].length, n: grupos[t].length,
    }));

    // Dispara (en segundo plano) la comparación con el periodo anterior, que
    // necesita leer fuera del rango actual, y rellena su espacio al terminar.
    setTimeout(() => _auxCompararPeriodoAnterior(campo.col, prom), 0);

    return _auxHtmlPromedioIndicador(
      campo.label || 'Indicador', prom,
      Math.min(...valores), Math.max(...valores), valores.length,
      tendencia, porTurno
    );
  }
  const lecturas = (bloque && bloque.lecturas) || [];
  _auxPuntosConsumo = lecturas.map(f => ({
    fecha: f.Fecha,
    turnoId: f.TurnoId,
    turno: _auxNombreTurno(f),
    valor: parseFloat(String(f.ConsumoAgua ?? '').replace(',', '.')),
    momento: _auxMomentoLectura(f.Fecha, f.TurnoId),
  })).filter(p => isFinite(p.valor));

  if (!_auxPuntosConsumo.length) {
    _auxPuntosConsumo = null;
    return '';
  }
  return _auxHtmlPromedio();
}

function _auxHtmlPromedio() {
  const puntos = _auxPuntosConsumo || [];
  const modo = _auxModoForzado || _auxModoDetectado(puntos);
  const calculada = _auxConsumoPorHora(puntos, modo);
  const sospechosos = calculada.filter(p => p.sospechoso);
  const faltantes = calculada.filter(p => p.faltante).length;
  const serie = calculada.filter(p => p.porHora !== null && isFinite(p.porHora));

  if (!serie.length) {
    return `<div style="border:1px solid var(--border);border-radius:8px;padding:14px;background:var(--surface);margin-bottom:18px;color:var(--text3);font-size:13px">
      Con una sola lectura de contador todavía no se puede calcular el consumo por hora: hace falta al menos una anterior con la que compararla.
    </div>`;
  }

  const totalConsumo = serie.reduce((s, p) => s + p.consumo, 0);
  const totalHoras   = serie.reduce((s, p) => s + p.horas, 0);
  // El promedio general es el total gastado sobre el total de horas, no el
  // promedio de los promedios: los turnos podrían no durar todos lo mismo.
  const promedio = totalHoras > 0 ? totalConsumo / totalHoras : 0;
  const maximo = serie.reduce((a, b) => (b.porHora > a.porHora ? b : a), serie[0]);

  // Promedio por hora de cada turno, para ver si el gasto se concentra en
  // alguno de los tres.
  const porTurno = {};
  serie.forEach(p => {
    porTurno[p.turno] = porTurno[p.turno] || { consumo: 0, horas: 0 };
    porTurno[p.turno].consumo += p.consumo;
    porTurno[p.turno].horas   += p.horas;
  });
  const filasTurno = Object.keys(porTurno).map(t => ({
    turno: t,
    porHora: porTurno[t].horas > 0 ? porTurno[t].consumo / porTurno[t].horas : 0,
  })).sort((a, b) => b.porHora - a.porHora);

  const n = v => (Math.round(v * 100) / 100).toLocaleString('es-CO');

  return `
  <div style="border:1px solid var(--border);border-radius:8px;padding:14px;background:var(--surface);margin-bottom:18px">
    <div style="display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
      <div style="font-size:13px;font-weight:700;color:var(--brand);flex:1">Consumo de agua por hora (m³/h)</div>
      <label style="font-size:11px;color:var(--text3)">El operario anota</label>
      <select class="form-control" style="max-width:230px;font-size:13px" data-onchange="_auxCambiarModo(this.value)">
        <option value="turno" ${modo === 'turno' ? 'selected' : ''}>El consumo de ese turno</option>
        <option value="contador" ${modo === 'contador' ? 'selected' : ''}>La lectura del contador</option>
      </select>
    </div>
    <div style="font-size:12px;color:var(--text3);margin-bottom:12px;line-height:1.5">
      ${modo === 'contador'
        ? 'Se toma la diferencia con la lectura anterior y se divide entre las 8 horas del turno. El turno que no se registró se muestra en 0, y lo consumido durante él queda recogido en el siguiente turno con lectura.'
        : 'Se reparte lo anotado entre las 8 horas del turno. El turno que no se registró se muestra en 0.'}
      ${_auxModoForzado ? '' : ' Deducido del dato; si no es así, cámbialo arriba.'}
    </div>
    ${faltantes ? `<div style="font-size:12px;color:var(--nota-tx);margin:-6px 0 12px;line-height:1.5">
      ${faltantes} ${faltantes === 1 ? 'turno' : 'turnos'} sin registro en este rango ${faltantes === 1 ? 'se muestra' : 'se muestran'} en 0.
    </div>` : ''}
    ${sospechosos.length ? `<div style="font-size:12px;color:var(--estado-peligro-tx);margin:-6px 0 12px;line-height:1.5">
      ${sospechosos.length} ${sospechosos.length === 1 ? 'lectura' : 'lecturas'}
      (${esc(sospechosos.map(x => x.turno + ' del ' + x.fecha).join(', '))})
      ${modo === 'contador' ? 'aparecen por debajo de la anterior' : 'aparecen en negativo'}:
      hay un dato mal digitado en la hoja. Se muestran en 0; corrígelo y el promedio se recalcula.
    </div>` : ''}

    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px">
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;border-left:4px solid var(--brand)">
        <div style="font-size:20px;font-weight:800;color:var(--brand)">${n(promedio)} <span style="font-size:12px;font-weight:600">m³/h</span></div>
        <div style="font-size:12px;color:var(--text3)">Promedio por hora</div>
      </div>
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;border-left:4px solid #0f766e">
        <div style="font-size:20px;font-weight:800;color:#0f766e">${n(totalConsumo)} <span style="font-size:12px;font-weight:600">m³</span></div>
        <div style="font-size:12px;color:var(--text3)">Consumo del periodo · ${n(totalHoras)} h</div>
      </div>
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;border-left:4px solid #b45309">
        <div style="font-size:20px;font-weight:800;color:var(--estado-alerta-tx)">${n(maximo.porHora)} <span style="font-size:12px;font-weight:600">m³/h</span></div>
        <div style="font-size:12px;color:var(--text3)">Máximo · ${esc(maximo.turno)} del ${esc(maximo.fecha)}</div>
      </div>
      ${filasTurno.map(t => `
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
        <div style="font-size:18px;font-weight:800;color:var(--text)">${n(t.porHora)} <span style="font-size:12px;font-weight:600">m³/h</span></div>
        <div style="font-size:12px;color:var(--text3)">Por hora · ${esc(t.turno)}</div>
      </div>`).join('')}
    </div>

    <div style="height:230px"><canvas id="auxChartPorHora"></canvas></div>
  </div>`;
}

/** Tarjeta de promedio para los indicadores de Alta/Baja: promedio del rango,
 *  mínimo, máximo, cuántos datos, tendencia, promedio por turno y comparación
 *  con el periodo anterior (esta última se rellena aparte, al terminar su
 *  lectura). */
function _auxHtmlPromedioIndicador(label, prom, minimo, maximo, cuenta, tendencia, porTurno) {
  const n = v => (Math.round(v * 100) / 100).toLocaleString('es-CO');
  const d = document.getElementById('varDesde-auxiliares');
  const h = document.getElementById('varHasta-auxiliares');
  const rango = (d && d.value && h && h.value) ? (' · ' + d.value + ' a ' + h.value) : '';

  // Badge de tendencia (sube/baja en el rango).
  let tendHtml = '';
  if (tendencia) {
    const subiendo = tendencia.pct > 0.05, bajando = tendencia.pct < -0.05;
    const color = subiendo ? '#b45309' : (bajando ? '#0f766e' : 'var(--text3)');
    const flecha = subiendo ? '▲' : (bajando ? '▼' : '→');
    const txt = (subiendo || bajando) ? `${flecha} ${n(Math.abs(tendencia.pct))}%` : '→ estable';
    tendHtml = `<span style="display:inline-flex;align-items:center;gap:5px;background:var(--surface2);border:1px solid var(--border);border-radius:999px;padding:3px 10px;font-size:12px;font-weight:700;color:${color}">${txt} <span style="color:var(--text3);font-weight:500">tendencia</span></span>`;
  }

  // Promedio por turno.
  const turnosHtml = (porTurno || []).map(t => `
      <div style="border:1px solid var(--border);border-radius:8px;padding:8px 11px">
        <div style="font-size:16px;font-weight:800;color:var(--text)">${n(t.prom)}</div>
        <div style="font-size:11px;color:var(--text3)">${esc(t.turno)} · ${t.n} dato(s)</div>
      </div>`).join('');

  return `
  <div style="border:1px solid var(--border);border-radius:8px;padding:14px;background:var(--surface);margin-bottom:18px">
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:10px">
      <div style="font-size:13px;font-weight:700;color:var(--brand);flex:1">Promedio de ${esc(label)}${esc(rango)}</div>
      ${tendHtml}
    </div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:10px">
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;border-left:4px solid var(--brand)">
        <div style="font-size:22px;font-weight:800;color:var(--brand)">${n(prom)}</div>
        <div style="font-size:12px;color:var(--text3)">Promedio del rango</div>
      </div>
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;border-left:4px solid #0f766e">
        <div style="font-size:18px;font-weight:800;color:#0f766e">${n(minimo)}</div>
        <div style="font-size:12px;color:var(--text3)">Mínimo</div>
      </div>
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;border-left:4px solid #b45309">
        <div style="font-size:18px;font-weight:800;color:var(--estado-alerta-tx)">${n(maximo)}</div>
        <div style="font-size:12px;color:var(--text3)">Máximo</div>
      </div>
      <div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px">
        <div style="font-size:18px;font-weight:800;color:var(--text)">${cuenta}</div>
        <div style="font-size:12px;color:var(--text3)">Datos en el rango</div>
      </div>
    </div>
    ${turnosHtml ? `
    <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.4px;margin:14px 0 8px">Promedio por turno</div>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(120px,1fr));gap:8px">${turnosHtml}</div>` : ''}
    <div id="auxCompPrevio" style="margin-top:12px;font-size:13px;color:var(--text3)">Comparando con el periodo anterior…</div>
  </div>`;
}

/** Compara el promedio actual con el del PERIODO ANTERIOR equivalente (mismo
 *  número de días, justo antes) y rellena #auxCompPrevio. Se hace aparte
 *  porque necesita leer datos fuera del rango que ya se cargó para la gráfica. */
async function _auxCompararPeriodoAnterior(col, promedioActual) {
  const el = document.getElementById('auxCompPrevio');
  if (!el) return;
  try {
    const desde = (document.getElementById('varDesde-auxiliares') || {}).value;
    const hasta = (document.getElementById('varHasta-auxiliares') || {}).value;
    if (!desde || !hasta) { el.textContent = ''; return; }
    const d1 = new Date(desde + 'T00:00:00'), d2 = new Date(hasta + 'T00:00:00');
    const dias = Math.round((d2 - d1) / 86400000) + 1;
    const pHasta = new Date(d1); pHasta.setDate(pHasta.getDate() - 1);
    const pDesde = new Date(pHasta); pDesde.setDate(pDesde.getDate() - (dias - 1));
    const fmt = dt => { const z = x => String(x).padStart(2, '0'); return dt.getFullYear() + '-' + z(dt.getMonth() + 1) + '-' + z(dt.getDate()); };
    const pD = fmt(pDesde), pH = fmt(pHasta);

    const filas = await leerHojaGenericaCacheada(SH.entregaTurno);
    const vals = (filas || [])
      .filter(f => f.Estado !== 'Eliminada' && f.Fecha >= pD && f.Fecha <= pH)
      .map(f => parseFloat(String(f[col] ?? '').replace(',', '.')))
      .filter(v => isFinite(v));

    const n = v => (Math.round(v * 100) / 100).toLocaleString('es-CO');
    if (!vals.length) { el.innerHTML = `Periodo anterior (${esc(pD)} a ${esc(pH)}): <span style="color:var(--text3)">sin datos para comparar.</span>`; return; }
    const promPrev = vals.reduce((a, b) => a + b, 0) / vals.length;
    const pct = promPrev !== 0 ? (promedioActual - promPrev) / promPrev * 100 : 0;
    const subiendo = pct > 0.05, bajando = pct < -0.05;
    const color = subiendo ? '#b45309' : (bajando ? '#0f766e' : 'var(--text3)');
    const flecha = subiendo ? '▲' : (bajando ? '▼' : '→');
    const cambio = (subiendo || bajando) ? `<span style="color:${color};font-weight:700">${flecha} ${n(Math.abs(pct))}%</span>` : '<span style="color:var(--text3)">sin cambio</span>';
    el.innerHTML = `Periodo anterior (${esc(pD)} a ${esc(pH)}): <strong>${n(promPrev)}</strong> &nbsp;·&nbsp; cambio ${cambio}`;
  } catch (e) {
    el.textContent = '';
  }
}

/** Redibuja solo el bloque del promedio cuando se cambia cómo se anota. */
function _auxCambiarModo(modo) {
  _auxModoForzado = modo;
  const cont = document.getElementById('varGraficas-auxiliares');
  if (!cont || !_auxPuntosConsumo) return;
  _auxDestruirChartPromedio();
  const viejo = cont.firstElementChild;
  if (viejo) viejo.remove();
  cont.insertAdjacentHTML('afterbegin', _auxHtmlPromedio());
  _auxDibujarPromedio();
}

function _auxDibujarPromedio() {
  const canvas = document.getElementById('auxChartPorHora');
  if (!canvas || !_auxPuntosConsumo || !_graficasListas(_auxDibujarPromedio)) return;
  const modo = _auxModoForzado || _auxModoDetectado(_auxPuntosConsumo);
  const serie = _auxConsumoPorHora(_auxPuntosConsumo, modo).filter(p => p.porHora !== null && isFinite(p.porHora));
  if (!serie.length) return;

  const totalHoras = serie.reduce((s, p) => s + p.horas, 0);
  const promedio = totalHoras > 0 ? serie.reduce((s, p) => s + p.consumo, 0) / totalHoras : 0;

  _auxDestruirChartPromedio();
  _auxChartPromedio = new Chart(canvas.getContext('2d'), {
    type: 'bar',
    data: {
      labels: serie.map(p => {
        const d = (p.fecha || '').split('-');
        return `${d[2] || ''}/${d[1] || ''} ${p.turno}`;
      }),
      datasets: [
        { label: 'Consumo por hora (m³/h)', data: serie.map(p => p.porHora),
          backgroundColor: '#2f6fb2', borderRadius: 4, maxBarThickness: 34 },
        { label: 'Promedio del periodo (m³/h)', type: 'line', data: serie.map(() => promedio),
          borderColor: '#b45309', borderWidth: 1.4, borderDash: [4, 3], pointRadius: 0, fill: false },
      ],
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      plugins: {
        legend: { display: true, position: 'bottom', labels: { boxWidth: 10, font: { size: 10.5 } } },
        // El tooltip muestra de dónde sale el número, para poder reconciliarlo
        // con la gráfica del contador de abajo. Cada turno son 8 horas fijas.
        // Un turno sin registro se muestra en 0; la barra que sí tiene lectura
        // recoge lo consumido durante los turnos que no se registraron antes.
        tooltip: {
          callbacks: {
            label: (ctx) => {
              const n2 = v => (Math.round(v * 100) / 100).toLocaleString('es-CO');
              if (ctx.datasetIndex !== 0) return ' Promedio del periodo: ' + n2(ctx.parsed.y) + ' m³/h';
              const p = serie[ctx.dataIndex];
              if (p.faltante) return [' Sin registro en este turno', ' Se muestra en 0'];
              if (p.sospechoso) return [' Lectura mal digitada (más baja que la anterior)', ' Se muestra en 0 — corrígela en la hoja'];
              if (modo === 'contador') {
                const anterior = p.valor - p.consumo;
                const lineas = [
                  ' Lectura anterior: ' + n2(anterior) + ' m³',
                  ' Lectura de este corte: ' + n2(p.valor) + ' m³',
                  ' Diferencia: ' + n2(p.consumo) + ' m³',
                  ' Horas del turno: ' + n2(p.horas) + ' h',
                  ' Consumo por hora: ' + n2(p.porHora) + ' m³/h',
                ];
                if (p.absorbe) lineas.push(' Incluye ' + p.absorbe + ' turno' + (p.absorbe === 1 ? '' : 's') + ' sin registro antes de este (mostrados en 0)');
                return lineas;
              }
              return [
                ' Consumo de este turno: ' + n2(p.consumo) + ' m³',
                ' Horas del turno: ' + n2(p.horas) + ' h',
                ' Consumo por hora: ' + n2(p.porHora) + ' m³/h',
              ];
            },
          },
        },
      },
      scales: {
        x: { ticks: { maxTicksLimit: 24, maxRotation: 60, minRotation: 0, font: { size: 9 } }, grid: { display: false } },
        y: { beginAtZero: true, ticks: { font: { size: 9 } }, grid: { color: 'rgba(128,128,128,.15)' } },
      },
    },
  });
}

/** Ordena las lecturas cronológicamente. Los reportes traen Fecha y una
 *  Hora de franja fija ("6:00 a.m.", "2:00 p.m."...), que como texto no
 *  ordena bien: se traduce a su posición dentro de la lista de franjas. */
function _variablesOrdenarLecturas(filas, horas) {
  const orden = new Map((horas || []).map((h, i) => [h, i]));
  // Ordenar por la hora REAL del reloj, no por la posición de la franja en
  // el formulario. Ahí "2:00 a.m." va de última (cierra el ciclo de turnos),
  // así que la lectura de las 2 a.m. quedaba dibujada al final de su día,
  // después de las 10 p.m. — el eje mostraba "26/08 6 a.m." y luego
  // "26/08 2 a.m.", que es al revés de como pasó el tiempo.
  const minutosDelDia = (f) => {
    // Una lectura sin franja ya trae su minuto del día (Zipaquirá 2: la hora
    // en que se guardó, ver _variablesHoraDeRegistro).
    if (typeof f._minutos === 'number') return f._minutos;
    const hhmm = HORA_REPORTE_A_24H[f.Hora];
    if (hhmm) return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3));
    return (orden.get(f.Hora) ?? 99) * 60;  // franja sin hora conocida: como venga en el formulario
  };
  return filas.slice().sort((a, b) => {
    if (a.Fecha !== b.Fecha) return a.Fecha < b.Fecha ? -1 : 1;
    return minutosDelDia(a) - minutosDelDia(b);
  });
}

/** Por qué un equipo no tiene lecturas en el rango elegido: qué hay en la
 *  hoja, para que se vea si es el nombre del equipo, las fechas o la hoja. */
function _variablesPorQueSinDatos({ hoja, noExiste, filas, col, equipo, desde, hasta }) {
  const n = x => x.toLocaleString('es-CO');
  if (noExiste) return `Todavía no existe la pestaña «${hoja}» en la hoja de la sede: se crea con el primer reporte que se guarde.`;
  if (!filas.length) return `La pestaña «${hoja}» de la hoja de la sede no tiene reportes.`;
  const comparable = t => String(t || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();
  const delEquipo = col ? filas.filter(f => String(f[col] || '').trim() === equipo) : filas;
  if (!delEquipo.length) {
    const parecidos = filas.filter(f => comparable(f[col]) === comparable(equipo));
    if (parecidos.length) {
      return `Hay ${n(parecidos.length)} reportes de «${String(parecidos[0][col]).trim()}», que se parece pero no es igual a «${equipo}» (tildes, mayúsculas o espacios).`;
    }
    if (!filas.some(f => col in f)) return `La pestaña «${hoja}» tiene ${n(filas.length)} reportes, pero no tiene la columna «${col}».`;
    const ultimos = [...new Set(filas.slice(-300).map(f => String(f[col] || '').trim()).filter(Boolean))].slice(0, 4);
    return `La pestaña «${hoja}» tiene ${n(filas.length)} reportes, pero ninguno de «${equipo}»`
      + (ultimos.length ? ` (los últimos son de: ${ultimos.join(', ')}).` : `: la columna «${col}» viene vacía.`);
  }
  const activos = delEquipo.filter(f => f.Estado !== 'Eliminada');
  if (!activos.length) return `Los ${n(delEquipo.length)} reportes de «${equipo}» están eliminados.`;
  const fechas = activos.map(f => String(f.Fecha || '').trim()).filter(Boolean);
  const iso = fechas.filter(x => /^\d{4}-\d{2}-\d{2}/.test(x)).sort();
  if (!fechas.length) return `Hay ${n(activos.length)} reportes de «${equipo}», pero sin fecha: la columna «Fecha» viene vacía.`;
  if (!iso.length) return `Hay ${n(activos.length)} reportes de «${equipo}», pero sus fechas no vienen como AAAA-MM-DD (por ejemplo «${fechas[0]}»): revisa el formato de la columna «Fecha» de la hoja.`;
  return `Hay ${n(activos.length)} reportes de «${equipo}», del ${fmtFecha(iso[0])} al ${fmtFecha(iso[iso.length - 1])}; ninguno entre el ${fmtFecha(desde)} y el ${fmtFecha(hasta)}.`
    + (iso.length < fechas.length ? ` ${n(fechas.length - iso.length)} tienen la fecha en otro formato (por ejemplo «${fechas.find(x => !/^\d{4}-\d{2}-\d{2}/.test(x))}»).` : '');
}

/** Dibuja una gráfica de línea por cada variable del equipo elegido, con
 *  su rango normal sombreado y los puntos fuera de rango en rojo. */
function _variablesDibujar(contId, bloques) {
  const cont = document.getElementById(contId);
  if (!cont) return;
  _variablesDestruirCharts();

  const conDatos = bloques.filter(b => b.lecturas.length);
  if (!conDatos.length) {
    const texto = (bloques[0] && bloques[0].sinDatos) || 'No hay reportes de ese equipo en el rango de fechas elegido.';
    cont.innerHTML = `<div style="color:var(--text3);font-size:13px;text-align:center;padding:26px 0">${esc(texto)}</div>`;
    return;
  }

  // Selector de grupo: con 30 y pico de variables por equipo, poder aislar
  // "Vibracion" o "Motor" es la diferencia entre revisar y perderse.
  const gruposTodos = [];
  conDatos.forEach(b => b.campos.forEach(c => { if (!gruposTodos.includes(c.grupo)) gruposTodos.push(c.grupo); }));
  let htmlTexto = gruposTodos.length > 1 ? `
    <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:12px">
      <label for="varFiltroGrupo" style="font-size:12px;color:var(--text3)">Grupo</label>
      <select id="varFiltroGrupo" data-onchange="_variablesFiltrarGrupo(this.value)" class="form-control" style="max-width:280px">
        <option value="">Todos los grupos</option>
        ${gruposTodos.map(g => `<option value="${esc(g)}">${esc(g)}</option>`).join('')}
      </select>
    </div>` : '';
  const porDibujar = [];
  // Se rotula segun cuantas fuentes tiene CONFIGURADAS el apartado, no
  // cuantas trajeron datos: si los drycoolers solo tienen lecturas de uno
  // de sus dos formularios, el bloque igual debe decir de cual viene.
  const varios = bloques.length > 1;

  conDatos.forEach((bloque, iBloque) => {
  const { lecturas, campos, titulo } = bloque;
  const etiquetas = lecturas.map(f => {
    const d = (f.Fecha || '').split('-');
    return `${d[2] || ''}/${d[1] || ''} ${(f.Hora || '').replace(/:00\s*/, '').replace(/\s/g, '')}`;
  });

  // Una sección por grupo del formulario, conservando su orden original.
  const grupos = [];
  campos.forEach(c => { if (!grupos.includes(c.grupo)) grupos.push(c.grupo); });

  // Cada fuente (cada formulario) es un bloque con su propio eje de
  // tiempo: sus lecturas no coinciden en fecha ni en franja con las de
  // otro formulario, asi que forzarlas a un eje comun desalinearia los
  // puntos. Solo se rotula el bloque cuando hay mas de uno.
  if (varios) htmlTexto += `<div style="margin:${iBloque ? '26px' : '0'} 0 4px;font-weight:700;color:var(--brand);font-size:14px">${esc(titulo || '')}</div>`;
  htmlTexto += `<div style="color:var(--text3);font-size:13px;margin-bottom:14px">
      ${lecturas.length} ${lecturas.length === 1 ? 'lectura' : 'lecturas'} · ${esc(lecturas[0].Fecha)} a ${esc(lecturas[lecturas.length - 1].Fecha)}
    </div>`;

  grupos.forEach(grupo => {
    htmlTexto += `<div class="var-grupo" data-grupo="${esc(grupo)}">
      <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin:18px 0 8px">${esc(grupo)}</div>
      <div class="var-grid">`;
    campos.filter(c => c.grupo === grupo).forEach(campo => {
      const rango = _variablesParsearRango(campo.hint);
      // Casi todos los campos leen su columna; los que definen `valor()`
      // la calculan (la torre derecha de los HOC guarda 4 parametros
      // distintos en la misma columna, ver los campos de secadores).
      const valores = lecturas.map(f => {
        const bruto = typeof campo.valor === 'function' ? campo.valor(f) : f[campo.col];
        // Un campo de `escala` guarda texto de una lista ORDENADA de peor a
        // mejor ("Bajo"..."Alto"): se grafica por su posicion, asi se ve la
        // tendencia (p.ej. un nivel de aceite que va cayendo) igual que con
        // una variable numerica.
        if (campo.escala) {
          const i = campo.escala.findIndex(op => op.toLowerCase() === String(bruto ?? '').trim().toLowerCase());
          return i < 0 ? null : i + 1;
        }
        const v = parseFloat(String(bruto ?? '').replace(',', '.'));
        return isFinite(v) ? v : null;
      });
      const conDato = valores.filter(v => v !== null);
      const fuera = conDato.filter(v => _variablesFueraDeRango(v, rango)).length;
      const canvasId = 'varChart_' + iBloque + '_' + campo.id;

      // En una escala el promedio no significa nada ("Medio bajo y medio"),
      // asi que solo se muestran los extremos, con su etiqueta. Una lista
      // que no va de peor a mejor (la subestación) tampoco tiene extremos:
      // se dice en cuál quedó y cuántas veces cambió.
      const cambios = conDato.filter((v, i) => i && v !== conDato[i - 1]).length;
      const stats = !conDato.length ? 'sin datos'
        : campo.categorica
          ? `última: ${campo.escala[conDato[conDato.length - 1] - 1]} · ${cambios} ${cambios === 1 ? 'cambio' : 'cambios'}`
        : campo.escala
          ? `mín ${campo.escala[Math.min(...conDato) - 1]} · máx ${campo.escala[Math.max(...conDato) - 1]}`
          : `mín ${Math.min(...conDato)} · prom ${(conDato.reduce((a, b) => a + b, 0) / conDato.length).toFixed(1)} · máx ${Math.max(...conDato)}`;

      htmlTexto += `<div style="border:1px solid var(--border);border-radius:8px;padding:10px 12px;background:var(--surface)">
          <div style="font-size:12px;font-weight:600;color:var(--text);line-height:1.3;margin-bottom:2px">${esc(campo.label)}</div>
          <div style="font-size:11px;color:var(--text3);margin-bottom:6px">
            ${stats}${rango ? ' · normal ' + esc(_variablesTextoRango(rango)) : ''}
            ${fuera ? `<span style="color:var(--estado-peligro-tx);font-weight:700"> · ${fuera} fuera de rango</span>` : ''}
          </div>
          <div style="height:230px"><canvas id="${canvasId}"></canvas></div>
        </div>`;
      // La observación que escribió el técnico al confirmar un valor fuera
      // de rango (reporte de compresores) sale al tocar ese punto rojo.
      const observaciones = lecturas.map(f => String(f.ObservacionFueraRango ?? '').trim());
      porDibujar.push({ canvasId, valores, rango, campo, etiquetas, observaciones });
    });
    htmlTexto += `</div></div>`;
  });
  });

  cont.innerHTML = htmlTexto;
  if (!_graficasListas(() => _variablesDibujar(contId, bloques))) return;

  porDibujar.forEach(({ canvasId, valores, rango, etiquetas, campo, observaciones }) => {
    const canvas = document.getElementById(canvasId);
    if (!canvas) return;
    const colorPunto = valores.map(v => _variablesFueraDeRango(v, rango) ? '#b91c1c' : '#2f6fb2');
    const datasets = [{
      data: valores, borderColor: '#2f6fb2', backgroundColor: 'rgba(47,111,178,.10)',
      borderWidth: 1.6, pointRadius: 2.5, pointBackgroundColor: colorPunto, pointBorderColor: colorPunto,
      // Un valor de lista (un estado, una subestación) se queda igual hasta
      // la siguiente lectura: se dibuja en escalones, sin curvas que se
      // salgan por encima o por debajo de los valores posibles.
      fill: true, tension: campo.escala ? 0 : .25, stepped: campo.escalon ? 'after' : false, spanGaps: true,
    }];
    // Los limites del rango normal se dibujan como lineas punteadas: asi se
    // ve de un vistazo si la variable se esta acercando al limite, no solo
    // si ya lo cruzo.
    [['min', '#15803d'], ['max', '#b91c1c']].forEach(([clave, color]) => {
      if (rango && rango[clave] !== undefined) datasets.push({
        data: valores.map(() => rango[clave]), borderColor: color, borderWidth: 1,
        borderDash: [4, 3], pointRadius: 0, fill: false,
      });
    });
    // Línea de PROMEDIO (punteada) para los indicadores de Alta/Baja: así se
    // ve de un vistazo qué lecturas quedaron por encima o por debajo del
    // promedio del rango.
    if (campo.col === 'IndicadorAlta' || campo.col === 'IndicadorBaja') {
      const nums = valores.filter(v => v !== null && isFinite(v));
      if (nums.length) {
        const promLinea = nums.reduce((a, b) => a + b, 0) / nums.length;
        datasets.push({
          label: 'Promedio', data: valores.map(() => promLinea),
          borderColor: '#7c3aed', borderWidth: 1.4, borderDash: [6, 4],
          pointRadius: 0, fill: false, tension: 0,
        });
      }
    }
    _variablesChartsGrupo.push(campo.grupo);
    _variablesCharts.push(new Chart(canvas.getContext('2d'), {
      type: 'line',
      data: { labels: etiquetas, datasets },
      options: {
        responsive: true, maintainAspectRatio: false, animation: false,
        plugins: { legend: { display: false }, tooltip: { filter: it => it.datasetIndex === 0,
          callbacks: { afterLabel: it => _variablesObservacionDePunto(observaciones[it.dataIndex], valores[it.dataIndex], rango) } } },
        scales: {
          // maxTicksLimit: 6 tapaba las franjas: con dos días de reportes se
          // veían solo 4 etiquetas sueltas (6 a.m., 6 p.m., 6 a.m.) y no las
          // seis franjas del día. Con un tope alto y las etiquetas giradas,
          // un rango corto muestra todas las lecturas y uno largo las va
          // salteando solo cuando de verdad no caben.
          x: { ticks: { maxTicksLimit: 24, maxRotation: 60, minRotation: 0, font: { size: 9 } }, grid: { display: false } },
          y: campo.escala
            ? { min: 0.5, max: campo.escala.length + 0.5,
                // Con min 0.5 las marcas caían en 0.5, 1.5... y ninguna tenía
                // texto: el eje quedaba sin rótulos. Se ponen en cada valor.
                afterBuildTicks: eje => { eje.ticks = campo.escala.map((_, i) => ({ value: i + 1 })); },
                ticks: { autoSkip: false, font: { size: 9 }, callback: v => campo.escala[v - 1] || '' },
                grid: { color: 'rgba(128,128,128,.15)' } }
            : { ticks: { font: { size: 9 } }, grid: { color: 'rgba(128,128,128,.15)' } },
        },
      },
    }));
  });
}

/** Muestra solo las graficas de un grupo (o todas si viene vacio).
 *
 *  Se ocultan las secciones ya dibujadas en vez de volver a graficar: con
 *  30 y pico de variables, rehacer todas las instancias de Chart en cada
 *  cambio del filtro seria lento y sin ninguna ganancia.
 *
 *  Chart.js dimensiona el lienzo cuando lo dibuja; si en ese momento estaba
 *  oculto se queda en cero y al mostrarlo aparece en blanco. Por eso, tras
 *  cambiar el filtro, se le pide a las graficas visibles que se redimensionen.
 */
function _variablesFiltrarGrupo(grupo) {
  document.querySelectorAll('.var-grupo').forEach(sec => {
    sec.style.display = (!grupo || sec.dataset.grupo === grupo) ? '' : 'none';
  });
  _variablesCharts.forEach((chart, i) => {
    if (!grupo || _variablesChartsGrupo[i] === grupo) {
      try { chart.resize(); } catch (_) { /* la gráfica ya no está en pantalla */ }
    }
  });
}

/** Lee los reportes del apartado, filtra por equipo y rango de fechas y
 *  manda a dibujar. Se apoya en la cache de lecturas de hojas, que ya se
 *  invalida sola cuando se guarda un reporte nuevo. */
async function variablesGraficar(key) {
  const ap = VARIABLES_APARTADOS.find(a => a.key === key);
  if (!ap || !ap.fuentes || !ap.fuentes.length) return;
  const equipo = document.getElementById('varEquipo-' + key).value;
  const desde  = document.getElementById('varDesde-' + key).value;
  const hasta  = document.getElementById('varHasta-' + key).value;
  const cont   = document.getElementById('varGraficas-' + key);
  const msg    = document.getElementById('varMsg-' + key);

  if (!equipo) { msg.style.color = 'var(--danger)'; msg.textContent = 'Elige un equipo.'; return; }
  if (!desde || !hasta) { msg.style.color = 'var(--danger)'; msg.textContent = 'Elige la fecha desde y hasta.'; return; }
  if (desde > hasta) { msg.style.color = 'var(--danger)'; msg.textContent = 'La fecha "desde" no puede ser posterior a la de "hasta".'; return; }

  msg.style.color = 'var(--text3)'; msg.textContent = 'Cargando lecturas…';
  _variablesDestruirCharts();
  cont.innerHTML = '<div style="color:var(--text3);font-size:13px;text-align:center;padding:26px 0">Cargando…</div>';

  try {
    // Un apartado puede alimentarse de varios formularios (los drycoolers
    // tienen el suyo y ademas el de "Presion Drycooler"). Se leen en
    // paralelo y cada uno se dibuja como su propio bloque.
    const bloques = await Promise.all(ap.fuentes.map(async fuente => {
      // La hoja de un formulario se crea con su primer registro: si todavía
      // no existe (nadie ha guardado ese reporte en la sede), no hay lecturas.
      let noExiste = false;
      let filas = await leerHojaGenericaCacheada(fuente.hoja()).catch(e => {
        if (/Unable to parse range/i.test(e.message)) { noExiste = true; return []; }
        throw e;
      });
      // Algunas fuentes necesitan acomodar sus filas antes de graficar (la
      // Entrega de Turno guarda TurnoId, no Hora).
      if (typeof fuente.preparar === 'function') filas = fuente.preparar(filas);
      const col = fuente.colEquipo;
      const lecturas = _variablesOrdenarLecturas(
        (filas || []).filter(f =>
          // Un formulario sin columna de equipo (colEquipo null) cubre a
          // todos los equipos en la misma fila: no hay nada que filtrar.
          (!col || (f[col] || '').trim() === equipo) &&
          f.Estado !== 'Eliminada' &&
          f.Fecha >= desde && f.Fecha <= hasta),
        fuente.horas());
      // Sin lecturas: se dice qué hay en la hoja (nombre del equipo, fechas)
      // en vez de un "no hay reportes" que no deja ver la causa.
      const sinDatos = lecturas.length ? fuente.sinDatos
        : (!filas.length && fuente.sinDatos) ? fuente.sinDatos
          : _variablesPorQueSinDatos({ hoja: fuente.hoja(), noExiste, filas: filas || [], col, equipo, desde, hasta });
      // Las variables pueden depender de las lecturas (Zipaquirá 2 grafica
      // también las de su formato anterior si hay reportes de entonces).
      return { titulo: fuente.titulo, lecturas, campos: fuente.campos(equipo, lecturas), horas: fuente.horas(), sinDatos };
    }));
    _variablesDibujar('varGraficas-' + key, bloques);
    // Un apartado puede agregar sus propios bloques debajo de las gráficas
    // estándar (Auxiliares agrega el promedio de consumo por hora).
    if (typeof ap.extra === 'function') {
      const htmlTexto = ap.extra(bloques);
      if (htmlTexto) document.getElementById('varGraficas-' + key).insertAdjacentHTML('afterbegin', htmlTexto);
      if (typeof ap.extraDibujar === 'function') ap.extraDibujar(bloques);
    }
    msg.textContent = '';
  } catch (e) {
    cont.innerHTML = '';
    msg.style.color = 'var(--danger)';
    msg.textContent = 'No se pudieron cargar las lecturas: ' + e.message;
  }
}

function variablesMostrarSubTab(nombre) {
  const panel = document.getElementById('panel-variables');
  if (!panel) return;
  _rutaSubpestana('variables', nombre);
  // Una pestaña de las lecturas por formato (Perú) que todavía no se creó.
  if (!document.getElementById('varSub-' + nombre)) _formatosPrepararVariables();
  panel.querySelectorAll('.inv-subpanel').forEach(p => p.classList.remove('active'));
  panel.querySelectorAll('.inv-subtab').forEach(b => b.classList.remove('active'));
  const sub = document.getElementById('varSub-' + nombre);
  const tab = panel.querySelector(`.inv-subtab[data-vartab="${nombre}"]`);
  if (!sub || !tab) return;
  sub.classList.add('active');
  tab.classList.add('active');
  variablesApartadoActual = nombre;
  _variablesRenderApartado(nombre);
  renderSidebarOperaciones();
}

/** Las sedes cuyos reportes grafica Variables: las que tienen al menos un
 *  apartado (Zipaquirá con todos sus reportes técnicos; Zipaquirá 2 con
 *  el de compresores y su entrega de turno). En las demás no se muestra:
 *  antes listaba equipos de Zipaquirá, sin datos. */
function _sedeConReportesTecnicos(sede) { return _apartadosVariablesDe(sede).length > 0; }

/** Abre la seccion Variables en uno de sus apartados. Mismo criterio de
 *  acceso que abrirInventario(): hay que haber entrado a una operacion,
 *  porque las variables son por sede. */
function abrirVariables(apartado) {
  if (!operacionAutenticada) {
    alert('Primero selecciona e ingresa la contraseña de una operación en el panel izquierdo.');
    showPanel('inicio');
    return;
  }
  if (!_sedeConReportesTecnicos(operacionActual)) {
    alert('Variables muestra lo que traen los reportes técnicos, y ' + OPERACIONES[operacionActual].nombre + ' todavía no los tiene.');
    return;
  }

  _rutaNavegar('variables');
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  _actualizarBottomNav(null);
  const panel = document.getElementById('panel-variables');
  panel.classList.add('active');

  // Solo las pestañas de los apartados que tiene la sede (las de las
  // lecturas por formato de Perú se crean aquí).
  _formatosPrepararVariables();
  const propios = _apartadosVariablesDe(operacionActual).map(ap => ap.key);
  panel.querySelectorAll('.inv-subtab[data-vartab]').forEach(b => {
    b.style.display = propios.includes(b.dataset.vartab) ? '' : 'none';
  });
  variablesMostrarSubTab(propios.includes(apartado) ? apartado : propios[0]);
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function volverDeVariables() {
  variablesApartadoActual = null;
  showPanel('pendientes');
  renderSidebarOperaciones();
}

function volverDeInventario() {
  inventarioOperacionActual = null;
  document.body.classList.remove('inv-activo');
  showPanel('pendientes');
  renderSidebarOperaciones();
}

/** Abre el panel de Plan de Mantenimiento de una sede — mismo patrón de
 *  acceso que abrirInventario(): solo se puede abrir el
 *  de la sede activa y ya autenticada. */
function abrirPlanMantenimiento(opKey) {
  if (!operacionAutenticada) {
    alert('Primero selecciona e ingresa la contraseña de una operación en el panel izquierdo.');
    showPanel('inicio');
    return;
  }
  if (opKey !== operacionActual) {
    alert('Solo puedes abrir el plan de mantenimiento de la sede activa: ' + OPERACIONES[operacionActual].nombre);
    return;
  }
  planMantOperacionActual = opKey;

  _rutaNavegar('planmantenimiento');
  document.querySelectorAll('.panel').forEach(p => p.classList.remove('active'));
  document.querySelectorAll('.nav-tab').forEach(b => b.classList.remove('active'));
  _actualizarBottomNav(null);
  document.getElementById('panel-planmantenimiento').classList.add('active');
  document.getElementById('planMantTitulo').innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line></svg> Plan de Mantenimiento — ' + esc(OPERACIONES[opKey].nombre);
  _pmAjustarASede(opKey);

  document.body.classList.add('inv-activo');

  pmMostrarSubTab('registro');

  renderSidebarOperaciones();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

/** Horas de Mantenimiento, Programa 2026 y los tres informes son el programa
 *  por horas de Zipaquirá. En una sede sin él (como Zipaquirá 2) se quedan
 *  Registro y Configuración, con textos que dicen de dónde salen sus horas,
 *  en vez de cinco pestañas que decían "todavía no disponible". */
function _pmAjustarASede(opKey) {
  const sinPrograma = !_pmGeneraOrdenesAutomaticas(opKey);
  const panel = document.getElementById('panel-planmantenimiento');
  panel.classList.toggle('sin-programa', sinPrograma);
  // Una sede sin órdenes automáticas pero con su Programa anual cargado
  // (Perú) igual ve la pestaña del Programa.
  const programa = _pmProgramaVigente(new Date(), opKey);
  panel.classList.toggle('con-programa-anual', !!programa);
  // La pestaña dice el año del programa que va a mostrar (ver _pmProgramaVigente).
  if (programa) document.querySelectorAll('.pm-programa-anio').forEach(el => { el.textContent = programa.anio; });
  document.querySelectorAll('.pm-programa-sede').forEach(el => { el.textContent = OPERACIONES[opKey]?.nombre || opKey; });
  if (!sinPrograma) return;
  const conEmpalme = _empalmeDisponible(opKey);
  const conReporteCompresores = _reportesTecnicosDe(opKey).pestanas.includes('compresores');
  document.getElementById('pmRegistroAyudaSinPrograma').textContent = conReporteCompresores
    ? 'Horas actuales de cada equipo: las del último Reporte de compresores'
      + (conEmpalme ? ' o, si todavía no tiene, las del horómetro anotado al recibirlo en el Empalme de entrega' : '')
      + '. Esta sede todavía no genera órdenes automáticas por horas.'
    : 'Horas actuales de cada equipo. Esta sede todavía no tiene reportes con horómetro ni órdenes automáticas por horas'
      + (conEmpalme ? ': las horas que aparecen son las del horómetro anotado al recibir cada equipo en el Empalme de entrega.' : '.');
  document.getElementById('pmHoraBaseAyudaSinPrograma').textContent = 'Desde qué horómetro se cuentan las horas de cada equipo. Esta sede todavía no genera órdenes automáticas por horas: la hora base queda lista para cuando las haya'
    + (conEmpalme ? ' y se llena sola con el horómetro de la ficha del Empalme de entrega.' : '.');
}

function volverDePlanMantenimiento() {
  planMantOperacionActual = null;
  document.body.classList.remove('inv-activo');
  showPanel('pendientes');
  renderSidebarOperaciones();
}

/** Pinta el cuadro de "Horas de Operación de Equipos": todos los equipos
 *  agrupados por tipo, cada uno con un campo para digitar sus horas
 *  actuales. Reemplaza el formulario anterior (uno-a-la-vez) por un
 *  cuadro único donde se pueden actualizar todos de una sola vez. */
const _PM_SIN_EQUIPOS_EMPRESAS = '<div style="color:var(--text3);font-size:13px">Todavía no hay equipos cargados. Un administrador los carga en el menú → Herramientas → Equipos de las empresas.</div>';

async function pmRenderRegistroHoras() {
  const cont = document.getElementById('pmRegistroHorasContenido');
  if (!cont) return;
  cont.innerHTML = '<div style="color:var(--text3);font-size:13px">Cargando…</div>';

  let horasEquipos;
  try {
    horasEquipos = await cargarHorasEquipos();
  } catch (e) {
    cont.innerHTML = `<div style="color:var(--danger);font-size:13px">${esc(e.message)}</div>`;
    return;
  }
  function horasDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    return fila ? fila.HorasActuales : '';
  }

  function actualizadoDe(equipo) {
    const fila = horasEquipos.find(f => f.Equipo === equipo);
    return fila && fila.UltimaActualizacion ? fila.UltimaActualizacion : '';
  }
  // Equipos cuyo formulario de reporte SI trae horometro. Los demas no
  // pueden recibir horas solas: su reporte no las captura. Una sede sin
  // Cronograma no tiene reportes, así que ahí solo se dice que no hay horas.
  const conHorometro = new Set(Object.values(EQUIPO_REPORTE_A_HORAS));
  const conCronograma = !!CRONOGRAMA_POR_SEDE[planMantOperacionActual];

  const grupos = _pmGruposEquipos(planMantOperacionActual);
  if (!grupos.length) { cont.innerHTML = _PM_SIN_EQUIPOS_EMPRESAS; return; }
  cont.innerHTML = grupos.map(grupo => `
    <div style="margin-bottom:18px">
      <div style="font-size:11px;font-weight:700;color:var(--text3);text-transform:uppercase;letter-spacing:.5px;margin-bottom:8px">${esc(grupo.nombre)}</div>
      <table class="ie-table"><thead><tr><th>Equipo</th><th style="width:160px">Horas actuales</th><th style="width:220px">Última actualización</th></tr></thead><tbody>
        ${grupo.equipos.map(eq => {
          const h = horasDe(eq);
          const cuando = actualizadoDe(eq);
          return `<tr>
          <td><strong>${esc(_equipoSinEmpresa(eq))}</strong></td>
          <td style="font-variant-numeric:tabular-nums">${h === '' || h === undefined ? '<span style="color:var(--text3)">—</span>' : esc(Number(h).toLocaleString('es-CO')) + ' h'}</td>
          <td style="font-size:12px;color:var(--text3)">${
            cuando ? esc(cuando)
                   : !conCronograma ? 'Sin horas registradas'
                   : (conHorometro.has(eq) ? 'Sin reportes todavía'
                                           : '<span style="color:var(--estado-alerta-tx)">Su reporte no captura horómetro</span>')
          }</td>
        </tr>`; }).join('')}
      </tbody></table>
    </div>`).join('');
}


/** Borra todas las filas (excepto el encabezado) de una hoja que cumplan
 *  el predicado, indexando por los encabezados reales — de abajo hacia
 *  arriba en un solo batchUpdate para no desplazar índices a mitad de
 *  camino. Devuelve cuántas filas borró. */
/** Elimina POR COMPLETO la orden que se esta viendo en el detalle: su
 *  fila y todo lo que cuelga de ella (tareas, repuestos, insumos,
 *  servicios y fotos), en Sheets y en el navegador.
 *
 *  Hasta ahora no habia forma de borrar una sola orden: lo unico que
 *  existia borraba TODAS las automaticas de golpe, junto con las horas de
 *  los equipos. Con la generacion automatica encendida hace falta poder
 *  quitar una orden puntual —una duplicada, una creada por error— sin
 *  arrasar con el resto.
 *
 *  Se pide confirmacion escribiendo el numero de la orden: es
 *  irreversible y no es algo que deba pasar por un clic distraido.
 */
async function eliminarOrdenCompleta() {
  const o = allOrdenes.find(x => String(x.id) === String(ordenDetalleId) || x.NumeroOrden === ordenDetalleId);
  if (!o) { alert('No se encontró la orden que estás viendo.'); return; }

  const num = o.NumeroOrden || o.id;
  const confirmado = await pedirDatos({
    titulo: `¿Eliminar la orden ${num}?`,
    texto: `Equipo: ${o.Equipo || '—'}\nTítulo: ${o.Title || '—'}\nEstado: ${o.Estado || '—'}\n\n`
         + 'Se borran también sus tareas, repuestos, insumos, servicios y fotos. Esto no se puede deshacer.',
    campos: [{ nombre: 'numero', etiqueta: 'Para confirmar, escribe el número de la orden', placeholder: String(num), requerido: true }],
    aceptar: 'Eliminar orden', peligro: true,
    validar: d => d.numero.trim() === String(num) ? '' : 'El número no coincide con el de la orden.',
  });
  if (!confirmado) return;

  try {
    // Las fotos de la orden se juntan mientras se borran sus filas (de lo
    // que había en memoria y de lo que trae la hoja Fotos) para mandar
    // después los archivos a la papelera de Drive: antes quedaban ahí para
    // siempre, sin ninguna orden que los nombrara.
    const idsFotos = new Set((o.fotos || []).map(f => f.driveFileId).filter(Boolean));
    const esta = (fila) => {
      if (fila.NumeroOrden !== num) return false;
      if (fila.DriveFileId) idsFotos.add(fila.DriveFileId);
      return true;
    };
    for (const hoja of [SH.ordenes, SH.tareas, SH.repuestos, SH.insumos, SH.servicios, SH.fotos]) {
      // Cada hoja por separado y sin cortar si una falla: es preferible
      // quedar con un resto huerfano en una hoja auxiliar que dejar la
      // orden a medio borrar y no saber cual quedo.
      try { await eliminarFilasDondeCumple(hoja, esta); }
      catch (e) { console.warn('No se pudo limpiar ' + hoja + ':', e.message); }
    }
    for (const id of idsFotos) await _borrarArchivoFotoDrive(id);
    allOrdenes = allOrdenes.filter(x => x.NumeroOrden !== num && String(x.id) !== String(num));
    guardarLocal();
    alert(`Orden ${num} eliminada.`);
    showPanel('pendientes');
    renderPendientes();
    actualizarContadorTab && actualizarContadorTab();
  } catch (e) {
    alert('No se pudo eliminar la orden: ' + e.message);
  }
}

async function eliminarFilasDondeCumple(hoja, predicado) {
  const base = SHEETS_API + '/v4/spreadsheets/' + GOOGLE_CONFIG.spreadsheetId;
  const hdrs = { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' };
  const resp = await fetch(base + '/values/' + encodeURIComponent(hoja + '!A:ZZ'), { headers: hdrs });
  if (resp.status === 401) { mostrarModalSesionExpirada(); throw new Error('Token expirado'); }
  if (!resp.ok) {
    const txt = await resp.text();
    let msg = 'Error ' + resp.status;
    try { msg = JSON.parse(txt).error?.message || msg; } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    throw new Error('No se pudo leer ' + hoja + ' antes de borrar: ' + msg);
  }
  const d = await resp.json();
  const valores = d.values || [];
  if (valores.length < 2) return 0;
  const cols = valores[0];
  const filasABorrar = [];
  for (let i = 1; i < valores.length; i++) {
    const obj = _filaComoObjeto(cols, valores[i]);
    if (predicado(obj)) filasABorrar.push(i + 1); // número de fila real en la hoja (1-based)
  }
  if (!filasABorrar.length) return 0;

  const metaR = await fetch(base + '?fields=sheets.properties', { headers: hdrs });
  const meta = await metaR.json();
  const sheetProps = (meta.sheets || []).find(s => s.properties.title === hoja);
  if (!sheetProps) throw new Error('No se encontró la hoja ' + hoja);
  const sheetId = sheetProps.properties.sheetId;

  const requests = filasABorrar.slice().sort((a, b) => b - a).map(fila => ({
    deleteDimension: { range: { sheetId, dimension: 'ROWS', startIndex: fila - 1, endIndex: fila } }
  }));
  const delResp = await fetch(base + ':batchUpdate', { method: 'POST', headers: hdrs, body: JSON.stringify({ requests }) });
  if (!delResp.ok) throw new Error('No se pudieron borrar filas de ' + hoja + ' (HTTP ' + delResp.status + ')');
  _invalidarCacheHoja(hoja);
  return filasABorrar.length;
}


/** Sub-navegación del panel Plan de Mantenimiento (Registro / Horas de
 *  Mantenimiento) — con querySelectorAll acotado a este panel para no
 *  interferir con la sub-navegación (con las mismas clases CSS) del
 *  panel de Inventario. */
