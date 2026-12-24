import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTask } from '../core/schema.validator.js';
import {
  toggleTaskDone,
  getCompletedHistory
} from '../features/tasks.service.js';
import {
  buildHeatmapRange,
  buildRecurringBreakdown,
  buildWeekdayPattern,
  buildTimeSlotPattern,
  computeKpis,
  shiftPeriodAnchor,
  isCurrentPeriod
} from '../features/analytics.heatmap.js';
import { buildTaskAiPrompt, applyTaskJsonUnit, taskUnitToPayload } from '../features/ai.task.service.js';
import { saveRotatingBackup, listBackups, restoreBackup } from '../core/backup.service.js';

function task(id, extra = {}) {
  return normalizeTask({
    id,
    title: id,
    category: 'Lectura',
    date: null,
    ...extra
  });
}

test('recurring habit completions accumulate under one task/category with total time', () => {
  let state = { tasks: [task('run', { title: 'Salir a correr', category: 'Salud', durationMin: 30, recurring: true, date: '2026-12-24' })] };
  state = { ...state, tasks: [state.tasks[0]] };
  state = toggleTaskDone(state, 'run');
  state = toggleTaskDone(state, 'run');
  const run = state.tasks[0];
  assert.equal(run.recurringLog.length, 2);
  assert.deepEqual(run.recurringLog.map((e) => [e.date, e.minutes]), [['2026-12-24', 30], ['2026-12-25', 30]]);
  assert.equal(run.date, '2026-12-26');

  const habits = buildRecurringBreakdown(state);
  assert.equal(habits.length, 1);
  assert.equal(habits[0].title, 'Salir a correr');
  assert.equal(habits[0].categoryLabel, 'Salud');
  assert.equal(habits[0].completions, 2);
  assert.equal(habits[0].totalMinutes, 60);

  const kpi = computeKpis(state);
  assert.equal(kpi.recurringCompletions, 2);
  assert.equal(kpi.recurringMinutes, 60);
  assert.ok(kpi.minutesDone >= 60);

  const range = buildHeatmapRange(state, 'week', '2026-12-24', '2026-12-24');
  assert.equal(range.summary.habitCompletions, 2);
  assert.equal(range.cells.find((c) => c.iso === '2026-12-24').habitCount, 1);
});

test('period navigation shifts by complete calendar periods and detects current period', () => {
  assert.equal(shiftPeriodAnchor('2026-12-24', 'week', -1), '2026-12-17');
  assert.equal(shiftPeriodAnchor('2026-12-24', 'month', -1), '2026-11-01');
  assert.equal(shiftPeriodAnchor('2026-12-24', 'quarter', -1), '2026-09-01');
  assert.equal(shiftPeriodAnchor('2026-12-24', 'half', -1), '2026-06-01');
  assert.equal(shiftPeriodAnchor('2026-12-24', 'year', -1), '2025-12-01');
  assert.equal(isCurrentPeriod('month', '2026-12-10', '2026-12-24'), true);
  assert.equal(isCurrentPeriod('month', '2026-11-10', '2026-12-24'), false);
  const prev = buildHeatmapRange({ tasks: [] }, 'month', '2026-11-10', '2026-12-24');
  assert.equal(prev.startISO, '2026-11-01');
  assert.equal(prev.endISO, '2026-11-30');
  assert.equal(prev.cells.every((c) => c.future === false), true);
});

test('weekday and time-slot patterns aggregate completed activity', () => {
  const state = {
    tasks: [
      task('monday', {
        date: '2026-12-21',
        status: 'done',
        startTime: '09:30',
        pomsDone: 2,
        timeLogs: [{ startTime: '09:00', endTime: '09:45' }]
      }),
      task('friday', { date: '2026-12-25', status: 'done', startTime: '20:00' })
    ]
  };
  const weekday = buildWeekdayPattern(state);
  assert.equal(weekday.buckets[0].label, 'Lun');
  assert.equal(weekday.buckets[0].taskCount, 1);
  assert.equal(weekday.buckets[0].pomCount, 2);
  assert.equal(weekday.buckets[4].taskCount, 1);
  const slots = buildTimeSlotPattern(state);
  const morning = slots.buckets.find((b) => b.key === 'morning');
  assert.equal(morning.minutes, 45);
  assert.equal(morning.activity, 4);
  assert.equal(slots.buckets.find((b) => b.key === 'evening').activity, 1);
});

test('buildTaskAiPrompt includes current task and existing subtask ids', () => {
  const state = {
    tasks: [
      task('project', { title: 'La PS2 chipeada', category: 'Planeación', subcategory: 'YouTube' }),
      task('child', { title: 'Guion', parentId: 'project', relation: 'subtask', order: 0, status: 'done', date: '2026-12-24' })
    ]
  };
  const prompt = buildTaskAiPrompt(state.tasks[0], state);
  assert.ok(prompt.includes('La PS2 chipeada'));
  assert.ok(prompt.includes('id-solo-si-existe'));
  assert.ok(prompt.includes('"id": "child"'));
  assert.ok(prompt.includes('Planeación'));
});

test('applyTaskJsonUnit updates root fields and merges subtasks preserving progress', () => {
  const state = {
    tasks: [
      task('project', {
        title: 'La PS2 chipeada',
        category: 'Planeación',
        date: '2026-12-24',
        status: 'pending',
        pomsDone: 2,
        segmentsTotal: 10,
        segmentsDone: 4,
        timeLogs: [{ startTime: '09:00', endTime: '09:30' }]
      }),
      task('child1', {
        title: 'Guion',
        parentId: 'project',
        relation: 'subtask',
        order: 0,
        date: '2026-12-25',
        status: 'done',
        pomsDone: 3
      }),
      task('untouched', { title: 'Idea suelta', parentId: 'project', relation: 'subtask', order: 1 })
    ]
  };
  const payload = {
    task: {
      id: 'project',
      title: 'La PS2 chipeada · Edición final',
      energy: 'alta',
      notes: 'Plan detallado por fases',
      subtasks: [
        {
          id: 'child1',
          title: 'Guion final',
          durationMin: 60,
          subtasks: [{ title: 'Investigación', durationMin: 20 }]
        },
        { title: 'Locución' }
      ]
    }
  };
  const result = applyTaskJsonUnit(state, 'project', JSON.stringify(payload));
  assert.equal(result.ok, true);
  const root = result.state.tasks.find((t) => t.id === 'project');
  assert.equal(root.title, 'La PS2 chipeada · Edición final');
  assert.equal(root.energy, 'alta');
  assert.equal(root.notes, 'Plan detallado por fases');
  assert.equal(root.date, '2026-12-24');
  assert.equal(root.pomsDone, 2);
  assert.equal(root.segmentsDone, 4);
  assert.equal(root.timeLogs.length, 1);

  const child1 = result.state.tasks.find((t) => t.id === 'child1');
  assert.equal(child1.title, 'Guion final');
  assert.equal(child1.durationMin, 60);
  assert.equal(child1.status, 'done');
  assert.equal(child1.date, '2026-12-25');
  assert.equal(child1.pomsDone, 3);
  assert.ok(result.state.tasks.some((t) => t.title === 'Investigación' && t.parentId === 'child1' && t.relation === 'subtask'));
  assert.ok(result.state.tasks.some((t) => t.title === 'Locución' && t.parentId === 'project'));
  assert.ok(result.state.tasks.some((t) => t.id === 'untouched'));
  assert.equal(result.summary.createdSubtasks, 2);
  assert.equal(result.summary.updatedSubtasks, 1);
  assert.equal(applyTaskJsonUnit(state, 'project', '{mal json').ok, false);
});

test('taskUnitToPayload turns a single JSON task unit with nested subtasks into an additive payload', () => {
  const unit = {
    task: {
      title: 'Proyecto nuevo',
      category: 'Proyectos',
      energy: 'alta',
      subtasks: [
        { title: 'Fase 1', subtasks: [{ title: 'Tarea hija' }] },
        { title: 'Fase 2' }
      ]
    }
  };
  const res = taskUnitToPayload(JSON.stringify(unit));
  assert.equal(res.ok, true);
  assert.equal(res.payload.tasks.length, 4);
  const root = res.payload.tasks[0];
  assert.equal(root.title, 'Proyecto nuevo');
  assert.equal(root.parentId, null);
  assert.equal(res.payload.tasks.filter((t) => t.parentId === root.id).length, 2);
  const phase1 = res.payload.tasks.find((t) => t.title === 'Fase 1');
  assert.equal(res.payload.tasks.find((t) => t.title === 'Tarea hija').parentId, phase1.id);
  assert.equal(res.payload.tasks.find((t) => t.title === 'Fase 1').category, 'Proyectos');
  assert.equal(taskUnitToPayload({ task: { notes: 'sin titulo' } }).ok, false);
});

test('getCompletedHistory filters done tasks by search, category and date range', () => {
  const state = {
    tasks: [
      task('a', { title: 'Leer libro', category: 'Lectura', status: 'done', date: '2026-12-20' }),
      task('b', { title: 'Informe trabajo', category: 'Trabajo', status: 'done', date: '2026-12-22' }),
      task('c', { title: 'Pendiente', category: 'Lectura', status: 'pending', date: '2026-12-22' })
    ]
  };
  assert.deepEqual(getCompletedHistory(state).map((t) => t.id), ['b', 'a']);
  assert.deepEqual(getCompletedHistory(state, { search: 'libro' }).map((t) => t.id), ['a']);
  assert.deepEqual(getCompletedHistory(state, { category: 'Trabajo' }).map((t) => t.id), ['b']);
  assert.deepEqual(getCompletedHistory(state, { from: '2026-12-21', to: '2026-12-23' }).map((t) => t.id), ['b']);
});

test('rotating backup keeps latest snapshots and respects cooldown', () => {
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  try {
    saveRotatingBackup({ tasks: [task('a')] }, '2026-12-24T10:00:00.000Z');
    saveRotatingBackup({ tasks: [task('a'), task('b')] }, '2026-12-24T10:02:00.000Z');
    assert.equal(listBackups().length, 1);
    assert.equal(listBackups()[0].state.tasks.length, 2);
    saveRotatingBackup({ tasks: [task('c')] }, '2026-12-24T10:10:00.000Z');
    assert.equal(listBackups().length, 2);
    assert.equal(listBackups()[0].state.tasks[0].id, 'c');
    for (let i = 0; i < 5; i++) {
      saveRotatingBackup({ tasks: [task(`x${i}`)] }, `2026-12-24T${11 + i}:00:00.000Z`);
    }
    assert.equal(listBackups().length, 4);
    const restored = restoreBackup(0);
    assert.ok(restored.tasks.length === 1);
  } finally {
    delete globalThis.localStorage;
  }
});
