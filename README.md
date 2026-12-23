# Bujo Zen

Bullet Journal moderno, **Local-First**, **offline por defecto** y **micromodular** con ES Modules nativos (sin bundler ni dependencias externas). Listo para ejecutarse en local o publicarse gratis en **GitHub Pages**.

## Características principales

- **Inicio completamente vacío**: sin datos semilla ni ejemplos precargados.
- **Vista Hoy (3 columnas en PC / tabs en móvil)**:
  - **Tareas Flotantes (Backlog)** con buscador, filtro por categoría, contador WIP suave y **Cola de RAM**.
  - **Plan del Día** con **Pomodoro inteligente** integrado (`5/10/15/25/45m` + custom, pausa, `+5m`/`-5m`, `Fin ~ HH:MM` dinámico y círculos de Pomodoros reales).
  - **Análisis y Ritmo** con mini *heatmap* estilo GitHub, barras por categoría/energía y toggle de *Modo Ventana Flexible*.
- **Calendario interactivo (Semana y Mes)**: clic en cualquier día para programar bloques, mover flotantes, registrar retroactivas o alternar *Ventana Flexible*.
- **Importación IA / JSON**: vista previa y fusión inteligente por ID/huella semántica para evitar duplicados.
- **Impresión estricta en 1 sola hoja Carta (`@media print`)**:
  - **Día (Vertical)** sin tareas flotantes.
  - **Tareas Flotantes (Vertical u Horizontal)** en hoja separada.
  - **Semana (Horizontal)** con checklist inferior.
  - **Mes (Horizontal)** compacto.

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
2. Usa **Capturar** para agregar una línea rápida como `09:30 45m Revisar apuntes #Estudio`.
3. Prueba el **Pomodoro**, los filtros de **Flotantes** y la **Cola de RAM**.
4. Ve a **Calendario**, haz clic en un día futuro y programa un bloque.
5. Ve a **Imprimir** y verifica que cada plantilla se ajuste a **1 sola hoja tamaño Carta**.
6. Exporta e importa tu respaldo JSON para comprobar la fusión sin duplicados.
