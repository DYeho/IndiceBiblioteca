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

  return {
    list() {
      return listStatement.all();
    },

    findById(id) {
      return getStatement.get(id) ?? null;
    },
  };
}
