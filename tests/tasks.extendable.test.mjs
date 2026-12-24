import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTask } from '../core/schema.validator.js';
import {
  setTaskSegments,
  incrementTaskSegment,
  toggleTaskDone,
  createDerivedTask,
  getSubtasks,
  getSubtaskSummary,
  createSubtaskBatch
} from '../features/tasks.service.js';
import { findOverdueTasks, carryOverdueToFloating } from '../features/carryover.planner.js';

function baseTask(extra = {}) {
  return normalizeTask({
    id: 't1',
    title: 'Leer El señor de los anillos',
    category: 'Lectura',
    subcategory: 'Libros',
    energy: 'alta',
    durationMin: 30,
    ...extra
  });
}

test('normalizeTask keeps valid segment progress and clamps out-of-range values', () => {
  const task = normalizeTask({
    title: 'Libro',
    segmentsTotal: 32,
    segmentsDone: 23,
    segmentUnit: 'capítulos'
  });
  assert.equal(task.segmentsTotal, 32);
  assert.equal(task.segmentsDone, 23);
  assert.equal(task.segmentUnit, 'capítulos');

  const overflow = normalizeTask({ title: 'X', segmentsTotal: 10, segmentsDone: 99 });
  assert.equal(overflow.segmentsTotal, 10);
  assert.equal(overflow.segmentsDone, 10);

  const invalid = normalizeTask({ title: 'X', segmentsTotal: -4, segmentsDone: 3 });
  assert.equal(invalid.segmentsTotal, 0);
  assert.equal(invalid.segmentsDone, 0);
});

test('setTaskSegments completes the task at the last segment and reopens it when lowered', () => {
  let state = { tasks: [baseTask({ segmentsTotal: 32, segmentsDone: 22 })] };

  state = setTaskSegments(state, 't1', 23);
  assert.equal(state.tasks[0].status, 'pending');
  assert.equal(state.tasks[0].segmentsDone, 23);

  state = setTaskSegments(state, 't1', 32);
  assert.equal(state.tasks[0].status, 'done');
  assert.equal(state.tasks[0].segmentsDone, 32);

  state = setTaskSegments(state, 't1', 31);
  assert.equal(state.tasks[0].status, 'pending');
  assert.equal(state.tasks[0].segmentsDone, 31);
});

test('incrementTaskSegment advances one segment without exceeding total', () => {
  let state = { tasks: [baseTask({ segmentsTotal: 32, segmentsDone: 31 })] };
  state = incrementTaskSegment(state, 't1');
  assert.equal(state.tasks[0].segmentsDone, 32);
  assert.equal(state.tasks[0].status, 'done');

  state = incrementTaskSegment(state, 't1');
  assert.equal(state.tasks[0].segmentsDone, 32);
});

test('manually completing a task keeps its partial segment progress', () => {
  let state = { tasks: [baseTask({ segmentsTotal: 32, segmentsDone: 23 })] };
  state = toggleTaskDone(state, 't1');
  assert.equal(state.tasks[0].status, 'done');
  assert.equal(state.tasks[0].segmentsDone, 23);
});

test('createDerivedTask creates a floating task or subtask inheriting the source taxonomy', () => {
  const source = baseTask({
    id: 'src',
    segmentsTotal: 32,
    segmentsDone: 32,
    status: 'done',
    durationMin: 45
  });
  const state = { tasks: [source] };

  const next = createDerivedTask(state, 'src', {
    title: 'Escribir reseña del libro',
    relation: 'subtask',
    durationMin: 60
  });
  assert.ok(next.task);
  assert.equal(next.task.title, 'Escribir reseña del libro');
  assert.equal(next.task.date, null);
  assert.equal(next.task.parentId, 'src');
  assert.equal(next.task.relation, 'subtask');
  assert.equal(next.task.category, 'Lectura');
  assert.equal(next.task.subcategory, 'Libros');
  assert.equal(next.task.energy, 'alta');
  assert.equal(next.task.durationMin, 60);
  assert.equal(next.task.status, 'pending');
  assert.equal(next.state.tasks.length, 2);

  const floating = createDerivedTask(next.state, 'src', {
    title: 'Preparar análisis',
    relation: 'next'
  });
  assert.equal(floating.task.relation, 'next');
  assert.equal(floating.task.durationMin, 45);
  assert.equal(floating.task.date, null);

  const invalid = createDerivedTask(next.state, 'src', { title: '   ' });
  assert.equal(invalid.task, null);
  assert.equal(invalid.state.tasks.length, 2);
});

test('createSubtaskBatch splits a project into floating subtasks and summarizes progress', () => {
  const project = baseTask({ id: 'project', title: 'Chronopixel: La PS2 chipeada' });
  let state = { tasks: [project] };

  const batch = createSubtaskBatch(state, 'project', '- Ideación\n- Planeación\n\n- Guion');
  assert.equal(batch.count, 3);
  state = batch.state;
  assert.deepEqual(getSubtasks(state, 'project').map((t) => t.title), ['Ideación', 'Planeación', 'Guion']);
  assert.ok(getSubtasks(state, 'project').every((t) => t.date === null && t.relation === 'subtask' && t.parentId === 'project'));

  assert.deepEqual(getSubtaskSummary(state, 'project'), {
    total: 3,
    done: 0,
    tasks: getSubtasks(state, 'project')
  });

  const guion = getSubtasks(state, 'project').find((t) => t.title === 'Guion');
  const nested = createSubtaskBatch(state, guion.id, 'Investigación\nBorrador');
  state = nested.state;
  assert.equal(nested.count, 2);
  assert.equal(getSubtasks(state, guion.id).length, 2);
  assert.equal(getSubtaskSummary(state, 'project').total, 3);

  state = toggleTaskDone(state, guion.id);
  assert.equal(getSubtaskSummary(state, 'project').done, 1);
});

test('a subtask can be scheduled on a day while its parent stays floating', () => {
  let state = { tasks: [baseTask({ id: 'project', title: 'La PS2 chipeada' })] };
  state = createSubtaskBatch(state, 'project', 'Guion').state;
  const child = getSubtasks(state, 'project')[0];

  const scheduled = {
    ...state,
    tasks: state.tasks.map((t) => (t.id === child.id ? { ...t, date: '2026-01-15' } : t))
  };
  const parent = scheduled.tasks.find((t) => t.id === 'project');
  const scheduledChild = scheduled.tasks.find((t) => t.id === child.id);
  assert.equal(parent.date, null);
  assert.equal(scheduledChild.date, '2026-01-15');
  assert.equal(scheduledChild.parentId, 'project');
});

test('a task with partial progress from yesterday floats with its progress intact', () => {
  const state = {
    tasks: [{
      ...baseTask({
        date: '2026-01-14',
        status: 'pending',
        segmentsTotal: 32,
        segmentsDone: 23
      })
    }]
  };
  const overdue = findOverdueTasks(state, '2026-01-15');
  assert.equal(overdue.length, 1);
  const carried = carryOverdueToFloating(state, '2026-01-15');
  assert.equal(carried.tasks[0].date, null);
  assert.equal(carried.tasks[0].segmentsDone, 23);
  assert.equal(carried.tasks[0].segmentsTotal, 32);
});
