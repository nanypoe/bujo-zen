/**
 * Motor Pomodoro inteligente: 5/10/15/25/45m + custom, pausa, +/-5m, ETA dinámico y persistencia.
 */
import { calculateETAFromRemaining, pad2, formatTimeHM } from '../core/clock.service.js';

export const POMODORO_PRESETS = [5, 10, 15, 25, 45];

export function formatRemaining(seconds) {
  const s = Math.max(0, Math.round(seconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${pad2(mins)}:${pad2(secs)}`;
}

export function getPomodoroSnapshot(pomodoroState, now = new Date()) {
  const p = pomodoroState || {
    taskId: null,
    modeMinutes: 25,
    remainingSeconds: 25 * 60,
    running: false,
    endsAt: null
  };

  let remaining = p.remainingSeconds;
  if (p.running && p.endsAt) {
    remaining = Math.max(0, Math.round((p.endsAt - now.getTime()) / 1000));
  }

  return {
    ...p,
    remainingSeconds: remaining,
    display: formatRemaining(remaining),
    eta: calculateETAFromRemaining(remaining, now)
  };
}

export function setPomodoroDuration(pomodoroState, minutes, now = new Date()) {
  const m = Math.max(1, Math.min(180, Number(minutes) || 25));
  const remainingSeconds = m * 60;
  return {
    ...pomodoroState,
    modeMinutes: m,
    remainingSeconds,
    running: false,
    endsAt: null
  };
}

export function startPomodoro(pomodoroState, now = new Date()) {
  const remaining = Math.max(1, pomodoroState.remainingSeconds || (pomodoroState.modeMinutes || 25) * 60);
  return {
    ...pomodoroState,
    remainingSeconds: remaining,
    running: true,
    endsAt: now.getTime() + remaining * 1000
  };
}

export function pausePomodoro(pomodoroState, now = new Date()) {
  const snap = getPomodoroSnapshot(pomodoroState, now);
  return {
    ...pomodoroState,
    remainingSeconds: snap.remainingSeconds,
    running: false,
    endsAt: null
  };
}

export function adjustPomodoroMinutes(pomodoroState, deltaMinutes, now = new Date()) {
  const snap = getPomodoroSnapshot(pomodoroState, now);
  const nextRemaining = Math.max(60, Math.min(180 * 60, snap.remainingSeconds + deltaMinutes * 60));
  return {
    ...pomodoroState,
    remainingSeconds: nextRemaining,
    endsAt: pomodoroState.running ? now.getTime() + nextRemaining * 1000 : null
  };
}

export function resetPomodoro(pomodoroState) {
  const m = pomodoroState.modeMinutes || 25;
  return {
    ...pomodoroState,
    remainingSeconds: m * 60,
    running: false,
    endsAt: null
  };
}

export function bindPomodoroTask(pomodoroState, taskId) {
  return {
    ...pomodoroState,
    taskId: taskId || null
  };
}

export function getPomodoroElapsedSeconds(pomodoroState, now = new Date()) {
  const snap = getPomodoroSnapshot(pomodoroState, now);
  const total = (Number(snap.modeMinutes) || 25) * 60;
  return Math.max(0, total - Math.max(0, snap.remainingSeconds));
}

export function stopPomodoroEarly(pomodoroState, now = new Date()) {
  const elapsedSeconds = getPomodoroElapsedSeconds(pomodoroState, now);
  const elapsedMinutes = Math.floor(elapsedSeconds / 60);
  let log = null;
  if (elapsedMinutes >= 1) {
    const startTime = formatTimeHM(new Date(now.getTime() - elapsedMinutes * 60000));
    const endTime = formatTimeHM(now);
    if (startTime < endTime) {
      log = {
        startTime,
        endTime,
        note: 'Pomodoro detenido antes',
        kind: 'activity'
      };
    }
  }
  return {
    pomodoro: resetPomodoro(pomodoroState),
    elapsedSeconds,
    elapsedMinutes,
    log
  };
}
