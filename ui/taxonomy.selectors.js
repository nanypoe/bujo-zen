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

function chipRowHtml(name, options, selected, level) {
  return options.map((opt) => {
    const value = typeof opt === 'string' ? opt : opt.value;
    const label = typeof opt === 'string' ? opt : opt.label;
    return `<label class="chip">
      <input type="radio" name="${esc(name)}" value="${esc(value)}" data-chip-level="${esc(level)}" ${value === selected ? 'checked' : ''} />
      <span>${esc(label)}</span>
    </label>`;
  }).join('');
}

function checkedChip(container, name) {
  const radios = container.querySelectorAll(`input[type="radio"][name="${name}"]`);
  for (const radio of radios) {
    if (radio.checked) return radio.value;
  }
  return '';
}

function subOptionsFor(category, currentSub = '') {
  const names = uniqueNames(getSubcategories(category));
  if (currentSub && !names.includes(currentSub)) names.push(currentSub);
  return [
    { value: '', label: 'Sin subcategoría' },
    ...names.map((name) => ({ value: name, label: name }))
  ];
}

function typeOptionsFor(category, subcategory, currentType = '') {
  const names = uniqueNames(getTypes(category, subcategory));
  if (currentType && !names.includes(currentType)) names.push(currentType);
  return [
    { value: '', label: 'Sin tipo' },
    ...names.map((name) => ({ value: name, label: name }))
  ];
}

export function renderTaxonomyChips(prefix, values = {}, options = {}) {
  const initialCategory = values?.category || options.categories?.[0] || getCategoryNames()[0];
  const tax = normalizeTaxonomy({ ...values, category: initialCategory });
  const category = tax.category || initialCategory;
  const categories = uniqueNames([
    ...getCategoryNames(),
    ...(options.categories || []),
    category
  ]);
  if (!categories.includes(PERSONALIZADO)) categories.push(PERSONALIZADO);
  const categoryOptions = categories.includes(category) ? categories : [...categories, category];
  const isCustomCat = category === PERSONALIZADO;
  const subcategory = isCustomCat ? null : (tax.subcategory || '');
  const isCustomSub = subcategory === PERSONALIZADO;
  const showType = !isCustomCat && Boolean(subcategory) && !isCustomSub;
  const type = showType ? (tax.type || '') : '';
  const isCustomType = type === PERSONALIZADO;
  const customLabel = (isCustomCat || isCustomSub || isCustomType) ? (tax.customLabel || '') : '';
  const customLabelTitle = isCustomSub ? 'Subcategoría personalizada' : 'Tipo personalizado';
  const customLabelPlaceholder = isCustomSub ? 'Ej. Retrato editorial' : 'Ej. Sesión de estudio';

  return `
    <div class="chip-taxonomy" data-taxonomy-chips="${esc(prefix)}">
      <fieldset class="chip-field">
        <legend>Categoría</legend>
        <div class="chip-row">
          ${chipRowHtml(`${prefix}-category`, categoryOptions, category, 'category')}
        </div>
      </fieldset>

      <div data-chip-section="categoryFree" class="chip-field ${isCustomCat ? '' : 'hidden'}">
        <div class="form-grid">
          <div class="form-field">
            <label for="${esc(prefix)}-cat-name">Nombre de categoría personalizada</label>
            <input id="${esc(prefix)}-cat-name" class="input" data-chip-free="categoryName" placeholder="Ej. Fotografía" value="${esc(isCustomCat ? customLabel : '')}" />
          </div>
          <div class="form-field">
            <label for="${esc(prefix)}-sub-free">Subcategoría (opcional)</label>
            <input id="${esc(prefix)}-sub-free" class="input" data-chip-free="subcategory" placeholder="Libre" value="${esc(isCustomCat ? (tax.subcategory || '') : '')}" />
          </div>
          <div class="form-field">
            <label for="${esc(prefix)}-type-free">Tipo (opcional)</label>
            <input id="${esc(prefix)}-type-free" class="input" data-chip-free="type" placeholder="Libre" value="${esc(isCustomCat ? (tax.type || '') : '')}" />
          </div>
        </div>
      </div>

      <div data-chip-section="subcategory" class="chip-field ${isCustomCat ? 'hidden' : ''}">
        <fieldset class="chip-field">
          <legend>Subcategoría (opcional)</legend>
          <div class="chip-row" data-chip-row="subcategory">
            ${chipRowHtml(`${prefix}-subcategory`, subOptionsFor(category, subcategory), subcategory, 'subcategory')}
          </div>
        </fieldset>
      </div>

      <div data-chip-section="type" class="chip-field ${showType ? '' : 'hidden'}">
        <fieldset class="chip-field">
          <legend>Tipo (opcional)</legend>
          <div class="chip-row" data-chip-row="type">
            ${showType ? chipRowHtml(`${prefix}-type`, typeOptionsFor(category, subcategory, type), type, 'type') : ''}
          </div>
        </fieldset>
      </div>

      <div data-chip-section="customLabel" class="chip-field ${(!isCustomCat && (isCustomSub || isCustomType)) ? '' : 'hidden'}">
        <div class="form-field">
          <label for="${esc(prefix)}-custom-label" data-chip-custom-label>${esc(customLabelTitle)}</label>
          <input id="${esc(prefix)}-custom-label" class="input" data-chip-custom="label" placeholder="${esc(customLabelPlaceholder)}" value="${esc(customLabel)}" />
        </div>
      </div>
    </div>
  `;
}

export function syncTaxonomyChips(container, changedLevel = null) {
  if (!container) return;
  const prefix = container.dataset.taxonomyChips;
  const category = checkedChip(container, `${prefix}-category`) || getCategoryNames()[0];
  const isCustomCat = category === PERSONALIZADO;
  const catFree = container.querySelector('[data-chip-section="categoryFree"]');
  const subSection = container.querySelector('[data-chip-section="subcategory"]');
  const typeSection = container.querySelector('[data-chip-section="type"]');
  const customSection = container.querySelector('[data-chip-section="customLabel"]');
  const subRow = container.querySelector('[data-chip-row="subcategory"]');
  const typeRow = container.querySelector('[data-chip-row="type"]');
  const typeInput = container.querySelector('[data-chip-free="type"]');
  const customLabelInput = container.querySelector('[data-chip-custom="label"]');
  const customLabelTitle = container.querySelector('[data-chip-custom-label]');

  if (changedLevel === 'category') {
    const catNameInput = container.querySelector('[data-chip-free="categoryName"]');
    const subFreeInput = container.querySelector('[data-chip-free="subcategory"]');
    if (catNameInput) catNameInput.value = '';
    if (subFreeInput) subFreeInput.value = '';
    if (typeInput) typeInput.value = '';
    if (customLabelInput) customLabelInput.value = '';
  }

  if (isCustomCat) {
    catFree?.classList.remove('hidden');
    subSection?.classList.add('hidden');
    typeSection?.classList.add('hidden');
    customSection?.classList.add('hidden');
    return;
  }

  catFree?.classList.add('hidden');
  subSection?.classList.remove('hidden');

  let sub = checkedChip(container, `${prefix}-subcategory`);
  if (changedLevel === 'category') sub = '';
  const subOptions = subOptionsFor(category, '');
  if (sub && !subOptions.some((o) => o.value === sub)) sub = '';
  if (subRow) {
    subRow.innerHTML = chipRowHtml(`${prefix}-subcategory`, subOptions, sub, 'subcategory');
  }

  if (!sub || sub === PERSONALIZADO) {
    typeSection?.classList.add('hidden');
    if (typeRow) typeRow.innerHTML = '';
    if (sub === PERSONALIZADO) {
      customSection?.classList.remove('hidden');
      if (customLabelTitle) customLabelTitle.textContent = 'Subcategoría personalizada';
      if (customLabelInput) {
        customLabelInput.placeholder = 'Ej. Retrato editorial';
        if (changedLevel === 'subcategory') customLabelInput.value = '';
      }
    } else {
      customSection?.classList.add('hidden');
      if (changedLevel === 'subcategory' && customLabelInput) customLabelInput.value = '';
    }
    return;
  }

  typeSection?.classList.remove('hidden');
  const typeOptions = typeOptionsFor(category, sub, '');
  let type = checkedChip(container, `${prefix}-type`);
  if (changedLevel === 'subcategory') type = '';
  if (type && !typeOptions.some((o) => o.value === type)) type = '';
  if (typeRow) {
    typeRow.innerHTML = chipRowHtml(`${prefix}-type`, typeOptions, type, 'type');
  }
  if (type === PERSONALIZADO) {
    customSection?.classList.remove('hidden');
    if (customLabelTitle) customLabelTitle.textContent = 'Tipo personalizado';
    if (customLabelInput) {
      customLabelInput.placeholder = 'Ej. Sesión de estudio';
      if (changedLevel === 'type') customLabelInput.value = '';
    }
  } else {
    customSection?.classList.add('hidden');
    if (customLabelInput) customLabelInput.value = '';
  }
}

export function readTaxonomyChips(rootOrPrefix, maybePrefix) {
  const container = typeof rootOrPrefix === 'string'
    ? document.querySelector(`[data-taxonomy-chips="${rootOrPrefix}"]`)
    : (maybePrefix
        ? rootOrPrefix?.querySelector?.(`[data-taxonomy-chips="${maybePrefix}"]`)
        : rootOrPrefix?.querySelector?.('[data-taxonomy-chips]') || rootOrPrefix?.closest?.('[data-taxonomy-chips]'));

  if (!container) return normalizeTaxonomy({ category: getCategoryNames()[0] });
  const prefix = container.dataset.taxonomyChips;
  const category = checkedChip(container, `${prefix}-category`) || getCategoryNames()[0];
  const customInput = container.querySelector('[data-chip-custom="label"]');

  if (category === PERSONALIZADO) {
    const customLabel = container.querySelector('[data-chip-free="categoryName"]')?.value?.trim() || null;
    const subcategory = container.querySelector('[data-chip-free="subcategory"]')?.value?.trim() || null;
    const type = container.querySelector('[data-chip-free="type"]')?.value?.trim() || null;
    return normalizeTaxonomy({ category, subcategory, type, customLabel });
  }

  const subcategory = checkedChip(container, `${prefix}-subcategory`) || null;
  if (subcategory === PERSONALIZADO) {
    return normalizeTaxonomy({
      category,
      subcategory,
      type: null,
      customLabel: customInput?.value?.trim() || null
    });
  }
  if (!subcategory) {
    return normalizeTaxonomy({ category, subcategory: null, type: null, customLabel: null });
  }
  const typeRaw = checkedChip(container, `${prefix}-type`) || null;
  if (typeRaw === PERSONALIZADO) {
    return normalizeTaxonomy({
      category,
      subcategory,
      type: PERSONALIZADO,
      customLabel: customInput?.value?.trim() || null
    });
  }
  return normalizeTaxonomy({ category, subcategory, type: typeRaw, customLabel: null });
}
