/**
 * Catálogo jerárquico Categoría -> Subcategoría -> Tipo.
 * Centraliza el árbol base, Personalizado en todos los niveles, normalización de
 * rutas compactas ("Cat > Sub > Tipo"), filtrado y shortLabel legible.
 */

export const PERSONALIZADO = 'Personalizado';

const leaf = (name, types = []) => ({ name, types });

function withDefaults(subcategories) {
  return [...subcategories, leaf(PERSONALIZADO)];
}

export const TAXONOMY_CATALOG = [
  {
    name: 'Autoestudio',
    subcategories: withDefaults([
      leaf('Programación'),
      leaf('Medicina'),
      leaf('Escritura creativa'),
      leaf('Poesía'),
      leaf('Narrativa'),
      leaf('Dibujo'),
      leaf('Matemáticas'),
      leaf('Otros temas')
    ])
  },
  {
    name: 'Proyectos',
    subcategories: withDefaults([
      leaf('Programación'),
      leaf('Poesía'),
      leaf('Narrativa'),
      leaf('Diseño/Web'),
      leaf('Herramientas')
    ])
  },
  {
    name: 'Planeación',
    subcategories: withDefaults([
      leaf('Docencia', ['Diseño Gráfico', 'TICs', 'Programación', 'Ofimática', 'Medicina']),
      leaf('Blogs', ['Blog personal', 'Blog técnico', 'Blog de diseño', 'Blog de programación', 'Blog de divulgación']),
      leaf('YouTube', [
        'Ideación',
        'Guion',
        'Locución',
        'Edición de audio',
        'Maquetación y edición de video',
        'Publicación',
        'SEO'
      ]),
      leaf('Creación/Arte')
    ])
  },
  {
    name: 'Escritura creativa',
    subcategories: withDefaults([
      leaf('Poesía'),
      leaf('Narrativa'),
      leaf('Teatro'),
      leaf('Ensayos'),
      leaf('Artículos')
    ])
  },
  {
    name: 'Escritura académica',
    subcategories: withDefaults([
      leaf('Tesis'),
      leaf('Artículos'),
      leaf('Análisis'),
      leaf('Reseñas/Publicación en blog')
    ])
  },
  {
    name: 'Lectura',
    subcategories: withDefaults([
      leaf('Libros'),
      leaf('Poesía'),
      leaf('Cuentos'),
      leaf('Ensayos')
    ])
  },
  {
    name: 'Salud',
    subcategories: withDefaults([
      leaf('Fuerza'),
      leaf('Cardio'),
      leaf('Alimentación'),
      leaf('Sueño/Recuperación')
    ])
  },
  {
    name: 'Negocios',
    subcategories: withDefaults([
      leaf('Consulta'),
      leaf('Reparación de consolas'),
      leaf('Instalación/soporte PC'),
      leaf('Administración de medicamentos'),
      leaf('Auditoría de tesis'),
      leaf('Redacción/creación de tesis'),
      leaf('Redacción de artículos')
    ])
  },
  {
    name: 'Trabajo',
    subcategories: withDefaults([
      leaf('Dinámico / encargo laboral')
    ])
  },
  {
    name: 'Ocio',
    subcategories: withDefaults([
      leaf('Videojuegos'),
      leaf('Música'),
      leaf('Películas'),
      leaf('Anime'),
      leaf('Series'),
      leaf('Manga'),
      leaf('Salir a comer'),
      leaf('Teatro/Obras'),
      leaf('Compras ociosas')
    ])
  },
  {
    name: PERSONALIZADO,
    custom: true,
    subcategories: []
  }
];

export const TAXONOMY = TAXONOMY_CATALOG;

export function normalizeKey(value) {
  return String(value ?? '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

export function isPersonalizado(value) {
  return normalizeKey(value) === normalizeKey(PERSONALIZADO);
}

function clean(value) {
  if (value === null || value === undefined) return null;
  const text = String(value).trim();
  return text || null;
}

function findInNames(names, value) {
  const key = normalizeKey(value);
  if (!key) return null;
  return names.find((name) => normalizeKey(name) === key) || null;
}

export function getCategoryNames() {
  return TAXONOMY_CATALOG.map((c) => c.name);
}

export function findCategory(name) {
  const key = normalizeKey(name);
  if (!key) return null;
  return TAXONOMY_CATALOG.find((c) => normalizeKey(c.name) === key) || null;
}

export function getSubcategories(categoryName) {
  const category = findCategory(categoryName);
  if (!category) return [PERSONALIZADO];
  if (category.custom) return [];
  return category.subcategories.map((s) => s.name);
}

export function getTypes(categoryName, subcategoryName) {
  if (isPersonalizado(categoryName) || isPersonalizado(subcategoryName)) return [];
  const category = findCategory(categoryName);
  if (!category) return [PERSONALIZADO];
  const sub = category.subcategories.find((s) => normalizeKey(s.name) === normalizeKey(subcategoryName));
  if (!sub || sub.name === PERSONALIZADO) return [PERSONALIZADO];
  return [...new Set([...(sub.types || []), PERSONALIZADO])];
}

export function getTaxonomyTree(extraCategories = []) {
  const names = [...getCategoryNames()];
  for (const extra of extraCategories || []) {
    const name = clean(extra);
    if (name && !names.some((n) => normalizeKey(n) === normalizeKey(name))) names.push(name);
  }
  return names.map((name) => {
    const category = findCategory(name);
    const subs = getSubcategories(name);
    return {
      name,
      custom: !category || Boolean(category.custom),
      subcategories: subs.map((sub) => ({
        name: sub,
        custom: sub === PERSONALIZADO,
        types: getTypes(name, sub)
      }))
    };
  });
}

export function parseTaxonomyRoute(input) {
  if (input === null || input === undefined) return [];
  return String(input)
    .split(/\s*(?:>|›|→)\s*/)
    .map((part) => part.trim())
    .filter(Boolean)
    .slice(0, 3);
}

const CATEGORY_ALIASES = {
  [normalizeKey('Proyectos (Creación)')]: 'Proyectos',
  [normalizeKey('Servicios / Trabajos puntuales')]: 'Negocios'
};

const SUBCATEGORY_ALIASES = {
  [normalizeKey('YouTube Chronopixel')]: 'YouTube'
};

function canonicalCategory(value) {
  const category = findCategory(value);
  if (category) return category.name;
  const alias = CATEGORY_ALIASES[normalizeKey(value)];
  if (alias) return alias;
  return clean(value);
}

function canonicalSubcategory(category, value) {
  if (isPersonalizado(value)) return PERSONALIZADO;
  const sub = findInNames(getSubcategories(category), value);
  if (sub) return sub;
  const alias = SUBCATEGORY_ALIASES[normalizeKey(value)];
  if (alias && findInNames(getSubcategories(category), alias)) return alias;
  return clean(value);
}

function canonicalType(category, subcategory, value) {
  if (isPersonalizado(value)) return PERSONALIZADO;
  const type = findInNames(getTypes(category, subcategory), value);
  return type || clean(value);
}

/**
 * Acepta objeto nuevo, objeto heredado ({ category: "Trabajo" }) y ruta compacta.
 */
export function normalizeTaxonomy(raw = {}) {
  if (typeof raw === 'string') raw = { category: raw };
  if (!raw || typeof raw !== 'object') raw = {};

  const categorySource = raw.category ?? raw.categoria ?? raw.categoryPath ?? '';
  const route = parseTaxonomyRoute(categorySource);
  const routeFirst = route.length > 1 ? route[0] : (route[0] || '');
  const explicitSub = raw.subcategory ?? raw.subcategoria ?? raw.subCategory;
  const explicitType = raw.type ?? raw.tipo ?? raw.taskType;

  const category = canonicalCategory(routeFirst) || 'General';
  const subSource = clean(explicitSub) ?? (route.length > 1 ? route[1] : null);
  const typeSource = clean(explicitType) ?? (route.length > 2 ? route[2] : null);

  let subcategory = null;
  let type = null;

  if (category === PERSONALIZADO) {
    subcategory = clean(subSource);
    type = clean(typeSource);
  } else {
    subcategory = canonicalSubcategory(category, subSource);
    type = canonicalType(category, subcategory, typeSource);
  }

  const customLabel = clean(
    raw.customLabel ?? raw.custom ?? raw.etiquetaPersonalizada ?? raw.personalizadoLabel
  );

  return { category, subcategory, type, customLabel };
}

export function resolveTaxonomy(task = {}) {
  const tax = normalizeTaxonomy(task);
  const custom = tax.customLabel;
  const resolve = (value) => (value === PERSONALIZADO ? (custom || PERSONALIZADO) : value);

  const categoryLabel = resolve(tax.category);
  const subcategoryLabel = tax.subcategory ? resolve(tax.subcategory) : null;
  const typeLabel = tax.type ? resolve(tax.type) : null;

  return {
    ...tax,
    categoryLabel,
    subcategoryLabel,
    typeLabel,
    path: [categoryLabel, subcategoryLabel, typeLabel].filter(Boolean)
  };
}

function shortTaxon(label) {
  return String(label || '').replace(/^YouTube\s+/i, '').trim();
}

export function buildShortLabel(task = {}) {
  const tax = resolveTaxonomy(task);
  const title = clean(task.title ?? task.titulo) || '';

  if (tax.subcategoryLabel && tax.typeLabel) {
    return `${shortTaxon(tax.subcategoryLabel)} · ${tax.typeLabel}`.slice(0, 24);
  }
  if (tax.typeLabel) return tax.typeLabel.slice(0, 24);
  if (tax.subcategoryLabel) return shortTaxon(tax.subcategoryLabel).slice(0, 24);
  if (title) return title.slice(0, 18);
  return tax.categoryLabel.slice(0, 24);
}

export function getTaskShortLabel(task = {}) {
  return buildShortLabel(task);
}

function matchesFilterValue(taskValue, resolvedValue, filterValue) {
  const wanted = normalizeKey(filterValue);
  if (!wanted || wanted === 'all' || wanted === 'todas' || wanted === 'todos') return true;
  return normalizeKey(taskValue) === wanted || normalizeKey(resolvedValue) === wanted;
}

export function matchesTaxonomy(task = {}, filter = {}) {
  if (typeof filter === 'string') filter = { search: filter };
  const tax = resolveTaxonomy(task);
  const f = filter || {};

  if (!matchesFilterValue(tax.category, tax.categoryLabel, f.category ?? f.categoria)) return false;
  if (!matchesFilterValue(tax.subcategory, tax.subcategoryLabel, f.subcategory ?? f.subcategoria)) return false;
  if (!matchesFilterValue(tax.type, tax.typeLabel, f.type ?? f.tipo)) return false;

  const query = clean(f.search ?? f.query ?? f.q ?? f.text);
  if (!query) return true;
  const haystack = normalizeKey([
    task.title,
    task.shortLabel,
    task.notes,
    tax.category,
    tax.subcategory,
    tax.type,
    tax.customLabel,
    tax.categoryLabel,
    tax.subcategoryLabel,
    tax.typeLabel
  ].filter(Boolean).join(' '));
  return normalizeKey(query).split(' ').filter(Boolean).every((token) => haystack.includes(token));
}

export function filterTasksByTaxonomy(tasks = [], filter = {}) {
  return (tasks || []).filter((task) => matchesTaxonomy(task, filter));
}

export function searchTaxonomy(query) {
  const q = normalizeKey(query);
  if (!q) return getTaxonomyTree();
  return getTaxonomyTree()
    .map((cat) => {
      const subs = [];
      for (const sub of cat.subcategories) {
        const types = [];
        for (const type of sub.types) {
          if (normalizeKey(type).includes(q)) types.push(type);
        }
        if (normalizeKey(sub.name).includes(q) || types.length) {
          subs.push({ ...sub, types: types.length ? types : sub.types });
        }
      }
      if (normalizeKey(cat.name).includes(q)) return cat;
      if (subs.length) return { ...cat, subcategories: subs };
      return null;
    })
    .filter(Boolean);
}

export function formatTaxonomyForPrompt() {
  return TAXONOMY_CATALOG.map((cat) => {
    if (cat.custom) return `- ${cat.name}: subcategoría y tipo libres.`;
    const subs = cat.subcategories
      .filter((s) => s.name !== PERSONALIZADO)
      .map((s) => (s.types?.length ? `${s.name} (${s.types.join(', ')})` : s.name));
    return `- ${cat.name}: ${subs.join(', ')}, ${PERSONALIZADO}.`;
  }).join('\n');
}

export default TAXONOMY_CATALOG;
