/**
 * Fusión inteligente por ID o huella semántica para evitar duplicados al importar JSON.
 */

export function taskFingerprint(t) {
  const title = (t.title || '').toLowerCase().replace(/\s+/g, ' ').trim();
  const date = t.date || 'floating';
  const startTime = t.startTime || 'none';
  return `${date}|${startTime}|${title}`;
}

export function ramFingerprint(r) {
  return (r.text || '').toLowerCase().replace(/\s+/g, ' ').trim();
}

export function mergePayloads(currentState, incomingPayload) {
  const existingTasks = [...(currentState.tasks || [])];
  const byId = new Map(existingTasks.map((t, i) => [t.id, i]));
  const byFp = new Map(existingTasks.map((t, i) => [taskFingerprint(t), i]));

  let addedTasks = 0;
  let updatedTasks = 0;
  let skippedTasks = 0;

  for (const incoming of incomingPayload.tasks || []) {
    const fp = taskFingerprint(incoming);
    if (byId.has(incoming.id)) {
      const idx = byId.get(incoming.id);
      const prev = existingTasks[idx];
      if ((incoming.updatedAt || '') > (prev.updatedAt || '')) {
        existingTasks[idx] = { ...prev, ...incoming };
        updatedTasks++;
      } else {
        skippedTasks++;
      }
      continue;
    }
    if (byFp.has(fp)) {
      skippedTasks++;
      continue;
    }
    const newIndex = existingTasks.length;
    existingTasks.push(incoming);
    byId.set(incoming.id, newIndex);
    byFp.set(fp, newIndex);
    addedTasks++;
  }

  const existingRam = [...(currentState.ramQueue || [])];
  const ramFps = new Set(existingRam.map(ramFingerprint));
  let addedRam = 0;
  for (const item of incomingPayload.ramQueue || []) {
    const fp = ramFingerprint(item);
    if (!ramFps.has(fp)) {
      existingRam.push(item);
      ramFps.add(fp);
      addedRam++;
    }
  }

  const dailySettings = {
    ...(currentState.dailySettings || {}),
    ...(incomingPayload.dailySettings || {})
  };

  return {
    nextState: {
      ...currentState,
      tasks: existingTasks,
      ramQueue: existingRam,
      dailySettings
    },
    summary: { addedTasks, updatedTasks, skippedTasks, addedRam }
  };
}
