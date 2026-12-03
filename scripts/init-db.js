import { loadEnv } from '../src/config/env.js';
import { initializeDatabase, getPendingMigrations } from '../src/database/conection.js';

let db;
try {
  db = initializeDatabase(loadEnv().databasePath);
  const pending = getPendingMigrations(db);
  if (pending.length > 0) {
    // Existing database (SPEC-003 D-31): it was not modified.
    console.log(
      `La base de datos ya existe y no se modificó. Tiene ${pending.length} migración(es) pendiente(s). Ejecute npm run db:migrate.`
    );
  } else {
    console.log('Base de datos inicializada.');
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db?.close();
}