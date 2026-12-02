import { request, ApiError } from '../shared/api.js';
import { createElement, setBusy, showMessage } from '../shared/utils.js';
import { initializeBookRegistration, initializeBookSearch } from './books.js';
import { initializeShelfAssignments } from './shelves.js';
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
const onButtonPress = { asignar: () => shelves.show() };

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

// "Digitalizar" on a card opens the section. When the person leaves it (saved, cancelled or the book no
// longer exists), "Buscar libros" is shown again, the last search is repeated and the message goes to the
// live region, which receives the focus (SPEC-003 §7.4, D-44). Cancelling returns the focus to the card.
let search;
const scan = initializeScan({
  showSection,
  onFinish({ message, kind, bookId }) {
    showSection('buscar');
    if (message) {
      // Saved, or the book no longer exists: the list is refreshed (D-44) and the message gets the focus.
      search.repeatLastSearch();
      const container = getMessagesContainer();
      showMessage(container, message, kind);
      container.focus();
    } else {
      // Cancelled: nothing changed, so the list stays as it was and the focus goes back to the card.
      search.focusScanButton(bookId);
    }
  },
});
search = initializeBookSearch({ onScan: (book) => scan.open(book) });
initializeBookRegistration();
