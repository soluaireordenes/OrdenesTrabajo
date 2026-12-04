// ══════════════════════════════════════════════════════════════════════
// PRUEBAS DEL SCRIPT DE ALERTAS DE LECTURAS
// (avisos-lecturas-apps-script.gs) — solo Node
//
// Corre el código real del Apps Script con Google SIMULADO (la hoja de la
// sede con sus alertas publicadas en CfgPublicada y sus lecturas,
// propiedades, disparadores, correo) y revisa que avise por correo las
// lecturas que cumplen cada alerta (número menor, mayor o fuera de rango;
// valor de una lista), una sola vez cada una, sin repetir el mismo equipo
// antes de las horas de la alerta, solo a los dominios permitidos, con el
// enlace que abre la orden en la app; que ignore las alertas archivadas o
// dañadas; y que siga al día con la app (las hojas de las sedes y la regla
// de cuándo se cumple una alerta).
//
// Cómo correrlas:  node pruebas/avisos-lecturas-script.test.mjs   (Node 18 o más reciente)
// ══════════════════════════════════════════════════════════════════════
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const aqui = path.dirname(fileURLToPath(import.meta.url));
const raizRepo = path.join(aqui, '..');
const codigo = fs.readFileSync(path.join(raizRepo, 'avisos-lecturas-apps-script.gs'), 'utf8');
const resultados = [];
const check = (n, ok, d) => resultados.push({ n, ok: !!ok, d });

let AHORA = Date.parse('2026-12-03T15:00:00Z');

function nuevoGoogle({ propiedades = {}, pestanas = {}, sinAcceso = false } = {}) {
  const g = { correos: [], disparadores: [], registro: [], props: { ...propiedades } };
  const libro = {
    getSheetByName: n => pestanas[n] ? { getDataRange: () => ({ getValues: () => pestanas[n].map(f => f.slice()) }) } : null,
  };
  class FechaFija extends Date { constructor(...a) { if (a.length) super(...a); else super(AHORA); } static now() { return AHORA; } }
  const ctx = vm.createContext({
    console: { log: m => g.registro.push(String(m)) }, JSON, Math, String, Array, Object, Number, parseInt, parseFloat, isNaN, isFinite, encodeURIComponent,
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

const INSTALADO = Date.parse('2026-12-03T12:00:00Z');
const alerta = (id, datos, estado = 'Activo', version = 1) => [id, 'alerta', datos.nombre || 'x', String(version), JSON.stringify(datos), estado, 'Ana', ''];
const base = { pestana: 'cfabc123', hoja: 'LecturasTorres', unidad: '°C', tipoCampo: 'numero', equipos: [], correos: ['jefe@solucionaire.com'], horas: 12, prioridad: 'Alta' };
const colsT = ['Codigo', 'Fecha', 'Hora', 'Tecnico', 'TecnicoOtro', 'Equipo', 'Formato', 'CtEstado', 'CtTemp', 'CtVent', 'RegistradoPor', 'FechaRegistro', 'Estado'];
const pestanas = () => ({
  CfgPublicada: [['Id', 'Tipo', 'Nombre', 'Version', 'Datos', 'Estado', 'Por', 'Fecha'],
    alerta('cfg-temp000001', { ...base, nombre: 'Temperatura alta', col: 'CtTemp', label: 'Temperatura de agua', condicion: 'mayor', valor: 35,
      correos: ['jefe@solucionaire.com', 'otro@gmail.com', 'mal correo'] }),
    alerta('cfg-rango00001', { ...base, nombre: 'Temperatura fuera de rango', col: 'CtTemp', label: 'Temperatura de agua', condicion: 'fuera', min: 10, max: 30, equipos: ['T2'] }),
    alerta('cfg-vent000001', { ...base, nombre: 'Ventilador apagado', col: 'CtVent', label: 'Ventilador', unidad: '', tipoCampo: 'lista', condicion: 'igual', opciones: ['Apagado'], prioridad: 'Urgente' }),
    alerta('cfg-arch000001', { ...base, nombre: 'Archivada', col: 'CtTemp', label: 'T', condicion: 'mayor', valor: 0 }, 'Archivado'),
    ['cfg-roto000001', 'alerta', 'Rota', '1', '{no es json', 'Activo', 'x', ''],
    alerta('cfg-sinc00001', { ...base, nombre: 'Sin correos', col: 'CtTemp', label: 'T', condicion: 'mayor', valor: 0, correos: ['no-es-correo'] }),
    ['cfg-form000001', 'formato', 'Torre', '1', '{}', 'Activo', 'x', ''],
  ],
  LecturasTorres: [colsT,
    ['LTO-0001', '2026-12-03', '', 'Otras', 'Luis Técnico', 'T1', 'Torre Evapco', 'Operando', '38.5', 'Encendido', 'Ana', '2026-12-03T14:00:00.000Z', 'Activo'],
    ['LTO-0002', '2026-12-03', '', 'Deyssi Chavez', '', 'T2', 'Torre Evapco', 'Operando', '8', 'Apagado', 'Ana', '2026-12-03T14:05:00.000Z', 'Activo'],
    ['LTO-0003', '2026-12-03', '', 'Deyssi Chavez', '', 'T1', 'Torre Evapco', 'Operando', '40', 'Encendido', 'Ana', '2026-12-03T14:10:00.000Z', 'Eliminada'],
    // De antes de instalar:
    ['LTO-0004', '2026-12-03', '', 'Deyssi Chavez', '', 'T3', 'Torre Evapco', 'Operando', '50', 'Encendido', 'Ana', '2026-12-03T09:00:00.000Z', 'Activo'],
    // Importada hoy pero tomada hace un mes:
    ['LTO-0005', '2026-11-02', '', 'Deyssi Chavez', '', 'T3', 'Torre Evapco', 'Operando', '50', 'Encendido', 'Ana', '2026-12-03T14:20:00.000Z', 'Activo'],
    // Dentro de lo normal:
    ['LTO-0006', '2026-12-03', '', 'Deyssi Chavez', '', 'T2', 'Torre Evapco', 'Operando', '20', 'Encendido', 'Ana', '2026-12-03T14:25:00.000Z', 'Activo'],
  ],
});

// ── Sin configurar ──
{
  const g = nuevoGoogle({ pestanas: pestanas() });
  check('Sin SEDE, probarConfiguracion lo dice y no se programa nada',
    g.ctx.probarConfiguracion() === false && /Falta la propiedad "SEDE"/.test(g.registro.join(' ')), g.registro);
  const g2 = nuevoGoogle({ pestanas: pestanas(), propiedades: { SEDE: 'bogota' } });
  check('Una SEDE que no existe se dice', g2.ctx.probarConfiguracion() === false && /no es una sede/.test(g2.registro.join(' ')), g2.registro);
  const g3 = nuevoGoogle({ pestanas: pestanas(), propiedades: { SEDE: 'soacha' } });
  let error = '';
  try { g3.ctx.revisarAlertas(); } catch (e) { error = e.message; }
  check('Sin instalar, revisarAlertas no manda nada y dice que falta instalar', /no están instalados/.test(error) && !g3.correos.length, error);
}

// ── Instalar y revisar ──
{
  const g = nuevoGoogle({ pestanas: pestanas(), propiedades: { SEDE: 'soacha', DOMINIOS_PERMITIDOS: 'solucionaire.com' } });
  AHORA = INSTALADO;
  g.ctx.instalarAvisos(); g.ctx.instalarAvisos();
  check('instalarAvisos programa una sola revisión cada 10 minutos y anota desde cuándo avisar',
    g.disparadores.length === 1 && g.disparadores[0].fn === 'revisarAlertas' && g.disparadores[0].cada === 10 && g.props.AVISAR_DESDE === String(INSTALADO), { d: g.disparadores, p: g.props });
  check('probarConfiguracion lista las alertas activas (sin las archivadas, dañadas o sin correo) y a quién avisan',
    g.ctx.probarConfiguracion() === true && /Temperatura alta → jefe@solucionaire\.com;/.test(g.registro.join(' ')) && /Ventilador apagado/.test(g.registro.join(' '))
    && !/Archivada|Rota|Sin correos/.test(g.registro.join(' ')) && /Solo se avisa a: solucionaire\.com/.test(g.registro.join(' ')), g.registro);
  AHORA = Date.parse('2026-12-03T15:00:00Z');
  const enviados = g.ctx.revisarAlertas();
  const asuntos = g.correos.map(c => c.subject).sort();
  check('Avisa las lecturas que cumplen cada alerta (mayor que, fuera de rango solo de su equipo, valor de una lista), y no las normales, eliminadas, de antes de instalar ni viejas',
    enviados.length === 3 && JSON.stringify(asuntos) === JSON.stringify(['Temperatura alta — T1 (O-I SOACHA)', 'Temperatura fuera de rango — T2 (O-I SOACHA)', 'Ventilador apagado — T2 (O-I SOACHA)']), { enviados, asuntos });
  const temp = g.correos.find(c => c.subject.startsWith('Temperatura alta'));
  check('El correo va solo a los dominios permitidos y dice valor, condición, quién la tomó y el enlace que abre la orden de la alerta en la app',
    temp.to === 'jefe@solucionaire.com' && /Temperatura de agua de T1 \(O-I SOACHA\) en 38\.5 °C, mayor que 35 °C/.test(temp.body) && /Luis Técnico/.test(temp.body)
    && /#\/nueva\?sede=soacha&equipo=T1&aviso=Temperatura%20alta&descripcion=Temperatura%20alta%20%E2%80%94%20T1&detalle=Temperatura%20de%20agua%2038\.5%20%C2%B0C&prioridad=Alta&lectura=LTO-0001&fecha=2026-12-03/.test(temp.body)
    && /Crear la orden de trabajo<\/a>/.test(temp.htmlBody), temp);
  const vent = g.correos.find(c => c.subject.startsWith('Ventilador'));
  check('Una alerta de lista dice en qué quedó y propone la orden con su prioridad', /Ventilador de T2 \(O-I SOACHA\) en Apagado, quedó en Apagado/.test(vent.body) && /prioridad=Urgente/.test(vent.body), vent.body);
  const rango = g.correos.find(c => c.subject.startsWith('Temperatura fuera'));
  check('Fuera de rango dice cuál es lo normal', /fuera de lo normal \(10 a 30 °C\)/.test(rango.body), rango.body);
  const otraVez = g.ctx.revisarAlertas();
  check('Cada lectura se avisa una sola vez', otraVez.length === 0 && g.correos.length === 3, otraVez);
  // Otra lectura del mismo equipo una hora después: no se repite antes de 12 horas.
  const hojas = pestanas();
  hojas.LecturasTorres.push(['LTO-0007', '2026-12-03', '', 'Deyssi Chavez', '', 'T1', 'Torre Evapco', 'Operando', '39', 'Encendido', 'Ana', '2026-12-03T15:30:00.000Z', 'Activo']);
  const g4 = nuevoGoogle({ pestanas: hojas, propiedades: { ...g.props } });
  AHORA = Date.parse('2026-12-03T16:00:00Z');
  const repetida = g4.ctx.revisarAlertas();
  AHORA = Date.parse('2026-12-04T05:00:00Z');
  hojas.LecturasTorres.push(['LTO-0008', '2026-12-04', '', 'Deyssi Chavez', '', 'T1', 'Torre Evapco', 'Operando', '41', 'Encendido', 'Ana', '2026-12-04T04:30:00.000Z', 'Activo']);
  const g5 = nuevoGoogle({ pestanas: hojas, propiedades: { ...g4.props } });
  const despues = g5.ctx.revisarAlertas();
  check('El mismo equipo no se vuelve a avisar por la misma alerta antes de sus horas; después sí',
    repetida.length === 0 && despues.length === 1 && /T1 41 \(LTO-0008\)/.test(despues[0]), { repetida, despues });
  g.ctx.quitarAvisos();
  check('quitarAvisos quita la revisión', g.disparadores.length === 0, g.disparadores);
}

// ── Cambios programados ──
// Una alerta con versión programada (Desde, DatosProximos, EstadoProximo):
// rige la de antes hasta esa hora y la nueva después; una alerta nueva
// programada no avisa antes de tiempo.
{
  const cols = ['Id', 'Tipo', 'Nombre', 'Version', 'Datos', 'Estado', 'Por', 'Fecha', 'Desde', 'DatosProximos', 'EstadoProximo', 'Nota', 'Cambios'];
  const fila = (id, antes, despues, desde, estadoProximo = 'Activo') => [id, 'alerta', 'x', '2', antes ? JSON.stringify(antes) : '', 'Activo', 'Ana', '',
    desde, despues ? JSON.stringify(despues) : '', estadoProximo, '', '[]'];
  const alta = { ...base, nombre: 'Temperatura muy alta', col: 'CtTemp', label: 'Temperatura de agua', condicion: 'mayor', valor: 45 };
  const baja = { ...alta, nombre: 'Temperatura alta (nueva)', valor: 35 };
  const nueva = { ...base, nombre: 'Ventilador (programada)', col: 'CtVent', label: 'Ventilador', unidad: '', tipoCampo: 'lista', condicion: 'igual', opciones: ['Apagado'] };
  const conDesde = desde => ({ ...pestanas(), CfgPublicada: [cols,
    fila('cfg-prog000001', alta, baja, desde),
    fila('cfg-prog000002', null, nueva, desde),
    fila('cfg-prog000003', alta, alta, desde, 'Archivado')] });
  const nombres = desde => {
    const g = nuevoGoogle({ pestanas: conDesde(desde), propiedades: { SEDE: 'soacha', DOMINIOS_PERMITIDOS: 'solucionaire.com', AVISAR_DESDE: String(INSTALADO) } });
    AHORA = Date.parse('2026-12-03T15:00:00Z');
    g.ctx.probarConfiguracion();
    return g.registro.join(' ');
  };
  const antes = nombres('2026-12-03T18:00:00.000Z'), despues = nombres('2026-12-03T14:30:00.000Z');
  check('Una alerta programada: antes de su hora rige la versión de antes (y la nueva no avisa); después, la nueva (y la que se archiva deja de avisar)',
    /Temperatura muy alta/.test(antes) && !/Temperatura alta \(nueva\)|Ventilador \(programada\)/.test(antes)
    && /Temperatura alta \(nueva\)/.test(despues) && /Ventilador \(programada\)/.test(despues) && !/Temperatura muy alta/.test(despues), { antes, despues });
}

// ── Sin acceso a la hoja ──
{
  const g = nuevoGoogle({ pestanas: pestanas(), propiedades: { SEDE: 'peru' }, sinAcceso: true });
  check('Si la cuenta no puede abrir la hoja de la sede, probarConfiguracion lo dice', g.ctx.probarConfiguracion() === false && /no puede abrir la hoja de O-I PERU/.test(g.registro.join(' ')), g.registro);
}

// ── Al día con la app ──
{
  const sedesJs = fs.readFileSync(path.join(raizRepo, 'js', 'sedes.js'), 'utf8');
  const g = nuevoGoogle();
  const delScript = JSON.parse(vm.runInContext('JSON.stringify(SEDES)', g.ctx));
  const diferentes = Object.entries(delScript).filter(([clave, s]) => {
    const m = new RegExp(clave + ':\\s*\\{\\s*nombre:\\s*\'([^\']+)\'[^}]*spreadsheetId:\\s*\'([^\']+)\'').exec(sedesJs);
    return !m || m[1] !== s.nombre || m[2] !== s.hoja;
  });
  check('Las hojas y los nombres de las sedes del script son los de la app (OPERACIONES)', Object.keys(delScript).length === 6 && !diferentes.length, diferentes);
  // La regla de cuándo se cumple una alerta es la misma en la app y en el script.
  const cfg = fs.readFileSync(path.join(raizRepo, 'js', 'configuracion.js'), 'utf8');
  const fnApp = /function _cfgAlertaSeCumple\(a, valor\) \{[\s\S]*?\n\}/.exec(cfg)[0];
  const ctxApp = vm.createContext({ String, parseFloat, isFinite });
  vm.runInContext(fnApp, ctxApp);
  const casos = [
    [{ tipoCampo: 'numero', condicion: 'mayor', valor: 35 }, ['36', '35', '34', '', 'x', '35,5']],
    [{ tipoCampo: 'numero', condicion: 'menor', valor: 10 }, ['9.9', '10', '']],
    [{ tipoCampo: 'numero', condicion: 'fuera', min: 10, max: 30 }, ['9', '10', '30', '31']],
    [{ tipoCampo: 'numero', condicion: 'fuera', min: null, max: 30 }, ['-5', '31']],
    [{ tipoCampo: 'lista', condicion: 'igual', opciones: ['Apagado', 'Medio bajo'] }, ['apagado', 'MEDIO BAJO', 'Encendido', '']],
  ];
  const distintos = [];
  casos.forEach(([a, valores]) => valores.forEach(v => {
    const app = ctxApp._cfgAlertaSeCumple(a, v), script = g.ctx._seCumple(a, v);
    if (app !== script) distintos.push({ a, v, app, script });
  }));
  check('La app y el script deciden igual cuándo se cumple una alerta', !distintos.length, distintos);
}

let fallas = 0;
for (const r of resultados) {
  console.log((r.ok ? 'PASS ' : 'FAIL ') + r.n + (r.ok ? '' : '  → ' + JSON.stringify(r.d).slice(0, 600)));
  if (!r.ok) fallas++;
}
console.log(`\n${resultados.length - fallas}/${resultados.length} pruebas del script de alertas de lecturas OK`);
if (fallas) process.exit(1);
