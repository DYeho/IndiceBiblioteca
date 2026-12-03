import { ApiError, request } from './api.js';
import { createElement } from './utils.js';

// HU-007: panel «Información del libro» (SPEC-003 §7.2). Lo usan el área pública y la de Administración.
// Es de solo lectura (RN-I01): siempre consulta GET /api/books/:id/details al abrirse (RN-I05) y no
// tiene acciones (RN-I07). Todos los datos se insertan con textContent (RN-I04).

const LOADING_TITLE = 'Información del libro';
const LOADING_TEXT = 'Cargando…';
const NOT_FOUND_TEXT = 'El libro no existe.';
const ERROR_TEXT = 'No se pudo cargar la información. Inténtelo de nuevo.';

function line(label, value) {
  const paragraph = createElement('p', { className: 'detail-line' });
  paragraph.append(createElement('span', { className: 'detail-term', text: `${label}: ` }));
  paragraph.append(createElement('span', { className: 'detail-value', text: value }));
  return paragraph;
}

function textSection(heading, text, { long = false } = {}) {
  const section = createElement('section', { className: 'detail-section' });
  section.append(createElement('h3', { text: heading }));
  section.append(createElement('p', { className: long ? 'detail-text detail-text-long' : 'detail-text', text }));
  return section;
}

function hasText(value) {
  return typeof value === 'string' && value.trim() !== '';
}

function renderDetails(book) {
  const nodes = [line('Autor', book.author)];

  nodes.push(hasText(book.description)
    ? textSection('Descripción', book.description)
    : textSection('Descripción', 'Sin descripción'));

  const categories = Array.isArray(book.categories) ? book.categories.map((category) => category.name) : [];
  nodes.push(categories.length > 0
    ? line('Categorías', categories.join(', '))
    : createElement('p', { className: 'detail-line', text: 'Sin categorías' }));

  nodes.push(hasText(book.shelfLabel)
    ? line('Estante', book.shelfLabel)
    : createElement('p', { className: 'detail-line', text: 'Estante no asignado' }));

  const quantity = line('Cantidad', String(book.quantity));
  if (book.quantity === 0) {
    quantity.append(' ', createElement('span', { className: 'badge-out-of-stock', text: 'agotado' }));
  }
  nodes.push(quantity);

  // RN-I03: los textos digitalizados ausentes no muestran sección ni mensaje.
  if (hasText(book.indexText)) nodes.push(textSection('Texto del índice', book.indexText, { long: true }));
  if (hasText(book.coverText)) nodes.push(textSection('Texto de la portada', book.coverText, { long: true }));

  return nodes;
}

/**
 * Prepara el panel definido en la página (`#book-detail-dialog`).
 * `getFallbackFocus` devuelve el elemento que recibe el foco al cerrar si el botón de origen ya no existe.
 */
export function initializeBookDetail({ getFallbackFocus } = {}) {
  const dialog = document.getElementById('book-detail-dialog');
  if (!dialog) return { open() {} };

  const title = document.getElementById('book-detail-title');
  const body = document.getElementById('book-detail-body');
  const status = document.getElementById('book-detail-status');
  const content = document.getElementById('book-detail-content');
  const closeButton = document.getElementById('book-detail-close');

  let originButton = null;
  let controller = null;

  function showStatus(text, kind) {
    status.className = kind ? `state state-${kind}` : 'state';
    status.textContent = text;
    status.hidden = false;
    content.replaceChildren();
    content.hidden = true;
  }

  function reset() {
    title.textContent = LOADING_TITLE;
    showStatus(LOADING_TEXT, 'loading');
    body.scrollTop = 0;
  }

  closeButton.addEventListener('click', () => dialog.close());

  // Cerrar con el botón o con Escape: se cancela la consulta pendiente y el foco vuelve al origen.
  dialog.addEventListener('close', () => {
    controller?.abort();
    controller = null;
    const target = originButton?.isConnected ? originButton : getFallbackFocus?.();
    originButton = null;
    target?.focus();
  });

  async function open(bookId, button) {
    controller?.abort();
    const current = new AbortController();
    controller = current;
    originButton = button ?? null;

    reset();
    if (!dialog.open) dialog.showModal();
    dialog.focus();

    try {
      const book = await request(`/api/books/${encodeURIComponent(bookId)}/details`, { signal: current.signal });
      if (controller !== current) return;
      title.textContent = book.title;
      status.className = 'state';
      status.textContent = '';
      status.hidden = true;
      content.replaceChildren(...renderDetails(book));
      content.hidden = false;
      dialog.focus();
    } catch (error) {
      if (controller !== current) return;
      if (error instanceof ApiError && error.code === 'ABORTED') return;
      if (error instanceof ApiError && error.status === 404) showStatus(NOT_FOUND_TEXT, 'error');
      else showStatus(ERROR_TEXT, 'error');
    }
  }

  return { open };
}
