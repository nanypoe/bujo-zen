# Graph Report - jubo-zen  (2026-12-24)

## Corpus Check
- Corpus is ~14,802 words - fits in a single context window. You may not need a graph.

## Summary
- 201 nodes · 601 edges · 10 communities (7 shown, 3 thin omitted)
- Extraction: 98% EXTRACTED · 2% INFERRED · 0% AMBIGUOUS · INFERRED: 14 edges (avg confidence: 0.85)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Orchestrator UI and Modals
- Taxonomy Catalog and Filters
- Date Utils and Planning
- Schema Validation and Persistence
- Analytics and KPI Charts
- HTML App Shell
- AI Import and App Overview
- Service Worker Cache
- Status Banner
- Theme Stylesheet Link

## God Nodes (most connected - your core abstractions)
1. `bindEvents()` - 35 edges
2. `renderBoardView()` - 18 edges
3. `Bujo Zen` - 16 edges
4. `normalizeTask()` - 15 edges
5. `resolveTaxonomy()` - 15 edges
6. `getTodayISO()` - 14 edges
7. `normalizeKey()` - 13 edges
8. `renderTaxonomyFields()` - 13 edges
9. `init()` - 12 edges
10. `normalizeTaxonomy()` - 12 edges

## Surprising Connections (you probably didn't know these)
- `commit()` --calls--> `saveState()`  [EXTRACTED]
  app.orchestrator.js → core/storage.indexeddb.js
- `render()` --calls--> `renderAnalyticsView()`  [EXTRACTED]
  app.orchestrator.js → ui/views.analytics.js
- `render()` --calls--> `renderBoardView()`  [EXTRACTED]
  app.orchestrator.js → ui/views.board.js
- `render()` --calls--> `renderCalendarView()`  [EXTRACTED]
  app.orchestrator.js → ui/views.calendar.js
- `openQuickCaptureModal()` --calls--> `renderTaxonomyFields()`  [EXTRACTED]
  app.orchestrator.js → ui/taxonomy.selectors.js

## Import Cycles
- None detected.

## Hyperedges (group relationships)
- **Arquitectura micromodular de Bujo Zen** — readme_app_orchestrator, readme_core_indexeddb, readme_taxonomy_catalog, features_tasks_service, features_analytics_heatmap, features_timeblock_planner, features_pomodoro_engine, features_ram_queue_service, features_prompt_generator_service, features_print_export [EXTRACTED 1.00]
- **Shell de interfaz de Bujo Zen en index.html** — index_app_shell, index_topbar, index_main_content, index_print_root, index_modal_overlay, index_toast_container, index_status_banner [EXTRACTED 1.00]

## Communities (10 total, 3 thin omitted)

### Community 0 - "Orchestrator UI and Modals"
Cohesion: 0.13
Nodes (39): bindEvents(), closeModal(), commit(), esc(), exportJsonBackup(), init(), openAiPromptModal(), openDayModal() (+31 more)

### Community 1 - "Taxonomy Catalog and Filters"
Cohesion: 0.16
Nodes (33): buildShortLabel(), canonicalCategory(), canonicalSubcategory(), canonicalType(), clean(), filterTasksByTaxonomy(), findCategory(), findInNames() (+25 more)

### Community 2 - "Date Utils and Planning"
Cohesion: 0.18
Nodes (28): addDaysISO(), formatDateLongEs(), formatDateShortEs(), getTodayISO(), getWeekStartISO(), parseISODate(), preparePrintSheet(), setPageOrientation() (+20 more)

### Community 3 - "Schema Validation and Persistence"
Cohesion: 0.16
Nodes (21): makeId(), normalizeDate(), normalizeRamItem(), normalizeTask(), normalizeTime(), VALID_ENERGY, VALID_STATUS, validateAndNormalizePayload() (+13 more)

### Community 4 - "Analytics and KPI Charts"
Cohesion: 0.24
Nodes (21): addMinutesToHM(), addToBucket(), buildCategoryBreakdown(), buildEnergyBreakdown(), buildHeatmapData(), buildSubcategoryBreakdown(), buildTaxonomyBreakdown(), buildTypeBreakdown() (+13 more)

### Community 5 - "HTML App Shell"
Cohesion: 0.10
Nodes (22): #app-shell, #btn-export-json, #btn-quick-capture, #btn-quick-print, #live-clock, #main-content, #modal-overlay, Botón de vista Analítica (+14 more)

### Community 6 - "AI Import and App Overview"
Cohesion: 0.16
Nodes (12): buildAiPromptTemplate(), formatTaxonomyForPrompt(), #btn-import-json, Link manifest.webmanifest, Bujo Zen, core/ (IndexedDB, normalización y fusión), Despliegue en GitHub Pages, Importación IA / JSON con fusión inteligente (+4 more)

## Knowledge Gaps
- **14 isolated node(s):** `Taxonomía jerárquica Categoría -> Subcategoría -> Tipo`, `Despliegue en GitHub Pages`, `Modo Ventana Flexible`, `#live-clock`, `#btn-export-json` (+9 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 25 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **3 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Bujo Zen` connect `AI Import and App Overview` to `Orchestrator UI and Modals`, `Date Utils and Planning`, `Schema Validation and Persistence`, `Analytics and KPI Charts`, `HTML App Shell`?**
  _High betweenness centrality (0.131) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `bindEvents()` (e.g. with `closeModal()` and `exportJsonBackup()`) actually correct?**
  _`bindEvents()` has 4 INFERRED edges - model-reasoned connections that need verification._
- **What connects `Taxonomía jerárquica Categoría -> Subcategoría -> Tipo`, `Despliegue en GitHub Pages`, `Modo Ventana Flexible` to the rest of the system?**
  _14 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Orchestrator UI and Modals` be split into smaller, more focused modules?**
  _Cohesion score 0.1254355400696864 - nodes in this community are weakly interconnected._
- **Why does `Topbar (header.topbar)` connect `HTML App Shell` to `AI Import and App Overview`?**
  _High betweenness centrality (0.077) - this node is a cross-community bridge._
- **Should `HTML App Shell` be split into smaller, more focused modules?**
  _Cohesion score 0.09523809523809523 - nodes in this community are weakly interconnected._
- **Why does `Impresión estricta en 1 hoja Carta` connect `Date Utils and Planning` to `HTML App Shell`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._