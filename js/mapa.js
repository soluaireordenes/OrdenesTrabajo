// Mapa "Dónde Operamos" de Inicio.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/** Mapa "Dónde Operamos" en la sección de Inicio — construido con
 *  jsVectorMap (vendor/, se carga al verse el mapa). Resalta México,
 *  Colombia y Perú, con un marcador por sede (en Colombia hay 3:
 *  Zipaquirá, Soacha y Antioquia). Es un mapa decorativo/informativo,
 *  no depende de ninguna sesión ni datos de Sheets, así que se pinta
 *  una sola vez al cargar la página. */
let _mapaOperacionInstancia = null;
let _cargaLibreriaMapa = null;
/** Carga la librería del mapa y el mapa del mundo (una sola vez). */
function _cargarLibreriaMapa() {
  if (typeof jsVectorMap !== 'undefined') return Promise.resolve();
  if (_cargaLibreriaMapa) return _cargaLibreriaMapa;
  const cargar = src => new Promise((ok, mal) => {
    const s = document.createElement('script');
    s.src = src; s.onload = ok; s.onerror = () => mal(new Error('No se pudo cargar ' + src));
    document.head.appendChild(s);
  });
  _cargaLibreriaMapa = cargar('vendor/jsvectormap.min.js').then(() => cargar('vendor/jsvectormap-mundo.js'))
    .catch(e => { _cargaLibreriaMapa = null; throw e; });
  return _cargaLibreriaMapa;
}
function renderMapaOperacion() {
  const cont = document.getElementById('mapaOperacion');
  if (!cont || typeof jsVectorMap === 'undefined') return;
  if (_mapaOperacionInstancia) { _mapaOperacionInstancia.destroy(); _mapaOperacionInstancia = null; }

  // Los colores del mapa van en el propio mapa (no en CSS), así que se
  // eligen según el tema y el mapa se vuelve a pintar al cambiarlo.
  const oscuro = document.documentElement.getAttribute('data-theme') === 'dark';
  const c = oscuro
    ? { tierra: '#2c3a4a', borde: '#1b212a', mx: '#35618f', co: '#2b7f78', pe: '#6a5596', marcaMx: '#7fb0ea', marcaCo: '#5fd0c4', marcaPe: '#b79be6', texto: '#e5e8ee' }
    : { tierra: '#dbe4f0', borde: '#fff', mx: '#A8C8EC', co: '#8FD9D3', pe: '#C9B6E4', marcaMx: '#3D6FB4', marcaCo: '#1E8C82', marcaPe: '#7C4FC2', texto: '#02457A' };

  _mapaOperacionInstancia = new jsVectorMap({
    selector: '#mapaOperacion',
    map: 'world',
    zoomButtons: false,
    zoomOnScroll: false,
    zoomOnScrollSpeed: 0,
    draggable: false,
    backgroundColor: 'transparent',
    focusOn: { regions: ['MX', 'CO', 'PE'], animate: false },
    regionStyle: {
      initial: { fill: c.tierra, stroke: c.borde, strokeWidth: .6 },
      hover: { fillOpacity: 1, cursor: 'default' },
    },
    series: {
      regions: [{
        attribute: 'fill',
        values: { MX: 'mx', CO: 'co', PE: 'pe' },
        scale: { mx: c.mx, co: c.co, pe: c.pe },
      }],
    },
    markers: [
      { name: 'México',    coords: [19.43, -99.13], style: { initial: { fill: c.marcaMx } } },
      { name: 'Antioquia', coords: [7.4, -76.9],     style: { initial: { fill: c.marcaCo } } },
      { name: 'Zipaquirá', coords: [5.3, -73.0],     style: { initial: { fill: c.marcaCo } } },
      { name: 'Soacha',    coords: [3.6, -74.4],     style: { initial: { fill: c.marcaCo } } },
      { name: 'Perú',      coords: [-12.05, -77.03], style: { initial: { fill: c.marcaPe } } },
    ],
    markerStyle: {
      initial: { r: 6, fill: c.texto, fillOpacity: 1, stroke: c.borde, strokeWidth: 2 },
      hover: { cursor: 'default' },
    },
    labels: { markers: { render: (marker) => marker.name } },
    markerLabelStyle: {
      initial: { fontFamily: 'inherit', fontSize: 11.5, fontWeight: 700, fill: c.texto, cursor: 'default' },
      hover: { cursor: 'default' },
    },
  });
}
/** Pinta el mapa cuando su recuadro está por entrar en pantalla (o de una
 *  vez si el navegador no sabe avisarlo). Con la pantalla de entrada encima
 *  no se carga: nadie lo ve. Se vuelve a revisar al abrir Inicio. */
let _mapaObservador = null;
function _mapaCuandoSeVea() {
  const cont = document.getElementById('mapaOperacion');
  if (!cont || _mapaOperacionInstancia || _cargaLibreriaMapa || document.getElementById('loginOverlay')) return;
  const pintar = () => _cargarLibreriaMapa()
    .then(() => { try { renderMapaOperacion(); } catch (e) { console.error('Mapa de operación:', e); } })
    .catch(e => console.warn('Mapa de operación:', e.message));
  if (!('IntersectionObserver' in window)) { pintar(); return; }
  if (_mapaObservador) _mapaObservador.disconnect();
  _mapaObservador = new IntersectionObserver(entradas => {
    if (entradas.some(x => x.isIntersecting)) { _mapaObservador.disconnect(); _mapaObservador = null; pintar(); }
  }, { rootMargin: '300px' });
  _mapaObservador.observe(cont);
}
// Después del arranque (que pone la pantalla de entrada si no hay sesión).
window.addEventListener('load', () => setTimeout(_mapaCuandoSeVea, 0));
