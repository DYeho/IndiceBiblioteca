ALTER TABLE books ADD COLUMN index_text TEXT
  CHECK (index_text IS NULL OR length(index_text) BETWEEN 1 AND 20000);

ALTER TABLE books ADD COLUMN cover_text TEXT
  CHECK (cover_text IS NULL OR length(cover_text) BETWEEN 1 AND 20000);