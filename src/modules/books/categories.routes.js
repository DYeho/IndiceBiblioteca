// HU-009: public category routes (SPEC-003 §6.4 and §6.8, D-33). No session is required:
// students and administrators see the same list and the same filter.
export function registerCategoryReadRoutes(router, { controller }) {
  if (
    !router ||
    typeof router.get !== 'function' ||
    !controller ||
    typeof controller.list !== 'function' ||
    typeof controller.listBooks !== 'function'
  ) {
    throw new TypeError('A router and a categories controller are required.');
  }

  router.get('/', controller.list);
  router.get('/:id/books', controller.listBooks);
  return router;
}

// HU-009: category management (SPEC-003 §6.5 to §6.7, RN-C01). Administración only.
// `DELETE /api/categories` without an identifier is not registered: it falls into the JSON 404.
export function registerCategoryWriteRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.post !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.create !== 'function' ||
    typeof controller.rename !== 'function' ||
    typeof controller.remove !== 'function'
  ) {
    throw new TypeError('A router, an admin guard and a categories controller are required.');
  }

  router.post('/', requireAdmin, controller.create);
  router.put('/:id', requireAdmin, controller.rename);
  router.delete('/:id', requireAdmin, controller.remove);
  return router;
}

// HU-009: PUT /api/books/:id/categories (SPEC-003 §6.9). Administración only.
export function registerBookCategoriesRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.put !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.assignToBook !== 'function'
  ) {
    throw new TypeError('A router, an admin guard and a categories controller are required.');
  }

  router.put('/:id/categories', requireAdmin, controller.assignToBook);
  return router;
}
