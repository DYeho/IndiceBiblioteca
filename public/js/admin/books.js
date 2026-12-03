import { request, ApiError } from '../shared/api.js';
import { clearFieldError, clearMessage, createElement, setBusy, setFieldError, showMessage } from '../shared/utils.js';
import { initializeBookDetail } from '../shared/book-detail.js';

export function validateBookForm(values) {
  const title = values.title.trim();
  const author = values.author.trim();
  const description = values.description.trim();
  const quantityText = values.quantity.trim();
  const quantity = Number(quantityText);
  const fields = {};

  for (const [name, value, label, limit] of [
    ['title', title, 'El título', 200],
    ['author', author, 'El autor', 150],
  ]) {
    if (!value) {
      fields[name] = `${label} es obligatorio.`;
    } else if (Array.from(value).length > limit) {
      fields[name] = `${label} no puede superar ${limit} caracteres.`;
    } else if (!value.normalize('NFD').replace(/\p{M}/gu, '')) {
      fields[name] = `${label} es obligatorio.`;
    }
  }
  if (Array.from(description).length > 2000) {
    fields.description = 'La descripción no puede superar 2000 caracteres.';
  }
  if (!quantityText) {
    fields.quantity = 'La cantidad inicial es obligatoria.';
  } else if (!/^[0-9]+$/u.test(quantityText) || !Number.isInteger(quantity) || quantity < 1 || quantity > 999) {
    fields.quantity = 'La cantidad inicial debe ser un número entero entre 1 y 999.';
  }

  return { body: { title, author, description, quantity }, fields };
}

export function initializeBookRegistration() {
  const form = document.getElementById('book-form');
  if (!form) return;
  const messages = document.getElementById('book-messages');
  const submit = document.getElementById('register-book');
  const fields = Object.fromEntries(['title', 'author', 'description', 'quantity'].map(name => [name, {
    input: form.elements.namedItem(name),
    error: document.getElementById(`book-${name}-error`),
  }]));

  function showErrors(errors) {
    let firstInvalid;
    for (const [name, text] of Object.entries(errors)) {
      if (fields[name]) {
        setFieldError(fields[name].input, fields[name].error, text);
        firstInvalid ??= fields[name].input;
      }
    }
    showMessage(messages, 'Los datos del libro no son válidos.');
    firstInvalid?.focus();
  }

  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (submit.disabled) return;
    clearMessage(messages);
    for (const { input, error } of Object.values(fields)) clearFieldError(input, error);
    const values = Object.fromEntries(Object.entries(fields).map(([name, field]) => [name, field.input.value]));
    const { body, fields: errors } = validateBookForm(values);
    if (Object.keys(errors).length > 0) {
      showErrors(errors);
      return;
    }

    setBusy(submit, true);
    try {
      const book = await request('/api/books', { method: 'POST', body });
      form.reset();
      showMessage(messages, `Libro registrado correctamente: «${book.title}» de ${book.author}, ${book.quantity} ejemplares.`, 'success');
      fields.title.input.focus();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 400) {
        showErrors(error.fields);
      } else if (error instanceof ApiError && error.status === 409) {
        showMessage(messages, 'Ese libro ya existe. Edite el libro existente.');
      } else {
        showMessage(messages, 'No se pudo registrar el libro. Inténtelo de nuevo.');
      }
    } finally {
      setBusy(submit, false);
    }
  });
}

const MAX_SEARCH_LENGTH = 200;

function renderState(container, text, modifier) {
  const className = modifier ? `state state-${modifier}` : 'state';
  container.replaceChildren(createElement('p', { className, text }));
}

// HU-006: búsqueda de libros en la sección "Buscar libros" de Administración.
export function initializeBookSearch({ onEdit, onDelete, onScan, onCategories } = {}) {
  const form = document.getElementById('search-form');
  if (!form) return { renderBooks() {}, repeatLastSearch() {}, focusEditButton() {}, focusScanButton() {}, focusCategoriesButton() {} };
  const input = document.getElementById('search-input');
  const errorBox = document.getElementById('search-error');
  const submitButton = document.getElementById('search-submit');
  const summaryContainer = document.getElementById('search-summary');
  const resultsContainer = document.getElementById('results-container');
  // HU-007: panel «Información del libro» (SPEC-003 §7.2). Si al cerrar el botón de origen ya no existe,
  // el foco va a la zona de resultados.
  const detail = initializeBookDetail({ getFallbackFocus: () => resultsContainer });

  let lastQuery = null;
  function showInputError(text) {
    errorBox.textContent = text;
    errorBox.hidden = text === '';
    if (text === '') {
      input.removeAttribute('aria-invalid');
    } else {
      input.setAttribute('aria-invalid', 'true');
    }
  }

  function renderResults(books) {
    const grid = createElement('ul', { className: 'results-grid' });

    for (const book of books) {
      const item = document.createElement('li');
      const card = createElement('article', { className: 'book-card' });
      card.append(createElement('h2', { className: 'book-card-title', text: book.title }));
      card.append(createElement('p', { className: 'book-card-author', text: book.author }));
      card.append(createElement('p', {
        className: book.shelfLabel ? 'book-card-shelf' : 'book-card-author',
        text: book.shelfLabel ? `Estante ${book.shelfLabel}` : 'Sin estante asignado',
      }));
      if (book.quantity === 0) {
        card.append(createElement('span', { className: 'badge-out-of-stock', text: 'Agotado' }));
      }

      // Acciones de la tarjeta del administrador (RN-T08 de SPEC-003).
      const actions = createElement('div', { className: 'book-card-actions' });
      // HU-007: ver la información completa del libro en el panel.
      const detailButton = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Ver información',
        attributes: { type: 'button', 'aria-label': `Ver información de «${book.title}»` },
      });
      detailButton.addEventListener('click', () => detail.open(book.id, detailButton));
      // HU-004: editar el libro.
      const editButton = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Editar',
        attributes: { type: 'button', 'aria-label': `Editar «${book.title}»`, 'data-book-id': String(book.id) },
      });
      editButton.addEventListener('click', () => onEdit?.(book, editButton));
      // HU-005: botón de peligro. Se distingue por el texto además del color.
      const deleteButton = createElement('button', {
        className: 'btn btn-danger',
        text: 'Eliminar',
        attributes: { type: 'button', 'aria-label': `Eliminar «${book.title}»`, 'data-delete-id': String(book.id) },
      });
      deleteButton.addEventListener('click', () => onDelete?.(book, deleteButton));
      // HU-008: digitalizar el índice o la portada (solo Administración).
      const scanButton = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Digitalizar',
        attributes: { type: 'button', 'aria-label': `Digitalizar «${book.title}»`, 'data-scan-id': String(book.id) },
      });
      scanButton.addEventListener('click', () => onScan?.(book, scanButton));
      // HU-009: asignar las categorías del libro (solo Administración).
      const categoriesButton = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Categorías',
        attributes: { type: 'button', 'aria-label': `Categorías de «${book.title}»`, 'data-categories-id': String(book.id) },
      });
      categoriesButton.addEventListener('click', () => onCategories?.(book, categoriesButton));
      actions.append(detailButton, editButton, deleteButton, scanButton, categoriesButton);
      card.append(actions);

      item.append(card);
      grid.append(item);
    }

    resultsContainer.replaceChildren(grid);
  }

  renderState(resultsContainer, 'Busca un libro por título o autor para consultarlo.');

    async function runSearch(query) {
    showInputError('');
    summaryContainer.replaceChildren();
    renderState(resultsContainer, 'Buscando libros...', 'loading');
    setBusy(submitButton, true);

    try {
      const books = (await request(`/api/books?q=${encodeURIComponent(query)}`)) ?? [];
      lastQuery = query;
      const total = books.length;
      summaryContainer.replaceChildren(createElement('p', {
        className: 'results-summary',
        text: total === 1 ? '1 resultado' : `${total} resultados`,
      }));
      if (total === 0) {
        renderState(resultsContainer, 'No se encontraron libros que coincidan con la búsqueda.');
      } else {
        renderResults(books);
      }
    } catch (error) {
      summaryContainer.replaceChildren();
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 400) {
        showInputError(error.fields?.q ?? error.message);
        renderState(resultsContainer, 'Busca un libro por título o autor para consultarlo.');
        input.focus();
      } else if (error instanceof ApiError && error.status === 429) {
        renderState(resultsContainer, 'Demasiadas solicitudes. Inténtelo de nuevo más tarde.', 'error');
      } else {
        renderState(resultsContainer, 'No se pudo conectar con el servidor.', 'error');
      }
    } finally {
      setBusy(submitButton, false);
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    const query = input.value.trim();

    if (query === '') {
      showInputError('Escriba un título o autor para buscar.');
      input.focus();
      return;
    }
    if (Array.from(query).length > MAX_SEARCH_LENGTH) {
      showInputError(`El texto de búsqueda no puede superar ${MAX_SEARCH_LENGTH} caracteres.`);
      input.focus();
      return;
    }

    await runSearch(query);
  });

  return {
    /** HU-009: el filtro por categoría dibuja sus resultados con estas mismas tarjetas (SPEC-003 §7.1). */
    renderBooks: (books) => renderResults(books),
    /** HU-004 (D-25): repite la última búsqueda para que la lista refleje la base de datos. */
    repeatLastSearch() {
      return lastQuery === null ? Promise.resolve() : runSearch(lastQuery);
    },
    /** HU-008: devuelve el foco al botón "Digitalizar" de esa tarjeta, si sigue en la lista. */
    focusScanButton(bookId) {
      for (const button of resultsContainer.querySelectorAll('[data-scan-id]')) {
        if (button.dataset.scanId === String(bookId)) {
          button.focus();
          return;
        }
      }
    },
    /** HU-009: devuelve el foco al botón "Categorías" de esa tarjeta, si sigue en la lista. */
    focusCategoriesButton(bookId) {
      resultsContainer.querySelector(`[data-categories-id="${bookId}"]`)?.focus();
    },
    /** HU-004: devuelve el foco al botón "Editar" de esa tarjeta, si sigue en la lista. */
    focusEditButton(bookId) {
      for (const button of resultsContainer.querySelectorAll('[data-book-id]')) {
        if (button.dataset.bookId === String(bookId)) {
          button.focus();
          return;
        }
      }
    },
  };
}