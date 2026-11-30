// Manejadores de eventos sin código en línea (auditoría S-03).
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
//
// Antes los botones decían onclick="showPanel('nueva')": código dentro del
// HTML. Eso obligaba a dejar 'unsafe-inline' en la política de contenido
// (CSP), y con eso, si un dato llegara a pintarse sin escapar, el navegador
// ejecutaría el código que trajera. Ahora dicen data-onclick="…" (y
// data-oninput, data-onchange…) y la CSP ya no permite código en línea.
//
// El texto de un data-on… NO se ejecuta como JavaScript. Se lee aquí con un
// lector propio que solo entiende esto:
//   fn()   fn('texto', "texto", 12, -1, true, false, null, undefined)
//   fn(this)  fn(this.value)  fn(this.checked)  fn(this.files)  fn(this.id)
//   fn(this.dataset.clave)  fn(event)  fn(event.key)  fn(otraFn('x'))
//   varias separadas por ;        event.preventDefault()   event.stopPropagation()
//   if (event.key === 'Enter') fn()      if (event.target === this) { a(); b() }
//   if (fn()) otra()              return fn(…)   return false   (false cancela)
// "fn" solo puede ser una función de la app: las del navegador (fetch, open,
// eval, alert…) no se pueden llamar. Nada de asignar, leer variables ni
// recorrer objetos. Lo que no cumple, no corre y avisa con un error.
//
// Cómo se atiende: un escuchador en document, en la fase de captura (antes
// de que el evento llegue al botón), le pone al elemento (y a sus padres con
// data-on…) un escuchador normal la primera vez. Así el orden con los demás
// escuchadores, stopPropagation y "return false" funcionan como con onclick.

const MANEJADOR_EVENTOS = ['click', 'input', 'change', 'keydown', 'blur', 'mouseover', 'mouseout', 'toggle'];
const _PROPIEDADES_THIS = new Set(['value', 'checked', 'files', 'id', 'dataset']);
const _PROPIEDADES_EVENT = new Set(['key', 'target']);
const _METODOS_EVENT = new Set(['preventDefault', 'stopPropagation']);

/** Parte el texto en piezas: nombres, números, textos y signos. */
function _piezasManejador(texto) {
  const piezas = [];
  let i = 0;
  const error = msg => new Error(`Manejador no válido (${msg}): ${texto}`);
  while (i < texto.length) {
    const c = texto[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < texto.length && /[\w$]/.test(texto[j])) j++;
      piezas.push({ tipo: 'nombre', v: texto.slice(i, j) });
      i = j; continue;
    }
    if (/[0-9]/.test(c)) {
      const m = /^\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/.exec(texto.slice(i));
      piezas.push({ tipo: 'numero', v: Number(m[0]) });
      i += m[0].length; continue;
    }
    if (c === '"' || c === "'") {
      let j = i + 1, v = '';
      for (;;) {
        if (j >= texto.length) throw error('texto sin cerrar');
        const d = texto[j];
        if (d === c) break;
        if (d !== '\\') { v += d; j++; continue; }
        const e = texto[j + 1];
        const simples = { n: '\n', r: '\r', t: '\t', b: '\b', f: '\f', v: '\v', 0: '\0' };
        if (e in simples) { v += simples[e]; j += 2; }
        else if (e === 'x' && /^[0-9a-fA-F]{2}$/.test(texto.substr(j + 2, 2))) { v += String.fromCharCode(parseInt(texto.substr(j + 2, 2), 16)); j += 4; }
        else if (e === 'u' && texto[j + 2] === '{') {
          const fin = texto.indexOf('}', j + 3);
          const hex = texto.slice(j + 3, fin);
          if (fin < 0 || !/^[0-9a-fA-F]{1,6}$/.test(hex)) throw error('escape \\u{} mal escrito');
          v += String.fromCodePoint(parseInt(hex, 16)); j = fin + 1;
        } else if (e === 'u' && /^[0-9a-fA-F]{4}$/.test(texto.substr(j + 2, 4))) { v += String.fromCharCode(parseInt(texto.substr(j + 2, 4), 16)); j += 6; }
        else if (e === '\n') { j += 2; }
        else if (e !== undefined && !/[0-9xu]/.test(e)) { v += e; j += 2; }
        else throw error('escape no válido');
      }
      piezas.push({ tipo: 'texto', v });
      i = j + 1; continue;
    }
    const signo = ['===', '!==', '(', ')', ',', ';', '.', '{', '}', '-'].find(s => texto.startsWith(s, i));
    if (!signo) throw error(`"${c}" no se permite`);
    piezas.push({ tipo: 'signo', v: signo });
    i += signo.length;
  }
  return piezas;
}

/** Lee un manejador y devuelve sus sentencias (sin ejecutar nada), o lanza
 *  un error si se sale de lo permitido. */
function _leerManejador(texto) {
  const p = _piezasManejador(texto);
  let i = 0;
  const error = msg => new Error(`Manejador no válido (${msg}): ${texto}`);
  const ver = () => p[i];
  const es = (tipo, v) => p[i] && p[i].tipo === tipo && (v === undefined || p[i].v === v);
  const tomar = (tipo, v) => {
    if (!es(tipo, v)) throw error(`se esperaba ${v || tipo}${p[i] ? ', hay ' + p[i].v : ' y se acabó'}`);
    return p[i++].v;
  };

  function valor() {
    if (es('signo', '-')) { i++; return { t: 'lit', v: -tomar('numero') }; }
    if (es('numero') || es('texto')) return { t: 'lit', v: p[i++].v };
    const nombre = tomar('nombre');
    const literales = { true: true, false: false, null: null, undefined };
    if (nombre in literales) return { t: 'lit', v: literales[nombre] };
    if (nombre === 'this') {
      const ruta = [];
      if (es('signo', '.')) {
        i++;
        const prop = tomar('nombre');
        if (!_PROPIEDADES_THIS.has(prop)) throw error(`this.${prop} no se permite`);
        ruta.push(prop);
        if (prop === 'dataset') { tomar('signo', '.'); ruta.push(tomar('nombre')); }
      }
      return { t: 'this', ruta };
    }
    if (nombre === 'event') {
      if (!es('signo', '.')) return { t: 'event', ruta: [] };
      i++;
      const prop = tomar('nombre');
      if (_METODOS_EVENT.has(prop)) { tomar('signo', '('); tomar('signo', ')'); return { t: 'metodoEvento', metodo: prop }; }
      if (!_PROPIEDADES_EVENT.has(prop)) throw error(`event.${prop} no se permite`);
      return { t: 'event', ruta: [prop] };
    }
    if (!es('signo', '(')) throw error(`"${nombre}" no es una llamada (no se pueden leer variables)`);
    i++;
    const args = [];
    if (!es('signo', ')')) {
      args.push(valor());
      while (es('signo', ',')) { i++; args.push(valor()); }
    }
    tomar('signo', ')');
    return { t: 'llamada', nombre, args };
  }

  function condicion() {
    const a = valor();
    if (es('signo', '===') || es('signo', '!==')) { const op = p[i++].v; return { t: 'comparar', op, a, b: valor() }; }
    return a;
  }

  function sentencia() {
    if (es('nombre', 'if')) {
      i++; tomar('signo', '('); const cond = condicion(); tomar('signo', ')');
      let cuerpo;
      if (es('signo', '{')) { i++; cuerpo = sentencias('}'); tomar('signo', '}'); }
      else cuerpo = [sentencia()];
      return { t: 'si', cond, cuerpo };
    }
    if (es('nombre', 'return')) { i++; return { t: 'devolver', valor: valor() }; }
    const v = valor();
    if (v.t !== 'llamada' && v.t !== 'metodoEvento') throw error('cada sentencia tiene que ser una llamada');
    return { t: 'hacer', valor: v };
  }

  function sentencias(cierre) {
    const lista = [];
    const alCierre = () => cierre !== undefined && es('signo', cierre);
    while (i < p.length && !alCierre()) {
      if (es('signo', ';')) { i++; continue; }
      lista.push(sentencia());
      if (i < p.length && !es('signo', ';') && !alCierre()) throw error(`sobra "${ver().v}"`);
    }
    return lista;
  }

  const lista = sentencias(undefined);
  if (i < p.length) throw error(`sobra "${ver().v}"`);
  return lista;
}

const _esFuncionNativa = f => /\{\s*\[native code\]\s*\}\s*$/.test(Function.prototype.toString.call(f));

// Los nombres que ya tiene el navegador cuando carga este archivo (el
// primero de la app): fetch, open, eval, alert, setTimeout… Ninguno se puede
// llamar desde un data-on…, aunque la app lo reemplace después (como hace
// con fetch y alert). Las funciones de este mismo archivo ya existen en ese
// momento (las declaraciones se crean antes de correr el archivo): no son
// del navegador y se dejan por fuera.
const _NOMBRES_DEL_NAVEGADOR = (() => {
  const nombres = new Set();
  for (let o = window; o; o = Object.getPrototypeOf(o)) {
    for (const n of Object.getOwnPropertyNames(o)) {
      const d = Object.getOwnPropertyDescriptor(o, n);
      if (d && typeof d.value === 'function' && !_esFuncionNativa(d.value)) continue;
      nombres.add(n);
    }
  }
  return nombres;
})();

/** Una función que se puede llamar desde un data-on…: de la app, no del navegador. */
function _funcionDeLaApp(nombre) {
  const delNavegador = new Error(`"${nombre}" es del navegador: no se puede llamar desde un data-on…`);
  if (_NOMBRES_DEL_NAVEGADOR.has(nombre)) throw delNavegador;
  const f = window[nombre];
  if (typeof f !== 'function') throw new Error(`"${nombre}" no es una función de la app`);
  if (_esFuncionNativa(f)) throw delNavegador;
  return f;
}

function _valorManejador(n, el, ev) {
  switch (n.t) {
    case 'lit': return n.v;
    case 'this': return n.ruta.reduce((o, prop) => (o == null ? o : o[prop]), el);
    case 'event': return n.ruta.reduce((o, prop) => (o == null ? o : o[prop]), ev);
    case 'metodoEvento': ev[n.metodo](); return undefined;
    case 'comparar': {
      const a = _valorManejador(n.a, el, ev), b = _valorManejador(n.b, el, ev);
      return n.op === '===' ? a === b : a !== b;
    }
    case 'llamada': {
      const f = _funcionDeLaApp(n.nombre);
      return f(...n.args.map(a => _valorManejador(a, el, ev)));
    }
  }
  throw new Error('Manejador: pieza desconocida ' + n.t);
}

function _correrSentencias(lista, el, ev) {
  for (const s of lista) {
    if (s.t === 'devolver') return { devolvio: true, valor: _valorManejador(s.valor, el, ev) };
    if (s.t === 'si') {
      if (_valorManejador(s.cond, el, ev)) {
        const r = _correrSentencias(s.cuerpo, el, ev);
        if (r.devolvio) return r;
      }
      continue;
    }
    _valorManejador(s.valor, el, ev);
  }
  return { devolvio: false };
}

const _manejadoresLeidos = new Map();
/** Corre el texto de un data-on… sobre el elemento; devuelve lo que diga su return. */
function correrManejador(texto, el, ev) {
  let lista = _manejadoresLeidos.get(texto);
  if (!lista) {
    lista = _leerManejador(texto);
    if (_manejadoresLeidos.size > 3000) _manejadoresLeidos.clear();
    _manejadoresLeidos.set(texto, lista);
  }
  return _correrSentencias(lista, el, ev).valor;
}

function _atenderManejador(ev) {
  const el = ev.currentTarget;
  const texto = el.getAttribute('data-on' + ev.type);
  if (texto === null) return; // se le quitó el manejador después
  if (correrManejador(texto, el, ev) === false) ev.preventDefault();
}

const _elementosConManejador = new WeakMap(); // elemento → tipos de evento ya atendidos
MANEJADOR_EVENTOS.forEach(tipo => {
  document.addEventListener(tipo, ev => {
    for (const el of ev.composedPath()) {
      if (!(el instanceof Element) || !el.hasAttribute('data-on' + tipo)) continue;
      let tipos = _elementosConManejador.get(el);
      if (!tipos) _elementosConManejador.set(el, tipos = new Set());
      if (tipos.has(tipo)) continue;
      tipos.add(tipo);
      el.addEventListener(tipo, _atenderManejador);
    }
  }, true);
});

/* ── Ayudas para los manejadores ──
   Lo que antes se escribía como código suelto en el HTML (cambiar un
   estilo, poner un valor, quitar una fila…) ahora es una llamada a una de
   estas funciones. */
function _fondo(el, valor) { el.style.background = valor; }
function _aMayusculas(el) { el.value = el.value.toUpperCase(); }
function _marcarDato(el, clave, valor) { el.dataset[clave] = valor; }
function _quitarClase(el, clase) { el.classList.remove(clase); }
function _quitarCercano(el, selector) { el.closest(selector).remove(); }
function _quitarDentro(el, selector) { el.querySelector(selector)?.remove(); }
/** Quita la fila de la tabla y la de su observación, que va justo debajo. */
function _quitarFilaYSiguiente(el) {
  const fila = el.closest('tr');
  fila.nextElementSibling?.remove();
  fila.remove();
}
function _quitarElemento(id) { document.getElementById(id).remove(); }
function _mostrarElemento(id, display) { document.getElementById(id).style.display = display; }
/** Muestra el elemento id si el campo vale "valor"; si no, lo esconde. */
function _mostrarSiValor(el, id, valor) { document.getElementById(id).style.display = el.value === valor ? '' : 'none'; }
function _ponerValor(id, valor) { document.getElementById(id).value = valor; }
function _valorDe(id) { return document.getElementById(id).value; }
function _clicEn(id) { document.getElementById(id).click(); }
function _marcarTodos(selector, marcado) { document.querySelectorAll(selector).forEach(c => { c.checked = marcado; }); }
/** Un enlace con href="#" no lleva a ninguna parte: no se sigue. */
function _enlaceConDestino(el) { return el.getAttribute('href') !== '#'; }
