import { conflict, notFound, validationError } from '../../utils/errors.js';

/**
 * Categories (HU-009, SPEC-003 §4.3 and §6.4 to §6.9): the public list and filter, the management of
 * categories by the Administración (create, rename, delete) and the assignment of categories to a book.
 */
export const CATEGORY_NOT_FOUND_MESSAGE = 'La categoría no existe.';
export const MAX_CATEGORY_NAME_LENGTH = 50; // RN-C03
export const MAX_CATEGORIES_PER_BOOK = 10; // RN-C02, D-35

const BOOK_NOT_FOUND_MESSAGE = 'El libro no existe.';
const DUPLICATE_MESSAGE = 'Esa categoría ya existe.';
const NAME_MESSAGES = {
  required: 'El nombre de la categoría es obligatorio.',
  notText: 'El nombre de la categoría debe ser texto.',
  tooLong: `El nombre de la categoría no puede superar ${MAX_CATEGORY_NAME_LENGTH} caracteres.`,
};
const CATEGORY_IDS_MESSAGES = {
  notList: 'Las categorías deben enviarse como una lista.',
  invalid: 'Las categorías seleccionadas no son válidas.',
  tooMany: `Un libro puede tener como máximo ${MAX_CATEGORIES_PER_BOOK} categorías.`,
  missing: 'Alguna de las categorías seleccionadas ya no existe.',
};

// RN-C09 / RN-T10: an identifier that is not a positive integer is treated as a missing category (404).
export function parseCategoryId(rawId) {
  const value = typeof rawId === 'number' ? String(rawId) : rawId;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

function bodyOf(input) {
  return input && typeof input === 'object' && !Array.isArray(input) ? input : {};
}

/** RN-C03: required text, trimmed, 1 to 50 characters and a non-empty normalized text. */
function validateName(input, normalizeText) {
  const { name } = bodyOf(input);
  let message = null;
  let trimmed = '';
  let nameNormalized = '';

  if (name === undefined || name === null) {
    message = NAME_MESSAGES.required;
  } else if (typeof name !== 'string') {
    message = NAME_MESSAGES.notText;
  } else {
    trimmed = name.trim();
    nameNormalized = trimmed ? normalizeText(trimmed) : '';
    if (!trimmed || !nameNormalized) {
      message = NAME_MESSAGES.required;
    } else if (Array.from(trimmed).length > MAX_CATEGORY_NAME_LENGTH) {
      message = NAME_MESSAGES.tooLong;
    }
  }

  if (message) throw validationError('Los datos de la categoría no son válidos.', { name: message });
  return { name: trimmed, nameNormalized };
}

/** §6.9: a list of positive JSON integers; repeats are ignored (D-36) and at most 10 remain (D-35). */
function validateCategoryIds(input) {
  const { categoryIds } = bodyOf(input);
  let message = null;
  let ids = [];

  if (!Array.isArray(categoryIds)) {
    message = CATEGORY_IDS_MESSAGES.notList;
  } else if (!categoryIds.every((id) => Number.isSafeInteger(id) && id > 0)) {
    message = CATEGORY_IDS_MESSAGES.invalid;
  } else {
    ids = [...new Set(categoryIds)];
    if (ids.length > MAX_CATEGORIES_PER_BOOK) message = CATEGORY_IDS_MESSAGES.tooMany;
  }

  if (message) throw validationError('Las categorías del libro no son válidas.', { categoryIds: message });
  return ids;
}

const missingCategories = () =>
  validationError('Las categorías del libro no son válidas.', { categoryIds: CATEGORY_IDS_MESSAGES.missing });

export function createCategoriesService({ categoriesRepository, booksRepository, normalizeText }) {
  if (!categoriesRepository || !booksRepository || typeof normalizeText !== 'function') {
    throw new TypeError('The categories and books repositories and normalizeText are required.');
  }

  function requireCategoryId(rawId) {
    const id = parseCategoryId(rawId);
    if (id === null || categoriesRepository.findById(id) === null) throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
    return id;
  }

  // RN-C04: checked here and by the UNIQUE constraint, which also catches two simultaneous requests.
  function saveName(values, excludedId, write) {
    if (categoriesRepository.findByNormalizedName(values.nameNormalized, excludedId) !== null) {
      throw conflict(DUPLICATE_MESSAGE);
    }
    try {
      return write();
    } catch (error) {
      if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE') throw conflict(DUPLICATE_MESSAGE);
      throw error;
    }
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

    /** §6.5: validation → duplicate. */
    createCategory(input) {
      const values = validateName(input, normalizeText);
      return saveName(values, null, () => categoriesRepository.insert(values));
    },

    /** §6.6 / D-21: existence → validation → duplicate. Renaming to its own name (any case or accent) is valid. */
    renameCategory(rawId, input) {
      const id = requireCategoryId(rawId);
      const values = validateName(input, normalizeText);
      const category = saveName(values, id, () => categoriesRepository.rename(id, values));
      if (category === null) throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
      return category;
    },

    /** §6.7 / RN-C05: the books are not deleted nor modified. */
    deleteCategory(rawId) {
      const id = parseCategoryId(rawId);
      if (id === null || !categoriesRepository.deleteById(id)) throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
    },

    /** §6.9 / D-21: book existence → validation → categories existence. Does not touch books.updated_at (D-34). */
    assignBookCategories(rawBookId, input) {
      const bookId = parseCategoryId(rawBookId);
      if (bookId === null || booksRepository.findById(bookId) === null) throw notFound(BOOK_NOT_FOUND_MESSAGE);
      const ids = validateCategoryIds(input);
      if (ids.some((id) => categoriesRepository.findById(id) === null)) throw missingCategories();
      try {
        return categoriesRepository.replaceBookCategories(bookId, ids);
      } catch (error) {
        // A book or category deleted between the check and the insert: the transaction was rolled back.
        if (error?.code === 'SQLITE_CONSTRAINT_FOREIGNKEY') {
          if (booksRepository.findById(bookId) === null) throw notFound(BOOK_NOT_FOUND_MESSAGE);
          throw missingCategories();
        }
        throw error;
      }
    },
  };
}
