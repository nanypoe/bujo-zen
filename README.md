# Bujo Zen

Bullet Journal moderno, **Local-First**, **offline por defecto** y **micromodular** con ES Modules nativos (sin bundler ni dependencias externas). Listo para ejecutarse en local o publicarse gratis en **GitHub Pages**.

## Características principales

- **Inicio completamente vacío**: sin datos semilla ni ejemplos precargados.
- **Taxonomía jerárquica Categoría -> Subcategoría -> Tipo** (`features/taxonomy.catalog.js`):
  - Catálogo base extensible para Autoestudio, Proyectos (Creación), Planeación, Escritura creativa, Escritura académica, Lectura, Salud, Servicios / Trabajos puntuales, Trabajo, Ocio y Personalizado.
  - Opción `Personalizado` en todos los niveles (con `customLabel` inline) y subcategoría/tipo libres en el momento.
  - Compatibilidad con respaldos/JSON heredados (`category` plano) y rutas compactas tipo `"Planeación > YouTube > SEO"`.
  - `shortLabel` automático legible (ej. `YouTube · SEO`) o provisto manualmente. Catálogo con nombres genéricos.
- **Tareas extensibles en el tiempo**:
  - Progreso por **segmentos** (`completados / total`, p. ej. `23/32 capítulos`) o por **pomodoros**; botón `+1` en la tarjeta y edición completa de estado/progreso.
  - Al completar todos los segmentos la tarea se marca completada; también se puede completar manualmente.
  - Las tareas con avance parcial que quedan pendientes pasan a **Flotantes** al día siguiente conservando su progreso.
  - **Tareas recurrentes diarias** (`↻ Cada día`): al tacharlas no se cierran, pasan automáticamente al día siguiente hasta usar **Finalizar definitivamente** en la tarea. Los hábitos vencidos vuelven a Hoy y no se van a Flotantes.
  - **Derivación al completar**: al marcar una tarea como completada se ofrece crear una **siguiente tarea** o **subtarea** flotante heredando su taxonomía y energía.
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
  - **Plan del Día** con **Pomodoro inteligente** integrado (`5/10/15/25/45m` + custom, pausa, `+5m`/`-5m`, `Fin ~ HH:MM` dinámico y círculos de Pomodoros reales), acción de editar tocando la tarea (modal con cápsulas para fecha/duración/energía/taxonomía), botones de acción grandes y codificados por color, y tareas completadas que se ocultan tras ~2.5s en un cajón "Ver completadas".
  - Las tareas pendientes de días anteriores pasan a Flotantes y se ofrece programarlas hoy; si no caben, se reubican en huecos libres de los próximos días respetando bloques existentes y la Ventana Flexible.
  - **Notas rápidas fijas** en móvil y escritorio para capturar ideas o transcripciones largas sin saturar la interfaz.
  - **Análisis y Ritmo** con mini *heatmap* estilo GitHub, barras por categoría/energía y toggle de *Modo Ventana Flexible*.
- **Calendario interactivo (Semana y Mes)**: clic en cualquier día para ver/editar sus tareas, mover flotantes o alternar *Ventana Flexible*.
- **Analítica con drill-down**: KPIs, heatmap de 91 días y desglose por Categoría, Subcategoría y Tipo, además de energía (`alta`, `media`, `baja`).
- **Importación IA / JSON**: vista previa y fusión inteligente por ID/huella semántica (incluyendo la jerarquía) para evitar duplicados. Prompt IA actualizado con `category`, `subcategory`, `type` y `customLabel`.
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
| `core/` | Reloj, IndexedDB con normalización de respaldos heredados, validación/normalización JSON y fusión sin duplicados. |
| `features/taxonomy.catalog.js` | Árbol jerárquico, `Personalizado`, rutas compactas, filtros y `shortLabel`. |
| `features/tasks.service.js` | CRUD de tareas/lotes/flotantes, segmentos, subtareas, orden, recurrentes, registros de tiempo y borrado en cascada. |
| `features/analytics.heatmap.js` | Heatmap GitHub, KPIs y desgloses Categoría/Subcategoría/Tipo/Energía. |
| `features/timeblock.planner.js`, `pomodoro.engine.js`, `ram-queue.service.js`, `carryover.planner.js` | Planificación diaria/semanal/mensual, Pomodoro, notas rápidas, hábitos recurrentes y reubicación inteligente de pendientes. |
| `features/prompt-generator.service.js` | Plantilla JSON para IA con taxonomía jerárquica. |
| `features/print.export.js` + `ui/views.print-sheets.js` + `ui/print-letter.css` | Plantillas y orientación Carta en 1 hoja. |
| `ui/` | Vistas (Hoy, Calendario, Analítica, Impresión), selectores en cascada y estilos Minimalista-Zen. |
| `sw.js`, `manifest.webmanifest` | Caché offline de todos los módulos y metadatos PWA. |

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
5. Comprueba **Flotantes**, **Pomodoro** y **Nota rápida** (vista previa corta, detalle completo y conversión pidiendo título).
6. Crea subtareas desde la edición de una tarea (una por línea), renuérmbralas, muévelas con `↑`/`↓` y ábrelas desde la tarea madre. En Flotantes deben aparecer en un árbol aparte y no mezcladas con las tareas principales.
7. Intenta borrar una tarea con subtareas: debe mostrar el árbol completo de la cascada y exigir confirmación explícita; borrar una subtarea debe indicar su padre.
8. Crea una tarea con `Repetir cada día`, táchala y verifica que salta al día siguiente; usa **Finalizar definitivamente** para cerrarla.
9. En la edición de una tarea, registra un bloque de tiempo `Desde`–`Hasta` como actividad o interrupción y comprueba el total en la tarjeta y en Analítica.
10. Al completar una tarea, usa el modal para derivar una **siguiente tarea** o **subtarea** flotante.
11. Ve a **Calendario**, toca un día y verifica que primero aparecen sus tareas y que el formulario de alta se abre solo con `+ Nueva tarea`; edita una tarea completada y usa **Reabrir y traer a Hoy**.
12. Ve a **Analítica** y navega el drill-down Categoría -> Subcategoría -> Tipo.
13. Importa un respaldo heredado (`category` plano) y uno jerárquico; comprueba la fusión sin duplicados.
14. Ve a **Imprimir** y verifica que cada plantilla se ajuste a **1 sola hoja tamaño Carta** (Día vertical, Flotantes separada, Semana y Mes horizontales).

## Pruebas

Las utilidades puras (como el planificador de pendientes) se prueban con el runner nativo de Node:

```bash
node --test tests/
```
