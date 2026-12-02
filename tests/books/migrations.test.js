import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  PENDING_MIGRATIONS_MESSAGE,
  assertNoPendingMigrations,
  getPendingMigrations,
  initializeDatabase,
  listMigrationFiles,
  openDatabase,
  runMigrations,
} from '../../src/database/conection.js';

const SPRINT2_MIGRATIONS = ['001-scanned-texts.sql', '002-categories.sql', '003-book-category-per-book.sql'];

// Schema as it was at the end of Sprint 2 (before the first migrations).
const SPRINT2_SCHEMA = `
CREATE TABLE IF NOT EXISTS administrators (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  username      TEXT NOT NULL UNIQUE
                CHECK (length(username) BETWEEN 3 AND 50
                       AND username = trim(username)
                       AND username = lower(username)),
  password_hash TEXT NOT NULL CHECK (length(password_hash) > 0),
  created_at    TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS books (
  id                INTEGER PRIMARY KEY AUTOINCREMENT,
  title             TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
  author            TEXT NOT NULL CHECK (length(author) BETWEEN 1 AND 150),
  description       TEXT CHECK (description IS NULL OR length(description) <= 2000),
  quantity          INTEGER NOT NULL
                    CHECK (typeof(quantity) = 'integer' AND quantity BETWEEN 0 AND 999),
  shelf_label       TEXT CHECK (shelf_label IS NULL OR length(shelf_label) BETWEEN 1 AND 30),
  title_normalized  TEXT NOT NULL CHECK (length(title_normalized) > 0),
  author_normalized TEXT NOT NULL CHECK (length(author_normalized) > 0),
  created_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at        TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  UNIQUE (title_normalized, author_normalized)
);

CREATE TABLE IF NOT EXISTS schema_migrations (
  name       TEXT PRIMARY KEY NOT NULL,
  applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
`;

const BOOK_COLUMNS = 'id, title, author, description, quantity, shelf_label, title_normalized, author_normalized, created_at, updated_at';

// One cleanup hook per test: close the database first, then remove the folder (Windows keeps files locked).
async function createDatabase(t, { sprint2 = false } = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'migrations-test-'));
  const path = join(directory, 'library.sqlite');
  let db;
  if (sprint2) {
    db = openDatabase(path);
    db.exec(SPRINT2_SCHEMA);
  } else {
    db = initializeDatabase(path);
  }
  t.after(async () => {
    if (db.open) db.close();
    await rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });
  return { db, path, directory };
}

function otherCategoryId(db) {
  return Number(db.prepare("SELECT id FROM categories WHERE normalized_name = 'otros'").get().id);
}

// Libro en el esquema de Sprint 2 (aún sin columna category_id), antes de migrar.
function insertLegacyBook(db, title, author = 'Autor de prueba', quantity = 2) {
  return Number(db.prepare(
    `INSERT INTO books (title, author, quantity, title_normalized, author_normalized)
     VALUES (?, ?, ?, ?, ?)`
  ).run(title, author, quantity, title.toLowerCase(), author.toLowerCase()).lastInsertRowid);
}

function insertBook(db, title, author = 'Autor de prueba', quantity = 2) {
  return Number(db.prepare(
    `INSERT INTO books (title, author, quantity, category_id, title_normalized, author_normalized)
     VALUES (?, ?, ?, ?, ?, ?)`
  ).run(title, author, quantity, otherCategoryId(db), title.toLowerCase(), author.toLowerCase()).lastInsertRowid);
}

function insertCategory(db, name) {
  return Number(db.prepare('INSERT INTO categories (name, normalized_name) VALUES (?, ?)')
    .run(name, name.toLowerCase()).lastInsertRowid);
}

const names = (db, sql) => db.prepare(sql).all().map(row => row.name);
const tableExists = (db, name) =>
  db.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name) !== undefined;
const bookColumns = db => db.prepare('PRAGMA table_info(books)').all().map(column => column.name);

function structure(db) {
  const result = {};
  for (const table of ['books', 'categories']) {
    result[table] = {
      columns: db.prepare(`PRAGMA table_info(${table})`).all(),
      foreignKeys: db.prepare(`PRAGMA foreign_key_list(${table})`).all()
        .map(({ id, seq, ...rest }) => rest)
        .sort((a, b) => a.from.localeCompare(b.from)),
      indexes: db.prepare(`PRAGMA index_list(${table})`).all()
        .map(({ seq, ...rest }) => rest)
        .sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
  return result;
}

async function migrationsFolder(t, files) {
  const directory = await mkdtemp(join(tmpdir(), 'migrations-files-'));
  t.after(() => rm(directory, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));
  await mkdir(directory, { recursive: true });
  for (const [name, sql] of Object.entries(files)) await writeFile(join(directory, name), sql);
  return directory;
}

test('PG-01 migrate applies the migrations in order, records them and keeps existing books', async t => {
  const { db } = await createDatabase(t, { sprint2: true });
  insertLegacyBook(db, 'Rayuela', 'Julio Cortázar', 3);
  insertLegacyBook(db, 'Ficciones', 'Jorge Luis Borges', 0);
  db.prepare("UPDATE books SET shelf_label = 'A-1', description = 'Novela' WHERE title = 'Rayuela'").run();
  const before = db.prepare(`SELECT ${BOOK_COLUMNS} FROM books ORDER BY id`).all();

  const files = listMigrationFiles();
  assert.deepEqual(files.slice(0, 3), SPRINT2_MIGRATIONS);
  assert.deepEqual(runMigrations(db), files);

  assert.deepEqual(db.prepare(`SELECT ${BOOK_COLUMNS} FROM books ORDER BY id`).all(), before);
  assert.deepEqual(db.prepare('SELECT index_text, cover_text FROM books ORDER BY id').all(), [
    { index_text: null, cover_text: null },
    { index_text: null, cover_text: null },
  ]);
  assert.deepEqual(names(db, 'SELECT name FROM schema_migrations ORDER BY name'), files);
  assert.equal(tableExists(db, 'categories'), true);
  assert.equal(tableExists(db, 'book_categories'), false);
  assert.equal(bookColumns(db).includes('category_id'), true);
  assert.deepEqual(
    db.prepare('SELECT title, categories.name AS category FROM books JOIN categories ON categories.id = books.category_id ORDER BY books.id').all(),
    [{ title: 'Rayuela', category: 'Otros' }, { title: 'Ficciones', category: 'Otros' }],
  );
});

test('PG-02 running migrate twice applies nothing the second time and does not fail', async t => {
  const { db } = await createDatabase(t, { sprint2: true });
  insertLegacyBook(db, 'Rayuela');
  runMigrations(db);
  const migrations = db.prepare('SELECT name, applied_at FROM schema_migrations ORDER BY name').all();
  const books = db.prepare('SELECT * FROM books ORDER BY id').all();

  assert.deepEqual(runMigrations(db), []);
  assert.deepEqual(getPendingMigrations(db), []);
  assert.deepEqual(db.prepare('SELECT name, applied_at FROM schema_migrations ORDER BY name').all(), migrations);
  assert.deepEqual(db.prepare('SELECT * FROM books ORDER BY id').all(), books);
});

test('PG-03 a failing migration is rolled back, not recorded, and stops the following ones', async t => {
  const { db } = await createDatabase(t, { sprint2: true });
  const directory = await migrationsFolder(t, {
    '001-ok.sql': 'CREATE TABLE t1 (id INTEGER);',
    '002-bad.sql': 'CREATE TABLE t2 (id INTEGER); INSERT INTO table_that_does_not_exist VALUES (1);',
    '003-never.sql': 'CREATE TABLE t3 (id INTEGER);',
  });

  assert.throws(() => runMigrations(db, directory), /002-bad\.sql/);

  assert.deepEqual(names(db, 'SELECT name FROM schema_migrations ORDER BY name'), ['001-ok.sql']);
  assert.equal(tableExists(db, 't1'), true);
  assert.equal(tableExists(db, 't2'), false);
  assert.equal(tableExists(db, 't3'), false);
  assert.deepEqual(getPendingMigrations(db, directory), ['002-bad.sql', '003-never.sql']);
});

test('PG-04 init on a new database creates the full schema and records the migrations as applied', async t => {
  const { db } = await createDatabase(t);

  assert.deepEqual(getPendingMigrations(db), []);
  assert.deepEqual(names(db, 'SELECT name FROM schema_migrations ORDER BY name'), listMigrationFiles());
  assert.ok(bookColumns(db).includes('index_text'));
  assert.ok(bookColumns(db).includes('cover_text'));
  assert.ok(bookColumns(db).includes('category_id'));
  assert.equal(tableExists(db, 'categories'), true);
  assert.equal(tableExists(db, 'book_categories'), false);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM categories').get().n, 10);
});

test('PG-05 init on an existing database changes neither tables nor data', async t => {
  const { db, path } = await createDatabase(t, { sprint2: true });
  insertLegacyBook(db, 'Rayuela');
  const before = db.prepare('SELECT * FROM books ORDER BY id').all();

  const again = initializeDatabase(path);
  try {
    assert.equal(tableExists(again, 'categories'), false);
    assert.equal(tableExists(again, 'book_categories'), false);
    assert.equal(bookColumns(again).includes('index_text'), false);
    assert.equal(bookColumns(again).includes('category_id'), false);
    assert.deepEqual(again.prepare('SELECT * FROM books ORDER BY id').all(), before);
    assert.deepEqual(getPendingMigrations(again), listMigrationFiles());
  } finally {
    again.close();
  }
});

test('PG-06 the startup check detects pending migrations and passes when there are none', async t => {
  const { db } = await createDatabase(t, { sprint2: true });

  assert.throws(() => assertNoPendingMigrations(db), { message: PENDING_MIGRATIONS_MESSAGE });
  assert.equal(PENDING_MIGRATIONS_MESSAGE, 'Hay migraciones pendientes. Ejecute npm run db:migrate.');

  runMigrations(db);
  assert.doesNotThrow(() => assertNoPendingMigrations(db));
});

test('PG-07 a migrated database has the same structure as one created from schema.sql', async t => {
  const migrated = await createDatabase(t, { sprint2: true });
  runMigrations(migrated.db);
  const fresh = await createDatabase(t);

  assert.deepEqual(structure(migrated.db), structure(fresh.db));
});

test('PG-08 the text columns accept null and 1 to 20000 characters and reject empty or longer text', async t => {
  const { db } = await createDatabase(t, { sprint2: true });
  runMigrations(db);
  const id = insertBook(db, 'Rayuela');
  const set = (column, value) => db.prepare(`UPDATE books SET ${column} = ? WHERE id = ?`).run(value, id);

  for (const column of ['index_text', 'cover_text']) {
    assert.doesNotThrow(() => set(column, null));
    assert.doesNotThrow(() => set(column, 'x'));
    assert.doesNotThrow(() => set(column, 'x'.repeat(20000)));
    assert.throws(() => set(column, ''), /CHECK constraint failed/);
    assert.throws(() => set(column, 'x'.repeat(20001)), /CHECK constraint failed/);
  }
});

test('PG-09 categories reject an empty name, a name over 60 characters and a repeated normalized name', async t => {
  const { db } = await createDatabase(t, { sprint2: true });
  runMigrations(db);
  const add = (name, normalized) =>
    db.prepare('INSERT INTO categories (name, normalized_name) VALUES (?, ?)').run(name, normalized);

  assert.doesNotThrow(() => add('x'.repeat(60), 'a'));
  assert.throws(() => add('', 'b'), /CHECK constraint failed/);
  assert.throws(() => add('x'.repeat(61), 'c'), /CHECK constraint failed/);
  assert.throws(() => add(null, 'd'), /NOT NULL constraint failed/);
  assert.throws(() => add('Otro', 'a'), /UNIQUE constraint failed/);
});

test('PG-10 a category used by a book cannot be deleted and deleting books keeps the category', async t => {
  const { db } = await createDatabase(t, { sprint2: true });
  runMigrations(db);
  const bookA = insertBook(db, 'Rayuela');
  const bookB = insertBook(db, 'Ficciones');
  const ciencia = insertCategory(db, 'Ciencia');
  db.prepare('UPDATE books SET category_id = ? WHERE id = ?').run(ciencia, bookA);
  db.prepare('UPDATE books SET category_id = ? WHERE id = ?').run(ciencia, bookB);
  const count = sql => db.prepare(sql).get().n;

  db.prepare('DELETE FROM books WHERE id = ?').run(bookA);
  assert.equal(count('SELECT COUNT(*) AS n FROM books'), 1);
  assert.equal(count('SELECT COUNT(*) AS n FROM categories'), 11);

  assert.throws(() => db.prepare('DELETE FROM categories WHERE id = ?').run(ciencia), /FOREIGN KEY constraint failed/);
  db.prepare('DELETE FROM books WHERE id = ?').run(bookB);
  assert.doesNotThrow(() => db.prepare('DELETE FROM categories WHERE id = ?').run(ciencia));
  assert.equal(count('SELECT COUNT(*) AS n FROM categories'), 10);
});

test('PG-11 every book requires an existing category', async t => {
  const { db } = await createDatabase(t, { sprint2: true });
  runMigrations(db);
  const category = insertCategory(db, 'Novela');
  const insert = (title, categoryId) => db.prepare(
    `INSERT INTO books (title, author, quantity, category_id, title_normalized, author_normalized)
     VALUES (?, 'Autor', 1, ?, ?, 'autor')`
  ).run(title, categoryId, title.toLowerCase());

  assert.doesNotThrow(() => insert('Rayuela', category));
  assert.throws(() => insert('Ficciones', null), /NOT NULL constraint failed/);
  assert.throws(() => insert('El Aleph', category + 100), /FOREIGN KEY constraint failed/);
  assert.doesNotThrow(() => db.prepare('UPDATE books SET category_id = ? WHERE title = ?').run(category, 'Rayuela'));
});
