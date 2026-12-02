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
  // HU-005 (T-37): borrado físico en una sola sentencia (D-19, RN-D07).
  const deleteBookStatement = database.prepare('DELETE FROM books WHERE id = ?');

    
  const SCANNED_TEXT_COLUMNS = { index: 'index_text', cover: 'cover_text' };
  const updateScannedTextStatements = Object.fromEntries(
    Object.entries(SCANNED_TEXT_COLUMNS).map(([section, column]) => [
      section,
      database.prepare(`
        UPDATE books
        SET ${column} = @text,
            updated_at = CASE
              WHEN @updatedAt > updated_at THEN @updatedAt
              ELSE strftime('%Y-%m-%dT%H:%M:%fZ', updated_at, '+0.001 seconds')
            END
        WHERE id = @id AND ${column} IS NOT @text
      `),
    ]),
  );
  const getScannedTextsStatement = database.prepare('SELECT index_text, cover_text FROM books WHERE id = ?');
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
     * Guarda el texto escaneado de la sección indicada. Devuelve los dos textos actuales.
     * @returns {{ indexText: string|null, coverText: string|null }|null} los dos textos actuales,
     */
    saveScannedText(id, section, text) {
      if (!Object.hasOwn(updateScannedTextStatements, section)) {
        throw new TypeError('Unknown scanned text section.');
      }
      updateScannedTextStatements[section].run({ id, text, updatedAt: now() });
      const row = getScannedTextsStatement.get(id);
      return row ? { indexText: row.index_text, coverText: row.cover_text } : null;
    },
    /** @param {string} normalizedText texto ya normalizado y no vacío */
    search(normalizedText) {
      return searchStatement.all({ text: normalizedText });
    },
  };
}
