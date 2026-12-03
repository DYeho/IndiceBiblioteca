/**
 * Categories (HU-009, SPEC-003 §5.3). Only SQL: no HTTP and no validation.
 * Read operations used by the public filter (SPEC-003 §6.4 and §6.8).
 */
export function createCategoriesRepository(database) {
  // RN-C08: every category, also those without books, by normalized name and then id.
  const listStatement = database.prepare(`
    SELECT id, name
    FROM categories
    ORDER BY name_normalized, id
  `);
  const getStatement = database.prepare('SELECT id, name FROM categories WHERE id = ?');
  const findByNormalizedNameStatement = database.prepare(
    'SELECT id, name FROM categories WHERE name_normalized = ?',
  );
  const insertStatement = database.prepare(
    'INSERT INTO categories (name, name_normalized) VALUES (?, ?)',
  );
  const renameStatement = database.prepare(
    'UPDATE categories SET name = ?, name_normalized = ? WHERE id = ?',
  );
  const deleteStatement = database.prepare('DELETE FROM categories WHERE id = ?');
  const getBookStatement = database.prepare('SELECT 1 FROM books WHERE id = ?');
  const getCategoryStatement = database.prepare('SELECT 1 FROM categories WHERE id = ?');
  const deleteBookCategoriesStatement = database.prepare('DELETE FROM book_categories WHERE book_id = ?');
  const insertBookCategoryStatement = database.prepare(
    'INSERT INTO book_categories (book_id, category_id) VALUES (?, ?)',
  );
  const listForBookStatement = database.prepare(`
    SELECT c.id, c.name
    FROM book_categories bc JOIN categories c ON c.id = bc.category_id
    WHERE bc.book_id = ?
    ORDER BY c.name_normalized, c.id
  `);
  const replaceBookCategories = database.transaction((bookId, categoryIds) => {
    if (!getBookStatement.get(bookId)) return { bookExists: false, missingCategoryIds: [] };

    const missingCategoryIds = categoryIds.filter((id) => !getCategoryStatement.get(id));
    if (missingCategoryIds.length > 0) return { bookExists: true, missingCategoryIds };

    deleteBookCategoriesStatement.run(bookId);
    for (const categoryId of categoryIds) {
      insertBookCategoryStatement.run(bookId, categoryId);
    }
    return { bookExists: true, missingCategoryIds: [] };
  });

  return {
    list() {
      return listStatement.all();
    },

    findById(id) {
      return getStatement.get(id) ?? null;
    },

    findByNormalizedName(nameNormalized) {
      return findByNormalizedNameStatement.get(nameNormalized) ?? null;
    },

    create(name, nameNormalized) {
      const result = insertStatement.run(name, nameNormalized);
      return getStatement.get(result.lastInsertRowid);
    },

    rename(id, name, nameNormalized) {
      renameStatement.run(name, nameNormalized, id);
      return getStatement.get(id) ?? null;
    },

    deleteById(id) {
      return deleteStatement.run(id).changes > 0;
    },

    listForBook(bookId) {
      return listForBookStatement.all(bookId);
    },

    replaceBookCategories,
  };
}
