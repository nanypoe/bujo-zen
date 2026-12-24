import test from 'node:test';
import assert from 'node:assert/strict';
import {
  findOverdueTasks,
  carryOverdueToFloating,
  scheduleCarryoverToday,
  parseHM,
  formatHM
} from '../features/carryover.planner.js';

function task(id, extra = {}) {
  return {
    id,
    title: id,
    date: null,
    startTime: '',
    durationMin: 30,
    energy: 'media',
    status: 'pending',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...extra
  };
}

function state(tasks, dailySettings = {}) {
  return {
    tasks,
    ramQueue: [],
    dailySettings,
    pomodoro: {},
    preferences: {}
  };
}

test('parseHM / formatHM round-trip', () => {
  assert.equal(parseHM('08:30'), 510);
  assert.equal(formatHM(510), '08:30');
  assert.equal(parseHM('24:00'), null);
});

test('findOverdueTasks only picks pending tasks before today', () => {
  const s = state([
    task('yesterday', { date: '2026-01-14', status: 'pending' }),
    task('done', { date: '2026-01-14', status: 'done' }),
    task('today', { date: '2026-01-15', status: 'pending' }),
    task('floating', { date: null }),
    task('older', { date: '2026-01-10' })
  ]);
  const overdue = findOverdueTasks(s, '2026-01-15');
  assert.deepEqual(overdue.map((t) => t.id), ['older', 'yesterday']);
});

test('carryOverdueToFloating clears date but keeps preferred time', () => {
  const s = state([
    task('late', { date: '2026-01-14', startTime: '09:30', status: 'pending' }),
    task('done', { date: '2026-01-14', status: 'done' }),
    task('today', { date: '2026-01-15' })
  ]);
  const next = carryOverdueToFloating(s, '2026-01-15');
  const late = next.tasks.find((t) => t.id === 'late');
  assert.equal(late.date, null);
  assert.equal(late.startTime, '09:30');
  assert.equal(next.tasks.find((t) => t.id === 'done').date, '2026-01-14');
  assert.equal(carryOverdueToFloating(state([task('today', { date: '2026-01-15' })]), '2026-01-15').tasks[0].date, '2026-01-15');
});

test('schedules an incoming task in the earliest free gap today', () => {
  const s = state([
    task('existing', { date: '2026-01-15', startTime: '09:00', durationMin: 60 }),
    task('incoming', { date: null, startTime: '09:00', durationMin: 30 })
  ]);
  const result = scheduleCarryoverToday(s, '2026-01-15', ['incoming']);
  const incoming = result.state.tasks.find((t) => t.id === 'incoming');
  assert.equal(incoming.date, '2026-01-15');
  assert.equal(incoming.startTime, '08:00');
  assert.deepEqual(result.scheduledTodayIds, ['incoming']);
  assert.equal(result.rescheduled.length, 0);
});

test('bumps the latest pending task when today is full and reschedules it to tomorrow', () => {
  const s = state([
    task('morning', { date: '2026-01-15', startTime: '08:00', durationMin: 360 }),
    task('afternoon', { date: '2026-01-15', startTime: '14:00', durationMin: 360 }),
    task('incoming', { date: null, startTime: '09:00', durationMin: 60 })
  ]);
  const result = scheduleCarryoverToday(s, '2026-01-15', ['incoming']);
  const incoming = result.state.tasks.find((t) => t.id === 'incoming');
  const afternoon = result.state.tasks.find((t) => t.id === 'afternoon');
  const morning = result.state.tasks.find((t) => t.id === 'morning');
  assert.equal(incoming.date, '2026-01-15');
  assert.equal(morning.date, '2026-01-15');
  assert.equal(afternoon.date, '2026-01-16');
  assert.equal(afternoon.startTime, '14:00');
  assert.equal(result.rescheduled.length, 1);
  assert.equal(result.rescheduled[0].id, 'afternoon');
});

test('skips already occupied blocks on future days when rescheduling', () => {
  const s = state([
    task('fulltoday', { date: '2026-01-15', startTime: '08:00', durationMin: 720, status: 'done' }),
    task('tomorrowblock', { date: '2026-01-16', startTime: '08:00', durationMin: 120 }),
    task('incoming', { date: null, startTime: '09:00', durationMin: 60 })
  ]);
  const result = scheduleCarryoverToday(s, '2026-01-15', ['incoming']);
  const incoming = result.state.tasks.find((t) => t.id === 'incoming');
  assert.equal(incoming.date, '2026-01-16');
  assert.equal(incoming.startTime, '10:00');
});

test('uses the flexible window for today when enabled', () => {
  const s = state([
    task('day', { date: '2026-01-15', startTime: '08:00', durationMin: 720 }),
    task('incoming', { date: null, startTime: '07:00', durationMin: 60 })
  ], { '2026-01-15': { flexibleWindow: true } });
  const result = scheduleCarryoverToday(s, '2026-01-15', ['incoming']);
  const incoming = result.state.tasks.find((t) => t.id === 'incoming');
  assert.equal(incoming.date, '2026-01-15');
  assert.equal(incoming.startTime, '07:00');
});

test('leaves task floating when no slot exists within maxDays', () => {
  const s = state([
    task('fulltoday', { date: '2026-01-15', startTime: '08:00', durationMin: 720, status: 'done' }),
    task('fulltomorrow', { date: '2026-01-16', startTime: '08:00', durationMin: 720, status: 'done' }),
    task('incoming', { date: null, startTime: '09:00', durationMin: 60 })
  ]);
  const result = scheduleCarryoverToday(s, '2026-01-15', ['incoming'], { maxDays: 1 });
  const incoming = result.state.tasks.find((t) => t.id === 'incoming');
  assert.equal(incoming.date, null);
  assert.equal(incoming.startTime, '');
  assert.deepEqual(result.leftFloatingIds, ['incoming']);
});

test('bumped task can be re-fitted into another gap today', () => {
  const s = state([
    task('a', { date: '2026-01-15', startTime: '08:00', durationMin: 240 }),
    task('b', { date: '2026-01-15', startTime: '15:00', durationMin: 120 }),
    task('incoming', { date: null, startTime: '15:00', durationMin: 240 })
  ]);
  const result = scheduleCarryoverToday(s, '2026-01-15', ['incoming']);
  const incoming = result.state.tasks.find((t) => t.id === 'incoming');
  const b = result.state.tasks.find((t) => t.id === 'b');
  assert.equal(incoming.date, '2026-01-15');
  assert.equal(incoming.startTime, '15:00');
  assert.equal(b.date, '2026-01-15');
  assert.equal(b.startTime, '12:00');
  assert.equal(result.rescheduled.length, 0);
});
