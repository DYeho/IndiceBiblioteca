import { request, ApiError } from '../shared/api.js';
import { createElement, setBusy, showMessage } from '../shared/utils.js';
import { initializeBookRegistration, initializeBookSearch } from './books.js';
import { initializeBookEdit } from './book-edit.js';
import { initializeShelfAssignments } from './shelves.js';
import { initializeBookDelete } from './book-delete.js';
import { initializeScan } from './scan.js';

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

// Five sections, one visible at a time (D-23, D-44). "Buscar libros" is shown on load.
// "Editar libro" and "Digitalizar libro" have no header button: while one is visible, its origin
// ("Buscar libros") is marked.
const SECTION_NAMES = ['buscar', 'registrar', 'asignar', 'editar', 'digitalizar'];
const shelves = initializeShelfAssignments();
// Sections that reload their content every time their button is pressed.
const onButtonPress = {
  buscar: () => search.showAll(),
  asignar: () => shelves.show(),
};

function showSection(name) {
  const markedButton = name === 'editar' || name === 'digitalizar' ? 'buscar' : name;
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
  repeatSearch: () => search.repeatLastSearch(),
  focusEditButton: (bookId) => search.focusEditButton(bookId),
});
// HU-005: «Eliminar» en una tarjeta abre el diálogo de confirmación (D-24).
const deletion = initializeBookDelete({
  messages: getMessagesContainer(),
  repeatSearch: () => search.repeatLastSearch(),
});
// HU-008: «Digitalizar» en una tarjeta abre la sección «Digitalizar libro» (SPEC-003 §7.7).
// Al guardar, o si el libro ya no existe, se vuelve a «Buscar libros», se repite la última búsqueda y el
// mensaje recibe el foco (D-44). Al cancelar no cambia nada: el foco vuelve al botón de la tarjeta.
const scan = initializeScan({
  showSection,
  onFinish({ message, kind, bookId }) {
    showSection('buscar');
    if (message) {
      search.repeatLastSearch();
      const container = getMessagesContainer();
      showMessage(container, message, kind);
      container.focus();
    } else {
      search.focusScanButton(bookId);
    }
  },
});
const search = initializeBookSearch({
  onEdit: (book) => edit.open(book.id),
  onDelete: (book, button) => deletion.open(book, button),
  onScan: (book) => scan.open(book),
});
void search.showAll();
initializeBookRegistration();
