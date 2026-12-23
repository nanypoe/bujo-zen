/**
 * Reloj en vivo (HH:MM:SS / HH:MM), utilidades de fecha local y cálculo ETA de Pomodoro.
 */

export function pad2(n) {
  return String(Math.floor(Math.max(0, n))).padStart(2, '0');
}

export function getTodayISO(date = new Date()) {
  const y = date.getFullYear();
  const m = pad2(date.getMonth() + 1);
  const d = pad2(date.getDate());
  return `${y}-${m}-${d}`;
}

export function formatTimeHMS(date = new Date()) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;
}

export function formatTimeHM(date = new Date()) {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function addMinutesToHM(timeStr, minutesToAdd) {
  if (!timeStr || !/^\d{2}:\d{2}$/.test(timeStr)) return '';
  const [h, m] = timeStr.split(':').map(Number);
  const total = (h * 60 + m + minutesToAdd + 1440) % 1440;
  return `${pad2(Math.floor(total / 60))}:${pad2(total % 60)}`;
}

export function calculateETAFromRemaining(remainingSeconds, now = new Date()) {
  const end = new Date(now.getTime() + Math.max(0, remainingSeconds) * 1000);
  return formatTimeHM(end);
}

export function parseISODate(iso) {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return new Date();
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDaysISO(iso, days) {
  const dt = parseISODate(iso);
  dt.setDate(dt.getDate() + days);
  return getTodayISO(dt);
}

export function getWeekStartISO(iso) {
  const dt = parseISODate(iso);
  const day = dt.getDay(); // 0=Dom, 1=Lun
  const diff = day === 0 ? -6 : 1 - day;
  dt.setDate(dt.getDate() + diff);
  return getTodayISO(dt);
}

export function formatDateLongEs(iso) {
  const dt = parseISODate(iso);
  return dt.toLocaleDateString('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric'
  });
}

export function formatDateShortEs(iso) {
  const dt = parseISODate(iso);
  return dt.toLocaleDateString('es-ES', {
    weekday: 'short',
    day: 'numeric',
    month: 'short'
  });
}

export function startLiveClock(onTick) {
  const tick = () => onTick(new Date());
  tick();
  const id = window.setInterval(tick, 1000);
  return () => window.clearInterval(id);
}
