// Fotos de órdenes y novedades (Apps Script) y reducción antes de subir.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   FOTOS (Órdenes y Novedades) — un Apps Script
   INDEPENDIENTE por sede (mismo patrón que
   INVENTARIO_CONFIG), en vez de uno solo compartido
   entre todas las sedes/países. Cada uno sube y sirve
   las fotos siempre desde la misma cuenta dueña del
   proyecto, así que CUALQUIER persona de esa sede puede
   verlas y subir las suyas, sin depender de su propio
   login ni permisos de Google Drive — y sin competir
   por la misma cuota diaria de Google con las demás sedes.
   ► El código del Apps Script (fotos-apps-script.gs) es
     EXACTAMENTE el mismo para las 5 — solo hay que crear
     un proyecto nuevo en script.google.com por cada sede,
     pegar el mismo código, y desplegarlo. Pega aquí abajo
     la URL "/exec" que te dé cada despliegue.
══════════════════════════════════════════════ */
const FOTOS_CONFIG = {
  // Zipaquirá: Apps Script de fotos migrado a la cuenta de Workspace (guarda
  // en la carpeta nueva de Workspace; ver fotos-apps-script.gs en el repo).
  zipaquira: 'https://script.google.com/macros/s/AKfycbzsUW5c1uGnCgvbo_8r6OGpVpaAbYhaFU6Gq3kp7FGfQyP6JNR5Nv8IUOuoDb3Q5ro_/exec',
  // CO O-I ZIPAQUIRA 2: Apps Script de fotos en Workspace (carpeta "FOTOS ZIPAQUIRA 2").
  zipaquira2: 'https://script.google.com/macros/s/AKfycbx7v_fLNDh3zl-Vy_BIBBHrRJSs5WeYiv5IrjRJES0Yd8DSJnhCZFEBKlnBlxDsyMyptA/exec',
  soacha:    'https://script.google.com/macros/s/AKfycbxiSDtJ8d1np_M279DB6LS_o6vCfgd-_tHbsPAVdDtCu6WUsFXBh81M_EKhhJSYnHFg/exec',
  antioquia: 'https://script.google.com/macros/s/AKfycbwqrvBJJlVna0_olP62toSJTPi78SLHvBEEbNCVJV4nugzykgu_Gk472jnN5RX5sHsy/exec',
  mexico:    'https://script.google.com/macros/s/AKfycbw0I8dXseBTda-yhrWmvQQiXa_20JXBf21-NPhrT-WFFMrVungmd1XpoG-jDmnhiZg1FA/exec',
  // Perú: Apps Script de fotos nuevo (carpeta "fotos peru").
  peru:      'https://script.google.com/macros/s/AKfycby1d7S1XUcDO8Z2PX3yh6MBlrXYV3V0YOFcXh9-FY0LYl2pXfk4_MLTKC4gUKYw7GgKFA/exec',
};

/** Devuelve la URL del Apps Script de fotos de la sede activa — con aviso
 *  claro en consola si a esa sede todavía le falta desplegar el suyo. */
function _fotosUrlSede() {
  const url = FOTOS_CONFIG[operacionActual];
  if (!url || url.startsWith('PEGA_AQUI')) {
    throw new Error('Aún no se configuró el Apps Script de fotos para esta sede (' + operacionActual + ').');
  }
  return url;
}

/* ── Pase de fotos ──
   Los scripts de fotos solo atienden peticiones que traen un "pase" que
   entrega el proxy a quien inició sesión (GET /pase-fotos). Se guarda en
   memoria hasta 5 minutos antes de que venza. Si el proxy publicado todavía
   no tiene esa ruta, o le falta configurar la clave, se sigue sin pase:
   los scripts viejos no lo piden. */
let _paseFotosCache = null; // { pase, exp }

async function _paseFotos(renovar) {
  if (!renovar && _paseFotosCache && _paseFotosCache.exp * 1000 - Date.now() > 5 * 60 * 1000) return _paseFotosCache.pase;
  _paseFotosCache = null;
  if (!googleAccessToken) return '';
  try {
    const resp = await fetch(PROXY_URL + '/pase-fotos', { headers: { Authorization: 'Bearer ' + googleAccessToken } });
    if (resp.status === 401) { mostrarModalSesionExpirada(); return ''; }
    const datos = await resp.json();
    if (!resp.ok || !datos.ok) return '';
    _paseFotosCache = { pase: datos.pase, exp: datos.exp };
    return datos.pase;
  } catch (e) {
    return '';
  }
}

/* ── Revisar los scripts de fotos de todas las sedes (solo admin) ──
   Cada sede tiene su propio Apps Script de fotos (fotos-apps-script.gs, con
   los pasos para instalarlo o actualizarlo al principio). Aquí se le hacen a
   cada uno dos consultas de lectura con un archivo que no existe, una sin
   pase y otra con el pase del proxy, y se dice en qué está. No se sube, no
   se lee ni se borra ninguna foto. */
const ESTADOS_SCRIPT_FOTOS = {
  listo: { texto: 'Actualizado y funcionando', tono: 'ok',
    que: 'Nada. Si quieres confirmar la carpeta, corre una vez probarConfiguracion en el script.' },
  viejo: { texto: 'Versión vieja: no pide el pase', tono: 'alerta',
    que: 'Pégale el código nuevo (fotos-apps-script.gs), ponle CARPETA_ID y FOTOS_SECRETO en Propiedades del script y publica una nueva versión de la implementación que ya existe.' },
  clave: { texto: 'La frase FOTOS_SECRETO no es la del proxy', tono: 'peligro',
    que: 'En Propiedades del script, pon en FOTOS_SECRETO exactamente la misma frase que tiene el proxy en Cloudflare. Mientras tanto, las fotos de esta sede no cargan.' },
  propiedad: { texto: 'Le falta una propiedad del script', tono: 'peligro', que: '' }, // el qué hacer lo dice el script
  sinPase: { texto: 'No se pudo revisar: el proxy no dio el pase', tono: 'alerta',
    que: 'Vuelve a iniciar sesión y revisa otra vez. Si sigue, el proxy no tiene FOTOS_SECRETO.' },
  noResponde: { texto: 'No responde', tono: 'peligro',
    que: 'Puede ser la versión vieja con un error, o la implementación: debe ser "Aplicación web", ejecutarse como el dueño, con acceso "Cualquier usuario", y la dirección /exec debe ser la que está en la app.' },
  sinScript: { texto: 'Sin script configurado', tono: 'alerta', que: 'Crea el proyecto con fotos-apps-script.gs y pon su dirección /exec en la app (FOTOS_CONFIG).' },
};

/** En qué está el script de fotos de esa dirección: { estado, detalle }. */
async function _estadoScriptFotos(url, pase) {
  if (!url || url.startsWith('PEGA_AQUI')) return { estado: 'sinScript' };
  const consultar = async conPase => {
    const q = new URLSearchParams({ id: 'revision-de-la-app' });
    if (conPase) q.set('pase', conPase);
    const resp = await fetch(url + '?' + q.toString());
    return resp.json();
  };
  const faltaPropiedad = r => /Falta la propiedad/.test(String(r && r.mensaje || ''));
  let sinPase, conPase;
  try { sinPase = await consultar(''); } catch (e) { return { estado: 'noResponde', detalle: e.message }; }
  if (faltaPropiedad(sinPase)) return { estado: 'propiedad', detalle: sinPase.mensaje };
  if (!sinPase || !sinPase.paseInvalido) return { estado: 'viejo' };
  if (!pase) return { estado: 'sinPase' };
  try { conPase = await consultar(pase); } catch (e) { return { estado: 'noResponde', detalle: e.message }; }
  if (conPase && conPase.paseInvalido) return { estado: 'clave' };
  if (faltaPropiedad(conPase)) return { estado: 'propiedad', detalle: conPase.mensaje };
  return { estado: 'listo' };
}

function _htmlEstadoScriptFotos(sede, r) {
  const e = ESTADOS_SCRIPT_FOTOS[r.estado];
  const que = r.estado === 'propiedad' ? r.detalle : e.que;
  return html`<div class="cap-archivo" data-sede="${sede}" data-estado="${r.estado}">
    <div class="fila-envuelta">
      <span class="cap-titulo" style="flex:1">${OPERACIONES[sede]?.nombre || sede}</span>
      <span style="font-size:12px;font-weight:700;padding:3px 10px;border-radius:999px;background:var(--estado-${e.tono}-bg);color:var(--estado-${e.tono}-tx)">${e.texto}</span>
    </div>
    ${que ? html`<div class="cap-sub mt-6">${que}</div>` : ''}
  </div>`;
}

/** Herramientas → "Scripts de fotos": el estado del de cada sede. */
async function revisarScriptsFotos() {
  if (!esAdmin()) { alert('Solo un administrador puede revisar los scripts de fotos.'); return; }
  if (!googleAccessToken) { alert('Debes iniciar sesión primero.'); return; }
  const sedes = Object.keys(OPERACIONES);
  document.getElementById('fotosScriptsOverlay')?.remove();
  const overlay = document.createElement('div');
  overlay.id = 'fotosScriptsOverlay';
  overlay.className = 'ventana-fondo arriba';
  overlay.innerHTML = html`
    <div role="dialog" aria-modal="true" aria-labelledby="fotosScriptsTitulo" class="ventana-caja" style="max-width:760px;margin:auto">
      <div class="cabecera-ventana">
        <span id="fotosScriptsTitulo">Scripts de fotos de las sedes</span>
        <button type="button" class="ventana-cerrar" data-onclick="_quitarElemento('fotosScriptsOverlay')" aria-label="Cerrar">✕</button>
      </div>
      <div class="relleno-18-20">
        <p class="cap-sub parrafo-intro">Cada sede guarda sus fotos con su propio script de Google. La versión nueva solo atiende a quien trae el pase del sistema. Esta revisión no sube, no lee ni borra fotos. Los pasos para actualizar un script están al principio de fotos-apps-script.gs.</p>
        <div id="fotosScriptsLista">${sedes.map(s => html`<div class="cap-archivo"><div class="cap-titulo">${OPERACIONES[s].nombre}</div><div class="cap-sub mt-6">Revisando…</div></div>`)}</div>
        <button type="button" class="btn btn-ghost" style="margin-top:6px" data-onclick="revisarScriptsFotos()">Revisar otra vez</button>
      </div>
    </div>`;
  overlay.addEventListener('click', ev => { if (ev.target === overlay) overlay.remove(); });
  document.body.appendChild(overlay);
  _ventanaAccesible(overlay);
  const pase = await _paseFotos(true);
  const estados = await Promise.all(sedes.map(s => _estadoScriptFotos(FOTOS_CONFIG[s], pase)));
  const lista = document.getElementById('fotosScriptsLista');
  if (lista) lista.innerHTML = html`${sedes.map((s, i) => _htmlEstadoScriptFotos(s, estados[i]))}`;
}

/** Dirección del script de fotos con sus parámetros y el pase (para leer). */
async function _urlScriptFotos(params, renovarPase) {
  const q = new URLSearchParams(params);
  const pase = await _paseFotos(renovarPase);
  if (pase) q.set('pase', pase);
  return _fotosUrlSede() + '?' + q.toString();
}

// Con tope de tiempo: sin él, una subida que se quedaba sin respuesta (señal
// que se cae, el iPhone que congela la app en segundo plano) dejaba
// "Subiendo…" para siempre y el botón sin responder.
const FOTO_SUBIDA_TOPE_MS = 120000;
/** POST al script de fotos (subir o borrar) con el pase. Si el script dice
 *  que el pase venció, se pide otro y se reintenta una vez. Devuelve la
 *  respuesta igual que fetch. */
async function _postScriptFotos(cuerpo) {
  let resp;
  for (let intento = 0; intento < 2; intento++) {
    const pase = await _paseFotos(intento > 0);
    try {
      resp = await _fetchFotoConTimeout(_fotosUrlSede(), FOTO_SUBIDA_TOPE_MS, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify(pase ? { ...cuerpo, pase } : cuerpo),
      });
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error(`no hubo respuesta en ${FOTO_SUBIDA_TOPE_MS / 60000} minutos (señal débil). Intenta de nuevo`);
      throw e;
    }
    let datos = null;
    try { datos = await resp.clone().json(); } catch (_) { /* la respuesta no trae JSON: queda el mensaje general */ }
    if (!(datos && datos.paseInvalido)) break;
  }
  return resp;
}

/* ══════════════════════════════════════════════
   ACHICAR LA FOTO ANTES DE SUBIRLA

   Hasta ahora la foto se subía tal como salía de la cámara. Un celular de
   hoy saca entre 3 y 6 MB por foto, y eso se manda en base64, que abulta un
   tercio más: de 4 a 8 MB por cada evidencia, desde los datos móviles de la
   planta. Se llenaba el Drive y la subida se sentía eterna.

   1600px de lado mayor y JPEG al 80% deja la foto en unos 300 KB sin que se
   note la diferencia ni en la pantalla ni en el PDF impreso, que es para lo
   único que se usan.

   Regla de oro: si algo falla —un formato que el navegador no sabe decodificar,
   memoria insuficiente para el lienzo— se sube el archivo original. Perder la
   evidencia de un trabajo sería mucho peor que subirla pesada.
══════════════════════════════════════════════ */

const FOTO_LADO_MAXIMO  = 1600;  // píxeles del lado mayor
const FOTO_CALIDAD_JPEG = 0.8;

/** El archivo tal cual, en base64 (sin el prefijo "data:...;base64,"). */
function _archivoABase64(file) {
  return new Promise((resolve, reject) => {
    const lector = new FileReader();
    lector.onload  = () => resolve(String(lector.result).split(',')[1]);
    lector.onerror = () => reject(lector.error || new Error('No se pudo leer el archivo'));
    lector.readAsDataURL(file);
  });
}

/** Decodifica la imagen respetando la orientación EXIF. Sin eso, las fotos
 *  de iPhone salen acostadas al pasarlas por un lienzo: la cámara guarda la
 *  imagen en horizontal y anota aparte "va girada 90°", y el lienzo se come
 *  esa anotación. createImageBitmap con imageOrientation la aplica; donde no
 *  exista esa opción se cae a un <img>, que en los navegadores actuales ya
 *  orienta solo. */
async function _decodificarImagen(file) {
  if (typeof createImageBitmap === 'function') {
    try { return await createImageBitmap(file, { imageOrientation: 'from-image' }); }
    catch (e) { /* opción no soportada: se sigue con <img> */ }
  }
  const url = URL.createObjectURL(file);
  try {
    return await new Promise((resolve, reject) => {
      const img = new Image();
      img.onload  = () => resolve(img);
      img.onerror = () => reject(new Error('El navegador no pudo abrir esta imagen'));
      img.src = url;
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** Devuelve { base64, mimeType, bytes } ya achicada, o null si el navegador
 *  no pudo producir un JPEG. */
async function _comprimirImagen(file) {
  const imagen = await _decodificarImagen(file);
  const anchoOrig = imagen.width  || imagen.naturalWidth;
  const altoOrig  = imagen.height || imagen.naturalHeight;
  if (!anchoOrig || !altoOrig) return null;

  try {
    const escala = Math.min(1, FOTO_LADO_MAXIMO / Math.max(anchoOrig, altoOrig));
    const ancho = Math.max(1, Math.round(anchoOrig * escala));
    const alto  = Math.max(1, Math.round(altoOrig  * escala));

    const lienzo = document.createElement('canvas');
    lienzo.width = ancho; lienzo.height = alto;
    const ctx = lienzo.getContext('2d');
    // Fondo blanco antes de dibujar: un PNG con transparencia sobre JPEG
    // —que no tiene canal alfa— saldría con los huecos en negro.
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, ancho, alto);
    ctx.drawImage(imagen, 0, 0, ancho, alto);

    const dataUrl = lienzo.toDataURL('image/jpeg', FOTO_CALIDAD_JPEG);
    // Si el navegador no sabe producir JPEG devuelve un PNG sin avisar, y
    // ese pesaría más que el original.
    if (!/^data:image\/jpeg/i.test(dataUrl)) return null;

    const base64 = dataUrl.split(',')[1];
    return { base64, mimeType: 'image/jpeg', bytes: Math.round(base64.length * 3 / 4) };
  } finally {
    if (imagen && typeof imagen.close === 'function') imagen.close();
  }
}

/** Punto único por donde pasan las fotos antes de salir a Drive: intenta
 *  achicarla y, si no puede o el resultado no es más liviano, manda el
 *  archivo original. Devuelve además el nombre con la extensión correcta,
 *  para que en Drive no quede un JPEG llamándose .heic. */
async function _prepararFotoParaSubir(file, nombreSugerido) {
  const nombreBase = String(nombreSugerido || file.name || 'foto').replace(/\.[^.]+$/, '');
  try {
    const chica = await _comprimirImagen(file);
    if (chica && chica.bytes < file.size) {
      return { base64: chica.base64, mimeType: 'image/jpeg', nombreArchivo: nombreBase + '.jpg' };
    }
  } catch (e) {
    console.warn('No se pudo achicar la foto, se sube como está:', e.message);
  }
  const extension = (String(file.name || '').match(/\.[^.]+$/) || ['.jpg'])[0];
  return {
    base64: await _archivoABase64(file),
    mimeType: file.type || 'image/jpeg',
    nombreArchivo: nombreBase + extension,
  };
}

let inventarioOperacionActual = null; // qué OPERACIÓN de inventario está abierta
let planMantOperacionActual    = null; // qué OPERACIÓN de plan de mantenimiento está abierta

/* ══════════════════════════════════════════════
   VISOR DE FOTOS

   Las fotos se abren dentro de la app, a pantalla completa, para verlas y
   agrandarlas: rueda del mouse o botones + / −, pellizcar con dos dedos en
   el celular, doble toque (o doble clic) para acercar o volver, y arrastrar
   para moverse por la foto agrandada. Con varias fotos del mismo grupo (las
   de una orden, de una actividad o de un equipo del empalme) se pasa de una
   a otra con las flechas, el teclado o deslizando. Se cierra con ✕, Esc,
   tocando fuera de la foto o con "atrás". "Descargar" guarda la foto.

   Antes, tocar una foto abría en otra pestaña una dirección "data:", que
   Chrome bloquea: salía en blanco y no se podía agrandar.
══════════════════════════════════════════════ */
const VISOR_ZOOM_MAX = 6;
let _visor = null; // el visor abierto, con su estado

const _ICONOS_VISOR = {
  menos: '<line x1="5" y1="12" x2="19" y2="12"></line>',
  mas: '<line x1="12" y1="5" x2="12" y2="19"></line><line x1="5" y1="12" x2="19" y2="12"></line>',
  ajustar: '<polyline points="15 3 21 3 21 9"></polyline><polyline points="9 21 3 21 3 15"></polyline><line x1="21" y1="3" x2="14" y2="10"></line><line x1="3" y1="21" x2="10" y2="14"></line>',
  descargar: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"></path><polyline points="7 10 12 15 17 10"></polyline><line x1="12" y1="15" x2="12" y2="3"></line>',
  cerrar: '<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>',
  anterior: '<polyline points="15 18 9 12 15 6"></polyline>',
  siguiente: '<polyline points="9 18 15 12 9 6"></polyline>',
};
function _iconoVisor(nombre) {
  return '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + _ICONOS_VISOR[nombre] + '</svg>';
}

/** Al tocar una foto (un <a data-visor-foto="idDeDrive"> con su <img>): la
 *  abre en el visor, con las demás del mismo grupo ([data-galeria]). Si la
 *  foto no se pudo cargar, el enlace ya apunta a Drive y se sigue ahí. */
function _verFotoEnVisor(a) {
  const href = a.getAttribute('href') || '#';
  if (/^https?:/i.test(href)) return true;
  const grupo = a.closest('[data-galeria]');
  const enlaces = grupo ? [...grupo.querySelectorAll('a[data-visor-foto]')] : [a];
  const items = enlaces.map(x => {
    const h = x.getAttribute('href') || '';
    return { src: /^data:image\//.test(h) ? h : '', id: x.dataset.visorFoto || '', titulo: x.dataset.titulo || '' };
  });
  abrirVisorFotos(items, Math.max(0, enlaces.indexOf(a)));
  return false;
}

/** Abre el visor con una lista de fotos: [{ src, id, titulo }]. src es la
 *  foto ya cargada (data:); si falta, se pide con su id de Drive. */
function abrirVisorFotos(items, indice = 0) {
  cerrarVisorFotos();
  if (!items || !items.length) return;
  const fondo = document.createElement('div');
  fondo.className = 'visor-fotos';
  fondo.setAttribute('role', 'dialog');
  fondo.setAttribute('aria-modal', 'true');
  fondo.setAttribute('aria-label', 'Foto');
  const boton = (accion, etiqueta, clase = 'visor-btn') =>
    `<button type="button" class="${clase}" data-visor-accion="${accion}" aria-label="${etiqueta}" title="${etiqueta}">${_iconoVisor(accion)}</button>`;
  fondo.innerHTML = `
    <div class="visor-barra">
      <div class="visor-titulo" aria-live="polite"></div>
      ${boton('menos', 'Alejar')}${boton('ajustar', 'Ver completa')}${boton('mas', 'Acercar')}
      <a class="visor-btn" data-visor-accion="descargar" aria-label="Descargar" title="Descargar" href="#" download="foto.jpg">${_iconoVisor('descargar')}</a>
      ${boton('cerrar', 'Cerrar')}
    </div>
    <div class="visor-escena"><img class="visor-img" alt="" draggable="false"><div class="visor-estado" role="status"></div></div>
    ${items.length > 1 ? boton('anterior', 'Foto anterior', 'visor-nav visor-anterior') + boton('siguiente', 'Foto siguiente', 'visor-nav visor-siguiente') : ''}`;
  document.body.appendChild(fondo);

  const v = _visor = {
    fondo, items, indice: 0, escala: 1, x: 0, y: 0, punteros: new Map(), pinza: null, toque: null, ultimoToque: null,
    escena: fondo.querySelector('.visor-escena'), img: fondo.querySelector('.visor-img'),
    titulo: fondo.querySelector('.visor-titulo'), estado: fondo.querySelector('.visor-estado'),
    descargar: fondo.querySelector('[data-visor-accion="descargar"]'),
    foco: document.activeElement, overflow: document.body.style.overflow,
  };
  document.body.style.overflow = 'hidden';

  fondo.querySelectorAll('button[data-visor-accion]').forEach(b => b.addEventListener('click', ev => {
    ev.stopPropagation();
    const accion = b.dataset.visorAccion;
    if (accion === 'cerrar') cerrarVisorFotos();
    else if (accion === 'anterior') _visorIr(v.indice - 1);
    else if (accion === 'siguiente') _visorIr(v.indice + 1);
    else if (accion === 'mas') _visorZoomCentro(v.escala * 1.5);
    else if (accion === 'menos') _visorZoomCentro(v.escala / 1.5);
    else if (accion === 'ajustar') _visorZoomCentro(1);
  }));
  v.descargar.addEventListener('click', ev => { if (v.descargar.getAttribute('href') === '#') ev.preventDefault(); });
  v.escena.addEventListener('wheel', ev => {
    ev.preventDefault();
    _visorZoom(v.escala * Math.exp(-ev.deltaY * 0.0015), ev.clientX, ev.clientY);
  }, { passive: false });
  v.escena.addEventListener('pointerdown', _visorPunteroAbajo);
  v.escena.addEventListener('pointermove', _visorPunteroMueve);
  v.escena.addEventListener('pointerup', _visorPunteroArriba);
  v.escena.addEventListener('pointercancel', _visorPunteroArriba);
  v.teclas = ev => _visorTecla(ev);
  document.addEventListener('keydown', v.teclas, true);
  v.alCambiarTamano = () => { _visorLimitar(); _visorAplicar(); };
  window.addEventListener('resize', v.alCambiarTamano);

  _visorIr(indice);
  fondo.querySelector('[data-visor-accion="cerrar"]').focus();
}

function cerrarVisorFotos() {
  const v = _visor;
  if (!v) return;
  _visor = null;
  document.removeEventListener('keydown', v.teclas, true);
  window.removeEventListener('resize', v.alCambiarTamano);
  v.fondo.remove();
  document.body.style.overflow = v.overflow;
  if (v.foco && v.foco.isConnected && typeof v.foco.focus === 'function') v.foco.focus();
}

/** Muestra la foto número i (sin agrandar): la ya cargada o la pide. */
async function _visorIr(i) {
  const v = _visor;
  if (!v) return;
  const n = v.items.length;
  v.indice = ((i % n) + n) % n;
  const item = v.items[v.indice];
  v.escala = 1; v.x = 0; v.y = 0;
  _visorAplicar();
  v.titulo.textContent = (item.titulo || 'Foto') + (n > 1 ? ` · ${v.indice + 1} de ${n}` : '');
  v.img.alt = item.titulo || 'Foto';
  const mostrar = src => {
    v.img.src = src;
    v.img.style.visibility = '';
    v.estado.textContent = '';
    v.descargar.href = src;
    v.descargar.download = (String(item.titulo || 'foto').replace(/[^\w\-áéíóúñÁÉÍÓÚÑ ]+/g, '').trim() || 'foto') + '.jpg';
  };
  if (item.src) { mostrar(item.src); return; }
  v.img.removeAttribute('src');
  v.img.style.visibility = 'hidden';
  v.descargar.href = '#';
  v.estado.textContent = 'Cargando la foto…';
  const src = item.id ? await _obtenerDataUrlFoto(item.id) : '';
  if (_visor !== v || v.items[v.indice] !== item) return; // se cerró o se pasó a otra
  if (src) { item.src = src; mostrar(src); return; }
  const motivo = item.id ? _motivoFotoFallida(item.id) : '';
  v.estado.innerHTML = 'No se pudo cargar la foto' + (motivo ? ': ' + esc(motivo) : '') + '.'
    + (item.id ? ` <a href="https://drive.google.com/file/d/${encodeURIComponent(item.id)}/view" target="_blank" rel="noopener">Abrir en Drive</a>` : '');
}

/** Acerca o aleja dejando quieto el punto (cx, cy) de la pantalla. */
function _visorZoom(nueva, cx, cy) {
  const v = _visor;
  if (!v) return;
  nueva = Math.min(VISOR_ZOOM_MAX, Math.max(1, nueva));
  const r = v.escena.getBoundingClientRect();
  const px = cx - (r.left + r.width / 2), py = cy - (r.top + r.height / 2);
  const k = nueva / v.escala;
  v.x = px - (px - v.x) * k;
  v.y = py - (py - v.y) * k;
  v.escala = nueva;
  if (nueva === 1) { v.x = 0; v.y = 0; }
  _visorLimitar();
  _visorAplicar();
}
function _visorZoomCentro(nueva) {
  const v = _visor;
  if (!v) return;
  const r = v.escena.getBoundingClientRect();
  _visorZoom(nueva, r.left + r.width / 2, r.top + r.height / 2);
}

/** Que la foto agrandada no se salga de la pantalla al arrastrarla. */
function _visorLimitar() {
  const v = _visor;
  if (!v) return;
  const maxX = Math.max(0, (v.img.offsetWidth * v.escala - v.escena.clientWidth) / 2);
  const maxY = Math.max(0, (v.img.offsetHeight * v.escala - v.escena.clientHeight) / 2);
  v.x = Math.min(maxX, Math.max(-maxX, v.x));
  v.y = Math.min(maxY, Math.max(-maxY, v.y));
}

function _visorAplicar() {
  const v = _visor;
  if (!v) return;
  v.img.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.escala})`;
  v.escena.classList.toggle('visor-agrandada', v.escala > 1);
}

function _visorPunteroAbajo(ev) {
  const v = _visor;
  if (!v) return;
  try { v.escena.setPointerCapture(ev.pointerId); } catch (_) { /* puntero que ya no existe */ }
  v.punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (v.punteros.size === 2) {
    const [a, b] = [...v.punteros.values()];
    v.pinza = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, cx: (a.x + b.x) / 2, cy: (a.y + b.y) / 2 };
    v.toque = null;
  } else if (v.punteros.size === 1) {
    v.toque = { x: ev.clientX, y: ev.clientY, x0: v.x, y0: v.y, t: Date.now(), enFoto: ev.target === v.img, movio: false };
  }
}

function _visorPunteroMueve(ev) {
  const v = _visor;
  if (!v || !v.punteros.has(ev.pointerId)) return;
  v.punteros.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
  if (v.pinza && v.punteros.size >= 2) {
    const [a, b] = [...v.punteros.values()];
    const d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2;
    v.x += cx - v.pinza.cx;
    v.y += cy - v.pinza.cy;
    _visorZoom(v.escala * (d / v.pinza.d), cx, cy);
    v.pinza = { d, cx, cy };
    return;
  }
  const t = v.toque;
  if (!t) return;
  const dx = ev.clientX - t.x, dy = ev.clientY - t.y;
  if (Math.abs(dx) > 6 || Math.abs(dy) > 6) t.movio = true;
  if (v.escala > 1) {
    v.x = t.x0 + dx;
    v.y = t.y0 + dy;
    _visorLimitar();
    _visorAplicar();
  }
}

function _visorPunteroArriba(ev) {
  const v = _visor;
  if (!v) return;
  v.punteros.delete(ev.pointerId);
  if (v.pinza) { if (v.punteros.size < 2) v.pinza = null; v.toque = null; return; }
  const t = v.toque;
  v.toque = null;
  if (!t) return;
  const dx = ev.clientX - t.x, dy = ev.clientY - t.y, dt = Date.now() - t.t;
  // Deslizar (sin agrandar): la foto anterior o la siguiente.
  if (v.escala === 1 && v.items.length > 1 && Math.abs(dx) > 60 && Math.abs(dy) < 80 && dt < 700) {
    _visorIr(v.indice + (dx < 0 ? 1 : -1));
    return;
  }
  if (t.movio) return;
  // Doble toque o doble clic: acerca ahí, o vuelve a verla completa.
  const previo = v.ultimoToque;
  if (previo && Date.now() - previo.t < 320 && Math.hypot(ev.clientX - previo.x, ev.clientY - previo.y) < 30) {
    v.ultimoToque = null;
    if (v.escala > 1) _visorZoom(1, ev.clientX, ev.clientY);
    else _visorZoom(2.5, ev.clientX, ev.clientY);
    return;
  }
  v.ultimoToque = { t: Date.now(), x: ev.clientX, y: ev.clientY };
  // Un toque fuera de la foto (sin agrandar) cierra el visor.
  if (!t.enFoto && v.escala === 1) setTimeout(() => { if (_visor === v && v.ultimoToque && Date.now() - v.ultimoToque.t >= 300) cerrarVisorFotos(); }, 330);
}

function _visorTecla(ev) {
  const v = _visor;
  if (!v) return;
  const acciones = {
    Escape: () => cerrarVisorFotos(),
    ArrowLeft: () => _visorIr(v.indice - 1),
    ArrowRight: () => _visorIr(v.indice + 1),
    '+': () => _visorZoomCentro(v.escala * 1.5),
    '=': () => _visorZoomCentro(v.escala * 1.5),
    '-': () => _visorZoomCentro(v.escala / 1.5),
    '0': () => _visorZoomCentro(1),
  };
  const accion = acciones[ev.key];
  if (!accion) return;
  if ((ev.key === 'ArrowLeft' || ev.key === 'ArrowRight') && v.items.length < 2) return;
  ev.preventDefault();
  ev.stopImmediatePropagation();
  accion();
}
