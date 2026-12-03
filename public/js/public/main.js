import { initPublicSearch } from './search.js';
import { initializeCategoryFilter } from '../shared/category-filter.js';

// La búsqueda (HU-006) y el filtro por categoría (HU-009) comparten la zona de resultados:
// lo último que se ejecuta reemplaza lo anterior (SPEC-003 §7.3).
let filter = null;
const search = initPublicSearch({ onSearchStart: () => filter?.cancelPending() });

filter = initializeCategoryFilter({
  form: document.getElementById('category-filter-form'),
  select: document.getElementById('category-select'),
  button: document.getElementById('category-submit'),
  statusBox: document.getElementById('category-filter-status'),
  errorBox: document.getElementById('category-filter-error'),
  summaryContainer: document.getElementById('search-summary'),
  resultsContainer: document.getElementById('results-container'),
  renderBooks: search.renderBooks,
});
