// Botiquines: los insumos que tiene cada uno.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   BOTIQUINES (Hoja de Vida → Otros equipos)
   La ficha de un botiquín lleva la lista de lo que tiene adentro: insumo,
   cantidad y, si aplica, cuándo vence. Se escribe en la misma tabla y se
   guarda con el botón de la ficha. Una fila por insumo en la hoja.
══════════════════════════════════════════════ */

/** Los insumos de un botiquín, o null si no se pudieron leer: así no se
 *  muestra la lista vacía y nadie la guarda en blanco sin querer. */
async function _leerInsumosBotiquin(equipo) {
  try {
    await asegurarHoja(SH.insumosBotiquines, INSUMOS_BOTIQUINES_COLS);
    return (await leerHojaGenerica(SH.insumosBotiquines)).filter(f => f.Equipo === equipo)
      .sort((a, b) => Number(a['#']) - Number(b['#']))
      .map(f => ({ Insumo: String(f.Insumo || ''), Cantidad: String(f.Cantidad || ''), Vence: _venceDeTexto(f.Vence).vence }));
  } catch (e) { _reportarError('insumos del botiquín', e); return null; }
}

function _insumoVencido(i) { return !!i.Vence && _estadoPorFecha(_limiteDeVence(i.Vence)).estado === 'vencida'; }

function _htmlFilaInsumo(i = {}) {
  return html`<tr>
    <td><input type="text" data-campo="Insumo" maxlength="120" value="${i.Insumo || ''}" placeholder="Ej: Gasa estéril" aria-label="Insumo"></td>
    <td><input type="text" data-campo="Cantidad" maxlength="30" value="${i.Cantidad || ''}" placeholder="Ej: 10" aria-label="Cantidad"></td>
    <td><input type="text" data-campo="Vence" maxlength="30" value="${_textoVence(i.Vence)}" placeholder="Opcional" aria-label="Vence"${_insumoVencido(i) ? html.crudo(' class="insumo-vencido"') : ''}></td>
    <td><button type="button" class="btn-del-row" title="Quitar este insumo" aria-label="Quitar este insumo" data-onclick="_quitarCercano(this, 'tr')">✕</button></td>
  </tr>`;
}

/** La lista en la ficha, si el equipo es un botiquín. */
async function _renderInsumosBotiquin(equipo, fijo) {
  if (!fijo || !fijo.botiquin) return;
  document.getElementById('hvdInsumos').innerHTML = '<div class="texto-tenue">Cargando insumos…</div>';
  const insumos = await _leerInsumosBotiquin(equipo);
  if (hvdEquipoActual === equipo) _pintarInsumosBotiquin(insumos);
}

/** Pinta la lista: para escribir (administrador) o solo para ver. */
function _pintarInsumosBotiquin(insumos) {
  const cont = document.getElementById('hvdInsumos');
  if (!cont) return;
  if (!insumos) { cont.innerHTML = '<div class="texto-error">No se pudieron leer los insumos. Vuelve a abrir esta ficha.</div>'; return; }
  const vencidos = insumos.filter(_insumoVencido).length, admin = esAdmin();
  const cuenta = insumos.length === 1 ? '1 insumo' : `${insumos.length} insumos`;
  const encabezado = html`<thead><tr><th>Insumo</th><th style="width:22%">Cantidad</th><th style="width:28%">Vence</th>${admin ? html`<th style="width:44px"><span class="solo-lector">Quitar</span></th>` : ''}</tr></thead>`;
  const tabla = admin
    ? html`<table class="dyn-table tabla-insumos tabla-simple">${encabezado}<tbody id="hvdInsumosFilas">${insumos.map(_htmlFilaInsumo)}</tbody></table>
        <button type="button" class="btn-add-row" data-onclick="agregarInsumoBotiquin()" style="margin-top:10px">+ Agregar insumo</button>
        <div class="hvd-nota">En "Vence" va el mes y el año, por ejemplo marzo 2027. Al terminar, toca "Guardar cambios".</div>`
    : insumos.length
      ? html`<table class="dyn-table tabla-insumos tabla-simple">${encabezado}<tbody>${insumos.map(i => html`<tr><td>${i.Insumo}</td><td>${i.Cantidad || '—'}</td><td${_insumoVencido(i) ? html.crudo(' class="insumo-vencido"') : ''}>${_textoVence(i.Vence) || '—'}</td></tr>`)}</tbody></table>`
      : html.crudo(_estadoVacio({ icono: 'caja', titulo: 'Este botiquín todavía no tiene insumos', compacto: true }));
  cont.dataset.guardados = JSON.stringify(insumos);
  cont.innerHTML = String(html`<div class="hvd-recargas hvd-insumos">
      <div class="hvd-recargas-cab"><span>INSUMOS DEL BOTIQUÍN</span>
        <span>${vencidos ? html`<span class="hvd-recarga vencida">${vencidos === 1 ? '1 vencido' : `${vencidos} vencidos`}</span> ` : ''}<span class="hvd-recarga">${cuenta}</span></span></div>
      <div style="padding:14px 16px">${tabla}</div>
    </div>`);
}

function agregarInsumoBotiquin() {
  const filas = document.getElementById('hvdInsumosFilas');
  filas.insertAdjacentHTML('beforeend', String(_htmlFilaInsumo()));
  filas.lastElementChild.querySelector('input').focus();
}

/** Lo escrito en la tabla (sin las filas vacías), o null si no está en
 *  pantalla. Lanza el aviso si a una fila le falta el nombre o la fecha no se
 *  entiende. */
function _leerInsumosDePantalla() {
  const filas = document.getElementById('hvdInsumosFilas');
  if (!filas) return null;
  const insumos = [];
  filas.querySelectorAll('tr').forEach(tr => {
    const [Insumo, Cantidad, textoVence] = ['Insumo', 'Cantidad', 'Vence'].map(c => tr.querySelector(`[data-campo="${c}"]`).value.trim());
    if (!Insumo && !Cantidad && !textoVence) return;
    if (!Insumo) throw new Error('Hay un renglón sin el nombre del insumo.');
    const Vence = _venceDeTexto(textoVence).vence;
    if (textoVence && !/^\d/.test(Vence)) throw new Error(`En "Vence" de ${Insumo} escribe el mes y el año, por ejemplo marzo 2027.`);
    insumos.push({ Insumo, Cantidad, Vence });
  });
  return insumos;
}

/** Cambia la lista del botiquín en la hoja. Primero agrega la nueva y
 *  después borra la anterior: si algo falla en medio, no se pierde nada (y al
 *  guardar otra vez se arregla). Si no cambió, no escribe. */
async function _guardarInsumosBotiquin(equipo, insumos) {
  const cont = document.getElementById('hvdInsumos');
  if (hvdEquipoActual === equipo && cont && cont.dataset.guardados === JSON.stringify(insumos)) return;
  const cols = await asegurarHoja(SH.insumosBotiquines, INSUMOS_BOTIQUINES_COLS);
  const anteriores = await _filasDondeColumnaEs(SH.insumosBotiquines, 'Equipo', equipo);
  const firma = { ActualizadoPor: currentUser?.name || currentUser?.email || 'Sistema', FechaActualizacion: new Date().toISOString() };
  if (insumos.length) await appendHoja(SH.insumosBotiquines, insumos.map((i, n) => _filaSegunEncabezados(cols, { Equipo: equipo, '#': n + 1, ...i, ...firma })));
  await _borrarFilasHoja(SH.insumosBotiquines, anteriores);
  _invalidarCacheHoja(SH.insumosBotiquines);
  if (hvdEquipoActual === equipo) _pintarInsumosBotiquin(insumos);
}
