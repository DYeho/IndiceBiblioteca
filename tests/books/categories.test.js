import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from '../test-app.js';
import { normalizeText } from '../../src/utils/normalize-text.js';

// HU-009: public category filter, GET /api/categories and GET /api/categories/:id/books
// (SPEC-003 §6.4 and §6.8). Read cases of §9.4: PJ-02, PJ-20 to PJ-27 and PJ-29 (reading).
// Mutation cases use the public API; read cases may seed categories directly to isolate filtering behavior.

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

test('PJ-01: crear, renombrar y eliminar categorías requiere sesión de Administración', async () => {
  await withApp(async ({ app }) => {
    const cases = [
      ['POST', '/api/categories', { name: 'Novela' }],
      ['PUT', '/api/categories/1', { name: 'Novela' }],
      ['DELETE', '/api/categories/1'],
      ['PUT', '/api/books/1/categories', { categoryIds: [] }],
    ];
    for (const [method, path, body] of cases) {
      const response = await app.request(path, { method, body });
      assert.equal(response.status, 401, `${method} ${path}`);
    }
  });
});

test('PJ-03 a PJ-06: CRUD de categorías normaliza nombres, valida duplicados y cascada asignaciones', async () => {
  await withApp(async ({ app, cookie }) => {
    const first = await app.request('/api/categories', { cookie, body: { name: '  Novela  ' } });
    assert.equal(first.status, 201);
    const { data: category } = await first.json();
    assert.equal(category.name, 'Novela');

    const duplicate = await app.request('/api/categories', { cookie, body: { name: ' NÓVELA ' } });
    assert.equal(duplicate.status, 409);
    const spacedName = await app.request('/api/categories', {
      cookie,
      body: { name: 'Ciencia ficción' },
    });
    assert.equal(spacedName.status, 201);
    const duplicateWithExtraSpaces = await app.request('/api/categories', {
      cookie,
      body: { name: ' CIENCIA   FICCIÓN ' },
    });
    assert.equal(duplicateWithExtraSpaces.status, 409);

    for (const name of ['', '   ', 'x'.repeat(51)]) {
      const response = await app.request('/api/categories', { cookie, body: { name } });
      assert.equal(response.status, 400, JSON.stringify(name));
    }

    const book = await createBook(app, cookie, { title: 'Rayuela', author: 'Julio Cortázar' });
    assign(app, book.id, category.id);
    const renameDuplicate = await app.request(`/api/categories/${category.id}`, {
      method: 'PUT',
      cookie,
      body: { name: 'Ciencia ficción' },
    });
    assert.equal(renameDuplicate.status, 409);
    const missingRename = await app.request('/api/categories/9999', {
      method: 'PUT',
      cookie,
      body: { name: 'No existe' },
    });
    assert.equal(missingRename.status, 404);
    const renamed = await app.request(`/api/categories/${category.id}`, {
      method: 'PUT',
      cookie,
      body: { name: '  Ficción  ' },
    });
    assert.equal(renamed.status, 200);
    assert.deepEqual((await renamed.json()).data, { id: category.id, name: 'Ficción' });
    assert.deepEqual((await (await get(app, `/api/books/${book.id}/details`)).json()).data.categories, [
      { id: category.id, name: 'Ficción' },
    ]);

    const deleted = await app.request(`/api/categories/${category.id}`, { method: 'DELETE', cookie });
    assert.equal(deleted.status, 204);
    assert.equal(app.db.prepare('SELECT 1 FROM books WHERE id = ?').get(book.id) !== undefined, true);
    assert.deepEqual((await (await get(app, `/api/books/${book.id}/details`)).json()).data.categories, []);
  });
});

test('PJ-07 a PJ-10: asignar reemplaza el conjunto, permite vaciarlo y no modifica updated_at', async () => {
  await withApp(async ({ app, cookie }) => {
    const book = await createBook(app, cookie, { title: 'Cosmos', author: 'Carl Sagan' });
    const first = await app.request('/api/categories', { cookie, body: { name: 'Ciencia' } });
    const second = await app.request('/api/categories', { cookie, body: { name: 'Astronomía' } });
    const third = await app.request('/api/categories', { cookie, body: { name: 'Historia' } });
    const ids = await Promise.all([first, second, third].map(async (response) => (await response.json()).data.id));
    const initialUpdatedAt = app.db.prepare('SELECT updated_at FROM books WHERE id = ?').get(book.id).updated_at;

    const assigned = await app.request(`/api/books/${book.id}/categories`, {
      method: 'PUT',
      cookie,
      body: { categoryIds: ids.slice(0, 2) },
    });
    assert.equal(assigned.status, 200);
    assert.deepEqual((await assigned.json()).data.map(({ id }) => id), [ids[1], ids[0]]);
    assert.equal(app.db.prepare('SELECT updated_at FROM books WHERE id = ?').get(book.id).updated_at, initialUpdatedAt);

    const replaced = await app.request(`/api/books/${book.id}/categories`, {
      method: 'PUT',
      cookie,
      body: { categoryIds: [ids[2]] },
    });
    assert.deepEqual((await replaced.json()).data.map(({ id }) => id), [ids[2]]);

    const emptied = await app.request(`/api/books/${book.id}/categories`, {
      method: 'PUT',
      cookie,
      body: { categoryIds: [] },
    });
    assert.equal(emptied.status, 200);
    assert.deepEqual((await emptied.json()).data, []);
    assert.deepEqual((await (await get(app, `/api/books/${book.id}/details`)).json()).data.categories, []);
  });
});

test('PJ-11 a PJ-14: asignación inválida o inexistente no modifica las categorías previas', async () => {
  await withApp(async ({ app, cookie }) => {
    const book = await createBook(app, cookie, { title: 'Cosmos', author: 'Carl Sagan' });
    const category = await app.request('/api/categories', { cookie, body: { name: 'Ciencia' } });
    const categoryId = (await category.json()).data.id;
    await app.request(`/api/books/${book.id}/categories`, {
      method: 'PUT',
      cookie,
      body: { categoryIds: [categoryId] },
    });

    for (const categoryIds of [[categoryId, categoryId], Array.from({ length: 11 }, (_, i) => i + 1)]) {
      const response = await app.request(`/api/books/${book.id}/categories`, {
        method: 'PUT',
        cookie,
        body: { categoryIds },
      });
      assert.equal(response.status, 400);
      assert.deepEqual(
        (await (await get(app, `/api/books/${book.id}/details`)).json()).data.categories.map(({ id }) => id),
        [categoryId],
      );
    }

    const missingCategory = await app.request(`/api/books/${book.id}/categories`, {
      method: 'PUT',
      cookie,
      body: { categoryIds: [categoryId, categoryId + 100] },
    });
    assert.equal(missingCategory.status, 404);
    const missingBook = await app.request('/api/books/9999/categories', {
      method: 'PUT',
      cookie,
      body: { categoryIds: [categoryId] },
    });
    assert.equal(missingBook.status, 404);
    for (const body of [{}, { categoryIds: 'incorrecto' }, { categoryIds: [null] }]) {
      const invalid = await app.request(`/api/books/${book.id}/categories`, {
        method: 'PUT',
        cookie,
        body,
      });
      assert.equal(invalid.status, 400);
    }
    assert.deepEqual(
      (await (await get(app, `/api/books/${book.id}/details`)).json()).data.categories.map(({ id }) => id),
      [categoryId],
    );
  });
});

test('CA-001 y CA-006: categorías y asignaciones persisten al reiniciar el servidor', async () => {
  await withApp(async ({ app, cookie }) => {
    const book = await createBook(app, cookie, { title: 'El Aleph', author: 'Jorge Luis Borges' });
    const categoryResponse = await app.request('/api/categories', {
      cookie,
      body: { name: 'Cuento' },
    });
    const category = (await categoryResponse.json()).data;
    const assignment = await app.request(`/api/books/${book.id}/categories`, {
      method: 'PUT',
      cookie,
      body: { categoryIds: [category.id] },
    });
    assert.equal(assignment.status, 200);

    await app.restart();
    assert.deepEqual((await (await get(app, '/api/categories')).json()).data, [category]);
    assert.deepEqual(
      (await (await get(app, `/api/books/${book.id}/details`)).json()).data.categories,
      [category],
    );
    assert.equal((await get(app, `/api/categories/${category.id}/books`)).status, 200);
  });
});
