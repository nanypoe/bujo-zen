import test from 'node:test';
import assert from 'node:assert/strict';
import { normalizeTask } from '../core/schema.validator.js';
import {
  deleteTask,
  getDescendantIds,
  getSubtasks,
  createSubtaskBatch,
  moveSubtask,
  toggleTaskDone,
  finishRecurringTask,
  getTaskTimeSummary
} from '../features/tasks.service.js';
import { rollRecurringTasks, findOverdueTasks, carryOverdueToFloating } from '../features/carryover.planner.js';
import { addRamItem, getNotePreview, promoteRamToTask } from '../features/ram-queue.service.js';

function task(id, extra = {}) {
  return normalizeTask({
    id,
    title: id,
    category: 'Lectura',
    date: null,
    ...extra
  });
}

test('normalizeTask accepts recurring, order and valid time logs only', () => {
  const normalized = task('rutina', {
    recurring: true,
    order: 3,
    timeLogs: [
      { startTime: '09:00', endTime: '10:15', note: 'Lectura', kind: 'activity' },
      { startTime: '10:30', endTime: '10:45', note: 'Llamada', kind: 'interruption' },
      { startTime: '11:00', endTime: '10:00', note: 'Inválido' },
      { startTime: 'mal', endTime: '12:00' }
    ]
  });
  assert.equal(normalized.recurring, true);
  assert.equal(normalized.order, 3);
  assert.equal(normalized.timeLogs.length, 2);
  assert.deepEqual(
    normalized.timeLogs.map((l) => [l.startTime, l.endTime, l.minutes, l.kind]),
    [['09:00', '10:15', 75, 'activity'], ['10:30', '10:45', 15, 'interruption']]
  );
});

test('getTaskTimeSummary separates focus and interruption minutes', () => {
  const t = task('trabajo', {
    timeLogs: [
      { startTime: '09:00', endTime: '10:00' },
      { startTime: '10:00', endTime: '10:20', kind: 'interruption' }
    ]
  });
  const summary = getTaskTimeSummary(t);
  assert.equal(summary.focusMinutes, 60);
  assert.equal(summary.interruptionMinutes, 20);
  assert.equal(summary.totalMinutes, 80);
  assert.equal(summary.entries.length, 2);
});

test('getDescendantIds and deleteTask remove the full cascade without touching other tasks', () => {
  const state = {
    tasks: [
      task('project', { title: 'Proyecto' }),
      task('phase', { title: 'Fase', parentId: 'project', relation: 'subtask' }),
      task('leaf', { title: 'Tarea', parentId: 'phase', relation: 'subtask' }),
      task('leaf2', { title: 'Otra tarea', parentId: 'project', relation: 'subtask' }),
      task('other', { title: 'Otra' })
    ]
  };
  assert.deepEqual(getDescendantIds(state, 'project').sort(), ['leaf', 'leaf2', 'phase']);
  const afterPhase = deleteTask(state, 'phase');
  assert.deepEqual(afterPhase.tasks.map((t) => t.id).sort(), ['leaf2', 'other', 'project']);
  const afterProject = deleteTask(state, 'project');
  assert.deepEqual(afterProject.tasks.map((t) => t.id), ['other']);
});

test('getDescendantIds tolerates cyclic parent references', () => {
  const state = {
    tasks: [
      task('a', { parentId: 'b', relation: 'subtask' }),
      task('b', { parentId: 'a', relation: 'subtask' })
    ]
  };
  assert.deepEqual(getDescendantIds(state, 'a').sort(), ['b']);
});

test('deleteTask clears the Pomodoro binding when the focused task is removed', () => {
  const state = {
    tasks: [task('focus')],
    pomodoro: { taskId: 'focus', modeMinutes: 25, remainingSeconds: 1500, running: false, endsAt: null }
  };
  const next = deleteTask(state, 'focus');
  assert.equal(next.pomodoro.taskId, null);
  assert.equal(next.pomodoro.modeMinutes, 25);
});

test('moveSubtask reorders siblings by priority and getSubtasks respects order', () => {
  let state = { tasks: [task('project')] };
  state = createSubtaskBatch(state, 'project', 'A\nB\nC').state;
  const ids = getSubtasks(state, 'project').map((t) => t.id);
  assert.deepEqual(getSubtasks(state, 'project').map((t) => t.title), ['A', 'B', 'C']);
  assert.deepEqual(getSubtasks(state, 'project').map((t) => t.order), [0, 1, 2]);

  state = moveSubtask(state, ids[1], -1);
  assert.deepEqual(getSubtasks(state, 'project').map((t) => t.title), ['B', 'A', 'C']);
  state = moveSubtask(state, ids[0], 1);
  assert.deepEqual(getSubtasks(state, 'project').map((t) => t.title), ['B', 'C', 'A']);
  const unchanged = moveSubtask(state, ids[0], 1);
  assert.equal(unchanged, state);
});

test('recurring task completion moves it to the next day pending; finishRecurringTask ends it', () => {
  let state = { tasks: [task('run', { recurring: true, date: '2026-01-15' })] };
  state = toggleTaskDone(state, 'run');
  assert.equal(state.tasks[0].status, 'pending');
  assert.equal(state.tasks[0].date, '2026-01-16');
  assert.equal(state.tasks[0].recurring, true);

  state = finishRecurringTask(state, 'run', '2026-01-15');
  assert.equal(state.tasks[0].status, 'done');
  assert.equal(state.tasks[0].recurring, false);
  assert.equal(state.tasks[0].date, '2026-01-15');
});

test('rollRecurringTasks keeps habits out of floating and brings them to today', () => {
  const state = {
    tasks: [
      task('habit', { recurring: true, date: '2026-01-14', status: 'pending' }),
      task('overdue', { date: '2026-01-14', status: 'pending' }),
      task('futureHabit', { recurring: true, date: '2026-01-16', status: 'pending' })
    ]
  };
  const rolled = rollRecurringTasks(state, '2026-01-15');
  assert.equal(rolled.tasks.find((t) => t.id === 'habit').date, '2026-01-15');
  assert.equal(rolled.tasks.find((t) => t.id === 'habit').status, 'pending');
  assert.equal(rolled.tasks.find((t) => t.id === 'futureHabit').date, '2026-01-16');
  assert.deepEqual(findOverdueTasks(rolled, '2026-01-15').map((t) => t.id), ['overdue']);
  const carried = carryOverdueToFloating(rolled, '2026-01-15');
  assert.equal(carried.tasks.find((t) => t.id === 'habit').date, '2026-01-15');
  assert.equal(carried.tasks.find((t) => t.id === 'overdue').date, null);
});

test('getNotePreview renders only a short sentence even for long transcriptions', () => {
  const long = 'Comprar pan y leche. Después llamar al mecánico para revisar los frenos del coche y confirmar la cita de la semana que viene.';
  assert.equal(getNotePreview(long, 40), 'Comprar pan y leche.');
  assert.equal(getNotePreview('Una nota larga sin puntuación que debería recortarse de forma segura', 20), 'Una nota larga sin…');
  assert.equal(getNotePreview('  '), '');
});

test('promoteRamToTask uses the requested title and stores the note as task notes', () => {
  const longNote = 'Transcripción larga de una nota de voz que no debe usarse como título de la tarea.';
  let state = { tasks: [], ramQueue: [] };
  state = addRamItem(state, longNote);
  const noteId = state.ramQueue[0].id;
  const next = promoteRamToTask(state, noteId, '2026-01-15', { title: 'Comprar pan' });
  const created = next.tasks[0];
  assert.equal(created.title, 'Comprar pan');
  assert.equal(created.notes, longNote);
  assert.equal(created.date, '2026-01-15');
  assert.equal(next.ramQueue.length, 0);

  let floatingState = addRamItem({ tasks: [], ramQueue: [] }, 'Idea suelta');
  const floatingId = floatingState.ramQueue[0].id;
  const floating = promoteRamToTask(floatingState, floatingId, null, { title: 'Idea' });
  assert.equal(floating.tasks[0].date, null);
  assert.equal(floating.tasks[0].notes, 'Idea suelta');
});
