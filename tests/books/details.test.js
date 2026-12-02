import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createTestApp } from '../test-app.js';

// HU-007: GET /api/books/:id/details (SPEC-003 §6.3, cases PI-01 to PI-13).

async function withApp(run) {
  const app = await createTestApp();
  try {
    const { cookie } = await app.login();
    const created = await app.request('/api/books', {
      cookie,
      body: { title: 'Cien años de soledad', author: 'Gabriel García Márquez', description: 'Novela', quantity: 3 },
    });
    assert.equal(created.status, 201);
    const { data: book } = await created.json();
    await run({ app, cookie, book });
  } finally {
    await app.close();
  }
}

const details = (app, id, cookie) => app.request(`/api/books/${id}/details`, { method: 'GET', cookie });
const snapshot = (app) => JSON.stringify(app.db.prepare('SELECT * FROM books ORDER BY id').all());
const addCategory = (app, bookId, name) => {
  const normalized = name.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
  const { lastInsertRowid } = app.db.prepare('INSERT INTO categories (name, name_normalized) VALUES (?, ?)').run(name, normalized);
  app.db.prepare('INSERT INTO book_categories (book_id, category_id) VALUES (?, ?)').run(bookId, lastInsertRowid);
  return Number(lastInsertRowid);
};

test('PI-01 y PI-02: sin sesión responde 200 y la respuesta es la misma con sesión', async () => {
  await withApp(async ({ app, cookie, book }) => {
    const anonymous = await details(app, book.id);
    assert.equal(anonymous.status, 200);
    const withSession = await details(app, book.id, cookie);
    assert.equal(withSession.status, 200);
    assert.deepEqual(await withSession.json(), await anonymous.json());
  });
});

test('PI-03: un libro completo devuelve los campos de la información y ninguna fecha ni columna normalizada', async () => {
  await withApp(async ({ app, cookie, book }) => {
    const categoryId = addCategory(app, book.id, 'Novela');
    await app.request(`/api/books/${book.id}/shelf`, { method: 'PUT', cookie, body: { shelfLabel: 'A-1' } });
    await app.request(`/api/books/${book.id}/scanned-text/index`, { method: 'PUT', cookie, body: { text: 'Capítulo 1' } });
    await app.request(`/api/books/${book.id}/scanned-text/cover`, { method: 'PUT', cookie, body: { text: 'Portada' } });

    const { data } = await (await details(app, book.id)).json();
    assert.deepEqual(data, {
      id: book.id,
      title: 'Cien años de soledad',
      author: 'Gabriel García Márquez',
      description: 'Novela',
      quantity: 3,
      shelfLabel: 'A-1',
      categories: [{ id: categoryId, name: 'Novela' }],
      indexText: 'Capítulo 1',
      coverText: 'Portada',
    });
  });
});

test('PI-04 y PI-05: un libro sin datos opcionales devuelve nulos y categorías vacías; la cantidad 0 se devuelve', async () => {
  await withApp(async ({ app, cookie, book }) => {
    const bare = await (await app.request('/api/books', { cookie, body: { title: 'Sin extras', author: 'Autor', quantity: 1 } })).json();
    const { data } = await (await details(app, bare.data.id)).json();
    assert.equal(data.description, null);
    assert.equal(data.shelfLabel, null);
    assert.deepEqual(data.categories, []);
    assert.equal(data.indexText, null);
    assert.equal(data.coverText, null);

    await app.request(`/api/books/${book.id}`, { method: 'PUT', cookie, body: { title: 'Cien años de soledad', author: 'Gabriel García Márquez', quantity: 0 } });
    assert.equal((await (await details(app, book.id)).json()).data.quantity, 0);
  });
});

test('PI-06: las categorías van ordenadas por nombre normalizado e identificador', async () => {
  await withApp(async ({ app, book }) => {
    addCategory(app, book.id, 'Zoología');
    addCategory(app, book.id, 'Árbol');
    addCategory(app, book.id, 'Biología');
    const { data } = await (await details(app, book.id)).json();
    assert.deepEqual(data.categories.map((category) => category.name), ['Árbol', 'Biología', 'Zoología']);
    assert.deepEqual(Object.keys(data.categories[0]).sort(), ['id', 'name']);
  });
});

test('PI-07: un texto con saltos de línea y marcas HTML se devuelve sin alterar', async () => {
  await withApp(async ({ app, cookie, book }) => {
    const text = 'línea 1\n\n<b>línea</b> 2 & <script>x</script>';
    await app.request(`/api/books/${book.id}/scanned-text/index`, { method: 'PUT', cookie, body: { text } });
    assert.equal((await (await details(app, book.id)).json()).data.indexText, text);
  });
});

test('PI-08 y PI-09: un libro inexistente, un id inválido o un libro eliminado responde 404', async () => {
  await withApp(async ({ app, cookie, book }) => {
    for (const id of [book.id + 100, 'abc', '0', '-1', '1.5']) {
      const response = await details(app, id);
      assert.equal(response.status, 404, String(id));
      assert.equal((await response.json()).error.message, 'El libro no existe.');
    }
    assert.equal((await details(app, book.id)).status, 200);
    assert.equal((await app.request(`/api/books/${book.id}`, { method: 'DELETE', cookie })).status, 204);
    assert.equal((await details(app, book.id)).status, 404);
  });
});

test('PI-10: la consulta refleja los datos vigentes tras editar, asignar estante y guardar un texto', async () => {
  await withApp(async ({ app, cookie, book }) => {
    await app.request(`/api/books/${book.id}`, { method: 'PUT', cookie, body: { title: 'Título nuevo', author: 'Autor nuevo', quantity: 7 } });
    await app.request(`/api/books/${book.id}/shelf`, { method: 'PUT', cookie, body: { shelfLabel: 'B-2' } });
    await app.request(`/api/books/${book.id}/scanned-text/cover`, { method: 'PUT', cookie, body: { text: 'nueva portada' } });
    const { data } = await (await details(app, book.id)).json();
    assert.equal(data.title, 'Título nuevo');
    assert.equal(data.quantity, 7);
    assert.equal(data.shelfLabel, 'B-2');
    assert.equal(data.coverText, 'nueva portada');
  });
});

test('PI-11: la ruta no modifica ningún dato', async () => {
  await withApp(async ({ app, book }) => {
    const before = snapshot(app);
    await details(app, book.id);
    await details(app, book.id + 100);
    assert.equal(snapshot(app), before);
  });
});

test('PI-12 y PI-13: GET /api/books/:id sigue exigiendo sesión y las rutas existentes no devuelven categorías ni textos', async () => {
  await withApp(async ({ app, cookie, book }) => {
    await app.request(`/api/books/${book.id}/scanned-text/index`, { method: 'PUT', cookie, body: { text: 'secreto del índice' } });
    addCategory(app, book.id, 'Novela');

    assert.equal((await app.request(`/api/books/${book.id}`, { method: 'GET' })).status, 401);
    const full = (await (await app.request(`/api/books/${book.id}`, { method: 'GET', cookie })).json()).data;
    assert.equal('categories' in full, false);
    assert.equal('indexText' in full, false);
    assert.equal('coverText' in full, false);

    const search = await app.request('/api/books?q=cien', { method: 'GET' });
    const [found] = (await search.json()).data;
    assert.equal(found.id, book.id);
    for (const key of ['description', 'categories', 'indexText', 'coverText']) assert.equal(key in found, false, key);
  });
});
