// Sincronización sin conexión, copia local y ciclo de la orden.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   SINCRONIZACIÓN AUTOMÁTICA SIN CONEXIÓN (PWA)
   Las órdenes creadas sin internet quedan marcadas con
   _pendienteSync=true; apenas vuelve la señal, se suben
   solas a Google Sheets sin que el usuario tenga que
   volver a crearlas.
══════════════════════════════════════════════ */
let _sincronizandoPendientes = false;

async function intentarSincronizarPendientes() {
  if (_sincronizandoPendientes) return; // evita ejecuciones duplicadas
  const pendientes = allOrdenes.filter(o => o._pendienteSync);
  if (!pendientes.length || !navigator.onLine || !googleAccessToken) return;

  _sincronizandoPendientes = true;
  let subidas = 0;

  for (const orden of pendientes) {
    try {
      await guardarOrdenEnSheets(orden, { reintento: true });
      delete orden._pendienteSync;
      orden._enSheets = true;
      subidas++;
    } catch (e) {
      console.warn('No se pudo sincronizar la orden', orden.NumeroOrden, e.message);
      // Si fue un error real de Google (no de conexión), dejamos de intentar
      // las demás por ahora para no inundar de errores; se reintentará luego.
      if (navigator.onLine) break;
    }
  }

  guardarLocal();
  mostrarIndicadorStorage(allOrdenes.filter(o => o._pendienteSync).length === 0);
  _sincronizandoPendientes = false;

  if (subidas > 0) {
    const aviso = document.createElement('div');
    aviso.style = 'position:fixed;bottom:18px;right:18px;background:var(--brand-fondo);color:white;padding:12px 18px;border-radius:8px;font-size:13px;box-shadow:0 6px 24px rgba(0,0,0,.25);z-index:4000';
    aviso.innerHTML = `<span style="display:inline-block;width:7px;height:7px;border-radius:50%;background:#4ade80;margin-right:2px"></span> ${subidas} orden(es) sincronizada(s) con Google Sheets.`;
    document.body.appendChild(aviso);
    setTimeout(() => aviso.remove(), 4000);
  }
}

// Apenas el navegador detecta que volvió la conexión, intenta sincronizar.
window.addEventListener('online', () => { setTimeout(intentarSincronizarPendientes, 1500); });

// Respaldo: revisa cada 60s mientras la pestaña esté abierta, por si el
// evento 'online' no se dispara de forma confiable en algún dispositivo.
setInterval(intentarSincronizarPendientes, 60000);

/* ══════════════════════════════════════════════
   PERSISTENCIA LOCAL (localStorage)
   Respaldo cuando SharePoint no está disponible
══════════════════════════════════════════════ */
const LS_KEY = 'ordenesTrabajo_v1_' + operacionActual;

/* ══════════════════════════════════════════════
   COPIA LOCAL DE LAS ÓRDENES

   El navegador da 5 MB por sitio, y en esos 5 MB cabía todo el historial
   de órdenes… hasta que dejó de caber. Una firma se guarda como imagen y
   pesa unos 21 KB; una orden cerrada trae dos, así que pesa 44,8 KB — de
   los cuales 41,9 son las firmas. A ese ritmo el tope llegaba en 114
   órdenes, y llegaba en silencio: el error se atrapaba con un console.warn
   que nadie mira.

   Dos cambios. Uno: las firmas de las órdenes viejas no se guardan aquí
   —ya están en Sheets, y de allá se leen cuando hagan falta—, pero SÍ se
   guardan las de las últimas ORDENES_CON_FIRMA_LOCAL, para poder sacar el
   PDF de una orden reciente estando sin señal, que es el caso real. Con
   eso el techo pasa de 114 a más de mil. Dos: si aun así se llena, ahora
   se ve en pantalla y quien guardó se entera.
══════════════════════════════════════════════ */

// Cuántas órdenes recientes conservan sus firmas en el dispositivo.
// 40 × 42 KB ≈ 1,7 MB, y quedan más de 3 MB para el resto del historial.
const ORDENES_CON_FIRMA_LOCAL = 40;

/** La lista tal como se va a guardar: completa para las órdenes recientes
 *  y para las que todavía no han subido, y sin firmas para el resto.
 *
 *  Una firma solo se quita si consta que Sheets ya la tiene (_firmasEnSheets,
 *  anotado al leer). Si no consta, se guarda igual: esta copia podría ser
 *  lo único que la tenga, y perderla sería perder la firma del operario. */
function _ordenesParaGuardarLocal() {
  const recientes = new Set(
    allOrdenes.slice()
      .sort((a, b) => String(b.FechaCreacion || '').localeCompare(String(a.FechaCreacion || '')))
      .slice(0, ORDENES_CON_FIRMA_LOCAL)
      .map(o => o.NumeroOrden || o.id)
  );

  return allOrdenes.map(o => {
    if (o._pendienteSync) return o;                      // no ha subido: aquí está su única copia
    if (recientes.has(o.NumeroOrden || o.id)) return o;  // reciente: se conserva para el PDF sin señal
    const enSheets = o._firmasEnSheets || [];
    if (!enSheets.length) return o;                      // no consta que Sheets las tenga
    const copia = Object.assign({}, o);
    enSheets.forEach(campo => { copia[campo] = ''; });
    return copia;
  });
}

/** El bloque de una firma en el PDF de la orden: la imagen si la tenemos,
 *  una nota si está guardada pero no se pudo traer, y nada si la orden
 *  sencillamente no se firmó. */
function _bloqueFirmaPdf(orden, campo, titulo) {
  if (orden[campo]) {
    return `<div class="section-title">${titulo}</div>
<div style="padding:10px;background:var(--surface2);border-radius:6px;margin-bottom:16px">
  <img src="${_srcFirma(orden[campo])}" style="max-height:70px;max-width:260px">
</div>`;
  }
  if (_firmaGuardadaPeroNoDisponible(orden, campo)) {
    return `<div class="section-title">${titulo}</div>
<div style="padding:10px;background:var(--surface2);border-radius:6px;margin-bottom:16px;font-size:11px;color:var(--text2);font-style:italic">
  La firma está guardada en el sistema, pero no se pudo traer sin conexión. Genera el PDF con internet para incluirla.
</div>`;
  }
  return '';
}

/** ¿Esa firma existe en Sheets pero no en esta copia? Pasa al abrir una
 *  orden vieja sin señal: su firma no viaja en la copia del dispositivo.
 *  Hay que decirlo, porque una orden sin firma y una orden cuya firma no
 *  se pudo traer se ven igual, y en un soporte de mantenimiento no son
 *  lo mismo. */
function _firmaGuardadaPeroNoDisponible(orden, campo) {
  return !orden[campo] && (orden._firmasEnSheets || []).indexOf(campo) !== -1;
}

function guardarLocal() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(_ordenesParaGuardarLocal()));
    _avisarMemoriaLlena(false);
    return true;
  } catch (e) {
    console.warn('No se pudo guardar en localStorage:', e.message);
    _avisarMemoriaLlena(true);
    return false;
  }
}

/** Barra fija avisando que el dispositivo ya no puede guardar más. Mientras
 *  esté llena, lo que se cree sin señal NO queda respaldado aquí, así que
 *  el operario tiene que saberlo en el momento, no descubrirlo después. */
function _avisarMemoriaLlena(llena) {
  const existente = document.getElementById('avisoMemoriaLlena');
  if (!llena) { if (existente) existente.remove(); return; }
  if (existente) return;

  const barra = document.createElement('div');
  barra.id = 'avisoMemoriaLlena';
  barra.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:5000;background:#8a2c12;color:#fff;'
    + 'padding:12px 14px;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.3);display:flex;align-items:center;'
    + 'gap:10px;font-size:13px;line-height:1.4';
  barra.innerHTML = '<span style="flex:1">La memoria de este dispositivo está llena. '
    + '<strong>Lo que hagas sin señal puede perderse.</strong> Trabaja con internet hasta liberarla, '
    + 'o usa «Limpiar caché» en Herramientas, al final del menú.</span>'
    + '<span id="cerrarAvisoMemoria" style="cursor:pointer;font-size:16px;padding:0 4px">✕</span>';
  document.body.appendChild(barra);
  barra.querySelector('#cerrarAvisoMemoria').onclick = () => barra.remove();
}

function cargarLocal() {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return [];
    const data = JSON.parse(raw);
    // Los repuestos/insumos se dejan tal cual — un mismo producto puede
    // aparecer 2 veces en la misma orden a propósito (2 lotes de
    // inventario distintos, cada uno con su propio precio).
    data.forEach(o => {
      if (o.Prioridad === 'Normal') o.Prioridad = 'Media'; // compatibilidad con órdenes guardadas antes del cambio de nombre
    });
    return data;
  } catch(e) {
    return [];
  }
}

/* ══════════════════════════════════════════════
   LIMPIAR FORMULARIO NUEVA ORDEN
══════════════════════════════════════════════ */
function limpiarFormulario() {
  ['f_descripcion','f_equipo','f_autorizadaPor','f_responsable','f_supervisor',
   'f_seguridad','f_observaciones'].forEach(id => {
    const el = document.getElementById(id);
    if (el) el.value = '';
  });
  document.getElementById('f_tipo').value     = '';
  document.getElementById('f_prioridad').value = 'Media';
  document.getElementById('f_fechaInicio').value = '';
  document.getElementById('f_fechaFin').value    = '';
  document.getElementById('f_solicitadaPor').value = currentUser.name;
  // Reiniciar tablas
  document.getElementById('tbody_tareas').innerHTML    = '';
  document.getElementById('tbody_repuestos').innerHTML = '';
  document.getElementById('tbody_insumos').innerHTML   = '';
  document.getElementById('tbody_servicios').innerHTML = '';
  initDefaultRows();
  // Limpiar firma
  if (drawCtx && drawCanvas) {
    drawCtx.clearRect(0, 0, drawCanvas.width, drawCanvas.height);
    document.getElementById('sigPreview').style.display = 'none';
  }
}

/* ══════════════════════════════════════════════
   GUARDAR ORDEN
══════════════════════════════════════════════ */
/** El NumeroOrden es la ÚNICA clave que usa todo el sistema para encontrar,
 *  actualizar y borrar filas de una orden en Sheets (verDetalle, editar,
 *  cerrar, actualizarOrdenEnSheets, reemplazarFilasOrden...). Antes se
 *  generaba con los últimos 5 dígitos de Date.now(), que se repiten cada
 *  100 segundos — dos órdenes creadas (en el mismo o distinto dispositivo)
 *  con ese mismo residuo terminaban con el mismo número, y guardar/cerrar
 *  una borraba en Sheets las tareas/repuestos/insumos de la otra. Ahora se
 *  usa el timestamp completo en base36 más un sufijo aleatorio (crypto,
 *  no Math.random), y además se revisa contra las órdenes ya cargadas en
 *  este dispositivo por si acaso — la combinación hace que una colisión
 *  real sea, en la práctica, imposible.
 *
 *  `yaUsados` es un Set opcional con los números de un lote que todavía no
 *  se ha guardado: las órdenes automáticas se arman todas en memoria antes
 *  de subirlas, así que en ese momento aún no están en allOrdenes. */
function generarNumeroOrdenUnico(yaUsados) {
  let numero;
  do {
    const ts = Date.now().toString(36).toUpperCase();
    const azar = new Uint8Array(3);
    crypto.getRandomValues(azar);
    const sufijo = Array.from(azar).map(b => b.toString(36).toUpperCase().padStart(2, '0')).join('');
    numero = 'OT-' + ts + sufijo;
  } while (allOrdenes.some(o => o.NumeroOrden === numero) || (yaUsados && yaUsados.has(numero)));
  if (yaUsados) yaUsados.add(numero);
  return numero;
}

async function guardarOrden() {
  const btn   = document.getElementById('btnGuardar');
  const alert = document.getElementById('alertGuardar');
  alert.className = 'alert'; alert.textContent = '';

  const datos = {
    Title:              document.getElementById('f_descripcion').value,
    Equipo:             document.getElementById('f_equipo').value,
    TipoMantenimiento:  document.getElementById('f_tipo').value,
    Prioridad:          document.getElementById('f_prioridad').value,
    SolicitadaPor:      document.getElementById('f_solicitadaPor').value,
    AutorizadaPor:      document.getElementById('f_autorizadaPor').value,
    Responsable:        document.getElementById('f_responsable').value,
    FechaInicio:        document.getElementById('f_fechaInicio').value,
    Supervisor:         document.getElementById('f_supervisor').value,
    FechaFin:           document.getElementById('f_fechaFin').value,
    MedidasSeguridad:   document.getElementById('f_seguridad').value,
    Observaciones:      document.getElementById('f_observaciones').value,
    Estado:             'Pendiente',
    FirmaCreador:       sigDataUrl('sigCanvas') || '',
    UserEmail:          currentUser.email,
    tareas:             readTable('tbody_tareas','tarea'),
    repuestos:          readTable('tbody_repuestos','repuesto'),
    insumos:            readTable('tbody_insumos','insumo'),
    servicios:          readTable('tbody_servicios','servicio'),
  };

  if (!datos.Title || !datos.Equipo) {
    alert.className = 'alert alert-err show';
    alert.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> Descripción y Equipo son obligatorios.';
    return;
  }

  btn.disabled = true; btn.textContent = 'Guardando...';

  try {
    const numOrden = generarNumeroOrdenUnico();
    datos.NumeroOrden = numOrden;

    const nuevaOrden = {
      id: numOrden,
      NumeroOrden: numOrden,
      Title: datos.Title, Equipo: datos.Equipo,
      TipoMantenimiento: datos.TipoMantenimiento,
      Prioridad: datos.Prioridad, Estado: 'Pendiente',
      SolicitadaPor: datos.SolicitadaPor, AutorizadaPor: datos.AutorizadaPor,
      FechaInicio: datos.FechaInicio, FechaFin: datos.FechaFin,
      Responsable: datos.Responsable, Supervisor: datos.Supervisor,
      MedidasSeguridad: datos.MedidasSeguridad, Observaciones: datos.Observaciones,
      FirmaCreador: datos.FirmaCreador, UserEmail: datos.UserEmail,
      tareas:    datos.tareas    || [],
      repuestos: datos.repuestos || [],
      insumos:   datos.insumos   || [],
      servicios: datos.servicios || [],
      CostoTotal: 0, FechaCreacion: new Date().toISOString()
    };

    // Guardar siempre en localStorage primero
    allOrdenes.push(nuevaOrden);
    guardarLocal();

    // Intentar guardar en Google Sheets
    let sheetsOk = false;
    let sheetsError = '';
    let esSinConexion = false;
    if (googleAccessToken) {
      try {
        await guardarOrdenEnSheets(nuevaOrden);
        sheetsOk = true;
        nuevaOrden._enSheets = true;
        guardarLocal();
      } catch(e) {
        sheetsError = e.message;
        console.error('Error Sheets:', e);
        if (/token expirado/i.test(e.message) || /401/.test(e.message)) {
          mostrarModalSesionExpirada();
        }
        // Sin conexión (no es un error de Google, es que no hay internet en este momento)
        esSinConexion = !navigator.onLine || e instanceof TypeError || /failed to fetch|network/i.test(e.message);
      }
    } else {
      sheetsError = 'Sin token de Google. Cierra sesión y vuelve a ingresar.';
    }

    if (sheetsOk) {
      alert.className = 'alert alert-ok show';
      alert.innerHTML = `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline></svg> Orden <strong>${numOrden}</strong> guardada en Google Sheets. <a href="#" data-onclick="verDetalle(${_jsArg(numOrden)});showPanel('detalle');return false" style="color:var(--accent2-tx);font-weight:700">Ver orden →</a>`;
      mostrarIndicadorStorage(true);
    } else if (esSinConexion) {
      // Sin internet: queda en cola y se sube SOLA cuando vuelva la señal — no hay que recrearla.
      nuevaOrden._pendienteSync = true;
      if (!guardarLocal()) {
        // La memoria del dispositivo está llena: la orden solo existe en
        // esta pestaña y se pierde al cerrarla. Decirlo ahora, mientras el
        // operario todavía tiene el formulario lleno y puede anotarla.
        alert.className = 'alert alert-err show';
        alert.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> '
          + `Sin conexión y con la memoria del dispositivo llena: la orden <strong>${numOrden}</strong> `
          + '<strong>NO quedó guardada</strong>. No cierres esta pestaña — anota los datos o espera a tener '
          + 'internet y vuelve a guardarla.';
        mostrarIndicadorStorage(false);
        actualizarContadorTab && actualizarContadorTab();
        return;   // sin limpiar el formulario: los datos siguen a la vista
      }
      alert.className = 'alert alert-ok show';
      alert.innerHTML = `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M22.61 16.95A5 5 0 0 0 18 10h-1.26a8 8 0 0 0-7.05-6M5 5a8 8 0 0 0 4 15h9a5 5 0 0 0 1.7-.3"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg> Sin conexión: la orden <strong>${numOrden}</strong> quedó guardada en este dispositivo y se subirá sola a Google Sheets apenas vuelva el internet (no necesitas crearla de nuevo). <a href="#" data-onclick="verDetalle(${_jsArg(numOrden)});showPanel('detalle');return false" style="color:var(--accent2-tx);font-weight:700">Ver orden →</a>`;
      mostrarIndicadorStorage(false);
    } else {
      // Hubo internet, pero Google rechazó la solicitud por otra razón (permisos, etc.)
      alert.className = 'alert alert-err show';
      alert.innerHTML = `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:13px;height:13px;vertical-align:-2px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> La orden <strong>${numOrden}</strong> NO se pudo guardar en Google Sheets (${esc(sheetsError)}). Se guardó solo en este navegador como respaldo — vuelve a iniciar sesión y créala de nuevo para que quede en el Sheet. <a href="#" data-onclick="verDetalle(${_jsArg(numOrden)});showPanel('detalle');return false" style="color:var(--accent2-tx);font-weight:700">Ver orden →</a>`;
      mostrarIndicadorStorage(false);
    }
    actualizarContadorTab && actualizarContadorTab();
    // Limpiar formulario para nueva orden
    limpiarFormulario();

  } catch(e) {
    alert.className = 'alert alert-err show';
    alert.textContent = 'Error al guardar: ' + e.message;
  } finally {
    btn.disabled = false;
    btn.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z"></path><polyline points="17 21 17 13 7 13 7 21"></polyline><polyline points="7 3 7 8 15 8"></polyline></svg> Guardar y enviar para aprobación';
  }
}

/* ══════════════════════════════════════════════
   CARGAR LISTA DE ÓRDENES
══════════════════════════════════════════════ */
async function cargarOrdenes() {
  cargarEquiposEmpresas(); // Antioquia: sus empresas y equipos (en paralelo)
  cargarEquiposAgregados(); // los equipos que la sede agregó (en paralelo)
  cargarTecnicosOperacion(); // y los técnicos que agregó o quitó
  cargarConfiguracion(); // los formatos de lectura armados en la app
  if (esAdmin()) cargarMejoras(); // las ideas nuevas del equipo (el número en el menú)
  _aplicarCambiosDeCodigo(); // una sola vez: el historial con los códigos nuevos
  document.getElementById('spinnerLista')?.classList.add('show');
  // Mientras llegan los datos, mostrar skeletons en los contenedores de lista
  // (se reemplazan al terminar por el render real). Da sensación de rapidez.
  // Solo en la primera carga (contenedor vacío) — en refrescos posteriores ya
  // hay contenido y no se pone skeleton, para no parpadear.
  ['pendientesContainer', 'realizadasContainer', 'listaContainer'].forEach(id => {
    const c = document.getElementById(id);
    if (c && c.children.length === 0) c.innerHTML = _htmlSkeletonOrdenes(4);
  });
  try {
    await detectarNombreHoja(); // ← detectar nombre real de hoja primero
    const sheetsOrdenes = await cargarOrdenesDeSheets();
    const local = cargarLocal();

    if (sheetsOrdenes.length > 0) {
      // Merge: para cada orden de Sheets, si en localStorage hay una versión con campos
      // más completos (firmas), usarlos como respaldo.
      // IMPORTANTE: repuestos/insumos/tareas se toman SIEMPRE de Sheets (fuente de verdad).
      // Solo se usa localStorage para firmas si Sheets no las tiene.
      const camposFirma = ['FirmaCreador','FirmaCierre'];
      sheetsOrdenes.forEach(sOrden => {
        const lOrden = local.find(l => l.NumeroOrden === sOrden.NumeroOrden);
        if (lOrden) {
          camposFirma.forEach(campo => {
            const sheetEmpty = !sOrden[campo];
            const localFull  = !!lOrden[campo];
            if (sheetEmpty && localFull) sOrden[campo] = lOrden[campo];
          });
          // Si Sheets no trajo items (hoja auxiliar vacía), usar localStorage como respaldo
          // pero deduplicar por codigo+nombre para evitar duplicados acumulados
          ['tareas','repuestos','insumos'].forEach(campo => {
            const sheetEmpty = !sOrden[campo] || sOrden[campo].length === 0;
            if (sheetEmpty && lOrden[campo] && lOrden[campo].length > 0) {
              // Deduplicar: última aparición por clave codigo+nombre
              const seen = {};
              lOrden[campo].forEach(item => {
                const key = (item.codigo||'') + '|' + (item.nombre||item.descripcion||'').trim().toLowerCase();
                seen[key] = item;
              });
              sOrden[campo] = Object.values(seen);
            }
          });
        }
      });

      // Cada orden que vino de Sheets queda marcada: así se sabe, la próxima
      // vez, que ya estuvo allá.
      sheetsOrdenes.forEach(o => { o._enSheets = true; });

      // Locales que no están en Sheets: solo vuelven las que nunca llegaron
      // allá (en cola sin señal, o que Google rechazó y quedaron de respaldo
      // en este equipo). Una que SÍ estuvo en Sheets y ya no está fue
      // eliminada desde otro equipo; antes se volvía a agregar y la orden
      // borrada reaparecía en todos los celulares que la tenían guardada.
      local.forEach(localItem => {
        const existe = sheetsOrdenes.find(o => o.NumeroOrden === localItem.NumeroOrden);
        if (existe) return;
        if (localItem._pendienteSync || !localItem._enSheets) sheetsOrdenes.push(localItem);
      });

      allOrdenes = sheetsOrdenes;
      guardarLocal();
    } else {
      allOrdenes = cargarLocal();
    }
    filtrarOrdenes();
    actualizarContadorTab && actualizarContadorTab();
    mostrarIndicadorStorage(true);
    _ultimaCargaOrdenesMs = Date.now(); // marca de frescura: lectura de Sheets exitosa
  } catch(e) {
    console.warn('Google Sheets no disponible, cargando desde localStorage:', e.message);
    allOrdenes = cargarLocal();
    filtrarOrdenes();
    actualizarContadorTab && actualizarContadorTab();
    mostrarIndicadorStorage(false);
  } finally {
    document.getElementById('spinnerLista')?.classList.remove('show');
    document.getElementById('spinnerPend')?.classList.remove('show');
    document.getElementById('spinnerReal')?.classList.remove('show');
  }
}

/** Las órdenes que dejan pasar los filtros de "Lista" (texto, estado y
 *  tipo). La usan la lista y el botón "Exportar", para que el archivo
 *  traiga exactamente lo que se está viendo. */
function _ordenesFiltradasLista() {
  const txt    = document.getElementById('filtroTexto')?.value.toLowerCase() || '';
  const estado = document.getElementById('filtroEstado')?.value || '';
  const tipo   = document.getElementById('filtroTipo')?.value || '';
  return allOrdenes.filter(o => {
    const matchTxt  = !txt    || (o.Title||'').toLowerCase().includes(txt)
                               || (o.NumeroOrden||'').toLowerCase().includes(txt)
                               || (o.Equipo||'').toLowerCase().includes(txt);
    const matchEst  = !estado || o.Estado === estado;
    const matchTipo = !tipo   || o.TipoMantenimiento === tipo;
    return matchTxt && matchEst && matchTipo;
  });
}

/** El filtro de estado trae los tres que usa la app hoy (Pendiente, En
 *  ejecución, Cerrada). Si quedan órdenes viejas con otro estado (Borrador,
 *  Aprobada, Rechazada...), ese estado se agrega para poder encontrarlas. */
function _completarFiltroEstado() {
  const sel = document.getElementById('filtroEstado');
  if (!sel) return;
  const presentes = new Set(Array.from(sel.options).map(o => o.value));
  Array.from(new Set(allOrdenes.map(o => o.Estado).filter(Boolean)))
    .filter(e => !presentes.has(e))
    .sort()
    .forEach(e => sel.insertAdjacentHTML('beforeend', `<option value="${esc(e)}">${esc(e)}</option>`));
}

function filtrarOrdenes() {
  _completarFiltroEstado();
  // Las vistas guardadas de este equipo (informes.js), la primera vez.
  if (typeof pintarVistasOrdenes === 'function' && !document.getElementById('filtroVista')?.options.length) pintarVistasOrdenes();
  const filtered = _ordenesFiltradasLista();

  const div = document.getElementById('listaContainer');
  if (!filtered.length) {
    div.innerHTML = allOrdenes.length
      ? _estadoVacio({ icono: 'buscar', titulo: 'No hay órdenes con esos filtros', detalle: 'Prueba con otra búsqueda o quita los filtros.', boton: { texto: 'Quitar filtros', onclick: 'limpiarFiltrosLista()' } })
      : _estadoVacio({ icono: 'lista', titulo: 'Todavía no hay órdenes', detalle: 'Las órdenes que se creen en esta sede aparecerán aquí.' });
    return;
  }

  div.innerHTML = filtered.slice().reverse().map(o => `
    <div class="order-item" data-onclick="verDetalle(${_jsArg(o.id||o.NumeroOrden)})">
      <div>
        <div style="display:flex;align-items:center;gap:10px;margin-bottom:4px">
          <span class="order-num">${esc(o.NumeroOrden||'—')}</span>
          <span class="badge ${badgeClass(o.Estado)}">${esc(o.Estado||'Borrador')}</span>
          ${o.Prioridad==='Urgente' ? '<span class="badge" style="background:var(--estado-peligro-bg);color:var(--estado-peligro-tx);display:inline-flex;align-items:center;gap:4px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px"><circle cx="12" cy="12" r="10"></circle><line x1="12" y1="8" x2="12" y2="12"></line><line x1="12" y1="16" x2="12.01" y2="16"></line></svg> Urgente</span>' : ''}
          ${typeof _autoHtmlSla === 'function' ? _autoHtmlSla(o) : ''}
        </div>
        <div class="order-desc">${esc(o.Title||'Sin descripción')}</div>
        <div class="order-meta">
          <span><strong>${esc(o.Equipo||'—')}</strong>${typeof _actHtmlCriticidad === 'function' ? ' ' + _actHtmlCriticidad(o.Equipo) : ''}</span>
          <span>${esc(o.TipoMantenimiento||'—')}</span>
          <span>Responsable: ${esc(o.Responsable||'—')}</span>
          <span>Inicio: ${fmtFecha(o.FechaInicio)}</span>
        </div>
      </div>
      <div style="text-align:right;font-size:12px;color:var(--text3)">
        ${(() => {
          const costo = o.Estado === 'Cerrada' ? parseFloat(o.CostoReal) : parseFloat(o.CostoTotal);
          return costo > 0 ? '$' + costo.toLocaleString('es-CO') : '';
        })()}
      </div>
    </div>`).join('');
}

function badgeClass(estado) {
  if (!estado) return 'badge-draft';
  if (estado.includes('Pendiente')) return 'badge-pending';
  if (estado === 'Aprobada')        return 'badge-approved';
  if (estado === 'Rechazada')       return 'badge-rejected';
  if (estado === 'Cerrada')         return 'badge-closed';
  return 'badge-draft';
}

/* ══════════════════════════════════════════════
   VER DETALLE
══════════════════════════════════════════════ */
/** Comparte el enlace directo de la orden abierta (#/orden/OT-…): en el
 *  celular abre el menú de compartir (WhatsApp, correo…); si no hay, lo
 *  copia. Quien lo abre entra a esa orden con su usuario y la clave de la
 *  sede (auditoría N-02). */
async function compartirEnlaceOrden() {
  const orden = allOrdenes.find(o => String(o.id) === String(ordenDetalleId) || o.NumeroOrden === ordenDetalleId) || {};
  const numero = orden.NumeroOrden || ordenDetalleId;
  if (!numero) return;
  const url = location.origin + location.pathname + _hashDeRuta('orden/' + numero);
  const titulo = 'Orden ' + numero + (orden.Title ? ' — ' + orden.Title : '') + ' (' + (OPERACIONES[operacionActual]?.nombre || '') + ')';
  if (navigator.share) {
    try { await navigator.share({ title: titulo, text: titulo, url }); return; }
    catch (e) { if (e && e.name === 'AbortError') return; }
  }
  try {
    await navigator.clipboard.writeText(url);
    aviso('Enlace de la orden ' + numero + ' copiado. Quien lo abra entra a esa orden con su usuario y la clave de la sede.', 'exito');
  } catch (_) {
    aviso('Copia este enlace: ' + url, 'info');
  }
}

/** Detalle de la orden: la tabla de repuestos, insumos o servicios (son
 *  iguales salvo el título), con su subtotal por fila y su total. */
function _htmlMaterialesDetalle(titulo, lista, rotuloTotal, vacio) {
  let salida = '';
  salida += '<div class="detail-section"><div class="detail-section-title">' + titulo + '</div>';
  if (lista.length) {
    var total = lista.reduce(function(s,r){ return s + (Number(r.cantidad||0) * Number(r.costoUnitario||r.costoUnit||0)); }, 0);
    salida += '<div style="padding:12px 18px;overflow-x:auto"><table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:12px">';
    salida += '<thead><tr style="background:var(--brand-light)">';
    salida += '<th style="padding:7px 10px;color:var(--brand);font-size:11px;border-bottom:2px solid var(--brand-mid)">Código</th>';
    salida += '<th style="padding:7px 10px;color:var(--brand);font-size:11px;border-bottom:2px solid var(--brand-mid)">Nombre</th>';
    salida += '<th style="padding:7px 10px;text-align:right;color:var(--brand);font-size:11px;border-bottom:2px solid var(--brand-mid)">Cantidad</th>';
    salida += '<th style="padding:7px 10px;color:var(--brand);font-size:11px;border-bottom:2px solid var(--brand-mid)">Unidad</th>';
    salida += '<th style="padding:7px 10px;text-align:right;color:var(--brand);font-size:11px;border-bottom:2px solid var(--brand-mid)">Costo unit.</th>';
    salida += '<th style="padding:7px 10px;text-align:right;color:var(--brand);font-size:11px;border-bottom:2px solid var(--brand-mid)">Subtotal</th>';
    salida += '</tr></thead><tbody>';
    lista.forEach(function(r) {
      var sub = Number(r.cantidad||0) * Number(r.costoUnitario||r.costoUnit||0);
      salida += '<tr style="border-bottom:1px solid var(--border)">';
      salida += '<td style="padding:6px 10px;font-family:monospace">' + esc(r.codigo||'—') + '</td>';
      salida += '<td style="padding:6px 10px">' + esc(r.nombre||'—') + '</td>';
      salida += '<td style="padding:6px 10px;text-align:right">' + esc(r.cantidad||'0') + '</td>';
      salida += '<td style="padding:6px 10px">' + esc(r.unidades||'und') + '</td>';
      salida += '<td style="padding:6px 10px;text-align:right">' + fmtCOP(r.costoUnitario||r.costoUnit||0) + '</td>';
      salida += '<td style="padding:6px 10px;text-align:right;font-weight:600">' + fmtCOP(sub) + '</td>';
      salida += '</tr>';
    });
    salida += '<tr style="background:var(--brand-light);font-weight:700">';
    salida += '<td colspan="5" style="padding:7px 10px;text-align:right;color:var(--brand)">' + rotuloTotal + '</td>';
    salida += '<td style="padding:7px 10px;text-align:right;color:var(--brand)">' + fmtCOP(total) + '</td>';
    salida += '</tr></tbody></table></div>';
  } else {
    salida += '<div style="padding:12px 18px;color:var(--text3);font-size:12px;font-style:italic">' + vacio + '</div>';
  }
  salida += '</div>';
  return salida;
}

/** Detalle de la orden: sus tareas (con la observación interna de las que
 *  no se ejecutaron) y, si sigue abierta, cuántas van completadas. */
function _htmlTareasDetalle(tareas, orden) {
  let salida = '';
  salida += '<div class="detail-section"><div class="detail-section-title">Tareas a Ejecutar</div>';
  if (tareas.length) {
    salida += '<div style="padding:12px 18px;overflow-x:auto"><table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:12px">';
    salida += '<thead><tr style="background:linear-gradient(90deg, var(--brand-fondo) 0%, #1a4a8a 100%)">';
    salida += '<th style="padding:8px 10px;text-align:left;color:#fff;font-size:11px;letter-spacing:.4px">Descripción</th>';
    salida += '<th style="padding:8px 10px;text-align:left;color:#fff;font-size:11px;letter-spacing:.4px">T. Real</th>';
    salida += '<th style="padding:8px 10px;text-align:center;color:#fff;font-size:11px;letter-spacing:.4px">OK</th>';
    salida += '<th style="padding:8px 10px;text-align:left;color:#fff;font-size:11px;letter-spacing:.4px">Responsable</th>';
    salida += '</tr></thead><tbody>';
    tareas.forEach(function(t, idx) {
      const checked = t.ok ? 'checked' : '';
      const rowStyle = t.ok ? 'background:#f0fff4;' : '';
      salida += `<tr style="border-bottom:1px solid var(--border);${rowStyle}" id="tarea-row-${idx}">`;
      salida += '<td style="padding:6px 10px">' + esc(t.descripcion||'—') + '</td>';
      salida += '<td style="padding:6px 10px">' + esc(t.tiempoReal||'—') + '</td>';
      salida += `<td style="padding:6px 10px;text-align:center">
        <input type="checkbox" ${checked} disabled
          style="width:18px;height:18px;accent-color:#107C10;cursor:not-allowed;opacity:.85"
          title="Para marcar tareas usa el botón 'Completar' en Pendientes">
      </td>`;
      salida += '<td style="padding:6px 10px">' + esc(t.responsable||'—') + '</td>';
      salida += '</tr>';
      // La observación interna ("por qué no se ejecutó esta tarea") ya no se
      // borra al cerrar: se muestra aquí, en la vista de la orden, para que
      // quede como constancia. Sigue siendo interna (no va al PDF externo).
      if ((t.observacionFantasma||'').trim()) {
        salida += `<tr style="background:var(--nota-bg)"><td colspan="4" style="padding:2px 10px 9px 10px;font-size:12px;color:var(--nota-tx);font-style:italic;border-bottom:1px solid var(--border)">${_icono('oculto')} Observación interna: ${esc(t.observacionFantasma)}</td></tr>`;
      }
    });
    salida += '</tbody></table></div>';
  } else {
    salida += '<div style="padding:12px 18px;color:var(--text3);font-size:12px;font-style:italic">No se registraron tareas.</div>';
  }
  // Indicador de cierre automático (sin botón — se cierra solo al completar todas las tareas)
  if (tareas.length && orden.Estado !== 'Cerrada' && orden.Estado !== 'Rechazada') {
    const completadas = tareas.filter(t => t.ok).length;
    salida += `<div id="progreso-tareas" style="padding:8px 18px 14px;font-size:12px;color:var(--text3)">
      ${completadas}/${tareas.length} tareas completadas
    </div>`;
  }
  salida += '</div>';
  return salida;
}

/** Detalle de la orden: las firmas del solicitante y del técnico. */
function _htmlFirmasDetalle(orden) {
  let salida = '';
  // Las firmas de las órdenes viejas no viajan en la copia del dispositivo
  // (ver _ordenesParaGuardarLocal). Sin señal no se pueden traer de Sheets,
  // y entonces se dice — dejar el hueco en blanco haría ver como si la
  // orden nunca se hubiera firmado.
  const _firmaFaltaTxt = '<div style="padding:12px 18px;font-size:13px;color:var(--text3);font-style:italic">'
    + 'La firma está guardada, pero no se pudo traer sin conexión. Ábrela con internet para verla.</div></div>';
  if (orden.FirmaCreador) {
    salida += '<div class="detail-section"><div class="detail-section-title">Firma del solicitante</div>';
    salida += '<div style="padding:12px 18px"><img src="' + _srcFirma(orden.FirmaCreador) + '" style="max-height:80px;max-width:260px" alt="Firma"></div></div>';
  } else if (_firmaGuardadaPeroNoDisponible(orden, 'FirmaCreador')) {
    salida += '<div class="detail-section"><div class="detail-section-title">Firma del solicitante</div>' + _firmaFaltaTxt;
  }
  if (orden.FirmaCierre) {
    salida += '<div class="detail-section"><div class="detail-section-title">Firma del técnico ejecutor</div>';
    salida += '<div style="padding:12px 18px"><img src="' + _srcFirma(orden.FirmaCierre) + '" style="max-height:80px;max-width:260px" alt="Firma"></div></div>';
  } else if (_firmaGuardadaPeroNoDisponible(orden, 'FirmaCierre')) {
    salida += '<div class="detail-section"><div class="detail-section-title">Firma del técnico ejecutor</div>' + _firmaFaltaTxt;
  }
  return salida;
}

async function verDetalle(id) {
  showPanel('detalle');
  window.scrollTo({ top: 0, behavior: 'smooth' });
  const orden = allOrdenes.find(o => String(o.id) === String(id) || o.NumeroOrden === id) || {};
  // Su dirección (#/orden/OT-…) sirve para volver con "atrás" y para enviarla.
  _rutaNavegar('orden/' + (orden.NumeroOrden || id), { reemplazar: true });
  // Que orden se esta viendo — lo necesita el boton de eliminar, que hasta
  // ahora no existia y por eso nadie habia tenido que registrarlo.
  ordenDetalleId = id;

  function parseArr(val) {
    if (Array.isArray(val)) return val;
    if (typeof val === 'string') { try { return JSON.parse(val); } catch(e) { return []; } }
    return [];
  }
  const tareas    = parseArr(orden.tareas).filter(t => (t.descripcion||'').trim() || (t.responsable||'').trim());
  const repuestos = parseArr(orden.repuestos).filter(r => (r.nombre||'').trim() || (r.codigo||'').trim());
  const insumos   = parseArr(orden.insumos).filter(i => (i.nombre||'').trim() || (i.codigo||'').trim());
  const servicios = parseArr(orden.servicios).filter(s => (s.nombre||'').trim() || (s.codigo||'').trim());

  // (debug removed)

  let htmlTexto = '';

  // ── Encabezado con logo (igual en todos los PDFs del sistema) ──
  htmlTexto += _encabezadoPdfHtml('Orden de Trabajo', OPERACIONES[operacionActual]?.nombre || 'SolucionAIRE · Atera');

  // ── Título simple (sin timeline, eso solo aparece en "Completar") ──
  htmlTexto += '<div style="padding:16px 18px;border-bottom:1px solid var(--border);display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:8px">';
  htmlTexto += '<div style="font-size:16px;font-weight:600">' + esc(orden.Title||'—') + '</div>';
  htmlTexto += '<span class="order-num">' + esc(orden.NumeroOrden||'—') + '</span></div>';

  // ── Identificación ──
  htmlTexto += '<div class="detail-section"><div class="detail-section-title">Identificación</div><div class="detail-grid">';
  htmlTexto += campo('Equipo / Activo', orden.Equipo);
  htmlTexto += campo('Tipo de mantenimiento', orden.TipoMantenimiento);
  htmlTexto += campo('Prioridad', orden.Prioridad);
  htmlTexto += campo('Estado', orden.Estado);
  htmlTexto += campo('Solicitada por', orden.SolicitadaPor);
  htmlTexto += campo('Autorizada por', orden.AutorizadaPor||'—');
  htmlTexto += campo('Usuario / Email', orden.UserEmail||'—');
  htmlTexto += campo('Fecha creación', fmtFecha(orden.FechaCreacion));
  htmlTexto += '</div></div>';

  // ── Responsables y Fechas ──
  htmlTexto += '<div class="detail-section"><div class="detail-section-title">Responsables y Fechas</div><div class="detail-grid">';
  htmlTexto += campo('Responsable ejecución', orden.Responsable);
  htmlTexto += campo('Fecha inicio', fmtFecha(orden.FechaInicio));
  htmlTexto += campo('Supervisor', orden.Supervisor||'—');
  htmlTexto += campo('Fecha fin estimada', fmtFecha(orden.FechaFin));
  if (orden.EjecutadoPor) htmlTexto += campo('Ejecutado por', orden.EjecutadoPor);
  if (orden.FechaCierre)  htmlTexto += campo('Fecha cierre', fmtFecha(orden.FechaCierre));
  if (orden.TiempoReal)   htmlTexto += campo('Tiempo real', orden.TiempoReal);
  if (orden.CostoReal)    htmlTexto += campo('Costo real', fmtCOP(orden.CostoReal));
  htmlTexto += '</div></div>';

  // ── Tareas ──
  htmlTexto += _htmlTareasDetalle(tareas, orden);

  // ── Registro fotográfico (solo lectura — para subir/eliminar usa "Completar") ──
  htmlTexto += '<div class="detail-section"><div class="detail-section-title" style="display:flex;align-items:center;gap:6px"><svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"></path><circle cx="12" cy="13" r="4"></circle></svg> Registro Fotográfico</div>';
  htmlTexto += '<div style="padding:12px 18px">';
  htmlTexto += '<div id="galeria-fotos-orden"></div>';
  htmlTexto += '</div></div>';

  // ── Repuestos, insumos y servicios ──
  htmlTexto += _htmlMaterialesDetalle('Repuestos Requeridos', repuestos, 'TOTAL REPUESTOS', 'No se registraron repuestos.');
  htmlTexto += _htmlMaterialesDetalle('Insumos Requeridos', insumos, 'TOTAL INSUMOS', 'No se registraron insumos.');
  htmlTexto += _htmlMaterialesDetalle('Servicios Requeridos', servicios, 'TOTAL SERVICIOS', 'No se registraron servicios.');

  // ── Seguridad y Observaciones ──
  htmlTexto += '<div class="detail-section"><div class="detail-section-title">Seguridad y Observaciones</div><div class="detail-grid">';
  htmlTexto += '<div class="detail-field-full"><div class="detail-field-label">Medidas de seguridad</div>';
  htmlTexto += '<div class="detail-field-val" style="white-space:pre-wrap">' + esc(orden.MedidasSeguridad||'—') + '</div></div>';
  htmlTexto += '<div class="detail-field-full"><div class="detail-field-label">Observaciones</div>';
  htmlTexto += '<div class="detail-field-val" style="white-space:pre-wrap">' + esc(orden.Observaciones||'—') + '</div></div>';
  if (orden.ObsCierre) {
    htmlTexto += '<div class="detail-field-full"><div class="detail-field-label">Observaciones de cierre</div>';
    htmlTexto += '<div class="detail-field-val" style="white-space:pre-wrap">' + esc(orden.ObsCierre) + '</div></div>';
  }
  htmlTexto += '</div></div>';

  // ── Firmas ──
  htmlTexto += _htmlFirmasDetalle(orden);

  // ── Pie ──
  htmlTexto += '<div style="background:var(--brand-fondo);color:rgba(255,255,255,.4);font-size:10px;text-align:center;padding:8px;font-family:monospace">';
  htmlTexto += esc(orden.NumeroOrden||'—') + ' · Generado: ' + new Date().toLocaleString('es-CO') + '</div>';

  document.getElementById('detalleContainer').innerHTML = htmlTexto;
  renderFotosOrden(orden, 'galeria-fotos-orden', true);

  currentOrderId = id;
}

function renderTimeline(estado) {
  const steps = [
    { label: 'Creada', key: 'creada' },
    { label: 'Pendiente', key: 'pendiente' },
    { label: 'En ejecución', key: 'ejecucion' },
    { label: 'Cerrada', key: 'cerrada' },
  ];
  const idx = {
    'Borrador': 0, 'Pendiente': 1,
    'Aprobada': 1,
    'En ejecución': 2, 'Cerrada': 3, 'Rechazada': -1
  }[estado] ?? 0;

  let htmlTexto = '<div class="timeline">';
  steps.forEach((s, i) => {
    const isDone   = i < idx;
    const isActive = i === idx;
    const isRej    = estado === 'Rechazada' && i === 1;
    htmlTexto += `
      <div class="tl-step ${isDone?'done':''} ${isActive?'active':''} ${isRej?'reject':''}">
        <div class="tl-dot">${isDone ? '✓' : (isRej ? '✕' : (i+1))}</div>
        <div>${s.label}</div>
      </div>`;
    if (i < steps.length - 1) {
      htmlTexto += `<div class="tl-line ${isDone?'done':''}"></div>`;
    }
  });
  return htmlTexto + '</div>';
}

function campo(label, val) {
  return `<div class="detail-field">
    <div class="detail-field-label">${esc(label)}</div>
    <div class="detail-field-val">${esc(val||'—')}</div>
  </div>`;
}

/* ══════════════════════════════════════════════
   MARCAR COMO REALIZADA
══════════════════════════════════════════════ */
async function marcarRealizada(id) {
  const o = allOrdenes.find(x => String(x.id) === String(id) || x.NumeroOrden === id);
  if (!o) return;
  // Si la sede exige algo para cerrar (firma, horas, tareas…), se cierra
  // desde "Completar", donde se registra.
  const requisitos = o.Estado !== 'Cerrada' && typeof _autoRequisitosCierre === 'function' ? _autoRequisitosCierre(o) : null;
  if (requisitos) { alert(`Para cerrar esta orden se exige: ${_autoTextoRequisitos(requisitos)}. Ciérrala desde "Completar", donde se registra.`); return; }
  if (!(await confirmarAccion({ titulo: '¿Marcar esta orden como realizada?', aceptar: 'Marcar como realizada' }))) return;
  const yaEstabaCerrada = o.Estado === 'Cerrada';
  // Misma revisión de stock que al cerrar desde el editor (antes este
  // camino no la hacía y la orden se cerraba aunque no alcanzara).
  if (!yaEstabaCerrada) {
    const faltantes = await verificarStockSuficiente(o);
    if (faltantes.length) {
      alert('No se puede marcar como realizada: no hay stock suficiente en el inventario.\n\n'
        + faltantes.map(f => `${f.nombre}: pide ${f.pedido}, hay ${f.disponible}`).join('\n'));
      return;
    }
  }
  const antes = { Estado: o.Estado, FechaCierre: o.FechaCierre, EjecutadoPor: o.EjecutadoPor };
  o.Estado = 'Cerrada';
  o.FechaCierre = new Date().toISOString();
  o.EjecutadoPor = o.EjecutadoPor || currentUser.name;
  guardarLocal();
  try {
    if (!googleAccessToken) throw new Error('no hay sesión');
    if (o.NumeroOrden) {
      await actualizarOrdenEnSheets(o.NumeroOrden, {
        Estado: 'Cerrada',
        FechaCierre: o.FechaCierre,
        EjecutadoPor: o.EjecutadoPor
      });
    }
  } catch(e) {
    Object.assign(o, antes);
    guardarLocal();
    alert('⚠️ No se pudo marcar como realizada en Google Sheets (' + e.message + '). No se descontó nada del inventario. Revisa la conexión y vuelve a intentar.');
    renderPendientes();
    return;
  }

  // Descontar repuestos/insumos del inventario — solo la primera vez que se cierra
  if (!yaEstabaCerrada) {
    try {
      const res = await descontarInventarioPorCierreOrden(o);
      const resumen = _resumenDescuentoInventario(res);
      if (resumen) alert('✅ Orden marcada como Realizada.\n\n' + resumen);
    } catch(e) { console.warn('No se pudo descontar del inventario:', e.message); }
  }

  actualizarContadorTab();
  renderPendientes();
}
