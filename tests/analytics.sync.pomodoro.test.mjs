import test from 'node:test';
import assert from 'node:assert/strict';
import {
  HEATMAP_RANGES,
  getPeriodBounds,
  buildHeatmapRange,
  buildActivityTrend,
  buildHeatmapData
} from '../features/analytics.heatmap.js';
import { normalizeTask } from '../core/schema.validator.js';
import { normalizeTaxonomy } from '../features/taxonomy.catalog.js';
import { stopPomodoroEarly, startPomodoro } from '../features/pomodoro.engine.js';
import { addTaskTimeLog } from '../features/tasks.service.js';
import { planSyncPayload, syncStateWithPayload, mergePayloads } from '../core/sync.merge.js';

function task(id, extra = {}) {
  return normalizeTask({
    id,
    title: id,
    category: 'Lectura',
    date: null,
    ...extra
  });
}

test('analytics exposes weekly default and all requested ranges', () => {
  assert.deepEqual(HEATMAP_RANGES.map((r) => r.key), ['week', 'month', 'quarter', 'half', 'year']);
  assert.equal(getPeriodBounds('week', '2026-12-24').startISO, '2026-12-21');
  assert.equal(getPeriodBounds('week', '2026-12-24').endISO, '2026-12-27');
  assert.equal(getPeriodBounds('month', '2026-12-24').totalDays, 31);
  assert.equal(getPeriodBounds('quarter', '2026-12-24').startISO, '2026-10-01');
  assert.equal(getPeriodBounds('half', '2026-12-24').startISO, '2026-07-01');
  const year = getPeriodBounds('year', '2026-12-24');
  assert.equal(year.startISO, '2026-01-01');
  assert.equal(year.endISO, '2026-12-31');
  assert.equal(year.totalDays, 365);
  assert.equal(year.weeks, 53);
  const leap = getPeriodBounds('year', '2024-12-24');
  assert.equal(leap.totalDays, 366);
  assert.equal(leap.weeks, 52);
});

test('buildHeatmapRange counts completed tasks and completed pomodoros in the period', () => {
  const state = {
    tasks: [
      task('a', { date: '2026-12-24', status: 'done', pomsDone: 2, timeLogs: [{ startTime: '09:00', endTime: '09:45' }] }),
      task('b', { date: '2026-12-24', status: 'pending', pomsDone: 1 }),
      task('floatingDone', { date: null, status: 'done', updatedAt: '2026-12-23T12:00:00.000Z' }),
      task('nov', { date: '2026-11-30', status: 'done' })
    ]
  };
  const week = buildHeatmapRange(state, 'week', '2026-12-24');
  assert.equal(week.totalDays, 7);
  assert.equal(week.mode, 'week');
  assert.equal(week.cells.length, 7);
  assert.equal(week.summary.doneTasks, 2);
  assert.equal(week.summary.pomsDone, 3);
  assert.equal(week.summary.activeDays, 2);
  assert.equal(week.summary.manualMinutes, 45);
  const dec24 = week.cells.find((c) => c.iso === '2026-12-24');
  assert.equal(dec24.taskCount, 1);
  assert.equal(dec24.pomCount, 3);
  assert.equal(dec24.value, 4);
  assert.ok(dec24.level >= 1);

  const quarter = buildHeatmapRange(state, 'quarter', '2026-12-24');
  assert.equal(quarter.summary.doneTasks, 3);
  assert.ok(quarter.columns.length >= 13);
  assert.ok(quarter.cells.some((c) => c.iso === '2026-11-30'));
  assert.ok(buildHeatmapData(state, 65, '2026-12-24').length === 65);
});

test('buildActivityTrend produces readable buckets per range', () => {
  const state = {
    tasks: [
      task('a', { date: '2026-12-24', status: 'done', pomsDone: 2 }),
      task('b', { date: '2026-12-22', status: 'pending', pomsDone: 1 })
    ]
  };
  const week = buildActivityTrend(state, 'week', '2026-12-24');
  assert.equal(week.points.length, 7);
  assert.equal(week.points.find((p) => p.startISO === '2026-12-24').total, 3);
  assert.equal(buildActivityTrend(state, 'half', '2026-12-24').points.length, 6);
  assert.equal(buildActivityTrend(state, 'year', '2026-12-24').points.length, 12);
});

test('taxonomy aliases migrate old category names to generic ones', () => {
  assert.equal(normalizeTaxonomy({ category: 'Proyectos (Creación)' }).category, 'Proyectos');
  assert.equal(normalizeTaxonomy({ category: 'Servicios / Trabajos puntuales' }).category, 'Negocios');
  assert.equal(normalizeTaxonomy({ category: 'Planeación', subcategory: 'YouTube Chronopixel' }).subcategory, 'YouTube');
});

test('stopPomodoroEarly resets the timer and returns elapsed minutes/log for a linked task', () => {
  const base = { taskId: 't1', modeMinutes: 25, remainingSeconds: 1500, running: false, endsAt: null };
  const started = startPomodoro(base, new Date('2026-12-24T10:00:00'));
  const res = stopPomodoroEarly(started, new Date('2026-12-24T10:10:00'));
  assert.equal(res.elapsedMinutes, 10);
  assert.equal(res.pomodoro.remainingSeconds, 1500);
  assert.equal(res.pomodoro.running, false);
  assert.equal(res.pomodoro.taskId, 't1');
  assert.equal(res.log.startTime, '10:00');
  assert.equal(res.log.endTime, '10:10');
  assert.equal(res.log.kind, 'activity');

  const tiny = stopPomodoroEarly(started, new Date('2026-12-24T10:00:30'));
  assert.equal(tiny.elapsedMinutes, 0);
  assert.equal(tiny.log, null);
});

test('addTaskTimeLog normalizes and appends manual time entries', () => {
  const state = { tasks: [task('t1', { date: '2026-12-24' })] };
  const next = addTaskTimeLog(state, 't1', { startTime: '10:00', endTime: '10:15', note: 'Parcial' });
  assert.equal(next.tasks[0].timeLogs.length, 1);
  assert.equal(next.tasks[0].timeLogs[0].minutes, 15);
  assert.equal(next.tasks[0].timeLogs[0].id.startsWith('log_'), true);
});

test('syncStateWithPayload replaces local data with the JSON file and removes missing items', () => {
  const local = {
    meta: { version: 1 },
    tasks: [
      task('shared', { title: 'Versión local', date: '2026-12-20' }),
      task('localOnly', { title: 'Solo local' })
    ],
    ramQueue: [{ id: 'r_local', text: 'Nota local', createdAt: '2026-12-20T10:00:00.000Z' }],
    dailySettings: { '2026-12-20': { flexibleWindow: true } },
    preferences: { wipLimit: 5 },
    pomodoro: { taskId: 'localOnly', modeMinutes: 25, remainingSeconds: 1500, running: false, endsAt: null }
  };
  const payload = {
    tasks: [
      task('shared', { title: 'Versión del archivo', date: '2026-12-21' }),
      task('fileOnly', { title: 'Solo archivo', date: '2026-12-22' })
    ],
    ramQueue: [{ id: 'r_file', text: 'Nota archivo', createdAt: '2026-12-21T10:00:00.000Z' }],
    dailySettings: { '2026-12-21': { flexibleWindow: false } }
  };
  const plan = planSyncPayload(local, payload);
  assert.equal(plan.tasks.added, 1);
  assert.equal(plan.tasks.updated, 1);
  assert.equal(plan.tasks.removed, 1);
  assert.deepEqual(plan.removedTaskTitles, ['Solo local']);
  assert.equal(plan.ram.added, 1);
  assert.equal(plan.ram.removed, 1);

  const synced = syncStateWithPayload(local, payload);
  assert.deepEqual(synced.tasks.map((t) => [t.id, t.title]), [
    ['shared', 'Versión del archivo'],
    ['fileOnly', 'Solo archivo']
  ]);
  assert.deepEqual(synced.ramQueue.map((r) => r.id), ['r_file']);
  assert.deepEqual(synced.dailySettings, { '2026-12-21': { flexibleWindow: false } });
  assert.equal(synced.pomodoro.taskId, null);
  assert.equal(local.tasks.length, 2);
});

test('mergePayloads adds AI-generated tasks without deleting or replacing local tasks', () => {
  const stamp = '2026-12-24T10:00:00.000Z';
  const local = {
    tasks: [task('local', { title: 'Tarea local', date: '2026-12-24', updatedAt: stamp })],
    ramQueue: [{ id: 'r_local', text: 'Nota local', createdAt: '2026-12-24T10:00:00.000Z' }],
    dailySettings: { '2026-12-24': { flexibleWindow: true } }
  };
  const aiPayload = {
    tasks: [
      task('ai1', { title: 'Tarea IA 1', date: '2026-12-25' }),
      task('local', { title: 'Tarea local', date: '2026-12-24', updatedAt: stamp }) // duplicado semántico
    ],
    ramQueue: [],
    dailySettings: {}
  };
  const merged = mergePayloads(local, aiPayload);
  assert.equal(merged.summary.addedTasks, 1);
  assert.equal(merged.summary.skippedTasks, 1);
  assert.deepEqual(merged.nextState.tasks.map((t) => t.title), ['Tarea local', 'Tarea IA 1']);
  assert.equal(merged.nextState.ramQueue.length, 1);
  assert.equal(merged.nextState.dailySettings['2026-12-24'].flexibleWindow, true);
});

test('syncStateWithPayload deduplicates repeated ids in the incoming file', () => {
  const payload = {
    tasks: [
      task('dup', { title: 'Primera' }),
      task('dup', { title: 'Segunda' })
    ],
    ramQueue: [],
    dailySettings: {}
  };
  const synced = syncStateWithPayload({ tasks: [], ramQueue: [], dailySettings: {} }, payload);
  assert.equal(synced.tasks.length, 1);
  assert.equal(synced.tasks[0].title, 'Segunda');
});
