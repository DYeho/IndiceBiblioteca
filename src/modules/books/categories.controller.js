/** Categories (HU-009). Turns the service results into the responses of SPEC-003 §6.4 and §6.8. */
export function createCategoriesController({ service }) {
  return {
    /** GET /api/categories (public) */
    list(req, res, next) {
      try {
        const categories = service.listCategories();
        res.json({ data: categories, meta: { total: categories.length } });
      } catch (error) {
        next(error);
      }
    },

    /** GET /api/categories/:id/books (public) */
    listBooks(req, res, next) {
      try {
        const { category, books } = service.listBooksByCategory(req.params.id);
        res.json({ data: books, meta: { total: books.length, category } });
      } catch (error) {
        next(error);
      }
    },
  };
}
