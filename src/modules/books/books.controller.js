export function createBooksController({ service }) {
  if (!service || typeof service.registerBook !== 'function') {
    throw new TypeError('A books registration service is required.');
  }

  return {
    async register(req, res, next) {
      try {
        const book = await service.registerBook(req.body);
        res.status(201).json({ data: book });
      } catch (error) {
        next(error);
      }
    },

    /** GET /api/books/:id/details (público, HU-007) */
    getDetails(req, res, next) {
      try {
        res.json({ data: service.getBookDetails(req.params.id) });
      } catch (error) {
        next(error);
      }
    },

    /** GET /api/categories (público, HU-010) */
    listCategories(req, res, next) {
      try {
        res.json({ data: service.listCategories() });
      } catch (error) {
        next(error);
      }
    },

    /** POST /api/categories (solo Administración, HU-010) */
    createCategory(req, res, next) {
      try {
        const category = service.registerCategory(req.body);
        res.status(201).json({ data: category });
      } catch (error) {
        next(error);
      }
    },

    getById(req, res, next) {
      try {
        const book = service.getBookById(req.params.id);
        res.json({ data: book });
      } catch (error) {
        next(error);
      }
    },

    edit(req, res, next) {
      try {
        const book = service.editBook(req.params.id, req.body);
        res.json({ data: book });
      } catch (error) {
        next(error);
      }
    },

    /** DELETE /api/books/:id (solo Administración, HU-005): 204 sin cuerpo o 404 */
    remove(req, res, next) {
      try {
        service.deleteBook(req.params.id);
        res.status(204).end();
      } catch (error) {
        next(error);
      }
    },

    /** POST /api/books/:id/ocr, step 1 (HU-008): the book must exist before the photos are read (404). */
    requireBook(req, res, next) {
      try {
        service.getBookById(req.params.id);
        next();
      } catch (error) {
        next(error);
      }
    },

    /** POST /api/books/:id/ocr, step 2 (HU-008): text of the photos left in `req.photos` by the upload. */
    async extractText(req, res, next) {
      try {
        const { text, photos, truncated } = await service.extractScannedText(req.photos);
        res.json({ data: { text }, meta: { photos, truncated } });
      } catch (error) {
        next(error);
      }
    },

    /** PUT /api/books/:id/scanned-text/:section (solo Administración, HU-008) */
    saveScannedText(req, res, next) {
      try {
        const texts = service.saveScannedText(req.params.id, req.params.section, req.body);
        res.json({ data: texts });
      } catch (error) {
        next(error);
      }
    },

    /** GET /api/shelf-assignments?status= (solo Administración, HU-003) */
    listShelfAssignments(req, res, next) {
      try {
        const { books, total } = service.listShelfAssignments(req.query.status);
        res.json({ data: books, meta: { total } });
      } catch (error) {
        next(error);
      }
    },

    /** PUT /api/books/:id/shelf (solo Administración, HU-003) */
    assignShelf(req, res, next) {
      try {
        const book = service.assignShelf(req.params.id, req.body);
        res.json({ data: book });
      } catch (error) {
        next(error);
      }
    },

    /** GET /api/books?q= (público, HU-006) */
    search(req, res, next) {
      try {
        const { books, total } = service.searchBooks(req.query.q);
        res.json({ data: books, meta: { total } });
      } catch (error) {
        next(error);
      }
    },

    searchAdmin(req, res, next) {
      try {
        const { books, total, page, pageSize, totalPages } = service.searchAdminBooks(req.query);
        res.json({ data: books, meta: { total, page, pageSize, totalPages } });
      } catch (error) {
        next(error);
      }
    },
  };
}
