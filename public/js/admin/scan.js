import { request, ApiError } from '../shared/api.js';
import { clearFieldError, clearMessage, createElement, setBusy, setFieldError, showMessage } from '../shared/utils.js';

// HU-008: section "Digitalizar libro" (SPEC-003 §7.7). Three steps: choose the section and the photos,
// extract the text (POST /api/books/:id/ocr) and review it before saving it
// (PUT /api/books/:id/scanned-text/:section). Nothing is stored until the text is saved.

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const MAX_TEXT_LENGTH = 20000;
const ACCEPTED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

const SECTION_NAMES = { index: 'del índice', cover: 'de la portada' };

const TEXTS = {
  chooseSection: 'Elija qué desea digitalizar: índice o portada.',
  noPhotos: 'Seleccione al menos una fotografía.',
  tooMany: `Seleccione como máximo ${MAX_PHOTOS} fotografías.`,
  tooBig: 'Cada fotografía debe pesar como máximo 5 MB.',
  badType: 'Solo se admiten imágenes JPEG, PNG o WebP.',
  emptyText: 'El texto no puede estar vacío.',
  extracting: 'Extrayendo texto… Esto puede tardar unos segundos.',
  loading: 'Cargando…',
  extractFailed: 'No se pudo obtener el texto de las fotografías. Intente de nuevo con otras fotografías.',
  rateLimited: 'Demasiados intentos de digitalización. Espere unos minutos e inténtelo de nuevo.',
  bookMissing: 'El libro no existe.',
  saveFailed: 'No se pudo guardar el texto. Inténtelo de nuevo.',
  loadFailed: 'No se pudo cargar el libro. Inténtelo de nuevo.',
  truncated: 'El texto superó los 20000 caracteres y se recortó. Revise el final.',
};

// Same checks as the backend, which is always the authority (SPEC-003 §6.1).
export function validatePhotos(files) {
  if (files.length === 0) return TEXTS.noPhotos;
  if (files.length > MAX_PHOTOS) return TEXTS.tooMany;
  if (files.some((file) => !ACCEPTED_TYPES.includes(file.type))) return TEXTS.badType;
  if (files.some((file) => file.size > MAX_PHOTO_BYTES)) return TEXTS.tooBig;
  return null;
}

/**
 * @param {object} options
 * @param {(name: string) => void} options.showSection shows a section of the administration area
 * @param {(result: { message?: string, kind?: string, bookId: number }) => void} options.onFinish
 *   called when the person leaves the section (saved, cancelled or the book no longer exists)
 */
export function initializeScan({ showSection, onFinish }) {
  const section = document.getElementById('seccion-digitalizar');
  if (!section) return { open() {} };

  const heading = document.getElementById('titulo-digitalizar');
  const messages = document.getElementById('scan-messages');
  const pickForm = document.getElementById('scan-form');
  const sectionField = document.getElementById('scan-section-field');
  const sectionError = document.getElementById('scan-section-error');
  const radios = Array.from(pickForm.querySelectorAll('input[name="scan-section"]'));
  const photosInput = document.getElementById('scan-photos');
  const photosError = document.getElementById('scan-photos-error');
  const photoList = document.getElementById('scan-photo-list');
  const extractButton = document.getElementById('scan-extract');
  const cancelPickButton = document.getElementById('scan-cancel');
  const reviewForm = document.getElementById('scan-review');
  const truncatedBox = document.getElementById('scan-truncated');
  const textArea = document.getElementById('scan-text');
  const textError = document.getElementById('scan-text-error');
  const saveButton = document.getElementById('scan-save');
  const cancelReviewButton = document.getElementById('scan-review-cancel');
  const dialog = document.getElementById('scan-replace-dialog');
  const dialogTitle = document.getElementById('scan-replace-title');
  const dialogText = document.getElementById('scan-replace-text');
  const dialogConfirm = document.getElementById('scan-replace-confirm');
  const dialogCancel = document.getElementById('scan-replace-cancel');

  let book = null; // { id, title }
  let existing = { index: null, cover: null };
  let files = [];
  let chosenSection = null;
  let controller = null; // AbortController of the running request
  let session = 0; // a late response from an earlier session is ignored

  const selectedSection = () => radios.find((radio) => radio.checked)?.value ?? null;

  function setControlsDisabled(disabled) {
    for (const control of [...radios, photosInput, extractButton]) control.disabled = disabled;
    for (const button of photoList.querySelectorAll('button')) button.disabled = disabled;
  }

  function clearErrors() {
    sectionError.textContent = '';
    sectionError.hidden = true;
    clearFieldError(photosInput, photosError);
    clearFieldError(textArea, textError);
  }

  function renderPhotoList() {
    photoList.replaceChildren();
    files.forEach((file, index) => {
      const item = createElement('li', { className: 'photo-item' });
      item.append(createElement('span', { className: 'photo-name', text: `${index + 1}. ${file.name}` }));
      const remove = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Quitar',
        attributes: { type: 'button', 'aria-label': `Quitar ${file.name}` },
      });
      remove.addEventListener('click', () => {
        files = files.filter((other) => other !== file);
        clearFieldError(photosInput, photosError);
        renderPhotoList();
        (photoList.querySelector('button') ?? photosInput).focus();
      });
      item.append(remove);
      photoList.append(item);
    });
  }

  function resetState() {
    controller?.abort();
    controller = null;
    session += 1;
    files = [];
    chosenSection = null;
    existing = { index: null, cover: null };
    for (const radio of radios) radio.checked = false;
    photosInput.value = '';
    textArea.value = '';
    truncatedBox.replaceChildren();
    truncatedBox.hidden = true;
    clearErrors();
    clearMessage(messages);
    renderPhotoList();
    setControlsDisabled(false);
    setBusy(extractButton, false);
    setBusy(saveButton, false);
    saveButton.disabled = false;
    cancelReviewButton.disabled = false;
    textArea.disabled = false;
    reviewForm.hidden = true;
    pickForm.hidden = false;
    if (dialog.open) dialog.close();
  }

  function finish(result) {
    const bookId = book?.id;
    resetState();
    book = null;
    onFinish({ ...result, bookId });
  }

  function showPickStep() {
    reviewForm.hidden = true;
    pickForm.hidden = false;
    setControlsDisabled(false);
    setBusy(extractButton, false);
  }

  // --- Step 1: section and photos ---
  photosInput.addEventListener('change', () => {
    // Each selection is added at the end of the list (D-45). The browser does not guarantee the order of a
    // multiple selection, so the list shown is the order in which the photos are processed.
    files = [...files, ...Array.from(photosInput.files)];
    photosInput.value = '';
    clearFieldError(photosInput, photosError);
    renderPhotoList();
  });

  pickForm.addEventListener('change', (event) => {
    if (event.target.name === 'scan-section') {
      sectionError.textContent = '';
      sectionError.hidden = true;
    }
  });

  cancelPickButton.addEventListener('click', () => finish({}));
  cancelReviewButton.addEventListener('click', () => finish({}));

  pickForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (extractButton.disabled) return;
    clearErrors();
    clearMessage(messages);

    const sectionValue = selectedSection();
    const photosProblem = validatePhotos(files);
    if (!sectionValue) {
      sectionError.textContent = TEXTS.chooseSection;
      sectionError.hidden = false;
      radios[0].focus();
    }
    if (photosProblem) {
      setFieldError(photosInput, photosError, photosProblem);
      if (sectionValue) photosInput.focus();
    }
    if (!sectionValue || photosProblem) return;

    chosenSection = sectionValue;
    const body = new FormData();
    for (const file of files) body.append('photos', file, file.name);

    setControlsDisabled(true);
    setBusy(extractButton, true);
    showMessage(messages, TEXTS.extracting, 'success');
    controller = new AbortController();
    const currentSession = session;
    try {
      const { data, meta } = await request(`/api/books/${book.id}/ocr`, {
        method: 'POST',
        body,
        signal: controller.signal,
        withMeta: true,
      });
      if (currentSession !== session) return;
      clearMessage(messages);
      pickForm.hidden = true;
      reviewForm.hidden = false;
      textArea.value = data?.text ?? '';
      if (meta?.truncated) {
        truncatedBox.replaceChildren(createElement('div', { className: 'alert alert-error', text: TEXTS.truncated }));
        truncatedBox.hidden = false;
      } else {
        truncatedBox.replaceChildren();
        truncatedBox.hidden = true;
      }
      textArea.focus();
    } catch (error) {
      if (currentSession !== session) return;
      showPickStep();
      if (error instanceof ApiError) {
        if (error.code === 'ABORTED' || error.status === 401) return;
        if (error.status === 404) return finish({ message: TEXTS.bookMissing, kind: 'error' });
        if (error.status === 429) return showMessage(messages, TEXTS.rateLimited);
        if (error.status === 400 && error.fields?.photos) {
          setFieldError(photosInput, photosError, error.fields.photos);
          photosInput.focus();
          return;
        }
      }
      showMessage(messages, TEXTS.extractFailed);
      heading.focus();
    } finally {
      if (currentSession === session) controller = null;
    }
  });

  // --- Step 3: review and save ---
  async function saveText() {
    const text = textArea.value;
    const currentSession = session;
    setBusy(saveButton, true);
    cancelReviewButton.disabled = true;
    textArea.disabled = true;
    try {
      await request(`/api/books/${book.id}/scanned-text/${chosenSection}`, { method: 'PUT', body: { text } });
      if (currentSession !== session) return;
      finish({ message: `Texto ${SECTION_NAMES[chosenSection]} guardado para «${book.title}».`, kind: 'success' });
    } catch (error) {
      if (currentSession !== session) return;
      setBusy(saveButton, false);
      cancelReviewButton.disabled = false;
      textArea.disabled = false;
      if (error instanceof ApiError) {
        if (error.status === 401) return;
        if (error.status === 404) return finish({ message: TEXTS.bookMissing, kind: 'error' });
        if (error.status === 400 && error.fields?.text) {
          setFieldError(textArea, textError, error.fields.text);
          textArea.focus();
          return;
        }
      }
      showMessage(messages, TEXTS.saveFailed); // the reviewed text stays on screen
    }
  }

  reviewForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (saveButton.disabled) return;
    clearFieldError(textArea, textError);
    clearMessage(messages);

    if (textArea.value.trim() === '') {
      setFieldError(textArea, textError, TEXTS.emptyText);
      textArea.focus();
      return;
    }
    if (Array.from(textArea.value).length > MAX_TEXT_LENGTH) {
      setFieldError(textArea, textError, `El texto no puede superar ${MAX_TEXT_LENGTH} caracteres.`);
      textArea.focus();
      return;
    }

    if (existing[chosenSection]) {
      // Replacing a text asks first (HU-008 CA-004). The initial focus is on "Cancelar".
      const name = SECTION_NAMES[chosenSection];
      dialogTitle.textContent = `¿Reemplazar el texto ${name}?`;
      dialogText.textContent = `Este libro ya tiene texto ${name}. Si continúa, se reemplazará por el texto revisado.`;
      dialog.showModal();
      dialogCancel.focus();
      return;
    }
    saveText();
  });

  dialogCancel.addEventListener('click', () => dialog.close());
  dialogConfirm.addEventListener('click', () => {
    dialog.close();
    saveText();
  });
  // Escape closes the dialog by itself, sends nothing and keeps the current text.
  dialog.addEventListener('close', () => {
    if (!reviewForm.hidden && !saveButton.getAttribute('aria-busy')) textArea.focus();
  });

  // --- Opening ---
  async function open(selectedBook) {
    resetState();
    book = { id: selectedBook.id, title: selectedBook.title };
    heading.textContent = `Digitalizar «${book.title}»`;
    showSection('digitalizar');
    heading.focus();
    setControlsDisabled(true);
    showMessage(messages, TEXTS.loading, 'success');

    const currentSession = session;
    controller = new AbortController();
    try {
      const details = await request(`/api/books/${book.id}/details`, { signal: controller.signal });
      if (currentSession !== session) return;
      book.title = details.title;
      heading.textContent = `Digitalizar «${details.title}»`;
      existing = { index: details.indexText ?? null, cover: details.coverText ?? null };
      clearMessage(messages);
      setControlsDisabled(false);
    } catch (error) {
      if (currentSession !== session) return;
      if (error instanceof ApiError && (error.code === 'ABORTED' || error.status === 401)) return;
      if (error instanceof ApiError && error.status === 404) return finish({ message: TEXTS.bookMissing, kind: 'error' });
      showMessage(messages, TEXTS.loadFailed);
    } finally {
      if (currentSession === session) controller = null;
    }
  }

  return { open };
}
