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

/** Dirección del script de fotos con sus parámetros y el pase (para leer). */
async function _urlScriptFotos(params, renovarPase) {
  const q = new URLSearchParams(params);
  const pase = await _paseFotos(renovarPase);
  if (pase) q.set('pase', pase);
  return _fotosUrlSede() + '?' + q.toString();
}

/** POST al script de fotos (subir o borrar) con el pase. Si el script dice
 *  que el pase venció, se pide otro y se reintenta una vez. Devuelve la
 *  respuesta igual que fetch. */
async function _postScriptFotos(cuerpo) {
  let resp;
  for (let intento = 0; intento < 2; intento++) {
    const pase = await _paseFotos(intento > 0);
    resp = await fetch(_fotosUrlSede(), {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify(pase ? { ...cuerpo, pase } : cuerpo),
    });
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
