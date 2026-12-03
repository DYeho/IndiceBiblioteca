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

export function registerCategoryManagementRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.post !== 'function' ||
    typeof router.put !== 'function' ||
    typeof router.delete !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.create !== 'function' ||
    typeof controller.rename !== 'function' ||
    typeof controller.remove !== 'function'
  ) {
    throw new TypeError('A router, admin guard and category management controller are required.');
  }

  router.post('/', requireAdmin, controller.create);
  router.put('/:id', requireAdmin, controller.rename);
  router.delete('/:id', requireAdmin, controller.remove);
  return router;
}

export function registerBookCategoryRoutes(router, { requireAdmin, controller }) {
  if (
    !router ||
    typeof router.put !== 'function' ||
    typeof requireAdmin !== 'function' ||
    !controller ||
    typeof controller.assignBookCategories !== 'function'
  ) {
    throw new TypeError('A router, admin guard and book category controller are required.');
  }

  router.put('/books/:id/categories', requireAdmin, controller.assignBookCategories);
  return router;
}
