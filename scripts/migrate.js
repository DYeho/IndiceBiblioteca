import { existsSync } from 'node:fs';
import { loadEnv } from '../src/config/env.js';
import { openDatabase, getPendingMigrations, runMigrations } from '../src/database/conection.js';

let db;
try {
  const { databasePath } = loadEnv();
  if (!existsSync(databasePath)) {
    throw new Error('La base de datos no existe. Ejecute npm run db:init.');
  }
  db = openDatabase(databasePath);
  const initialized = db.prepare(
    "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'"
  ).get();
  if (!initialized) {
    throw new Error('La base de datos no está inicializada. Ejecute npm run db:init.');
  }

  if (getPendingMigrations(db).length === 0) {
    console.log('No hay migraciones pendientes.');
  } else {
    const applied = runMigrations(db, undefined, name => console.log(`Migración aplicada: ${name}`));
    console.log(`Listo: ${applied.length} migración(es) aplicada(s).`);
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db?.close();
}