/**
 * Selectores en cascada Categoría -> Subcategoría -> Tipo con opción
 * Personalizado inline en todos los niveles y soporte de sub/type libres.
 */
import {
  PERSONALIZADO,
  getCategoryNames,
  getSubcategories,
  getTypes,
  normalizeTaxonomy
} from '../features/taxonomy.catalog.js';

function esc(str) {
  return String(str ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function uniqueNames(names) {
  const seen = new Set();
  return names.filter((name) => {
    const clean = String(name ?? '').trim();
    if (!clean) return false;
    const key = clean.toLocaleLowerCase('es');
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function optionsHtml(names, selected) {
  return names
    .map((name) => `<option value="${esc(name)}" ${name === selected ? 'selected' : ''}>${esc(name)}</option>`)
    .join('');
}

function customMeta({ isCustomCat, isCustomSub, isCustomType }) {
  if (isCustomCat) {
    return { visible: true, label: 'Nombre de categoría personalizada', placeholder: 'Ej. Fotografía' };
  }
  if (isCustomSub) {
    return { visible: true, label: 'Subcategoría personalizada', placeholder: 'Ej. Retrato editorial' };
  }
  if (isCustomType) {
    return { visible: true, label: 'Tipo personalizado', placeholder: 'Ej. Sesión de estudio' };
  }
  return { visible: false, label: 'Personalizado', placeholder: 'Especifica el nombre...' };
}

export function renderTaxonomyFields(prefix, values = {}, options = {}) {
  const initialCategory = values?.category || getCategoryNames()[0];
  const tax = normalizeTaxonomy({ ...values, category: initialCategory });
  const category = tax.category || initialCategory;
  const categories = uniqueNames([
    ...getCategoryNames(),
    ...(options.categories || []),
    category,
    ...(options.extraCategories || [])
  ]);
  if (!categories.includes(PERSONALIZADO)) categories.push(PERSONALIZADO);
  const isCustomCat = category === PERSONALIZADO;
  const isCustomSub = tax.subcategory === PERSONALIZADO;
  const isCustomType = tax.type === PERSONALIZADO;
  const custom = customMeta({ isCustomCat, isCustomSub, isCustomType });

  const catOptions = categories.includes(category) ? categories : [...categories, category];
  const subNames = isCustomCat
    ? []
    : uniqueNames(['', ...getSubcategories(category), ...(tax.subcategory && !isCustomSub ? [tax.subcategory] : [])]);
  const typeNames = (isCustomCat || isCustomSub || !tax.subcategory)
    ? ['']
    : uniqueNames(['', ...getTypes(category, tax.subcategory), ...(tax.type && !isCustomType ? [tax.type] : [])]);
  const showType = isCustomCat || (!isCustomSub && Boolean(tax.subcategory));

  const subLabel = (name) => (name === '' ? 'Sin subcategoría' : name);
  const typeLabel = (name) => (name === '' ? 'Sin tipo' : name);

  return `
    <div class="taxonomy-fields" data-taxonomy-fields="${esc(prefix)}">
      <div class="form-field" data-taxonomy-field="category">
        <label for="${esc(prefix)}-cat">Categoría</label>
        <select id="${esc(prefix)}-cat" class="select" data-taxonomy-level="category">
          ${optionsHtml(catOptions, category)}
        </select>
      </div>

      <div class="form-field" data-taxonomy-field="subcategory">
        <label for="${esc(prefix)}-sub">Subcategoría (opcional)</label>
        <select id="${esc(prefix)}-sub" class="select ${isCustomCat ? 'hidden' : ''}" data-taxonomy-level="subcategory">
          ${subNames.map((name) => `<option value="${esc(name)}" ${name === (tax.subcategory || '') ? 'selected' : ''}>${esc(subLabel(name))}</option>`).join('')}
        </select>
        <input id="${esc(prefix)}-sub-free" type="text" class="input ${isCustomCat ? '' : 'hidden'}" data-taxonomy-level="subcategoryFree" placeholder="Subcategoría libre (opcional)" value="${esc(isCustomCat ? (tax.subcategory || '') : '')}" />
      </div>

      <div class="form-field ${showType ? '' : 'hidden'}" data-taxonomy-field="type">
        <label for="${esc(prefix)}-type">Tipo (opcional)</label>
        <select id="${esc(prefix)}-type" class="select ${isCustomCat ? 'hidden' : ''}" data-taxonomy-level="type">
          ${typeNames.map((name) => `<option value="${esc(name)}" ${name === (tax.type || '') ? 'selected' : ''}>${esc(typeLabel(name))}</option>`).join('')}
        </select>
        <input id="${esc(prefix)}-type-free" type="text" class="input ${isCustomCat ? '' : 'hidden'}" data-taxonomy-level="typeFree" placeholder="Tipo libre (opcional)" value="${esc(isCustomCat ? (tax.type || '') : '')}" />
      </div>

      <div class="form-field taxonomy-custom ${custom.visible ? '' : 'hidden'}" data-taxonomy-field="custom">
        <label for="${esc(prefix)}-custom" data-taxonomy-custom-label>${esc(custom.label)}</label>
        <input id="${esc(prefix)}-custom" type="text" class="input" data-taxonomy-level="customLabel" placeholder="${esc(custom.placeholder)}" value="${esc(tax.customLabel || '')}" />
      </div>
    </div>
  `;
}

export function syncTaxonomyFields(container, changedLevel = null) {
  if (!container) return;
  const categorySelect = container.querySelector('[data-taxonomy-level="category"]');
  const subcategoryField = container.querySelector('[data-taxonomy-field="subcategory"]');
  const subSelect = container.querySelector('[data-taxonomy-level="subcategory"]');
  const subFree = container.querySelector('[data-taxonomy-level="subcategoryFree"]');
  const typeField = container.querySelector('[data-taxonomy-field="type"]');
  const typeSelect = container.querySelector('[data-taxonomy-level="type"]');
  const typeFree = container.querySelector('[data-taxonomy-level="typeFree"]');
  const customField = container.querySelector('[data-taxonomy-field="custom"]');
  const customInput = container.querySelector('[data-taxonomy-level="customLabel"]');
  const customLabel = container.querySelector('[data-taxonomy-custom-label]');
  if (!categorySelect || !subSelect || !typeSelect || !customInput) return;

  if (changedLevel === 'category') {
    subSelect.value = '';
    if (subFree) subFree.value = '';
    typeSelect.value = '';
    if (typeFree) typeFree.value = '';
    customInput.value = '';
  } else if (changedLevel === 'subcategory') {
    typeSelect.value = '';
    if (typeFree) typeFree.value = '';
    customInput.value = '';
  } else if (changedLevel === 'type') {
    customInput.value = '';
  }

  const category = categorySelect.value;
  const isCustomCat = category === PERSONALIZADO;

  if (isCustomCat) {
    subcategoryField?.classList.remove('hidden');
    subSelect.classList.add('hidden');
    subFree?.classList.remove('hidden');
    typeField?.classList.remove('hidden');
    typeSelect.classList.add('hidden');
    typeFree?.classList.remove('hidden');
    customField?.classList.remove('hidden');
    if (customLabel) customLabel.textContent = 'Nombre de categoría personalizada';
    customInput.placeholder = 'Ej. Fotografía';
    return;
  }

  subcategoryField?.classList.remove('hidden');
  subSelect.classList.remove('hidden');
  subFree?.classList.add('hidden');

  const subNames = uniqueNames(['', ...getSubcategories(category)]);
  const currentSub = subSelect.value;
  subSelect.innerHTML = subNames
    .map((name) => `<option value="${esc(name)}" ${name === currentSub ? 'selected' : ''}>${esc(name === '' ? 'Sin subcategoría' : name)}</option>`)
    .join('');
  if (!subNames.includes(currentSub)) {
    subSelect.value = '';
  }

  const sub = subSelect.value;
  const isCustomSub = sub === PERSONALIZADO;

  if (!sub || isCustomSub) {
    typeField?.classList.add('hidden');
    if (typeField) typeField.classList.add('hidden');
    typeSelect.value = '';
    if (typeFree) typeFree.value = '';
    if (isCustomSub) {
      customField?.classList.remove('hidden');
      if (customLabel) customLabel.textContent = 'Subcategoría personalizada';
      customInput.placeholder = 'Ej. Retrato editorial';
    } else {
      customField?.classList.add('hidden');
      customInput.value = '';
    }
    return;
  }

  typeField?.classList.remove('hidden');
  typeSelect.classList.remove('hidden');
  typeFree?.classList.add('hidden');

  const typeNames = uniqueNames(['', ...getTypes(category, sub)]);
  const currentType = typeSelect.value;
  typeSelect.innerHTML = typeNames
    .map((name) => `<option value="${esc(name)}" ${name === currentType ? 'selected' : ''}>${esc(name === '' ? 'Sin tipo' : name)}</option>`)
    .join('');
  if (!typeNames.includes(currentType)) {
    typeSelect.value = '';
  }

  if (typeSelect.value === PERSONALIZADO) {
    customField?.classList.remove('hidden');
    if (customLabel) customLabel.textContent = 'Tipo personalizado';
    customInput.placeholder = 'Ej. Sesión de estudio';
  } else {
    customField?.classList.add('hidden');
    customInput.value = '';
  }
}

export function readTaxonomyFields(rootOrPrefix, maybePrefix) {
  const container = typeof rootOrPrefix === 'string'
    ? document.querySelector(`[data-taxonomy-fields="${rootOrPrefix}"]`)
    : (maybePrefix
        ? rootOrPrefix?.querySelector?.(`[data-taxonomy-fields="${maybePrefix}"]`)
        : rootOrPrefix?.querySelector?.('[data-taxonomy-fields]') || rootOrPrefix?.closest?.('[data-taxonomy-fields]'));

  if (!container) return normalizeTaxonomy({ category: getCategoryNames()[0] });

  const category = container.querySelector('[data-taxonomy-level="category"]')?.value || getCategoryNames()[0];
  const customInput = container.querySelector('[data-taxonomy-level="customLabel"]');
  const customLabelRaw = customInput?.value?.trim() || null;

  if (category === PERSONALIZADO) {
    const subcategory = container.querySelector('[data-taxonomy-level="subcategoryFree"]')?.value?.trim() || null;
    const type = container.querySelector('[data-taxonomy-level="typeFree"]')?.value?.trim() || null;
    return normalizeTaxonomy({ category, subcategory, type, customLabel: customLabelRaw });
  }

  const subcategory = container.querySelector('[data-taxonomy-level="subcategory"]')?.value || null;
  if (subcategory === PERSONALIZADO) {
    return normalizeTaxonomy({ category, subcategory, type: null, customLabel: customLabelRaw });
  }
  if (!subcategory) {
    return normalizeTaxonomy({ category, subcategory: null, type: null, customLabel: null });
  }

  const typeRaw = container.querySelector('[data-taxonomy-level="type"]')?.value || null;
  if (typeRaw === PERSONALIZADO) {
    return normalizeTaxonomy({ category, subcategory, type: PERSONALIZADO, customLabel: customLabelRaw });
  }
  return normalizeTaxonomy({ category, subcategory, type: typeRaw, customLabel: null });
}
