// La portada: lo primero que se ve al entrar a una pantalla con muchas pestañas.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// Una fila de pestañas que se desliza de lado obliga a buscar a ciegas:
// Variables medía 4,5 pantallas de ancho en el celular y Configuración 3,8.
// Con la portada, al entrar se ven todas en un mosaico, cada una con su
// color y su dibujo; un toque abre una y "‹ Variables" (o el gesto de volver
// del celular) regresa. Reportes agrega encima lo del turno
// (portada-reportes.js).
//
// Los botones del mosaico son las mismas pestañas de siempre (.inv-subtab,
// en una fila .portada-tabs): lo que cada sede y cada rol puede ver se
// decide en un solo sitio. La clase "con-portada" del panel dice que la
// tiene y "en-portada", que se está viendo.

/** data-… con el nombre de cada pestaña y, si la portada muestra algún dato,
 *  quién lo pone al día. */
const PORTADAS = {
  cronograma: { marca: 'crontab', pintar: () => _cronPintarPortada() },
  variables: { marca: 'vartab', pintar: () => _portadaColorear('variables') },
  inventario: { marca: 'invtab', pintar: () => _invPintarPortada() },
  planmantenimiento: { marca: 'pmtab' },
  configuracion: { marca: 'cfgtab', pintar: () => _cfgPintarPortada() },
};

/** Con menos pestañas que esto caben en la fila: la portada solo agregaría
 *  un toque (Plan de Mantenimiento de Zipaquirá 2 tiene dos). */
const PORTADA_MINIMO = 4;

function _portadaPanel(clave) { return document.getElementById('panel-' + clave); }
function _enPortada(clave) { return !!_portadaPanel(clave)?.classList.contains('en-portada'); }

/** El nombre de la pestaña, sin el dibujo ni los datos que lleva adentro. */
function _portadaNombreTab(tab) {
  return [...tab.childNodes].filter(n => n.nodeType === Node.TEXT_NODE || (n.nodeType === Node.ELEMENT_NODE && !n.matches('svg, .portada-hero-datos, .cfg-contador, .tile-avance')))
    .map(n => n.textContent.trim()).filter(Boolean).join(' ');
}

/** Las pestañas que se crean por el camino (las de cada sede) toman el
 *  color y el dibujo de su familia de equipos. */
function _portadaColorear(clave) {
  _portadaPanel(clave).querySelectorAll('.portada-tabs .inv-subtab').forEach(tab => {
    if (!tab.dataset.familia) tab.dataset.familia = _familiaReporte(_portadaNombreTab(tab))[0];
  });
}

/** Muestra la portada (sin tocar la dirección). Devuelve si la pantalla la
 *  tiene: con pocas pestañas a la vista no, y se queda con su fila. */
function _ponerPortada(clave) {
  const panel = _portadaPanel(clave);
  const visibles = () => [...panel.querySelectorAll('.portada-tabs > button')].filter(b => getComputedStyle(b).display !== 'none');
  const tiene = clave === 'cronograma' || visibles().length >= PORTADA_MINIMO;
  panel.classList.toggle('con-portada', tiene);
  panel.classList.toggle('en-portada', tiene);
  if (!tiene) return false;
  PORTADAS[clave].pintar?.();
  const tabs = visibles(); // ya con los atajos, que solo se ven en la portada
  // Entran una tras otra: el orden es el de las que se ven.
  tabs.forEach((b, i) => {
    b.style.setProperty('--orden', i);
    b.classList.toggle('una-palabra', !/\s/.test(_portadaNombreTab(b)));
  });
  _portadaMarcarSolas(panel, tabs);
  return true;
}

/** En el celular van tres por fila: si la última de un grupo queda sola,
 *  ocupa la fila entera en vez de dejar dos huecos. */
function _portadaMarcarSolas(panel, visibles) {
  panel.querySelectorAll('.portada-tabs').forEach(fila => {
    let grupo = [];
    const cerrar = () => { grupo.forEach((b, i) => b.classList.toggle('sola', i === grupo.length - 1 && i > 0 && i % 3 === 0)); grupo = []; };
    [...fila.children].forEach(el => {
      if (el.matches('.portada-grupo')) cerrar();
      else if (visibles.includes(el) && !el.classList.contains('destacado')) grupo.push(el);
    });
    cerrar();
  });
}

/** La dirección al volver a la portada. Si se llegó desde ella, se devuelve
 *  ese paso del historial: si no, el gesto de volver del celular pasaría dos
 *  veces por la portada. */
function _rutaPortada(clave) {
  if (_rutaActual.split('/')[0] !== clave) return;
  if (_rutaActual !== clave && !_rutaPorHistorial && history.state?.desdePortada) {
    _rutaActual = clave;
    history.back();
  } else _rutaNavegar(clave, { reemplazar: true });
}

/** "‹ Reportes", "‹ Variables"…: a la portada, al instante. Lo que se estaba
 *  viendo queda debajo como estaba. */
function irAPortada(clave) {
  const tab = _portadaPanel(clave).querySelector('.inv-subtab.active');
  if (!_ponerPortada(clave)) return;
  _rutaPortada(clave);
  window.scrollTo(0, 0);
  if (tab) tab.focus({ preventScroll: true });
}

/** Sale de la portada hacia una pestaña (o cambia de una a otra). */
function _salirDePortada(clave, tab) {
  const panel = _portadaPanel(clave);
  const sub = tab.dataset[PORTADAS[clave].marca];
  const nombre = panel.querySelector('.portada-nombre');
  nombre.textContent = _portadaNombreTab(tab);
  if (!_enPortada(clave)) { _rutaSubpestana(clave, sub); return; }
  const conFoco = !!document.activeElement?.closest('.portada-tabs');
  panel.classList.remove('en-portada');
  // Abrir una pestaña desde la portada suma un paso: "atrás" vuelve a ella.
  if (_rutaActual.split('/')[0] === clave) _rutaNavegar(clave + '/' + sub, { desdePortada: true });
  if (!panel.classList.contains('active')) return;
  window.scrollTo(0, 0);
  if (conFoco && nombre.offsetParent) nombre.focus({ preventScroll: true });
}

/** Lo que se dejó cargado debajo de la portada: abrirlo enseguida no lo
 *  vuelve a pedir. Se llama al abrir cada pestaña; con enPortada, solo la
 *  deja anotada. */
let _portadaLista = null;
function _portadaYaCargada(clave, sub, enPortada) {
  const lista = !enPortada && !!_portadaLista && _portadaLista.clave === clave && _portadaLista.sub === sub && Date.now() - _portadaLista.t < 60000;
  _portadaLista = enPortada ? { clave, sub, t: Date.now() } : null;
  return lista;
}
