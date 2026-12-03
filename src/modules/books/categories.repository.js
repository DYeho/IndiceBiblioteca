/**
 * Categories (HU-009, SPEC-003 §5.3). Only SQL: no HTTP and no validation.
 * The service validates and normalizes; the UNIQUE and foreign key constraints are the second barrier.
 */
export function createCategoriesRepository(database) {
  // RN-C08: every category, also those without books, by normalized name and then id.
  const listStatement = database.prepare(`
    SELECT id, name
    FROM categories
    ORDER BY name_normalized, id
  `);
  const getStatement = database.prepare('SELECT id, name FROM categories WHERE id = ?');
  const findByNormalizedStatement = database.prepare(`
    SELECT id, name FROM categories
    WHERE name_normalized = @nameNormalized AND (@excludedId IS NULL OR id <> @excludedId)
  `);
  const insertStatement = database.prepare('INSERT INTO categories (name, name_normalized) VALUES (?, ?)');
  const renameStatement = database.prepare('UPDATE categories SET name = ?, name_normalized = ? WHERE id = ?');
  // RN-C05 / D-34: one statement; the links with the books go by ON DELETE CASCADE.
  const deleteStatement = database.prepare('DELETE FROM categories WHERE id = ?');

  // D-36: the categories of a book are replaced as a whole, in one transaction.
  const deleteBookLinksStatement = database.prepare('DELETE FROM book_categories WHERE book_id = ?');
  const insertBookLinkStatement = database.prepare('INSERT INTO book_categories (book_id, category_id) VALUES (?, ?)');
  const getBookCategoriesStatement = database.prepare(`
    SELECT c.id, c.name
    FROM book_categories bc JOIN categories c ON c.id = bc.category_id
    WHERE bc.book_id = ?
    ORDER BY c.name_normalized, c.id
  `);
  const replaceBookCategories = database.transaction((bookId, categoryIds) => {
    deleteBookLinksStatement.run(bookId);
    for (const categoryId of categoryIds) insertBookLinkStatement.run(bookId, categoryId);
  });

  return {
    list() {
      return listStatement.all();
    },

    findById(id) {
      return getStatement.get(id) ?? null;
    },

    /** RN-C04: another category with the same normalized name, ignoring `excludedId` when renaming. */
    findByNormalizedName(nameNormalized, excludedId = null) {
      return findByNormalizedStatement.get({ nameNormalized, excludedId }) ?? null;
    },

    insert({ name, nameNormalized }) {
      const { lastInsertRowid } = insertStatement.run(name, nameNormalized);
      return getStatement.get(lastInsertRowid);
    },

    /** @returns {object|null} the renamed category, or null if it no longer exists */
    rename(id, { name, nameNormalized }) {
      if (renameStatement.run(name, nameNormalized, id).changes === 0) return null;
      return getStatement.get(id) ?? null;
    },

    /** @returns {boolean} true if a row was deleted */
    deleteById(id) {
      return deleteStatement.run(id).changes > 0;
    },

    /** Replaces the categories of a book (ids already validated and without repeats). Does not touch `books`. */
    replaceBookCategories(bookId, categoryIds) {
      replaceBookCategories(bookId, categoryIds);
      return getBookCategoriesStatement.all(bookId);
    },
  };
}
