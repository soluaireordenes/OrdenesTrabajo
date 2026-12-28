# Código de la app

Hasta noviembre de 2026 toda la app iba en un solo `index.html` de 2 MB. Ahora
`index.html` lleva solo la página (el HTML), el estilo está en `css/app.css` y
el código en los archivos de esta carpeta (auditoría R-02/M-01).

## Cómo se cargan

- `index.html` los pide en `<head>` con `defer`. El navegador los baja en
  paralelo sin frenar el pintado, y los **ejecuta en el orden de index.html**
  cuando terminó de leer la página.
- Son scripts normales (no módulos). Todos comparten las mismas variables
  globales, igual que cuando eran un solo bloque. Por eso los `onclick="…"` del
  HTML y de las plantillas siguen llamando a las funciones por su nombre.
- Lo que un archivo **ejecuta al cargar** solo puede usar funciones y `var`
  de archivos **anteriores**. Lo que corre después (un clic, el arranque en
  `load`, `DOMContentLoaded`) puede usar cualquier cosa. Ejemplo:
  `menu-lateral.js` pinta el menú en `DOMContentLoaded`, porque usa `esc()`
  de `utilidades.js`, que viene después.

## Botones y campos: `data-onclick`, nunca `onclick`

La política de contenido (CSP) de `index.html` no deja correr código escrito
dentro del HTML (auditoría S-03). Un `onclick="…"`, `onchange="…"`, etc. no
hace nada. Se escribe igual, pero con `data-`:

```html
<button data-onclick="showPanel('nueva')">Nueva orden</button>
<input data-oninput="filtrar(this.value)" data-onkeydown="if (event.key === 'Enter') buscar()">
<a href="${url}" data-onclick="return _enlaceConDestino(this)">Ver</a>
<button data-onclick="verDetalle(${html.arg(o.id)}); showPanel('detalle')">Ver</button>
```

`js/manejadores.js` lo lee con su propio lector (no lo ejecuta como
JavaScript), que solo entiende:

- llamadas a **funciones de la app** declaradas con `function`. Las del
  navegador (`fetch`, `open`, `alert`, `setTimeout`…) no se pueden llamar;
- valores fijos (`'texto'`, `"texto"`, números, `true`, `false`, `null`) y
  `this`, `this.value`, `this.checked`, `this.files`, `this.id`,
  `this.dataset.algo`, `event`, `event.key`, `event.target`;
- varias llamadas separadas por `;`, `event.preventDefault()`,
  `event.stopPropagation()`, `if (a === b) …`, `if (fn()) …` y
  `return …` (si devuelve `false`, cancela el evento).

No se puede asignar (`this.value = …`), leer variables ni recorrer objetos.
Para eso se escribe una función y se llama: ya hay ayudas como
`_fondo(this, color)`, `_aMayusculas(this)`, `_quitarCercano(this, 'tr')`,
`_mostrarSiValor(this, 'id', 'valor')` o `_valorDe('id')` (al final de
`manejadores.js`). Los eventos atendidos están en `MANEJADOR_EVENTOS`.

`pruebas/analisis.js` lee cada `data-on…` con el mismo lector y avisa si no
lo entiende, si llama algo que no existe o si queda algún `on…="…"`.

Un `<script>` nuevo escrito dentro de `index.html` o de un documento para
imprimir necesita su huella en la CSP. La pone el mismo comando de abajo.

## Leer filas de una hoja: `_filaComoObjeto`

Para convertir las filas que devuelve Sheets (primera fila = encabezados) en
objetos `{ columna: valor }` se usa `_filaComoObjeto(cols, fila, base)`
(en `capacidad-y-archivo.js`), nunca un `cols.forEach(…)` propio. Si la hoja
tiene una columna repetida con el mismo nombre (sobrante de una versión vieja
de la hoja), la copia vacía no borra el valor de la primera. Una lectura que
no lo tenía en cuenta dejó a Variables sin ningún compresor.

## Gráficas: Chart.js se pide cuando hace falta

`Chart` no existe al abrir la app: la librería se baja la primera vez que
una pantalla dibuja una gráfica (auditoría R-02). Antes de `new Chart(…)`:

- en una función `async`: `if (!(await _cargarGraficas())) return;`
  (da `false` si no se pudo bajar: la vista muestra sus números sin gráfica);
- en una que no espera: `if (!_graficasListas(() => miFuncion(args))) return;`
  pide la librería y vuelve a llamar a la función cuando llega.

Al llegar, la librería ya trae los colores del tema y el nombre accesible
de cada gráfica (`_coloresGraficas`).

## Después de cambiar un archivo de css/ o js/

```
node scripts-despliegue/sellar-versiones.js
```

Ese comando pone en `index.html` y en `sw.js` la huella de cada archivo
(`js/inventario.js?v=…`), y en la CSP la de cada `<script>` escrito en el HTML. Un archivo que no cambió conserva su dirección, así
que el navegador y el service worker siguen usando la copia que ya tienen. Una
versión nueva solo baja lo que cambió. `pruebas/sintaxis.js` revisa las
huellas: si falta correrlo, no se publica.

Un archivo nuevo de js/ se agrega en `index.html` (en su lugar del orden) y
después se corre el mismo comando.

## Qué hay en cada archivo

| Archivo | Contenido |
|---|---|
| `manejadores.js` | Lector de los `data-on…` de botones y campos (va primero) y sus ayudas |
| `mapa.js` | Mapa "Dónde Operamos" de Inicio |
| `arranque.js` | Íconos, indicador de versión, service worker, instalar la app, configuración de Google |
| `sedes.js` | Operaciones (sedes) y catálogo de variables del bot |
| `inventario-sheets.js` | Inventario por operación: lectura y escritura en Google Sheets |
| `servicios.js` | Catálogo de servicios (mano de obra) |
| `fotos.js` | Fotos de órdenes y novedades, y reducción antes de subir |
| `repuestos.js` | Autocompletado de repuestos e insumos en la orden |
| `descuentos.js` | Descuentos pendientes (solo admin) |
| `menu-lateral.js` | Menú lateral, cambio de sede y clave de la sede |
| `inicio-y-navegacion.js` | Estado global, arranque (`load`), navegación, Inicio, modo oscuro, listas largas |
| `ordenes-paneles.js` | Pendientes y realizadas, editor de orden, PDF y CSV |
| `equipos.js` | Equipos por sede, equipos de las empresas y equipos agregados |
| `cronograma-datos.js` | Cronogramas de actividades diarias (el de hoy y los anteriores, con la fecha desde la que rige cada uno) y sus procedimientos |
| `sheets-ordenes.js` | Firma digital y guardar órdenes en Google Sheets |
| `capacidad-y-archivo.js` | Capacidad de las hojas y archivo anual |
| `registro-fotografico.js` | Registro fotográfico |
| `ordenes.js` | Sincronización sin conexión, copia local, guardar, cargar, ver detalle, cerrar |
| `dashboard.js` | Dashboard, impresión y limpiar caché |
| `utilidades.js` | Avisos, confirmaciones, `esc()`, plantilla `html` y moneda |
| `inventario.js` | Módulo de inventario |
| `informes-por-horas.js` | Configuración de los informes por horas |
| `lotes.js` | Lotes de inventario |
| `novedades.js` | Novedades operativas y códigos de reporte |
| `cronograma.js` | Módulo de cronograma y condiciones inseguras |
| `filtros-pared.js` | Limpieza de los filtros de pared del segundo piso (Zipaquirá): la sección que toca cada domingo y las hechas |
| `herramienta.js` | Inventario de herramienta por turno |
| `entrega-turno.js` | Entrega de turno y observaciones por operario |
| `formatos-equipos.js` | Lecturas por formato de equipo: Perú (sus listas de SharePoint), los secadores y las bombas de vacío de Zipaquirá 2, y las bombas de vacío y la termografía de Zipaquirá |
| `vibraciones.js` | Mediciones de vibraciones de Zipaquirá: las bombas de vacío en un reporte; drycoolers, compresores de tornillo y recirculación en otro |
| `reportes-tecnicos.js` | Reportes técnicos (motor común y cada reporte) |
| `portada.js` | La portada de una pantalla con muchas pestañas: el mosaico que se ve al entrar (Reportes, Variables, Configuración, Plan de Mantenimiento e Inventario) |
| `portada-reportes.js` | Lo propio de la portada de Reportes: el turno con su avance y lo que quedó sin terminar |
| `estado-reportes.js` | Cuántos equipos van en cada reporte técnico y cuáles faltan: la barra de cada recuadro de la portada de Reportes |
| `avance-reportes.js` | La barra de adentro de cada reporte: los equipos que faltan, a un toque, y el que sigue después de guardar |
| `inicio-turno.js` | Inicio: la tarjeta del turno y "Por hacer" (reportes que faltan, órdenes urgentes, lo que quedó sin terminar) |
| `historico.js` | Histórico por equipo y lectura del final de una hoja |
| `hoja-de-vida.js` | Hoja de vida de equipos (HVD) |
| `lector-excel.js` | Lector de Excel y CSV |
| `empalme.js` | Empalme de entrega |
| `plan-mantenimiento.js` | Planes de mantenimiento, notificaciones y horas de operación |
| `extintores.js` | Extintores: tipo, ubicación, recargas y sus notificaciones |
| `botiquines.js` | Botiquines: los insumos que tiene cada uno |
| `proyectos.js` | Proyectos (flujo de caja y avance) |
