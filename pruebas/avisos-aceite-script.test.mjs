// ══════════════════════════════════════════════════════════════════════
// PRUEBAS DEL SCRIPT DE AVISOS DE NIVEL DE ACEITE
// (avisos-aceite-apps-script.gs) — solo Node
//
// Corre el código real del Apps Script con Google SIMULADO (la hoja de Perú,
// propiedades, disparadores, correo) y revisa que avise por correo las
// lecturas en "Medio bajo" o "Bajo" (y no las demás, las eliminadas, las de
// antes de instalar ni las viejas importadas), una sola vez cada una, con
// el enlace que abre la orden de llenado de aceite en la app; y que el
// script siga al día con la app: la hoja de Perú y las pestañas cuyos
// formatos anotan el nivel de aceite.
//
// Cómo correrlas:  node pruebas/avisos-aceite-script.test.mjs   (Node 18 o más reciente)
// ══════════════════════════════════════════════════════════════════════
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizRepo = path.join(aqui, '..');
const codigo = fs.readFileSync(path.join(raizRepo, 'avisos-aceite-apps-script.gs'), 'utf8');
const resultados = [];
const check = (n, ok, d) => resultados.push({ n, ok: !!ok, d });

const AHORA = Date.parse('2026-12-03T15:00:00Z');
const INSTALADO = Date.parse('2026-12-03T12:00:00Z');

// ── Google simulado ──
function nuevoGoogle({ propiedades = {}, pestanas = {}, sinAcceso = false } = {}) {
  const g = { correos: [], disparadores: [], registro: [], props: { ...propiedades } };
  const libro = {
    getSheetByName: n => pestanas[n] ? { getDataRange: () => ({ getValues: () => pestanas[n].map(f => f.slice()) }) } : null,
  };
  class FechaFija extends Date { constructor(...a) { if (a.length) super(...a); else super(AHORA); } static now() { return AHORA; } }
  const ctx = vm.createContext({
    console: { log: m => g.registro.push(String(m)) }, JSON, Math, String, Array, Object, parseInt, isNaN, encodeURIComponent,
    Date: FechaFija,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => g.props[k] ?? null, setProperty: (k, v) => { g.props[k] = String(v); } }) },
    Session: { getScriptTimeZone: () => 'UTC' },
    Utilities: { formatDate: d => new Date(d.getTime()).toISOString().slice(0, 10) },
    SpreadsheetApp: { openById: id => { if (sinAcceso) throw new Error('No tienes permiso'); g.abierta = id; return libro; } },
    MailApp: { sendEmail: o => g.correos.push(o) },
    ScriptApp: {
      getProjectTriggers: () => g.disparadores.slice(),
      deleteTrigger: t => { g.disparadores = g.disparadores.filter(x => x !== t); },
      newTrigger: fn => { const t = { fn, getHandlerFunction: () => fn }; const b = { timeBased: () => b, everyMinutes: m => { t.cada = m; return b; }, create: () => { g.disparadores.push(t); return t; } }; return b; },
    },
  });
  vm.runInContext(codigo, ctx);
  g.ctx = ctx;
  return g;
}

// Una hoja como la de Perú: el reporte de compresores y las lecturas por formato.
const colsRc = ['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Compresor', 'EstadoCompresor', 'NivelAceite', 'RegistradoPor', 'FechaRegistro', 'Estado'];
const colsDec = ['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Equipo', 'Formato', 'CcdEstado', 'CcdNivelAceite', 'IrcEstado', 'IrcNivelAceite', 'RegistradoPor', 'FechaRegistro', 'Estado'];
const pestanas = () => ({
  ReporteCompresores: [colsRc,
    ['RC-0001', '2026-12-03', '', 'Otras', 'Luis Técnico', 'CB3', 'Operando', 'Medio bajo', 'Ana', '2026-12-03T14:00:00.000Z', 'Activo'],
    ['RC-0002', '2026-12-03', '', 'Richard Irrazabal', '', 'CA1', 'Operando', 'Medio', 'Ana', '2026-12-03T14:05:00.000Z', 'Activo'],
    ['RC-0003', '2026-12-03', '', 'Richard Irrazabal', '', 'CA2', 'Operando', 'Medio Bajo', 'Ana', '2026-12-03T14:10:00.000Z', 'Eliminada'],
    // De antes de instalar los avisos:
    ['RC-0004', '2026-12-03', '', 'Richard Irrazabal', '', 'CB4', 'Operando', 'Bajo', 'Ana', '2026-12-03T09:00:00.000Z', 'Activo'],
    // Importada de SharePoint hoy, pero tomada hace un mes:
    ['RC-0005', '2026-11-02', '9:00 a.m.', 'Richard Irrazabal', '', 'CB1', 'Operando', 'Bajo', 'Ana', '2026-12-03T14:20:00.000Z', 'Activo'],
  ],
  LecturasDecorado: [colsDec,
    ['LDE-0001', new Date('2026-12-02T00:00:00Z'), '', 'Deyssi Chavez', '', 'CD3', 'Compresor Ingersoll Rand (CD3)', '', '', 'Operando', 'BAJO', 'Ana', new Date('2026-12-03T14:30:00Z'), 'Activo'],
    ['LDE-0002', '2026-12-03', '', 'Deyssi Chavez', '', 'CD1', 'Compresor FS Curtis (CD1 y CD2)', 'Operando', 'Alto', '', '', 'Ana', '2026-12-03T14:31:00.000Z', 'Activo'],
  ],
});

// ── Sin configurar ──
{
  const g = nuevoGoogle({ pestanas: pestanas() });
  check('Sin CORREOS_AVISO, probarConfiguracion lo dice y no se programa nada',
    g.ctx.probarConfiguracion() === false && /Falta la propiedad "CORREOS_AVISO"/.test(g.registro.join(' ')), g.registro);
  let error = '';
  try { g.ctx.instalarAvisos(); } catch (e) { error = e.message; }
  check('Sin CORREOS_AVISO, instalarAvisos no programa la revisión', /CORREOS_AVISO/.test(error) && !g.disparadores.length, { error, disparadores: g.disparadores.length });
}

// ── Instalar y revisar ──
{
  const g = nuevoGoogle({ propiedades: { CORREOS_AVISO: 'jefe@ejemplo.com, planta@ejemplo.com' }, pestanas: pestanas() });
  g.props.AVISAR_DESDE = String(INSTALADO);
  g.ctx.instalarAvisos(); g.ctx.instalarAvisos();
  check('instalarAvisos programa la revisión cada 10 minutos, sin duplicarla, y no cambia desde cuándo se avisa',
    g.disparadores.length === 1 && g.disparadores[0].fn === 'revisarNivelesDeAceite' && g.disparadores[0].cada === 10 && g.props.AVISAR_DESDE === String(INSTALADO),
    { disparadores: g.disparadores, desde: g.props.AVISAR_DESDE });
  check('probarConfiguracion encuentra la hoja de Perú y sus pestañas con nivel de aceite',
    g.ctx.probarConfiguracion() === true && /ReporteCompresores, LecturasDecorado/.test(g.registro.join(' ')) && /programada/.test(g.registro.join(' ')), g.registro.slice(-1));

  const enviados = g.ctx.revisarNivelesDeAceite();
  const asuntos = g.correos.map(c => c.subject);
  check('Avisa solo las lecturas en Medio bajo o Bajo (con o sin mayúsculas), de después de instalar, tomadas en los últimos días y no eliminadas',
    JSON.stringify(Array.from(enviados)) === JSON.stringify(['CB3 Medio bajo (RC-0001)', 'CD3 BAJO (LDE-0001)'])
    && JSON.stringify(asuntos) === JSON.stringify(['Nivel de aceite Medio bajo — CB3 (O-I PERU)', 'Nivel de aceite BAJO — CD3 (O-I PERU)']),
    { enviados, asuntos });
  const c1 = g.correos[0] || {};
  const enlace = 'https://soluaireordenes.github.io/OrdenesTrabajo/#/nueva?sede=peru&equipo=CB3&aceite=Medio%20bajo&lectura=RC-0001&fecha=2026-12-03';
  check('El correo va a todos los de CORREOS_AVISO, dice equipo, nivel, lectura, fecha y técnico, y trae el enlace a la orden de llenado de aceite',
    c1.to === 'jefe@ejemplo.com,planta@ejemplo.com' && /CB3/.test(c1.body) && /"Medio bajo"/.test(c1.body) && /RC-0001 · 03\/12\/2026/.test(c1.body)
    && /Tomada por: Luis Técnico/.test(c1.body) && c1.body.includes(enlace) && c1.htmlBody.includes(enlace.replace(/&/g, '&amp;'))
    && /Generar la orden de trabajo de llenado de aceite/.test(c1.htmlBody), c1);
  check('La hoja que se lee es la de Perú', g.abierta === '1SqiKOzrqvMSOAdeoF_8QqzSylh2Rccq7oDh-UpHaEhY', g.abierta);

  // Segunda vuelta: lo ya avisado no se repite; una lectura nueva sí se avisa.
  const otra = nuevoGoogle({ propiedades: g.props, pestanas: (() => { const p = pestanas(); p.ReporteCompresores.push(['RC-0006', '2026-12-03', '', 'Delmi Barreto', '', 'CB4', 'Operando', 'Bajo', 'Ana', '2026-12-03T14:50:00.000Z', 'Activo']); return p; })() });
  const segunda = otra.ctx.revisarNivelesDeAceite();
  check('Cada lectura se avisa una sola vez: en la siguiente revisión solo va la nueva',
    JSON.stringify(Array.from(segunda)) === JSON.stringify(['CB4 Bajo (RC-0006)']) && otra.correos.length === 1, { segunda, correos: otra.correos.length });
}

// ── Sin instalar, sin acceso, correo de prueba y quitar ──
{
  const g = nuevoGoogle({ propiedades: { CORREOS_AVISO: 'jefe@ejemplo.com' }, pestanas: pestanas() });
  let error = '';
  try { g.ctx.revisarNivelesDeAceite(); } catch (e) { error = e.message; }
  check('Sin instalar, la revisión no manda nada y dice que falta instalarAvisos', /instalarAvisos/.test(error) && !g.correos.length, error);
  g.ctx.enviarCorreoDePrueba();
  check('enviarCorreoDePrueba manda un aviso de ejemplo', g.correos.length === 1 && /Medio bajo — CB3/.test(g.correos[0].subject), g.correos.map(c => c.subject));
  g.ctx.instalarAvisos(); g.ctx.quitarAvisos();
  check('quitarAvisos deja de revisar', !g.disparadores.length, g.disparadores.length);
  const sin = nuevoGoogle({ propiedades: { CORREOS_AVISO: 'jefe@ejemplo.com' }, sinAcceso: true });
  check('Si la cuenta no puede abrir la hoja de Perú, probarConfiguracion lo dice',
    sin.ctx.probarConfiguracion() === false && /no puede abrir la hoja de O-I PERU/.test(sin.registro.join(' ')), sin.registro);
}

// ── Al día con la app ──
{
  const sedes = fs.readFileSync(path.join(raizRepo, 'js', 'sedes.js'), 'utf8');
  const idPeru = (/peru:\s*\{[^}]*spreadsheetId:\s*'([^']+)'/.exec(sedes) || [])[1];
  check('La hoja del script es la de Perú en la app (OPERACIONES.peru)', idPeru === '1SqiKOzrqvMSOAdeoF_8QqzSylh2Rccq7oDh-UpHaEhY', idPeru);

  // Las pestañas de lecturas por formato de Perú que anotan el nivel de aceite.
  const formatos = fs.readFileSync(path.join(raizRepo, 'js', 'formatos-equipos.js'), 'utf8');
  // Lo que el archivo toma de otros de la app: los niveles de aceite de Perú y
  // los secadores y las bombas de vacío de Zipaquirá 2 (de equipos.js; aquí
  // basta con su forma).
  const ctxApp = vm.createContext({ NIVELES_ACEITE_PERU: ['Alto', 'Medio alto', 'Medio', 'Medio bajo', 'Bajo'], VARIABLES_APARTADOS: [],
    EQUIPOS_ZIPAQUIRA2: { 'Alta Presión Secadores': ['Secador Kaeser 2'], 'Baja Presión Secadores': [], 'Bombas de Vacío': [] }, Object, Array, String });
  vm.runInContext(formatos + '\n;globalThis.__f = { FORMATOS_EQUIPOS, PESTANAS_FORMATOS_POR_SEDE };', ctxApp);
  const { FORMATOS_EQUIPOS, PESTANAS_FORMATOS_POR_SEDE } = ctxApp.__f;
  const conAceite = PESTANAS_FORMATOS_POR_SEDE.peru
    .filter(p => p.formatos.some(id => FORMATOS_EQUIPOS[id].campos.some(c => /NivelAceite$/.test(c.col))))
    .map(p => p.hoja).sort();
  const g = nuevoGoogle();
  const delScript = vm.runInContext('PESTANAS_ACEITE.map(function (p) { return p.nombre; })', g.ctx).filter(n => n !== 'ReporteCompresores').sort();
  check('El script revisa todas las pestañas de Perú cuyos formatos anotan el nivel de aceite (y ninguna de más)',
    JSON.stringify(delScript) === JSON.stringify(conAceite), { delScript, conAceite });
  const rc = fs.readFileSync(path.join(raizRepo, 'js', 'sheets-ordenes.js'), 'utf8');
  check('El reporte de compresores de Perú guarda el nivel de aceite en la columna NivelAceite',
    /col: 'NivelAceite', opciones: NIVELES_ACEITE_PERU/.test(rc), '');
}

let fallas = 0;
for (const r of resultados) {
  console.log((r.ok ? 'PASS ' : 'FAIL ') + r.n + (r.ok ? '' : '  → ' + JSON.stringify(r.d).slice(0, 600)));
  if (!r.ok) fallas++;
}
console.log(`\n${resultados.length - fallas}/${resultados.length} pruebas del script de avisos de aceite OK`);
if (fallas) process.exit(1);
