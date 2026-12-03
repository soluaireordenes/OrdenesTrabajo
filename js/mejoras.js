// Ideas y mejoras: lo que el equipo propone para el sistema.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   IDEAS Y MEJORAS

   Cualquiera del equipo deja una idea (qué le gustaría que hiciera el
   sistema, en qué parte y, si quiere, una captura). Quedan en la pestaña
   "Mejoras" de la hoja de la sede, todas a la vista (así no se repiten), con
   su estado y la respuesta de un administrador.

   El proxy solo deja AGREGAR filas en "Mejoras" a quien no es admin: nadie
   cambia ni borra la idea de otro. El estado y la respuesta los pone un
   admin. Lo que se puede hacer desde Configuración (un formato de lectura)
   lo hace el equipo ahí; lo demás llega ordenado para desarrollarlo.
══════════════════════════════════════════════ */
const MEJORAS_HOJA = 'Mejoras';
const MEJORAS_COLS = ['Codigo', 'Fecha', 'Por', 'Rol', 'Seccion', 'Titulo', 'Descripcion', 'FotoId', 'Estado', 'Respuesta', 'RespondidoPor', 'FechaRespuesta'];
const MEJORAS_ESTADOS = ['Nueva', 'En revisión', 'Aprobada', 'En desarrollo', 'Hecha', 'Descartada'];
const MEJORAS_SECCIONES = ['Órdenes de trabajo', 'Reportes', 'Variables', 'Inventario', 'Plan de mantenimiento', 'Novedades',
  'Histórico y Hoja de Vida', 'Configuración', 'Otra'];

var _mejorasPorSede = {}; // sede → filas
let _mejorasFiltro = 'todas';
let _mejoraFoto = null; // la captura elegida, antes de enviar

function _mejorasDe(sede) { return _mejorasPorSede[sede] || []; }
function _mejorasNuevas(sede) { return _mejorasDe(sede).filter(m => m.Estado === 'Nueva').length; }

function _mejoraLimpia(f) {
  const t = (v, n) => String(v ?? '').slice(0, n);
  return { Codigo: t(f.Codigo, 40), Fecha: t(f.Fecha, 40), Por: t(f.Por, 80), Rol: t(f.Rol, 20), Seccion: t(f.Seccion, 60), Titulo: t(f.Titulo, 120),
    Descripcion: t(f.Descripcion, 1500), FotoId: /^[A-Za-z0-9_-]{10,200}$/.test(String(f.FotoId || '')) ? String(f.FotoId) : '',
    Estado: MEJORAS_ESTADOS.includes(f.Estado) ? f.Estado : 'Nueva', Respuesta: t(f.Respuesta, 1000), RespondidoPor: t(f.RespondidoPor, 80), FechaRespuesta: t(f.FechaRespuesta, 40) };
}

async function cargarMejoras() {
  const sede = operacionActual;
  if (!googleAccessToken || !sede) return;
  try {
    const filas = (await _leerHojaSiExiste(MEJORAS_HOJA)).filter(f => /^IDEA-\d+/.test(String(f.Codigo || ''))).map(_mejoraLimpia);
    if (sede !== operacionActual) return;
    _mejorasPorSede[sede] = filas;
    if (document.getElementById('panel-mejoras')?.classList.contains('active')) renderMejoras();
    try { renderSidebarOperaciones(); } catch (_) { /* el menú se dibuja al terminar de cargar */ }
  } catch (e) {
    _reportarError('ideas y mejoras', e);
  }
}

function inicializarPanelMejoras() {
  renderMejoras();
  cargarMejoras();
}

/** La pestaña "Mejoras" lista para agregar una fila. Quien no es admin solo
 *  puede agregar filas (el proxy no lo deja escribir encabezados encima):
 *  si la pestaña está vacía, los encabezados entran como la primera fila. */
async function _mejorasColumnas() {
  if (esAdmin()) return asegurarHoja(MEJORAS_HOJA, MEJORAS_COLS);
  if (_cacheEncabezadosHoja[MEJORAS_HOJA]) return _cacheEncabezadosHoja[MEJORAS_HOJA];
  await crearHojaSiNoExiste(MEJORAS_HOJA);
  let cols = await _leerEncabezadosHoja(MEJORAS_HOJA);
  if (!cols.length) { await appendHoja(MEJORAS_HOJA, [MEJORAS_COLS]); cols = MEJORAS_COLS.slice(); }
  _cacheEncabezadosHoja[MEJORAS_HOJA] = cols;
  return cols;
}

function renderMejoras() {
  const cont = document.getElementById('mejorasContenido');
  if (!cont) return;
  const sede = operacionActual;
  const yo = currentUser?.name || currentUser?.email || '';
  const todas = _mejorasDe(sede).slice().sort((a, b) => String(b.Fecha).localeCompare(String(a.Fecha)));
  const lista = todas.filter(m => _mejorasFiltro === 'todas' ? true : _mejorasFiltro === 'mias' ? m.Por === yo
    : _mejorasFiltro === 'abiertas' ? !['Hecha', 'Descartada'].includes(m.Estado) : m.Estado === _mejorasFiltro);
  const claseEstado = e => e === 'Hecha' ? 'cfg-chip-app' : e === 'Descartada' ? 'cfg-chip-archivado' : e === 'Nueva' ? 'cfg-chip-pendiente' : '';
  const filtros = [['todas', 'Todas'], ['abiertas', 'Abiertas'], ['mias', 'Las mías'], ...MEJORAS_ESTADOS.map(e => [e, e])];
  cont.innerHTML = String(html`
    <div class="card mb-16">
      <div class="card-head">Proponer una mejora</div>
      <div class="card-body relleno-18">
        <p class="cap-sub cfg-p">¿Qué te gustaría que hiciera el sistema? Cuéntalo con tus palabras: lo revisa un administrador y aquí ves en qué va. Si es un formato de lectura nuevo o una variable, un editor lo puede armar en Configuración.</p>
        <div class="rejilla-campos">
          <div class="field"><label for="mejTitulo">Qué propones *</label><input id="mejTitulo" maxlength="120" placeholder="Ej.: avisar cuando un compresor pase de 90 °C"></div>
          <div class="field"><label for="mejSeccion">En qué parte del sistema *</label>
            <select id="mejSeccion"><option value="">Seleccionar…</option>${MEJORAS_SECCIONES.map(s => html`<option value="${s}">${s}</option>`)}</select></div>
        </div>
        <div class="field"><label for="mejDescripcion">Detalle (para qué sirve, cómo lo harías hoy)</label><textarea id="mejDescripcion" rows="3" maxlength="1500"></textarea></div>
        <div class="field"><label for="mejFoto">Captura o foto (opcional)</label><input type="file" id="mejFoto" accept="image/*" data-onchange="_mejoraElegirFoto(this)">
          <div id="mejFotoNombre" class="cap-sub"></div></div>
        <div id="mejMsg" class="mensaje-error" role="status"></div>
        <button type="button" class="btn btn-primary" id="mejBtnEnviar" data-onclick="enviarMejora()">Enviar idea</button>
      </div>
    </div>
    <div class="card">
      <div class="card-head fila-centrada cfg-cabeza"><span>Ideas de ${OPERACIONES[sede]?.nombre || sede} (${todas.length})</span>
        <select id="mejFiltro" aria-label="Qué ideas ver" data-onchange="_mejorasFiltrar(this.value)">${filtros.map(([v, t]) => html`<option value="${v}"${v === _mejorasFiltro ? html.crudo(' selected') : ''}>${t}</option>`)}</select></div>
      <div class="card-body relleno-14">
        ${lista.length ? lista.map(m => html`
          <div class="mej-idea">
            <div class="cfg-prop-cabeza"><span><b>${m.Titulo}</b> <span class="cfg-sub">· ${m.Seccion}</span></span><span class="cfg-chip ${claseEstado(m.Estado)}">${m.Estado}</span></div>
            <div class="cap-sub">${m.Codigo} · ${m.Por} · ${fmtFecha(m.Fecha)}</div>
            ${m.Descripcion ? html`<p class="mej-texto">${m.Descripcion}</p>` : ''}
            ${m.FotoId ? html`<a id="mejFotoA_${m.FotoId}" class="mej-foto" href="#" target="_blank" rel="noopener" data-visor-foto="${m.FotoId}" data-titulo="${m.Titulo}" data-onclick="return _verFotoEnVisor(this)" aria-label="Ver la captura"><img id="mejFotoImg_${m.FotoId}" alt="Captura de la idea"></a>` : ''}
            ${m.Respuesta ? html`<div class="mej-respuesta"><b>Respuesta${m.RespondidoPor ? ' de ' + m.RespondidoPor : ''}:</b> ${m.Respuesta}</div>` : ''}
            ${esAdmin() ? html`<div class="mej-admin">
              <select aria-label="Estado de ${m.Codigo}" id="mejEstado_${m.Codigo}">${MEJORAS_ESTADOS.map(e => html`<option value="${e}"${e === m.Estado ? html.crudo(' selected') : ''}>${e}</option>`)}</select>
              <input id="mejResp_${m.Codigo}" maxlength="1000" placeholder="Respuesta para quien la propuso" value="${m.Respuesta}">
              <button type="button" class="btn btn-ghost btn-sm" data-onclick="responderMejora(${html.arg(m.Codigo)})">Guardar</button>
            </div>` : ''}
          </div>`)
          : html`<div class="cap-sub">${todas.length ? 'No hay ideas con ese filtro.' : 'Todavía no hay ideas. ¡Propón la primera!'}</div>`}
      </div>
    </div>`);
  lista.filter(m => m.FotoId).forEach(m => {
    const img = document.getElementById('mejFotoImg_' + m.FotoId);
    if (img) _cargarFotoEnImg(m.FotoId, img, document.getElementById('mejFotoA_' + m.FotoId)).catch(() => { /* se queda sin miniatura */ });
  });
}

function _mejorasFiltrar(valor) {
  _mejorasFiltro = valor;
  renderMejoras();
}

function _mejoraElegirFoto(input) {
  const f = input.files && input.files[0];
  _mejoraFoto = f && f.type.startsWith('image/') ? f : null;
  document.getElementById('mejFotoNombre').textContent = f ? (_mejoraFoto ? f.name : 'Ese archivo no es una imagen.') : '';
}

async function enviarMejora() {
  const sede = operacionActual;
  const msg = document.getElementById('mejMsg');
  const titulo = _cfgTexto(document.getElementById('mejTitulo').value, 120);
  const seccion = document.getElementById('mejSeccion').value;
  const descripcion = String(document.getElementById('mejDescripcion').value || '').trim().slice(0, 1500);
  msg.style.color = 'var(--danger)';
  if (titulo.length < 5) { msg.textContent = 'Cuenta en una frase qué propones.'; return; }
  if (!MEJORAS_SECCIONES.includes(seccion)) { msg.textContent = 'Elige en qué parte del sistema.'; return; }
  const boton = document.getElementById('mejBtnEnviar');
  boton.disabled = true; msg.style.color = 'var(--text3)'; msg.textContent = 'Enviando…';
  try {
    const codigo = _codigoConsecutivoUnico('IDEA', _mejorasDe(sede), 4);
    let fotoId = '';
    if (_mejoraFoto) {
      msg.textContent = 'Subiendo la captura…';
      const foto = await _prepararFotoParaSubir(_mejoraFoto, `${codigo}_${Date.now()}`);
      const resp = await _postScriptFotos({ accion: 'subirFoto', tipo: 'mejora', codigo, nombreArchivo: foto.nombreArchivo, mimeType: foto.mimeType,
        base64: foto.base64, tareaDescripcion: titulo, subidoPor: currentUser?.name || '', correo: currentUser?.email || '' });
      const data = await resp.json();
      if (!data.ok) throw new Error(data.mensaje || 'No se pudo subir la captura');
      fotoId = data.driveFileId || '';
    }
    const fila = { Codigo: codigo, Fecha: new Date().toISOString(), Por: currentUser?.name || currentUser?.email || '', Rol: _nombreRol(), Seccion: seccion,
      Titulo: titulo, Descripcion: descripcion, FotoId: fotoId, Estado: 'Nueva', Respuesta: '', RespondidoPor: '', FechaRespuesta: '' };
    const cols = await _mejorasColumnas();
    await appendHoja(MEJORAS_HOJA, [_filaSegunEncabezados(cols, fila)]);
    _mejorasPorSede[sede] = _mejorasDe(sede).concat([_mejoraLimpia(fila)]);
    _mejoraFoto = null;
    renderMejoras();
    try { renderSidebarOperaciones(); } catch (_) { /* el menú se dibuja al terminar de cargar */ }
    aviso(`Gracias: tu idea quedó como ${codigo}. Aquí ves en qué va.`, 'exito');
  } catch (e) {
    msg.style.color = 'var(--danger)'; msg.textContent = 'No se pudo enviar: ' + e.message;
    boton.disabled = false;
  }
}

async function responderMejora(codigo) {
  if (!esAdmin()) return;
  const sede = operacionActual;
  const estado = document.getElementById('mejEstado_' + codigo)?.value;
  const respuesta = String(document.getElementById('mejResp_' + codigo)?.value || '').trim().slice(0, 1000);
  if (!MEJORAS_ESTADOS.includes(estado)) return;
  const cambios = { Estado: estado, Respuesta: respuesta, RespondidoPor: currentUser?.name || currentUser?.email || '', FechaRespuesta: new Date().toISOString() };
  try {
    await _actualizarFilaPorClave(MEJORAS_HOJA, MEJORAS_COLS, 'Codigo', codigo, cambios);
    _invalidarCacheHoja(MEJORAS_HOJA);
    _mejorasPorSede[sede] = _mejorasDe(sede).map(m => m.Codigo === codigo ? _mejoraLimpia({ ...m, ...cambios }) : m);
    renderMejoras();
    try { renderSidebarOperaciones(); } catch (_) { /* el menú se dibuja al terminar de cargar */ }
    aviso(`${codigo}: ${estado}.`, 'exito');
  } catch (e) {
    aviso('No se pudo guardar: ' + e.message, 'error');
  }
}
