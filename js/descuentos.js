// Descuentos pendientes (solo admin).
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   DESCUENTOS PENDIENTES (solo admin)
   Mientras el proxy no dejaba a los operarios tomar el candado del
   inventario, las órdenes que ellos cerraban quedaban cerradas pero sin
   descontar sus repuestos e insumos. Aquí se comparan las órdenes cerradas
   con las salidas que tienen registradas (columna "Quién saca" = número de
   la orden) y se listan las diferencias para registrarlas.
══════════════════════════════════════════════ */
let _invDescuentosPendientes = [];

async function invRevisarDescuentosPendientes() {
  if (!esAdmin()) { alert('Solo un administrador puede revisar los descuentos pendientes.'); return; }
  const cont = document.getElementById('invdp_resultado');
  const inputDesde = document.getElementById('invdp_desde');
  if (!inputDesde.value) {
    const d = new Date(); d.setDate(d.getDate() - 60); inputDesde.value = _isoLocal(d);
  }
  if (inventarioOperacionActual !== operacionActual) {
    cont.innerHTML = '<div style="color:var(--text3);font-size:13px">Abre el inventario de la sede en la que estás (las órdenes que se revisan son las de esa sede).</div>';
    return;
  }
  cont.innerHTML = '<div style="color:var(--text3);font-size:13px">Revisando…</div>';
  try {
    _invDescuentosPendientes = await _calcularDescuentosPendientes(inputDesde.value);
  } catch (e) {
    cont.innerHTML = `<div style="color:var(--danger);font-size:13px">No se pudo revisar: ${esc(e.message)}</div>`;
    return;
  }
  if (!_invDescuentosPendientes.length) {
    cont.innerHTML = '<div style="color:var(--estado-ok-tx);font-size:13px;font-weight:600">Todo cuadra: las órdenes cerradas desde esa fecha ya tienen sus salidas registradas.</div>';
    return;
  }
  cont.innerHTML = `<table class="tabla-datos" style="width:100%;border-collapse:collapse;font-size:13px">
      <thead><tr style="background:var(--surface2)">
        <th style="padding:7px 8px;text-align:center"><input type="checkbox" checked onchange="document.querySelectorAll('.invdp-check').forEach(c => c.checked = this.checked)" aria-label="Marcar todas"></th>
        <th style="padding:7px 8px;text-align:left">Orden</th><th style="padding:7px 8px;text-align:left">Cerrada</th>
        <th style="padding:7px 8px;text-align:left">Producto</th><th style="padding:7px 8px;text-align:right">Falta descontar</th>
      </tr></thead><tbody>
      ${_invDescuentosPendientes.map((p, i) => `<tr style="border-bottom:1px solid var(--border)">
        <td style="padding:6px 8px;text-align:center"><input type="checkbox" class="invdp-check" data-i="${i}" checked aria-label="Descontar"></td>
        <td style="padding:6px 8px;font-weight:600">${esc(p.numeroOrden)}<div style="font-weight:400;color:var(--text3);font-size:12px">${esc(p.equipo || '')}</div></td>
        <td style="padding:6px 8px">${esc(fmtFecha(p.fechaCierre))}<div style="color:var(--text3);font-size:12px">${esc(p.cerradaPor || '')}</div></td>
        <td style="padding:6px 8px">${esc(p.codigo)} — ${esc(p.nombre)}</td>
        <td style="padding:6px 8px;text-align:right;font-weight:700">${esc(String(p.faltante))}</td>
      </tr>`).join('')}
      </tbody></table>
    <button class="btn btn-primary" style="margin-top:12px" onclick="invRegistrarDescuentosPendientes()">Registrar las salidas marcadas</button>
    <div id="invdp_msg" style="margin-top:8px;font-size:13px"></div>`;
}

/** Lo que cada orden cerrada (desde la fecha dada) debió descontar, menos
 *  lo que ya tiene como salida. Se empareja igual que al cerrar: por código
 *  y, si no hay código, por nombre exacto. */
async function _calcularDescuentosPendientes(desdeIso) {
  const spreadsheetId = _invSpreadsheetId(operacionActual);
  const [stock, movimientos] = await Promise.all([
    obtenerStockInventarioDirecto(operacionActual),
    _invGetPestana(spreadsheetId, 'Movimientos!A2:M100000'),
  ]);
  const porCodigo = new Map(), porNombre = new Map();
  stock.forEach(p => {
    porCodigo.set(String(p.codigo).trim().toLowerCase(), p);
    porNombre.set(String(p.nombre).trim().toLowerCase(), p);
  });
  // Salidas ya registradas por orden: "Quién saca" (columna G) = número de orden.
  // Las devoluciones por bajar una cantidad en una orden ya cerrada restan.
  const yaSalio = new Map();
  movimientos.forEach(r => {
    const tipo = String(r[2] || '').trim().toUpperCase();
    const esDevolucion = tipo === 'INGRESO' && String(r[8] || '').trim() === INV_OBS_DEVOLUCION_EDICION;
    if (tipo !== 'SALIDA' && tipo !== 'AJUSTE_NEGATIVO' && !esDevolucion) return;
    const clave = String(r[6] || '').trim() + '|' + String(r[0] || '').trim().toUpperCase();
    const cantidad = parseFloat(r[3]) || 0;
    yaSalio.set(clave, (yaSalio.get(clave) || 0) + (esDevolucion ? -cantidad : cantidad));
  });
  const pendientes = [];
  allOrdenes
    .filter(o => ['Cerrada', 'Realizada'].includes(o.Estado) && o.NumeroOrden)
    .filter(o => {
      const d = o.FechaCierre ? _fechaLocalDesdeString(o.FechaCierre) : null;
      return d && !isNaN(d) && _isoLocal(d) >= desdeIso;
    })
    .forEach(o => {
      const debia = new Map(); // código → { producto, cantidad }
      [...(Array.isArray(o.repuestos) ? o.repuestos : []), ...(Array.isArray(o.insumos) ? o.insumos : [])]
        .filter(it => (it.nombre || it.codigo) && Number(it.cantidad) > 0)
        .forEach(it => {
          const p = (it.codigo && porCodigo.get(String(it.codigo).trim().toLowerCase()))
                 || (it.nombre && porNombre.get(String(it.nombre).trim().toLowerCase()));
          if (!p) return; // no existe en el inventario: tampoco se descontó al cerrar
          const k = String(p.codigo).trim().toUpperCase();
          const prev = debia.get(k) || { producto: p, cantidad: 0 };
          prev.cantidad += Number(it.cantidad);
          debia.set(k, prev);
        });
      debia.forEach(({ producto, cantidad }, codigo) => {
        const faltante = Math.round((cantidad - (yaSalio.get(o.NumeroOrden + '|' + codigo) || 0)) * 100) / 100;
        if (faltante > 0) pendientes.push({
          numeroOrden: o.NumeroOrden, equipo: o.Equipo || '', fechaCierre: o.FechaCierre || '',
          cerradaPor: o.EjecutadoPor || '', codigo: producto.codigo, nombre: producto.nombre, faltante,
        });
      });
    });
  return pendientes.sort((a, b) => String(a.fechaCierre).localeCompare(String(b.fechaCierre)));
}

async function invRegistrarDescuentosPendientes() {
  if (!esAdmin()) return;
  const marcados = [...document.querySelectorAll('.invdp-check:checked')].map(c => _invDescuentosPendientes[Number(c.dataset.i)]).filter(Boolean);
  if (!marcados.length) { alert('Marca al menos una salida.'); return; }
  if (!(await confirmarAccion({
    titulo: `¿Registrar ${marcados.length} ${marcados.length === 1 ? 'salida' : 'salidas'} del inventario?`,
    texto: 'Quedan registradas con la fecha de hoy.', aceptar: 'Registrar salidas' }))) return;
  const msg = document.getElementById('invdp_msg');
  const errores = [];
  let hechas = 0;
  for (const p of marcados) {
    msg.style.color = 'var(--text3)'; msg.textContent = `Registrando ${hechas + 1} de ${marcados.length}…`;
    try {
      await registrarMovimientoInventarioDirecto(operacionActual, {
        codigo: p.codigo, fecha: _isoLocal(new Date()), tipo: 'SALIDA', cantidad: p.faltante,
        responsable: p.numeroOrden, equipo: p.equipo,
        observaciones: 'Salida pendiente por cierre de orden de trabajo (registrada después)',
      });
      hechas++;
    } catch (e) {
      errores.push(`${p.numeroOrden} · ${p.nombre}: ${e.message}`);
    }
  }
  _invalidarStockPantalla();
  alert(`Se registraron ${hechas} salida(s).` + (errores.length ? `\n\nNo se pudieron registrar:\n${errores.join('\n')}` : ''));
  invRevisarDescuentosPendientes();
}

/** Arma un mensaje corto y legible con el resultado del descuento de inventario,
 *  para mostrarlo junto al aviso de "orden cerrada". Devuelve '' si no hay nada
 *  que reportar (por ejemplo, la orden no tenía repuestos/insumos). */
function _resumenDescuentoInventario(res) {
  if (!res) return '';
  const partes = [];
  if (res.descontados.length) partes.push(`Descontado del inventario: ${res.descontados.join(', ')}.`);
  if (res.noEncontrados.length) partes.push(`No están en el inventario (no se descontaron): ${res.noEncontrados.join(', ')}.`);
  if (res.errores.length) partes.push(`Error al descontar: ${res.errores.join(', ')}.`);
  return partes.join('\n');
}

/** Suma la cantidad pedida por producto (repuestos + insumos juntos),
 *  emparejando igual que el descuento: por código exacto o, si no hay, por
 *  nombre exacto. Devuelve un Map(códigoReal → { producto, cantidad }). Los
 *  ítems que no existen en el inventario se acumulan aparte, por su nombre,
 *  en `sinInv` (no se pueden ajustar). */
function _materialesAgrupadosPorProducto(materiales, porCodigo, porNombre, sinInv) {
  const mapa = new Map();
  [...(materiales?.repuestos || []), ...(materiales?.insumos || [])]
    .filter(it => it.nombre || it.codigo)
    .forEach(it => {
      const cant = Number(it.cantidad) || 0;
      if (cant <= 0) return;
      const prod = (it.codigo && porCodigo.get(String(it.codigo).trim().toLowerCase()))
                || (it.nombre && porNombre.get(String(it.nombre).trim().toLowerCase()));
      if (!prod) {
        const clave = String(it.nombre || it.codigo).trim().toLowerCase();
        sinInv.set(clave, { nombre: it.nombre || it.codigo, cantidad: (sinInv.get(clave)?.cantidad || 0) + cant });
        return;
      }
      const k = String(prod.codigo).trim().toUpperCase();
      mapa.set(k, { producto: prod, cantidad: (mapa.get(k)?.cantidad || 0) + cant });
    });
  return mapa;
}

// Observación de la devolución al inventario cuando se baja una cantidad en
// una orden ya cerrada. "Descuentos pendientes" la resta de lo que ya salió
// por esa orden, para no dar por descontado algo que se devolvió.
const INV_OBS_DEVOLUCION_EDICION = 'Ajuste: devolución por editar una orden ya cerrada';

/** Al editar los repuestos/insumos de una orden que YA estaba cerrada (y que
 *  por tanto ya había descontado del inventario al cerrarse), ajusta solo la
 *  DIFERENCIA: descuenta lo que se agregó y devuelve lo que se quitó, por
 *  producto. Así el inventario siempre refleja lo que dice la orden, sin
 *  descontar dos veces ni quedarse corto. Devuelve un resumen; los ítems que
 *  no están en el inventario se reportan sin tocar nada. */
async function _ajustarInventarioPorEdicionOrden(o, materialesAntes) {
  const resultado = { descontados: [], devueltos: [], noEncontrados: [], errores: [] };
  let stock;
  try {
    stock = await obtenerStockInventarioDirecto(operacionActual);
  } catch (e) {
    return resultado; // sin inventario que consultar no se ajusta (igual que el descuento)
  }

  const porCodigo = new Map(), porNombre = new Map();
  (stock || []).forEach(p => {
    if (p.codigo) porCodigo.set(String(p.codigo).trim().toLowerCase(), p);
    if (p.nombre) porNombre.set(String(p.nombre).trim().toLowerCase(), p);
  });

  const sinInv = new Map();
  const antes  = _materialesAgrupadosPorProducto(materialesAntes, porCodigo, porNombre, sinInv);
  const ahora  = _materialesAgrupadosPorProducto({ repuestos: o.repuestos, insumos: o.insumos }, porCodigo, porNombre, sinInv);
  resultado.noEncontrados = [...sinInv.values()].map(x => x.nombre);

  const fecha = _isoLocal(new Date());
  for (const codigo of new Set([...antes.keys(), ...ahora.keys()])) {
    const prod  = (ahora.get(codigo) || antes.get(codigo)).producto;
    const delta = Math.round(((ahora.get(codigo)?.cantidad || 0) - (antes.get(codigo)?.cantidad || 0)) * 100) / 100;
    if (delta === 0) continue;
    const esSalida = delta > 0; // más repuestos usados → sale más; menos → se devuelve
    try {
      await registrarMovimientoInventarioDirecto(operacionActual, {
        codigo: prod.codigo,
        fecha,
        tipo: esSalida ? 'SALIDA' : 'INGRESO',
        cantidad: Math.abs(delta),
        responsable: o.NumeroOrden,
        equipo: o.Equipo || '',
        precioUnitario: esSalida ? undefined : _precioRecienteDeProducto(prod),
        observaciones: esSalida
          ? 'Ajuste: salida adicional por editar una orden ya cerrada'
          : INV_OBS_DEVOLUCION_EDICION,
      });
      (esSalida ? resultado.descontados : resultado.devueltos).push(`${prod.nombre} (${Math.abs(delta)})`);
    } catch (e) {
      resultado.errores.push(`${prod.nombre}: ${e.message}`);
    }
  }
  return resultado;
}

/** El precio del lote más reciente de un producto (para que una devolución
 *  entre al inventario con un costo realista). 0 si no se sabe. */
function _precioRecienteDeProducto(prod) {
  const lotes = (prod && prod.lotes) || [];
  if (!lotes.length) return 0;
  const ult = lotes.reduce((a, b) => (new Date(b.fecha) >= new Date(a.fecha) ? b : a));
  return Math.max(0, Number(ult.precio) || 0);
}

/** ¿Cambiaron los repuestos o insumos entre dos estados de la orden? Compara
 *  solo código, nombre y cantidad (lo que mueve inventario), no el costo. */
function _materialesCambiaron(a, b) {
  const norm = mats => JSON.stringify([...(mats?.repuestos || []), ...(mats?.insumos || [])]
    .map(it => [String(it.codigo || '').trim().toLowerCase(), String(it.nombre || '').trim().toLowerCase(), Number(it.cantidad) || 0])
    .filter(x => x[0] || x[1])
    .sort());
  return norm(a) !== norm(b);
}

/** Resumen legible del ajuste de inventario al editar una orden cerrada. */
function _resumenAjusteEdicionInventario(res) {
  if (!res) return '';
  const partes = [];
  if (res.descontados.length) partes.push(`Se descontó lo agregado: ${res.descontados.join(', ')}.`);
  if (res.devueltos.length) partes.push(`Se devolvió al inventario lo quitado: ${res.devueltos.join(', ')}.`);
  if (res.noEncontrados.length) partes.push(`No están en el inventario (no se ajustaron): ${res.noEncontrados.join(', ')}.`);
  if (res.errores.length) partes.push(`No se pudo ajustar: ${res.errores.join(', ')}.`);
  return partes.join('\n');
}
