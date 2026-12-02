import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdir } from 'node:fs/promises';
import { createOcrLimiter } from '../../src/middleware/rate-limit.middleware.js';
import { createTestApp, createFakeOcrEngine, testPhoto } from '../test-app.js';

// HU-008, Part 1: POST /api/books/:id/ocr (SPEC-003 §6, cases PH-01 to PH-14 and PH-25).
// The OCR engine is always the simulated one: no test loads tesseract.js.

async function withApp(options, run) {
  const app = await createTestApp(options);
  try {
    const { cookie } = await app.login();
    const created = await app.request('/api/books', {
      cookie,
      body: { title: 'Cien años de soledad', author: 'Gabriel García Márquez', quantity: 1, categoryId: app.categoryId() },
    });
    assert.equal(created.status, 201);
    const { data: book } = await created.json();
    await run({ app, cookie, book });
  } finally {
    await app.close();
  }
}

const bookRow = (app, id) => app.db.prepare('SELECT * FROM books WHERE id = ?').get(id);
const save = (app, cookie, id, section, body, options = {}) =>
  app.request(`/api/books/${id}/scanned-text/${section}`, { method: 'PUT', cookie, body, ...options });
const texts = (app, id) => app.db.prepare('SELECT index_text AS indexText, cover_text AS coverText FROM books WHERE id = ?').get(id);

test('PH-01: sin sesión responde 401 y el motor no se invoca', async () => {
  await withApp({}, async ({ app, book }) => {
    const before = bookRow(app, book.id);
    const response = await app.ocr(book.id, [testPhoto('hola')]);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
    assert.equal(app.ocrEngine.calls, 0);
    assert.deepEqual(bookRow(app, book.id), before);

    const save = await app.request(`/api/books/${book.id}/scanned-text/index`, { method: 'PUT', body: { text: 'no debe guardarse' } });
    assert.equal(save.status, 401);
    assert.equal((await save.json()).error.code, 'UNAUTHENTICATED');
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-02: una fotografía válida devuelve el texto y no cambia la base', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const before = bookRow(app, book.id);
    const response = await app.ocr(book.id, [testPhoto('Capítulo 1: La niña')], { cookie });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), {
      data: { text: 'Capítulo 1: La niña' },
      meta: { photos: 1, truncated: false },
    });
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-03: tres fotografías se unen en el orden enviado con una línea en blanco', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const response = await app.ocr(book.id, [testPhoto('uno'), testPhoto('dos', 'png'), testPhoto('tres', 'webp')], { cookie });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(body.data.text, 'uno\n\ndos\n\ntres');
    assert.equal(body.meta.photos, 3);
  });
});

test('PH-04: una fotografía sin texto se omite; si todas están vacías, 422 OCR_NO_TEXT', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const before = bookRow(app, book.id);
    const some = await app.ocr(book.id, [testPhoto('a'), testPhoto('   '), testPhoto('b')], { cookie });
    assert.equal(some.status, 200);
    assert.equal((await some.json()).data.text, 'a\n\nb');

    const none = await app.ocr(book.id, [testPhoto(''), testPhoto('  ')], { cookie });
    assert.equal(none.status, 422);
    const { error } = await none.json();
    assert.equal(error.code, 'OCR_NO_TEXT');
    assert.equal(error.message, 'No se pudo obtener texto legible de las fotografías.');
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-05: si el motor falla responde 500 genérico y el libro no cambia', async () => {
  const ocrEngine = createFakeOcrEngine({ handler: () => { throw new Error('boom: /secret/path tesseract crashed'); } });
  await withApp({ ocrEngine }, async ({ app, cookie, book }) => {
    const before = bookRow(app, book.id);
    const response = await app.ocr(book.id, [testPhoto('x')], { cookie });
    assert.equal(response.status, 500);
    const text = await response.text();
    const { error } = JSON.parse(text);
    assert.equal(error.code, 'INTERNAL_ERROR');
    assert.doesNotMatch(text, /boom|secret|tesseract/);
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-06: si el motor excede el tiempo responde 500 igual y la siguiente solicitud funciona', async () => {
  const ocrEngine = createFakeOcrEngine({
    handler: (buffer, call) => {
      if (call === 1) {
        const error = new Error('OCR time limit exceeded.');
        error.name = 'OcrTimeoutError';
        throw error;
      }
      return 'recuperado';
    },
  });
  await withApp({ ocrEngine }, async ({ app, cookie, book }) => {
    const failed = await app.ocr(book.id, [testPhoto('x')], { cookie });
    assert.equal(failed.status, 500);
    assert.equal((await failed.json()).error.code, 'INTERNAL_ERROR');
    const next = await app.ocr(book.id, [testPhoto('x')], { cookie });
    assert.equal(next.status, 200);
    assert.equal((await next.json()).data.text, 'recuperado');
  });
});

test('PH-07: sin fotografías 400, seis fotografías 400, cinco 200', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const none = await app.ocr(book.id, [], { cookie });
    assert.equal(none.status, 400);
    const noneBody = await none.json();
    assert.equal(noneBody.error.code, 'VALIDATION_ERROR');
    assert.equal(noneBody.error.fields.photos, 'Seleccione al menos una fotografía.');

    const six = await app.ocr(book.id, Array.from({ length: 6 }, (_, i) => testPhoto(`f${i}`)), { cookie });
    assert.equal(six.status, 400);
    assert.equal((await six.json()).error.fields.photos, 'Seleccione como máximo 5 fotografías.');

    const five = await app.ocr(book.id, Array.from({ length: 5 }, (_, i) => testPhoto(`f${i}`)), { cookie });
    assert.equal(five.status, 200);
    assert.equal((await five.json()).meta.photos, 5);
    assert.equal(app.ocrEngine.calls, 5);
  });
});

test('PH-08: 5 MB exactos es válido; más de 5 MB responde 400', async () => {
  const ocrEngine = createFakeOcrEngine({ handler: () => 'ok' });
  await withApp({ ocrEngine }, async ({ app, cookie, book }) => {
    const limit = 5 * 1024 * 1024;
    const header = testPhoto('');
    const exact = Buffer.concat([header, Buffer.alloc(limit - header.length)]);
    assert.equal(exact.length, limit);
    const ok = await app.ocr(book.id, [exact], { cookie });
    assert.equal(ok.status, 200);

    const calls = ocrEngine.calls;
    const big = Buffer.concat([exact, Buffer.alloc(1)]);
    const tooBig = await app.ocr(book.id, [big], { cookie });
    assert.equal(tooBig.status, 400);
    assert.equal((await tooBig.json()).error.fields.photos, 'Cada fotografía debe pesar como máximo 5 MB.');
    assert.equal(ocrEngine.calls, calls);
  });
});

test('PH-09: el tipo se valida por los primeros bytes, no por el tipo declarado', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const message = 'Solo se admiten imágenes JPEG, PNG o WebP.';
    const invalid = [
      { buffer: Buffer.from('esto es solo texto'), name: 'falsa.jpg', type: 'image/jpeg' },
      { buffer: Buffer.from('%PDF-1.7\n...'), name: 'doc.pdf', type: 'application/pdf' },
      { buffer: Buffer.concat([Buffer.from('GIF89a'), Buffer.from('::x')]), name: 'anim.gif', type: 'image/gif' },
      { buffer: Buffer.from('RIFF\0\0\0\0WAVE'), name: 'audio.webp', type: 'image/webp' },
    ];
    for (const photo of invalid) {
      const response = await app.ocr(book.id, [photo], { cookie });
      assert.equal(response.status, 400, photo.name);
      assert.equal((await response.json()).error.fields.photos, message, photo.name);
    }
    // One invalid photo among valid ones rejects the whole request.
    const mixed = await app.ocr(book.id, [testPhoto('a'), invalid[0]], { cookie });
    assert.equal(mixed.status, 400);
    assert.equal(app.ocrEngine.calls, 0);

    for (const type of ['jpeg', 'png', 'webp']) {
      const response = await app.ocr(book.id, [{ buffer: testPhoto(type, type), type: `image/${type}` }], { cookie });
      assert.equal(response.status, 200, type);
    }
  });
});

test('PH-10: archivos en un campo distinto de photos responden 400', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const response = await app.ocr(book.id, [testPhoto('x')], { cookie, field: 'images' });
    assert.equal(response.status, 400);
    assert.equal((await response.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(app.ocrEngine.calls, 0);
  });
});

test('PH-11: libro inexistente o id inválido responde 404 aun con fotografías inválidas', async () => {
  // Many requests on purpose: a wide limit keeps the 10-per-15-minutes limiter out of this case.
  await withApp({ ocrLimiter: createOcrLimiter({ limit: 1000 }) }, async ({ app, cookie, book }) => {
    const missing = book.id + 100;
    for (const id of [missing, 'abc', '0', '-1', '1.5']) {
      for (const photos of [[testPhoto('x')], [], [Buffer.from('no es imagen')]]) {
        const response = await app.ocr(id, photos, { cookie });
        assert.equal(response.status, 404, `${id} (${photos.length} fotos)`);
        assert.equal((await response.json()).error.code, 'NOT_FOUND');
      }
    }
    assert.equal(app.ocrEngine.calls, 0);
  });
});

test('PH-12: un texto de más de 20000 caracteres se corta y se marca truncated', async () => {
  const ocrEngine = createFakeOcrEngine({ handler: () => 'ñ'.repeat(20050) });
  await withApp({ ocrEngine }, async ({ app, cookie, book }) => {
    const response = await app.ocr(book.id, [testPhoto('x')], { cookie });
    assert.equal(response.status, 200);
    const body = await response.json();
    assert.equal(Array.from(body.data.text).length, 20000);
    assert.equal(body.meta.truncated, true);

  });
});

test('PH-13: Content-Type JSON responde 400 y un Origin distinto responde 403', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const json = await app.request(`/api/books/${book.id}/ocr`, { cookie, body: { photos: [] } });
    assert.equal(json.status, 400);
    assert.equal((await json.json()).error.code, 'VALIDATION_ERROR');

    const origin = await app.ocr(book.id, [testPhoto('x')], { cookie, headers: { Origin: 'http://evil.example' } });
    assert.equal(origin.status, 403);
    assert.equal((await origin.json()).error.code, 'FORBIDDEN');
    assert.equal(app.ocrEngine.calls, 0);

    // multipart is accepted only on this route: another POST keeps requiring JSON.
    const other = await app.ocr(`${book.id}/shelf`, [testPhoto('x')], { cookie });
    assert.notEqual(other.status, 200);
  });
});

test('PH-14: las extracciones no crean archivos nuevos', async () => {
  let attempt = 0;
  const ocrEngine = createFakeOcrEngine({
    handler: () => {
      attempt += 1;
      if (attempt % 2 === 0) throw new Error('fallo simulado');
      return 'texto';
    },
  });
  await withApp({ ocrEngine }, async ({ app, cookie, book }) => {
    const list = async () => (await readdir(app.directory)).filter((name) => !/\.(sqlite|sqlite-wal|sqlite-shm|sqlite-journal)$/.test(name)).sort();
    const cwdBefore = (await readdir(process.cwd())).sort();
    const before = await list();
    for (let i = 0; i < 4; i += 1) await app.ocr(book.id, [testPhoto('x')], { cookie });
    await app.ocr(book.id, [Buffer.from('mala')], { cookie });
    assert.deepEqual(await list(), before);
    assert.deepEqual((await readdir(process.cwd())).sort(), cwdBefore);
  });
});

test('PH-25: la solicitud 11 en 15 minutos responde 429 y el motor no se invoca', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    for (let i = 0; i < 10; i += 1) {
      const response = await app.ocr(book.id, [testPhoto('x')], { cookie });
      assert.equal(response.status, 200, `solicitud ${i + 1}`);
    }
    assert.equal(app.ocrEngine.calls, 10);
    const limited = await app.ocr(book.id, [testPhoto('x')], { cookie });
    assert.equal(limited.status, 429);
    const { error } = await limited.json();
    assert.equal(error.code, 'RATE_LIMITED');
    assert.equal(error.message, 'Demasiados intentos de digitalización. Espere unos minutos.');
    assert.equal(app.ocrEngine.calls, 10);
  });
});

// ---- Part 2: PUT /api/books/:id/scanned-text/:section (SPEC-003 §6.2) ----

test('PH-15: guardar en index responde 200 con el texto recortado y coverText sin cambios; persiste tras reabrir', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const response = await save(app, cookie, book.id, 'index', { text: '  Capítulo 1\nCapítulo 2  ' });
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: { indexText: 'Capítulo 1\nCapítulo 2', coverText: null } });

    await app.restart();
    const { cookie: again } = await app.login();
    const after = await save(app, again, book.id, 'index', { text: 'Capítulo 1\nCapítulo 2' });
    assert.equal(after.status, 200);
    assert.deepEqual(texts(app, book.id), { indexText: 'Capítulo 1\nCapítulo 2', coverText: null });
  });
});

test('PH-16: index y cover son independientes', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await save(app, cookie, book.id, 'index', { text: 'índice' });
    const response = await save(app, cookie, book.id, 'cover', { text: 'portada' });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { indexText: 'índice', coverText: 'portada' });
    assert.deepEqual(texts(app, book.id), { indexText: 'índice', coverText: 'portada' });
  });
});

test('PH-17: guardar sobre una sección con texto lo reemplaza por completo', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await save(app, cookie, book.id, 'index', { text: 'texto largo anterior' });
    const response = await save(app, cookie, book.id, 'index', { text: 'nuevo' });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { indexText: 'nuevo', coverText: null });
  });
});

test('PH-18: texto ausente, nulo, vacío, solo espacios o que no es texto responde 400 y nada cambia', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await save(app, cookie, book.id, 'index', { text: 'original' });
    const before = bookRow(app, book.id);
    const empty = 'El texto no puede estar vacío.';
    const cases = [
      [{}, empty], [{ text: null }, empty], [{ text: '' }, empty], [{ text: ' \n\t ' }, empty],
      [{ text: 5 }, 'El texto no es válido.'], [{ text: { a: 1 } }, 'El texto no es válido.'], [{ text: ['a'] }, 'El texto no es válido.'],
      [[], empty],
    ];
    for (const [body, message] of cases) {
      const response = await save(app, cookie, book.id, 'index', body);
      assert.equal(response.status, 400, JSON.stringify(body));
      const { error } = await response.json();
      assert.equal(error.code, 'VALIDATION_ERROR');
      assert.equal(error.fields.text, message, JSON.stringify(body));
    }
    // A JSON value that is not an object is refused by the JSON reader itself.
    assert.equal((await save(app, cookie, book.id, 'index', 'texto')).status, 400);
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-19: 20000 caracteres se aceptan y 20001 responden 400', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const ok = await save(app, cookie, book.id, 'cover', { text: 'ñ'.repeat(20000) });
    assert.equal(ok.status, 200);
    const tooLong = await save(app, cookie, book.id, 'cover', { text: 'ñ'.repeat(20001) });
    assert.equal(tooLong.status, 400);
    assert.equal((await tooLong.json()).error.fields.text, 'El texto no puede superar 20000 caracteres.');
    assert.equal(Array.from(texts(app, book.id).coverText).length, 20000);
  });
});

test('PH-20: conserva los saltos internos, convierte \\r\\n en \\n y quita los espacios de los extremos', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const response = await save(app, cookie, book.id, 'index', { text: '\n  uno\r\ndos\n\ntres  \r\n' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.indexText, 'uno\ndos\n\ntres');
  });
});

test('PH-21: una sección distinta de index y cover responde 404 y nada cambia', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const before = bookRow(app, book.id);
    for (const section of ['indice', 'INDEX', 'portada', 'title', '0']) {
      const response = await save(app, cookie, book.id, section, { text: 'x' });
      assert.equal(response.status, 404, section);
      const { error } = await response.json();
      assert.equal(error.code, 'NOT_FOUND');
      assert.equal(error.message, 'La sección no existe.');
    }
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-22: un libro inexistente responde 404 aun con el cuerpo inválido', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    for (const id of [book.id + 100, 'abc', '0', '-1', '1.5']) {
      for (const body of [{ text: 'x' }, {}, { text: 5 }]) {
        const response = await save(app, cookie, id, 'index', body);
        assert.equal(response.status, 404, `${id} ${JSON.stringify(body)}`);
        assert.equal((await response.json()).error.message, 'El libro no existe.');
      }
    }
    // The book check comes before the section check.
    assert.equal((await save(app, cookie, book.id + 100, 'otra', { text: 'x' })).status, 404);
  });
});

test('PH-23: el mismo texto no cambia updatedAt; un texto distinto lo cambia y no toca createdAt', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await save(app, cookie, book.id, 'index', { text: 'uno' });
    const first = bookRow(app, book.id);
    await new Promise((resolve) => setTimeout(resolve, 5));

    assert.equal((await save(app, cookie, book.id, 'index', { text: '  uno  ' })).status, 200);
    assert.equal(bookRow(app, book.id).updated_at, first.updated_at);

    assert.equal((await save(app, cookie, book.id, 'index', { text: 'dos' })).status, 200);
    const changed = bookRow(app, book.id);
    assert.notEqual(changed.updated_at, first.updated_at);
    assert.equal(changed.created_at, first.created_at);
  });
});

test('PH-24: un cuerpo de unos 100 kB se acepta al guardar y se rechaza en otra ruta', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const body = { text: '𝒜'.repeat(20000), padding: 'x'.repeat(20000) };
    assert.ok(Buffer.byteLength(JSON.stringify(body)) > 100 * 1000);
    const ok = await save(app, cookie, book.id, 'index', body);
    assert.equal(ok.status, 200);
    assert.equal(Array.from(texts(app, book.id).indexText).length, 20000);

    const other = await app.request(`/api/books/${book.id}`, {
      method: 'PUT',
      cookie,
      body: { title: 'x', author: 'y', quantity: 1, padding: 'x'.repeat(100 * 1000) },
    });
    assert.equal(other.status, 400);
    const { error } = await other.json();
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.equal(error.fields, undefined);

    // Over 128 kB is also rejected on the save route.
    const huge = await save(app, cookie, book.id, 'cover', { text: 'x', padding: 'x'.repeat(130 * 1024) });
    assert.equal(huge.status, 400);
  });
});

test('PH-26: guardar rechaza JSON mal formado, Origin distinto y Content-Type que no es JSON', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const before = bookRow(app, book.id);
    const malformed = await save(app, cookie, book.id, 'index', undefined, { rawBody: '{"text":' });
    assert.equal(malformed.status, 400);

    const origin = await save(app, cookie, book.id, 'index', { text: 'x' }, { headers: { Origin: 'http://evil.example' } });
    assert.equal(origin.status, 403);

    const type = await save(app, cookie, book.id, 'index', undefined, { rawBody: 'text=x', headers: { 'Content-Type': 'text/plain' } });
    assert.equal(type.status, 400);
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-27: un texto con marcas HTML se guarda y se devuelve como texto', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const html = '<script>alert("x")</script> <b>negrita</b> \'; DROP TABLE books; --';
    const response = await save(app, cookie, book.id, 'index', { text: html });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.indexText, html);
    assert.equal(texts(app, book.id).indexText, html);
  });
});

test('PH-28: la búsqueda no encuentra un libro por una palabra que solo está en el texto digitalizado', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await save(app, cookie, book.id, 'index', { text: 'palabrarara solo en el índice' });
    const response = await app.request('/api/books?q=palabrarara', { method: 'GET' });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, []);
  });
});

test('PH-29: eliminar un libro con texto de índice y de portada no deja ninguna fila', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await save(app, cookie, book.id, 'index', { text: 'índice' });
    await save(app, cookie, book.id, 'cover', { text: 'portada' });
    const response = await app.request(`/api/books/${book.id}`, { method: 'DELETE', cookie });
    assert.equal(response.status, 204);
    assert.equal(app.db.prepare('SELECT COUNT(*) AS n FROM books WHERE id = ?').get(book.id).n, 0);
    assert.equal((await save(app, cookie, book.id, 'index', { text: 'x' })).status, 404);
  });
});
