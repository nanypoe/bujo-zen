# Bujo Zen

Bullet Journal moderno, **Local-First**, **offline por defecto** y **micromodular** con ES Modules nativos (sin bundler ni dependencias externas). Listo para ejecutarse en local o publicarse gratis en **GitHub Pages**.

## Características principales

- **Inicio completamente vacío**: sin datos semilla ni ejemplos precargados.
- **Taxonomía jerárquica Categoría -> Subcategoría -> Tipo** (`features/taxonomy.catalog.js`):
  - Catálogo base extensible para Autoestudio, Proyectos, Planeación, Escritura creativa, Escritura académica, Lectura, Salud, Negocios, Trabajo, Ocio y Personalizado.
  - Alias automáticos para migrar nombres antiguos (`Proyectos (Creación)` → `Proyectos`, `Servicios / Trabajos puntuales` → `Negocios`, `YouTube Chronopixel` → `YouTube`).
  - Opción `Personalizado` en todos los niveles (con `customLabel` inline) y subcategoría/tipo libres en el momento.
  - Compatibilidad con respaldos/JSON heredados (`category` plano) y rutas compactas tipo `"Planeación > YouTube > SEO"`.
  - `shortLabel` automático legible (ej. `YouTube · SEO`) o provisto manualmente. Catálogo con nombres genéricos.
- **Tareas extensibles en el tiempo**:
  - Progreso por **segmentos** (`completados / total`, p. ej. `23/32 capítulos`) o por **pomodoros**; botón `+1` en la tarjeta y edición completa de estado/progreso.
  - Al completar todos los segmentos la tarea se marca completada; también se puede completar manualmente.
  - Las tareas con avance parcial que quedan pendientes pasan a **Flotantes** al día siguiente conservando su progreso.
  - **Tareas recurrentes diarias** (`↻ Cada día`): al tacharlas no se cierran, pasan automáticamente al día siguiente y **acumulan la ocurrencia** (fecha + minutos) bajo la misma tarea y categoría. **Finalizar definitivamente** las cierra. Los hábitos vencidos vuelven a Hoy y no se van a Flotantes.
  - **Derivación al completar**: al marcar una tarea como completada se ofrece crear una **siguiente tarea** o **subtarea** flotante heredando su taxonomía y energía.
- **IA por tarea (organizar/reorganizar)**:
  - Cada tarea tiene en su modal **Organizar con IA**: un botón para copiar un prompt que incluye la tarea actual, sus IDs y subtareas; y otro para pegar o importar un JSON de una sola unidad (`{"task": {... "subtasks": [...]}}`) que actualiza título, notas, taxonomía, energía, segmentos, planificación y crea/actualiza subtareas anidadas.
  - La actualización por IA conserva fecha, estado, pomodoros realizados, segmentos completados, tiempo registrado e historial; las subtareas existentes se emparejan por ID o título y las no mencionadas se conservan.
- **Hábitos recurrentes acumulados**:
  - Cada vez que se tacha un hábito se guarda una entrada con fecha y minutos (`durationMin`) en su historial; Analítica los muestra bajo el **mismo nombre de tarea y categoría** con repeticiones acumuladas y tiempo total (`Horas`), además de sumarlos al KPI de tiempo enfocado y al mapa de constancia.
- **Proyectos y subtareas tipo Trello**:
  - Cualquier tarea puede dividirse en subtareas en lote (una por línea) desde su modal de edición.
  - En el modal de la tarea madre se pueden renombrar subtareas, reordenarlas por prioridad (`↑`/`↓`) y abrir cualquiera para editarla completa.
  - Cada subtarea se programa de forma individual en Hoy/Calendario/flotante y muestra a qué tarea padre pertenece, además del avance `hechas/total`.
  - Las **Flotantes** muestran primero las tareas principales; las subtareas flotantes van en una sección aparte en árbol plegable agrupado por tarea madre, para no saturar la lista.
  - **Borrado seguro**: toda tarea pide confirmación explícita; si es macro muestra el árbol completo de la cascada que se eliminará y si es subtarea indica a qué padre pertenece.
- **Tiempo real sin Pomodoro**:
  - Registro manual de bloques `Desde`–`Hasta` por tarea con nota y tipo (**Actividad** o **Interrupción**), visible en tarjetas/modal y sumado a Analítica (las interrupciones se muestran aparte).
- **Notas rápidas**:
  - La lista renderiza solo una oración corta por nota; al abrirla se ve el texto completo y desde ahí se convierte en tarea pidiendo un título corto y guardando la nota completa en las notas/observaciones de la tarea.
- **Modal de día en Calendario (Semana y Mes)**:
  - Al tocar un día se abre el modal con sus tareas; tocar una tarea la abre para editar (incluidas completadas de días pasados, con acción **Reabrir y traer a Hoy**).
  - El botón `+ Nueva tarea` abre un submodal de creación estándar, en lugar de mostrar el formulario de alta al inicio.
- **Vista Hoy (3 columnas en PC / tabs inferiores en móvil)**:
  - **Tareas Flotantes** con buscador y filtros por categoría en cápsulas, paginación (5 por página), contador de tareas principales activas, lista de completadas plegable y sección aparte en árbol para **subtareas flotantes** agrupadas por tarea madre.
  - **Plan del Día** con **Pomodoro inteligente** integrado (`5/10/15/25/45m` + custom, pausa, `+5m`/`-5m`, `Fin ~ HH:MM` dinámico y círculos de Pomodoros reales), botón **Detener** con confirmación rápida que registra el tiempo parcial como tiempo real, acción de editar tocando la tarea, botón estratégico **Ver completadas (N)** en la cabecera y cajón de completadas.
  - Al completar una tarea se ofrece **Deshacer** para reabrirla al instante si fue un clic accidental.
  - Las tareas pendientes de días anteriores pasan a Flotantes y se ofrece programarlas hoy; si no caben, se reubican en huecos libres de los próximos días respetando bloques existentes y la Ventana Flexible.
  - **Acciones rápidas discretas**: un pequeño botón flotante transparente despliega un menú con **Nueva tarea** y **Nota rápida** para no tapar la lectura.
  - **Análisis y Ritmo** con mini *heatmap*, barras por categoría/energía y toggle de *Modo Ventana Flexible*.
- **Calendario interactivo (Semana y Mes)**: clic en cualquier día para ver/editar sus tareas, mover flotantes o alternar *Ventana Flexible*.
- **Analítica rediseñada**:
  - **Mapa de constancia** por periodos: Semanal (por defecto), Mensual, Trimestral, Semestral y Anual, con navegación **Anterior / Siguiente / Hoy** entre periodos.
  - Usa el calendario real: el año muestra 365/366 días y 52/53 semanas.
  - El mapa y las métricas cuentan **tareas marcadas como hechas + hábitos completados + pomodoros completados**; tooltips detallados por día con tiempo real e interrupciones.
  - **Ritmo de actividad** con barras apiladas Tareas/Hábitos/Pomodoros adaptadas al periodo.
  - **Hábitos recurrentes** agregados por tarea y categoría con veces completadas y tiempo total acumulado.
  - **Patrones de productividad** por día de la semana y por franja horaria.
  - **Distribución por categoría** en donut interactivo, anillos de **Energía** y desglose jerárquico Categoría → Subcategoría → Tipo.
- **Historial de completadas**:
  - Vista propia con búsqueda, filtro por categoría y rango de fechas (**Desde/Hasta**), ordenada por fecha de finalización.
  - Cada resultado abre la tarea en edición para revisarla o reabrirla.
- **Sincronización e importación JSON**:
  - Modo **Sincronizar** (por defecto): reemplaza el estado local por el del archivo, añade lo nuevo, actualiza por ID y elimina lo que ya no está en el JSON.
  - Muestra vista previa y aviso con la lista de tareas/notas locales que se eliminarán antes de confirmar.
  - Modo **Fusionar sin borrar** conservado para añadir solo lo que falte sin duplicados.
  - Botón independiente **Agregar tareas desde IA**: flujo solo-aditivo con prompt incluido que añade tareas/notas nuevas sin borrar ni reemplazar nada local; acepta lotes o una sola unidad de tarea con subtareas anidadas.
  - **Copias automáticas rotativas** locales (últimas 4) con restauración desde el propio modal mediante confirmación.
- **PWA instalable con icono propio**:
  - Iconos PNG reales `192` y `512` (`any` y `maskable`), SVG, `apple-touch-icon` 180, favicons 16/32 y `favicon.ico`.
  - Manifest completo con **shortcuts** para abrir directamente **Nueva tarea** o **Nota rápida**, y metadatos para instalar como app o acceso directo desde Firefox móvil, Chrome/Edge, Android/iOS y escritorios Linux/Windows.
- **Estética Minimalista-Zen**: paleta cálida, tarjetas con más respiración, micro-animaciones suaves (`150ms–220ms` cubic-bezier), foco accesible, `prefers-reduced-motion` y barra inferior/tabs en móvil sin desbordes.
- **Impresión estricta en 1 sola hoja Carta (`@media print`)**:
  - **Día (Vertical)** sin tareas flotantes.
  - **Tareas Flotantes (Vertical u Horizontal)** en hoja separada.
  - **Semana (Horizontal)** con checklist inferior.
  - **Mes (Horizontal)** compacto.

## Mapa de módulos

| Módulo | Responsabilidad |
| --- | --- |
| `app.orchestrator.js` | Bus de eventos, vistas, modales, captura/edición/importación y arranque local-first. |
| `core/` | Reloj, IndexedDB con normalización de respaldos heredados, validación/normalización JSON, fusión por huella, sincronización por reemplazo y copias rotativas. |
| `features/taxonomy.catalog.js` | Árbol jerárquico, alias de nombres antiguos, `Personalizado`, rutas compactas, filtros y `shortLabel`. |
| `features/tasks.service.js` | CRUD de tareas/lotes/flotantes, segmentos, subtareas, orden, recurrentes, registros de tiempo y borrado en cascada. |
| `features/analytics.heatmap.js` | Mapa de constancia por periodos navegables, tendencia, hábitos acumulados, patrones por día/franja, KPIs y desgloses. |
| `features/ai.task.service.js` | Prompt contextual por tarea, aplicación de JSON de una tarea con subtareas y conversión de unidad JSON a lote aditivo. |
| `features/timeblock.planner.js`, `pomodoro.engine.js`, `ram-queue.service.js`, `carryover.planner.js` | Planificación diaria/semanal/mensual, Pomodoro, notas rápidas, hábitos recurrentes y reubicación inteligente de pendientes. |
| `features/prompt-generator.service.js` | Plantilla JSON para IA con taxonomía jerárquica. |
| `features/print.export.js` + `ui/views.print-sheets.js` + `ui/print-letter.css` | Plantillas y orientación Carta en 1 hoja. |
| `ui/` | Vistas (Hoy, Calendario, Historial, Analítica, Impresión), selectores en cascada y estilos Minimalista-Zen. |
| `sw.js`, `manifest.webmanifest`, `icons/`, `favicon.ico` | Caché offline de todos los módulos, metadatos PWA e iconos de instalación. |

## Cómo probar en local

Como usa ES Modules (`type="module"`) y Service Worker, ábrelo con un servidor HTTP local:

```bash
cd bujo-zen
python3 -m http.server 8080
```

Luego abre `http://localhost:8080` en tu navegador.

## Cómo subir a GitHub Pages

1. Crea un repositorio en GitHub (ej. `bujo-zen`).
2. Sube el contenido de esta carpeta a la raíz de la rama `main`.
3. En **Settings -> Pages**, selecciona **Deploy from a branch** (`main` / `/ (root)`).
4. Accede a `https://<tu-usuario>.github.io/bujo-zen/`.

## Verificación rápida

1. Confirma que la app abre completamente vacía (0 flotantes, 0 tareas del día).
2. Usa **Capturar** para agregar una línea rápida como `09:30 45m Revisar apuntes #Estudio` y prueba los selectores Categoría -> Subcategoría -> Tipo (incluido `Personalizado`).
3. Edita una tarea y verifica que la jerarquía se conserve o se actualice.
4. Crea una tarea con `segmentos totales` (ej. 32 capítulos), asígnale 23 completados y pulsa `+1` para avanzar; al llegar a 32 debe completarse.
5. Comprueba **Flotantes**, **Pomodoro** (incluido **Detener** con confirmación) y el menú flotante discreto con **Nueva tarea** / **Nota rápida** (vista previa corta, detalle completo y conversión pidiendo título).
6. Crea subtareas desde la edición de una tarea (una por línea), renuérmbralas, muévelas con `↑`/`↓` y ábrelas desde la tarea madre. En Flotantes deben aparecer en un árbol aparte y no mezcladas con las tareas principales.
7. Intenta borrar una tarea con subtareas: debe mostrar el árbol completo de la cascada y exigir confirmación explícita; borrar una subtarea debe indicar su padre.
8. Crea una tarea con `Repetir cada día`, táchala y verifica que salta al día siguiente; usa **Finalizar definitivamente** para cerrarla.
9. En la edición de una tarea, registra un bloque de tiempo `Desde`–`Hasta` como actividad o interrupción y comprueba el total en la tarjeta y en Analítica.
10. Al completar una tarea, usa **Deshacer** para reabrirla o deriva una **siguiente tarea**/**subtarea**; comprueba **Ver completadas (N)** en la cabecera de Plan del Día.
11. Ve a **Calendario**, toca un día y verifica que primero aparecen sus tareas y que el formulario de alta se abre solo con `+ Nueva tarea`; edita una tarea completada y usa **Reabrir y traer a Hoy**.
12. Ve a **Analítica**, alterna Semanal/Mensual/Trimestral/Semestral/Anual y navega el donut y el drill-down Categoría → Subcategoría → Tipo.
13. Prueba **Sincronizar**: con un JSON que no contenga una tarea local debe avisar y eliminarla al confirmar; **Fusionar** debe conservar lo local. Prueba **Agregar tareas desde IA** con un JSON de tareas nuevas: deben sumarse sin borrar las existentes.
14. Importa un respaldo heredado (`category` plano) y uno jerárquico; comprueba que los alias migran categorías antiguas.
15. Verifica que el manifest y todos los iconos (`icons/`, `favicon.ico`) cargan y permiten instalar la app o crear acceso directo.
16. Ve a **Imprimir** y verifica que cada plantilla se ajuste a **1 sola hoja tamaño Carta** (Día vertical, Flotantes separada, Semana y Mes horizontales).

## Pruebas

Las utilidades puras (como el planificador de pendientes) se prueban con el runner nativo de Node:

```bash
node --test tests/
```
