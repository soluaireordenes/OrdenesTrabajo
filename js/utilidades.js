// Utilidades: avisos, confirmaciones, plantilla html y moneda.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   HELPERS
══════════════════════════════════════════════ */
/** Lista vacía con el mismo aspecto en toda la app: ícono, qué pasa y,
 *  si sirve, qué hacer (detalle) o un botón. icono: 'listo', 'lista',
 *  'buscar', 'campana', 'caja', 'calendario', 'escudo'. */
const ICONOS_VACIO = {
  listo:      '<path d="M22 11.08V12a10 10 0 1 1-5.93-9.14"></path><polyline points="22 4 12 14.01 9 11.01"></polyline>',
  lista:      '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"></path><rect x="9" y="3" width="6" height="4" rx="1"></rect><line x1="9" y1="12" x2="15" y2="12"></line><line x1="9" y1="16" x2="13" y2="16"></line>',
  buscar:     '<circle cx="11" cy="11" r="7"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>',
  campana:    '<path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9"></path><path d="M13.73 21a2 2 0 0 1-3.46 0"></path>',
  caja:       '<path d="M21 16V8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16z"></path><polyline points="3.27 6.96 12 12.01 20.73 6.96"></polyline><line x1="12" y1="22.08" x2="12" y2="12"></line>',
  calendario: '<rect x="3" y="4" width="18" height="18" rx="2"></rect><line x1="16" y1="2" x2="16" y2="6"></line><line x1="8" y1="2" x2="8" y2="6"></line><line x1="3" y1="10" x2="21" y2="10"></line>',
  escudo:     '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"></path><polyline points="9 12 11 14 15 10"></polyline>',
};
function _estadoVacio({ icono = 'lista', titulo, detalle = '', boton = null, compacto = false }) {
  return `<div class="empty-state${compacto ? ' compacto' : ''}">
    <div class="vacio-icono"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONOS_VACIO[icono] || ICONOS_VACIO.lista}</svg></div>
    <div class="vacio-titulo">${esc(titulo)}</div>
    ${detalle ? `<div class="vacio-detalle">${esc(detalle)}</div>` : ''}
    ${boton ? `<button type="button" class="btn btn-ghost btn-sm" data-onclick="${boton.onclick}">${esc(boton.texto)}</button>` : ''}
  </div>`;
}

/* ══════════════════════════════════════════════
   AVISOS
   Los mensajes de la app salían en la ventanita gris del navegador
   (alert()), que tapa todo y se ve distinta en cada equipo. Ahora son
   avisos de la app: verde si salió bien, rojo si falló, ámbar si falta
   algo. Se cambia alert una sola vez, aquí, así que todas las llamadas
   existentes (unas noventa) quedan con el aviso nuevo.
   Un aviso seguido de una recarga ("Recargando...") se guarda y se vuelve
   a mostrar al cargar, para que no se pierda.
══════════════════════════════════════════════ */
const ICONOS_AVISO = {
  exito:       '<polyline points="20 6 9 17 4 12"></polyline>',
  error:       '<line x1="18" y1="6" x2="6" y2="18"></line><line x1="6" y1="6" x2="18" y2="18"></line>',
  advertencia: '<line x1="12" y1="8" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>',
  info:        '<line x1="12" y1="11" x2="12" y2="17"></line><line x1="12" y1="7" x2="12.01" y2="7"></line>',
};

const AVISO_EXTRA_MS = 2000;

/** De qué tipo es un mensaje, por cómo está escrito. */
function _tipoDeAviso(m) {
  if (/^\s*(❌|⛔|🚫)/.test(m) || /\b(error|no se pud(o|ieron)|no se encontr|inválid|incorrect|fall[oó])/i.test(m)) return 'error';
  if (/^\s*✅/.test(m) || /\b(correctamente|se registraron|guardad[oa]s?|eliminad[oa]s?|actualizad[oa]s?|limpiad[oa])\b/i.test(m)) return 'exito';
  if (/^\s*(⚠️?|⏱|🔒)/.test(m) || /\b(solo un administrador|solo para administradores|primero|debes|falta|completa|selecciona|elige|escribe)\b/i.test(m)) return 'advertencia';
  return 'info';
}

function aviso(mensaje, tipo, { guardar = true } = {}) {
  mensaje = String(mensaje ?? '').trim();
  if (!mensaje) return;
  tipo = tipo || _tipoDeAviso(mensaje);
  const texto = mensaje.replace(/^\s*(✅|❌|⚠️|⚠|ℹ️|⏱|🔒)\s*/u, '');
  let cont = document.getElementById('avisos');
  if (!cont) {
    cont = document.createElement('div');
    cont.id = 'avisos'; cont.setAttribute('aria-live', 'polite');
    document.body.appendChild(cont);
  }
  while (cont.children.length >= 4) cont.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = 'aviso ' + tipo;
  el.setAttribute('role', tipo === 'error' ? 'alert' : 'status');
  el.innerHTML = `<div class="aviso-icono"><svg viewBox="0 0 24 24" fill="none" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">${ICONOS_AVISO[tipo] || ICONOS_AVISO.info}</svg></div>
    <div class="aviso-texto"></div>
    <button type="button" class="aviso-cerrar" aria-label="Cerrar aviso">×</button>`;
  el.querySelector('.aviso-texto').textContent = texto;
  cont.appendChild(el);

  const marca = Date.now();
  if (guardar) { try { sessionStorage.setItem('avisoPendiente', JSON.stringify({ mensaje, tipo, t: marca })); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ } }
  let cerrado = false, reloj = null;
  const cerrar = () => {
    if (cerrado) return; cerrado = true; clearTimeout(reloj);
    try { const p = JSON.parse(sessionStorage.getItem('avisoPendiente') || 'null'); if (p && p.t === marca) sessionStorage.removeItem('avisoPendiente'); } catch (_) { /* navegador sin almacenamiento (modo privado o bloqueado): se sigue sin recordarlo */ }
    el.classList.add('saliendo');
    setTimeout(() => el.remove(), 200);
  };
  // Más tiempo para leer los largos y los errores; se pausa con el mouse encima.
  // AVISO_EXTRA_MS: 2 s más que al principio, para alcanzar a leerlos con calma.
  const dura = AVISO_EXTRA_MS + Math.min(12000, Math.max(tipo === 'error' ? 7000 : 4000, 2500 + texto.length * 45));
  reloj = setTimeout(cerrar, dura);
  el.addEventListener('mouseenter', () => clearTimeout(reloj));
  el.addEventListener('mouseleave', () => { if (!cerrado) reloj = setTimeout(cerrar, AVISO_EXTRA_MS + 2500); });
  el.querySelector('.aviso-cerrar').addEventListener('click', cerrar);
}
window.alert = mensaje => aviso(mensaje);

/* ══════════════════════════════════════════════
   CONFIRMACIONES
   Antes de borrar, cerrar o cargar algo se preguntaba con confirm(), la
   ventanita gris del navegador: se ve distinta en cada equipo y sus botones
   solo dicen "Aceptar". Ahora es una ventana de la app con título,
   explicación y botones que dicen lo que hacen ("Eliminar reporte"). Lo que
   no se puede deshacer va en rojo y el foco arranca en "Cancelar".
   Devuelve una promesa: true si se confirma.
══════════════════════════════════════════════ */
const ICONOS_CONFIRMAR = {
  peligro: '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line>',
  pregunta: '<circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line>',
  escribir: '<path d="M12 20h9"></path><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"></path>',
};

/** Estas ventanas (y la de la clave de sede) se abren con un clic, y el
 *  segundo clic de un doble clic caía sobre ellas: las cerraba como
 *  "Cancelar" o, si coincidía con su botón, confirmaba un borrado sin que se
 *  alcanzara a leer la pregunta. Por eso no atienden clics en su primer
 *  medio segundo. Y tocar afuera cierra solo si el clic empezó afuera: quien
 *  selecciona el texto de un campo arrastrando hasta el fondo ya no pierde
 *  la ventana ni lo que escribió. */
const VENTANA_PAUSA_MS = 500;
function _clicsDeVentana(fondo, alTocarAfuera) {
  const abierta = performance.now();
  let empezoAfuera = false;
  fondo.addEventListener('pointerdown', e => { empezoAfuera = e.target === fondo; }, true);
  // Ese segundo clic tampoco le quita el foco al campo o al botón de la ventana.
  fondo.addEventListener('mousedown', e => { if (performance.now() - abierta < VENTANA_PAUSA_MS) e.preventDefault(); }, true);
  fondo.addEventListener('click', e => {
    if (performance.now() - abierta < VENTANA_PAUSA_MS) { e.preventDefault(); e.stopPropagation(); return; }
    if (e.target === fondo && empezoAfuera) alTocarAfuera();
  }, true);
}

function confirmarAccion({ titulo, texto = '', aceptar = 'Aceptar', cancelar = 'Cancelar', peligro = false } = {}) {
  return new Promise(resolve => {
    const fondo = document.createElement('div');
    fondo.className = 'confirmar-fondo';
    fondo.innerHTML = `
      <div class="confirmar-ventana${peligro ? ' peligro' : ''}" role="alertdialog" aria-modal="true" aria-labelledby="confirmarTitulo" aria-describedby="confirmarTexto">
        <div class="confirmar-icono"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${peligro ? ICONOS_CONFIRMAR.peligro : ICONOS_CONFIRMAR.pregunta}</svg></div>
        <div class="confirmar-cuerpo">
          <h3 class="confirmar-titulo" id="confirmarTitulo"></h3>
          <p class="confirmar-texto" id="confirmarTexto"></p>
        </div>
        <div class="confirmar-botones">
          <button type="button" class="btn btn-ghost" data-respuesta="no"></button>
          <button type="button" class="btn ${peligro ? 'btn-peligro' : 'btn-primary'}" data-respuesta="si"></button>
        </div>
      </div>`;
    fondo.querySelector('.confirmar-titulo').textContent = titulo || '¿Continuar?';
    fondo.querySelector('.confirmar-texto').textContent = texto;
    const btnNo = fondo.querySelector('[data-respuesta="no"]'), btnSi = fondo.querySelector('[data-respuesta="si"]');
    btnNo.textContent = cancelar; btnSi.textContent = aceptar;
    const antes = document.activeElement;
    const teclas = e => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar(false); }
      // El foco se queda entre los dos botones mientras la ventana está abierta.
      else if (e.key === 'Tab') { e.preventDefault(); (document.activeElement === btnSi ? btnNo : btnSi).focus(); }
    };
    const cerrar = respuesta => {
      document.removeEventListener('keydown', teclas, true);
      fondo.remove();
      try { if (antes && antes.isConnected) antes.focus(); } catch (_) { /* el elemento ya no está en pantalla */ }
      resolve(respuesta);
    };
    btnNo.addEventListener('click', () => cerrar(false));
    btnSi.addEventListener('click', () => cerrar(true));
    _clicsDeVentana(fondo, () => cerrar(false));
    document.addEventListener('keydown', teclas, true);
    document.body.appendChild(fondo);
    (peligro ? btnNo : btnSi).focus();
  });
}

/** La misma ventana, con campos para escribir o elegir (en lugar de
 *  prompt()). Cada campo: { nombre, etiqueta, valor, placeholder, tipo
 *  ('text' | 'number' | 'select' | 'textarea', con filas y maximo), opciones: [{ valor, texto }], requerido,
 *  ayuda }. Devuelve { nombre: valor } o null si se cancela. `validar(datos)`
 *  puede devolver un mensaje: se muestra en la ventana y no se cierra. */
let _pedirDatosN = 0;
function pedirDatos({ titulo, texto = '', campos = [], aceptar = 'Aceptar', cancelar = 'Cancelar', peligro = false, validar = null } = {}) {
  return new Promise(resolve => {
    const n = ++_pedirDatosN;
    const fondo = document.createElement('div');
    fondo.className = 'confirmar-fondo';
    fondo.innerHTML = `
      <form class="confirmar-ventana${peligro ? ' peligro' : ''}" role="dialog" aria-modal="true" aria-labelledby="pedirTitulo${n}" novalidate>
        <div class="confirmar-icono"><svg viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${peligro ? ICONOS_CONFIRMAR.peligro : ICONOS_CONFIRMAR.escribir}</svg></div>
        <div class="confirmar-cuerpo">
          <h3 class="confirmar-titulo" id="pedirTitulo${n}"></h3>
          <p class="confirmar-texto"></p>
          <div class="confirmar-campos"></div>
          <div class="confirmar-error" role="alert"></div>
        </div>
        <div class="confirmar-botones">
          <button type="button" class="btn btn-ghost" data-respuesta="no"></button>
          <button type="submit" class="btn ${peligro ? 'btn-peligro' : 'btn-primary'}" data-respuesta="si"></button>
        </div>
      </form>`;
    const form = fondo.querySelector('form');
    form.querySelector('.confirmar-titulo').textContent = titulo || '';
    form.querySelector('.confirmar-texto').textContent = texto;
    form.querySelector('[data-respuesta="no"]').textContent = cancelar;
    form.querySelector('[data-respuesta="si"]').textContent = aceptar;
    const cont = form.querySelector('.confirmar-campos');
    const controles = campos.map((c, i) => {
      const id = `pedirCampo${n}_${i}`;
      const caja = document.createElement('div');
      caja.className = 'field';
      const etiqueta = document.createElement('label');
      etiqueta.htmlFor = id; etiqueta.textContent = c.etiqueta || '';
      let control;
      if (c.tipo === 'select') {
        control = document.createElement('select');
        (c.opciones || []).forEach(o => {
          const op = document.createElement('option');
          op.value = o.valor; op.textContent = o.texto;
          control.appendChild(op);
        });
      } else if (c.tipo === 'textarea') {
        // Un texto de varias líneas (una observación): Enter es salto de línea.
        control = document.createElement('textarea');
        control.rows = c.filas || 3;
        control.maxLength = c.maximo || 500;
        if (c.placeholder) control.placeholder = c.placeholder;
      } else {
        control = document.createElement('input');
        control.type = c.tipo === 'pin' ? 'password' : c.tipo === 'fechahora' ? 'datetime-local' : 'text';
        if (c.min) control.min = c.min;
        if (c.tipo === 'number') control.inputMode = 'decimal';
        if (c.tipo === 'pin') { control.inputMode = 'numeric'; control.maxLength = 8; }
        if (c.placeholder) control.placeholder = c.placeholder;
        control.autocomplete = c.tipo === 'pin' ? 'new-password' : 'off';
      }
      control.id = id;
      control.value = c.valor ?? '';
      caja.append(etiqueta, control);
      if (c.ayuda) { const a = document.createElement('div'); a.className = 'confirmar-ayuda'; a.textContent = c.ayuda; caja.appendChild(a); }
      cont.appendChild(caja);
      return control;
    });
    const error = form.querySelector('.confirmar-error');
    const antes = document.activeElement;
    const enfocables = () => [...form.querySelectorAll('input, select, textarea, button')];
    const teclas = e => {
      if (e.key === 'Escape') { e.preventDefault(); cerrar(null); }
      // El foco no sale de la ventana mientras esté abierta.
      else if (e.key === 'Tab') {
        const l = enfocables(), i = l.indexOf(document.activeElement);
        if (e.shiftKey && i <= 0) { e.preventDefault(); l[l.length - 1].focus(); }
        else if (!e.shiftKey && i === l.length - 1) { e.preventDefault(); l[0].focus(); }
      }
    };
    const cerrar = respuesta => {
      document.removeEventListener('keydown', teclas, true);
      fondo.remove();
      try { if (antes && antes.isConnected) antes.focus(); } catch (_) { /* el elemento ya no está en pantalla */ }
      resolve(respuesta);
    };
    form.addEventListener('submit', e => {
      e.preventDefault();
      const datos = {};
      campos.forEach((c, i) => { datos[c.nombre] = controles[i].value; });
      const vacio = campos.findIndex((c, i) => c.requerido && !String(controles[i].value).trim());
      if (vacio >= 0) {
        error.textContent = campos[vacio].tipo === 'select' ? 'Elige una opción.' : 'Escribe ' + (campos[vacio].etiqueta || 'este dato').toLowerCase() + '.';
        controles[vacio].focus();
        return;
      }
      const msg = validar ? validar(datos) : '';
      if (msg) { error.textContent = msg; return; }
      cerrar(datos);
    });
    form.querySelector('[data-respuesta="no"]').addEventListener('click', () => cerrar(null));
    _clicsDeVentana(fondo, () => cerrar(null));
    controles.forEach(c => c.addEventListener('input', () => { error.textContent = ''; }));
    document.addEventListener('keydown', teclas, true);
    document.body.appendChild(fondo);
    (controles[0] || form.querySelector('[data-respuesta="si"]')).focus();
  });
}

/* ══════════════════════════════════════════════
   VENTANAS ARMADAS A MANO (auditoría A8)
   Ver un reporte, una entrega o una inspección, una novedad, marcar una
   actividad, la clave de la sede… se arman cada una a su manera. Con esto
   se portan como las de confirmar: dicen que son una ventana y cómo se
   llaman, el foco entra en ellas y Tab no se sale, Escape las cierra como
   su ✕ o su Cancelar, y al cerrarse el foco vuelve a donde estaba.
══════════════════════════════════════════════ */
let _ventanasN = 0;
/** fondo: el que cubre la pantalla, ya en la página; la ventana es su
 *  primer hijo. titulo: el elemento que la nombra o un texto (si no, el
 *  primer título que tenga). escape: false si Escape no la cierra (la de
 *  sesión vencida). alerta: es un aviso que pide respuesta. */
function _ventanaAccesible(fondo, { titulo = null, escape = true, alerta = false } = {}) {
  const caja = fondo.firstElementChild;
  if (!caja) return;
  const antes = fondo.contains(document.activeElement) ? null : document.activeElement;
  caja.classList.add('ventana-caja');
  if (!caja.hasAttribute('role')) caja.setAttribute('role', alerta ? 'alertdialog' : 'dialog');
  caja.setAttribute('aria-modal', 'true');
  if (!caja.hasAttribute('aria-labelledby') && !caja.hasAttribute('aria-label')) {
    const t = typeof titulo === 'string' ? null : titulo || caja.querySelector('h1, h2, h3, .cabecera-ventana > :first-child');
    if (t) { if (!t.id) t.id = 'ventanaTitulo' + (++_ventanasN); caja.setAttribute('aria-labelledby', t.id); }
    else if (typeof titulo === 'string') caja.setAttribute('aria-label', titulo);
  }
  if (!caja.hasAttribute('tabindex')) caja.tabIndex = -1;
  const enfocables = () => [...caja.querySelectorAll('a[href], button, input, select, textarea, [tabindex]:not([tabindex="-1"])')]
    .filter(el => !el.disabled && el.getClientRects().length);
  const teclas = e => {
    if (!fondo.isConnected) { limpiar(); return; }
    // Con otra ventana encima (una confirmación), las teclas son de esa.
    const encima = typeof _ventanaAbierta === 'function' ? _ventanaAbierta() : null;
    if (encima && encima !== fondo && fondo.compareDocumentPosition(encima) & Node.DOCUMENT_POSITION_FOLLOWING) return;
    if (e.key === 'Escape' && escape) { e.preventDefault(); _cerrarVentanaDe(fondo); }
    else if (e.key === 'Tab') {
      const l = enfocables(), i = l.indexOf(document.activeElement);
      if (!l.length) { e.preventDefault(); caja.focus(); }
      else if (i === -1) { e.preventDefault(); (e.shiftKey ? l[l.length - 1] : l[0]).focus(); }
      else if (e.shiftKey && i === 0) { e.preventDefault(); l[l.length - 1].focus(); }
      else if (!e.shiftKey && i === l.length - 1) { e.preventDefault(); l[0].focus(); }
    }
  };
  let limpia = false;
  const vigia = new MutationObserver(() => { if (!fondo.isConnected) limpiar(); });
  function limpiar() {
    if (limpia) return;
    limpia = true;
    vigia.disconnect();
    document.removeEventListener('keydown', teclas, true);
    // Si nadie movió el foco a otra parte, vuelve a lo que abrió la ventana.
    const foco = document.activeElement;
    if (antes && antes.isConnected && (!foco || foco === document.body)) { try { antes.focus(); } catch (_) { /* ya no se puede enfocar */ } }
  }
  vigia.observe(fondo.parentNode || document.body, { childList: true });
  document.addEventListener('keydown', teclas, true);
  if (!caja.contains(document.activeElement)) caja.focus({ preventScroll: true });
}

/** Cierra una ventana como lo haría la persona: con su ✕, su Cerrar o su
 *  Cancelar, para que quien la abrió se entere (desmarcar la actividad,
 *  resolver la promesa); si no tiene, se quita. */
function _cerrarVentanaDe(v) {
  const boton = [...v.querySelectorAll('[data-accion="cerrar"], [data-accion="cancelar"], [aria-label="Cerrar"], button, [data-onclick]')]
    .find(b => b.matches('[data-accion="cerrar"], [data-accion="cancelar"]')
      || /^(?:[✕×]\s*)?(?:Cancelar|Cerrar|Volver)$|^[✕×]$/.test((b.getAttribute('aria-label') || b.textContent || '').trim()));
  if (boton) boton.click();
  if (v.isConnected && getComputedStyle(v).display !== 'none') v.remove();
}

/* ══════════════════════════════════════════════
   BORRADOR DE LOS REPORTES
   Lo que se escribe en una entrega de turno o en un reporte de equipos se
   va guardando en el celular mientras se escribe. Antes el formulario
   aparecía vacío si la app se recargaba (una versión nueva, la sesión
   vencida), si el iPhone la cerraba en segundo plano para liberar memoria
   (al ir a la cámara o a WhatsApp), si se entraba a otra sección o si se
   miraba otra pestaña de Reportes y se volvía: había que llenarlo otra vez.
   Ahora vuelve solo y se borra al guardar el reporte. Es de quien lo
   escribió (otra persona en el mismo celular no lo ve), dura 12 horas y
   "Salir" lo borra.

   Solo cuenta lo que hace la persona (eventos isTrusted): lo que cambia la
   app al armar el formulario, o el propio borrador al ponerlo, no lo pisa.
══════════════════════════════════════════════ */
const BORRADOR_VIGENCIA_MS = 12 * 60 * 60 * 1000;
const BORRADOR_PREFIJO = 'borradorReporte:';
// La función que arma cada formulario, el nombre de su borrador y dónde
// están sus campos (la tarjeta del formulario, sin los filtros de la lista).
// Al envolver la función, el borrador vuelve en el mismo instante en que se
// arma el formulario y otra vez cuando termina de cargar (hay campos, como
// los equipos de la entrega de la sala, que se pintan al llegar los datos).
const FORMULARIOS_CON_BORRADOR = [
  { iniciar: 'inicializarEntregaTurno', nombre: () => 'entregaTurno', campos: () => '#cronEntregaTurnoWrap .card-body' },
  { iniciar: 'inicializarEntregaTurnoSala', nombre: () => 'entregaSala', campos: () => '#cronSub-entregasala .card-body' },
  { iniciar: 'inicializarReporteCompresores', nombre: () => 'compresores', campos: () => '#cronSub-compresores .card-body' },
  { iniciar: 'inicializarReporteSecadores', nombre: () => 'secadores', campos: () => '#cronSub-secadores .card-body' },
  { iniciar: 'inicializarReporteDrycoolers', nombre: () => 'drycoolers', campos: () => '#cronSub-drycoolers .card-body' },
  { iniciar: 'inicializarReporteDecorado', nombre: () => 'decorado', campos: () => '#cronSub-decorado .card-body' },
  { iniciar: 'inicializarReporteEmergencia', nombre: () => 'emergencia', campos: () => '#cronSub-emergencia .card-body' },
  { iniciar: 'inicializarReportePresionDrycooler', nombre: () => 'presiondrycooler', campos: () => '#cronSub-presiondrycooler .card-body' },
  { iniciar: 'inicializarReporteMaquinasFormacion', nombre: () => 'formacion', campos: () => '#cronSub-formacion .card-body' },
  // Las lecturas por formato (Perú): una pestaña por formato.
  { iniciar: 'inicializarLecturaFormato', nombre: k => 'formato-' + k, campos: k => '#' + CSS.escape('cronSub-' + k) + ' .card-body' },
];
const _borradores = {};          // clave → { u, t, campos }: lo último que se escribió
const _borradorPorEscribir = {}; // clave → temporizador de la copia en el celular
const _borradorContenedor = {};  // nombre → selector de sus campos
// Los que vinieron del celular (una recarga, el iPhone cerró la app) y
// todavía no se han avisado: el aviso sale la primera vez que se ponen.
const _borradorPorAvisar = new Set();

function _borradorClave(nombre) { return BORRADOR_PREFIJO + operacionActual + ':' + nombre; }
function _borradorUsuario() { return String((currentUser && (currentUser.email || currentUser.name)) || ''); }

/** Cómo se reconoce un campo: por su id o, en las filas de equipos de la
 *  entrega de la sala (que no tienen id), por su columna (data-col). */
function _borradorNombreDeCampo(el) { return el.id || (el.dataset.col ? 'col:' + el.dataset.col : ''); }
function _borradorElemento(cont, nombre) {
  if (nombre.startsWith('col:')) return cont.querySelector('[data-col="' + CSS.escape(nombre.slice(4)) + '"]');
  const el = document.getElementById(nombre);
  return el && cont.contains(el) ? el : null;
}

/** Los campos del formulario: [nombre del campo, valor, elegido a mano]. */
function _borradorCampos(cont) {
  return [...cont.querySelectorAll('input, select, textarea')]
    .filter(el => !/^(file|password|hidden|button|submit|reset|image)$/.test(el.type) && _borradorNombreDeCampo(el))
    .map(el => [_borradorNombreDeCampo(el), el.type === 'checkbox' || el.type === 'radio' ? (el.checked ? '1' : '') : el.value, el.dataset.manual === '1' ? 1 : 0]);
}

function _borradorEscribir(clave) {
  clearTimeout(_borradorPorEscribir[clave]);
  delete _borradorPorEscribir[clave];
  try {
    if (_borradores[clave]) localStorage.setItem(clave, JSON.stringify(_borradores[clave]));
    else localStorage.removeItem(clave);
  } catch (_) { /* almacenamiento lleno o bloqueado: el borrador queda solo mientras la app esté abierta */ }
}
function _borradorEscribirTodos() { Object.keys(_borradorPorEscribir).forEach(_borradorEscribir); }
// El iPhone puede cerrar la app apenas pasa a segundo plano: se escribe ya.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') _borradorEscribirTodos(); });
window.addEventListener('pagehide', _borradorEscribirTodos);

/** Anota lo que la persona escribe o elige en el formulario. Los campos que
 *  en este momento no están (los equipos mientras cargan) conservan lo que
 *  tenían en el borrador. */
function _borradorVigilar(nombre, cont) {
  cont._borradorNombre = nombre;
  if (cont._borradorVigilado) return;
  cont._borradorVigilado = true;
  const anotar = () => {
    const clave = _borradorClave(cont._borradorNombre);
    const campos = _borradorCampos(cont);
    const ids = new Set(campos.map(c => c[0]));
    const antes = _borradores[clave] ? _borradores[clave].campos.filter(c => !ids.has(c[0]) && !_borradorElemento(cont, c[0])) : [];
    _borradores[clave] = { u: _borradorUsuario(), t: Date.now(), campos: campos.concat(antes) };
    _borradorPorAvisar.delete(clave);
    clearTimeout(_borradorPorEscribir[clave]);
    _borradorPorEscribir[clave] = setTimeout(() => _borradorEscribir(clave), 400);
  };
  const siEsDeLaPersona = e => { if (e.isTrusted && e.target && e.target.matches && e.target.matches('input, select, textarea')) anotar(); };
  cont.addEventListener('input', siEsDeLaPersona);
  cont.addEventListener('change', siEsDeLaPersona);
  // Un botón del formulario (el ± de los negativos, por ejemplo) cambia un
  // valor por código: se anota apenas termina.
  cont.addEventListener('click', e => { if (e.isTrusted && e.target.closest && e.target.closest('button') && !e.target.closest('.borrador-aviso')) setTimeout(anotar, 0); });
}

/** El borrador de ese formulario, si es de quien está y no venció. */
function _borradorDe(nombre) {
  const clave = _borradorClave(nombre);
  let b = _borradores[clave];
  if (!b) {
    try { b = JSON.parse(localStorage.getItem(clave) || 'null'); } catch (_) { b = null; }
    if (b) _borradorPorAvisar.add(clave);
  }
  if (!b || !Array.isArray(b.campos) || b.u !== _borradorUsuario()) return null;
  if (Date.now() - b.t > BORRADOR_VIGENCIA_MS) { _borradorBorrar(nombre); return null; }
  _borradores[clave] = b;
  return { b, clave };
}

/** Pone en el formulario lo del borrador. Va campo por campo, en el orden en
 *  que estaban, avisando del cambio como si se eligiera a mano: elegir el
 *  compresor arma sus campos de medición y después se llenan. Lo que todavía
 *  no existe (una opción, un campo) se deja para la siguiente pasada. */
function _borradorPoner(nombre) {
  const sel = _borradorContenedor[nombre];
  const cont = sel && document.querySelector(sel);
  const d = cont && _borradorDe(nombre);
  if (!d) return false;
  let cambio = false;
  for (let pasada = 0; pasada < 3; pasada++) {
    let algo = false;
    for (const [campo, valor, manual] of d.b.campos) {
      const el = _borradorElemento(cont, campo);
      if (!el) continue;
      const casilla = el.type === 'checkbox' || el.type === 'radio';
      if (manual) el.dataset.manual = '1';
      if ((casilla ? (el.checked ? '1' : '') : el.value) === valor) continue;
      if (el.tagName === 'SELECT' && ![...el.options].some(o => o.value === valor)) continue;
      if (casilla) el.checked = valor === '1'; else el.value = valor;
      algo = cambio = true;
      if (!casilla && el.tagName !== 'SELECT') el.dispatchEvent(new Event('input', { bubbles: true }));
      el.dispatchEvent(new Event('change', { bubbles: true }));
    }
    if (!algo) break;
  }
  // Después de una recarga (o de que el iPhone cerrara la app), se dice.
  if (cambio && _borradorPorAvisar.has(d.clave)) {
    _borradorPorAvisar.delete(d.clave);
    const hora = new Date(d.b.t).toLocaleTimeString('es-CO', { hour: 'numeric', minute: '2-digit' });
    if (!cont.querySelector(':scope > .borrador-aviso')) {
      cont.insertAdjacentHTML('afterbegin', String(html`<div class="borrador-aviso" role="status">
        <span>Se recuperó lo que escribiste a las ${hora} y no alcanzó a guardarse.</span>
        <button type="button" class="btn btn-ghost btn-sm" data-onclick="_borradorDescartar(this)">Descartar</button></div>`));
    }
  }
  return cambio;
}

/** Se guardó el reporte (o se descartó lo recuperado): el borrador sobra. */
function _borradorBorrar(nombre) {
  const clave = _borradorClave(nombre);
  delete _borradores[clave];
  _borradorPorAvisar.delete(clave);
  clearTimeout(_borradorPorEscribir[clave]);
  delete _borradorPorEscribir[clave];
  try { localStorage.removeItem(clave); } catch (_) { /* almacenamiento bloqueado: no había copia */ }
  const sel = _borradorContenedor[nombre];
  const cont = sel && document.querySelector(sel);
  const avisoBorrador = cont && cont.querySelector(':scope > .borrador-aviso');
  if (avisoBorrador) avisoBorrador.remove();
}

/** Lo llaman las funciones de guardar apenas Google recibe el reporte, con
 *  el formulario todavía lleno: la barra de avance sube en el momento.
 *  Devuelve true, para marcar que ya quedó guardado. */
function _borradorReporteGuardado(nombre) {
  try { _avanceReporteGuardado(nombre); } catch (e) { _reportarError('avance del reporte', e); } // ya está guardado: nada lo puede tumbar
  _borradorBorrar(nombre);
  return true;
}

/** "Descartar" lo recuperado: el formulario vuelve a quedar como nuevo. */
async function _borradorDescartar(boton) {
  const cont = boton.closest('.card-body');
  const nombre = cont && cont._borradorNombre;
  if (!nombre) return;
  if (!(await confirmarAccion({ titulo: '¿Descartar lo recuperado?', texto: 'El formulario queda vacío para empezar de nuevo.', aceptar: 'Descartar', cancelar: 'Conservar', peligro: true }))) return;
  _borradorBorrar(nombre);
  if (typeof cont._borradorRearmar === 'function') cont._borradorRearmar();
}

/** El mensaje cuando guardar falla. Si Google ya había recibido el reporte
 *  y lo que falló fue lo de después (poner al día las horas, volver a leer
 *  la lista), se dice que quedó guardado: si no, se repetía. */
function _mensajeErrorAlGuardar(msg, e, guardado) {
  let motivo = String((e && e.message) || e || 'error desconocido').trim();
  // La sesión vencida se arregla en su ventana, sin salir: el "cierra
  // sesión y vuelve a entrar" de antes hacía perder lo escrito.
  if (/token expirado|sesi[oó]n (venci|inválida)/i.test(motivo)) motivo = 'la sesión venció. Vuelve a entrar con tu PIN y toca Guardar otra vez';
  if (!/[.!?)]$/.test(motivo)) motivo += '.';
  msg.style.color = guardado ? 'var(--estado-alerta-tx)' : 'var(--danger)';
  // Sin respuesta (pasó el tope de tiempo) no se sabe si llegó: se dice así.
  msg.textContent = guardado
    ? 'El reporte quedó guardado (no lo repitas), pero después falló algo: ' + motivo
    : (e && e.sinRespuesta ? 'Sin respuesta: ' : 'No se guardó: ') + motivo + ' Lo que escribiste sigue aquí.';
}

/** Envuelve las funciones que arman los formularios (se llama al cargar la
 *  app, cuando ya existen todas). */
function _instalarBorradores() {
  FORMULARIOS_CON_BORRADOR.forEach(f => {
    const original = window[f.iniciar];
    if (typeof original !== 'function') { console.warn('Borrador: no existe la función ' + f.iniciar); return; }
    window[f.iniciar] = function (...args) {
      const nombre = f.nombre(...args);
      _borradorContenedor[nombre] = f.campos(...args);
      const resultado = original.apply(this, args);
      const cont = document.querySelector(_borradorContenedor[nombre]);
      if (!cont) return resultado;
      _borradorVigilar(nombre, cont);
      cont._borradorRearmar = () => window[f.iniciar](...args);
      _borradorPoner(nombre);
      if (resultado && typeof resultado.then === 'function') {
        return resultado.then(valor => { _borradorPoner(nombre); return valor; });
      }
      return resultado;
    };
  });
}

/** "Salir": en un celular compartido, lo que quedó a medias no se queda. */
function _borrarTodosLosBorradores() {
  Object.keys(_borradores).forEach(k => delete _borradores[k]);
  _borradorPorAvisar.clear();
  Object.keys(_borradorPorEscribir).forEach(k => { clearTimeout(_borradorPorEscribir[k]); delete _borradorPorEscribir[k]; });
  try {
    Object.keys(localStorage).filter(k => k.startsWith(BORRADOR_PREFIJO)).forEach(k => localStorage.removeItem(k));
  } catch (_) { /* almacenamiento bloqueado: no hay copias */ }
}

/** Un aviso que quedó a medias por una recarga se muestra otra vez. */
function _mostrarAvisoPendiente() {
  let p = null;
  try { p = JSON.parse(sessionStorage.getItem('avisoPendiente') || 'null'); sessionStorage.removeItem('avisoPendiente'); } catch (_) { /* navegador sin almacenamiento: no hay nada que leer */ }
  if (p && p.mensaje && Date.now() - p.t < 15000) aviso(p.mensaje, p.tipo, { guardar: false });
}

/** "Quitar filtros" de la lista de órdenes. */
function limpiarFiltrosLista() {
  ['filtroTexto', 'filtroEstado', 'filtroTipo'].forEach(id => { const el = document.getElementById(id); if (el) el.value = ''; });
  filtrarOrdenes();
}

/** Un número escrito como lo escribe una persona: "12", "-40", "0.75".
 *  Number() también acepta "0x10", "1e5" o "Infinity", que en una medición
 *  son errores de digitación. El signo menos sí vale: el punto de rocío de
 *  los secadores, por ejemplo, es negativo. */
/* ── La coma decimal ──
   El teclado numérico del iPhone en español trae coma y no punto, y las
   mediciones se guardan con punto: no había cómo escribir un decimal
   ("0,2" no pasaba). En los campos de números (inputmode decimal), la coma
   se vuelve punto mientras se escribe, antes de que lo vea cualquier otro
   manejador (la marca de fuera de rango, los cálculos). */
document.addEventListener('input', e => {
  const el = e.target;
  if (!(el instanceof HTMLInputElement) || el.type === 'number' || el.inputMode !== 'decimal' || !el.value.includes(',')) return;
  const pos = el.selectionStart;
  el.value = el.value.replace(/,/g, '.');
  try { el.setSelectionRange(pos, pos); } catch (_) { /* un campo que no deja mover el cursor */ }
}, true);

function _esNumeroDecimal(v) {
  return /^-?(\d+(\.\d*)?|\.\d+)$/.test(String(v ?? '').trim());
}

function esc(str) {
  // 0 se muestra como "0" (antes quedaba en blanco); null, undefined, false y NaN, vacíos.
  if (str === null || str === undefined || str === false || (typeof str === 'number' && isNaN(str))) return '';
  return String(str).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;').replace(/'/g,'&#39;');
}

/** Una firma guardada, lista para el src de una imagen. Las firmas son
 *  imágenes que dibuja la propia app (data:image/...;base64). Cualquier otra
 *  cosa en esa celda se descarta: antes se pegaba tal cual dentro del HTML
 *  del detalle y un texto preparado en la hoja se ejecutaba como código. */
function _srcFirma(valor) {
  const v = String(valor || '').trim();
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=\s]+$/.test(v) ? v : '';
}

/** Un dato como argumento de un data-onclick="fn(...)" armado en HTML. esc()
 *  sola no basta ahí: el navegador deshace los &#39; antes de que se lea el
 *  manejador, así que un dato con una comilla simple (un código de reporte,
 *  un número de orden traído de la hoja) cerraba el texto y lo que venía
 *  después se leía como parte del manejador. Aquí el dato va como texto con
 *  sus comillas (JSON) y luego escapado para el atributo:
 *    data-onclick="verDetalle(${_jsArg(id)})"  →  verDetalle("OT-1") */
function _jsArg(valor) {
  return esc(JSON.stringify(valor === null || valor === undefined ? '' : String(valor)));
}

/* ── Plantillas que escapan solas (auditoría M-06) ──
   Con html`<td>${dato}</td>` cada valor se escapa como con esc(): un nombre
   con < o comillas sale como texto, nunca como código, aunque se olvide
   esc(). Es la forma de armar las vistas nuevas.
   • Un trozo armado con html`…` entra tal cual: se pueden anidar.
   • Una lista entra unida, cada elemento con la misma regla:
       html`<tbody>${filas.map(f => html`<tr><td>${f.nombre}</td></tr>`)}</tbody>`
   • null, undefined, false y NaN no pintan nada; 0 sí.
   • El argumento de un data-onclick va con html.arg(valor) (es _jsArg).
   • HTML fijo de la propia app (un ícono SVG, una constante) va con
     html.crudo(texto). Nunca con datos que vengan de una hoja o de alguien.
   El resultado se puede asignar directo a innerHTML o meter en otra
   plantilla de texto: se convierte en texto solo. */
class _HtmlSeguro {
  constructor(texto) { this.texto = texto; }
  toString() { return this.texto; }
}
function _valorEnHtml(v) {
  if (v instanceof _HtmlSeguro) return v.texto;
  if (Array.isArray(v)) return v.map(_valorEnHtml).join('');
  return esc(v);
}
function html(partes, ...valores) {
  let texto = partes[0];
  valores.forEach((v, i) => { texto += _valorEnHtml(v) + partes[i + 1]; });
  return new _HtmlSeguro(texto);
}
html.arg = valor => new _HtmlSeguro(_jsArg(valor));
html.crudo = texto => new _HtmlSeguro(String(texto ?? ''));

/** Devuelve el logo de SolucionAIRE/Atera en su versión clara (la del papel),
 *  como data:URL. Se lee de la variable CSS donde ya está, para no duplicar
 *  la imagen en otra parte del código. */
function getLogoDataUrl() {
  const valor = getComputedStyle(document.documentElement).getPropertyValue('--logo-claro');
  const m = /url\(\s*['"]?([^'")\s]+)/.exec(valor);
  return m ? m[1] : '';
}

/** Encabezado profesional con logo arriba a la izquierda, para usar en
 *  cualquier PDF generado por el sistema (Órdenes de Trabajo y Novedades). */
function _encabezadoPdfHtml(titulo, subtitulo) {
  const logo = getLogoDataUrl();
  return `
    <div style="display:flex;align-items:center;gap:16px;border-bottom:4px solid var(--accent);padding-bottom:14px;margin-bottom:22px">
      ${logo ? `<img class="logo-doc" src="${logo}" alt="SolucionAIRE · atera" style="height:44px;object-fit:contain;flex-shrink:0">` : ''}
      <div style="flex:1;min-width:0">
        <div style="font-weight:800;color:var(--brand);font-size:18px;line-height:1.25">${esc(titulo)}</div>
        ${subtitulo ? `<div style="font-size:13px;color:var(--text2);margin-top:2px">${esc(subtitulo)}</div>` : ''}
      </div>
    </div>`;
}

/** Convierte un string de fecha (con o sin hora) en un objeto Date sin el
 *  corrimiento de un día que pasa al darle un 'YYYY-MM-DD' plano a `new
 *  Date(...)`: JS lo interpreta como medianoche UTC, y en una zona horaria
 *  negativa como la de Colombia eso se termina mostrando como el día
 *  anterior. Si el string sí trae hora (timestamp completo), se respeta tal cual. */
function _fechaLocalDesdeString(f) {
  const str = String(f || '');
  if (/^\d{4}-\d{2}-\d{2}$/.test(str)) {
    const [y, m, d] = str.split('-').map(Number);
    return new Date(y, m - 1, d);
  }
  return new Date(str);
}

function fmtFecha(f) {
  if (!f || f==='null' || f==='') return '—';
  try { return _fechaLocalDesdeString(f).toLocaleDateString('es-CO',{year:'numeric',month:'2-digit',day:'2-digit'}); }
  catch(e) { return f; }
}
/* ══════════════════════════════════════════════
   MONEDA POR OPERACIÓN
   Zipaquirá / Antioquia → Peso colombiano (COP)
   PAVISA-MEXICO         → Peso mexicano (MXN)
   O-I PERU              → Soles (PEN)
══════════════════════════════════════════════ */
const MONEDAS_POR_OPERACION = {
  zipaquira: { simbolo: '$',   sufijo: '',    locale: 'es-CO' }, // COP
  soacha:    { simbolo: '$',   sufijo: '',    locale: 'es-CO' }, // COP
  antioquia: { simbolo: '$',   sufijo: '',    locale: 'es-CO' }, // COP
  mexico:    { simbolo: '$',   sufijo: ' MXN',locale: 'es-MX' }, // Peso mexicano
  peru:      { simbolo: 'S/',  sufijo: '',    locale: 'es-PE' }, // Soles
};

function fmtCOP(valor) {
  const n = Number(valor) || 0;
  const m = MONEDAS_POR_OPERACION[operacionActual] || MONEDAS_POR_OPERACION.zipaquira;
  return m.simbolo + ' ' + n.toLocaleString(m.locale) + m.sufijo;
}
