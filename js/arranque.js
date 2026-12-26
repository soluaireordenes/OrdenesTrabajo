// Íconos, indicador de versión, service worker, instalar la app y configuración de Google.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* Íconos de línea para poner junto a un texto, en lugar de emojis (que cada
   teléfono dibuja distinto). Toman el color y el tamaño de la letra, y
   llevan sus atributos para verse igual en los documentos para imprimir. */
const ICONOS_TEXTO = {
  reloj: '<circle cx="12" cy="12" r="10"></circle><polyline points="12 6 12 12 16 14"></polyline>',
  arena: '<path d="M5 22h14"></path><path d="M5 2h14"></path><path d="M17 22v-4.17a2 2 0 0 0-.59-1.42L12 12l-4.41 4.41A2 2 0 0 0 7 17.83V22"></path><path d="M7 2v4.17a2 2 0 0 0 .59 1.42L12 12l4.41-4.41A2 2 0 0 0 17 6.17V2"></path>',
  alerta: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>',
  ok: '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>',
  error: '<circle cx="12" cy="12" r="10"></circle><line x1="15" y1="9" x2="9" y2="15"></line><line x1="9" y1="9" x2="15" y2="15"></line>',
  pendiente: '<circle cx="12" cy="12" r="10"></circle>',
  candado: '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"></rect><path d="M7 11V7a5 5 0 0 1 10 0v4"></path>',
  nota: '<path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path>',
  personas: '<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"></path><circle cx="9" cy="7" r="4"></circle><path d="M23 21v-2a4 4 0 0 0-3-3.87"></path><path d="M16 3.13a4 4 0 0 1 0 7.75"></path>',
  documento: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="16" y1="13" x2="8" y2="13"></line><line x1="16" y1="17" x2="8" y2="17"></line>',
  lista: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1" ry="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="15" y2="16"></line>',
  impresora: '<polyline points="6 9 6 2 18 2 18 9"></polyline><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"></path><rect x="6" y="14" width="12" height="8"></rect>',
  ojo: '<path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"></path><circle cx="12" cy="12" r="3"></circle>',
  oculto: '<path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"></path><path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"></path><path d="M14.12 14.12a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line>',
  campana: '<path d="M18 8a6 6 0 0 0-12 0c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>',
  info: '<circle cx="12" cy="12" r="10"></circle><line x1="12" y1="16" x2="12" y2="12"></line><line x1="12" y1="8" x2="12.01" y2="8"></line>',
};
function _icono(nombre) {
  return '<svg class="icono-txt" viewBox="0 0 24 24" width="1em" height="1em" fill="none" stroke="currentColor" stroke-width="2" '
    + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + (ICONOS_TEXTO[nombre] || '') + '</svg>';
}
/* Las banderas de las sedes eran emojis, y Windows no los dibuja (salían las
   letras "CO"). Ahora son dibujos sencillos de cada país. */
const BANDERAS = {
  '🇨🇴': ['Colombia', '<rect width="3" height="1" fill="#FCD116"/><rect y="1" width="3" height=".5" fill="#003893"/><rect y="1.5" width="3" height=".5" fill="#CE1126"/>'],
  '🇲🇽': ['México', '<rect width="1" height="2" fill="#006847"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#CE1126"/><circle cx="1.5" cy="1" r=".22" fill="#8C5A2B"/>'],
  '🇵🇪': ['Perú', '<rect width="1" height="2" fill="#D91023"/><rect x="1" width="1" height="2" fill="#fff"/><rect x="2" width="1" height="2" fill="#D91023"/>'],
};
function _bandera(emoji) {
  const b = BANDERAS[emoji];
  if (!b) return `<span>${emoji || ''}</span>`;
  return `<svg class="bandera" viewBox="0 0 3 2" width="21" height="14" role="img" aria-label="${b[0]}">${b[1]}</svg>`;
}

/* ══════════════════════════════════════════════
   INDICADOR DE VERSIÓN — automático, no manual.
   En vez de un número que hay que acordarse de subir
   a mano, le pregunta al propio archivo publicado en
   GitHub Pages cuándo fue la última vez que cambió
   (usa el encabezado "Last-Modified" que el navegador
   ya trae de fábrica) y muestra esa fecha/hora. Así,
   cada vez que se sube un index.html nuevo, el número
   cambia solo — nadie tiene que acordarse de nada.
══════════════════════════════════════════════ */
(function actualizarIndicadorVersion() {
  const tag = document.getElementById('appVersionTag');
  if (!tag) return;
  fetch(location.pathname, { method: 'HEAD', cache: 'no-store' })
    .then(resp => {
      const lm = resp.headers.get('Last-Modified');
      if (!lm) { tag.textContent = ''; return; }
      const f = new Date(lm);
      tag.textContent = f.toLocaleDateString('es-CO', { day:'2-digit', month:'2-digit', year:'2-digit' })
        + ' ' + f.toLocaleTimeString('es-CO', { hour:'2-digit', minute:'2-digit' });
      tag.title = 'Última actualización del sistema';
    })
    .catch(() => { tag.textContent = ''; }); // si falla, simplemente no se muestra nada — no interrumpe al usuario
})();

/* ══════════════════════════════════════════════
   PWA: registrar el Service Worker
   Permite "instalar" el sistema como app y que cargue
   la interfaz aunque no haya internet en ese momento.
══════════════════════════════════════════════ */
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js', { updateViaCache: 'none' }).catch(err => {
      console.warn('No se pudo registrar el Service Worker:', err.message);
    });
  });

  // En datos móviles el HTML pesa más de lo que alcanza a bajar antes del
  // tope del Service Worker, así que el celular abre la versión guardada.
  // Cuando la descarga real termina y trae otra versión, el SW nos avisa y
  // aquí se ofrece recargar — antes el operario se quedaba con el sistema
  // viejo creyendo que ya tenía la actualización.
  navigator.serviceWorker.addEventListener('message', (ev) => {
    if (!ev.data || ev.data.tipo !== 'nueva-version') return;
    if (document.getElementById('avisoNuevaVersion')) return;
    const barra = document.createElement('div');
    barra.id = 'avisoNuevaVersion';
    barra.style.cssText = 'position:fixed;left:12px;right:12px;bottom:12px;z-index:5000;background:#02457A;color:#fff;'
      + 'padding:12px 14px;border-radius:8px;box-shadow:0 6px 20px rgba(0,0,0,.3);display:flex;align-items:center;'
      + 'gap:10px;font-size:13px';
    barra.innerHTML = '<span style="flex:1">Hay una versión nueva del sistema.</span>'
      + '<button type="button" id="btnRecargarVersion" style="background:#22a45d;color:#fff;border:0;border-radius:6px;'
      + 'padding:8px 14px;font-size:13px;font-weight:700;cursor:pointer">Actualizar</button>'
      + '<span id="cerrarAvisoVersion" style="cursor:pointer;font-size:16px;padding:0 4px">✕</span>';
    document.body.appendChild(barra);
    barra.querySelector('#btnRecargarVersion').onclick = () => location.reload();
    barra.querySelector('#cerrarAvisoVersion').onclick = () => barra.remove();
  });
}

// ══════════════════════════════════════════════
// BARRA DE "INSTALAR APP" — fija abajo, visible en
// cualquier pestaña (no solo en el inicio). Funciona
// tanto en Android/Chrome (con el prompt nativo) como
// en iPhone (con instrucciones, porque iOS no tiene
// prompt nativo de instalación).
// ══════════════════════════════════════════════
let _deferredInstallPrompt = null;

function _appYaInstalada() {
  return window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
}
function _esIOS() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent) && !window.MSStream;
}

function _mostrarBarraInstalar() {
  if (_appYaInstalada()) return; // ya está instalada, no molestar
  let descartadoHasta = 0;
  try { descartadoHasta = Number(localStorage.getItem('barraInstalarDescartadaHasta') || 0); } catch (_) { /* navegador sin almacenamiento: no hay nada que leer */ }
  if (Date.now() < descartadoHasta) return; // el usuario la cerró hace poco
  const barra = document.getElementById('barraInstalarApp');
  if (barra) barra.style.display = 'flex';
  document.body.style.paddingBottom = '54px';
}
function cerrarBarraInstalar() {
  const barra = document.getElementById('barraInstalarApp');
  if (barra) barra.style.display = 'none';
  document.body.style.paddingBottom = '';
  // No volver a mostrarla por 7 días, para no ser insistentes
  try { localStorage.setItem('barraInstalarDescartadaHasta', String(Date.now() + 7*24*60*60*1000)); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  _deferredInstallPrompt = e;
  const btn = document.getElementById('btnInstalarApp');
  if (btn) btn.style.display = 'inline-flex';
  _mostrarBarraInstalar();
});

function instalarAppPWA() {
  if (_esIOS()) {
    alert('Para instalar la app en iPhone:\n\n1. Toca el ícono de Compartir (el cuadrito con la flecha hacia arriba)\n2. Baja y elige "Agregar a pantalla de inicio"\n3. Confirma');
    return;
  }
  if (!_deferredInstallPrompt) return;
  _deferredInstallPrompt.prompt();
  _deferredInstallPrompt.userChoice.then(() => { _deferredInstallPrompt = null; });
  const btn = document.getElementById('btnInstalarApp');
  if (btn) btn.style.display = 'none';
  cerrarBarraInstalar();
}
window.addEventListener('appinstalled', () => {
  const btn = document.getElementById('btnInstalarApp');
  if (btn) btn.style.display = 'none';
  cerrarBarraInstalar();
});

// En iPhone nunca se dispara "beforeinstallprompt" (iOS no lo soporta),
// así que ahí mostramos la barra igual, apenas cargue la página, si no
// está ya instalada — para que la gente encuentre cómo instalarla.
window.addEventListener('load', () => {
  if (_esIOS() && !_appYaInstalada()) _mostrarBarraInstalar();
});

/* ══════════════════════════════════════════════
   CONFIGURACIÓN GOOGLE
   ► Reemplaza estos valores con los de tu proyecto
══════════════════════════════════════════════ */
const GOOGLE_CONFIG = {
  spreadsheetId: '1TGz9MSbcVlK2GYCzsliKQK6-BxUnuF7B_f9gqxH1fjw', // ← se sobreescribe según la operación elegida (ver OPERACIONES)
  sheetName:     'Ordenes', // ← Nombre de la hoja
};

// Interruptores de la generación automática de órdenes. Eran uno solo
// (GENERAR_ORDENES_AUTOMATICAS), apagado a pedido del cliente mientras
// terminaba de definir sus planes y checklists. Se separan porque son dos
// sistemas distintos y no están igual de listos:
//
//  - Los Informes Trimestral/Semestral/Anual por horas ya están definidos:
//    sus marcas salen del mismo sitio que pinta el cronograma, cada equipo
//    tiene su hora base y sus checklists se verificaron uno a uno contra
//    los del cliente. Se encienden.
//  - Los Planes de Mantenimiento por calendario son otro sistema, con sus
//    propias frecuencias y tareas, y no se ha revisado si están listos.
//    Siguen apagados hasta que el cliente lo confirme: encenderlos sin
//    revisarlos podría generar de golpe una tanda de órdenes de planes mal
//    definidos.
const GENERAR_ORDENES_INFORMES_POR_HORAS = true;
const GENERAR_ORDENES_PLANES_MANTENIMIENTO = false;

// ── PROXY DE SEGURIDAD (Cloudflare Worker) ──────────────────────────────
// El sistema ya NO habla directo con Google ni recibe token de Google: todo
// pasa por este proxy, que guarda la cuenta de servicio (secreta) y revisa el
// rol antes de cada operación. El login entrega un "pase de sesión" firmado,
// que es lo que viaja como Bearer en cada llamada a /sheets.
const PROXY_URL  = 'https://solucionaire-proxy.soluaire-ordenes.workers.dev';
const SHEETS_API = PROXY_URL + '/sheets'; // reemplaza a https://sheets.googleapis.com

/* ── Errores que no deben pasar en silencio (auditoría M-04) ──
   Lo que falla sin romper la pantalla (una lista que no se pudo leer, una
   gráfica que no se redibujó) y los errores que nadie atrapó quedan en la
   consola y se mandan al proxy (/error), que los anota en su registro junto
   a los eventos de seguridad: Cloudflare → Workers → solucionaire-proxy →
   Observability, evento "error_app". Sin sesión o sin señal no se manda.
   Como mucho 20 por apertura y uno por cada mensaje distinto, para que un
   error en bucle no llene el registro. Los catch que ignoran un error a
   propósito (navegador sin almacenamiento, una respuesta sin JSON) dicen
   por qué en su comentario. */
const _ERRORES_MAX_POR_APERTURA = 20;
const _erroresReportados = new Set();
function _reportarError(donde, err) {
  const mensaje = String((err && (err.message || err.reason)) || err || 'Error sin mensaje').slice(0, 300);
  console.warn('[' + donde + ']', err);
  const clave = donde + '|' + mensaje;
  try {
    // googleAccessToken es un let más abajo: antes de su línea, leerlo falla (y se cae aquí).
    if (!googleAccessToken || navigator.onLine === false) return;
    if (_erroresReportados.has(clave) || _erroresReportados.size >= _ERRORES_MAX_POR_APERTURA) return;
    _erroresReportados.add(clave);
    fetch(PROXY_URL + '/error', {
      method: 'POST', keepalive: true,
      headers: { Authorization: 'Bearer ' + googleAccessToken, 'Content-Type': 'application/json' },
      body: JSON.stringify({ donde: String(donde).slice(0, 80), mensaje, pantalla: String(location.hash || '').slice(0, 60) }),
    }).catch(() => { /* sin señal: queda en la consola */ });
  } catch (_) { /* reportar nunca rompe nada */ }
}
// Los errores que nadie atrapó: solo los de la propia app (no los de una
// extensión del navegador ni de otro sitio).
window.addEventListener('error', ev => {
  if (ev.filename && !String(ev.filename).startsWith(location.origin)) return;
  _reportarError('sin atrapar', ev.error || ev.message);
});
window.addEventListener('unhandledrejection', ev => _reportarError('promesa sin atrapar', ev.reason));

// Reintento automático ante el límite de cuota de Google Sheets (HTTP 429).
// Con el proxy, todos los usuarios comparten la misma cuenta de servicio, y
// por eso también el cupo de "lecturas por minuto por usuario". Si Google
// responde 429, la petición NO se procesó, así que reintentarla es seguro:
// se espera 2 s, 4 s, 8 s y 16 s (con algo de azar para no chocar entre
// pestañas) antes de rendirse. Aplica solo a llamadas a SHEETS_API.
//
// Además, cada petición a Sheets lleva el pase de sede (X-Pase-Sede): el
// proxy solo deja a un operario abrir las hojas de la sede cuya clave
// escribió. Y si el proxy responde que falta la clave de la sede o que hay
// que crear el PIN nuevo, aquí se le pide a la persona.
//
// Y todo lo que va al proxy (Sheets, el ingreso, la clave de la sede) tiene
// un tope de tiempo. Sin él, una petición que se quedaba sin respuesta (la
// señal se cae, o el iPhone congela la app porque se bloqueó la pantalla o
// se cambió a otra app mientras guardaba) esperaba para siempre: "Guardando…"
// no terminaba, la protección contra doble toque dejaba el botón sin hacer
// nada, y la única salida era recargar y perder el reporte. Ahora, pasado el
// tope, falla como una falta de señal: el botón vuelve a servir, lo escrito
// sigue ahí y una orden queda en la cola para subirse sola (al reintentar,
// la orden mira si ya había llegado). El cuerpo de la respuesta también se
// lee dentro del tope: la señal se puede caer a mitad de la descarga.
const TOPES_PROXY_MS = {
  lectura: 90000,   // leer una hoja grande con poca señal tarda
  escritura: 45000, // guardar manda y recibe muy poco
};
const _ESTADOS_SIN_CUERPO = [101, 204, 205, 304];
async function _fetchConTope(fetchOriginal, input, init) {
  const metodo = String((init && init.method) || (typeof input !== 'string' && input && input.method) || 'GET').toUpperCase();
  const ms = metodo === 'GET' ? TOPES_PROXY_MS.lectura : TOPES_PROXY_MS.escritura;
  const ctrl = new AbortController();
  const externa = init && init.signal;
  if (externa) {
    if (externa.aborted) ctrl.abort();
    else externa.addEventListener('abort', () => ctrl.abort(), { once: true });
  }
  let vencio = false;
  const reloj = setTimeout(() => { vencio = true; ctrl.abort(); }, ms);
  try {
    const resp = await fetchOriginal(input, Object.assign({}, init, { signal: ctrl.signal }));
    const cuerpo = _ESTADOS_SIN_CUERPO.includes(resp.status) ? null : await resp.arrayBuffer();
    return new Response(cuerpo, { status: resp.status, statusText: resp.statusText, headers: resp.headers });
  } catch (e) {
    // TypeError, como una falta de señal: así lo reconocen quienes guardan
    // sin conexión (ver guardarOrden).
    if (vencio) {
      const err = new TypeError(metodo === 'GET'
        ? `Google no respondió en ${ms / 1000} segundos (señal débil). Revisa la señal e intenta de nuevo.`
        : `Google no respondió en ${ms / 1000} segundos (señal débil, o la app quedó en segundo plano). Puede que sí haya llegado: revisa la lista antes de volver a guardar.`);
      err.sinRespuesta = true;
      throw err;
    }
    // "Load failed" (iPhone) o "Failed to fetch" no le dicen nada a nadie.
    if (e instanceof TypeError && !(externa && externa.aborted)) {
      const err = new TypeError(`Sin conexión con Google (${e.message}). Revisa la señal e intenta de nuevo.`);
      err.cause = e;
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(reloj);
  }
}
(function instalarReintentoCuotaSheets() {
  const fetchOriginal = window.fetch.bind(window);
  window.fetch = async function (input, init) {
    const url = typeof input === 'string' ? input : (input && input.url) || '';
    if (!url.startsWith(PROXY_URL)) return fetchOriginal(input, init);
    if (!url.startsWith(SHEETS_API)) return _fetchConTope(fetchOriginal, input, init);
    const pase = typeof input === 'string' ? _paseSedeActual() : '';
    if (pase) {
      const cabeceras = new Headers((init && init.headers) || undefined);
      cabeceras.set('X-Pase-Sede', pase);
      init = Object.assign({}, init, { headers: cabeceras });
    }
    let resp;
    for (let intento = 0; intento <= 4; intento++) {
      resp = await _fetchConTope(fetchOriginal, input, init);
      if (resp.status === 403) _revisarAvisoDelProxy(resp.clone(), url);
      if (resp.status !== 429 || intento === 4) return resp;
      const espera = 2000 * Math.pow(2, intento) + Math.random() * 1000;
      await new Promise(r => setTimeout(r, espera));
    }
    return resp;
  };
})();
// Rol del usuario autenticado (operario | editor | admin). Se llena en el
// login y al restaurar la sesión; sirve para ocultar acciones de admin en la
// interfaz (el bloqueo REAL lo hace el proxy del lado del servidor). Un
// editor es un operario que además arma configuración (formatos de lectura)
// como propuesta, para que un admin la apruebe (ver configuracion.js).
let usuarioRol = 'operario';
const ROLES_APP = ['admin', 'editor', 'operario'];
function _rolValido(rol) { return ROLES_APP.includes(rol) ? rol : 'operario'; }
function esAdmin() { return usuarioRol === 'admin'; }
function esEditor() { return usuarioRol === 'editor'; }
function puedeConfigurar() { return esAdmin() || esEditor(); }
function _nombreRol() { return esAdmin() ? 'Admin' : esEditor() ? 'Editor' : 'Operario'; }
// Secciones solo para administradores (Proyectos también, ver abrirProyectos).
// Antes pedían una contraseña compartida validada en el navegador; ahora
// dependen del rol que trae el pase de sesión firmado por el proxy.
// Va aquí arriba, junto a esAdmin(), y no con la navegación: el menú lateral
// la usa y se dibuja apenas arranca la app con la sesión abierta, antes de
// que el script llegue a esa parte (una "const" no se puede leer antes de su
// línea, y el error detenía todo el resto de la app).
const PANELES_SOLO_ADMIN = ['nueva', 'dashboard'];
// De esos, lo que un editor puede ver (sin cambiar nada). Proyectos y los
// datos del personal no: siguen siendo solo de admin, también en el proxy.
const PANELES_VER_EDITOR = ['dashboard'];
/** Si el rol de ahora puede abrir esa sección. */
function _puedeVerPanel(name) {
  return !PANELES_SOLO_ADMIN.includes(name) || esAdmin() || (esEditor() && PANELES_VER_EDITOR.includes(name));
}

/** Un bloque de admin que el editor ve en solo lectura: los campos quedan
 *  deshabilitados (menos los de `dejar`, que solo cambian lo que se ve), los
 *  botones de acción se esconden y arriba se dice por qué. Para el admin no
 *  hace nada. */
function _soloLecturaEditor(cont, { dejar = [] } = {}) {
  if (!cont || esAdmin()) return;
  cont.querySelectorAll('input, select, textarea').forEach(el => { if (!dejar.includes(el.id)) el.disabled = true; });
  cont.querySelectorAll('button').forEach(b => { if (!dejar.includes(b.id)) b.style.display = 'none'; });
  if (!cont.querySelector(':scope > .solo-lectura-aviso')) {
    cont.insertAdjacentHTML('afterbegin', '<div class="solo-lectura-aviso">Solo lectura: los cambios los hace un administrador.</div>');
  }
}
// Marca el body según el rol: con rol-operario, el CSS oculta todo lo .solo-admin.
function _aplicarRolUI() {
  try {
    document.body.classList.toggle('rol-operario', !esAdmin());
    document.body.classList.toggle('rol-editor', esEditor());
    document.body.classList.toggle('puede-configurar', puedeConfigurar());
  } catch (e) { /* todavía no hay página ni rol: se aplica al cargar */ }
  // Etiqueta del rol al lado del nombre, en el encabezado.
  const rolEl = document.getElementById('userRol');
  if (rolEl) { rolEl.textContent = _nombreRol(); rolEl.hidden = !googleAccessToken; }
  // El menú lateral arma sus entradas según el rol (Nueva Orden y Dashboard
  // solo para admin), y se dibuja una primera vez al arrancar, antes de saber
  // el rol: se vuelve a dibujar con el rol ya aplicado. Solo se llama desde
  // el arranque (evento "load"), cuando todo el script ya está cargado.
  try { renderSidebarOperaciones(); } catch (e) { console.warn('Menú lateral:', e.message); }
  // "Equipos y técnicos de la operación", en Histórico por Equipo: solo admin.
  try { _histOpcionAgregarSegunRol(); } catch (e) { console.warn('Histórico:', e.message); }
}
