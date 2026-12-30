// ══════════════════════════════════════════════════════════════════════
// PRUEBAS DEL SCRIPT DE VIGILANCIA (monitor-apps-script.gs) — solo Node
//
// Corre el código real del Apps Script con Google SIMULADO (peticiones,
// propiedades, disparadores, correo y reloj) y revisa que avise una vez por
// caída, que lo recuerde cada 3 horas, que avise cuando vuelve, que un
// tropiezo de un solo intento no mande correo y que vigile las mismas
// direcciones que usa la app.
//
// Cómo correrlas:  node pruebas/monitor-script.test.mjs   (Node 18 o más reciente)
// ══════════════════════════════════════════════════════════════════════
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const raizRepo = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const archivo = path.join(raizRepo, 'monitor-apps-script.gs');
const codigo = fs.readFileSync(archivo, 'utf8');
const resultados = [];
const check = (n, ok, d) => resultados.push({ n, ok: !!ok, d });

const BIEN = { app: [200, '<title>SolucionAIRE</title>'], proxy: [200, '{"ok":true,"version":"x"}'] };
function nuevoGoogle({ propiedades = {}, correoFalla = false } = {}) {
  const g = { ahora: Date.parse('2030-01-10T15:00:00Z'), props: { ...propiedades }, correos: [], disparadores: [], registro: [], pedidas: [], responde: { ...BIEN }, correoFalla };
  const Fecha = class extends Date { constructor(...a) { super(...(a.length ? a : [g.ahora])); } static now() { return g.ahora; } };
  g.ctx = vm.createContext({
    console: { log: m => g.registro.push(String(m)) }, JSON, Math, String, Date: Fecha,
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => g.props[k] ?? null, setProperty: (k, v) => { g.props[k] = v; }, deleteProperty: k => { delete g.props[k]; } }) },
    Session: { getEffectiveUser: () => ({ getEmail: () => 'duenio@ejemplo.com' }) },
    Utilities: { sleep: ms => { g.ahora += ms; }, formatDate: (d, zona, f) => d.toISOString().slice(0, 16) },
    UrlFetchApp: { fetch: url => {
      const cual = /\/ping/.test(url) ? 'proxy' : 'app'; g.pedidas.push(url);
      let r = g.responde[cual]; if (typeof r === 'function') r = r();
      if (r === 'sin red') throw new Error('DNS error');
      return { getResponseCode: () => r[0], getContentText: () => r[1] };
    } },
    MailApp: { sendEmail: (para, asunto, cuerpo) => { if (g.correoFalla) throw new Error('sin cupo'); g.correos.push({ para, asunto, cuerpo }); } },
    ScriptApp: {
      getProjectTriggers: () => g.disparadores.slice(),
      deleteTrigger: t => { g.disparadores = g.disparadores.filter(x => x !== t); },
      newTrigger: fn => { const t = { getHandlerFunction: () => fn }; const c = { timeBased: () => c, everyMinutes: m => { t.minutos = m; return c; }, create: () => { g.disparadores.push(t); return t; } }; return c; },
    },
  });
  vm.runInContext(codigo, g.ctx, { filename: archivo }); // el nombre, para la cobertura
  g.vuelta = (minutos = 15) => { const r = g.ctx.revisarDisponibilidad(); g.ahora += minutos * 60000; return r; };
  return g;
}

{
  const g = nuevoGoogle(); g.vuelta();
  check('Si todo responde, no manda correos y pide cada dirección una vez', !g.correos.length && g.pedidas.length === 2 && !Object.keys(g.props).length, g);
  const app = ['js/arranque.js', 'js/sheets-ordenes.js', 'index.html'].map(f => fs.readFileSync(path.join(raizRepo, f), 'utf8')).join('\n');
  const [pApp, pProxy] = vm.runInContext('VIGILADOS.map(function (v) { return v.url; })', g.ctx);
  check('Vigila el mismo proxy que usa la app, y su página', app.includes(new URL(pProxy).origin) && pApp.endsWith('/OrdenesTrabajo/index.html')
    && fs.readFileSync(path.join(raizRepo, 'index.html'), 'utf8').includes('SolucionAIRE'), [pApp, pProxy]);
}
{
  const g = nuevoGoogle(); let n = 0;
  g.responde.proxy = () => (++n === 1 ? 'sin red' : BIEN.proxy); g.vuelta();
  check('Un tropiezo de un solo intento no manda correo', !g.correos.length && n === 2, [g.correos, n]);
}
{
  const g = nuevoGoogle({ propiedades: { CORREOS_MONITOR: 'a@ejemplo.com,b@ejemplo.com' } });
  g.responde.proxy = [500, 'x']; g.vuelta(); g.vuelta(); g.vuelta();
  check('Caído: un solo correo, a los de CORREOS_MONITOR, con la dirección y el motivo', g.correos.length === 1 && g.correos[0].para === 'a@ejemplo.com,b@ejemplo.com'
    && /el proxy no responde/.test(g.correos[0].asunto) && /código 500/.test(g.correos[0].cuerpo) && /\/ping/.test(g.correos[0].cuerpo), g.correos);
  for (let i = 0; i < 12; i++) g.vuelta();
  check('Si sigue caído, lo recuerda a las 3 horas', g.correos.length === 2 && /sigue sin responder/.test(g.correos[1].asunto), g.correos.map(c => c.asunto));
  g.responde.proxy = BIEN.proxy; g.vuelta(); g.vuelta();
  check('Cuando vuelve, avisa una vez y dice cuánto duró', g.correos.length === 3 && /ya responde/.test(g.correos[2].asunto) && /unos 3 h \d+ min/.test(g.correos[2].cuerpo) && !g.props.CAIDA_proxy, g.correos[2]);
  g.responde.proxy = 'sin red'; g.vuelta();
  check('Una caída nueva avisa otra vez', g.correos.length === 4 && /no responde/.test(g.correos[3].asunto) && /DNS error/.test(g.correos[3].cuerpo), g.correos[3]);
}
{
  const g = nuevoGoogle(); g.responde.app = [200, 'otra página']; g.responde.proxy = [200, '{"ok":false}'];
  const caidos = g.vuelta();
  check('Una respuesta que no es la esperada cuenta como caída, y cada servicio va en su correo', caidos.length === 2 && g.correos.length === 2 && g.correos.every(c => c.para === 'duenio@ejemplo.com'), g.correos);
}
{
  const g = nuevoGoogle({ correoFalla: true }); g.responde.app = [404, '']; let error = '';
  try { g.vuelta(); } catch (e) { error = e.message; }
  g.correoFalla = false; g.vuelta();
  check('Si el correo no sale, se intenta en la vuelta siguiente', error === 'sin cupo' && g.correos.length === 1, [error, g.correos]);
}
{
  const g = nuevoGoogle(); g.ctx.instalarMonitor(); g.ctx.instalarMonitor();
  check('Se programa cada 15 minutos, sin duplicarse', g.disparadores.length === 1 && g.disparadores[0].minutos === 15 && g.disparadores[0].getHandlerFunction() === 'revisarDisponibilidad', g.disparadores);
  g.ctx.probarMonitor(); g.ctx.quitarMonitor();
  check('probarMonitor manda un correo con el estado, y quitarMonitor deja de vigilar', g.correos.length === 1 && /El proxy: responde bien/.test(g.correos[0].cuerpo) && !g.disparadores.length, g.correos);
}

let ok = 0;
resultados.forEach(r => { if (r.ok) ok++; console.log((r.ok ? 'PASS ' : 'FAIL ') + r.n + (r.ok ? '' : '  → ' + JSON.stringify(r.d, (k, v) => (k === 'ctx' ? undefined : v)).slice(0, 600))); });
console.log(`\n${ok}/${resultados.length} pruebas del script de vigilancia OK`);
process.exit(ok === resultados.length ? 0 : 1);
