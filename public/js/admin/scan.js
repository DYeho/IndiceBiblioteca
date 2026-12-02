import { request, ApiError } from '../shared/api.js';
import { clearFieldError, clearMessage, createElement, setBusy, setFieldError, showMessage } from '../shared/utils.js';

const MAX_PHOTOS = 5;
const MAX_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// "del índice" / "de la portada": the same phrase serves the dialog and the success message.
const SECTION_LABELS = { index: 'del índice', cover: 'de la portada' };

const NOT_FOUND_TEXT = 'El libro no existe.';
const LOAD_ERROR_TEXT = 'No se pudo cargar el libro. Inténtelo de nuevo.';
const CHOOSE_SECTION_TEXT = 'Elija qué desea digitalizar: índice o portada.';
const NO_PHOTOS_TEXT = 'Seleccione al menos una fotografía.';
const TOO_MANY_PHOTOS_TEXT = `Seleccione como máximo ${MAX_PHOTOS} fotografías.`;
const PHOTO_TOO_BIG_TEXT = 'Cada fotografía debe pesar como máximo 5 MB.';
const PHOTO_TYPE_TEXT = 'Solo se admiten imágenes JPEG, PNG o WebP.';
const EXTRACTING_TEXT = 'Extrayendo texto… Esto puede tardar unos segundos.';
const OCR_ERROR_TEXT = 'No se pudo obtener el texto de las fotografías. Intente de nuevo con otras fotografías.';
const RATE_LIMIT_TEXT = 'Demasiados intentos de digitalización. Espere unos minutos e inténtelo de nuevo.';
const TRUNCATED_TEXT = 'El texto superó los 20000 caracteres y se recortó. Revise el final.';
const EMPTY_TEXT = 'El texto no puede estar vacío.';
const SAVE_ERROR_TEXT = 'No se pudo guardar el texto. Inténtelo de nuevo.';

// Which sections of the book already have text, to decide whether to ask before replacing (CA-004).
// TODO(HU-007): GET /api/books/:id/details does not exist yet. When it does, replace the body with
//   const details = await request(`/api/books/${bookId}/details`);
//   return { index: Boolean(details.indexText), cover: Boolean(details.coverText) };
// Until then no section is reported as having text, so the replace dialog does not open.
async function loadExistingTexts(bookId) { // eslint-disable-line no-unused-vars
  return { index: false, cover: false };
}
// HU-008: section "Digitalizar libro" (SPEC-003 §7.7).
export function initializeBookScan({ showSection, messages, repeatSearch, focusScanButton }) {
  const chooseForm = document.getElementById('scan-form');
  if (!chooseForm) return { open() {} };

  const heading = document.getElementById('titulo-digitalizar');
  const scanMessages = document.getElementById('scan-messages');
  const state = document.getElementById('scan-state');
  const radios = chooseForm.elements.namedItem('scan-section');
  const sectionError = document.getElementById('scan-section-error');
  const photoInput = document.getElementById('scan-photos');
  const photosError = document.getElementById('scan-photos-error');
  const photoList = document.getElementById('scan-photo-list');
  const extractButton = document.getElementById('scan-extract');
  const cancelButton = document.getElementById('scan-cancel');

  const reviewForm = document.getElementById('scan-review');
  const notice = document.getElementById('scan-notice');
  const textArea = document.getElementById('scan-text');
  const textError = document.getElementById('scan-text-error');
  const saveButton = document.getElementById('scan-save');
  const cancelReviewButton = document.getElementById('scan-cancel-review');

  const replaceDialog = document.getElementById('replace-dialog');
  const replaceTitle = document.getElementById('replace-dialog-title');
  const replaceText = document.getElementById('replace-dialog-text');
  const replaceCancel = document.getElementById('replace-cancel');
  const replaceConfirm = document.getElementById('replace-confirm');

  let book = null; // { id, title } of the card that opened the section
  let photos = []; // File[], in the order the person selected them (D-45)
  let chosenSection = null; // 'index' | 'cover', fixed when the extraction starts
  let existing = { index: false, cover: false };
  let step = 'choose'; // 'loading' | 'choose' | 'extracting' | 'review' | 'saving'
  let controller = null; // AbortController of the extraction in progress
  let sessionToken = 0; // a response from a closed session never touches the screen

  // --- Screen helpers -------------------------------------------------------------------------

  function setState(text) {
    state.hidden = text === null;
    state.textContent = text ?? '';
  }

  function clearErrors() {
    clearMessage(scanMessages);
    sectionError.textContent = '';
    sectionError.hidden = true;
    clearFieldError(photoInput, photosError);
    clearFieldError(textArea, textError);
  }

  // Step 1 stays visible while extracting, with everything disabled except «Cancelar».
  function setChooseDisabled(disabled) {
    for (const control of chooseForm.querySelectorAll('input, button')) {
      if (control !== cancelButton) control.disabled = disabled;
    }
    setBusy(extractButton, disabled);
  }

  function setReviewDisabled(disabled) {
    textArea.disabled = disabled;
    saveButton.disabled = disabled;
    cancelReviewButton.disabled = disabled;
    setBusy(saveButton, disabled);
  }

  function resetView() {
    clearErrors();
    clearMessage(notice);
    chooseForm.reset();
    reviewForm.reset();
    textArea.value = '';
    photoList.replaceChildren();
    setChooseDisabled(false);
    setReviewDisabled(false);
    chooseForm.hidden = true;
    reviewForm.hidden = true;
    setState(null);
  }

  // Ends the current session: cancels the request in flight and discards photos and text.
  function closeSession() {
    sessionToken += 1;
    controller?.abort();
    controller = null;
    book = null;
    photos = [];
    chosenSection = null;
    existing = { index: false, cover: false };
    step = 'choose';
    if (replaceDialog.open) replaceDialog.close();
    resetView();
  }

  // Cancel: nothing is saved and the book keeps all its data (no need to repeat the search).
  function cancel() {
    const bookId = book?.id;
    closeSession();
    showSection('buscar');
    if (bookId !== undefined) focusScanButton(bookId);
  }

  // After saving or when the book no longer exists: back to «Buscar libros», repeat the search and announce (D-25, D-44).
  function backToSearch(text, kind) {
    closeSession();
    showSection('buscar');
    showMessage(messages, text, kind);
    repeatSearch();
    messages.focus();
  }
    // --- Photo list (D-45) ------------------------------------------------------------------------

  function renderPhotoList() {
    photoList.replaceChildren(...photos.map((file, index) => {
      const item = createElement('li', { className: 'photo-item' });
      const remove = createElement('button', {
        className: 'btn btn-secondary',
        text: 'Quitar',
        attributes: { type: 'button', 'aria-label': `Quitar ${file.name}` },
      });
      remove.addEventListener('click', () => removePhoto(index));
      item.append(createElement('span', { className: 'photo-name', text: file.name }), remove);
      return item;
    }));
  }

  function removePhoto(index) {
    if (step !== 'choose') return;
    photos.splice(index, 1);
    clearFieldError(photoInput, photosError);
    renderPhotoList();
    // The focus goes to the next «Quitar» (or the previous one), or to the selector if the list is empty.
    const buttons = photoList.querySelectorAll('button');
    (buttons[Math.min(index, buttons.length - 1)] ?? photoInput).focus();
  }

  // Each selection is appended to the end of the list. The selector is emptied so the same file can be chosen again.
  photoInput.addEventListener('change', () => {
    if (step !== 'choose') return;
    photos.push(...photoInput.files);
    photoInput.value = '';
    clearFieldError(photoInput, photosError);
    renderPhotoList();
  });

  for (const radio of radios) {
    radio.addEventListener('change', () => {
      sectionError.textContent = '';
      sectionError.hidden = true;
    });
  }

  // Visible validation is only a first barrier: the backend repeats it (SPEC-003 §6.1).
  function validatePhotos() {
    if (photos.length === 0) return NO_PHOTOS_TEXT;
    if (photos.length > MAX_PHOTOS) return TOO_MANY_PHOTOS_TEXT;
    if (photos.some((file) => file.size > MAX_PHOTO_BYTES)) return PHOTO_TOO_BIG_TEXT;
    if (photos.some((file) => !ALLOWED_TYPES.includes(file.type))) return PHOTO_TYPE_TEXT;
    return null;
  }
    // --- Step 1 → 2 → 3: choose, extract, review ---------------------------------------------------------

  function showChooseStep() {
    step = 'choose';
    setState(null);
    setChooseDisabled(false);
    reviewForm.hidden = true;
    chooseForm.hidden = false;
  }

  function showReviewStep(text, truncated) {
    step = 'review';
    setState(null);
    chooseForm.hidden = true;
    reviewForm.hidden = false;
    setReviewDisabled(false);
    clearFieldError(textArea, textError);
    if (truncated) showMessage(notice, TRUNCATED_TEXT, 'warning');
    else clearMessage(notice);
    textArea.value = text;
    textArea.setSelectionRange(0, 0); // read from the top, not from the end
    textArea.focus();
    textArea.scrollTop = 0;
  }

  chooseForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    if (step !== 'choose') return;
    clearErrors();

    const section = radios.value; // '' while none is chosen
    let firstInvalid = null;
    if (!section) {
      sectionError.textContent = CHOOSE_SECTION_TEXT;
      sectionError.hidden = false;
      firstInvalid = radios[0];
    }
    const photosProblem = validatePhotos();
    if (photosProblem) {
      setFieldError(photoInput, photosError, photosProblem);
      firstInvalid ??= photoInput;
    }
    if (firstInvalid) {
      firstInvalid.focus();
      return; // nothing is sent
    }

    const formData = new FormData();
    for (const file of photos) formData.append('photos', file, file.name);

    const token = sessionToken;
    const bookId = book.id;
    controller = new AbortController();
    step = 'extracting';
    setChooseDisabled(true);
    setState(EXTRACTING_TEXT);

    try {
      const { data, meta } = await request(`/api/books/${bookId}/ocr`, {
        method: 'POST',
        body: formData,
        signal: controller.signal,
        includeMeta: true,
      });
      if (token !== sessionToken) return; // cancelled while waiting
      chosenSection = section;
      showReviewStep(data?.text ?? '', meta.truncated === true);
    } catch (error) {
      if (token !== sessionToken) return;
      if (error instanceof ApiError && error.status === 401) return; // api.js redirects to /login.html
      if (error instanceof ApiError && error.status === 404) {
        backToSearch(NOT_FOUND_TEXT, 'error');
        return;
      }
      // Any other error returns to step 1, keeping the list so photos can be removed or added.
      showChooseStep();
      if (error instanceof ApiError && error.status === 400) {
        setFieldError(photoInput, photosError, error.fields?.photos ?? error.message);
        photoInput.focus();
      } else if (error instanceof ApiError && error.status === 429) {
        showMessage(scanMessages, RATE_LIMIT_TEXT);
        extractButton.focus();
      } else {
        showMessage(scanMessages, OCR_ERROR_TEXT); // 422, 500, network failure…
        extractButton.focus();
      }
    } finally {
      if (token === sessionToken) controller = null;
    }
  });
    // --- Step 3: save (with the replace dialog) ---------------------------------------------------------

  async function save() {
    const token = sessionToken;
    const { id, title } = book;
    const section = chosenSection;
    step = 'saving';
    setReviewDisabled(true);

    try {
      await request(`/api/books/${id}/scanned-text/${section}`, { method: 'PUT', body: { text: textArea.value } });
      if (token !== sessionToken) return;
      backToSearch(`Texto ${SECTION_LABELS[section]} guardado para «${title}».`, 'success');
    } catch (error) {
      if (token !== sessionToken) return;
      step = 'review';
      setReviewDisabled(false);
      if (error instanceof ApiError && error.status === 401) return;
      if (error instanceof ApiError && error.status === 404) {
        backToSearch(NOT_FOUND_TEXT, 'error');
        return;
      }
      // The reviewed text stays on screen in every error case.
      if (error instanceof ApiError && error.status === 400) {
        setFieldError(textArea, textError, error.fields?.text ?? error.message);
      } else {
        showMessage(scanMessages, SAVE_ERROR_TEXT);
      }
      textArea.focus();
    }
  }

  function openReplaceDialog() {
    const label = SECTION_LABELS[chosenSection];
    replaceTitle.textContent = `¿Reemplazar el texto ${label}?`;
    replaceText.textContent = `Este libro ya tiene texto ${label}. Si continúa, se reemplazará por el texto revisado.`;
    replaceDialog.showModal();
    replaceCancel.focus(); // initial focus is «Cancelar»
  }

  reviewForm.addEventListener('submit', (event) => {
    event.preventDefault();
    if (step !== 'review') return;
    clearErrors();
    if (textArea.value.trim() === '') {
      setFieldError(textArea, textError, EMPTY_TEXT);
      textArea.focus();
      return; // nothing is sent
    }
    if (existing[chosenSection]) openReplaceDialog();
    else save();
  });

  // Cancel or Escape: nothing is sent and the current text of the book is kept.
  replaceCancel.addEventListener('click', () => {
    replaceDialog.close();
    saveButton.focus();
  });
  replaceDialog.addEventListener('cancel', () => saveButton.focus());
  replaceConfirm.addEventListener('click', () => {
    replaceDialog.close();
    save();
  });

  cancelButton.addEventListener('click', cancel);
  cancelReviewButton.addEventListener('click', cancel);

  // --- Opening the section ------------------------------------------------------------------------

  async function open(bookToScan) {
    closeSession();
    const token = sessionToken;
    book = { id: bookToScan.id, title: bookToScan.title };
    step = 'loading';
    clearMessage(messages);
    heading.textContent = `Digitalizar «${book.title}»`;
    setState('Cargando…');
    showSection('digitalizar');
    heading.focus();

    try {
      existing = await loadExistingTexts(book.id);
    } catch (error) {
      if (token !== sessionToken) return;
      if (error instanceof ApiError && error.status === 401) return;
      backToSearch(error instanceof ApiError && error.status === 404 ? NOT_FOUND_TEXT : LOAD_ERROR_TEXT, 'error');
      return;
    }
    if (token !== sessionToken) return;
    showChooseStep();
  }

  return { open, close: closeSession };
}