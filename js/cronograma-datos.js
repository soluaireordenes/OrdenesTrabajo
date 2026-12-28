// Cronogramas de actividades diarias (el de hoy y los anteriores) y sus procedimientos.
// Parte del código de la app: index.html carga los archivos de js/ en orden y
// todos comparten las mismas variables globales (ver js/LEEME.md).
/* ══════════════════════════════════════════════
   CRONOGRAMA DE ACTIVIDADES DIARIAS — un solo lugar
   centralizado, igual que EQUIPOS_POR_SEDE. Cada sede
   puede tener su propio cronograma (turnos, horarios y
   actividades pueden ser completamente distintos); la
   que todavía no tenga el suyo simplemente no aparece
   aquí y el panel avisa que falta configurarla.

   ⚠ El texto de las actividades de Zipaquirá se transcribió
   a partir de una imagen del cronograma original — antes de
   confiar en él para procedimientos de seguridad (PSIG,
   equipos exactos, etc.) revísalo contra el documento fuente
   y avisa si algo quedó mal transcrito para corregirlo.

   Estructura de cada sede:
   { turnos: [ { id, nombre, horaInicio: 'HH:MM', horaFin: 'HH:MM',
                 checkpoints: [ { hora: 'HH:MM', revision: 'lo que se revisa además',
                                  bloques: [ { id, actividad: {lunes:'', martes:'', ...} }, ... ] }, ... ] } ] }
   horaFin <= horaInicio significa que el turno cruza la medianoche
   (ej. Turno 3: 22:00 → 06:00 del día siguiente).
══════════════════════════════════════════════ */
const DIAS_SEMANA_ORDEN = ['lunes','martes','miercoles','jueves','viernes','sabado','domingo'];
const DIAS_SEMANA_LABEL = { lunes:'Lunes', martes:'Martes', miercoles:'Miércoles', jueves:'Jueves', viernes:'Viernes', sabado:'Sábado', domingo:'Domingo' };

/** Repite el mismo texto de actividad para los 7 días de la semana —
 *  azúcar sintáctico para las actividades del cronograma que no cambian
 *  de un día a otro. */
function _rep7(texto) {
  const obj = {};
  DIAS_SEMANA_ORDEN.forEach(d => { obj[d] = texto; });
  return obj;
}

/* ══════════════════════════════════════════════
   CRONOGRAMA INICIAL (Zipaquirá)
   El primero que tuvo la sede, antes del temporal. Ya no se trabaja con él:
   queda para mostrar las fechas en que se marcaron sus actividades.
══════════════════════════════════════════════ */
const CRONOGRAMA_ZIPAQUIRA_INICIAL = {
  nota: 'Encender compresor portátil 1 una vez por semana durante 5 minutos para verificar su funcionamiento. Encendido de la planta eléctrica una vez al mes durante 5 minutos para verificar su buen funcionamiento. Si hay alguna emergencia durante este tiempo no es necesario volver a verificar funcionamiento.',
  turnos: [
    {
      id: 'turno1', nombre: 'Turno 1', horaInicio: '06:00', horaFin: '14:00',
      checkpoints: [
        { hora: '06:00', bloques: [
          { id: 'zpq_t1_6am_1', actividad: _rep7('Limpieza de aspersores de drycooler tapados (destapar y dejar funcionando).') },
          { id: 'zpq_t1_6am_2', actividad: _rep7('Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.') },
          { id: 'zpq_t1_6am_3', actividad: _rep7('Retro lavado de los dos filtros azules y limpieza e inspección de bomba, siguiendo el procedimiento.') },
        ]},
        { hora: '10:00', bloques: [
          { id: 'zpq_t1_10am_1', actividad: {
            lunes:     'Limpieza de filtros primarios compresores de baja y alta, cambio de guata limpieza de caja de filtración externa. (no soplar los filtros a más de 30 PSIG de adentro hacia afuera). los filtros no se deben cambiar de posición, los mismos se quitan se vuelven a colocar en el mismo equipo. recordar firmar permisos de alturas y toma de signo, en caso de caer un festivo tratar de que los permisos queden al día y la toma de signos la realizan con su compañero de turno registrándolo en el formato.',
            martes:    'Limpieza de Drycooler 1: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidrolavadora), limpieza de filtro del entálpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.',
            miercoles: 'Limpieza de filtros primarios compresores de baja y alta, cambio de guata limpieza de caja de filtración externa. (no soplar los filtros a más de 30 PSIG de adentro hacia afuera). los filtros no se deben cambiar de posición, los mismos se quitan se vuelven a colocar en el mismo equipo. recordar firmar permisos de alturas y toma de signo, en caso de caer un festivo tratar de que los permisos queden al día y la toma de signos la realizan con su compañero de turno registrándolo en el formato.',
            jueves:    'Limpieza de Drycooler 2: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidrolavadora), limpieza de filtro del entálpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.',
            viernes:   'Limpieza de filtros primarios compresores de baja y alta, cambio de guata limpieza de caja de filtración externa. (no soplar los filtros a más de 30 PSIG de adentro hacia afuera). los filtros no se deben cambiar de posición, los mismos se quitan se vuelven a colocar en el mismo equipo. recordar firmar permisos de alturas y toma de signo, en caso de caer un festivo tratar de que los permisos queden al día y la toma de signos la realizan con su compañero de turno registrándolo en el formato.',
            sabado:    'Limpieza de Drycooler 3: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidrolavadora), limpieza de filtro del entálpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.',
            domingo:   'Limpieza de Drycooler 4: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidrolavadora), limpieza de filtro del entálpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.',
          }},
          { id: 'zpq_t1_10am_2', actividad: {
            lunes:     'Inspección de filtros de condensados de instrumentación de los compresores de alta y baja (limpieza de drenajes)',
            martes:    'Inspección de contactores y controladores de todos los drycooler y revisión dirección de ventiladores',
            miercoles: 'Revisión de válvulas de todo el sistema de agua',
            jueves:    'Inspección de filtros de condensados de instrumentación de los compresores de alta y baja (limpieza de drenajes)',
            viernes:   'Inspección de contactores y controladores de todos los drycooler y revisión dirección de ventiladores',
            sabado:    'Encender compresor portátil y compresor de instrumentación por 5 minutos, revisar su funcionamiento',
            domingo:   'Inspección de sistemas eléctricos con Cámara termográfica incluye: (arrancadores, compresores, tableros 440v de drycooler, secadores y compresores, transformador, tablero de emergencia con transferencia, tablero de decorado, tablero de drycooler)',
          }},
        ]},
      ],
    },
    {
      id: 'turno2', nombre: 'Turno 2', horaInicio: '14:00', horaFin: '22:00',
      checkpoints: [
        { hora: '14:00', bloques: [
          { id: 'zpq_t2_2pm_1', actividad: {
            lunes:     'Primer piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras. Barrer el piso, organizar desorden y sacar el polvo (una vez al mes lavar con hidrolavadora), limpieza e inspección de señalización, camilla y extintores',
            martes:    'Segundo piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras (orden y aseo de oficina) barrer segundo piso, organizar herramienta y estantería, limpieza e inspección de extintores, señalización, camilla y botiquines',
            miercoles: 'Primer piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras. Barrer el piso, organizar desorden y sacar el polvo (una vez al mes lavar con hidrolavadora), limpieza e inspección de señalización, camilla y extintores',
            jueves:    'Segundo piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras (orden y aseo de oficina) barrer segundo piso, organizar herramienta y estantería, limpieza e inspección de extintores, señalización, camilla y botiquines',
            viernes:   'Primer piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras. Barrer el piso, organizar desorden y sacar el polvo (una vez al mes lavar con hidrolavadora), limpieza e inspección de señalización, camilla y extintores',
            sabado:    'Segundo piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras (orden y aseo de oficina) barrer segundo piso, organizar herramienta y estantería, limpieza e inspección de extintores, señalización, camilla y botiquines',
            domingo:   'Tercer piso: disposición de basura en el punto de acopio, lavar piso con hidrolavadora, limpiar Drycooler por fuera, limpieza e inspección de extintores y señalización.',
          }},
        ]},
        { hora: '18:00', bloques: [
          { id: 'zpq_t2_6pm_1', actividad: {
            lunes:     'Inspección de sustancias químicas incluye (orden y aseo), limpieza de diques, gabinete ordenado y limpio)',
            martes:    'Limpieza de área de decorado (barrer, recoger basura, desorden, etc.) además de compresores, secadores y filtros. Revisión de condensados, revisión de fugas, revisión interna de equipos, limpieza de radiador, limpieza e inspección de señalización, extintor y camilla',
            miercoles: 'Inspección de sustancias químicas incluye (orden y aseo), limpieza de diques, gabinete ordenado y limpio)',
            jueves:    'Limpieza de área de decorado (barrer, recoger basura, desorden, etc.) además de compresores, secadores y filtros. Revisión de condensados, revisión de fugas, revisión interna de equipos, limpieza de radiador, limpieza e inspección de señalización, extintor y camilla',
            viernes:   'Inspección de sustancias químicas incluye (orden y aseo), limpieza de diques, gabinete ordenado y limpio)',
            sabado:    'Limpieza de área de decorado (barrer, recoger basura, desorden, etc.) además de compresores, secadores y filtros. Revisión de condensados, revisión de fugas, revisión interna de equipos, limpieza de radiador, limpieza e inspección de señalización, extintor y camilla',
            domingo:   'Retiro de filtros de pared de segundo piso, instalación de mallas de repuesto',
          }},
          { id: 'zpq_t2_6pm_2', actividad: {
            lunes:     'Revisión de datos de vibraciones de motores de toda la operación (Drycooler, 3 motores emergencia, 2 motores decorado, 2 motores bombas de recirculación, motor bomba de filtro)',
            martes:    '',
            miercoles: 'Revisión y Limpieza de drenajes de pre filtros y post filtros del segundo piso',
            jueves:    '',
            viernes:   'Revisión y Limpieza de drenajes de pre filtros y post filtros del segundo piso',
            sabado:    '',
            domingo:   'Soplado de filtros de pared de segundo piso con aire menor de 30 PSIG',
          }},
          { id: 'zpq_t2_6pm_3', actividad: {
            lunes: '', martes: '', miercoles: '', jueves: '', viernes: '', sabado: '',
            domingo: 'Lavado de filtros de pared, dejar secar y guardar',
          }},
        ]},
      ],
    },
    {
      id: 'turno3', nombre: 'Turno 3', horaInicio: '22:00', horaFin: '06:00',
      checkpoints: [
        { hora: '22:00', bloques: [
          { id: 'zpq_t3_10pm_1', actividad: {
            lunes:     'Limpieza general compresores alta y baja del primer piso, inspección y detección de fugas.',
            martes:    'Limpieza de secadores de baja y alta: inspección de drenaje de secador, soplado de malla y limpieza interna general, inspección de punto de rocío, inspección de freón y/o fugas internas.',
            miercoles: 'Limpieza general compresores alta y baja del primer piso, inspección y detección de fugas.',
            jueves:    'Limpieza de secadores de baja y alta: inspección de drenaje de secador, soplado de malla y limpieza interna general, inspección de punto de rocío, inspección de freón y/o fugas internas.',
            viernes:   'Limpieza general compresores alta y baja del primer piso, inspección y detección de fugas.',
            sabado:    'Limpieza de secadores de baja y alta: inspección de drenaje de secador, soplado de malla y limpieza interna general, inspección de punto de rocío, inspección de freón y/o fugas internas.',
            domingo:   'Revisión, inspección y ajuste de tubería del sistema de aire incluye, (tubería de instrumentación, tubería de skid del horno F y E, tubería de emergencia, tubería de decorado y zona fría, tubería de sótano, tanques de sótano, (revisión de torre de cullet, materias primas)',
          }},
        ]},
        { hora: '02:00', bloques: [
          { id: 'zpq_t3_2am_1', actividad: {
            lunes:     'Inspección de trampas de condensado; anillo de interconexión de alta, anillo de interconexión de baja, drenaje de compresores de alta y baja, prefiltros y post filtros de alta, post filtro de alta, tanques de sótano (alta y baja), tanques de skids (cuarto de ventiladores F1, F2, F3 y skid de horno E), tanques de paletizado y drenajes de decorado.',
            martes:    'Limpieza de sala emergencia: barre toda la sala y disposición de basura, compresor NXD 220 y IIR 200HP limpieza externo y interno, secador limpieza, filtros de aire limpieza, generador diésel limpieza interna y externa encender por 5 minutos y revisar funcionamiento, verificación de transferencia eléctrica, revisión de funcionamiento de los equipos y detección de fugas, limpieza e inspección de extintor, camilla y señalización',
            miercoles: 'Inspección de trampas de condensado; anillo de interconexión de alta, anillo de interconexión de baja, drenaje de compresores de alta y baja, prefiltros y post filtros de baja, post filtro de alta, tanques de sótano (alta y baja), tanques de skids (cuarto de ventiladores F1, F2, F3 y skid de horno E), tanques de paletizado y drenajes de decorado.',
            jueves:    'Limpieza de sala emergencia: barre toda la sala y disposición de basura, compresor NXD 220 y IIR 200HP limpieza externo y interno, secador limpieza, filtros de aire limpieza, generador diésel limpieza interna y externa encender por 5 minutos y revisar funcionamiento, verificación de transferencia eléctrica, revisión de funcionamiento de los equipos y detección de fugas, limpieza e inspección de extintor, camilla y señalización',
            viernes:   'Inspección de trampas de condensado; anillo de interconexión de alta, anillo de interconexión de baja, drenaje de compresores de alta y baja, prefiltros y post filtros de baja, post filtro de alta, tanques de sótano (alta y baja), tanques de skids (cuarto de ventiladores F1, F2, F3 y skid de horno E), tanques de paletizado y drenajes de decorado.',
            sabado:    'Limpieza de sala emergencia: barre toda la sala y disposición de basura, compresor NXD 220 y IIR 200HP limpieza externo y interno, secador limpieza, filtros de aire limpieza, generador diésel limpieza interna y externa encender por 5 minutos y revisar funcionamiento, verificación de transferencia eléctrica, revisión de funcionamiento de los equipos y detección de fugas, limpieza e inspección de extintor, camilla y señalización',
            domingo:   'Inspección y limpieza de bomba sumergible ubicada en el pozo del primer piso.',
          }},
          { id: 'zpq_t3_2am_2', actividad: {
            lunes:     'Inspección, limpieza y prueba de funcionamiento de los drenajes de los compresores de alta y baja revisión de conexión y tubería bien instalada',
            martes:    'Limpieza de equipos de instrumentación y sello (compresores y secadores) prender compresor por 5 minutos y revisar funcionamiento de secadores',
            miercoles: 'Inspección, limpieza y prueba de funcionamiento de los drenajes de los compresores de alta y baja revisión de conexión y tubería bien instalada',
            jueves:    'Limpieza de equipos de instrumentación y sello (compresores y secadores) prender compresor por 5 minutos y revisar funcionamiento de secadores',
            viernes:   'Inspección, limpieza y prueba de funcionamiento de los drenajes de los compresores de alta y baja revisión de conexión y tubería bien instalada',
            sabado:    'Limpieza de equipos de instrumentación y sello (compresores y secadores) prender compresor por 5 minutos y revisar funcionamiento de secadores',
            domingo:   'Lavado de tanques de recirculación y lavado de escalera desde el 3 piso hasta el primer piso.',
          }},
        ]},
      ],
    },
  ],
};

/* ══════════════════════════════════════════════
   CRONOGRAMA TEMPORAL (Zipaquirá, hasta el 28/12/2026)
   El que se usó mientras se corregían en campo las condiciones para trabajar
   en alturas: esas tareas se habían cambiado por otras y se agregaron purgas
   e inventario de herramienta. No se toca: así las fechas de ese tiempo se
   siguen viendo con las actividades que tenían.
══════════════════════════════════════════════ */
const CRONOGRAMA_ZIPAQUIRA_TEMPORAL = {
  nota: "Nota: Encender compresor portatil 1 una vez por semana durante 5 minutos para verificar su funcionamiento, Encendido de la planta eléctrica una vez al mes durante 5 minutos para verificar su buen funcionamiento. Si hay alguna emergencia durante este tiempo no es necesario volver a verificar funcionamiento",
  turnos: [
    {
      id: "turno1",
      nombre: "Turno 1",
      horaInicio: "06:00",
      horaFin: "14:00",
      checkpoints: [
        {
          hora: "06:00",
          bloques: [
            {
              id: "tmp_turno1_1_1",
              actividad: {
                lunes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                martes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                miercoles: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                jueves: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                viernes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                sabado: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                domingo: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
              },
            },
            {
              id: "tmp_turno1_1_2",
              actividad: {
                lunes: "Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.",
                martes: "Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.",
                miercoles: "Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.",
                jueves: "Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.",
                viernes: "Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.",
                sabado: "Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.",
                domingo: "Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.",
              },
            },
            {
              id: "tmp_turno1_1_3",
              actividad: {
                lunes: "Retro lavado de los dos filtros azules y limpieza e inspección de bomba. siguiendo el procedimiento",
                martes: "Retro lavado de los dos filtros azules y limpieza e inspección de bomba. siguiendo el procedimiento",
                miercoles: "Retro lavado de los dos filtros azules y limpieza e inspección de bomba. siguiendo el procedimiento",
                jueves: "Retro lavado de los dos filtros azules y limpieza e inspección de bomba. siguiendo el procedimiento",
                viernes: "Retro lavado de los dos filtros azules y limpieza e inspección de bomba. siguiendo el procedimiento",
                sabado: "Retro lavado de los dos filtros azules y limpieza e inspección de bomba. siguiendo el procedimiento",
                domingo: "Retro lavado de los dos filtros azules y limpieza e inspección de bomba. siguiendo el procedimiento",
              },
            },
          ],
        },
        {
          hora: "10:00",
          bloques: [
            {
              id: "tmp_turno1_2_1",
              actividad: {
                lunes: "Inspección y soplado de compresores de alta y baja.",
                martes: "Limpieza de Drycooler 1: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidro lavadora), limpieza de filtro del entalpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.",
                miercoles: "Inspección y soplado de compresores de alta y baja.",
                jueves: "Limpieza de Drycooler 2: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidro lavadora), limpieza de filtro del entalpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.",
                viernes: "Inspección y soplado de compresores de alta y baja.",
                sabado: "Limpieza de Drycooler 3: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidro lavadora), limpieza de filtro del entalpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.",
                domingo: "Limpieza de Drycooler 4: lavado de mallas por todas las caras, lavado radiadores de todas las caras (precaución con la presión de la hidro lavadora), limpieza de filtro del entalpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destapar aspersores internos y externos, limpieza e inspección de des aireadores internos, sacar con aspiradora barro de la Bandeja interna.",
              },
            },
            {
              id: "tmp_turno1_2_2",
              actividad: {
                lunes: "Inspección de filtros de condensados de instrumentación de los compresores de alta y baja (limpieza de drenajes)",
                martes: "Inspección de contactores y controladore de todos los drycoller y revisión dirección de ventiladores",
                miercoles: "Revisión de válvulas de todo el sistema de agua",
                jueves: "Inspección de filtros de condensados de instrumentación de los compresores de alta y baja (limpieza de drenajes)",
                viernes: "Inspección de contactores y controladore de todos los drycoller y revisión dirección de ventiladores",
                sabado: "Encender compresor portátil y compresor de instrumentación por 5 minutos, revisar su funcionamiento",
                domingo: "Inspección de sistemas eléctricos con Cámara termográfica incluye: (arrancadores, compresores, tableros 440v de drycooller, secadores y compresores, transformador, tablero de emergencia con transferencia, tablero de decorado, tablero de drycooler)",
              },
            },
            {
              id: "tmp_turno1_2_3",
              actividad: {
                lunes: "Purga de anillos de alta y baja en skid.",
                martes: "Purga de anillos de alta y baja en skid.",
                miercoles: "Purga de anillos de alta y baja en skid.",
                jueves: "Purga de anillos de alta y baja en skid.",
                viernes: "Purga de anillos de alta y baja en skid.",
                sabado: "Purga de anillos de alta y baja en skid.",
                domingo: "Purga de anillos de alta y baja en skid.",
              },
            },
            {
              id: "tmp_turno1_2_4",
              actividad: {
                lunes: "Realizar inspección e inventario de herramienta.",
                martes: "Realizar inspección e inventario de herramienta.",
                miercoles: "Realizar inspección e inventario de herramienta.",
                jueves: "Realizar inspección e inventario de herramienta.",
                viernes: "Realizar inspección e inventario de herramienta.",
                sabado: "Realizar inspección e inventario de herramienta.",
                domingo: "Realizar inspección e inventario de herramienta.",
              },
            },
          ],
        },
      ],
    },
    {
      id: "turno2",
      nombre: "Turno 2",
      horaInicio: "14:00",
      horaFin: "22:00",
      checkpoints: [
        {
          hora: "14:00",
          bloques: [
            {
              id: "tmp_turno2_1_1",
              actividad: {
                lunes: "Primer piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras. Barrer el piso, organizar desorden y sacar el polvo (una vez al mes lavar con hidro lavadora), limpieza e inspección de señalización, camilla y extintores",
                martes: "Segundo piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras (orden y aseo de oficina) barrer segundo piso, organizar herramienta e estantería, limpieza e inspección de extintores, señalización, camilla y botiquines",
                miercoles: "Primer piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras. Barrer el piso, organizar desorden y sacar el polvo (una vez al mes lavar con hidro lavadora), limpieza e inspección de señalización, camilla y extintores",
                jueves: "Segundo piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras (orden y aseo de oficina) barrer segundo piso, organizar herramienta e estantería, limpieza e inspección de extintores, señalización, camilla y botiquines",
                viernes: "Primer piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras. Barrer el piso, organizar desorden y sacar el polvo (una vez al mes lavar con hidro lavadora), limpieza e inspección de señalización, camilla y extintores",
                sabado: "Segundo piso: Lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras (orden y aseo de oficina) barrer segundo piso, organizar herramienta e estantería, limpieza e inspección de extintores, señalización, camilla y botiquines",
                domingo: "Tercer piso: disposición de basura en el punto de acopio, lavar piso con hidro lavadora, limpiar Drycooler por fuera, limpieza e inspección de extintores y señalización.",
              },
            },
          ],
        },
        {
          hora: "18:00",
          bloques: [
            {
              id: "tmp_turno2_2_1",
              actividad: {
                lunes: "Inspección de sustancias químicas incluye (orden y aseo, limpieza de diques, gabinete ordenado y limpio)",
                martes: "Limpieza de área de decorado (barrer, recoger basura, desorden, etc.) además de compresores, secadores y filtros. Revisión de condensados, revisión de fugas, revisión interna de equipos, limpieza de radiador), limpieza e inspección de señalización, extintor y camilla.",
                miercoles: "Inspección de sustancias químicas incluye (orden y aseo, limpieza de diques, gabinete ordenado y limpio)",
                jueves: "Limpieza de área de decorado (barrer, recoger basura, desorden, etc.) además de compresores, secadores y filtros. Revisión de condensados, revisión de fugas, revisión interna de equipos, limpieza de radiador), limpieza e inspección de señalización, extintor y camilla.",
                viernes: "Inspección de sustancias químicas incluye (orden y aseo, limpieza de diques, gabinete ordenado y limpio)",
                sabado: "Limpieza de área de decorado (barrer, recoger basura, desorden, etc.) además de compresores, secadores y filtros. Revisión de condensados, revisión de fugas, revisión interna de equipos, limpieza de radiador), limpieza e inspección de señalización, extintor y camilla.",
                domingo: "Retiro de filtros de pared de segundo piso, instalación de mallas de repuesto.",
              },
            },
            {
              id: "tmp_turno2_2_2",
              actividad: {
                lunes: "Revisión de datos de vibraciones de motores de todo la operación (Drycooler, 3 motores emergencia, 2 moteres decorado, 2 motores bombas de recirculación, motor bomba de filtro",
                viernes: "Revisión y Limpieza de drenajes de pre filtros y post filtros del segundo piso",
                domingo: "Soplado de filtros de pared de segundo piso con aire menor de 30 PSIG",
              },
            },
            {
              id: "tmp_turno2_2_3",
              actividad: {
                domingo: "Lavado de filtros de pared, dejar secar y guardar",
              },
            },
            {
              id: "tmp_turno2_2_4",
              actividad: {
                lunes: "Purga de anillos de alta y baja en skid.",
                martes: "Purga de anillos de alta y baja en skid.",
                miercoles: "Purga de anillos de alta y baja en skid.",
                jueves: "Purga de anillos de alta y baja en skid.",
                viernes: "Purga de anillos de alta y baja en skid.",
                sabado: "Purga de anillos de alta y baja en skid.",
                domingo: "Purga de anillos de alta y baja en skid.",
              },
            },
            {
              id: "tmp_turno2_2_5",
              actividad: {
                lunes: "Realizar inspección e inventario de herramienta.",
                martes: "Realizar inspección e inventario de herramienta.",
                miercoles: "Realizar inspección e inventario de herramienta.",
                jueves: "Realizar inspección e inventario de herramienta.",
                viernes: "Realizar inspección e inventario de herramienta.",
                sabado: "Realizar inspección e inventario de herramienta.",
                domingo: "Realizar inspección e inventario de herramienta.",
              },
            },
            {
              id: "tmp_turno2_2_6",
              actividad: {
                lunes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                martes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                miercoles: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                jueves: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                viernes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                sabado: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                domingo: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
              },
            },
          ],
        },
      ],
    },
    {
      id: "turno3",
      nombre: "Turno 3",
      horaInicio: "22:00",
      horaFin: "06:00",
      checkpoints: [
        {
          hora: "22:00",
          bloques: [
            {
              id: "tmp_turno3_1_1",
              actividad: {
                lunes: "Limpieza general compresores alta y baja del primer piso, inspección y detección de fugas.",
                martes: "Limpieza de secadores de baja y alta: inspección de drenaje de secador, soplado de malla y limpieza interna general, inspección de punto de rocío, inspección de freón y/o fugas internas.",
                miercoles: "Limpieza general compresores alta y baja del primer piso, inspección y detección de fugas.",
                jueves: "Limpieza de secadores de baja y alta: inspección de drenaje de secador, soplado de malla y limpieza interna general, inspección de punto de rocío, inspección de freón y/o fugas internas.",
                viernes: "Limpieza general compresores alta y baja del primer piso, inspección y detección de fugas.",
                sabado: "Limpieza de secadores de baja y alta: inspección de drenaje de secador, soplado de malla y limpieza interna general, inspección de punto de rocío, inspección de freón y/o fugas internas.",
                domingo: "Revisión, inspección y ajuste de tubería del sistema de aire incluye, (tubería de instrumentación, tubería de skid del horno F y E, tubería de emergencia, tubería de decorado y zona fría, tubería de sótano, tanques de sótano, (revisión de torre de cullet, materias primas)",
              },
            },
          ],
        },
        {
          hora: "02:00",
          bloques: [
            {
              id: "tmp_turno3_2_1",
              actividad: {
                lunes: "Inspección de trampas de condensado: anillo de interconexión de alta, anillo de interconexión de baja, drenaje de compresores de alta y baja, prefiltros y post filtros de baja, post filtro de alta, tanques de sótano (alta y baja), tanques de skids (cuarto de ventiladores F1, F2, F3 y skid de horno E), tanques de paletizado y drenajes de decorado.",
                martes: "Limpieza de sala emergencia: barre toda la sala y disposición de basura, compresor NXD 220 y IIR 200HP limpieza externo y interno, secador limpieza, filtros de aire limpieza, generador diésel limpieza interna y externa encender por 5 minutos y revisar funcionamiento, verificación de transferencia eléctrica, revisión de funcionamiento de los equipos y detección de fugas, limpieza e inspección de extintor, camilla y señalización",
                miercoles: "Inspección de trampas de condensado: anillo de interconexión de alta, anillo de interconexión de baja, drenaje de compresores de alta y baja, prefiltros y post filtros de baja, post filtro de alta, tanques de sótano (alta y baja), tanques de skids (cuarto de ventiladores F1, F2, F3 y skid de horno E), tanques de paletizado y drenajes de decorado.",
                jueves: "Limpieza de sala emergencia: barre toda la sala y disposición de basura, compresor NXD 220 y IIR 200HP limpieza externo y interno, secador limpieza, filtros de aire limpieza, generador diésel limpieza interna y externa encender por 5 minutos y revisar funcionamiento, verificación de transferencia eléctrica, revisión de funcionamiento de los equipos y detección de fugas, limpieza e inspección de extintor, camilla y señalización",
                viernes: "Inspección de trampas de condensado: anillo de interconexión de alta, anillo de interconexión de baja, drenaje de compresores de alta y baja, prefiltros y post filtros de baja, post filtro de alta, tanques de sótano (alta y baja), tanques de skids (cuarto de ventiladores F1, F2, F3 y skid de horno E), tanques de paletizado y drenajes de decorado.",
                sabado: "Limpieza de sala emergencia: barre toda la sala y disposición de basura, compresor NXD 220 y IIR 200HP limpieza externo y interno, secador limpieza, filtros de aire limpieza, generador diésel limpieza interna y externa encender por 5 minutos y revisar funcionamiento, verificación de transferencia eléctrica, revisión de funcionamiento de los equipos y detección de fugas, limpieza e inspección de extintor, camilla y señalización",
                domingo: "Inspección y limpieza de bomba sumergible ubicada en el pozo del primer piso",
              },
            },
            {
              id: "tmp_turno3_2_2",
              actividad: {
                lunes: "Inspección, limpieza y prueba de funcionamiento de los drenajes de los compresores de alta y baja revisión de conexión y tubería bien instalada",
                martes: "Limpieza de equipos de instrumentación y sello (compresore y secadores) prender compresor por 5 minutos y revisar funcionamiento de secadores",
                miercoles: "Inspección, limpieza y prueba de funcionamiento de los drenajes de los compresores de alta y baja revisión de conexión y tubería bien instalada",
                jueves: "Limpieza de equipos de instrumentación y sello (compresore y secadores) prender compresor por 5 minutos y revisar funcionamiento de secadores",
                viernes: "Inspección, limpieza y prueba de funcionamiento de los drenajes de los compresores de alta y baja revisión de conexión y tubería bien instalada",
                sabado: "Limpieza de equipos de instrumentación y sello (compresore y secadores) prender compresor por 5 minutos y revisar funcionamiento de secadores",
                domingo: "Lavado de tanques de recirculación y lavado de escalera desde el 3 piso hasta el primer piso.",
              },
            },
            {
              id: "tmp_turno3_2_3",
              actividad: {
                lunes: "Purga de anillos de alta y baja en skid.",
                martes: "Purga de anillos de alta y baja en skid.",
                miercoles: "Purga de anillos de alta y baja en skid.",
                jueves: "Purga de anillos de alta y baja en skid.",
                viernes: "Purga de anillos de alta y baja en skid.",
                sabado: "Purga de anillos de alta y baja en skid.",
                domingo: "Purga de anillos de alta y baja en skid.",
              },
            },
            {
              id: "tmp_turno3_2_4",
              actividad: {
                lunes: "Realizar inspección e inventario de herramienta.",
                martes: "Realizar inspección e inventario de herramienta.",
                miercoles: "Realizar inspección e inventario de herramienta.",
                jueves: "Realizar inspección e inventario de herramienta.",
                viernes: "Realizar inspección e inventario de herramienta.",
                sabado: "Realizar inspección e inventario de herramienta.",
                domingo: "Realizar inspección e inventario de herramienta.",
              },
            },
            {
              id: "tmp_turno3_2_5",
              actividad: {
                lunes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                martes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                miercoles: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                jueves: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                viernes: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                sabado: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
                domingo: "Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).",
              },
            },
          ],
        },
      ],
    },
  ],
};

/** Las actividades de una fila que cambian según el día: { 'lunes jueves':
 *  texto, martes: texto }. El día que no esté no tiene esa actividad. */
function _porDias(grupos) {
  return Object.fromEntries(Object.entries(grupos).flatMap(([dias, texto]) => dias.split(' ').map(d => [d, texto])));
}

/* ══════════════════════════════════════════════
   CRONOGRAMA DE ZIPAQUIRÁ (desde el 29/12/2026)
   Transcrito del documento "Cronograma de actividades operación Falcon
   Actualizado" (diciembre de 2026), con la ortografía corregida. Vuelve la
   limpieza de filtros primarios, que se hace en alturas y con su permiso.

   Las filas que ya estaban en el temporal conservan su id (tmp_…): así lo que
   se marque con una app sin actualizar cuenta en la misma actividad.
══════════════════════════════════════════════ */
const CRONOGRAMA_ZIPAQUIRA = (() => {
  const revision = 'Y revisión de datos en la plataforma de ATERA y SCADA';
  const drycooler = n => `Limpieza de Drycooler ${n}: lavado de mallas por todas las caras, lavado de radiadores por todas las caras (precaución con la presión de la hidrolavadora), limpieza de filtro del entálpico y adiabático, limpieza de electroválvulas de aspersores, limpieza y destape de aspersores internos y externos, limpieza e inspección de desaireadores internos, sacar con aspiradora el barro de la bandeja interna.`;
  return {
    nota: 'Encender el compresor portátil 1 una vez por semana durante 5 minutos para verificar su funcionamiento. Encender la planta eléctrica una vez al mes durante 5 minutos para verificar su buen funcionamiento. Si hay alguna emergencia durante este tiempo, no es necesario volver a verificar el funcionamiento.',
    turnos: [
      {
        id: 'turno1', nombre: 'Turno 1', horaInicio: '06:00', horaFin: '14:00',
        checkpoints: [
          { hora: '06:00', revision, bloques: [
            { id: 'tmp_turno1_1_1', actividad: _rep7('Inspección de aspersores de drycooler tapados (destapar y dejar funcionando).') },
            { id: 'tmp_turno1_1_2', actividad: _rep7('Limpieza de filtros de bomba de recirculación y filtros externos, realizar limpieza e inspección de tablero de control y cambio de guata.') },
            { id: 'tmp_turno1_1_3', actividad: _rep7('Retro lavado de los dos filtros azules y limpieza e inspección de bomba, siguiendo el procedimiento.') },
          ] },
          { hora: '10:00', revision, bloques: [
            { id: 'tmp_turno1_2_1', actividad: _porDias({
              'lunes miercoles viernes': 'Limpieza de filtros primarios compresores de baja y alta, cambio de guata, limpieza de caja de filtración externa (no soplar los filtros a más de 30 PSIG, de adentro hacia afuera). Los filtros no se deben cambiar de posición: los mismos que se quitan se vuelven a colocar en el mismo equipo. Recordar firmar permisos de alturas y toma de signos; en caso de caer un festivo, tratar de que los permisos queden al día, y la toma de signos la realizan con su compañero de turno registrándolo en el formato.',
              martes: drycooler(1), jueves: drycooler(2), sabado: drycooler(3), domingo: drycooler(4),
            }) },
            { id: 'tmp_turno1_2_2', actividad: _porDias({
              'lunes jueves': 'Inspección de filtros de condensados de instrumentación de los compresores de alta y baja (limpieza de drenajes).',
              'martes viernes': 'Inspección de contactores y controladores de todos los drycooler y revisión de la dirección de los ventiladores.',
              miercoles: 'Revisión de válvulas de todo el sistema de agua.',
              sabado: 'Encender compresor portátil y compresor de instrumentación por 5 minutos, revisar su funcionamiento.',
              domingo: 'Inspección de sistemas eléctricos con cámara termográfica; incluye arrancadores, compresores, tableros 440 V de drycooler, secadores y compresores, transformador, tablero de emergencia con transferencia, tablero de decorado y tablero de drycooler.',
            }) },
          ] },
        ],
      },
      {
        id: 'turno2', nombre: 'Turno 2', horaInicio: '14:00', horaFin: '22:00',
        checkpoints: [
          { hora: '14:00', revision, bloques: [
            { id: 'tmp_turno2_1_1', actividad: _porDias({
              'lunes miercoles jueves viernes': 'Primer piso: lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras. Barrer el piso, organizar desorden y sacar el polvo (una vez al mes lavar con hidrolavadora), limpieza e inspección de señalización, camilla y extintores.',
              'martes sabado': 'Segundo piso: lavado de canecas de basura, cambio de bolsa y disposición de basura en el punto de acopio, ubicación de papeleras (orden y aseo de oficina), barrer segundo piso, organizar herramienta y estantería, limpieza e inspección de extintores, señalización, camilla y botiquines.',
              domingo: 'Tercer piso: disposición de basura en el punto de acopio, lavar piso con hidrolavadora, limpiar Drycooler por fuera, limpieza e inspección de extintores y señalización.',
            }) },
            { id: 'tmp_turno2_1_2', actividad: _porDias({
              'lunes jueves': 'Revisión de la plataforma Sistema Integral de Gestión: completar, llenar, adjuntar evidencias y dar cierre a las órdenes de trabajo pendientes de compresores, secadores o actividades adicionales que se requieran. Si es posible, completar mantenimientos trimestrales, semestrales y anuales.',
              martes: 'Revisión de datos de vibraciones de motores de toda la operación (Drycooler, 3 motores emergencia, 2 motores decorado, 2 motores bombas de recirculación, motor bomba de filtro).',
              sabado: 'Revisión de datos de vibraciones de motores de toda la operación (bombas de vacío).',
            }) },
          ] },
          { hora: '18:00', revision, bloques: [
            { id: 'tmp_turno2_2_1', actividad: _porDias({
              'lunes miercoles viernes': 'Inspección de sustancias químicas; incluye orden y aseo, limpieza de diques, gabinete ordenado y limpio.',
              'martes jueves sabado': 'Limpieza de área de decorado (barrer, recoger basura, desorden, etc.), además de compresores, secadores y filtros: revisión de condensados, revisión de fugas, revisión interna de equipos, limpieza de radiador, limpieza e inspección de señalización, extintor y camilla.',
              domingo: 'Retiro de filtros de pared de segundo piso, instalación de mallas de repuesto.',
            }) },
            { id: 'tmp_turno2_2_2', actividad: _porDias({
              viernes: 'Revisión y limpieza de drenajes de pre filtros y post filtros del segundo piso.',
              domingo: 'Soplado de filtros de pared de segundo piso con aire menor de 30 PSIG',
            }) },
            { id: 'tmp_turno2_2_3', actividad: { domingo: 'Lavado de filtros de pared, dejar secar y guardar' } },
          ] },
        ],
      },
      {
        id: 'turno3', nombre: 'Turno 3', horaInicio: '22:00', horaFin: '06:00',
        checkpoints: [
          { hora: '22:00', revision, bloques: [
            { id: 'tmp_turno3_1_1', actividad: _porDias({
              'lunes miercoles viernes': 'Limpieza general compresores alta y baja del primer piso, inspección y detección de fugas.',
              'martes jueves sabado': 'Limpieza de secadores de baja y alta: inspección de drenaje de secador, soplado de malla y limpieza interna general, inspección de punto de rocío, inspección de freón y/o fugas internas.',
              domingo: 'Revisión, inspección y ajuste de tubería del sistema de aire; incluye tubería de instrumentación, tubería de skid del horno F y E, tubería de emergencia, tubería de decorado y zona fría, tubería de sótano, tanques de sótano (revisión de torre de cullet, materias primas).',
            }) },
          ] },
          { hora: '02:00', revision, bloques: [
            { id: 'tmp_turno3_2_1', actividad: _porDias({
              'lunes miercoles viernes': 'Inspección de trampas de condensado: anillo de interconexión de alta, anillo de interconexión de baja, drenaje de compresores de alta y baja, prefiltros y post filtros de baja, post filtro de alta, tanques de sótano (alta y baja), tanques de skids (cuarto de ventiladores F1, F2, F3 y skid de horno E), tanques de paletizado y drenajes de decorado.',
              'martes jueves sabado': 'Limpieza de sala emergencia: barrer toda la sala y disposición de basura, compresor NXD 220 y IIR 200HP limpieza externa e interna, limpieza de secador, limpieza de filtros de aire, generador diésel limpieza interna y externa, encender por 5 minutos y revisar funcionamiento, verificación de transferencia eléctrica, revisión de funcionamiento de los equipos y detección de fugas, limpieza e inspección de extintor, camilla y señalización.',
              domingo: 'Inspección y limpieza de bomba sumergible ubicada en el pozo del primer piso.',
            }) },
            { id: 'tmp_turno3_2_2', actividad: _porDias({
              'lunes miercoles viernes': 'Inspección, limpieza y prueba de funcionamiento de los drenajes de los compresores de alta y baja, revisión de conexión y tubería bien instalada.',
              'martes jueves sabado': 'Limpieza de equipos de instrumentación y sello (compresores y secadores), prender compresor por 5 minutos y revisar funcionamiento de secadores.',
              domingo: 'Lavado de tanques de recirculación y lavado de escalera desde el tercer piso hasta el primer piso.',
            }) },
          ] },
        ],
      },
    ],
  };
})();

/** El cronograma de cada sede. Es también el que dice si la sede tiene
 *  cronograma y cuáles son sus turnos. */
const CRONOGRAMA_POR_SEDE = {
  zipaquira: CRONOGRAMA_ZIPAQUIRA,
  // soacha:    CRONOGRAMA_SOACHA,    // ← pendiente: agregar cuando tengamos su cronograma real
  // antioquia: CRONOGRAMA_ANTIOQUIA, // ← pendiente: agregar cuando tengamos su cronograma real
  // mexico:    CRONOGRAMA_MEXICO,    // ← pendiente: agregar cuando tengamos su cronograma real
  // peru:      CRONOGRAMA_PERU,      // ← pendiente: agregar cuando tengamos su cronograma real
};

/* Cuando el cronograma de una sede cambia, el anterior no se corrige: se
   agrega el nuevo aquí, de primero, con la fecha desde la que rige. Los días
   ya trabajados (consulta, informe y Dashboard) se siguen viendo con el suyo.
   El que no tiene fecha solo sale donde se marcaron sus actividades. */
const CRONOGRAMAS_POR_FECHA = {
  zipaquira: [
    { desde: '2026-12-29', cronograma: CRONOGRAMA_ZIPAQUIRA },
    { desde: '', cronograma: CRONOGRAMA_ZIPAQUIRA_TEMPORAL },
    { cronograma: CRONOGRAMA_ZIPAQUIRA_INICIAL },
  ],
};

/** Los cronogramas que ha tenido la sede, empezando por el de esa fecha. */
function _cronogramasDesde(sede, fecha) {
  const lista = CRONOGRAMAS_POR_FECHA[sede] || (CRONOGRAMA_POR_SEDE[sede] ? [{ desde: '', cronograma: CRONOGRAMA_POR_SEDE[sede] }] : []);
  const suyo = lista.find(v => v.desde !== undefined && fecha >= v.desde);
  return (suyo ? [suyo] : []).concat(lista.filter(v => v !== suyo)).map(v => v.cronograma);
}

/** El cronograma de la sede en esa fecha, o null si no tiene. Con lo marcado
 *  ese día ({ actividadId: … }), el que tenga esas actividades. */
function _cronogramaDeFecha(sede, fecha, registros = {}) {
  const lista = _cronogramasDesde(sede, fecha), marcado = b => b.id in registros;
  return lista.find(c => c.turnos.some(t => t.checkpoints.some(cp => cp.bloques.some(marcado)))) || lista[0] || null;
}

const PROCEDIMIENTOS_ACTIVIDADES = {
  1: "1. Identificar los aspersores con obstrucción (spray irregular, desviado o nulo).\n2. Desmontar el puente o rampa de aspersores con cuidado de no dañar roscas, empaques ni tuberías. Colocar las piezas en orden para facilitar el reensamble.\n3. Inspeccionar visualmente cada boquilla para identificar el tipo de obstrucción: sedimento, incrustación calcárea, biofilm o suciedad externa.\n4. Destapar el orificio de la boquilla con una aguja de limpieza calibrada, insertándola sin forzar y sin ampliar el orificio. Si no hay aguja, usar un alambre delgado y blando, nunca una pieza dura que raye el orificio.\n5. Verificar que cada boquilla tenga su dispersor (difusor o deflector), que esté bien asentado y sin daños. Reemplazar los que falten, estén rotos o deformados.\n6. Probar el flujo antes de reinstalar para confirmar que el paso está libre.\n7. Reensamblar el puente, apretando sin exceso.\n8. Prueba funcional: retirar el bloqueo, abrir el agua gradualmente y verificar:\n   • Patrón de aspersión uniforme y en la dirección correcta.\n   • Ausencia de fugas.\n   • Que el agua no caiga en zonas no previstas.\n9. Orden y limpieza: retirar herramientas y residuos, y dejar el área organizada.",
  2: "1. Apagar la bomba a intervenir desde el control.\n2. Cerrar las llaves de entrada y salida del tanque filtrante.\n3. Despresurizar abriendo la llave de la válvula ubicada en la tapa del tanque filtrante.\n4. Drenar el tanque abriendo la llave inferior, recolectando el agua en el recipiente para evitar desperdicio y derrames.\n5. Retirar la abrazadera, el resorte y el filtro, verificando el orden y posición de cada pieza para facilitar el reensamble.\n6. Inspeccionar el filtro y el tanque por dentro: buscar sedimento excesivo, daños en la malla, deformaciones o signos de corrosión.\n7. Lavar el filtro con hidrolavadora hasta eliminar todo el sedimento visible, revisando que la malla no esté rota ni deformada.\n8. Verificar el estado de la guata: si está saturada, deteriorada o rota, retirarla y reemplazarla por una nueva del calibre/tamaño correspondiente.\n9. Inspeccionar visualmente el tablero: ausencia de humedad, conexiones sueltas, cables sulfatados o sobrecalentados, indicadores de falla.\n10. Verificar el estado de contactores, breakers y señalización (luces piloto, selector manual/automático).\n11. Registrar cualquier anomalía encontrada y reportarla al área de mantenimiento eléctrico si se requiere intervención adicional (esta actividad no incluye reparación eléctrica).\n12. Instalar el filtro limpio (o nuevo) junto con la guata, el resorte y la base del filtro en su posición correcta.\n13. Colocar y asegurar firmemente la abrazadera del tanque filtrante, verificando que quede bien ajustada para evitar fugas.\n14. Cerrar la llave de purga de la tapa y la llave inferior de drenaje.\n15. Retirar el bloqueo (LOTO) solo cuando el área esté despejada y segura.\n16. Abrir gradualmente las llaves de entrada y salida del tanque filtrante.\n17. Encender la bomba desde el control y verificar:\n   • Ausencia de fugas en la abrazadera y en las uniones.\n   • Presión normal de operación.\n   • Funcionamiento correcto del tablero de control (arranque, indicadores).",
  3: "1. Apagar la bomba de recirculación desde el control.\n2. Verificar la posición normal de las válvulas antes de iniciar.\n3. Colocar la válvula selectora del filtro en posición de \"Retrolavado / Backwash\".\n4. Encender la bomba (si el retrolavado se realiza con la bomba en marcha, según diseño del sistema) y dejar correr el agua en reversa a través del lecho filtrante.\n5. Observar el agua de retrolavado a través del visor (si el filtro cuenta con uno) hasta que salga clara, indicando que el sedimento fue evacuado.\n6. Apagar la bomba (si aplica) y regresar la válvula selectora a la posición normal de \"Filtrado / Servicio\".\n7. Realizar un enjuague breve (si el sistema lo contempla) antes de dejar el filtro en operación normal, para eliminar restos de sedimento residual.\n8. Repetir los pasos 2 a 7 para el segundo filtro azul.\n9. Limpiar externamente la bomba: carcasa, base y zona de acoples, retirando polvo, grasa o sedimento.\n10. Inspeccionar visualmente el estado del acople, prensaestopas o sello mecánico: ausencia de fugas por el eje.\n11. Verificar el estado de las conexiones eléctricas del motor (sin humedad, corrosión ni daños en el cableado).\n12. Verificar el nivel de vibración y ruido normal durante la operación (comparar con el comportamiento habitual del equipo).",
  4: "1. Firmar el permiso de trabajo en alturas antes de iniciar. Si el día cae festivo, gestionar que el permiso quede al día antes del trabajo.\n2. Realizar la toma de signos vitales con el compañero de turno y registrarla en el formato correspondiente.\n3. Diligenciar el formato de inspección de escalera.\n4. Verificar el equipo de alturas y realizar la inspección del arnés (costuras, mosquetones, línea de vida, fecha de vigencia).\n5. Tomar como referencia un filtro primario para medir y cortar la guata a la medida exacta del filtro (repetir el corte para las 4 caras si las medidas difieren).\n6. Confirmar el cumplimiento de la norma de trabajo en alturas: EPP completo, arnés bien colocado y enganchado a punto fijo de anclaje certificado, escalera bien ubicada y asegurada.\n7. Identificar el filtro primario y su posición antes de extraerlo (para garantizar que regrese al mismo lugar).\n8. Extraer el filtro primario de su posición.\n9. Remover la guata usada del filtro extraído y depositarla en bolsa negra.\n10. Trasladarse a la zona autorizada para el soplado de filtros, con todos los EPP puestos, incluyendo mascarilla con filtro para partículas.\n11. Soplar el filtro de adentro hacia afuera a una presión máxima de 30 PSIG, hasta eliminar las partículas visibles.\n12. Colocar la guata nueva, ya cortada y limpia, en el filtro primario libre de partículas.\n13. Inspeccionar la cavidad de admisión (antes de reinstalar) y verificar que esté libre de mugre, basura u otros elementos que puedan causar obstrucción.\n14. Limpiar con trapo la cavidad de admisión.\n15. Reinstalar el filtro primario en la misma posición de donde fue extraído (nunca en otra cara o equipo).\n16. Verificar y asegurar los seguros laterales de la tapa.\n17. Limpiar con trapo la parte exterior de la admisión.\n18. Repetir los pasos 7 a 17 para cada una de las 4 caras de la admisión.",
  5: "1. Dirigirse a la zona de generación.\n2. Identificar la instrumentación correspondiente a los compresores de alta y de baja presión (líneas, válvulas, filtros de condensado y trampas de cada equipo).\n3. Purgar la línea de aire de instrumentación desde la válvula de 1 pulgada.\n4. Abrir la válvula gradualmente y de forma controlada.\n5. Dejar purgar hasta observar salida de aire limpio, sin arrastre de agua o suciedad.\n6. Cerrar la válvula al finalizar.\n7. Purgar / abrir el filtro de la válvula BOV (Blow-Off Valve).\n8. Verificar la posición correcta de purga o apertura según el diseño del filtro.\n9. Drenar el condensado o partículas acumuladas.\n10. Cerrar o restablecer la condición normal del filtro al finalizar.\n11. Activar cada trampa de forma manual.\n12. Verificar que se libere el condensado acumulado (agua) hasta obtener salida de aire limpio.\n13. Dejar la trampa en su posición normal de operación al finalizar.\n14. Exclusivo para compresores de baja: purgar el regulador de vacío:\n   • Ubicar la válvula o punto de purga del regulador de vacío.\n   • Purgar de forma controlada hasta evacuar el condensado o aire con humedad acumulada.\n   • Cerrar y dejar el regulador en su posición normal de operación.",
  6: "1. Recoger las bolsas de basura de cada caneca del primer piso.\n2. Trasladar las bolsas al punto de acopio autorizado para su disposición.\n3. Lavar las canecas de basura, retirando residuos adheridos y malos olores.\n4. Secar las canecas antes de instalar la bolsa nueva (si aplica).\n5. Colocar bolsa nueva en cada caneca.\n6. Ubicar cada caneca/papelera en su lugar correspondiente según la distribución establecida del piso.\n7. Barrer el piso del primer piso en su totalidad, incluyendo zonas de difícil acceso (esquinas, debajo de muebles).\n8. Organizar el desorden: acomodar objetos fuera de lugar, materiales o elementos que obstaculicen el área.\n9. Sacar el polvo de superficies, muebles, marcos y zonas de acumulación.\n10. Lavado con hidrolavadora: realizar una vez al mes, cubriendo el área definida, dejando secar o señalizando piso húmedo hasta que se seque.\n11. Limpiar la señalización (avisos, rutas de evacuación, señales de seguridad), retirando polvo o suciedad que impida su visibilidad.\n12. Inspeccionar la señalización: verificar que esté completa, legible, bien fijada y sin daños. Reportar la que esté deteriorada o faltante.\n13. Limpiar la camilla de emergencia (superficie, correas, estructura).\n14. Inspeccionar la camilla: verificar que esté completa (correas, inmovilizadores), en buen estado y en su ubicación designada.\n15. Limpiar el o los extintores (carcasa, manguera, manómetro) sin obstruir la lectura del manómetro.\n16. Inspeccionar cada extintor:\n   • Sello y pasador en su lugar.\n   • Fecha de vigencia de recarga vigente.\n   • Señalización y acceso libre al extintor.\n   • Soporte o gabinete en buen estado.",
  7: "1. Verificar las hojas de seguridad (HDS) de las sustancias presentes antes de manipular cualquier derrame o remanente.\n2. Confirmar que no haya incompatibilidad entre sustancias almacenadas cerca entre sí.\n3. Señalizar el área si se requiere limpieza con agua o líquidos.\n4. Revisar que cada sustancia química esté ubicada en su lugar correspondiente, según su clasificación y compatibilidad (no mezclar incompatibles).\n5. Retirar empaques vacíos, cartón, plástico u otros elementos que generen desorden en el área.\n6. Barrer y limpiar el piso del área de almacenamiento, eliminando polvo, residuos secos o suciedad.\n7. Organizar los envases: tapas bien cerradas, etiquetas visibles y legibles, sin envases apilados de forma insegura.\n8. Inspeccionar el dique de contención: verificar que esté libre de grietas, en buen estado estructural y sin acumulación de líquidos.\n9. Retirar cualquier remanente de sustancia, agua estancada o material extraño del dique, usando material absorbente si hay presencia de químico.\n10. Limpiar las paredes y el piso del dique con los elementos adecuados según el tipo de sustancia almacenada.\n11. Disponer el material absorbente usado y los residuos según el plan de manejo de residuos peligrosos, si aplica.\n12. Verificar que la capacidad de contención del dique no esté reducida por objetos u obstrucciones.\n13. Verificar que el gabinete esté cerrado, señalizado y rotulado correctamente (pictogramas de riesgo, nombre de sustancias).\n14. Limpiar el interior y exterior del gabinete, retirando polvo, derrames secos o suciedad.\n15. Organizar las sustancias dentro del gabinete respetando la compatibilidad química (separar incompatibles).\n16. Inspeccionar el estado físico del gabinete: bisagras, cerradura, ventilación (si aplica) y ausencia de corrosión o daños.\n17. Verificar la disponibilidad de la hoja de seguridad (HDS) de cada sustancia almacenada en el gabinete.",
  8: "1. Tener a mano el listado de motores a revisar: drycoolers, 3 motores de emergencia, 2 motores de decorado, 2 motores de bombas de recirculación y motor de bomba de filtro; los sábados, las bombas de vacío.\n2. Verificar que el medidor/analizador de vibraciones esté cargado y en buen estado.\n3. Con el motor en operación normal, tomar la lectura en los puntos de medición definidos (rodamiento lado acople y lado libre, en dirección horizontal, vertical y axial).\n4. Mantener distancia segura de partes móviles durante la medición; no retirar guardas de seguridad.\n5. Registrar los valores en el formato correspondiente, con fecha, hora y condición de operación del equipo.\n6. Comparar los valores obtenidos con los datos históricos y los límites de alarma establecidos.\n7. Verificar además temperatura del motor, ruidos anormales y estado de anclajes y tornillería de la base.\n8. Reportar los motores con valores fuera de rango o con tendencia creciente para su análisis y programación de mantenimiento.",
  9: "1. Retirar polvo, grasa y suciedad acumulada en la carcasa externa del compresor con trapo, paño o aspiradora.\n2. Limpiar rejillas de ventilación, radiadores y zonas de enfriamiento, asegurando que no queden obstruidas por polvo o suciedad (esto favorece la disipación de calor).\n3. Limpiar el área alrededor de la base del compresor: piso libre de aceite, agua o residuos.\n4. Organizar el entorno inmediato del equipo (retirar objetos, herramientas o materiales que no correspondan al área).\n5. Limpiar tablero de control externo, indicadores y visores (manómetros, termómetros), sin afectar su legibilidad ni componentes internos.\n6. Recorrer el equipo verificando el estado general: tornillería, guardas de seguridad, soportes y estructura.\n7. Verificar el estado de mangueras, tuberías, uniones y conexiones (sin grietas, deformaciones ni corrosión visible).\n8. Revisar niveles de aceite (si aplica) y su apariencia (color, presencia de agua o espuma).\n9. Verificar indicadores del tablero: presión, temperatura, horas de operación, alarmas activas.\n10. Inspeccionar visualmente puntos críticos: uniones, racores, válvulas, sellos y empaques, buscando manchas de aceite, humedad o goteo.\n11. Aplicar solución jabonosa en puntos sospechosos de fuga de aire (uniones, roscas, válvulas) y observar la formación de burbujas como indicador de fuga.\n12. Verificar posibles fugas de aceite en la base del compresor, cárter, sellos del motor y compresor.\n13. Verificar posibles fugas de agua en líneas de enfriamiento, drenajes y conexiones hidráulicas (si aplica).\n14. Marcar y registrar cualquier fuga encontrada, indicando ubicación exacta, tipo de fuga (aire/aceite/agua) y severidad (leve, moderada, crítica).",
  10: "1. Lavar las mallas por todas las caras del drycooler con hidrolavadora, retirando polvo, insectos, hojas y sedimento acumulado.\n2. Verificar que la malla quede libre de obstrucciones y sin roturas; reportar si requiere reemplazo.\n3. Lavar los radiadores por todas las caras, usando presión controlada y boquilla de abanico, en dirección perpendicular a las aletas (nunca en ángulo que las doble).\n4. Verificar visualmente que las aletas no queden dobladas, aplastadas ni obstruidas tras el lavado.\n5. Retirar el filtro del sistema entálpico y del sistema adiabático.\n6. Limpiar cada filtro (lavado con agua o hidrolavadora a baja presión según el tipo de material).\n7. Verificar el estado del filtro (roturas, saturación); reemplazar si ya no es funcional.\n8. Reinstalar cada filtro en su posición correspondiente.\n9. Limpiar externamente las electroválvulas (polvo, sedimento, corrosión superficial).\n10. Verificar el funcionamiento (apertura/cierre) y ausencia de fugas en la conexión.\n11. Reportar cualquier electroválvula que no accione correctamente para revisión eléctrica/mecánica.\n12. Limpiar y destapar los aspersores internos y externos, verificando cada boquilla y su dispersor (ver actividad 1 para el detalle de esta tarea).\n13. Verificar patrón de aspersión uniforme tras la limpieza.\n14. Limpiar los desaireadores internos, retirando sedimento, incrustación o suciedad acumulada.\n15. Inspeccionar su estado físico (deformaciones, obstrucciones, daños) y funcionamiento.\n16. Aspirar con aspiradora industrial el barro y sedimento acumulado en la bandeja interna.\n17. Verificar que la bandeja quede libre de sedimento y que el drenaje no esté obstruido.\n18. Ubicar los 4 drenajes del drycooler.\n19. Desmontar cada uno de los 4 drenajes, colocando las piezas (tapones, empaques, abrazaderas) en orden para facilitar el reensamble.\n20. Limpiar cada drenaje y su ducto de salida, retirando sedimento, barro o material que pueda causar obstrucción.\n21. Verificar el estado de empaques u O-rings de cada drenaje; reemplazar los que estén deteriorados.\n22. Reinstalar cada uno de los 4 drenajes, asegurando que queden bien fijos y sin fugas.",
  11: "1. Abrir el tablero de control del drycooler (con las precauciones de riesgo eléctrico correspondientes).\n2. Inspeccionar visualmente cada contactor: ausencia de sulfatación, quemaduras, deformación o decoloración en los contactos y bornes.\n3. Verificar el ajuste (torque) de los bornes de conexión; reportar conexiones flojas.\n4. Medir temperatura con termómetro infrarrojo en los contactores bajo carga (si es posible y seguro), identificando puntos calientes anormales.\n5. Escuchar el funcionamiento del contactor durante el arranque (zumbido excesivo o ruido anormal indica posible falla).\n6. Verificar el estado físico de la bobina y del mecanismo de accionamiento (sin daños visibles).\n7. Verificar que el controlador encienda y muestre parámetros correctamente (pantalla, indicadores LED).\n8. Revisar que no existan alarmas o fallas activas sin atender en el controlador.\n9. Verificar los parámetros de operación configurados (setpoints de temperatura, presión, velocidad) según los valores de diseño del sistema.\n10. Inspeccionar las conexiones del controlador (cableado, borneras) sin daños ni sulfatación.\n11. Registrar cualquier anomalía, alarma o falla encontrada para su corrección.\n12. Verificar la posición de las aspas y el sentido de giro esperado según la flecha o indicación del fabricante en la carcasa del ventilador.\n13. Energizar brevemente el ventilador (con el área despejada y personal alejado de las aspas) para observar el sentido real de giro.\n14. Comparar el sentido de giro observado contra el sentido correcto especificado por el fabricante.\n15. Verificar el flujo de aire generado (debe ser en la dirección de diseño: succión o impulsión según corresponda al drycooler).\n16. Si el giro es incorrecto, reportar de inmediato para corrección de fases (no corregir en campo si no se cuenta con la autorización o competencia para intervención eléctrica).",
  12: "1. Recoger las bolsas de basura de cada caneca del segundo piso, incluyendo las de oficina.\n2. Trasladar las bolsas al punto de acopio autorizado para su disposición.\n3. Lavar las canecas de basura, retirando residuos adheridos y malos olores.\n4. Secar las canecas antes de instalar la bolsa nueva.\n5. Colocar bolsa nueva en cada caneca.\n6. Ubicar cada caneca/papelera en su lugar correspondiente según la distribución establecida del piso.\n7. Ordenar la oficina: papeles, documentos y elementos de escritorio en su lugar correspondiente.\n8. Sacudir el polvo de escritorios, sillas, archivadores y superficies.\n9. Verificar que no haya cables sueltos, objetos apilados de forma insegura o elementos obstruyendo pasillos y salidas.\n10. Barrer el piso del segundo piso en su totalidad, incluyendo zonas de difícil acceso.\n11. Organizar la herramienta: ubicar cada herramienta en su lugar o gabinete correspondiente, verificando que estén completas y en buen estado.\n12. Organizar la estantería: acomodar los elementos de forma ordenada, sin sobrecarga, con los objetos pesados en la parte baja.\n13. Retirar cualquier elemento innecesario, dañado o fuera de lugar del área.\n14. Limpiar cada extintor (carcasa, manguera, manómetro) sin obstruir la lectura del manómetro.\n15. Inspeccionar cada extintor:\n   • Sello y pasador en su lugar.\n   • Fecha de vigencia de recarga vigente.\n   • Señalización y acceso libre al extintor.\n   • Soporte o gabinete en buen estado.\n16. Limpiar la señalización (avisos, rutas de evacuación, señales de seguridad), retirando polvo o suciedad.\n17. Inspeccionar que la señalización esté completa, legible, bien fijada y sin daños. Reportar la que esté deteriorada o faltante.\n18. Limpiar la camilla de emergencia (superficie, correas, estructura).\n19. Inspeccionar que la camilla esté completa (correas, inmovilizadores), en buen estado y en su ubicación designada.\n20. Limpiar externamente el botiquín.\n21. Inspeccionar su contenido: verificar existencias completas según el listado establecido y fechas de vencimiento de insumos; reponer o reportar faltantes.\n22. Verificar que el botiquín esté correctamente ubicado, señalizado y de fácil acceso.",
  13: "1. Barrer el piso del área de decorado en su totalidad, incluyendo zonas de difícil acceso.\n2. Recoger la basura generada en el área y disponerla en el punto de acopio autorizado.\n3. Organizar el desorden: retirar materiales, empaques o elementos fuera de lugar que obstruyan el área o representen riesgo.\n4. Sacudir el polvo de superficies, mesas de trabajo y estructuras cercanas a los equipos.\n5. Limpiar externamente compresores y secadores: retirar polvo, grasa y suciedad de la carcasa.\n6. Limpiar rejillas de ventilación y zonas de enfriamiento, asegurando que no estén obstruidas.\n7. Limpiar o cambiar la guata o elemento filtrante de rejillas de ventilación y zonas de enfriamiento.\n8. Limpiar el tablero de control externo, indicadores y visores, sin afectar componentes internos.\n9. Inspeccionar visualmente uniones, racores, válvulas y conexiones de aire, buscando manchas de aceite, humedad o goteo.\n10. Verificar posibles fugas de aceite en la base y sellos de los equipos.\n11. Registrar cualquier fuga encontrada: ubicación, tipo y severidad.\n12. Abrir paneles de acceso según corresponda (con las precauciones de bloqueo si hay riesgo eléctrico o de presión).\n13. Inspeccionar internamente: estado de componentes visibles, ausencia de sedimento excesivo, corrosión o daños.\n14. Verificar niveles de aceite (si aplica) y su apariencia.\n15. Cerrar paneles de acceso asegurando todos los seguros/tornillería.\n16. Limpiar la señalización del área, retirando polvo o suciedad.\n17. Inspeccionar que la señalización esté completa, legible, bien fijada y sin daños.\n18. Limpiar el extintor (carcasa, manguera, manómetro) sin obstruir su lectura.\n19. Inspeccionar el extintor: presión en rango verde, sello y pasador en su lugar, fecha de recarga vigente, acceso libre.\n20. Limpiar la camilla de emergencia (superficie, correas, estructura).\n21. Inspeccionar que la camilla esté completa, en buen estado y en su ubicación designada.",
  14: "1. Verificar el funcionamiento del drenaje de condensado (automático o manual).\n2. Accionar manualmente el drenaje para confirmar que evacúa correctamente el condensado acumulado.\n3. Limpiar el drenaje si presenta obstrucción por sedimento, aceite o suciedad.\n4. Verificar que, tras la limpieza, no quede goteo continuo ni fuga en el drenaje.\n5. Retirar o acceder a la malla/filtro interno del secador según su diseño.\n6. Soplar la malla con presión controlada para eliminar partículas y sedimento acumulado.\n7. Realizar limpieza interna general: retirar polvo, humedad estancada o suciedad visible en el interior del gabinete del secador.\n8. Reinstalar la malla/filtro en su posición correspondiente.\n9. Verificar el valor de punto de rocío indicado en el panel de control o display del secador.\n10. Comparar el valor obtenido contra el rango normal de operación especificado por el fabricante.\n11. Registrar el valor de punto de rocío obtenido y reportar si está fuera de rango.\n12. Inspeccionar visualmente las líneas de refrigerante, conexiones, válvulas y componentes del circuito frigorífico (manchas de aceite, escarcha anormal, corrosión).\n13. Verificar el nivel de carga de freón a través del visor de líquido (si el equipo lo tiene) u otro método disponible.\n14. Registrar cualquier fuga o anomalía detectada, indicando ubicación y severidad.",
  15: "1. Dirigirse al punto correspondiente según el listado (anillo de interconexión, drenaje de compresor, prefiltros/postfiltro, tanque de sótano, tanque de skid, tanque de paletizado o drenaje de decorado).\n2. Identificar la trampa o drenaje a inspeccionar y confirmar a qué equipo o línea pertenece.\n3. Inspeccionar el estado físico de la trampa/drenaje: cuerpo, conexiones, mecanismo (automático o manual).\n4. Verificar ausencia de fugas continuas o goteo permanente en condición normal de cierre.\n5. Verificar el estado de la tubería de entrada y salida (bien soportada, sin fugas en uniones).\n6. Accionar manualmente la trampa/drenaje y confirmar la evacuación de condensado.\n7. Recolectar el condensado purgado en el recipiente para evitar derrames.\n8. Verificar que, tras la purga, el mecanismo cierre completamente sin quedar goteando.\n9. Si el drenaje está obstruido o no evacúa correctamente, desmontar, limpiar el orificio y el cuerpo (retirando sedimento, aceite o suciedad) y reinstalar, verificando empaques/O-rings.\n10. Confirmar el correcto funcionamiento tras la limpieza mediante una nueva prueba de purga.\n11. Registrar el resultado de cada punto inspeccionado (funcionando correctamente / requiere limpieza / requiere reparación).",
  16: "1. Identificar el drenaje correspondiente al compresor a intervenir.\n2. Inspeccionar visualmente el estado físico del drenaje: cuerpo, conexiones, válvula o mecanismo de purga (manual).\n3. Verificar que no existan fugas continuas ni goteo permanente en condición normal de cierre.\n4. Accionar manualmente el drenaje y verificar que evacúe el condensado correctamente.\n5. Confirmar que, tras la purga, el drenaje cierre completamente sin quedar goteando de forma continua.\n6. Verificar que la tubería de entrada y salida del drenaje esté correctamente instalada, sin desniveles que impidan el flujo o generen contrapresión.\n7. Revisar que las conexiones (roscadas o de compresión) estén bien ajustadas, sin fugas.\n8. Verificar que la tubería esté correctamente soportada/asegurada (abrazaderas, soportes), sin tensión ni vibración excesiva.\n9. Confirmar que la tubería de descarga dirija el condensado al punto de disposición correcto (drenaje general, trampa de grasas/aceites, según aplique), sin obstrucciones en el recorrido.",
  17: "1. Barrer toda la sala de emergencia, incluyendo zonas de difícil acceso.\n2. Recoger la basura generada y disponerla en el punto de acopio autorizado.\n3. Organizar el área: retirar objetos o materiales fuera de lugar.\n4. Limpiar externamente cada compresor: carcasa, rejillas de ventilación y radiador, retirando polvo y suciedad.\n5. Limpiar internamente (paneles de acceso, componentes visibles) según el diseño de cada equipo, con las precauciones de bloqueo si hay riesgo eléctrico.\n6. Verificar niveles de aceite y su apariencia.\n7. Limpiar externamente el secador (carcasa, rejillas).\n8. Realizar limpieza interna general del secador según el diseño del equipo.\n9. Limpiar los filtros de aire de los compresores y del secador (retirar, limpiar o soplar a presión controlada, y reinstalar).\n10. Verificar el estado de cada filtro; reemplazar si está saturado o dañado.\n11. Limpiar externamente el generador (carcasa, radiador, tablero).\n12. Limpiar internamente el compartimento del motor, retirando polvo, grasa o residuos, sin afectar componentes eléctricos o electrónicos.\n13. Verificar niveles previos al encendido: combustible, aceite de motor, refrigerante y batería.\n14. Encender el generador y dejarlo funcionar por 5 minutos, con el área despejada de personal cerca de partes móviles.\n15. Revisar durante el encendido:\n   • Arranque correcto y sin ruidos anormales.\n   • Indicadores del tablero (voltaje, frecuencia, presión de aceite, temperatura).\n   • Ausencia de humo excesivo o anormal en el escape.\n   • Ausencia de fugas de combustible, aceite o refrigerante.\n16. Apagar el generador siguiendo el procedimiento normal de parada del fabricante.\n17. Verificar el funcionamiento general de compresores, secador y generador (parámetros normales de presión, temperatura y voltaje).\n18. Inspeccionar uniones, mangueras, conexiones y sellos de los equipos en busca de fugas de aire, aceite, combustible o refrigerante.\n19. Aplicar solución jabonosa en puntos sospechosos de fuga de aire.\n20. Registrar cualquier fuga encontrada: ubicación, tipo y severidad.\n21. Limpiar el extintor (carcasa, manguera, manómetro) e inspeccionar: presión en rango verde, sello y pasador, fecha de recarga vigente, acceso libre.\n22. Limpiar la camilla e inspeccionar que esté completa, en buen estado y en su ubicación.\n23. Limpiar la señalización de la sala e inspeccionar que esté visible, legible y bien fijada.",
  18: "1. Identificar los elementos de instrumentación y sello del compresor y del secador (manómetros, transmisores, sensores, sellos mecánicos, empaques).\n2. Limpiar externamente cada instrumento (manómetros, indicadores, transmisores), retirando polvo y suciedad sin afectar la lectura ni dañar el visor.\n3. Limpiar las zonas de sello (retenedores, empaques, prensaestopas), retirando residuos de aceite, grasa o sedimento acumulado.\n4. Verificar visualmente el estado de los sellos: ausencia de fugas, desgaste excesivo o deterioro.\n5. Verificar que los instrumentos estén bien fijados y sus conexiones ajustadas, sin fugas de aire o líquido en sus tomas.\n6. Verificar que el área esté despejada de personal y elementos cerca de partes móviles.\n7. Encender el compresor y dejarlo funcionar por 5 minutos.\n8. Revisar durante el funcionamiento:\n   • Arranque correcto y sin ruidos anormales.\n   • Indicadores de presión y temperatura en rango normal.\n   • Ausencia de vibración excesiva.\n   • Ausencia de fugas de aire, aceite o agua.\n9. Apagar el compresor siguiendo el procedimiento normal de parada.\n10. Verificar el funcionamiento del secador mientras el compresor está en operación (o inmediatamente después según el diseño del sistema).\n11. Revisar indicadores del secador: punto de rocío, presión, alarmas activas.\n12. Verificar el ciclo normal de operación del secador.\n13. Confirmar que no existan alarmas o fallas activas sin atender.",
  19: "1. Recorrer todo el sistema de agua, verificando que todas las válvulas estén identificadas físicamente (rótulo o etiqueta).\n2. Registrar cualquier válvula sin identificación o con etiqueta ilegible.\n3. Inspeccionar el cuerpo de cada válvula: ausencia de corrosión, grietas, fisuras o deformaciones.\n4. Verificar el estado del vástago, volante o actuador (manual, neumático o eléctrico según el tipo de válvula).\n5. Verificar el estado de las uniones y conexiones (bridas, roscas) adyacentes a la válvula.\n6. Inspeccionar cada válvula y sus conexiones en busca de fugas visibles (goteo, humedad, manchas de sarro por fuga recurrente).\n7. Registrar cualquier fuga encontrada: ubicación, tipo de válvula, severidad (leve, moderada, crítica).",
  20: "1. Ubicar el filtro e identificar su drenaje.\n2. Inspeccionar el estado físico y verificar ausencia de fugas.\n3. Desmontar el drenaje.\n4. Limpiar cuerpo y orificio de purga; revisar empaques/O-rings y reemplazar si están deteriorados.\n5. Reinstalar asegurando que quede fijo y sin fugas.\n6. Verificar que cierre sin goteo continuo.",
  21: "1. Verificar niveles de combustible, aceite y agua/refrigerante (si aplica) antes de encender.\n2. Verificar que el área esté despejada de personal cerca de partes móviles.\n3. Encender el compresor portátil y dejarlo funcionar por 5 minutos.\n4. Revisar durante el funcionamiento:\n   • Arranque correcto y sin ruidos anormales.\n   • Indicadores de presión y temperatura en rango normal.\n   • Ausencia de vibración excesiva.\n   • Ausencia de fugas de aire, aceite o combustible.\n   • Ausencia de humo anormal en el escape.\n5. Apagar el compresor siguiendo el procedimiento normal de parada del fabricante.",
  22: "1. Ubicar el equipo/tablero a inspeccionar según el listado.\n2. Verificar que el equipo esté energizado y bajo carga normal de operación.\n3. Configurar la cámara termográfica.\n4. Arrancadores: inspeccionar bornes, contactos y conexiones de potencia.\n5. Compresores: inspeccionar tablero de control y conexiones de potencia del motor.\n6. Tableros 440 V de drycoolers, secadores y compresores: inspeccionar cada breaker, contactor y barraje.\n7. Transformador: inspeccionar bushings, conexiones de alta y baja tensión, y cuerpo del transformador.\n8. Tablero de emergencia con transferencia: inspeccionar el ATS, conexiones de entrada (red/generador) y salida.\n9. Tablero de decorado: inspeccionar breakers y conexiones de potencia.\n10. Tablero de drycooler: inspeccionar breakers, contactores y conexiones de ventiladores/bombas.",
  23: "1. Recoger la basura generada en el tercer piso.\n2. Trasladar y disponer la basura en el punto de acopio autorizado.\n3. Barrer previamente el piso para retirar sólidos gruesos antes del lavado.\n4. Lavar el piso con hidrolavadora, cubriendo la totalidad del área del tercer piso.\n5. Verificar que no queden residuos de sedimento, grasa o suciedad adherida tras el lavado.\n6. Señalizar el área húmeda hasta su secado completo.\n7. Limpiar por fuera el drycooler ubicado en el tercer piso: carcasa, estructura externa y zonas accesibles sin necesidad de desmontaje.\n8. Retirar polvo, hojas o suciedad acumulada en la parte externa visible del equipo.\n9. Limpiar cada extintor (carcasa, manguera, manómetro) sin obstruir su lectura.\n10. Inspeccionar cada extintor:\n   • Sello y pasador en su lugar.\n   • Fecha de vigencia de recarga vigente.\n   • Señalización y acceso libre al extintor.\n   • Soporte o gabinete en buen estado.\n11. Limpiar la señalización del tercer piso, retirando polvo o suciedad.\n12. Inspeccionar que esté completa, legible, bien fijada y sin daños. Reportar la que esté deteriorada o faltante.",
  24: "1. Identificar cada filtro de pared del segundo piso a intervenir.\n2. Retirar el filtro de pared de su marco o soporte.\n3. Trasladar los filtros retirados a la zona autorizada para soplado.\n4. Verificar que el regulador de presión esté ajustado a un máximo de 30 PSIG antes de soplar.\n5. Soplar cada filtro para retirar el polvo y partículas acumuladas, en la dirección que evite reincorporar la suciedad hacia el lado limpio.\n6. Inspeccionar visualmente cada filtro tras el soplado: verificar que la malla no esté rota, deformada o deteriorada.\n7. Lavar cada filtro con agua (y cepillo de cerdas suaves si es necesario), retirando el sedimento o grasa que el soplado no logró eliminar.\n8. Escurrir el exceso de agua de cada filtro.\n9. Dejar secar completamente los filtros en un área ventilada y limpia, antes de guardarlos.\n10. Guardar los filtros ya secos en el lugar designado para almacenamiento, identificados y listos para su próxima rotación.",
  25: "1. Recorrer cada zona según el listado: instrumentación, skid horno F, skid horno E, emergencia, decorado, zona fría, sótano, tanques de sótano, torre de cullet, materias primas.\n2. Identificar el trazado completo de la tubería en cada zona.\n3. Inspeccionar el estado físico de la tubería: ausencia de corrosión, golpes, deformaciones o fisuras.\n4. Verificar el estado de las uniones, roscas, bridas y acoples rápidos.\n5. Revisar el estado de los soportes y abrazaderas: tubería bien sujeta, sin vibración excesiva ni puntos de apoyo faltantes.\n6. Verificar que la tubería no presente tensión mecánica anormal (dobleces forzados, apoyo sobre estructuras no diseñadas para ese fin).\n7. Ajustar con llave las uniones, roscas o abrazaderas que se encuentren flojas.\n8. Revisar y reforzar el sellante o cinta de teflón en conexiones roscadas que presenten indicios de fuga, si el ajuste mecánico no es suficiente.\n9. Reportar los soportes sueltos o faltantes para su reinstalación si no se pueden corregir en el momento.\n10. Aplicar solución jabonosa en uniones, roscas y acoples de toda la tubería recorrida.\n11. Observar formación de burbujas como indicador de fuga de aire.\n12. Registrar cada fuga encontrada: ubicación exacta, tipo de conexión y severidad (leve, moderada, crítica).\n13. Tanques de sótano: además de la tubería asociada, verificar el estado físico del tanque (corrosión, soportes, válvula de alivio si aplica).\n14. Torre de cullet: revisar tubería de aire asociada a los equipos de la torre, verificando conexiones y soportes.\n15. Materias primas: revisar tubería de aire asociada a los equipos del área de materias primas, verificando conexiones y soportes.",
  26: "1. Apagar la bomba sumergible desde el control correspondiente.\n2. Bloquear la alimentación eléctrica de la bomba para evitar arranque accidental durante la intervención.\n3. Izar/extraer la bomba sumergible del pozo con la cuerda, con cuidado de no golpear las paredes del pozo ni dañar el cable eléctrico.\n4. Colocar la bomba en una superficie limpia y estable para su inspección.\n5. Inspeccionar la carcasa de la bomba: ausencia de corrosión excesiva, grietas o daños físicos.\n6. Verificar el estado del cable eléctrico y su conexión: sin cortes, peladuras o daños en el aislamiento.\n7. Revisar la rejilla o filtro de succión de la bomba: presencia de sedimento, barro, residuos sólidos u obstrucciones.\n8. Verificar el estado del impulsor (si es accesible sin desarmar el equipo): ausencia de objetos atascados o desgaste visible.\n9. Retirar el sedimento, barro o residuos acumulados en la rejilla/filtro de succión con cepillo y agua limpia.\n10. Limpiar la carcasa externa de la bomba, retirando incrustaciones o suciedad adherida.\n11. Verificar que los orificios de succión queden completamente libres de obstrucción.\n12. Depositar el sedimento retirado en el recipiente destinado para residuos.\n13. Medir con multímetro la resistencia de aislamiento y continuidad del motor de la bomba.\n14. Verificar que no haya humedad anormal en la conexión eléctrica antes de reinstalar.\n15. Descender la bomba nuevamente al pozo, asegurando su correcta posición y fijación.\n16. Retirar el bloqueo solo cuando el área esté despejada y segura.\n17. Encender la bomba desde el control y verificar:\n   • Arranque correcto sin ruidos anormales.\n   • Evacuación efectiva de agua del pozo.\n   • Ausencia de vibración excesiva.\n   • Ausencia de fugas en las conexiones eléctricas o de descarga.",
  27: "1. Cerrar las válvulas de entrada y salida del tanque.\n2. Drenar el tanque por su válvula de fondo o mediante bomba de achique, recolectando el agua para evitar desperdicio o derrame según el plan de manejo de residuos líquidos del sitio.\n3. Inspeccionar visualmente el estado interno del tanque una vez vacío: nivel de sedimento, incrustación, presencia de biofilm o corrosión.\n4. Verificar el estado físico de las paredes, fondo, soportes y accesorios internos.\n5. Retirar el sedimento grueso del fondo del tanque de forma manual o con pala/recogedor, antes del lavado con agua.\n6. Lavar las paredes y el fondo del tanque con hidrolavadora, cubriendo la totalidad de la superficie interna.\n7. Aplicar cepillado en zonas con incrustación adherida que el agua a presión no logre remover.\n8. Si hay incrustación calcárea persistente, aplicar solución desincrustante, dejar actuar el tiempo indicado por el fabricante y enjuagar con abundante agua limpia.\n9. Limpiar externamente el tanque: carcasa, tapa, válvulas y accesorios externos.\n10. Inspeccionar válvulas, flotadores, filtros internos y otros accesorios del tanque; limpiar o reportar los que requieran mantenimiento.\n11. Verificar que el drenaje de fondo quede libre de obstrucción tras el lavado.\n12. Cerrar la válvula de drenaje de fondo del tanque.\n13. Abrir gradualmente las válvulas de entrada para el llenado del tanque, verificando ausencia de fugas.\n14. Escalera: retirar basura y objetos de la escalera desde el 3er piso hasta el 1er piso.\n15. Señalizar la escalera como piso húmedo y restringir el paso durante el lavado.\n16. Lavar la escalera de arriba hacia abajo (del 3er al 1er piso), incluyendo huellas, contrahuellas y pasamanos.\n17. Retirar el exceso de agua evitando empozamientos y mantener la señalización hasta que la escalera esté seca.\n18. Verificar que pasamanos y cintas antideslizantes queden en buen estado; reportar daños.",
};

// Empareja el texto de una actividad del cronograma con el número de su
// procedimiento (1–27) por una frase distintiva. El orden importa: se
// devuelve el primer patrón que coincide.
const _PROC_MATCHERS = [
  [/aspersores de drycooler(?:s)? tapados/i, 1],
  [/filtros de bomba(?:s)? de recirculaci[oó]n y filtros externos/i, 2],
  [/retro ?lavado de los dos filtros azules/i, 3],
  [/filtros primarios (?:de )?compresores de baja y alta/i, 4],
  [/filtros de condensados de instrumentaci[oó]n de los compresores/i, 5],
  [/primer piso:[\s\S]*canecas/i, 6],
  [/inspecci[oó]n de sustancias qu[ií]micas/i, 7],
  [/vibraciones de motores/i, 8],
  [/limpieza general (?:de )?compresores alta y baja del primer piso/i, 9],
  [/limpieza de drycooler\s*[1-4]/i, 10],
  [/contactores y controladores de todos los drycooler/i, 11],
  [/segundo piso:[\s\S]*canecas/i, 12],
  [/[aá]rea de decorado/i, 13],
  [/secadores de baja y alta/i, 14],
  [/trampas de condensado/i, 15],
  [/drenajes de los compresores de alta y baja/i, 16],
  [/sala (?:de )?emergencia/i, 17],
  [/equipos de instrumentaci[oó]n y sello/i, 18],
  [/v[aá]lvulas de todo el sistema de agua/i, 19],
  [/drenajes de pre ?filtros y post ?filtros del segundo piso/i, 20],
  [/compresor port[aá]til y compresor de instrumentaci[oó]n por 5/i, 21],
  [/c[aá]mara termogr[aá]fica/i, 22],
  [/tercer piso:/i, 23],
  [/filtros de pared/i, 24],
  [/ajuste de tuber[ií]a del sistema de aire/i, 25],
  [/bomba sumergible/i, 26],
  [/tanques de recirculaci[oó]n y lavado de escalera/i, 27],
];

/** Devuelve el procedimiento paso a paso (texto) de una actividad del
 *  cronograma a partir de su descripción, o '' si no tiene uno definido. */
function _procedimientoDeActividad(texto) {
  const t = String(texto || '');
  for (const [re, num] of _PROC_MATCHERS) {
    if (re.test(t)) return PROCEDIMIENTOS_ACTIVIDADES[num] || '';
  }
  return '';
}


/** Arma el HTML de <optgroup>/<option> para un objeto de grupos de equipos.
 *  Admite dos formatos de ítem dentro de cada grupo:
 *    - ['CODIGO','Tipo']  → <option value="CODIGO">CODIGO — Tipo</option>
 *    - 'NOMBRE COMPLETO'  → <option>NOMBRE COMPLETO</option>  (lista general) */
function _renderOptionsGrupo(grupos) {
  return String(html`${Object.keys(grupos).map(grupo => html`<optgroup label="${grupo}">${grupos[grupo].map(item => {
    if (Array.isArray(item)) {
      const [codigo, tipo] = item;
      return html`<option value="${codigo}">${codigo}${tipo ? ' — ' + tipo : ''}</option>`;
    }
    // Antioquia: el grupo ya es la empresa; la opción dice solo el equipo.
    const corto = _equipoSinEmpresa(item);
    return corto === item ? html`<option>${item}</option>` : html`<option value="${item}">${corto}</option>`;
  })}</optgroup>`)}`);
}

function inicializarCampoEquipo() {
  _llenarListaResponsables(); // las sugerencias de "Responsable ejecución", de la misma sede
  const wrap = document.getElementById('campoEquipoWrap');
  if (!wrap) return;

  // Lo elegido se conserva si la lista se vuelve a dibujar (al cambiar de
  // pantalla o cuando llegan los equipos de la hoja).
  const empresaAntes = document.getElementById('f_empresa')?.value || '';
  const equipoAntes = document.getElementById('f_equipo')?.value || '';

  if (SEDES_CON_EMPRESAS.includes(operacionActual)) {
    // Las empresas y, si los hay, los "Otros equipos" de la Hoja de Vida.
    const empresas = Object.keys(_gruposEquiposParaOrden(operacionActual));
    wrap.innerHTML = `
      <label for="f_empresa">Empresa *</label>
      <select id="f_empresa" data-onchange="actualizarEquiposPorEmpresa()" style="margin-bottom:10px">
        <option value="">Seleccionar empresa...</option>
        ${html`${empresas.map(e => html`<option value="${e}">${e}</option>`)}`}
      </select>
      <label for="f_equipo">Equipo / Activo *</label>
      <select id="f_equipo">
        <option value="">Seleccionar equipo...</option>
      </select>
      ${empresas.length ? '' : '<div style="font-size:12px;color:var(--text3);margin-top:4px">Todavía no hay equipos cargados. Un administrador los carga en el menú → Herramientas → Equipos de las empresas.</div>'}`;
    if (empresas.includes(empresaAntes)) {
      document.getElementById('f_empresa').value = empresaAntes;
      actualizarEquiposPorEmpresa();
      document.getElementById('f_equipo').value = equipoAntes;
    }
    return;
  }

  // Sede con lista propia ya definida (EQUIPOS_POR_SEDE) — si aún no la
  // tiene, cae de vuelta a la lista general compartida como respaldo. Al
  // final van sus "Otros equipos" (extintores, equipos de alturas...).
  const grupos = _gruposEquiposParaOrden(operacionActual);
  wrap.innerHTML = `
    <label for="f_equipo">Equipo / Activo *</label>
    <select id="f_equipo">
      <option value="">Seleccionar equipo...</option>
      ${_renderOptionsGrupo(grupos)}
    </select>`;
  if (equipoAntes) document.getElementById('f_equipo').value = equipoAntes;
}

function initDefaultRows() {
  ['tarea','tarea','tarea'].forEach(() => addRow('tbody_tareas','tarea'));
  ['repuesto','repuesto'].forEach(() => addRow('tbody_repuestos','repuesto'));
  ['insumo','insumo'].forEach(() => addRow('tbody_insumos','insumo'));
  addRow('tbody_servicios','servicio');
}

function readTable(tbodyId, tipo) {
  const rows = document.getElementById(tbodyId).querySelectorAll('tr');
  return Array.from(rows).map(tr => {
    const inputs = tr.querySelectorAll('input, select');
    if (tipo === 'tarea') {
      return { descripcion: inputs[0]?.value||'',
               tiempoReal: inputs[1]?.value||'', ok: inputs[2]?.checked||false,
               responsable: inputs[3]?.value||'' };
    } else {
      return { codigo: inputs[0]?.value||'', nombre: inputs[1]?.value||'',
               cantidad: inputs[2]?.value||'', unidades: inputs[3]?.value||'und',
               costoUnitario: inputs[4]?.value||'0' };
    }
  });
}
