// Autocompletado de repuestos e insumos en la orden.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   AUTOCOMPLETADO DE REPUESTOS/INSUMOS EN LA ORDEN
   Al escribir el código o el nombre en una fila de
   repuesto/insumo, busca si ya existe en el inventario
   de la sede activa y, si lo encuentra, autocompleta el
   resto de la fila (código, nombre, valor unidad). Si no
   lo encuentra, solo avisa — nunca bloquea ni borra lo
   que el usuario ya escribió.
══════════════════════════════════════════════ */
/** Trae el stock de inventario de la sede activa, con el caché corto de
 *  pantalla, para no volver a pedirlo cada vez que el usuario escribe en
 *  otra fila. */
async function _obtenerStockSedeActual() {
  return (await _stockInventarioParaPantalla(operacionActual)) || [];
}

let _serviciosInventarioCache = null;
let _serviciosInventarioCacheSede = null;

/** Igual que _obtenerStockSedeActual(), pero para el catálogo de Servicios
 *  (sin stock ni lotes) — lo usa el autocompletado de código en la sección
 *  "Servicios Requeridos" de la orden de trabajo. */
async function _obtenerServiciosSedeActual() {
  if (_serviciosInventarioCache && _serviciosInventarioCacheSede === operacionActual) return _serviciosInventarioCache;
  const servicios = await obtenerServiciosInventarioDirecto(operacionActual);
  _serviciosInventarioCache = servicios || [];
  _serviciosInventarioCacheSede = operacionActual;
  return _serviciosInventarioCache;
}

/** Handler del input de código/nombre de una fila de repuesto/insumo.
 *  campo: 'codigo' o 'nombre' — cuál de los dos escribió el usuario. */
/** Suma cuánta cantidad de un código YA está escrita en OTRAS filas de
 *  repuestos/insumos de la MISMA orden que se está llenando (sin guardar
 *  todavía) — para que la segunda fila del mismo código no vea el lote
 *  como "libre" cuando en realidad la primera fila ya lo está usando. */
/** Recorre TODAS las filas de repuestos/insumos (de la orden nueva y del
 *  editor) que tengan un código escrito, agrupadas por código, y les
 *  reparte los lotes de arriba hacia abajo — la primera fila de un código
 *  se lleva el lote más antiguo, la segunda toma lo que sobre de ese lote
 *  o pasa al siguiente, y así sucesivamente. Se llama cada vez que algo
 *  cambia (código, cantidad, o se borra una fila), sin importar el orden
 *  en que se haya editado. */
async function recalcularTodosLosFIFO() {
  let stock;
  try {
    stock = await _obtenerStockSedeActual();
  } catch (e) {
    autocalcularCierre(); // aunque no haya inventario configurado, el Costo Total del cierre debe reflejar lo que ya se escribió a mano
    return;
  }

  const porCodigo = new Map();
  ['tbody_repuestos', 'tbody_insumos', 'e_tbody_repuestos', 'e_tbody_insumos'].forEach(tbodyId => {
    const tbody = document.getElementById(tbodyId);
    if (!tbody) return;
    Array.from(tbody.querySelectorAll('tr')).forEach(tr => {
      const inputs = tr.querySelectorAll('input');
      const codigo = (inputs[0]?.value || '').trim().toUpperCase();
      if (!codigo) return;
      if (!porCodigo.has(codigo)) porCodigo.set(codigo, []);
      porCodigo.get(codigo).push(tr);
    });
  });

  porCodigo.forEach((filas, codigoBuscado) => {
    const producto = stock.find(p => (p.codigo || '').toUpperCase() === codigoBuscado);
    const hintsSinExistir = !producto;
    // Copia local de los lotes, para irlos "consumiendo" en esta simulación
    // sin tocar el caché real del inventario.
    const lotes = producto && producto.lotes ? producto.lotes.map(l => ({ ...l })) : [];
    let indiceLote = 0;

    filas.forEach(tr => {
      const inputs = tr.querySelectorAll('input');
      const inCosto    = inputs[3];
      const inCantidad = inputs[2];
      const hint = tr.querySelector('.rep-ins-hint');
      const cantidad = parseFloat(inCantidad?.value) || 0;

      if (hintsSinExistir) {
        if (hint) { hint.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;vertical-align:-1px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> No existe en inventario — puedes escribirlo igual'; hint.style.display = 'block'; }
        delete tr.dataset.fifoRestante;
        return;
      }

      while (indiceLote < lotes.length && lotes[indiceLote].restante <= 0.0001) indiceLote++;

      if (indiceLote >= lotes.length) {
        tr.dataset.fifoRestante = '0';
        tr.dataset.fifoFecha = '';
        if (hint) {
          if (cantidad > 0) { hint.innerHTML = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;vertical-align:-1px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> No queda inventario disponible para este código.'; hint.style.display = 'block'; }
          else hint.style.display = 'none';
        }
        return;
      }

      const lote = lotes[indiceLote];
      if (inCosto) inCosto.value = lote.precio;
      tr.dataset.fifoRestante = Math.round(lote.restante * 100) / 100;
      tr.dataset.fifoFecha    = lote.fecha;

      if (cantidad > lote.restante) {
        if (hint) {
          hint.innerHTML = `<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;vertical-align:-1px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> Solo hay ${Math.round(lote.restante * 100) / 100} disponibles a este precio (lote del ${esc(lote.fecha || '—')}). Agrega otra fila con el mismo código para tomar el siguiente lote.`;
          hint.style.display = 'block';
        }
        lote.restante = 0; // esta fila se lleva todo lo que quedaba de este lote
      } else {
        if (hint && hint.style.display !== 'none') hint.style.display = 'none';
        lote.restante -= cantidad;
      }
    });
  });
  autocalcularCierre(); // el Costo Total del cierre depende de estos mismos costos unitarios (no-op si el modal no está abierto)
}

async function buscarProductoEnInventario(inputEl, campo) {
  const tr = inputEl.closest('tr');
  if (!tr) return;
  const valor = inputEl.value.trim();
  const hint  = tr.querySelector('.rep-ins-hint');
  if (!valor) { if (hint) hint.style.display = 'none'; return; }

  let stock;
  try {
    stock = await _obtenerStockSedeActual();
  } catch (e) {
    return; // Sin inventario configurado para esta sede — no interrumpe al usuario con esto
  }

  const buscado  = valor.toLowerCase();
  const producto = stock.find(p =>
    (campo === 'codigo' && (p.codigo || '').toLowerCase() === buscado) ||
    (campo === 'nombre' && (p.nombre || '').toLowerCase() === buscado)
  );

  const inputs   = tr.querySelectorAll('input');
  const inCodigo = inputs[0], inNombre = inputs[1];

  if (producto) {
    if (inCodigo) inCodigo.value = producto.codigo;
    if (inNombre) inNombre.value = producto.nombre;
    if (hint) hint.style.display = 'none';
  } else if (hint) {
    hint.innerHTML  = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;vertical-align:-1px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> No existe en inventario — puedes escribirlo igual';
    hint.style.display = 'block';
    delete tr.dataset.fifoRestante;
  }
  // El precio, el lote y los avisos de disponibilidad se resuelven todos
  // juntos aquí — así cualquier otra fila del mismo código (llenada antes
  // o después) también queda al día, sin importar el orden de edición.
  await recalcularTodosLosFIFO();
}

/** Igual que buscarProductoEnInventario(), pero para el catálogo de
 *  Servicios (sin stock ni lotes): al escribir el código o el nombre y
 *  salir del campo, autocompleta el otro y — si el campo de costo está
 *  vacío — el precio de referencia del servicio, si lo tiene. */
async function buscarServicioEnInventario(inputEl, campo) {
  const tr = inputEl.closest('tr');
  if (!tr) return;
  const valor = inputEl.value.trim();
  const hint  = tr.querySelector('.rep-ins-hint');
  if (!valor) { if (hint) hint.style.display = 'none'; return; }

  let servicios;
  try {
    servicios = await _obtenerServiciosSedeActual();
  } catch (e) {
    return; // Sin inventario configurado para esta sede — no interrumpe al usuario con esto
  }

  const buscado  = valor.toLowerCase();
  const servicio = servicios.find(s =>
    (campo === 'codigo' && (s.codigo || '').toLowerCase() === buscado) ||
    (campo === 'nombre' && (s.nombre || '').toLowerCase() === buscado)
  );

  const inputs      = tr.querySelectorAll('input');
  const inCodigo    = inputs[0], inNombre = inputs[1], inCosto = inputs[3];

  if (servicio) {
    if (inCodigo) inCodigo.value = servicio.codigo;
    if (inNombre) inNombre.value = servicio.nombre;
    if (inCosto && !inCosto.value && servicio.precioUnitario) inCosto.value = servicio.precioUnitario;
    if (hint) hint.style.display = 'none';
  } else if (hint) {
    hint.innerHTML  = '<svg class="nav-icon" viewBox="0 0 24 24" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="width:12px;height:12px;vertical-align:-1px"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"></path><line x1="12" y1="9" x2="12" y2="13"></line><line x1="12" y1="17" x2="12.01" y2="17"></line></svg> No existe en el catálogo de servicios — puedes escribirlo igual';
    hint.style.display = 'block';
  }
  autocalcularCierre(); // el precio autocompletado (o no) puede haber cambiado el Costo Total del cierre
}

/** Cada vez que se cambia la cantidad de una fila, se recalcula TODO el
 *  reparto de lotes — no solo esta fila — porque cambiar una cantidad
 *  puede liberar o quitarle disponibilidad a las demás filas del mismo
 *  código. */
function validarCantidadFIFO(inputEl) {
  recalcularTodosLosFIFO();
}

/** Al cerrar una orden de trabajo, descuenta automáticamente del inventario
 *  cada repuesto/insumo de la orden que tenga match en el inventario de la
 *  sede activa (por código exacto, o si no hay código, por nombre exacto).
 *  Registra una SALIDA usando el mismo mecanismo que ya existe para salidas
 *  manuales (no se toca la estructura del sheet de inventario) — solo que
 *  en el campo "Responsable" (columna "Quién saca") queda el número de la
 *  orden en vez de un nombre de persona.
 *  Los ítems sin match (aún no existen en inventario) NO se inventan ni se
 *  descuentan — quedan reportados para que el usuario los revise. */
async function descontarInventarioPorCierreOrden(o) {
  const items = [
    ...(Array.isArray(o.repuestos) ? o.repuestos : []),
    ...(Array.isArray(o.insumos)   ? o.insumos   : []),
  ].filter(it => (it.nombre || it.codigo) && Number(it.cantidad) > 0);

  const resultado = { descontados: [], noEncontrados: [], errores: [] };
  if (!items.length) return resultado;

  let stock;
  try {
    stock = await obtenerStockInventarioDirecto(operacionActual);
  } catch (e) {
    // No se pudo ni consultar el inventario (sede sin hoja configurada, etc.)
    // — no bloquea el cierre de la orden, solo se reporta.
    items.forEach(it => resultado.noEncontrados.push(`${it.nombre||it.codigo} (no se pudo consultar el inventario: ${e.message})`));
    return resultado;
  }

  const porCodigo = new Map();
  const porNombre = new Map();
  (stock || []).forEach(p => {
    if (p.codigo) porCodigo.set(String(p.codigo).trim().toLowerCase(), p);
    if (p.nombre) porNombre.set(String(p.nombre).trim().toLowerCase(), p);
  });

  const fecha = _isoLocal(new Date());

  for (const it of items) {
    const codigoBuscado = (it.codigo || '').trim().toLowerCase();
    const nombreBuscado = (it.nombre || '').trim().toLowerCase();
    const producto = (codigoBuscado && porCodigo.get(codigoBuscado))
                   || (nombreBuscado && porNombre.get(nombreBuscado))
                   || null;

    if (!producto) {
      resultado.noEncontrados.push(it.nombre || it.codigo);
      continue;
    }

    try {
      await registrarMovimientoInventarioDirecto(operacionActual, {
        codigo: producto.codigo,
        fecha,
        tipo: 'SALIDA',
        cantidad: it.cantidad,
        responsable: o.NumeroOrden,
        equipo: o.Equipo || '',
        observaciones: 'Salida automática por cierre de orden de trabajo',
      });
      resultado.descontados.push(`${producto.nombre} (${it.cantidad})`);
    } catch (e) {
      resultado.errores.push(`${producto.nombre}: ${e.message}`);
    }
  }

  return resultado;
}
