import { request, ApiError } from '../shared/api.js';
import { clearFieldError, clearMessage, createElement, setBusy, setFieldError, showMessage } from '../shared/utils.js';

// HU-009: section «Gestionar categorías» (SPEC-003 §7.5). Create, rename and delete categories.
// Categories are managed here and assigned to a book in «Categorías del libro» (§7.6).

export const MAX_CATEGORY_NAME_LENGTH = 50;

const TEXTS = {
  loading: 'Cargando…',
  empty: 'Todavía no hay categorías.',
  loadFailed: 'No se pudieron cargar las categorías. Inténtelo de nuevo.',
  required: 'El nombre de la categoría es obligatorio.',
  tooLong: `El nombre de la categoría no puede superar ${MAX_CATEGORY_NAME_LENGTH} caracteres.`,
  duplicate: 'Esa categoría ya existe.',
  notFound: 'La categoría no existe.',
  saveFailed: 'No se pudo guardar la categoría. Inténtelo de nuevo.',
  deleteNotFound: 'La categoría no existe. Puede que ya haya sido eliminada.',
  deleteFailed: 'No se pudo eliminar la categoría. Inténtelo de nuevo.',
};

/** The same rules as the backend (RN-C03), which is always the authority. Returns the message or null. */
export function validateCategoryName(value) {
  const name = value.trim();
  if (!name || !name.normalize('NFD').replace(/\p{M}/gu, '').trim()) return TEXTS.required;
  if (Array.from(name).length > MAX_CATEGORY_NAME_LENGTH) return TEXTS.tooLong;
  return null;
}

const countText = (total) => (total === 1 ? '1 categoría.' : `${total} categorías.`);

export function initializeCategoryManagement() {
  const section = document.getElementById('seccion-categorias');
  if (!section) return { show() {} };

  const messages = document.getElementById('category-messages');
  const createForm = document.getElementById('category-create-form');
  const nameInput = document.getElementById('category-name');
  const nameError = document.getElementById('category-name-error');
  const createButton = document.getElementById('category-create');
  const summary = document.getElementById('category-summary');
  const list = document.getElementById('category-list');
  const dialog = document.getElementById('category-delete-dialog');
  const dialogName = document.getElementById('category-delete-name');
  const dialogMessages = document.getElementById('category-delete-messages');
  const dialogCancel = document.getElementById('category-delete-cancel');
  const dialogConfirm = document.getElementById('category-delete-confirm');

  let loadToken = 0;
  let toDelete = null; // { category, button }
  let deleting = false;

  function showState(text, modifier) {
    summary.replaceChildren(createElement('p', { className: modifier ? `state state-${modifier}` : 'state', text }));
  }

  function focusRowButton(id, kind) {
    list.querySelector(`[data-${kind}-category-id="${id}"]`)?.focus();
  }

  // Each «Renombrar» replaces the name of its row with a field; only one row is edited at a time.
  function startRename(category, row) {
    for (const other of list.querySelectorAll('.category-item[data-editing]')) {
      if (other !== row) other.dispatchEvent(new Event('cancel-rename'));
    }
    row.dataset.editing = 'true';
    const inputId = `category-rename-${category.id}`;
    const errorId = `${inputId}-error`;
    const form = createElement('form', { className: 'category-rename-form', attributes: { novalidate: '' } });
    const field = createElement('div', { className: 'field' });
    field.append(createElement('label', { text: `Nuevo nombre de «${category.name}»`, attributes: { for: inputId } }));
    const input = createElement('input', {
      attributes: { id: inputId, type: 'text', maxlength: String(MAX_CATEGORY_NAME_LENGTH), autocomplete: 'off', 'aria-describedby': errorId },
    });
    input.value = category.name;
    const error = createElement('p', { className: 'field-error', attributes: { id: errorId, hidden: '' } });
    field.append(input, error);
    const actions = createElement('div', { className: 'form-actions' });
    const save = createElement('button', { className: 'btn btn-primary', text: 'Guardar', attributes: { type: 'submit' } });
    const cancel = createElement('button', { className: 'btn btn-secondary', text: 'Cancelar', attributes: { type: 'button' } });
    actions.append(save, cancel);
    form.append(field, actions);

    const view = row.querySelector('.category-view');
    view.hidden = true;
    row.append(form);
    input.focus();

    function stop() {
      form.remove();
      view.hidden = false;
      delete row.dataset.editing;
    }
    row.addEventListener('cancel-rename', stop, { once: true });
    cancel.addEventListener('click', () => {
      stop();
      focusRowButton(category.id, 'rename');
    });

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      if (save.disabled) return;
      clearMessage(messages);
      clearFieldError(input, error);
      const invalid = validateCategoryName(input.value);
      if (invalid) {
        setFieldError(input, error, invalid);
        input.focus();
        return;
      }
      setBusy(save, true);
      setBusy(cancel, true);
      try {
        const renamed = await request(`/api/categories/${category.id}`, { method: 'PUT', body: { name: input.value.trim() } });
        showMessage(messages, `Categoría renombrada: «${category.name}» ahora es «${renamed.name}».`, 'success');
        await load();
        focusRowButton(category.id, 'rename');
      } catch (failure) {
        setBusy(save, false);
        setBusy(cancel, false);
        if (failure instanceof ApiError && failure.status === 401) return;
        if (failure instanceof ApiError && failure.status === 400) {
          setFieldError(input, error, failure.fields?.name ?? failure.message);
          input.focus();
        } else if (failure instanceof ApiError && failure.status === 409) {
          showMessage(messages, TEXTS.duplicate);
          input.focus();
        } else if (failure instanceof ApiError && failure.status === 404) {
          showMessage(messages, TEXTS.notFound);
          await load();
          messages.focus();
        } else {
          showMessage(messages, TEXTS.saveFailed);
          input.focus();
        }
      }
    });
  }

  function renderList(categories) {
    const items = categories.map((category) => {
      const row = createElement('li', { className: 'category-item' });
      const view = createElement('div', { className: 'category-view' });
      view.append(createElement('p', { className: 'category-name', text: category.name }));
      const actions = createElement('div', { className: 'category-actions' });
      const rename = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Renombrar',
        attributes: { type: 'button', 'aria-label': `Renombrar «${category.name}»`, 'data-rename-category-id': String(category.id) },
      });
      rename.addEventListener('click', () => startRename(category, row));
      const remove = createElement('button', {
        className: 'btn btn-danger',
        text: 'Eliminar',
        attributes: { type: 'button', 'aria-label': `Eliminar «${category.name}»`, 'data-delete-category-id': String(category.id) },
      });
      remove.addEventListener('click', () => openDelete(category, remove));
      actions.append(rename, remove);
      view.append(actions);
      row.append(view);
      return row;
    });
    list.replaceChildren(...items);
  }

  async function load() {
    const token = ++loadToken;
    list.replaceChildren();
    showState(TEXTS.loading, 'loading');
    try {
      const categories = (await request('/api/categories')) ?? [];
      if (token !== loadToken) return;
      if (categories.length === 0) {
        showState(TEXTS.empty);
      } else {
        summary.replaceChildren(createElement('p', { className: 'results-summary', text: countText(categories.length) }));
        renderList(categories);
      }
    } catch (error) {
      if (token !== loadToken) return;
      if (error instanceof ApiError && error.status === 401) return;
      showState(TEXTS.loadFailed, 'error');
    }
  }

  createForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (createButton.disabled) return;
    clearMessage(messages);
    clearFieldError(nameInput, nameError);
    const invalid = validateCategoryName(nameInput.value);
    if (invalid) {
      setFieldError(nameInput, nameError, invalid);
      nameInput.focus();
      return;
    }
    setBusy(createButton, true);
    try {
      const category = await request('/api/categories', { method: 'POST', body: { name: nameInput.value.trim() } });
      createForm.reset();
      showMessage(messages, `Categoría creada: «${category.name}».`, 'success');
      nameInput.focus();
      await load();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 400) {
        setFieldError(nameInput, nameError, error.fields?.name ?? error.message);
      } else if (error instanceof ApiError && error.status === 409) {
        showMessage(messages, TEXTS.duplicate);
      } else {
        showMessage(messages, TEXTS.saveFailed);
      }
      nameInput.focus();
    } finally {
      setBusy(createButton, false);
    }
  });

  // Delete with confirmation (§7.5). The focus starts on «Cancelar».
  function openDelete(category, button) {
    toDelete = { category, button };
    deleting = false;
    clearMessage(dialogMessages);
    dialogName.textContent = category.name;
    setBusy(dialogConfirm, false);
    setBusy(dialogCancel, false);
    dialog.showModal();
    dialogCancel.focus();
  }

  dialogCancel.addEventListener('click', () => {
    if (deleting) return;
    dialog.close();
    toDelete?.button.focus();
    toDelete = null;
  });

  dialog.addEventListener('cancel', (event) => {
    if (deleting) {
      event.preventDefault();
      return;
    }
    toDelete?.button.focus();
    toDelete = null;
  });

  dialogConfirm.addEventListener('click', async () => {
    if (deleting || toDelete === null) return;
    const { category } = toDelete;
    deleting = true;
    clearMessage(dialogMessages);
    setBusy(dialogConfirm, true);
    setBusy(dialogCancel, true);
    try {
      await request(`/api/categories/${category.id}`, { method: 'DELETE' });
      finishDelete(`Categoría eliminada: «${category.name}».`, 'success');
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 404) {
        finishDelete(TEXTS.deleteNotFound, 'error');
        return;
      }
      deleting = false;
      showMessage(dialogMessages, TEXTS.deleteFailed);
      setBusy(dialogConfirm, false);
      setBusy(dialogCancel, false);
      dialogCancel.focus();
    }
  });

  function finishDelete(text, kind) {
    deleting = false;
    toDelete = null;
    if (dialog.open) dialog.close();
    showMessage(messages, text, kind);
    messages.focus();
    void load();
  }

  return {
    /** Every time «Gestionar categorías» is pressed the list is reloaded from the server. */
    show() {
      clearMessage(messages);
      clearFieldError(nameInput, nameError);
      void load();
    },
  };
}
