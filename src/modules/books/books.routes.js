export function registerBooksRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.post !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.register !== 'function'
  ) {
    throw new TypeError('A router, admin guard and books controller are required.');
  }

  router.post('/', requireAdmin, controller.register);
  return router;
}

export function registerBookCategoryRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.get !== 'function' ||
    typeof router.post !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.listCategories !== 'function' ||
    typeof controller.createCategory !== 'function'
  ) {
    throw new TypeError('A router, admin guard and category controller are required.');
  }

  router.get('/', controller.listCategories);
  router.post('/', requireAdmin, controller.createCategory);
  return router;
}

// HU-006: búsqueda pública (RN-A11, RN-B01). Separada para no cambiar el registro de HU-002.
export function registerBookSearchRoutes(router, { controller }) {
  if (!router || typeof router.get !== 'function' || !controller || typeof controller.search !== 'function') {
    throw new TypeError('A router and a books search controller are required.');
  }

  router.get('/', controller.search);
  return router;
}

export function registerAdminBookSearchRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.get !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.searchAdmin !== 'function'
  ) {
    throw new TypeError('An admin router, guard and search controller are required.');
  }

  router.get('/', requireAdmin, controller.searchAdmin);
  return router;
}

// HU-003: asignación de estante de un libro (solo Administración).
export function registerBookShelfRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.put !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.assignShelf !== 'function'
  ) {
    throw new TypeError('A router, admin guard and a shelf assignment controller are required.');
  }

  router.put('/:id/shelf', requireAdmin, controller.assignShelf);
  return router;
}

export function registerBookEditRoutes(router, { requireAdmin, controller }) {
  router.get('/:id', requireAdmin, controller.getById);
  router.put('/:id', requireAdmin, controller.edit);
  return router;
}

// HU-005: eliminación de un libro (solo Administración). No existe ruta para eliminar varios (RN-D05).
export function registerBookDeleteRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.delete !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.remove !== 'function'
  ) {
    throw new TypeError('A router, admin guard and a delete controller are required.');
  }

  router.delete('/:id', requireAdmin, controller.remove);
  return router;
}

// HU-007: información pública del libro (sin sesión, D-32). Debe registrarse sin guardia de sesión.
export function registerBookDetailsRoutes(router, { controller }) {
  if (!router || typeof router.get !== 'function' || !controller || typeof controller.getDetails !== 'function') {
    throw new TypeError('A router and a book details controller are required.');
  }

  router.get('/:id/details', controller.getDetails);
  return router;
}

// HU-008: guardado del texto revisado de una sección (solo Administración).
export function registerBookScannedTextRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.put !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.saveScannedText !== 'function'
  ) {
    throw new TypeError('A router, admin guard and a scanned text controller are required.');
  }

  router.put('/:id/scanned-text/:section', requireAdmin, controller.saveScannedText);
  return router;
}

// HU-008: lectura del texto de las fotografías (solo Administración).
// Orden: sesión → limitador de digitalización → el libro existe → carga de fotos → lectura.
export function registerBookOcrRoutes(router, { requireAdmin, ocrLimiter, uploadPhotos, controller }) {
  if (
    !router ||
    typeof router.post !== 'function' ||
    typeof requireAdmin !== 'function' ||
    typeof ocrLimiter !== 'function' ||
    typeof uploadPhotos !== 'function' ||
    !controller ||
    typeof controller.extractText !== 'function'
  ) {
    throw new TypeError('A router, admin guard, limiter, photo upload and OCR controller are required.');
  }

  router.post('/:id/ocr', requireAdmin, ocrLimiter, controller.requireBook, uploadPhotos, controller.extractText);
  return router;
}
