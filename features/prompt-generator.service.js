/**
 * Genera un prompt JSON compatible para que una IA devuelva lotes de programación futura o flotantes.
 */
import { getTodayISO, addDaysISO } from '../core/clock.service.js';

export function buildAiPromptTemplate(referenceDate = getTodayISO()) {
  const tomorrow = addDaysISO(referenceDate, 1);
  return `Actúa como asistente de planificación para mi Bullet Journal "Bujo Zen".
Devuélveme EXCLUSIVAMENTE un objeto JSON válido (sin markdown extra) con este esquema exacto:

{
  "tasks": [
    {
      "title": "Nombre claro de la tarea",
      "shortLabel": "Etiqueta corta",
      "date": "${tomorrow}",
      "startTime": "09:00",
      "durationMin": 45,
      "category": "Trabajo",
      "energy": "alta",
      "pomsPlanned": 2,
      "status": "pending",
      "retroactive": false,
      "notes": ""
    }
  ],
  "floating": [
    {
      "title": "Tarea sin fecha fija (flotante)",
      "category": "Personal",
      "energy": "media",
      "durationMin": 30
    }
  ]
}

Reglas:
- "date" usa formato YYYY-MM-DD (o null para flotantes).
- "startTime" usa formato 24h HH:MM.
- "energy" solo puede ser: "alta", "media" o "baja".
- Respeta bloques realistas y evita solapamientos.

Aquí tienes lo que quiero planificar:
[ESCRIBE TUS OBJETIVOS O TAREAS AQUÍ]`;
}
