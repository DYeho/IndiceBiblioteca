import { conflict, notFound, validationError } from '../../utils/errors.js';

export const CATEGORY_NOT_FOUND_MESSAGE = 'La categoría no existe.';
export const BOOK_NOT_FOUND_MESSAGE = 'El libro no existe.';

const MAX_CATEGORY_NAME_LENGTH = 50;
const MAX_CATEGORIES_PER_BOOK = 10;
const DUPLICATE_CATEGORY_MESSAGE = 'Ya existe una categoría con ese nombre.';
const CATEGORY_NAME_MESSAGES = {
  required: 'El nombre de la categoría es obligatorio.',
  notText: 'El nombre de la categoría debe ser texto.',
  tooLong: `El nombre de la categoría no puede superar ${MAX_CATEGORY_NAME_LENGTH} caracteres.`,
};

function characterCount(value) {
  return Array.from(value).length;
}

function validateCategoryName(input, normalizeText) {
  const values = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const fields = {};
  let name = '';
  let nameNormalized = '';
  const rawName = values.name;

  if (rawName === undefined || rawName === null) {
    fields.name = CATEGORY_NAME_MESSAGES.required;
  } else if (typeof rawName !== 'string') {
    fields.name = CATEGORY_NAME_MESSAGES.notText;
  } else {
    name = rawName.trim();
    if (name === '' || normalizeText(name) === '') {
      fields.name = CATEGORY_NAME_MESSAGES.required;
    } else if (characterCount(name) > MAX_CATEGORY_NAME_LENGTH) {
      fields.name = CATEGORY_NAME_MESSAGES.tooLong;
    } else {
      nameNormalized = normalizeText(name);
    }
  }

  if (Object.keys(fields).length > 0) {
    throw validationError('El nombre de la categoría no es válido.', fields);
  }
  return { name, nameNormalized };
}

function saveCategory(write) {
  try {
    return write();
  } catch (error) {
    if (error?.code === 'SQLITE_CONSTRAINT_UNIQUE') throw conflict(DUPLICATE_CATEGORY_MESSAGE);
    throw error;
  }
}

// RN-C09 / RN-T10: an identifier that is not a positive integer is treated as a missing category (404).
export function parseCategoryId(rawId) {
  const value = typeof rawId === 'number' ? String(rawId) : rawId;
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) ? id : null;
}

export function createCategoriesService({ categoriesRepository, booksRepository, normalizeText }) {
  if (
    !categoriesRepository ||
    !booksRepository ||
    typeof normalizeText !== 'function'
  ) {
    throw new TypeError('The categories and books repositories and text normalizer are required.');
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

    createCategory(input) {
      const { name, nameNormalized } = validateCategoryName(input, normalizeText);
      if (categoriesRepository.findByNormalizedName(nameNormalized)) {
        throw conflict(DUPLICATE_CATEGORY_MESSAGE);
      }
      return saveCategory(() => categoriesRepository.create(name, nameNormalized));
    },

    renameCategory(rawId, input) {
      const id = parseCategoryId(rawId);
      if (id === null || categoriesRepository.findById(id) === null) {
        throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
      }
      const { name, nameNormalized } = validateCategoryName(input, normalizeText);
      const duplicate = categoriesRepository.findByNormalizedName(nameNormalized);
      if (duplicate && duplicate.id !== id) throw conflict(DUPLICATE_CATEGORY_MESSAGE);

      const category = saveCategory(() => categoriesRepository.rename(id, name, nameNormalized));
      if (category === null) throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
      return category;
    },

    deleteCategory(rawId) {
      const id = parseCategoryId(rawId);
      if (id === null || !categoriesRepository.deleteById(id)) {
        throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
      }
    },

    assignBookCategories(rawId, input) {
      const bookId = parseCategoryId(rawId);
      if (bookId === null || booksRepository.findById(bookId) === null) {
        throw notFound(BOOK_NOT_FOUND_MESSAGE);
      }

      const values = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
      const categoryIds = values.categoryIds;
      if (!Array.isArray(categoryIds)) {
        throw validationError('La selección de categorías no es válida.', {
          categoryIds: 'Seleccione una lista de categorías.',
        });
      }
      if (categoryIds.length > MAX_CATEGORIES_PER_BOOK) {
        throw validationError('La selección de categorías no es válida.', {
          categoryIds: `Un libro no puede tener más de ${MAX_CATEGORIES_PER_BOOK} categorías.`,
        });
      }
      if (categoryIds.some((id) => !Number.isSafeInteger(id) || id < 1)) {
        throw validationError('La selección de categorías no es válida.', {
          categoryIds: 'Cada categoría debe tener un identificador válido.',
        });
      }
      if (new Set(categoryIds).size !== categoryIds.length) {
        throw validationError('La selección de categorías no es válida.', {
          categoryIds: 'No repita una categoría.',
        });
      }

      const result = categoriesRepository.replaceBookCategories(bookId, categoryIds);
      if (!result.bookExists) throw notFound(BOOK_NOT_FOUND_MESSAGE);
      if (result.missingCategoryIds.length > 0) throw notFound(CATEGORY_NOT_FOUND_MESSAGE);
      return categoriesRepository.listForBook(bookId);
    },
  };
}
