import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import session from 'express-session';
import connectSqlite3 from 'connect-sqlite3';
import { createApp } from '../src/app.js';
import { initializeDatabase, openDatabase } from '../src/database/conection.js';
import { createAuthRepository } from '../src/modules/auth/auth.repository.js';
import { createAuthService } from '../src/modules/auth/auth.service.js';

/**
 * Simulated OCR engine (same contract as ocr.service.js). It never loads tesseract.js.
 * By default it returns the text written after `::` in the photo (see `testPhoto`).
 * `handler(buffer, callNumber)` replaces that behaviour; `calls` counts how many times it was used.
 */
export function createFakeOcrEngine({ handler } = {}) {
  const engine = {
    calls: 0,
    async recognize(buffer) {
      engine.calls += 1;
      if (handler) return handler(buffer, engine.calls);
      const text = buffer.toString('utf8');
      const marker = text.indexOf('::');
      return marker === -1 ? '' : text.slice(marker + 2);
    },
    async close() {},
  };
  return engine;
}

const PHOTO_HEADERS = {
  jpeg: Buffer.from([0xff, 0xd8, 0xff, 0xe0]),
  png: Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  webp: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP')]),
};

/** Small valid-looking photo (correct first bytes) that the simulated engine reads as `text`. */
export function testPhoto(text = '', type = 'jpeg') {
  return Buffer.concat([PHOTO_HEADERS[type], Buffer.from(`::${text}`)]);
}

/** FormData with the given photos under `field` (HU-008). Each photo: Buffer or { buffer, name, type }. */
export function photosForm(photos, field = 'photos') {
  const form = new FormData();
  photos.forEach((photo, index) => {
    const { buffer, name = `foto-${index + 1}.jpg`, type = 'image/jpeg' } = Buffer.isBuffer(photo) ? { buffer: photo } : photo;
    form.append(field, new Blob([buffer], { type }), name);
  });
  return form;
}

export async function createTestApp(options = {}) {
  const directory = await mkdtemp(join(tmpdir(), 'books-test-'));
  const databasePath = join(directory, 'library.sqlite');
  const env = {
    nodeEnv: 'test',
    trustProxy: false,
    databasePath,
    sessionsDir: directory,
    sessionsDb: 'sessions.sqlite',
    sessionSecret: randomBytes(32).toString('hex'),
    allowedOrigin: 'http://localhost',
  };
  const credentials = { username: 'library-admin', password: randomBytes(16).toString('hex') };
  let db = initializeDatabase(databasePath);
  const service = createAuthService({ repository: createAuthRepository(db), bcryptCost: 4 });
  await service.createAdmin(credentials);
  const ocrEngine = options.ocrEngine ?? createFakeOcrEngine();
  let server;
  let store;
  let url;

  async function start() {
    const SQLiteStore = connectSqlite3(session);
    store = new SQLiteStore({ dir: directory, db: env.sessionsDb });
    await once(store.client, 'connect');
    const app = createApp({
      env,
      db,
      bcryptCost: 4,
      sessionOptions: { store, ...options.sessionOptions },
      apiLimiter: options.apiLimiter,
      ocrLimiter: options.ocrLimiter,
      ocrEngine,
      logErrors: false,
    });
    server = app.listen(0, '127.0.0.1');
    await once(server, 'listening');
    url = `http://127.0.0.1:${server.address().port}`;
  }

  async function stop() {
    await new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve()));
    await new Promise((resolve, reject) => store.db.close(error => error ? reject(error) : resolve()));
    db.close();
  }

  await start();
  return {
    get db() { return db; },
    credentials,
    env,
    directory,
    ocrEngine,
    async request(path, { method = 'POST', body, rawBody, cookie, headers = {} } = {}) {
      return fetch(url + path, {
        method,
        headers: Object.fromEntries(Object.entries({
          Origin: env.allowedOrigin,
          'Content-Type': 'application/json',
          ...(cookie ? { Cookie: cookie } : {}),
          ...headers,
        }).filter(([, value]) => value !== undefined)),
        body: rawBody ?? (body === undefined ? undefined : JSON.stringify(body)),
        redirect: 'manual',
      });
    },
    /** POST /api/books/:id/ocr with multipart photos (no JSON Content-Type: fetch sets the boundary). */
    async ocr(bookId, photos, { cookie, field, headers = {} } = {}) {
      return this.request(`/api/books/${bookId}/ocr`, {
        rawBody: photosForm(photos, field),
        cookie,
        headers: { 'Content-Type': undefined, ...headers },
      });
    },
    /** Id de una categoría inicial (HU-010), para registrar libros en los tests. */
    categoryId(name = 'Literatura') {
      const row = db.prepare('SELECT id FROM categories WHERE name = ?').get(name);
      if (!row) throw new Error(`Unknown category: ${name}`);
      return row.id;
    },
    async login() {
      const response = await this.request('/api/auth/login', { body: credentials });
      if (response.status !== 200) throw new Error(`Login failed: ${response.status}`);
      return { response, cookie: response.headers.get('set-cookie').split(';')[0] };
    },
    async restart() {
      await stop();
      db = openDatabase(databasePath);
      await start();
    },
    async close() {
      try {
        await stop();
      } finally {
        await rm(directory, { recursive: true });
      }
    },
  };
}
