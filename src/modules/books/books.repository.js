function mapBook(row) {
  return {
    id: row.id,
    title: row.title,
    author: row.author,
    description: row.description,
    quantity: row.quantity,
    shelfLabel: row.shelf_label,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function createBooksRepository(database, { now = () => new Date().toISOString() } = {}) {
  const findByNormalizedKey = database.prepare(`
    SELECT id FROM books
    WHERE title_normalized = ? AND author_normalized = ? AND id IS NOT ?
    LIMIT 1
  `);
  const insertBook = database.prepare(`
    INSERT INTO books (
      title, author, description, quantity,
      title_normalized, author_normalized,
      shelf_label, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, NULL, ?, ?)
  `);
  const getBook = database.prepare(`
    SELECT id, title, author, description, quantity,
           shelf_label, created_at, updated_at
    FROM books WHERE id = ?
  `);
  const updateBook = database.prepare(`
    UPDATE books
    SET title = @title, author = @author, description = @description, quantity = @quantity,
        title_normalized = @titleNormalized, author_normalized = @authorNormalized,
        updated_at = CASE
          WHEN @updatedAt > updated_at THEN @updatedAt
          ELSE strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds')
        END
    WHERE id = @id
      AND (title IS NOT @title OR author IS NOT @author OR description IS NOT @description
           OR quantity IS NOT @quantity OR title_normalized IS NOT @titleNormalized
           OR author_normalized IS NOT @authorNormalized)
  `);

  function findById(id) {
    const row = getBook.get(id);
    return row ? mapBook(row) : null;
  }

  const update = database.transaction((id, book) => {
    updateBook.run({ ...book, id, updatedAt: now() });
    return findById(id);
  });

  // T-19: coincidencia con instr() sobre las columnas normalizadas (D-10).
  // No se usa LIKE: no hay comodines que escapar. El texto va siempre como parámetro.
  const searchStatement = database.prepare(`
    SELECT id, title, author, quantity, shelf_label AS shelfLabel
    FROM books
    WHERE instr(title_normalized, @text) > 0
       OR instr(author_normalized, @text) > 0
    ORDER BY title_normalized, author_normalized, id
  `);

  // HU-003 (T-29): listas de asignación de estante. Mismo orden que la búsqueda (RN-S07).
  const listUnassignedStatement = database.prepare(`
    SELECT id, title, author, quantity, shelf_label AS shelfLabel
    FROM books
    WHERE shelf_label IS NULL
    ORDER BY title_normalized, author_normalized, id
  `);
  const listAssignedStatement = database.prepare(`
    SELECT id, title, author, quantity, shelf_label AS shelfLabel
    FROM books
    WHERE shelf_label IS NOT NULL
    ORDER BY title_normalized, author_normalized, id
  `);
  // Una sola sentencia. `IS NOT` compara también con NULL: si la etiqueta es la misma no se
  // modifica ninguna fila y updated_at queda igual (D-18, RN-S09).
  const updateShelfStatement = database.prepare(`
    UPDATE books
    SET shelf_label = @shelfLabel, updated_at = @updatedAt
    WHERE id = @id AND shelf_label IS NOT @shelfLabel
  `);
  // HU-008 (T-54): texto digitalizado. Una sentencia por sección, con el nombre de la columna fijo en el
  // código (nunca construido con datos de la solicitud). `IS NOT` compara también con NULL: si el
  // texto es el mismo no se modifica ninguna fila y updated_at queda igual (D-43, RN-O10).
  const getScannedTextsStatement = database.prepare(
    'SELECT index_text AS indexText, cover_text AS coverText FROM books WHERE id = ?',
  );
  const updateScannedTextStatements = {
    index: database.prepare(`
      UPDATE books SET index_text = @text, updated_at = @updatedAt
      WHERE id = @id AND index_text IS NOT @text
    `),
    cover: database.prepare(`
      UPDATE books SET cover_text = @text, updated_at = @updatedAt
      WHERE id = @id AND cover_text IS NOT @text
    `),
  };
  // HU-007 (T-58): información completa del libro para la consulta pública (SPEC-003 §6.3).
  // Sin fechas ni columnas normalizadas. Las categorías van por nombre normalizado e identificador.
  const getDetailsStatement = database.prepare(`
    SELECT id, title, author, description, quantity, shelf_label AS shelfLabel,
           index_text AS indexText, cover_text AS coverText
    FROM books WHERE id = ?
  `);
  // HU-009 (SPEC-003 §6.8, RN-C11): books of one category, in the same format and order as the search.
  // The primary key of book_categories guarantees each book appears once.
  const listByCategoryStatement = database.prepare(`
    SELECT b.id, b.title, b.author, b.quantity, b.shelf_label AS shelfLabel
    FROM book_categories bc JOIN books b ON b.id = bc.book_id
    WHERE bc.category_id = ?
    ORDER BY b.title_normalized, b.author_normalized, b.id
  `);
  const getBookCategoriesStatement = database.prepare(`
    SELECT c.id, c.name
    FROM book_categories bc JOIN categories c ON c.id = bc.category_id
    WHERE bc.book_id = ?
    ORDER BY c.name_normalized, c.id
  `);
  // HU-005 (T-37): borrado físico en una sola sentencia (D-19, RN-D07).
  const deleteBookStatement = database.prepare('DELETE FROM books WHERE id = ?');

  return {
    findByNormalizedKey(titleNormalized, authorNormalized, excludedId = null) {
      return findByNormalizedKey.get(titleNormalized, authorNormalized, excludedId) ?? null;
    },
    insert(book) {
      const timestamp = now();
      const result = insertBook.run(
        book.title,
        book.author,
        book.description,
        book.quantity,
        book.titleNormalized,
        book.authorNormalized,
        timestamp,
        timestamp,
      );
      return mapBook(getBook.get(result.lastInsertRowid));
    },
    /** @returns {object|null} el libro completo (sin columnas normalizadas) o null si no existe */
    findById,
    update,
    /** Libros con shelf_label nulo: id, title, author, quantity y shelfLabel (siempre null). */
    listUnassigned() {
      return listUnassignedStatement.all();
    },
    /** Libros con shelf_label asignado: id, title, author, quantity y shelfLabel. */
    listAssigned() {
      return listAssignedStatement.all();
    },
    /**
     * Guarda la etiqueta ya recortada y validada. Devuelve el libro completo, o null si ya no existe.
     * Si la etiqueta es idéntica a la guardada, updated_at no cambia.
     */
    updateShelf(id, shelfLabel) {
      updateShelfStatement.run({ id, shelfLabel, updatedAt: now() });
      return this.findById(id);
    },
    /**
     * HU-005: elimina la fila completa del libro con una sola sentencia.
     * @returns {boolean} true si se eliminó una fila; false si el libro no existía
     */
    deleteById(id) {
      return deleteBookStatement.run(id).changes > 0;
    },
    /**
     * HU-008: guarda el texto ya validado de una sección ('index' o 'cover') y devuelve los dos
     * textos actuales ({ indexText, coverText }), o null si el libro ya no existe.
     * Solo modifica updated_at si el texto cambia. El otro texto no se toca.
     */
    updateScannedText(id, section, text) {
      const statement = updateScannedTextStatements[section];
      if (!statement) throw new TypeError('Unknown scanned text section.');
      statement.run({ id, text, updatedAt: now() });
      return getScannedTextsStatement.get(id) ?? null;
    },
    /** HU-007: información pública completa del libro, o null si no existe. */
    findDetails(id) {
      const book = getDetailsStatement.get(id);
      return book ? { ...book, categories: getBookCategoriesStatement.all(id) } : null;
    },
    /** @param {string} normalizedText texto ya normalizado y no vacío */
    search(normalizedText) {
      return searchStatement.all({ text: normalizedText });
    },
    /** HU-009: libros de una categoría (id, title, author, quantity, shelfLabel). */
    listByCategory(categoryId) {
      return listByCategoryStatement.all(categoryId);
    },
  };
}
