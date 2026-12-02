import { notFound } from '../../utils/errors.js';

/**
 * Categories (HU-009, SPEC-003 §4.3). Public read operations of the category filter:
 * the list of categories (§6.4) and the books of one category (§6.8).
 */
export const CATEGORY_NOT_FOUND_MESSAGE = 'La categoría no existe.';

// RN-C09 / RN-T10: an identifier that is not a positive integer is treated as a missing category (404).
export function parseCategoryId(rawId) {
  const value = typeof rawId === 'number' ? String(rawId) : rawId;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function createCategoriesService({ categoriesRepository, booksRepository }) {
  if (!categoriesRepository || !booksRepository) {
    throw new TypeError('The categories and books repositories are required.');
  }

  return {
    /** RN-C08: every category, also those without books. */
    listCategories() {
      return categoriesRepository.list();
    },

    /** RN-C07 / RN-C11: the books of one category and the category itself. */
    listBooksByCategory(rawId) {
      const id = parseCategoryId(rawId);
      const category = id === null ? null : categoriesRepository.findById(id);
      if (category === null) throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
      return { category, books: booksRepository.listByCategory(id) };
    },
  };
}
