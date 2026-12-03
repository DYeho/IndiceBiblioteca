import { ApiError, request } from './api.js';
import { createElement } from './utils.js';

// HU-009: filtro por categoría (SPEC-003 §7.3). Formulario aparte, bajo el de búsqueda, que comparte la
// zona de resultados con ella: lo último que se ejecuta reemplaza lo anterior. Solo consulta al pulsar
// «Filtrar», nunca al cambiar el <select>. Los textos de la API se insertan con textContent.

const TEXTS = {
  placeholder: 'Elija una categoría',
  loading: 'Cargando…',
  empty: 'Todavía no hay categorías.',
  loadFailed: 'No se pudieron cargar las categorías. Inténtelo de nuevo.',
  choose: 'Elija una categoría para ver sus libros.',
  noBooks: 'No hay libros en esta categoría.',
  notFound: 'La categoría no existe.',
  failed: 'No se pudo filtrar por categoría. Inténtelo de nuevo.',
};

function summaryText(total, name) {
  return total === 1 ? `1 libro en la categoría «${name}».` : `${total} libros en la categoría «${name}».`;
}

function option(value, text) {
  const element = createElement('option', { text });
  element.value = value;
  return element;
}

/**
 * @param {object} options
 * @param {HTMLFormElement} options.form
 * @param {HTMLSelectElement} options.select
 * @param {HTMLButtonElement} options.button
 * @param {HTMLElement} options.statusBox estado de la lista de categorías (cargando, vacía, error)
 * @param {HTMLElement} options.errorBox error del formulario («Elija una categoría…»)
 * @param {HTMLElement} options.summaryContainer resumen compartido con la búsqueda
 * @param {HTMLElement} options.resultsContainer zona de resultados compartida con la búsqueda
 * @param {(books: object[]) => void} options.renderBooks dibuja las tarjetas (§7.1)
 * @param {() => void} [options.onFilterStart] avisa de que el filtro toma la zona de resultados
 */
export function initializeCategoryFilter({ form, select, button, statusBox, errorBox, summaryContainer, resultsContainer, renderBooks, onFilterStart }) {
  let loaded = false;
  let loadToken = 0;
  let filterToken = 0;
  let lastCategoryId = null;

  function setStatus(text, kind) {
    statusBox.textContent = text;
    statusBox.className = kind === 'error' ? 'form-error' : 'field-help';
    statusBox.hidden = text === '';
  }

  function setError(text) {
    errorBox.textContent = text;
    errorBox.hidden = text === '';
    if (text) select.setAttribute('aria-invalid', 'true');
    else select.removeAttribute('aria-invalid');
  }

  function renderState(text, modifier) {
    const className = modifier ? `state state-${modifier}` : 'state';
    resultsContainer.replaceChildren(createElement('p', { className, text }));
  }

  function renderSummary(text) {
    summaryContainer.replaceChildren(text ? createElement('p', { className: 'results-summary', text }) : '');
  }

  /** Carga (o recarga) la lista de categorías. Conserva la elegida si sigue existiendo. */
  async function loadCategories() {
    const token = ++loadToken;
    const previous = select.value;
    loaded = false;
    select.disabled = true;
    button.disabled = true;
    select.replaceChildren(option('', TEXTS.loading));
    setStatus('', null);

    try {
      const categories = (await request('/api/categories')) ?? [];
      if (token !== loadToken) return;
      if (categories.length === 0) {
        select.replaceChildren(option('', TEXTS.placeholder));
        setStatus(TEXTS.empty, null);
        return;
      }
      select.replaceChildren(option('', TEXTS.placeholder), ...categories.map((category) => option(String(category.id), category.name)));
      if (categories.some((category) => String(category.id) === previous)) select.value = previous;
      loaded = true;
      select.disabled = false;
      button.disabled = false;
    } catch {
      if (token !== loadToken) return;
      select.replaceChildren(option('', TEXTS.placeholder));
      setStatus(TEXTS.loadFailed, 'error');
      // «Filtrar» queda activo para reintentar la carga.
      button.disabled = false;
    }
  }

  async function runFilter(categoryId) {
    const token = ++filterToken;
    lastCategoryId = categoryId;
    onFilterStart?.();
    renderSummary('');
    renderState(TEXTS.loading, 'loading');
    button.disabled = true;
    button.setAttribute('aria-busy', 'true');

    try {
      const { data, meta } = await request(`/api/categories/${encodeURIComponent(categoryId)}/books`, { withMeta: true });
      if (token !== filterToken) return;
      const books = data ?? [];
      const name = meta?.category?.name ?? select.selectedOptions[0]?.textContent ?? '';
      if (books.length === 0) {
        renderSummary('');
        renderState(TEXTS.noBooks);
      } else {
        renderSummary(summaryText(books.length, name));
        renderBooks(books);
      }
    } catch (error) {
      if (token !== filterToken) return;
      renderSummary('');
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 404) {
        renderState(TEXTS.notFound, 'error');
        await loadCategories(); // la lista vuelve a reflejar la base de datos
        return;
      }
      renderState(TEXTS.failed, 'error');
    } finally {
      if (token === filterToken) {
        button.removeAttribute('aria-busy');
        if (loaded) button.disabled = false;
      }
    }
  }

  select.addEventListener('change', () => setError(''));

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (button.getAttribute('aria-busy') === 'true') return;
    setError('');

    if (!loaded) {
      await loadCategories();
      return;
    }
    if (select.value === '') {
      setError(TEXTS.choose);
      renderSummary('');
      resultsContainer.replaceChildren();
      select.focus();
      return;
    }
    await runFilter(select.value);
  });

  loadCategories();

  return {
    /** Vuelve a cargar la lista de categorías (al volver a «Buscar libros» en Administración). */
    reload: loadCategories,
    /** D-44: repite el último filtro para que la lista refleje la base de datos (tras editar, eliminar…). */
    repeat() {
      return lastCategoryId === null ? Promise.resolve() : runFilter(lastCategoryId);
    },
    /** Invalida un filtrado en curso cuando otra acción (la búsqueda) toma la zona de resultados. */
    cancelPending() {
      filterToken += 1;
      button.removeAttribute('aria-busy');
      if (loaded) button.disabled = false;
    },
  };
}
