/**
 * Genera un prompt JSON compatible para que una IA devuelva lotes de programación
 * futura o flotantes con taxonomía Categoría -> Subcategoría -> Tipo.
 */
import { getTodayISO, addDaysISO } from '../core/clock.service.js';
import { formatTaxonomyForPrompt } from './taxonomy.catalog.js';

export function buildAiPromptTemplate(referenceDate = getTodayISO()) {
  const tomorrow = addDaysISO(referenceDate, 1);
  return `Actúa como asistente de planificación para mi Bullet Journal "Bujo Zen".
Devuélveme EXCLUSIVAMENTE un objeto JSON válido (sin markdown extra) con este esquema exacto:

{
  "tasks": [
    {
      "title": "Nombre claro de la tarea",
      "shortLabel": "Etiqueta corta (opcional)",
      "date": "${tomorrow}",
      "startTime": "09:00",
      "durationMin": 45,
      "category": "Planeación",
      "subcategory": "YouTube",
      "type": "SEO",
      "customLabel": null,
      "energy": "alta",
      "pomsPlanned": 2,
      "segmentsTotal": 32,
      "segmentsDone": 0,
      "segmentUnit": "capítulos",
      "recurring": false,
      "status": "pending",
      "retroactive": false,
      "notes": ""
    }
  ],
  "floating": [
    {
      "title": "Tarea sin fecha fija (flotante)",
      "category": "Lectura",
      "subcategory": "Libros",
      "type": null,
      "customLabel": null,
      "energy": "media",
      "durationMin": 30
    }
  ]
}

Catálogo base de taxonomía (Categoría -> Subcategoría -> Tipo):
${formatTaxonomyForPrompt()}

Reglas:
- "category" es obligatoria. Puedes usar campos separados o la ruta compacta "Categoría > Subcategoría > Tipo" dentro de "category".
- "subcategory" y "type" son opcionales: usa null si no se especifican.
- En cualquier nivel puedes usar "Personalizado"; escribe el nombre elegido en "customLabel" (si no aplica, null).
- Para Lectura, guarda el título de la obra o pieza en "title".
- "date" usa formato YYYY-MM-DD (o null para flotantes).
- "startTime" usa formato 24h HH:MM.
- "energy" solo puede ser: "alta", "media" o "baja".
- "segmentsTotal", "segmentsDone" y "segmentUnit" son opcionales para tareas extensibles por segmentos (ej. 23 de 32 capítulos); usa 0 y "" si no aplica.
- "recurring" es opcional (true = tarea diaria que pasa al día siguiente al tacharla).
- Respeta bloques realistas y evita solapamientos.

Aquí tienes lo que quiero planificar:
[ESCRIBE TUS OBJETIVOS O TAREAS AQUÍ]`;
}
