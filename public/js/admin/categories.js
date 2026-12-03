import { ApiError, request } from '../shared/api.js';
import { clearFieldError, clearMessage, createElement, setBusy, setFieldError, showMessage } from '../shared/utils.js';

const MAX_CATEGORY_NAME_LENGTH = 50;

export function initializeCategoryManagement({ onChange } = {}) {
  const form = document.getElementById('category-create-form');
  if (!form) return { reload() {} };

  const messages = document.getElementById('category-messages');
  const nameInput = document.getElementById('category-name');
  const nameError = document.getElementById('category-name-error');
  const createButton = document.getElementById('category-create');
  const listState = document.getElementById('category-list-state');
  const list = document.getElementById('category-list');
  const renameDialog = document.getElementById('category-rename-dialog');
  const renameForm = document.getElementById('category-rename-form');
  const renameInput = document.getElementById('category-rename-name');
  const renameError = document.getElementById('category-rename-error');
  const renameMessages = document.getElementById('category-rename-messages');
  const renameSave = document.getElementById('category-rename-save');
  const renameCancel = document.getElementById('category-rename-cancel');
  const deleteDialog = document.getElementById('category-delete-dialog');
  const deleteName = document.getElementById('category-delete-name');
  const deleteMessages = document.getElementById('category-delete-messages');
  const deleteConfirm = document.getElementById('category-delete-confirm');
  const deleteCancel = document.getElementById('category-delete-cancel');

  let categories = [];
  let loadToken = 0;
  let editingCategory = null;
  let deletingCategory = null;
  let renameOrigin = null;
  let deleteOrigin = null;
  let busy = false;

  function setListState(text, kind = 'help') {
    listState.textContent = text;
    listState.className = kind === 'error' ? 'form-error' : 'field-help';
    listState.hidden = text === '';
  }

  function clearCreateError() {
    clearFieldError(nameInput, nameError);
  }

  function focusCategory(id) {
    const button = list.querySelector(`[data-edit-category="${id}"]`);
    (button ?? document.getElementById('titulo-categorias')).focus();
  }

  function renderCategories() {
    list.replaceChildren();
    for (const category of categories) {
      const item = createElement('li', { className: 'category-item' });
      const name = createElement('span', { className: 'category-item-name', text: category.name });
      const actions = createElement('div', { className: 'form-actions' });
      const renameButton = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Renombrar',
        attributes: { type: 'button', 'data-edit-category': String(category.id) },
      });
      const deleteButton = createElement('button', {
        className: 'btn btn-danger',
        text: 'Eliminar',
        attributes: { type: 'button', 'data-delete-category': String(category.id) },
      });
      renameButton.addEventListener('click', () => openRename(category, renameButton));
      deleteButton.addEventListener('click', () => openDelete(category, deleteButton));
      actions.append(renameButton, deleteButton);
      item.append(name, actions);
      list.append(item);
    }
    if (categories.length === 0) setListState('Todavía no hay categorías.');
    else setListState('');
  }

  async function reload() {
    const token = ++loadToken;
    setListState('Cargando categorías…');
    try {
      categories = (await request('/api/categories')) ?? [];
      if (token !== loadToken) return;
      renderCategories();
    } catch (error) {
      if (token !== loadToken) return;
      categories = [];
      list.replaceChildren();
      setListState(
        error instanceof ApiError ? error.message : 'No se pudieron cargar las categorías. Inténtelo de nuevo.',
        'error',
      );
    }
  }

  async function notifyChange() {
    await onChange?.();
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (createButton.disabled) return;
    clearMessage(messages);
    clearCreateError();
    const name = nameInput.value.trim();
    if (name === '') {
      setFieldError(nameInput, nameError, 'El nombre de la categoría es obligatorio.');
      nameInput.focus();
      return;
    }
    if (Array.from(name).length > MAX_CATEGORY_NAME_LENGTH) {
      setFieldError(nameInput, nameError, `El nombre no puede superar ${MAX_CATEGORY_NAME_LENGTH} caracteres.`);
      nameInput.focus();
      return;
    }

    setBusy(createButton, true);
    try {
      const category = await request('/api/categories', { method: 'POST', body: { name } });
      nameInput.value = '';
      showMessage(messages, `Categoría creada: «${category.name}».`, 'success');
      await reload();
      await notifyChange();
      nameInput.focus();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.fields?.name) {
        setFieldError(nameInput, nameError, error.fields.name);
      }
      showMessage(messages, error instanceof ApiError ? error.message : 'No se pudo crear la categoría. Inténtelo de nuevo.');
      nameInput.focus();
    } finally {
      setBusy(createButton, false);
    }
  });

  function openRename(category, origin) {
    editingCategory = category;
    renameOrigin = origin;
    renameInput.value = category.name;
    clearMessage(renameMessages);
    clearFieldError(renameInput, renameError);
    setBusy(renameSave, false);
    setBusy(renameCancel, false);
    renameDialog.showModal();
    renameInput.focus();
    renameInput.select();
  }

  renameCancel.addEventListener('click', () => {
    if (busy) return;
    editingCategory = null;
    renameDialog.close();
    renameOrigin?.focus();
  });

  renameDialog.addEventListener('cancel', (event) => {
    if (busy) {
      event.preventDefault();
      return;
    }
    editingCategory = null;
    renameOrigin?.focus();
  });

  renameForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (busy || editingCategory === null) return;
    clearMessage(renameMessages);
    clearFieldError(renameInput, renameError);
    const name = renameInput.value.trim();
    if (name === '') {
      setFieldError(renameInput, renameError, 'El nombre de la categoría es obligatorio.');
      renameInput.focus();
      return;
    }
    if (Array.from(name).length > MAX_CATEGORY_NAME_LENGTH) {
      setFieldError(renameInput, renameError, `El nombre no puede superar ${MAX_CATEGORY_NAME_LENGTH} caracteres.`);
      renameInput.focus();
      return;
    }

    const category = editingCategory;
    busy = true;
    setBusy(renameSave, true);
    setBusy(renameCancel, true);
    try {
      const updated = await request(`/api/categories/${category.id}`, { method: 'PUT', body: { name } });
      editingCategory = null;
      renameDialog.close();
      showMessage(messages, `Categoría renombrada: «${updated.name}».`, 'success');
      await reload();
      await notifyChange();
      focusCategory(updated.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.fields?.name) {
        setFieldError(renameInput, renameError, error.fields.name);
      }
      showMessage(
        renameMessages,
        error instanceof ApiError ? error.message : 'No se pudo renombrar la categoría. Inténtelo de nuevo.',
      );
      renameInput.focus();
    } finally {
      busy = false;
      setBusy(renameSave, false);
      setBusy(renameCancel, false);
    }
  });

  function openDelete(category, origin) {
    deletingCategory = category;
    deleteOrigin = origin;
    deleteName.textContent = category.name;
    clearMessage(deleteMessages);
    setBusy(deleteConfirm, false);
    setBusy(deleteCancel, false);
    deleteDialog.showModal();
    deleteCancel.focus();
  }

  deleteCancel.addEventListener('click', () => {
    if (busy) return;
    deletingCategory = null;
    deleteDialog.close();
    deleteOrigin?.focus();
  });

  deleteDialog.addEventListener('cancel', (event) => {
    if (busy) {
      event.preventDefault();
      return;
    }
    deletingCategory = null;
    deleteOrigin?.focus();
  });

  deleteConfirm.addEventListener('click', async () => {
    if (busy || deletingCategory === null) return;
    const category = deletingCategory;
    busy = true;
    clearMessage(deleteMessages);
    setBusy(deleteConfirm, true);
    setBusy(deleteCancel, true);
    try {
      await request(`/api/categories/${category.id}`, { method: 'DELETE' });
      deletingCategory = null;
      deleteDialog.close();
      showMessage(messages, `Categoría eliminada: «${category.name}».`, 'success');
      await reload();
      await notifyChange();
      document.getElementById('titulo-categorias').focus();
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 404) {
        deletingCategory = null;
        deleteDialog.close();
        await reload();
        showMessage(messages, 'La categoría ya no existe.', 'error');
        await notifyChange();
        document.getElementById('titulo-categorias').focus();
        return;
      }
      showMessage(
        deleteMessages,
        error instanceof ApiError ? error.message : 'No se pudo eliminar la categoría. Inténtelo de nuevo.',
      );
      deleteCancel.focus();
    } finally {
      busy = false;
      setBusy(deleteConfirm, false);
      setBusy(deleteCancel, false);
    }
  });

  reload();
  return { reload };
}
