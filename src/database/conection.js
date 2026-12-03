import Database from 'better-sqlite3';
import { existsSync, mkdirSync, readFileSync, readdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCHEMA_PATH = new URL('./schema.sql', import.meta.url);
export const MIGRATIONS_DIR = fileURLToPath(new URL('./migrations/', import.meta.url));
const MIGRATION_FILE = /^\d{3}-[a-z0-9-]+\.sql$/;
export const PENDING_MIGRATIONS_MESSAGE = 'Hay migraciones pendientes. Ejecute npm run db:migrate.';

export function openDatabase(filePath) {
  const db = new Database(filePath);
  db.pragma('foreign_keys = ON');
  db.pragma('journal_mode = WAL');
  return db;
}

export function applySchema(db) {
  db.exec(readFileSync(SCHEMA_PATH, 'utf8'));
}

// SPEC-003 D-31: a database is "new" when it has no tables of its own.
function hasUserTables(db) {
  return db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' LIMIT 1"
  ).get() !== undefined;
}

// Migration files are named NNN-description.sql and are applied in numeric order.
export function listMigrationFiles(directory = MIGRATIONS_DIR) {
  if (!existsSync(directory)) return [];
  return readdirSync(directory).filter(name => MIGRATION_FILE.test(name)).sort();
}

export function getAppliedMigrations(db) {
  const table = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'"
  ).get();
  if (!table) return new Set();
  return new Set(db.prepare('SELECT name FROM schema_migrations').all().map(row => row.name));
}

export function getPendingMigrations(db, directory = MIGRATIONS_DIR) {
  const applied = getAppliedMigrations(db);
  return listMigrationFiles(directory).filter(name => !applied.has(name));
}

// One migration = one transaction: either it is applied and recorded, or nothing changes.
export function applyMigration(db, name, directory = MIGRATIONS_DIR) {
  const sql = readFileSync(join(directory, name), 'utf8');
  db.transaction(() => {
    db.exec(sql);
    db.prepare('INSERT INTO schema_migrations (name) VALUES (?)').run(name);
  })();
}

// Applies the pending migrations in order and stops at the first failure.
export function runMigrations(db, directory = MIGRATIONS_DIR, onApplied = () => {}) {
  const applied = [];
  for (const name of getPendingMigrations(db, directory)) {
    try {
      applyMigration(db, name, directory);
    } catch (error) {
      throw new Error(`La migración ${name} falló y se revirtió: ${error.message}`, { cause: error });
    }
    applied.push(name);
    onApplied(name);
  }
  return applied;
}

export function assertNoPendingMigrations(db, directory = MIGRATIONS_DIR) {
  if (getPendingMigrations(db, directory).length > 0) throw new Error(PENDING_MIGRATIONS_MESSAGE);
}

function markAllMigrationsApplied(db) {
  const insert = db.prepare('INSERT OR IGNORE INTO schema_migrations (name) VALUES (?)');
  db.transaction(() => {
    for (const name of listMigrationFiles()) insert.run(name);
  })();
}

/**
 * New database: applies schema.sql (the full current schema) and records every existing
 * migration as applied. Existing database: it is NOT modified; use `npm run db:migrate`
 * (SPEC-003 D-31).
 */
export function initializeDatabase(filePath) {
  if (filePath !== ':memory:') {
    mkdirSync(dirname(resolve(filePath)), { recursive: true });
  }
  const db = openDatabase(filePath);
  if (!hasUserTables(db)) {
    applySchema(db);
    markAllMigrationsApplied(db);
  }
  return db;
}