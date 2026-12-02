-- HU-010: convierte el modelo de 002 (varias categorías por libro mediante `book_categories`) en
-- una sola categoría por libro (`books.category_id`), que es el modelo que usa la aplicación.
-- La categoría de cada libro se conserva si ya tenía alguna; si no, el libro queda en «Otros».
-- La tabla `categories` se reconstruye con la estructura definitiva (nombre de hasta 60 caracteres) y
-- se siembran las categorías iniciales, la misma lista que usa schema.sql para las bases nuevas.

CREATE TABLE categories_new (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  name            TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  normalized_name TEXT NOT NULL UNIQUE CHECK (length(normalized_name) > 0)
);

INSERT INTO categories_new (id, name, normalized_name)
SELECT id, name, name_normalized FROM categories;

INSERT OR IGNORE INTO categories_new (name, normalized_name) VALUES
  ('Literatura', 'literatura'),
  ('Matemáticas', 'matematicas'),
  ('Ciencias naturales', 'ciencias naturales'),
  ('Ciencias sociales', 'ciencias sociales'),
  ('Historia y geografía', 'historia y geografia'),
  ('Arte y cultura', 'arte y cultura'),
  ('Tecnología e informática', 'tecnologia e informatica'),
  ('Idiomas', 'idiomas'),
  ('Referencia y consulta', 'referencia y consulta'),
  ('Otros', 'otros');

CREATE TABLE books_with_category (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  title             TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  author            TEXT NOT NULL CHECK (length(author) BETWEEN 1 AND 150),
  description       TEXT CHECK (description IS NULL OR length(description) <= 2000),
  quantity          INTEGER NOT NULL
                    CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 0 AND 999),
  category_id       INTEGER NOT NULL REFERENCES categories_new(id),
  shelf_label       TEXT CHECK (shelf_label IS NULL OR length(shelf_label) BETWEEN 1 AND 30),
  title_normalized  TEXT NOT NULL CHECK (length(title_normalized) > 0),
  author_normalized TEXT NOT NULL CHECK (length(author_normalized) > 0),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  index_text        TEXT CHECK (index_text IS NULL OR length(index_text) BETWEEN 1 AND 20000),
  cover_text        TEXT CHECK (cover_text IS NULL OR length(cover_text) BETWEEN 1 AND 20000),
  UNIQUE (title_normalized, author_normalized)
);

INSERT INTO books_with_category (
  id, title, author, description, quantity, category_id, shelf_label,
  title_normalized, author_normalized, created_at, updated_at, index_text, cover_text
)
SELECT
  books.id,
  books.title,
  books.author,
  books.description,
  books.quantity,
  COALESCE(
    (SELECT bc.category_id FROM book_categories bc WHERE bc.book_id = books.id ORDER BY bc.category_id LIMIT 1),
    (SELECT categories_new.id FROM categories_new WHERE categories_new.normalized_name = 'otros')
  ),
  books.shelf_label,
  books.title_normalized,
  books.author_normalized,
  books.created_at,
  books.updated_at,
  books.index_text,
  books.cover_text
FROM books;

-- Los enlaces de 002 ya se copiaron a books.category_id: se puede descartar la tabla antigua.
DROP TABLE book_categories;
DROP TABLE books;
ALTER TABLE books_with_category RENAME TO books;
DROP TABLE categories;
ALTER TABLE categories_new RENAME TO categories;
