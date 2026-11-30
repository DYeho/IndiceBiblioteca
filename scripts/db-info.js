import { existsSync } from 'node:fs';
import { loadEnv } from '../src/config/env.js';
import { openDatabase, getAppliedMigrations, getPendingMigrations } from '../src/database/conection.js';

let db;
try {
  const { databasePath } = loadEnv();
  if (!existsSync(databasePath)) throw new Error(`No existe la base de datos: ${databasePath}`);
  db = openDatabase(databasePath);
  if (process.argv.includes('--checkpoint')) db.pragma('wal_checkpoint(TRUNCATE)');

  console.log(`Base de datos: ${databasePath}`);
  const tables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
  ).all();
  for (const { name } of tables) {
    const { n } = db.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get();
    console.log(`  ${name}: ${n} fila(s)`);
  }
  const columns = db.prepare('PRAGMA table_info(books)').all().map(column => column.name);
  console.log(`Columnas de books: ${columns.join(', ') || '(la tabla no existe)'}`);
  console.log(`Migraciones aplicadas: ${[...getAppliedMigrations(db)].join(', ') || '(ninguna)'}`);
  console.log(`Migraciones pendientes: ${getPendingMigrations(db).join(', ') || '(ninguna)'}`);
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db?.close();
}