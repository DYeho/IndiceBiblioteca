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
      body: { title: 'Cien años de soledad', author: 'Gabriel García Márquez', quantity: 1 },
    });
    assert.equal(created.status, 201);
    const { data: book } = await created.json();
    await run({ app, cookie, book });
  } finally {
    await app.close();
  }
}

const bookRow = (app, id) => app.db.prepare('SELECT * FROM books WHERE id = ?').get(id);

test('PH-01: sin sesión responde 401 y el motor no se invoca', async () => {
  await withApp({}, async ({ app, book }) => {
    const before = bookRow(app, book.id);
    const response = await app.ocr(book.id, [testPhoto('hola')]);
    assert.equal(response.status, 401);
    assert.equal((await response.json()).error.code, 'UNAUTHENTICATED');
    assert.equal(app.ocrEngine.calls, 0);
    assert.deepEqual(bookRow(app, book.id), before);
    
    // La ruta de guardado también exige sesión (PUT .../scanned-text/index).
    const put = await app.request(`/api/books/${book.id}/scanned-text/index`, { method: 'PUT', body: { text: 'hola' } });
    assert.equal(put.status, 401);
    assert.equal((await put.json()).error.code, 'UNAUTHENTICATED');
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


// HU-008, Parte 2: PUT /api/books/:id/scanned-text/:section (SPEC-003 §6.2, casos PH-15 a PH-24 y PH-26 a PH-29).
// Siempre se lee el cuerpo de cada respuesta: así la conexión queda libre y el servidor cierra sin esperar.

const putText = (app, cookie, id, section, body, options = {}) =>
  app.request(`/api/books/${id}/scanned-text/${section}`, { method: 'PUT', body, cookie, ...options });

test('PH-15: guardar el índice lo recorta, deja la portada igual y persiste tras reabrir la base', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const response = await putText(app, cookie, book.id, 'index', { text: '  Capítulo 1: La niña  ' });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { indexText: 'Capítulo 1: La niña', coverText: null });

    await app.restart();
    const row = bookRow(app, book.id);
    assert.equal(row.index_text, 'Capítulo 1: La niña');
    assert.equal(row.cover_text, null);
  });
});

test('PH-16: la portada se guarda aparte y las dos secciones son independientes', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const index = await putText(app, cookie, book.id, 'index', { text: 'Índice' });
    assert.equal(index.status, 200);
    await index.json();

    const cover = await putText(app, cookie, book.id, 'cover', { text: 'Portada' });
    assert.equal(cover.status, 200);
    assert.deepEqual((await cover.json()).data, { indexText: 'Índice', coverText: 'Portada' });

    const row = bookRow(app, book.id);
    assert.equal(row.index_text, 'Índice');
    assert.equal(row.cover_text, 'Portada');
  });
});

test('PH-17: guardar sobre una sección con texto la reemplaza por completo', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await (await putText(app, cookie, book.id, 'index', { text: 'texto viejo, más largo' })).json();
    const response = await putText(app, cookie, book.id, 'index', { text: 'nuevo' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.indexText, 'nuevo');
    assert.equal(bookRow(app, book.id).index_text, 'nuevo');
  });
});

test('PH-18: texto ausente, nulo, vacío o solo espacios responde 400; otros tipos también; nada cambia', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const before = bookRow(app, book.id);
    for (const body of [{}, { text: null }, { text: '' }, { text: '  \n\t ' }, []]) {
      const response = await putText(app, cookie, book.id, 'index', body);
      assert.equal(response.status, 400, JSON.stringify(body));
      const { error } = await response.json();
      assert.equal(error.code, 'VALIDATION_ERROR');
      assert.equal(error.fields.text, 'El texto no puede estar vacío.', JSON.stringify(body));
    }
    for (const body of [{ text: 5 }, { text: {} }, { text: ['a'] }, { text: true }]) {
      const response = await putText(app, cookie, book.id, 'index', body);
      assert.equal(response.status, 400, JSON.stringify(body));
      assert.equal((await response.json()).error.fields.text, 'El texto no es válido.', JSON.stringify(body));
    }
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-19: un texto de 20000 caracteres se guarda y uno de 20001 responde 400', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const ok = await putText(app, cookie, book.id, 'index', { text: 'ñ'.repeat(20000) });
    assert.equal(ok.status, 200);
    assert.equal(Array.from((await ok.json()).data.indexText).length, 20000);

    const tooLong = await putText(app, cookie, book.id, 'index', { text: 'ñ'.repeat(20001) });
    assert.equal(tooLong.status, 400);
    assert.equal((await tooLong.json()).error.fields.text, 'El texto no puede superar 20000 caracteres.');
    assert.equal(Array.from(bookRow(app, book.id).index_text).length, 20000);
  });
});

test('PH-20: conserva los saltos internos, pasa \\r\\n a \\n y recorta los extremos', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const response = await putText(app, cookie, book.id, 'index', { text: '  uno\r\ndos\n\ntres  \r\n' });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.indexText, 'uno\ndos\n\ntres');
    assert.equal(bookRow(app, book.id).index_text, 'uno\ndos\n\ntres');
  });
});

test('PH-21: una sección distinta de index y cover responde 404 y nada cambia', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const before = bookRow(app, book.id);
    for (const section of ['foo', 'INDEX', 'indice', 'constructor', '__proto__']) {
      const response = await putText(app, cookie, book.id, section, { text: 'x' });
      assert.equal(response.status, 404, section);
      const { error } = await response.json();
      assert.equal(error.code, 'NOT_FOUND');
      assert.equal(error.message, 'La sección no existe.');
    }
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PH-22: libro inexistente responde 404 aun con cuerpo o sección inválidos', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    for (const id of [book.id + 100, 'abc', '0', '-1', '1.5']) {
      for (const [section, body] of [['index', { text: 'x' }], ['index', {}], ['index', { text: 5 }], ['zzz', {}]]) {
        const response = await putText(app, cookie, id, section, body);
        assert.equal(response.status, 404, `${id} ${section}`);
        const { error } = await response.json();
        assert.equal(error.code, 'NOT_FOUND');
        assert.equal(error.message, 'El libro no existe.');
      }
    }
  });
});

test('PH-23: el mismo texto no cambia updatedAt; uno distinto sí, y createdAt nunca cambia', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await (await putText(app, cookie, book.id, 'index', { text: 'a' })).json();
    const first = bookRow(app, book.id);

    await (await putText(app, cookie, book.id, 'index', { text: 'a' })).json();
    assert.equal(bookRow(app, book.id).updated_at, first.updated_at);

    await (await putText(app, cookie, book.id, 'index', { text: 'b' })).json();
    const changed = bookRow(app, book.id);
    assert.ok(changed.updated_at > first.updated_at);
    assert.equal(changed.created_at, first.created_at);
  });
});

test('PH-24: la ruta de guardado admite unos 100 kB y el resto de /api mantiene 16 kB', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    // 20000 caracteres con tilde escritos como \u00f1: el cuerpo pesa unos 117 kB.
    const rawBody = `{"text":"${'\\u00f1'.repeat(20000)}"}`;
    assert.ok(rawBody.length > 100_000 && rawBody.length < 128 * 1024);

    const ok = await app.request(`/api/books/${book.id}/scanned-text/index`, { method: 'PUT', cookie, rawBody });
    assert.equal(ok.status, 200);
    assert.equal(Array.from((await ok.json()).data.indexText).length, 20000);

    const other = await app.request(`/api/books/${book.id}`, { method: 'PUT', cookie, rawBody });
    assert.equal(other.status, 400);
    const { error } = await other.json();
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.equal(error.fields, undefined);
  });
});

test('PH-26: en el guardado, JSON mal formado 400, Origin distinto 403 y Content-Type no JSON 400', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const malformed = await putText(app, cookie, book.id, 'index', undefined, { rawBody: '{"text":' });
    assert.equal(malformed.status, 400);
    assert.equal((await malformed.json()).error.code, 'VALIDATION_ERROR');

    const origin = await putText(app, cookie, book.id, 'index', { text: 'x' }, { headers: { Origin: 'http://evil.example' } });
    assert.equal(origin.status, 403);
    assert.equal((await origin.json()).error.code, 'FORBIDDEN');

    const contentType = await putText(app, cookie, book.id, 'index', undefined, {
      rawBody: 'text=x',
      headers: { 'Content-Type': 'text/plain' },
    });
    assert.equal(contentType.status, 400);
    assert.equal((await contentType.json()).error.code, 'VALIDATION_ERROR');
    assert.equal(bookRow(app, book.id).index_text, null);
  });
});

test('PH-27: un texto con marcas HTML se guarda y se devuelve sin cambios', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    const html = '<script>alert(1)</script> <b>negrita</b> & "comillas"';
    const response = await putText(app, cookie, book.id, 'cover', { text: html });
    assert.equal(response.status, 200);
    assert.equal((await response.json()).data.coverText, html);
    assert.equal(bookRow(app, book.id).cover_text, html);
  });
});

test('PH-28: la búsqueda no encuentra un libro por una palabra que solo está en su texto digitalizado', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await (await putText(app, cookie, book.id, 'index', { text: 'palabraunica' })).json();
    const response = await app.request('/api/books?q=palabraunica', { method: 'GET', cookie });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, []);
  });
});

test('PH-29: eliminar un libro con texto de índice y de portada no deja ninguna fila', async () => {
  await withApp({}, async ({ app, cookie, book }) => {
    await (await putText(app, cookie, book.id, 'index', { text: 'índice' })).json();
    await (await putText(app, cookie, book.id, 'cover', { text: 'portada' })).json();
    const removed = await app.request(`/api/books/${book.id}`, { method: 'DELETE', cookie });
    assert.equal(removed.status, 204);
    assert.equal(bookRow(app, book.id), undefined);
  });
});