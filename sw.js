/* ══════════════════════════════════════════════
   SERVICE WORKER — Sistema Optimizado SolucionAIRE
   Permite que la app cargue (interfaz) aunque no haya
   internet en el momento de abrirla. Los datos en vivo
   (Google Sheets/Drive) siempre intentan ir a la red
   primero; si no hay conexión, el propio sistema guarda
   los cambios en localStorage y los sincroniza solo
   cuando vuelva la señal.

   La interfaz (index.html y el resto del app shell) usa "red con tope
   de tiempo, caché como respaldo": si la red responde rápido (lo normal
   con cualquier señal decente), se usa esa versión — así nunca se ve
   una versión vieja del sistema aunque haya cambiado hace un minuto.
   Si la red tarda más del tope, se muestra de una vez lo que haya en
   caché para que la app no se sienta "colgada" en datos móviles lentos,
   mientras la descarga real sigue en curso por detrás y deja el caché
   listo para la próxima vez.
═══════════════════════════════════════════════ */

// Sube este número cada vez que publiques una actualización del sistema,
// así los navegadores descartan el caché viejo y traen la versión nueva.
const CACHE_VERSION = 'v278';
const CACHE_NAME = 'solucionaire-shell-' + CACHE_VERSION;

// Cuánto se espera a la red antes de resignarse a mostrar el caché.
const TOPE_RED_MS = 2500;

// Un archivo de la app pedido con su huella (css/app.css?v=…, js/…?v=…, ver
// scripts-despliegue/sellar-versiones.js): esa dirección siempre trae el
// mismo contenido, porque si el archivo cambia, cambia la huella.
const CON_HUELLA = /\/(?:js|css)\/[\w.-]+\.(?:js|css)\?v=[0-9a-f]{10}$/;

const APP_SHELL = [
  './',
  './index.html',
  // La política de privacidad se abre desde el menú lateral, dentro de la
  // app. Va en el caché para que también se pueda leer sin señal, igual
  // que el resto de la interfaz.
  './privacidad.html',
  './manifest.json',
  // Los iconos llevan el nombre del diseño: uno nuevo es otro archivo, y así
  // ningún celular ni navegador se queda con el viejo guardado.
  './icono-aire-192.png',
  './icono-aire-512.png',
  './icono-aire-512-adaptable.png',
  './icono-aire-favicon.png',
  './icono-aire-iphone.png',
  // Chart.js (las gráficas), servido desde el propio sitio. La app lo pide
  // la primera vez que dibuja una gráfica; aquí queda guardado para que
  // también haya gráficas sin señal.
  './vendor/chart-4.4.0.umd.js',
  // El mapa de Inicio: se carga cuando se ve, y queda aquí para verlo sin señal.
  './vendor/jsvectormap.min.js',
  './vendor/jsvectormap-mundo.js',
  // El estilo y el código de la app, con su huella. Esta parte la escribe
  // scripts-despliegue/sellar-versiones.js: no se edita a mano.
  // <archivos-de-la-app>
  './css/app.css?v=73201ee170',
  './js/manejadores.js?v=4f4e8c980d',
  './js/mapa.js?v=c1b9c8f495',
  './js/arranque.js?v=49d0a55fb0',
  './js/sedes.js?v=125d502d48',
  './js/inventario-sheets.js?v=059a29f716',
  './js/servicios.js?v=31ed227c99',
  './js/fotos.js?v=ecc4ec86c9',
  './js/repuestos.js?v=aa5487b3bc',
  './js/descuentos.js?v=41bac8b15a',
  './js/menu-lateral.js?v=d9038c9ad7',
  './js/inicio-y-navegacion.js?v=6dbef15281',
  './js/ordenes-paneles.js?v=a6c8e769ec',
  './js/equipos.js?v=bcab093719',
  './js/cronograma-datos.js?v=93b19ebfbf',
  './js/sheets-ordenes.js?v=0a2efd0cc5',
  './js/capacidad-y-archivo.js?v=c2c76f690f',
  './js/registro-fotografico.js?v=b721b29ada',
  './js/ordenes.js?v=12b46ece6d',
  './js/dashboard.js?v=b5c409c747',
  './js/utilidades.js?v=01dd01a0cb',
  './js/inventario.js?v=a180278b33',
  './js/informes-por-horas.js?v=8fe37500b1',
  './js/lotes.js?v=5ae8184ed1',
  './js/novedades.js?v=912809c8fd',
  './js/cronograma.js?v=55cd4b1da4',
  './js/filtros-pared.js?v=464deaa48e',
  './js/herramienta.js?v=789f63fae1',
  './js/entrega-turno.js?v=9eba4c0e8f',
  './js/formatos-equipos.js?v=4b86d45e51',
  './js/vibraciones.js?v=e5e31e2075',
  './js/reportes-tecnicos.js?v=495e87b80f',
  './js/portada.js?v=23480c7469',
  './js/portada-reportes.js?v=393e361cde',
  './js/estado-reportes.js?v=4a06657ed6',
  './js/avance-reportes.js?v=ccb7ec7ca9',
  './js/inicio-turno.js?v=0f70f3c08e',
  './js/automatizacion.js?v=0936c8a972',
  './js/activos.js?v=2592aec723',
  './js/informes.js?v=d88ba18505',
  './js/gobierno.js?v=3cbc3c1631',
  './js/configuracion.js?v=a2f492ba36',
  './js/mejoras.js?v=76f5491f8b',
  './js/historico.js?v=6ddc545c17',
  './js/hoja-de-vida.js?v=8fc071bb04',
  './js/lector-excel.js?v=c9e4dac663',
  './js/empalme.js?v=105f2b63b6',
  './js/plan-mantenimiento.js?v=63e2a40cee',
  './js/extintores.js?v=17eaada15c',
  './js/botiquines.js?v=be18c35547',
  './js/proyectos.js?v=1ec0cfe92c',
  // </archivos-de-la-app>
];

// ── Instalación: guarda en caché la interfaz de la app ──
// Los archivos con huella que ya estaban en el caché de la versión anterior
// se copian de ahí (misma huella, mismo contenido): una versión nueva solo
// baja lo que cambió, no la app entera.
async function llenarCache() {
  const cache = await caches.open(CACHE_NAME);
  const anteriores = (await caches.keys()).filter((n) => n.startsWith('solucionaire-shell-') && n !== CACHE_NAME);
  const porBajar = [];
  for (const url of APP_SHELL) {
    let copia = null;
    if (CON_HUELLA.test(new URL(url, self.location.href).href)) {
      for (const n of anteriores) {
        copia = await (await caches.open(n)).match(url);
        if (copia) break;
      }
    }
    if (copia) await cache.put(url, copia);
    else porBajar.push(url);
  }
  await cache.addAll(porBajar);
}

self.addEventListener('install', (event) => {
  event.waitUntil(llenarCache().then(() => self.skipWaiting()));
});

// ── Activación: borra cachés de versiones viejas ──
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((nombres) =>
      Promise.all(
        nombres
          .filter((n) => n.startsWith('solucionaire-shell-') && n !== CACHE_NAME)
          .map((n) => caches.delete(n))
      )
    ).then(() => self.clients.claim())
  );
});

// Le avisa a todas las pestañas abiertas que ya hay una versión nueva
// descargada, para que ofrezcan recargar.
async function avisarNuevaVersion() {
  const clientes = await self.clients.matchAll({ type: 'window' });
  clientes.forEach((c) => c.postMessage({ tipo: 'nueva-version' }));
}

// ── Peticiones de red ──
self.addEventListener('fetch', (event) => {
  const url = event.request.url;

  // Nunca interceptar llamadas a Google (Sheets, Drive, OAuth, Apps Script):
  // esas SIEMPRE deben ir directo a la red para traer datos en vivo.
  // Si fallan por falta de internet, el propio index.html ya las maneja
  // guardando en localStorage y reintentando cuando vuelva la conexión.
  if (
    url.includes('googleapis.com') ||
    url.includes('google.com') ||
    url.includes('script.google.com') ||
    url.includes('accounts.google.com')
  ) {
    return; // deja pasar la petición sin tocarla
  }

  // Solo nos interesa cachear peticiones del mismo sitio (la app en sí)
  if (event.request.method !== 'GET' || !url.startsWith(self.location.origin)) {
    return;
  }

  // Archivo con huella: si ya está guardado se usa de una vez, sin preguntar
  // a la red (su contenido no cambia). Así abrir la app no hace una consulta
  // por cada uno de los archivos de css/ y js/.
  if (CON_HUELLA.test(url)) {
    event.respondWith((async () => {
      const guardada = await caches.match(event.request);
      if (guardada) return guardada;
      const respuesta = await fetch(event.request);
      if (respuesta.ok) {
        const copia = respuesta.clone();
        event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copia)));
      }
      return respuesta;
    })());
    return;
  }

  event.respondWith(
    caches.open(CACHE_NAME).then(async (cache) => {
      // La red SIEMPRE se pide y SIEMPRE actualiza el caché al responder,
      // así la próxima vez que toque usar el caché ya está al día.
      //
      // El HTML se pide con cache:'no-cache': el navegador SIEMPRE le
      // pregunta al servidor, pero con la etiqueta (ETag) de la copia que
      // tiene. Si no cambió, GitHub Pages responde 304 (unos cientos de
      // bytes) y se usa esa copia; si cambió, llega la versión nueva.
      // Antes se pedía con cache:'reload', que también evitaba la copia de
      // hasta 10 minutos (GitHub sirve el HTML con max-age=600), pero
      // bajaba los ~512 KB en cada apertura aunque no hubiera cambios: en
      // 4G lento la segunda visita tardaba casi lo mismo que la primera.
      // Los iconos y el manifest siguen con la caché normal.
      const esDocumento = event.request.mode === 'navigate'
        || event.request.destination === 'document'
        || url.endsWith('/') || url.endsWith('/index.html');

      // Guardamos la versión que ya teníamos ANTES de pedir la red, para
      // poder comparar si lo que llegó es una versión distinta.
      const cacheada = await cache.match(event.request);
      const etiquetaVieja = cacheada && (cacheada.headers.get('etag') || cacheada.headers.get('last-modified'));
      let seSirvioElCache = false;
      // Una respuesta de error (404, 503 pasajero de GitHub Pages) no se
      // guarda ni le gana al caché: antes se guardaba como si fuera la app,
      // y la siguiente vez sin señal se abría esa página de error.
      let respuestaFallida = null;

      const peticionRed = (esDocumento
          ? fetch(event.request.url, { cache: 'no-cache', credentials: 'same-origin' })
          : fetch(event.request))
        .then((respuesta) => {
          if (!respuesta.ok) { respuestaFallida = respuesta; return null; }
          cache.put(event.request, respuesta.clone());
          // En datos móviles el HTML (más de 1 MB) casi siempre pierde la
          // carrera contra el tope, así que el operario termina viendo la
          // versión guardada. Cuando la descarga real llega y resulta ser
          // OTRA versión, le avisamos a la app para que ofrezca recargar —
          // si no, el celular se queda con el sistema viejo sin que nadie
          // se entere.
          const etiquetaNueva = respuesta.headers.get('etag') || respuesta.headers.get('last-modified');
          if (esDocumento && seSirvioElCache && etiquetaVieja && etiquetaNueva && etiquetaNueva !== etiquetaVieja) {
            avisarNuevaVersion();
          }
          return respuesta;
        })
        .catch(() => null);

      // Si la red responde antes del tope, se usa esa (siempre la versión
      // más reciente). Si no, se muestra el caché sin seguir esperando.
      const tope = new Promise((resolve) => setTimeout(() => resolve(undefined), TOPE_RED_MS));
      const primeraEnResponder = await Promise.race([peticionRed, tope]);
      if (primeraEnResponder) return primeraEnResponder;

      if (cacheada) { seSirvioElCache = true; return cacheada; }

      // Sin caché tampoco (primera visita con red lenta): esperar la red.
      const red = await peticionRed;
      if (red) return red;
      if (esDocumento) {
        const shell = await cache.match('./index.html');
        if (shell) return shell;
      }
      return respuestaFallida || Response.error();
    })
  );
});
