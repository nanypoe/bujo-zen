/**
 * Orquesta la orientación de página (@page size) y dispara la impresión en 1 sola hoja Carta.
 */
import {
  renderDailySheet,
  renderFloatingSheet,
  renderWeeklySheet,
  renderMonthlySheet
} from '../ui/views.print-sheets.js';

const PAGE_STYLE_ID = 'dynamic-print-page-style';

function setPageOrientation(orientation = 'portrait') {
  let styleEl = document.getElementById(PAGE_STYLE_ID);
  if (!styleEl) {
    styleEl = document.createElement('style');
    styleEl.id = PAGE_STYLE_ID;
    document.head.appendChild(styleEl);
  }
  styleEl.textContent = `@media print { @page { size: letter ${orientation}; margin: 0.35in; } }`;
}

export function preparePrintSheet(state, mode, anchorDateISO, options = {}) {
  const root = document.getElementById('print-root');
  if (!root) return;

  let orientation = 'portrait';
  let html = '';

  if (mode === 'daily') {
    orientation = 'portrait';
    html = renderDailySheet(state, anchorDateISO);
  } else if (mode === 'floating') {
    orientation = options.orientation === 'landscape' ? 'landscape' : 'portrait';
    html = renderFloatingSheet(state, orientation);
  } else if (mode === 'weekly') {
    orientation = 'landscape';
    html = renderWeeklySheet(state, anchorDateISO);
  } else if (mode === 'monthly') {
    orientation = 'landscape';
    html = renderMonthlySheet(state, anchorDateISO);
  }

  setPageOrientation(orientation);
  root.innerHTML = html;
  root.setAttribute('data-print-mode', mode);
}

export function triggerPrint(state, mode, anchorDateISO, options = {}) {
  preparePrintSheet(state, mode, anchorDateISO, options);
  requestAnimationFrame(() => {
    window.print();
  });
}
