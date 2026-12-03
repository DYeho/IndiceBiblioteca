import { request, ApiError } from '../shared/api.js';
import { clearMessage, createElement, setBusy, showMessage } from '../shared/utils.js';

// HU-009: section «Categorías del libro» (SPEC-003 §7.6). One checkbox per existing category, marked the
// ones the book already has. Saving replaces the whole set (PUT /api/books/:id/categories, D-36).

export const MAX_CATEGORIES_PER_BOOK = 10;

const TEXTS = {
  loading: 'Cargando…',
  empty: 'Todavía no hay categorías. Créelas en «Gestionar categorías».',
  tooMany: `Un libro puede tener como máximo ${MAX_CATEGORIES_PER_BOOK} categorías.`,
  missing: 'Alguna de las categorías seleccionadas ya no existe.',
  bookMissing: 'El libro no existe.',
  loadFailed: 'No se pudo cargar el libro. Inténtelo de nuevo.',
  saveFailed: 'No se pudieron guardar las categorías. Inténtelo de nuevo.',
};

/**
 * @param {object} options
 * @param {(name: string) => void} options.showSection shows a section of the administration area
 * @param {(result: { message?: string, kind?: string, bookId: number }) => void} options.onFinish
 *   called when the person leaves the section (saved, cancelled or the book no longer exists)
 */
export function initializeBookCategories({ showSection, onFinish }) {
  const section = document.getElementById('seccion-categorias-libro');
  if (!section) return { open() {} };

  const heading = document.getElementById('titulo-categorias-libro');
  const messages = document.getElementById('book-categories-messages');
  const state = document.getElementById('book-categories-state');
  const form = document.getElementById('book-categories-form');
  const fieldset = document.getElementById('book-categories-field');
  const options = document.getElementById('book-categories-options');
  const error = document.getElementById('book-categories-error');
  const saveButton = document.getElementById('book-categories-save');
  const cancelButton = document.getElementById('book-categories-cancel');

  let book = null; // { id, title }
  let session = 0; // a late response from an earlier opening is ignored

  function showError(text) {
    error.textContent = text;
    error.hidden = !text;
    if (text) fieldset.setAttribute('aria-invalid', 'true');
    else fieldset.removeAttribute('aria-invalid');
  }

  function selectedIds() {
    return Array.from(options.querySelectorAll('input[type="checkbox"]:checked'), (input) => Number(input.value));
  }

  function renderOptions(categories, checked) {
    const items = categories.map((category) => {
      const id = `book-category-${category.id}`;
      const label = createElement('label', { className: 'checkbox-option', attributes: { for: id } });
      const input = createElement('input', { attributes: { id, type: 'checkbox', name: 'categoryIds', value: String(category.id) } });
      input.checked = checked.has(category.id);
      label.append(input, document.createTextNode(` ${category.name}`));
      return label;
    });
    options.replaceChildren(...items);
    const empty = categories.length === 0;
    if (empty) showMessage(messages, TEXTS.empty, 'error');
    saveButton.disabled = empty;
  }

  function finish(result) {
    session += 1;
    const bookId = book?.id;
    book = null;
    setBusy(saveButton, false);
    setBusy(cancelButton, false);
    onFinish({ ...result, bookId });
  }

  async function open(selectedBook) {
    const current = ++session;
    book = { id: selectedBook.id, title: selectedBook.title };
    heading.textContent = `Categorías de «${book.title}»`;
    clearMessage(messages);
    showError('');
    options.replaceChildren();
    form.hidden = true;
    state.textContent = TEXTS.loading;
    state.hidden = false;
    setBusy(saveButton, false);
    setBusy(cancelButton, false);
    showSection('categorias-libro');
    heading.focus();

    try {
      const [details, categories] = await Promise.all([
        request(`/api/books/${book.id}/details`),
        request('/api/categories'),
      ]);
      if (current !== session) return;
      book.title = details.title;
      heading.textContent = `Categorías de «${details.title}»`;
      state.hidden = true;
      form.hidden = false;
      renderOptions(categories ?? [], new Set(details.categories.map((category) => category.id)));
      (options.querySelector('input') ?? cancelButton).focus();
    } catch (failure) {
      if (current !== session) return;
      if (failure instanceof ApiError && failure.status === 401) return;
      if (failure instanceof ApiError && failure.status === 404) {
        finish({ message: TEXTS.bookMissing, kind: 'error' });
        return;
      }
      state.hidden = true;
      showMessage(messages, TEXTS.loadFailed);
      form.hidden = false;
      saveButton.disabled = true;
      cancelButton.focus();
    }
  }

  // §7.6: when a category no longer exists the checkboxes are reloaded, keeping what can be kept.
  async function reloadOptions(current) {
    const keep = new Set(selectedIds());
    try {
      const categories = (await request('/api/categories')) ?? [];
      if (current !== session) return;
      renderOptions(categories, keep);
    } catch {
      // The message of the failed save is already shown; the list stays as it was.
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (saveButton.disabled || book === null) return;
    clearMessage(messages);
    showError('');
    const ids = selectedIds();
    if (ids.length > MAX_CATEGORIES_PER_BOOK) {
      showError(TEXTS.tooMany);
      fieldset.focus();
      return;
    }

    const current = session;
    const { id, title } = book;
    setBusy(saveButton, true);
    setBusy(cancelButton, true);
    try {
      await request(`/api/books/${id}/categories`, { method: 'PUT', body: { categoryIds: ids } });
      if (current !== session) return;
      finish({ message: `Categorías guardadas para «${title}».`, kind: 'success' });
    } catch (failure) {
      if (current !== session) return;
      setBusy(saveButton, false);
      setBusy(cancelButton, false);
      if (failure instanceof ApiError && failure.status === 401) return;
      if (failure instanceof ApiError && failure.status === 404) {
        finish({ message: TEXTS.bookMissing, kind: 'error' });
        return;
      }
      if (failure instanceof ApiError && failure.status === 400) {
        const text = failure.fields?.categoryIds ?? failure.message;
        showError(text);
        if (text === TEXTS.missing) await reloadOptions(current);
        fieldset.focus();
        return;
      }
      showMessage(messages, TEXTS.saveFailed);
    }
  });

  // Cancel: back to «Buscar libros» without saving; the focus returns to the card's «Categorías».
  cancelButton.addEventListener('click', () => finish({}));

  return { open };
}
