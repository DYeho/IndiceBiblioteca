/** Categories (HU-009). Turns service results into the category API responses. */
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

    create(req, res, next) {
      try {
        res.status(201).json({ data: service.createCategory(req.body) });
      } catch (error) {
        next(error);
      }
    },

    rename(req, res, next) {
      try {
        res.json({ data: service.renameCategory(req.params.id, req.body) });
      } catch (error) {
        next(error);
      }
    },

    remove(req, res, next) {
      try {
        service.deleteCategory(req.params.id);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },

    assignBookCategories(req, res, next) {
      try {
        const categories = service.assignBookCategories(req.params.id, req.body);
        res.json({ data: categories });
      } catch (error) {
        next(error);
      }
    },
  };
}
