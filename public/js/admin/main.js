import { request, ApiError } from '../shared/api.js';
import { createElement, setBusy, showMessage } from '../shared/utils.js';
import { initializeBookRegistration, initializeBookSearch } from './books.js';
import { initializeBookEdit } from './book-edit.js';
import { initializeShelfAssignments } from './shelves.js';
import { initializeBookDelete } from './book-delete.js';
import { initializeScan } from './scan.js';
import { initializeCategoryFilter } from '../shared/category-filter.js';
import { initializeCategoryManagement } from './categories.js';
import { initializeBookCategories } from './book-categories.js';

const sectionButtons = document.querySelectorAll('[data-section]');
const logoutButton = document.getElementById('logout');

// Container for status messages (aria-live). Created when the page does not have one,
// so an error is never silent.
function getMessagesContainer() {
  let container = document.getElementById('mensajes');
  if (!container) {
    container = createElement('div', { attributes: { id: 'mensajes', 'aria-live': 'polite' } });
    (document.getElementById('contenido') ?? document.body).prepend(container);
  }
  return container;
}

// Logout is registered first so it works even if the rest of the page fails.
// 204 (or 401) takes the person to /login.html (SPEC-001 §7.2).
logoutButton?.addEventListener('click', async () => {
  setBusy(logoutButton, true);
  try {
    await request('/api/auth/logout', { method: 'POST' });
    window.location.assign('/login.html');
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) {
      window.location.assign('/login.html');
      return;
    }
    showMessage(getMessagesContainer(), 'No se pudo cerrar la sesión. Inténtelo de nuevo.');
    setBusy(logoutButton, false);
  }
});

// Sections are shown one at a time. Book-specific sections mark their origin in the header.
const SECTION_NAMES = ['buscar', 'registrar', 'asignar', 'editar', 'digitalizar', 'categorias', 'categorias-libro'];
const shelves = initializeShelfAssignments();
let categoryManagement = null;
const onButtonPress = {
  asignar: () => shelves.show(),
  buscar: () => filter.reload(),
  categorias: () => categoryManagement?.reload(),
};

function showSection(name) {
  const markedButton = ['editar', 'digitalizar', 'categorias-libro'].includes(name) ? 'buscar' : name;
  for (const sectionName of SECTION_NAMES) {
    const section = document.getElementById(`seccion-${sectionName}`);
    if (section) section.hidden = sectionName !== name;
  }
  for (const button of sectionButtons) {
    if (button.dataset.section === markedButton) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  }
  if (name !== 'asignar') shelves.closeMenu();
}

for (const button of sectionButtons) {
  button.addEventListener('click', () => {
    showSection(button.dataset.section);
    onButtonPress[button.dataset.section]?.();
  });
}
showSection('buscar');
// HU-004: «Editar» en una tarjeta abre la sección «Editar libro» (D-23).
const edit = initializeBookEdit({
  showSection,
  messages: getMessagesContainer(),
  repeatSearch: () => repeatLastListing(),
  focusEditButton: (bookId) => search.focusEditButton(bookId),
});
// HU-005: «Eliminar» en una tarjeta abre el diálogo de confirmación (D-24).
const deletion = initializeBookDelete({
  messages: getMessagesContainer(),
  repeatSearch: () => repeatLastListing(),
});
// HU-008: «Digitalizar» en una tarjeta abre la sección «Digitalizar libro» (SPEC-003 §7.7).
// Al guardar, o si el libro ya no existe, se vuelve a «Buscar libros», se repite la última búsqueda y el
// mensaje recibe el foco (D-44). Al cancelar no cambia nada: el foco vuelve al botón de la tarjeta.
const scan = initializeScan({
  showSection,
  onFinish({ message, kind, bookId }) {
    showSection('buscar');
    if (message) {
      repeatLastListing();
      const container = getMessagesContainer();
      showMessage(container, message, kind);
      container.focus();
    } else {
      search.focusScanButton(bookId);
    }
  },
});
let bookCategories = null;
const search = initializeBookSearch({
  onEdit: (book) => edit.open(book.id),
  onDelete: (book, button) => deletion.open(book, button),
  onScan: (book) => scan.open(book),
  onCategories: (book, button) => bookCategories?.open(book, button),
});

// HU-009: lista de libros por categoría en «Buscar libros» (SPEC-003 §7.3, D-44).
// Basada en la propuesta de Francisco Zavala (rama feature/search-book-admin): filtrar el catálogo por
// categoría desde Administración. Aquí se adapta al modelo de SPEC-003 y comparte el filtro con el área
// pública. La búsqueda y el filtro comparten la zona de resultados: lo último que se ejecuta la reemplaza,
// y tras editar, eliminar o digitalizar se repite esa última acción de listado.
let lastListing = 'search';
const filter = initializeCategoryFilter({
  form: document.getElementById('category-filter-form'),
  select: document.getElementById('category-select'),
  button: document.getElementById('category-submit'),
  statusBox: document.getElementById('category-filter-status'),
  errorBox: document.getElementById('category-filter-error'),
  summaryContainer: document.getElementById('search-summary'),
  resultsContainer: document.getElementById('results-container'),
  renderBooks: (books) => search.renderBooks(books),
  onFilterStart: () => { lastListing = 'filter'; },
});

// Una búsqueda válida (las mismas reglas que books.js) toma la zona de resultados.
document.getElementById('search-form')?.addEventListener('submit', () => {
  const query = document.getElementById('search-input').value.trim();
  if (query !== '' && Array.from(query).length <= 200) {
    lastListing = 'search';
    filter.cancelPending();
  }
});

function repeatLastListing() {
  return lastListing === 'filter' ? filter.repeat() : search.repeatLastSearch();
}

categoryManagement = initializeCategoryManagement({
  async onChange() {
    await filter.reload();
    if (lastListing === 'filter') await filter.repeat();
  },
});

bookCategories = initializeBookCategories({
  showSection,
  focusCategoryButton: (bookId) => search.focusCategoryButton(bookId),
  async onSaved({ book, categories }) {
    showSection('buscar');
    await repeatLastListing();
    const categoryNames = categories.map((category) => category.name).join(', ');
    const message = categoryNames
      ? `Categorías guardadas para «${book.title}»: ${categoryNames}.`
      : `Se quitaron las categorías de «${book.title}».`;
    const container = getMessagesContainer();
    showMessage(container, message, 'success');
    container.focus();
  },
});

initializeBookRegistration();
