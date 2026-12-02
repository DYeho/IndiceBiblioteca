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
