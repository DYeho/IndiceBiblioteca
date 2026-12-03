import { ApiError, request } from '../shared/api.js';
import { clearMessage, createElement, setBusy, showMessage } from '../shared/utils.js';

const MAX_CATEGORIES_PER_BOOK = 10;

export function initializeBookCategories({ showSection, onSaved, focusCategoryButton }) {
  const form = document.getElementById('book-categories-form');
  if (!form) return { open() {} };

  const heading = document.getElementById('titulo-categorias-libro');
  const messages = document.getElementById('book-categories-messages');
  const bookTitle = document.getElementById('book-categories-title');
  const state = document.getElementById('book-categories-state');
  const list = document.getElementById('book-categories-list');
  const saveButton = document.getElementById('book-categories-save');
  const cancelButton = document.getElementById('book-categories-cancel');
  let currentBook = null;
  let originButton = null;
  let loadToken = 0;

  function setState(text, kind = 'help') {
    state.textContent = text;
    state.className = kind === 'error' ? 'form-error' : 'field-help';
    state.hidden = text === '';
  }

  function selectedIds() {
    return Array.from(list.querySelectorAll('input[type="checkbox"]:checked'))
      .map((checkbox) => Number(checkbox.value));
  }

  function renderCategories(categories, assignedIds) {
    list.replaceChildren();
    if (categories.length === 0) {
      setState('Todavía no hay categorías. Puede guardar el libro sin categorías.');
      return;
    }

    const assigned = new Set(assignedIds);
    for (const category of categories) {
      const label = createElement('label', { className: 'category-choice' });
      const checkbox = createElement('input', {
        attributes: {
          type: 'checkbox',
          name: 'categoryIds',
          value: String(category.id),
          ...(assigned.has(category.id) ? { checked: 'checked' } : {}),
        },
      });
      checkbox.addEventListener('change', () => {
        setState('');
        if (selectedIds().length > MAX_CATEGORIES_PER_BOOK) {
          checkbox.checked = false;
          setState(`Un libro no puede tener más de ${MAX_CATEGORIES_PER_BOOK} categorías.`, 'error');
          checkbox.focus();
        }
      });
      label.append(checkbox, document.createTextNode(category.name));
      list.append(label);
    }
    setState('');
  }

  async function open(book, button) {
    currentBook = book;
    originButton = button ?? null;
    const token = ++loadToken;
    clearMessage(messages);
    list.replaceChildren();
    bookTitle.textContent = `Libro: ${book.title} — ${book.author}`;
    setState('Cargando categorías…');
    setBusy(saveButton, true);
    showSection('categorias-libro');
    heading.focus();

    try {
      const [categories, details] = await Promise.all([
        request('/api/categories'),
        request(`/api/books/${book.id}/details`),
      ]);
      if (token !== loadToken) return;
      renderCategories(categories ?? [], (details?.categories ?? []).map(({ id }) => id));
      setBusy(saveButton, false);
    } catch (error) {
      if (token !== loadToken) return;
      if (error instanceof ApiError && error.status === 401) return;
      setState(
        error instanceof ApiError && error.status === 404
          ? 'El libro ya no existe.'
          : error instanceof ApiError
            ? error.message
            : 'No se pudieron cargar las categorías. Inténtelo de nuevo.',
        'error',
      );
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saveButton.disabled || currentBook === null) return;
    clearMessage(messages);
    setBusy(saveButton, true);
    setBusy(cancelButton, true);
    const book = currentBook;
    const categoryIds = selectedIds();

    try {
      const categories = await request(`/api/books/${book.id}/categories`, {
        method: 'PUT',
        body: { categoryIds },
      });
      currentBook = null;
      loadToken += 1;
      await onSaved?.({ book, categories });
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 404) {
        showMessage(messages, 'El libro o una de las categorías ya no existe. No se guardaron los cambios.');
      } else {
        showMessage(
          messages,
          error instanceof ApiError ? error.message : 'No se pudieron guardar las categorías. Inténtelo de nuevo.',
        );
      }
      heading.focus();
    } finally {
      setBusy(saveButton, false);
      setBusy(cancelButton, false);
    }
  });

  cancelButton.addEventListener('click', () => {
    const bookId = currentBook?.id;
    currentBook = null;
    loadToken += 1;
    showSection('buscar');
    if (bookId !== undefined) focusCategoryButton(bookId);
    else originButton?.focus();
  });

  return { open };
}
