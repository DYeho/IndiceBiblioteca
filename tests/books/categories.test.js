import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from '../test-app.js';
import { normalizeText } from '../../src/utils/normalize-text.js';

// HU-009: categories (SPEC-003 §6.4 to §6.9), cases PJ-01 to PJ-29 of §9.4.
// The read cases insert their data with SQL so they do not depend on the write routes.

async function withApp(run) {
  const app = await createTestApp();
  try {
    const { cookie } = await app.login();
    await run({ app, cookie });
  } finally {
    await app.close();
  }
}

const get = (app, path, cookie) => app.request(path, { method: 'GET', cookie });

async function createBook(app, cookie, { title, author, quantity = 1, shelfLabel }) {
  const response = await app.request('/api/books', { cookie, body: { title, author, quantity } });
  assert.equal(response.status, 201);
  const { data } = await response.json();
  if (shelfLabel) {
    const shelf = await app.request(`/api/books/${data.id}/shelf`, { method: 'PUT', cookie, body: { shelfLabel } });
    assert.equal(shelf.status, 200);
  }
  return data;
}

function createCategory(app, name) {
  const { lastInsertRowid } = app.db
    .prepare('INSERT INTO categories (name, name_normalized) VALUES (?, ?)')
    .run(name, normalizeText(name));
  return Number(lastInsertRowid);
}

function assign(app, bookId, ...categoryIds) {
  const insert = app.db.prepare('INSERT INTO book_categories (book_id, category_id) VALUES (?, ?)');
  for (const categoryId of categoryIds) insert.run(bookId, categoryId);
}

test('PJ-02: sin sesión, la lista de categorías y el filtro responden 200', async () => {
  await withApp(async ({ app }) => {
    const id = createCategory(app, 'Novela');
    assert.equal((await get(app, '/api/categories')).status, 200);
    assert.equal((await get(app, `/api/categories/${id}/books`)).status, 200);
  });
});

test('PJ-02: con sesión y sin ella la respuesta es la misma', async () => {
  await withApp(async ({ app, cookie }) => {
    const id = createCategory(app, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, id);
    for (const path of ['/api/categories', `/api/categories/${id}/books`]) {
      const anonymous = await (await get(app, path)).json();
      const withSession = await (await get(app, path, cookie)).json();
      assert.deepEqual(withSession, anonymous);
    }
  });
});

test('PJ-20: sin categorías responde 200 con lista vacía y total 0', async () => {
  await withApp(async ({ app }) => {
    const response = await get(app, '/api/categories');
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: [], meta: { total: 0 } });
  });
});

test('PJ-20: todas las categorías, también sin libros, ordenadas por nombre normalizado e id', async () => {
  await withApp(async ({ app, cookie }) => {
    const zoologia = createCategory(app, 'Zoología');
    const arte = createCategory(app, 'arte');
    const ciencias = createCategory(app, 'Ciencias');
    const algebra = createCategory(app, 'Álgebra');
    const book = await createBook(app, cookie, { title: 'Cosmos', author: 'Carl Sagan' });
    assign(app, book.id, ciencias);

    const { data, meta } = await (await get(app, '/api/categories')).json();
    assert.deepEqual(data, [
      { id: algebra, name: 'Álgebra' },
      { id: arte, name: 'arte' },
      { id: ciencias, name: 'Ciencias' },
      { id: zoologia, name: 'Zoología' },
    ]);
    assert.equal(meta.total, 4);
  });
});

test('PJ-21: solo los libros de la categoría, con sus campos, en orden y con meta', async () => {
  await withApp(async ({ app, cookie }) => {
    const novela = createCategory(app, 'Novela');
    const poesia = createCategory(app, 'Poesía');
    const b1 = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar', quantity: 2, shelfLabel: 'B-1' });
    const b2 = await createBook(app, cookie, { title: 'Ávila', author: 'Autor Uno' });
    const b3 = await createBook(app, cookie, { title: 'avila', author: 'Autor Cero' });
    const other = await createBook(app, cookie, { title: 'Veinte poemas', author: 'Pablo Neruda' });
    assign(app, b1.id, novela);
    assign(app, b2.id, novela);
    assign(app, b3.id, novela);
    assign(app, other.id, poesia);

    const response = await get(app, `/api/categories/${novela}/books`);
    assert.equal(response.status, 200);
    const { data, meta } = await response.json();
    // Orden: title_normalized, author_normalized, id ("avila"/"autor cero" antes de "avila"/"autor uno").
    assert.deepEqual(data, [
      { id: b3.id, title: 'avila', author: 'Autor Cero', quantity: 1, shelfLabel: null },
      { id: b2.id, title: 'Ávila', author: 'Autor Uno', quantity: 1, shelfLabel: null },
      { id: b1.id, title: 'Rayuela', author: 'Julio Cortázar', quantity: 2, shelfLabel: 'B-1' },
    ]);
    assert.deepEqual(meta, { total: 3, category: { id: novela, name: 'Novela' } });
    for (const book of data) {
      assert.deepEqual(Object.keys(book).sort(), ['author', 'id', 'quantity', 'shelfLabel', 'title']);
    }
  });
});

test('PJ-22: un libro agotado y uno sin estante aparecen con sus datos', async () => {
  await withApp(async ({ app, cookie }) => {
    const id = createCategory(app, 'Historia');
    const soldOut = await createBook(app, cookie, { title: 'Agotado', author: 'Autor', shelfLabel: 'C-3' });
    await app.request(`/api/books/${soldOut.id}`, { method: 'PUT', cookie, body: { title: 'Agotado', author: 'Autor', quantity: 0 } });
    const noShelf = await createBook(app, cookie, { title: 'Sin estante', author: 'Autor' });
    assign(app, soldOut.id, id);
    assign(app, noShelf.id, id);

    const { data } = await (await get(app, `/api/categories/${id}/books`)).json();
    assert.deepEqual(data.map(({ title, quantity, shelfLabel }) => ({ title, quantity, shelfLabel })), [
      { title: 'Agotado', quantity: 0, shelfLabel: 'C-3' },
      { title: 'Sin estante', quantity: 1, shelfLabel: null },
    ]);
  });
});

test('PJ-23: una categoría sin libros responde 200, lista vacía y total 0', async () => {
  await withApp(async ({ app }) => {
    const id = createCategory(app, 'Vacía');
    const response = await get(app, `/api/categories/${id}/books`);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: [], meta: { total: 0, category: { id, name: 'Vacía' } } });
  });
});

test('PJ-24: categoría inexistente o id inválido responde 404 «La categoría no existe.»', async () => {
  await withApp(async ({ app }) => {
    createCategory(app, 'Novela');
    for (const id of ['999', 'abc', '0', '-1', '1.5', '01', '1e3']) {
      const response = await get(app, `/api/categories/${id}/books`);
      assert.equal(response.status, 404, id);
      assert.deepEqual(await response.json(), { error: { code: 'NOT_FOUND', message: 'La categoría no existe.' } });
    }
  });
});

test('PJ-25: un libro con varias categorías aparece una vez en el filtro de cada una', async () => {
  await withApp(async ({ app, cookie }) => {
    const a = createCategory(app, 'Aventura');
    const b = createCategory(app, 'Clásicos');
    const book = await createBook(app, cookie, { title: 'La isla del tesoro', author: 'R. L. Stevenson' });
    assign(app, book.id, a, b);
    for (const id of [a, b]) {
      const { data, meta } = await (await get(app, `/api/categories/${id}/books`)).json();
      assert.deepEqual(data.map((item) => item.id), [book.id]);
      assert.equal(meta.total, 1);
    }
  });
});

test('PJ-26: tras eliminar un libro desaparece del filtro y la categoría sigue existiendo', async () => {
  await withApp(async ({ app, cookie }) => {
    const id = createCategory(app, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, id);
    assert.equal((await app.request(`/api/books/${book.id}`, { method: 'DELETE', cookie })).status, 204);

    const { data, meta } = await (await get(app, `/api/categories/${id}/books`)).json();
    assert.deepEqual(data, []);
    assert.equal(meta.total, 0);
    assert.deepEqual((await (await get(app, '/api/categories')).json()).data, [{ id, name: 'Novela' }]);
  });
});

test('PJ-27: la búsqueda por título o autor no cambia: el nombre de una categoría no devuelve libros', async () => {
  await withApp(async ({ app, cookie }) => {
    const id = createCategory(app, 'Astronomía');
    const book = await createBook(app, cookie, { title: 'Cosmos', author: 'Carl Sagan' });
    assign(app, book.id, id);
    const response = await get(app, `/api/books?q=${encodeURIComponent('astronomia')}`);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, []);
  });
});

test('PJ-29 (lectura): un nombre con marcas HTML se devuelve como texto, sin cambios', async () => {
  await withApp(async ({ app }) => {
    const id = createCategory(app, '<b>Ciencia</b>');
    const { data } = await (await get(app, '/api/categories')).json();
    assert.deepEqual(data, [{ id, name: '<b>Ciencia</b>' }]);
    const { meta } = await (await get(app, `/api/categories/${id}/books`)).json();
    assert.equal(meta.category.name, '<b>Ciencia</b>');
  });
});

// ---------------------------------------------------------------------------------------------
// Writing: create, rename, delete and assign categories (SPEC-003 §6.5 to §6.7 and §6.9).

const OLD_DATE = '2020-01-01T00:00:00.000Z';
const post = (app, cookie, body) => app.request('/api/categories', { method: 'POST', cookie, body });
const put = (app, cookie, id, body) => app.request(`/api/categories/${id}`, { method: 'PUT', cookie, body });
const remove = (app, cookie, id) => app.request(`/api/categories/${id}`, { method: 'DELETE', cookie });
const setCategories = (app, cookie, bookId, categoryIds) =>
  app.request(`/api/books/${bookId}/categories`, { method: 'PUT', cookie, body: { categoryIds } });
const categoryRows = (app) => app.db.prepare('SELECT id, name FROM categories ORDER BY id').all();
const linkRows = (app) => app.db.prepare('SELECT book_id, category_id FROM book_categories ORDER BY book_id, category_id').all();
const bookRow = (app, id) => app.db.prepare('SELECT * FROM books WHERE id = ?').get(id);
const detailCategories = async (app, bookId) =>
  (await (await get(app, `/api/books/${bookId}/details`)).json()).data.categories;

async function created(app, cookie, name) {
  const response = await post(app, cookie, { name });
  assert.equal(response.status, 201);
  return (await response.json()).data;
}

async function expectError(response, status, code, fields) {
  assert.equal(response.status, status);
  const body = await response.json();
  assert.equal(body.error.code, code);
  if (fields) assert.deepEqual(body.error.fields, fields);
  return body;
}

test('PJ-01: sin sesión, crear, renombrar, eliminar y asignar responden 401 y nada cambia', async () => {
  await withApp(async ({ app, cookie }) => {
    const id = createCategory(app, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, id);
    const before = { categories: categoryRows(app), links: linkRows(app) };

    await expectError(await post(app, undefined, { name: 'Poesía' }), 401, 'UNAUTHENTICATED');
    await expectError(await put(app, undefined, id, { name: 'Cuento' }), 401, 'UNAUTHENTICATED');
    await expectError(await remove(app, undefined, id), 401, 'UNAUTHENTICATED');
    await expectError(await setCategories(app, undefined, book.id, []), 401, 'UNAUTHENTICATED');
    // The session is checked first: a malformed body or another origin still answer 401.
    const hostile = { rawBody: '{', headers: { Origin: 'http://other.example', 'Content-Type': 'text/plain' } };
    await expectError(await app.request('/api/categories', { ...hostile }), 401, 'UNAUTHENTICATED');
    await expectError(await app.request(`/api/books/${book.id}/categories`, { method: 'PUT', ...hostile }), 401, 'UNAUTHENTICATED');

    assert.deepEqual({ categories: categoryRows(app), links: linkRows(app) }, before);
  });
});

test('PJ-03: crear con nombre válido responde 201 con el nombre recortado y persiste', async () => {
  await withApp(async ({ app, cookie }) => {
    const response = await post(app, cookie, { name: '  Novela  ' });
    assert.equal(response.status, 201);
    const { data } = await response.json();
    assert.deepEqual(Object.keys(data).sort(), ['id', 'name']);
    assert.equal(data.name, 'Novela');
    assert.deepEqual((await (await get(app, '/api/categories')).json()).data, [data]);
    await app.restart();
    assert.deepEqual((await (await get(app, '/api/categories')).json()).data, [data]);
  });
});

test('PJ-04: nombres inválidos responden 400 con fields.name; 50 caracteres sí, 51 no', async () => {
  await withApp(async ({ app, cookie }) => {
    const required = { name: 'El nombre de la categoría es obligatorio.' };
    const notText = { name: 'El nombre de la categoría debe ser texto.' };
    const cases = [
      [{}, required],
      [{ name: null }, required],
      [{ name: '' }, required],
      [{ name: '   ' }, required],
      [{ name: '\u0301' }, required],
      [{ name: 12 }, notText],
      [{ name: ['Novela'] }, notText],
      [{ name: 'a'.repeat(51) }, { name: 'El nombre de la categoría no puede superar 50 caracteres.' }],
    ];
    for (const [body, fields] of cases) {
      await expectError(await post(app, cookie, body), 400, 'VALIDATION_ERROR', fields);
    }
    assert.deepEqual(categoryRows(app), []);
    assert.equal((await created(app, cookie, 'ñ'.repeat(50))).name, 'ñ'.repeat(50));
  });
});

test('PJ-05: una categoría repetida con otras mayúsculas, tildes o espacios responde 409 y no se crea', async () => {
  await withApp(async ({ app, cookie }) => {
    await created(app, cookie, 'Ciencia Ficción');
    for (const name of ['ciencia ficcion', 'CIENCIA  FICCIÓN', '  Ciencia Ficcion ']) {
      const body = await expectError(await post(app, cookie, { name }), 409, 'CONFLICT');
      assert.equal(body.error.message, 'Esa categoría ya existe.');
    }
    assert.equal(categoryRows(app).length, 1);
  });
});

test('PJ-06: mayúsculas y espacios internos se guardan tal como se escriben', async () => {
  await withApp(async ({ app, cookie }) => {
    assert.equal((await created(app, cookie, ' Ciencia  Ficción ')).name, 'Ciencia  Ficción');
    assert.equal(categoryRows(app)[0].name, 'Ciencia  Ficción');
  });
});

test('PJ-07: renombrar responde 200 y los libros muestran el nombre nuevo', async () => {
  await withApp(async ({ app, cookie }) => {
    const category = await created(app, cookie, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, category.id);
    const response = await put(app, cookie, category.id, { name: ' Novela latinoamericana ' });
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data, { id: category.id, name: 'Novela latinoamericana' });
    assert.deepEqual(await detailCategories(app, book.id), [{ id: category.id, name: 'Novela latinoamericana' }]);
  });
});

test('PJ-08: renombrar al nombre de otra responde 409; a su propio nombre con otras mayúsculas o tildes, 200', async () => {
  await withApp(async ({ app, cookie }) => {
    const historia = await created(app, cookie, 'Historia');
    const poesia = await created(app, cookie, 'Poesia');
    await expectError(await put(app, cookie, poesia.id, { name: 'HISTORIA' }), 409, 'CONFLICT');
    for (const name of ['Poesia', 'Poesía', 'POESÍA']) {
      const response = await put(app, cookie, poesia.id, { name });
      assert.equal(response.status, 200);
      assert.deepEqual((await response.json()).data, { id: poesia.id, name });
    }
    assert.deepEqual(categoryRows(app), [historia, { id: poesia.id, name: 'POESÍA' }]);
  });
});

test('PJ-09: renombrar con nombre inválido responde 400; una categoría inexistente, 404 aun con cuerpo inválido', async () => {
  await withApp(async ({ app, cookie }) => {
    const category = await created(app, cookie, 'Novela');
    await expectError(await put(app, cookie, category.id, { name: '  ' }), 400, 'VALIDATION_ERROR', {
      name: 'El nombre de la categoría es obligatorio.',
    });
    await expectError(await put(app, cookie, category.id, { name: 'a'.repeat(51) }), 400, 'VALIDATION_ERROR');
    for (const id of [999, 'abc', 0, -1, '1.5']) {
      const body = await expectError(await put(app, cookie, id, { name: '' }), 404, 'NOT_FOUND');
      assert.equal(body.error.message, 'La categoría no existe.');
    }
    assert.deepEqual(categoryRows(app), [category]);
  });
});

test('PJ-10: eliminar responde 204; desaparece de la lista y de los libros, que conservan sus datos', async () => {
  await withApp(async ({ app, cookie }) => {
    const novela = await created(app, cookie, 'Novela');
    const clasicos = await created(app, cookie, 'Clásicos');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar', shelfLabel: 'A-1' });
    assign(app, book.id, novela.id, clasicos.id);
    app.db.prepare('UPDATE books SET updated_at = ? WHERE id = ?').run(OLD_DATE, book.id);
    const before = bookRow(app, book.id);

    const response = await remove(app, cookie, novela.id);
    assert.equal(response.status, 204);
    assert.equal(await response.text(), '');
    assert.deepEqual((await (await get(app, '/api/categories')).json()).data, [clasicos]);
    assert.deepEqual(await detailCategories(app, book.id), [clasicos]);
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PJ-11: eliminar una categoría inexistente, ya eliminada o con id inválido responde 404', async () => {
  await withApp(async ({ app, cookie }) => {
    const category = await created(app, cookie, 'Novela');
    const other = await created(app, cookie, 'Poesía');
    assert.equal((await remove(app, cookie, category.id)).status, 204);
    for (const id of [category.id, 999, 'abc', 0, -1, '1.5']) {
      const body = await expectError(await remove(app, cookie, id), 404, 'NOT_FOUND');
      assert.equal(body.error.message, 'La categoría no existe.');
    }
    await expectError(await app.request('/api/categories', { method: 'DELETE', cookie }), 404, 'NOT_FOUND');
    assert.deepEqual(categoryRows(app), [other]);
  });
});

test('PJ-12: asignar dos categorías responde 200 con ambas, se ven en details y persisten', async () => {
  await withApp(async ({ app, cookie }) => {
    const poesia = await created(app, cookie, 'Poesía');
    const clasicos = await created(app, cookie, 'Clásicos');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    const response = await setCategories(app, cookie, book.id, [poesia.id, clasicos.id]);
    assert.equal(response.status, 200);
    const expected = [clasicos, poesia];
    assert.deepEqual(await response.json(), { data: { categories: expected } });
    assert.deepEqual(await detailCategories(app, book.id), expected);
    await app.restart();
    assert.deepEqual(await detailCategories(app, book.id), expected);
  });
});

test('PJ-13: asignar [3] a un libro con [1, 2] deja únicamente [3]', async () => {
  await withApp(async ({ app, cookie }) => {
    const [a, b, c] = [await created(app, cookie, 'A'), await created(app, cookie, 'B'), await created(app, cookie, 'C')];
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assert.equal((await setCategories(app, cookie, book.id, [a.id, b.id])).status, 200);
    const response = await setCategories(app, cookie, book.id, [c.id]);
    assert.deepEqual((await response.json()).data.categories, [c]);
    assert.deepEqual(linkRows(app), [{ book_id: book.id, category_id: c.id }]);
  });
});

test('PJ-14: asignar [] deja el libro sin categorías y fuera de todos los filtros', async () => {
  await withApp(async ({ app, cookie }) => {
    const category = await created(app, cookie, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, category.id);
    const response = await setCategories(app, cookie, book.id, []);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { data: { categories: [] } });
    assert.deepEqual(await detailCategories(app, book.id), []);
    assert.deepEqual((await (await get(app, `/api/categories/${category.id}/books`)).json()).data, []);
  });
});

test('PJ-15: [1, 1, 2] se trata como [1, 2]', async () => {
  await withApp(async ({ app, cookie }) => {
    const a = await created(app, cookie, 'A');
    const b = await created(app, cookie, 'B');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    const response = await setCategories(app, cookie, book.id, [a.id, a.id, b.id]);
    assert.equal(response.status, 200);
    assert.deepEqual((await response.json()).data.categories, [a, b]);
  });
});

test('PJ-16: diez categorías responde 200; once, 400 con fields.categoryIds', async () => {
  await withApp(async ({ app, cookie }) => {
    const ids = [];
    for (let i = 0; i < 11; i += 1) ids.push((await created(app, cookie, `Categoría ${String(i).padStart(2, '0')}`)).id);
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assert.equal((await setCategories(app, cookie, book.id, ids.slice(0, 10))).status, 200);
    await expectError(await setCategories(app, cookie, book.id, ids), 400, 'VALIDATION_ERROR', {
      categoryIds: 'Un libro puede tener como máximo 10 categorías.',
    });
    assert.equal(linkRows(app).length, 10);
  });
});

test('PJ-17: categoryIds ausente, que no es lista o con elementos inválidos responde 400 y nada cambia', async () => {
  await withApp(async ({ app, cookie }) => {
    const category = await created(app, cookie, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, category.id);
    const notList = { categoryIds: 'Las categorías deben enviarse como una lista.' };
    const invalid = { categoryIds: 'Las categorías seleccionadas no son válidas.' };
    const request = (body) => app.request(`/api/books/${book.id}/categories`, { method: 'PUT', cookie, body });
    for (const body of [{}, { categoryIds: null }, { categoryIds: '1' }, { categoryIds: { 0: 1 } }, [1]]) {
      await expectError(await request(body), 400, 'VALIDATION_ERROR', notList);
    }
    for (const element of ['1', 1.5, 0, -1, null, true, [1]]) {
      await expectError(await request({ categoryIds: [category.id, element] }), 400, 'VALIDATION_ERROR', invalid);
    }
    assert.deepEqual(linkRows(app), [{ book_id: book.id, category_id: category.id }]);
  });
});

test('PJ-18: una categoría inexistente responde 400 y no se guarda nada; el libro inexistente prevalece con 404', async () => {
  await withApp(async ({ app, cookie }) => {
    const a = await created(app, cookie, 'A');
    const b = await created(app, cookie, 'B');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, a.id);
    await expectError(await setCategories(app, cookie, book.id, [b.id, 999]), 400, 'VALIDATION_ERROR', {
      categoryIds: 'Alguna de las categorías seleccionadas ya no existe.',
    });
    assert.deepEqual(linkRows(app), [{ book_id: book.id, category_id: a.id }]);
    for (const id of [999, 'abc', 0]) {
      const body = await expectError(
        await app.request(`/api/books/${id}/categories`, { method: 'PUT', cookie, body: { categoryIds: 'x' } }),
        404,
        'NOT_FOUND',
      );
      assert.equal(body.error.message, 'El libro no existe.');
    }
  });
});

test('PJ-19: asignar categorías no modifica los demás datos del libro ni su updatedAt', async () => {
  await withApp(async ({ app, cookie }) => {
    const category = await created(app, cookie, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar', shelfLabel: 'B-2' });
    app.db.prepare('UPDATE books SET updated_at = ? WHERE id = ?').run(OLD_DATE, book.id);
    const before = bookRow(app, book.id);
    assert.equal((await setCategories(app, cookie, book.id, [category.id])).status, 200);
    assert.equal((await setCategories(app, cookie, book.id, [])).status, 200);
    assert.deepEqual(bookRow(app, book.id), before);
  });
});

test('PJ-28: en las rutas de modificación, JSON mal formado 400, otro Origin 403 y Content-Type no JSON 400', async () => {
  await withApp(async ({ app, cookie }) => {
    const category = await created(app, cookie, 'Novela');
    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    const routes = [
      ['POST', '/api/categories', { name: 'Poesía' }],
      ['PUT', `/api/categories/${category.id}`, { name: 'Poesía' }],
      ['DELETE', `/api/categories/${category.id}`, undefined],
      ['PUT', `/api/books/${book.id}/categories`, { categoryIds: [category.id] }],
    ];
    for (const [method, path, body] of routes) {
      if (body !== undefined) {
        await expectError(await app.request(path, { method, cookie, rawBody: '{"name":' }), 400, 'VALIDATION_ERROR');
      }
      for (const headers of [{ Origin: 'http://other.example' }, { Origin: undefined, Referer: undefined }]) {
        await expectError(await app.request(path, { method, cookie, body, headers }), 403, 'FORBIDDEN');
      }
      await expectError(
        await app.request(path, { method, cookie, body, headers: { 'Content-Type': 'text/plain' } }),
        400,
        'VALIDATION_ERROR',
      );
    }
    assert.deepEqual(categoryRows(app), [category]);
    assert.deepEqual(linkRows(app), []);
  });
});

test('PJ-29: un nombre con marcas HTML se guarda y se devuelve como texto, sin cambios', async () => {
  await withApp(async ({ app, cookie }) => {
    const name = '<img src=x onerror=alert(1)>';
    const category = await created(app, cookie, name);
    assert.equal(category.name, name);
    assert.equal(categoryRows(app)[0].name, name);
    const renamed = await put(app, cookie, category.id, { name: '<script>x</script>' });
    assert.equal((await renamed.json()).data.name, '<script>x</script>');
  });
});
