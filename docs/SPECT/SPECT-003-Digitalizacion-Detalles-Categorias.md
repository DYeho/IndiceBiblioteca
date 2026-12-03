# SPEC-003-digitalizacion-detalle-categorias

## 1. Encabezado

| Campo | Valor |
|---|---|
| **Proyecto** | Índice Biblioteca |
| **Tipo** | Especificación funcional (Sprint 3) |
| **Versión** | 0.1 |
| **Estado** | Aprobado |
| **Fecha** | 29/11/2026 |
| **Base** | SPEC-000-foundation v2.3, SPEC-001-acceso-registro-busqueda y SPEC-002-estante-edicion-eliminacion |
| **Archivo** | `docs/SPECT/SPECT-003-Digitalizacion-Detalle-Categorias.md` |

## 2. Propósito y HU relacionadas

Esta especificación define cómo se construyen las tres historias de usuario del Sprint 3: modelo de datos, API, interfaz, seguridad y pruebas. No repite lo ya fijado en SPEC-000, SPEC-001 ni SPEC-002; lo extiende.

| HU | Nombre | Perfil | Capacidad |
|---|---|---|---|
| HU-008 | Digitalizar índice y portada | Administración | 8 |
| HU-007 | Visualizar información | Administración y Estudiante | 7 |
| HU-009 | Filtrar lista de libros por categoría | Administración y Estudiante | 9 |

También completa HU-006: con «Ver información» disponible, se cierran las verificaciones parciales de CA-009 y CA-010 que quedaron abiertas desde el Sprint 1 (D-47).

Orden de construcción: verificación previa → migraciones → HU-008 → HU-007 → HU-009 (D-29).

Este documento es estable. El estado de las tareas se lleva en `docs/sprint/SPRINT-003-backlog.md`.

### 2.1. Decisiones incorporadas

La numeración continúa la de SPEC-002 (última: D-28).

| ID | Decisión |
|---|---|
| D-29 | Orden de construcción: verificación previa → migraciones → HU-008 → HU-007 → HU-009. El OCR va primero para conocer sus riesgos (rendimiento, memoria y calidad del texto) antes de construir el resto. HU-007 y HU-009 no dependen del resultado del OCR. |
| D-30 | Este sprint contiene las primeras migraciones del proyecto: `001-scanned-texts.sql` (columnas de texto digitalizado en `books`) y `002-categories.sql` (tablas de categorías). Se construye `scripts/migrate.js` y el script `npm run db:migrate` previstos en SPEC-000 §4.11 (esto sustituye a SPEC-002 D-22). Ambas migraciones se aplican antes de empezar HU-008, para que el esquema esté completo durante todo el sprint. |
| D-31 | `schema.sql` representa siempre el esquema vigente completo. `init-db.js`, ante una base **nueva**, aplica `schema.sql` y registra en `schema_migrations` todas las migraciones existentes como aplicadas. Ante una base **existente** no la modifica e indica que se use `npm run db:migrate`. `server.js` no inicia si hay migraciones pendientes e indica ejecutar `npm run db:migrate`. Se propone actualizar SPEC-000 §4.11 (Anexo B). |
| D-32 | La información del libro para la consulta pública se obtiene con `GET /api/books/:id/details`, sin sesión. `GET /api/books/:id` sigue siendo solo para la Administración (SPEC-002 D-16) y no cambia, para no romper las pruebas del Sprint 2. La respuesta pública no incluye fechas ni columnas normalizadas. |
| D-33 | El filtro por categoría (`GET /api/categories/:id/books`) es una excepción al principio «no existe listado del catálogo» (SPEC-000 §10 #2) para **ambos** perfiles, sin sesión incluida. Se elige una sola categoría a la vez y no se combina con la búsqueda. `GET /api/books?q=` no cambia. Se propone actualizar SPEC-000 (Anexo B). |
| D-34 | Las categorías usan dos tablas: `categories` y `book_categories`. Ambas claves foráneas de `book_categories` usan `ON DELETE CASCADE`: eliminar un libro quita sus vínculos y eliminar una categoría quita los suyos, sin borrar nunca la otra entidad. Cambiar las categorías de un libro no modifica `books.updated_at`, porque la relación no es un dato del libro. |
| D-35 | Límites de categorías (valores iniciales): nombre de 1 a 50 caracteres tras recortar, y como máximo 10 categorías por libro. No hay límite de categorías totales en el MVP. Son constantes del código, junto a las demás. |
| D-36 | `PUT /api/books/:id/categories` recibe la lista completa de identificadores (`categoryIds`) y reemplaza el conjunto de categorías del libro. La lista puede ir vacía. Los identificadores repetidos se ignoran. Si alguna categoría no existe, responde 400 con `fields.categoryIds` y no se guarda nada. |
| D-37 | La digitalización usa dos rutas separadas, como pide HU-008: `POST /api/books/:id/ocr` extrae el texto de las fotografías sin guardar nada, y `PUT /api/books/:id/scanned-text/:section` guarda el texto ya revisado. `:section` es `index` (índice) o `cover` (portada). La sección se elige en la interfaz y solo viaja en el guardado. |
| D-38 | Las fotografías se reciben con `multer` (versión 2.1.0 o superior) con almacenamiento en memoria, en el campo `photos`: de 1 a 5 archivos de hasta 5 MB cada uno (valores iniciales). El formato se comprueba por los primeros bytes del archivo (JPEG, PNG o WebP) y no por el tipo ni la extensión que declara el cliente. Nada se escribe en disco. El límite de carga de Nginx debe ser coherente con estos valores (al menos 30 MB). |
| D-39 | El OCR usa `tesseract.js` con un único trabajador de idioma español, creado en el primer uso y reutilizado. Los datos de idioma son locales (paquete `@tesseract.js-data/spa`; la ubicación y las opciones exactas se fijan en la verificación previa), sin caché en disco y sin descargas en ejecución. Las solicitudes simultáneas esperan su turno. Cada extracción tiene un tiempo máximo de 60 segundos; si se agota, el trabajador se descarta y se recrea en el siguiente uso. `ocr.service.js` es el único archivo que importa `tesseract.js`. |
| D-40 | El texto digitalizado mide de 1 a 20000 caracteres tras recortar. Los saltos de línea internos se conservan y se normalizan a `\n`. Si el texto extraído supera 20000 caracteres, se devuelve recortado a 20000 con `meta.truncated` en verdadero. La ruta de guardado admite cuerpos JSON de hasta 128 kB; el resto de `/api` mantiene 16 kB (SPEC-001 §6.6). |
| D-41 | Códigos nuevos: una extracción que no obtiene texto legible responde 422 `OCR_NO_TEXT`. Un fallo del motor o el tiempo agotado responden 500 `INTERNAL_ERROR` con mensaje genérico. Se propone actualizar SPEC-000 §4.7 (Anexo B). |
| D-42 | La ruta de extracción tiene su propio limitador: 10 solicitudes por IP cada 15 minutos (valor inicial). Excedido, responde 429 `RATE_LIMITED` sin invocar al motor. Se suma al limitador general de `/api`. |
| D-43 | La confirmación de reemplazo de un texto digitalizado es de interfaz (`<dialog>`), igual que la de eliminación (SPEC-002 D-24). El backend reemplaza sin ningún token de confirmación. Guardar un texto idéntico al guardado responde 200 sin modificar `updated_at` (SPEC-002 D-18). |
| D-44 | `admin/index.html` pasa de cuatro a siete secciones: «Buscar libros», «Registrar libro», «Asignar estantes», «Gestionar categorías», «Editar libro», «Digitalizar libro» y «Categorías del libro». Las dos últimas, como «Editar libro», no tienen botón propio: se abren desde la tarjeta. El filtro por categoría es un control aparte dentro de «Buscar libros» y en la página pública. SPEC-002 D-25 se amplía: tras editar, eliminar, digitalizar o asignar categorías, se vuelve a «Buscar libros» y se repite la **última acción de listado**, sea búsqueda o filtro. |
| D-45 | En «Digitalizar libro», la lista de fotografías se acumula: cada selección se añade al final de la lista y cada fotografía puede quitarse. Así el orden de procesamiento es el orden en que la persona las seleccionó, y se corrige una selección equivocada sin empezar de nuevo. |
| D-46 | Las pruebas automatizadas usan un motor de OCR sustituible: la fábrica de la aplicación permite inyectar uno simulado. El OCR real se valida en la verificación previa y en los pasos manuales de §10. |
| D-47 | Con «Ver información» disponible en ambas áreas, HU-006 CA-009 y CA-010 pasan de parcialmente verificadas a verificadas completas al cerrar el sprint (SPEC-002 D-27). |

## 3. Alcance y fuera de alcance

### 3.1. Dentro del alcance

- Verificación previa: suite de pruebas de los Sprints 1 y 2, y prototipo del OCR (§3.5).
- Primeras migraciones (`001` y `002`), `scripts/migrate.js` y el script `npm run db:migrate` (D-30 y D-31).
- HU-008: extracción de texto de fotografías del índice o de la portada, revisión editable y guardado, con reemplazo confirmado.
- HU-007: panel de información del libro, para ambos perfiles, con categorías y texto digitalizado cuando existen.
- HU-009: gestión de categorías (crear, renombrar, eliminar), asignación a libros y filtro por categoría para ambos perfiles.
- Acciones «Ver información», «Digitalizar» y «Categorías» en las tarjetas (cierre de HU-006 CA-009 y CA-010).
- Componentes de interfaz nuevos: panel de información, filtro por categoría, lista de categorías, lista de fotografías y área de revisión del texto.

### 3.2. Fuera del alcance

- Página propia de detalle y enlaces directos a un libro (HU-007).
- Asignar categorías al registrar o editar un libro (HU-002 y HU-004), o a varios libros a la vez.
- Combinar el filtro con el texto de búsqueda, filtrar por varias categorías a la vez, subcategorías o buscar libros por el nombre de una categoría.
- Usar el texto digitalizado en la búsqueda (HU-006).
- Editar la sinopsis, el índice o la portada fuera del flujo de digitalización, eliminar solo una sección, o historial de versiones.
- PDF, otros idiomas distintos del español, escritura a mano y mejora de imagen (rotación, recorte, contraste).
- Conservar las fotografías, procesamiento en segundo plano, cola de trabajos o avance por fotografía.
- Control de concurrencia entre cuentas (gana la última escritura).
- Filtrado o búsqueda mediante inteligencia artificial (descartado).
- Despliegue, configuración de Nginx y respaldos (SPEC-000 §8.3).

### 3.3. Dependencias de paquetes

| Paquete | Uso |
|---|---|
| `multer` (2.1.0 o superior) | Recepción de fotografías `multipart/form-data` en memoria (D-38). Las versiones anteriores a 2.1.0 tienen vulnerabilidades de denegación de servicio conocidas. |
| `tesseract.js` | Motor de OCR en el servidor (SPEC-000 §4.1, D-39). |
| `@tesseract.js-data/spa` | Datos de idioma español, locales (D-39). La fuente definitiva se confirma en la verificación previa. |

Las versiones concretas son las estables vigentes al iniciar el sprint, fijadas en `package-lock.json`. `npm audit` no debe reportar vulnerabilidades altas en las dependencias de producción (§11). No se añaden otras dependencias. Se mantienen las de SPEC-001 §3.3.

### 3.4. Archivos nuevos o modificados respecto a SPEC-002

No se crean directorios nuevos. Se añaden y modifican archivos dentro de directorios existentes (`src/database/migrations/` ya está previsto en SPEC-000 §3):

| Archivo | Cambio |
|---|---|
| `scripts/migrate.js` | Nuevo. Aplica en orden las migraciones pendientes (D-30). |
| `scripts/init-db.js` | Modificado. Registra las migraciones en bases nuevas y no toca las existentes (D-31). |
| `package.json` | Script `db:migrate` y las dependencias de §3.3. |
| `src/database/migrations/001-scanned-texts.sql` y `002-categories.sql` | Nuevos (§5). |
| `src/database/schema.sql` | Modificado: refleja el esquema vigente completo (§5.6). |
| `src/server.js` | Comprueba que no haya migraciones pendientes antes de escuchar y cierra el motor de OCR al apagar. |
| `src/app.js` | Monta `/api/categories`, aplica el límite de 128 kB a la ruta de guardado de texto (§6.10) y permite inyectar el motor de OCR en pruebas (D-46). |
| `src/middleware/upload.middleware.js` | Nuevo. Configura `multer` (memoria, límites), valida el formato por firma y traduce sus errores (D-38). |
| Verificación de origen y tipo de contenido, y limitadores existentes | Se amplían: `multipart/form-data` solo en la ruta de extracción y limitador propio del OCR (§6.10). |
| `src/modules/books/ocr.service.js` | Nuevo. Único punto de uso de `tesseract.js` (D-39). Sin SQL ni HTTP. |
| `src/modules/books/categories.routes.js`, `categories.controller.js`, `categories.service.js` y `categories.repository.js` | Nuevos. Rutas de `/api/categories`. |
| `src/modules/books/books.repository.js`, `books.service.js`, `books.controller.js` y sus rutas | Se amplían con `details`, `ocr`, `scanned-text` y `categories` (§6). |
| `public/index.html` | Filtro por categoría y panel de información. |
| `public/admin/index.html` | Siete secciones (D-44), filtro y panel de información. |
| `public/js/shared/api.js` | Admite `FormData` (sin fijar `Content-Type`) y cancelación de solicitudes. |
| `public/js/shared/book-detail.js` | Nuevo. Abre y rellena el panel de información en ambas áreas. |
| `public/js/shared/category-filter.js` | Nuevo. Filtro por categoría en ambas áreas. |
| `public/js/public/main.js` y `books.js` | Conectan el filtro y añaden «Ver información». |
| `public/js/admin/main.js` | Coordina las siete secciones. |
| `public/js/admin/books.js` | Rellena las acciones de la tarjeta (§7.2) y repite la última acción de listado (D-44). |
| `public/js/admin/scan.js` | Nuevo. Sección «Digitalizar libro». |
| `public/js/admin/categories.js` | Nuevo. Sección «Gestionar categorías». |
| `public/js/admin/book-categories.js` | Nuevo. Sección «Categorías del libro». |
| `public/css/components.css`, `public/css/admin.css` y `public/css/public.css` | Panel de información, filtro, lista de categorías, lista de fotografías y área de revisión. |
| `tests/books/migrations.test.js`, `scanned-text.test.js`, `details.test.js` y `categories.test.js` | Nuevos. Pruebas de este sprint. |
| `README.md` | Se documentan `db:migrate` y los datos de idioma del OCR. |

### 3.5. Verificación previa

Antes de empezar HU-008 se ejecutan dos verificaciones. Si alguna falla, el trabajo afectado se detiene y se decide cómo continuar. No se improvisa otro motor ni otro mecanismo.

**A. Suite de pruebas.** Se ejecuta la suite completa de los Sprints 1 y 2 (PN, PB, PC, PD, PE y PF), que cerró el Sprint 2 con 117 pruebas aprobadas, y se registra el resultado real. Debe pasar completa antes de seguir. Ninguna prueba nueva debe romperla.

**B. Prototipo del OCR.** Es un script desechable que no se integra al proyecto. Con tres fotografías de prueba (un índice, una portada y una con poca luz o inclinada) y **sin conexión a Internet**, comprueba:

| Criterio | Qué se registra |
|---|---|
| Funciona con `tesseract.js` y los datos de idioma locales en el entorno de desarrollo del equipo (Windows 11 y Node.js 24.13.0 en el Sprint 2) y en el del servidor previsto. `engines` exige Node.js 22.15.1 o superior (SPEC-000 §4.12). | Versiones de `tesseract.js`, de los datos de idioma, de Node.js y del sistema operativo. |
| No descarga nada en ejecución y no crea archivos de caché. | Resultado con la red desactivada y listado de archivos creados. |
| Tiempo por fotografía razonable (referencia: hasta 30 segundos). | Tiempo medido en el equipo de desarrollo y en el servidor previsto. |
| Memoria adicional aceptable para el servidor. | Memoria residente antes y después. |
| Texto legible en español, con tildes y «ñ», en la fotografía bien iluminada. | El texto obtenido, para que la Administración decida si la calidad es suficiente. |

HU-007 y HU-009 no dependen del resultado de B y pueden continuar si HU-008 se detiene.

## 4. Reglas de negocio

### 4.1. Digitalización (HU-008)

| ID | Regla |
|---|---|
| RN-O01 | Solo la Administración con sesión válida extrae y guarda texto digitalizado. La opción «Digitalizar» solo se muestra a la Administración, pero el backend rechaza igualmente cualquier solicitud sin sesión. |
| RN-O02 | Se digitalizan únicamente el índice (`index`) y la portada (`cover`), cada uno por separado y cada uno opcional. Un libro puede tener ninguno, uno o ambos. De la portada se guarda solo el texto, nunca la imagen. La descripción no se digitaliza. |
| RN-O03 | Una operación procesa un solo libro y de 1 a 5 fotografías JPEG, PNG o WebP, de hasta 5 MB cada una. El formato se valida por los primeros bytes del archivo (D-38). |
| RN-O04 | La extracción no guarda nada. Devuelve el texto de las fotografías unido en el orden recibido, separando una de otra con una línea en blanco. Las fotografías sin texto se omiten. Si ninguna produce texto, la extracción falla (422). |
| RN-O05 | Guardar exige un texto con contenido: de 1 a 20000 caracteres tras eliminar los espacios al inicio y al final. Los saltos de línea internos se conservan y se normalizan a `\n`. El texto reemplaza por completo el que hubiera en esa sección. No hay historial. |
| RN-O06 | Las fotografías no se conservan: se procesan en memoria y se descartan al terminar la extracción, al fallar o al cancelar. Nunca se escriben en disco ni se registran. Solo se almacena el texto confirmado. |
| RN-O07 | El OCR se ejecuta en el servidor, sin servicios externos y sin descargas en ejecución. Ningún dato sale del servidor. |
| RN-O08 | El texto digitalizado no forma parte de la búsqueda de HU-006, limitada a título y autor. Se guarda y se muestra como texto plano. |
| RN-O09 | Un libro inexistente o un `id` inválido producen 404 en la extracción y en el guardado. Si el libro se elimina mientras se revisa el texto, el guardado responde 404 y no se guarda nada. |
| RN-O10 | Guardar actualiza `updated_at` solo si el texto cambia (SPEC-002 D-18). Eliminar el libro elimina sus textos con la fila (HU-005 RN-002). |

### 4.2. Información del libro (HU-007)

| ID | Regla |
|---|---|
| RN-I01 | Ver la información es de solo lectura y no modifica ningún dato. Cualquier persona puede hacerlo, sin cuenta ni sesión. |
| RN-I02 | La información incluye título, autor, descripción, categorías, estante y cantidad, y además el texto del índice y el de la portada cuando existen. |
| RN-I03 | Cuando un dato no existe: descripción vacía como «Sin descripción», sin categorías como «Sin categorías», sin estante como «Estante no asignado» y cantidad 0 con la marca «agotado». El texto del índice y el de la portada ausentes no se muestran: no aparece su sección ni mensaje alguno. |
| RN-I04 | Los textos se muestran como texto plano: no se interpreta formato ni HTML. Se respetan los saltos de línea. |
| RN-I05 | Siempre se muestra la información vigente en el momento de abrirla, obtenida del servidor. La respuesta no incluye fechas ni columnas normalizadas, y la interfaz no muestra identificadores. |
| RN-I06 | La información se presenta en un panel sobre la misma página, sin dirección propia ni enlaces directos. Se abre desde los resultados de la búsqueda y del filtro por categoría, y al cerrarlo la persona vuelve a esos mismos resultados. |
| RN-I07 | Estudiantes y administradores ven los mismos datos. El panel no incluye acciones: «Editar» y «Eliminar» permanecen en la tarjeta del administrador. |

### 4.3. Categorías (HU-009)

| ID | Regla |
|---|---|
| RN-C01 | Solo la Administración con sesión válida crea, renombra y elimina categorías y las asigna a los libros. La lista de categorías y el filtro son públicos. |
| RN-C02 | Una categoría es un nombre dentro de una lista que gestiona la Administración. Un libro puede tener varias categorías (hasta 10) o ninguna. No hay jerarquía. |
| RN-C03 | El nombre es obligatorio: tras quitar los espacios al inicio y al final mide de 1 a 50 caracteres y su texto normalizado no queda vacío. Se guarda tal como se escribe, recortado, sin normalizar mayúsculas, tildes ni espacios internos. |
| RN-C04 | No pueden existir dos categorías con el mismo nombre, comparados con el texto normalizado (RN-T01, y RN-T09 para este uso). Se verifica en el servicio y con la restricción `UNIQUE` de la base de datos. Al renombrar, la categoría no se compara consigo misma; cambiar solo mayúsculas o tildes de su propio nombre es válido. |
| RN-C05 | Eliminar una categoría es definitivo: se borra la fila y sus vínculos con los libros. Los libros no se eliminan ni se modifican (D-34). La interfaz pide confirmación previa. |
| RN-C06 | Asignar reemplaza por completo el conjunto de categorías del libro (D-36). La lista va de 0 a 10 categorías existentes, sin repetidos. Un libro sin categorías es válido y no aparece en ningún filtro. |
| RN-C07 | El filtro lista los libros de **una** categoría. No se combina con el texto de búsqueda. Sin categoría elegida no se muestra ningún libro. Es la excepción a «no existe listado» para ambos perfiles (D-33). |
| RN-C08 | La lista de categorías muestra todas las existentes, incluso las que no tienen libros, ordenadas por nombre normalizado y luego por identificador. |
| RN-C09 | Una categoría inexistente o un identificador que no sea un entero positivo producen 404 `NOT_FOUND` con el mensaje «La categoría no existe.» (análogo a SPEC-002 D-20). |
| RN-C10 | La categoría no forma parte de la búsqueda por título o autor (HU-006), que no cambia. |
| RN-C11 | Los resultados del filtro tienen el formato de la búsqueda: título, autor, cantidad y estante, con «agotado» y «Estante no asignado» según corresponda, ordenados por título normalizado, autor normalizado e identificador. Sin paginación ni límite. |

### 4.4. Reglas transversales

| ID | Regla |
|---|---|
| RN-T08 | Acciones por perfil: la tarjeta del estudiante ofrece únicamente «Ver información». La tarjeta del administrador ofrece «Ver información», «Editar», «Eliminar», «Digitalizar» y «Categorías». Rige igual en los resultados de la búsqueda y del filtro. Sustituye a RN-T07 de SPEC-002. |
| RN-T09 | Los nombres de categoría usan la misma normalización que la búsqueda y la detección de duplicados (`normalize-text.js`, RN-T01 de SPEC-001). |
| RN-T10 | Un identificador de categoría o de sección inválido se trata como un recurso inexistente (404), no como un error de formato. La sección inválida responde con el mensaje «La sección no existe.». |

## 5. Modelo de datos

### 5.1. Resumen

Primeras migraciones del proyecto (D-30). La tabla `schema_migrations`, vacía desde el Sprint 1, registra `001-scanned-texts.sql` y `002-categories.sql` al aplicarlas. `schema.sql` refleja el resultado (§5.6).

### 5.2. Migración `001-scanned-texts.sql`: texto digitalizado

Dos columnas nuevas en `books`, ambas opcionales:

| Columna | Tipo | Restricciones |
|---|---|---|
| `index_text` | TEXT | Nulo = sin texto del índice. Si existe, de 1 a 20000 caracteres (`CHECK`). |
| `cover_text` | TEXT | Nulo = sin texto de la portada. Si existe, de 1 a 20000 caracteres (`CHECK`). |

Los libros existentes quedan con ambas columnas en nulo. `updated_at` solo cambia cuando cambia el texto (RN-O10).

### 5.3. Migración `002-categories.sql`: categorías

**Tabla `categories`:**

| Columna | Tipo | Restricciones |
|---|---|---|
| `id` | INTEGER | Clave primaria autoincremental. |
| `name` | TEXT | Obligatorio. De 1 a 50 caracteres (`CHECK`). Tal como lo escribió la Administración, recortado. |
| `name_normalized` | TEXT | Obligatorio y `UNIQUE`. Lo calcula el servicio con `normalize-text.js`. |

**Tabla `book_categories`:**

| Columna | Tipo | Restricciones |
|---|---|---|
| `book_id` | INTEGER | Obligatorio. Clave foránea a `books(id)` con `ON DELETE CASCADE`. |
| `category_id` | INTEGER | Obligatorio. Clave foránea a `categories(id)` con `ON DELETE CASCADE`. |

Clave primaria compuesta `(book_id, category_id)`: un libro no puede tener la misma categoría dos veces.

### 5.4. Ejecución de las migraciones

- `scripts/migrate.js` lee los archivos de `src/database/migrations/` en orden numérico y aplica los que no estén en `schema_migrations`.
- Cada migración se ejecuta dentro de una transacción. Si falla, se revierte por completo, no se registra y el proceso se detiene sin aplicar las siguientes.
- Una migración registrada no se vuelve a aplicar. Ejecutar `npm run db:migrate` sin pendientes no cambia nada e informa que no hay migraciones pendientes.
- Antes de migrar la base de desarrollo, se hace una copia del archivo con la aplicación detenida (§10.1).

### 5.5. Notas

- Las listas de libros por categoría recorren `book_categories` y `books` sin índices adicionales: es aceptable para el tamaño de un catálogo escolar.
- Las claves foráneas solo actúan con `PRAGMA foreign_keys = ON`, que se ejecuta al abrir cada conexión (SPEC-000 §4.11).
- Los textos digitalizados no se indexan ni forman parte de ninguna búsqueda.

### 5.6. `schema.sql` y arranque

- `schema.sql` incluye las dos columnas de `books` y las dos tablas nuevas, de modo que representa el esquema vigente completo (SPEC-000 §4.11). Las pruebas crean su base temporal a partir de este archivo.
- Una base creada con `schema.sql` y una base migrada desde el esquema del Sprint 2 deben tener la misma estructura (PG-07).
- `init-db.js`: en una base nueva aplica `schema.sql` y registra las migraciones existentes como aplicadas. En una base existente no modifica tablas ni datos (D-31).
- `server.js`: si hay archivos de migración que no figuran en `schema_migrations`, no inicia y muestra «Hay migraciones pendientes. Ejecute npm run db:migrate.».

## 6. Contrato de la API

Formato de éxito y de error según SPEC-000 §4.7, con los códigos nuevos de D-41. Todas las rutas son JSON, salvo la extracción de texto (§6.1), que recibe `multipart/form-data`. Las solicitudes que modifican exigen `Origin` permitido (SPEC-001 §8.2). Las comprobaciones comunes (sesión, origen, tipo de contenido) son las de SPEC-001 §6.2 y §6.6, con las diferencias de §6.10.

**Representaciones:**

- **Libro completo:** la de SPEC-002 §6 (`id`, `title`, `author`, `description`, `quantity`, `shelfLabel`, `createdAt`, `updatedAt`). No cambia ni incluye categorías ni textos digitalizados.
- **Información del libro:** `id`, `title`, `author`, `description` (nulo si no hay), `quantity`, `shelfLabel` (nulo si no tiene), `categories` (lista de `{ id, name }`, vacía si no tiene), `indexText` y `coverText` (nulos si no hay). Nunca incluye fechas ni las columnas normalizadas.
- **Categoría:** `id` y `name`.

### 6.1. `POST /api/books/:id/ocr` (HU-008, solo Administración)

**Entrada:** `multipart/form-data` con el campo `photos`: de 1 a 5 archivos de hasta 5 MB, JPEG, PNG o WebP (D-38).

**Orden de comprobaciones:** comprobaciones comunes → sesión → limitador del OCR → existencia del libro → recepción y validación de las fotografías → extracción (D-21, D-42).

**Validación:** el campo `fields.photos` lleva un solo mensaje, el del primer problema detectado:

| Problema | Mensaje |
|---|---|
| Ninguna fotografía. | «Seleccione al menos una fotografía.» |
| Más de 5 fotografías. | «Seleccione como máximo 5 fotografías.» |
| Una fotografía supera 5 MB. | «Cada fotografía debe pesar como máximo 5 MB.» |
| Un archivo no es JPEG, PNG ni WebP (se comprueba por los primeros bytes). | «Solo se admiten imágenes JPEG, PNG o WebP.» |
| Archivos en un campo con otro nombre, o partes inesperadas. | «Las fotografías no son válidas.» |

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Texto extraído | 200 | `data`: `{ "text": "…" }`. `meta`: `{ "photos": N, "truncated": false }`. No se guarda nada. |
| Fotografías inválidas | 400 | `VALIDATION_ERROR`, con `fields.photos`. Tampoco se invoca al motor. |
| Sin sesión | 401 | `UNAUTHENTICATED`: «Debe iniciar sesión.» |
| Origen no permitido | 403 | `FORBIDDEN`. |
| Libro inexistente o `id` inválido | 404 | `NOT_FOUND`: «El libro no existe.» |
| Sin texto legible en ninguna fotografía | 422 | `OCR_NO_TEXT`: «No se pudo obtener texto legible de las fotografías.» |
| Límite de extracciones excedido | 429 | `RATE_LIMITED`: «Demasiados intentos de digitalización. Espere unos minutos.» |
| Fallo del motor o tiempo agotado | 500 | `INTERNAL_ERROR` con mensaje genérico. |

**Comportamiento interno:** las fotografías se procesan en el orden recibido. El texto de cada una se recorta y las que no producen texto se omiten; los textos restantes se unen con una línea en blanco. Si el resultado supera 20000 caracteres, se recorta a 20000 y `meta.truncated` es verdadero (D-40). Los búferes se descartan al terminar, también ante un fallo. No se escribe nada en disco ni se registra el contenido.

### 6.2. `PUT /api/books/:id/scanned-text/:section` (HU-008, solo Administración)

**Entrada:** `text`. `:section` es `index` o `cover`. El cuerpo debe ser un objeto JSON de hasta 128 kB (D-40).

**Orden de comprobaciones:** comprobaciones comunes → existencia del libro → sección → validación (D-21).

| Campo | Regla | Mensaje |
|---|---|---|
| `text` | Obligatorio y de tipo texto. Tras recortar, de 1 a 20000 caracteres. | Ausente, nulo, vacío o solo espacios: «El texto no puede estar vacío.» No es texto: «El texto no es válido.» Más de 20000: «El texto no puede superar 20000 caracteres.» |

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Guardado (nuevo o reemplazo) | 200 | `data`: `{ "indexText": …, "coverText": … }` con los dos valores actuales (nulos si no hay). |
| Mismo texto que ya tenía | 200 | Igual, sin modificar `updatedAt` (D-43). |
| Texto inválido | 400 | `VALIDATION_ERROR`, con `fields.text`. No se guarda nada. |
| Sin sesión | 401 | `UNAUTHENTICATED`. |
| Origen no permitido | 403 | `FORBIDDEN`. |
| Libro inexistente o `id` inválido | 404 | `NOT_FOUND`: «El libro no existe.» |
| Sección distinta de `index` y `cover` | 404 | `NOT_FOUND`: «La sección no existe.» |

**Comportamiento interno:** se recorta el texto y los saltos de línea se normalizan a `\n`. Una sola sentencia `UPDATE` de la columna de la sección. Si no afecta ninguna fila porque el libro desapareció, se responde 404. Solo se modifica `updated_at` si el texto cambia. El otro texto del libro no se toca.

### 6.3. `GET /api/books/:id/details` (HU-007, pública)

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Éxito | 200 | `data` con la información del libro. |
| Libro inexistente o `id` inválido | 404 | `NOT_FOUND`: «El libro no existe.» |

No exige sesión y es de solo lectura. Las categorías van ordenadas por nombre normalizado e identificador. Con sesión o sin ella la respuesta es la misma (D-32).

### 6.4. `GET /api/categories` (HU-009, pública)

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Éxito | 200 | `data`: lista de categorías (`id`, `name`) ordenadas por `name_normalized` e `id`. `meta.total` con su cantidad. |

Sin categorías: 200 con `data` vacío y `total` 0. No es un error. Incluye las categorías sin libros (RN-C08).

### 6.5. `POST /api/categories` (HU-009, solo Administración)

**Entrada:** `name`.

**Orden de comprobaciones:** comprobaciones comunes → validación → duplicado.

| Campo | Regla | Mensaje |
|---|---|---|
| `name` | Obligatorio y de tipo texto. Tras recortar, de 1 a 50 caracteres, con texto normalizado no vacío. | Ausente, nulo, vacío o solo espacios: «El nombre de la categoría es obligatorio.» No es texto: «El nombre de la categoría debe ser texto.» Más de 50: «El nombre de la categoría no puede superar 50 caracteres.» |

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Creada | 201 | `data`: la categoría (`id`, `name` recortado). |
| Nombre inválido | 400 | `VALIDATION_ERROR`, con `fields.name`. |
| Sin sesión | 401 | `UNAUTHENTICATED`. |
| Origen no permitido | 403 | `FORBIDDEN`. |
| Categoría repetida | 409 | `CONFLICT`: «Esa categoría ya existe.» |

**Duplicados:** el servicio calcula el nombre normalizado y consulta si existe. Si dos solicitudes simultáneas pasan esa comprobación, la violación `UNIQUE` también se traduce a 409.

### 6.6. `PUT /api/categories/:id` (HU-009, solo Administración)

**Entrada:** `name`, con las mismas reglas y mensajes de §6.5.

**Orden de comprobaciones:** comprobaciones comunes → existencia de la categoría → validación → duplicado (D-21).

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Renombrada | 200 | `data`: la categoría con el nombre guardado (recortado). |
| Mismo nombre, o solo cambian mayúsculas o tildes de su propio nombre | 200 | La categoría con el nombre enviado. No es duplicado (RN-C04). |
| Nombre inválido | 400 | `VALIDATION_ERROR`, con `fields.name`. |
| Sin sesión | 401 | `UNAUTHENTICATED`. |
| Origen no permitido | 403 | `FORBIDDEN`. |
| Categoría inexistente o `id` inválido | 404 | `NOT_FOUND`: «La categoría no existe.» |
| Coincide con otra categoría | 409 | `CONFLICT`: «Esa categoría ya existe.» |

### 6.7. `DELETE /api/categories/:id` (HU-009, solo Administración)

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Eliminada | 204 | Sin cuerpo. |
| Sin sesión | 401 | `UNAUTHENTICATED`. |
| Origen no permitido | 403 | `FORBIDDEN`. |
| Categoría inexistente, ya eliminada o `id` inválido | 404 | `NOT_FOUND`: «La categoría no existe.» |

Una sola sentencia `DELETE ... WHERE id = ?`. Los vínculos con los libros se eliminan por `ON DELETE CASCADE` (D-34). Los libros no se tocan. `DELETE /api/categories` sin identificador responde 404 (404 JSON general) y no elimina nada.

### 6.8. `GET /api/categories/:id/books` (HU-009, pública)

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Éxito | 200 | `data`: libros de la categoría con `id`, `title`, `author`, `quantity` y `shelfLabel` (nulo si no tiene), sin descripción ni columnas normalizadas. `meta`: `{ "total": N, "category": { "id": …, "name": … } }`. |
| Categoría inexistente o `id` inválido | 404 | `NOT_FOUND`: «La categoría no existe.» |

Categoría sin libros: 200 con `data` vacío y `total` 0. Orden: `title_normalized`, `author_normalized`, `id`. Sin paginación (D-33, RN-C11).

### 6.9. `PUT /api/books/:id/categories` (HU-009, solo Administración)

**Entrada:** `categoryIds`, una lista de identificadores.

**Orden de comprobaciones:** comprobaciones comunes → existencia del libro → validación → existencia de las categorías (D-21).

| Campo | Regla | Mensaje |
|---|---|---|
| `categoryIds` | Obligatorio y de tipo lista (puede estar vacía). Cada elemento es un entero JSON positivo. Se ignoran los repetidos. Tras eliminar los repetidos, hasta 10. | Ausente o no es una lista: «Las categorías deben enviarse como una lista.» Elemento inválido: «Las categorías seleccionadas no son válidas.» Más de 10: «Un libro puede tener como máximo 10 categorías.» |

| Resultado | HTTP | Cuerpo |
|---|---|---|
| Asignadas | 200 | `data`: `{ "categories": [ { "id": …, "name": … } ] }`, ordenadas por nombre normalizado e identificador. Lista vacía si el libro queda sin categorías. |
| Datos inválidos | 400 | `VALIDATION_ERROR`, con `fields.categoryIds`. |
| Alguna categoría no existe | 400 | `VALIDATION_ERROR`, con `fields.categoryIds`: «Alguna de las categorías seleccionadas ya no existe.» No se guarda nada. |
| Sin sesión | 401 | `UNAUTHENTICATED`. |
| Origen no permitido | 403 | `FORBIDDEN`. |
| Libro inexistente o `id` inválido | 404 | `NOT_FOUND`: «El libro no existe.» |

**Comportamiento interno:** en una sola transacción se borran los vínculos actuales del libro y se insertan los nuevos. Si una categoría desaparece entre la comprobación y la inserción, la violación de clave foránea se traduce al mismo 400 y la transacción se revierte. No se modifica `books.updated_at` (D-34).

### 6.10. Orden de middlewares y diferencias respecto a SPEC-001 §6.6

El orden es el de SPEC-001 §6.6, con estas diferencias:

1. **Paso 4, lector de JSON:** límite de 16 kB, salvo `PUT /api/books/:id/scanned-text/:section`, con 128 kB (D-40).
2. **Paso 4, tipo de contenido:** se exige `application/json` en las solicitudes que modifican, salvo `POST /api/books/:id/ocr`, que exige `multipart/form-data`. La verificación de `Origin` se mantiene también en esa ruta.
3. **Paso 4, limitadores:** además del general (100 solicitudes por IP por minuto), `POST /api/books/:id/ocr` tiene el suyo (D-42). En esa ruta el orden es: sesión → limitador del OCR → existencia del libro → `upload.middleware` → controlador.
4. **Paso 5, rutas:** `/api/auth`, `/api/books`, `/api/shelf-assignments` y `/api/categories`.
5. **Errores de carga:** los errores de `multer` (tamaño, cantidad, campo inesperado) se traducen a 400 `VALIDATION_ERROR` con `fields.photos` por `error.middleware`. Cualquier otro error imprevisto sigue siendo 500 `INTERNAL_ERROR`.

## 7. Interfaz

Se respeta SPEC-000 §9 y se amplían SPEC-001 §7 y SPEC-002 §7: español, mobile-first (600 y 900 px), plantilla común, sin estilos ni scripts inline, sin recursos de terceros, `textContent` para datos de la API y accesibilidad mínima. Los módulos no llaman a `fetch` directamente: usan `shared/api.js`, que redirige a `/login.html` ante un 401 en el área de administración. `api.js` se amplía para enviar `FormData` sin fijar la cabecera `Content-Type` (la fija el navegador con el límite del formulario) y para aceptar una señal de cancelación. Todos los textos de la API se muestran con `textContent`.

### 7.1. Tarjetas y acciones (HU-006, HU-007, HU-008, HU-009)

Rige RN-T08. Cada botón lleva un nombre accesible que incluye el título del libro.

| Perfil | Acciones de la tarjeta |
|---|---|
| Estudiante (área pública) | «Ver información». Nunca «Editar», «Eliminar», «Digitalizar» ni «Categorías». |
| Administración | «Ver información» (secundario), «Editar» (secundario), «Eliminar» (de peligro), «Digitalizar» (secundario) y «Categorías» (secundario). |

La tarjeta es la misma para los resultados de la búsqueda y del filtro por categoría. En pantallas estrechas los botones pasan a varias líneas sin desplazamiento horizontal.

### 7.2. Panel de información (HU-007)

Es un `<dialog>` modal (`showModal()`) definido en `index.html` y en `admin/index.html`, que abre y rellena `shared/book-detail.js`. Está enlazado con `aria-labelledby`. Al pulsar «Ver información» se abre con «Cargando…» y se consulta `GET /api/books/:id/details`.

**Contenido (RN-I02 a RN-I04):**

| Elemento | Detalle |
|---|---|
| Título | `<h2>` con el título del libro. Mientras carga, «Información del libro». |
| Autor | «Autor: …». |
| Descripción | `<h3>` «Descripción» y el texto. Si no hay, «Sin descripción». |
| Categorías | «Categorías: A, B, C». Si no hay, «Sin categorías». |
| Estante | «Estante: …» o «Estante no asignado». |
| Cantidad | «Cantidad: N». Si N es 0, la insignia con el texto «agotado» junto a la cantidad (no solo color). |
| Texto del índice | Solo si existe: `<h3>` «Texto del índice» y el texto. |
| Texto de la portada | Solo si existe: `<h3>` «Texto de la portada» y el texto. |
| Botón | «Cerrar». |

Los textos largos respetan los saltos de línea mediante una clase de CSS (`white-space: pre-wrap`), nunca con HTML, y el contenido se desplaza dentro del panel, no en la página.

| Situación | Resultado |
|---|---|
| Cargando | «Cargando…» |
| Éxito (200) | Se muestra el contenido. El foco va al panel. |
| 404 | «El libro no existe.» Sin datos. Solo queda el botón «Cerrar». |
| Otro error | «No se pudo cargar la información. Inténtelo de nuevo.» |
| Cerrar o Escape | Cierra el panel. Los resultados siguen como estaban, con el mismo texto buscado o la misma categoría elegida. El foco vuelve al botón «Ver información» de origen, o a la zona de resultados si ya no existe. |

### 7.3. Filtro por categoría (HU-009)

Es un formulario aparte, bajo el formulario de búsqueda, en `index.html` y en la sección «Buscar libros» del administrador (D-44). Comparte la zona de resultados (`aria-live="polite"`) con la búsqueda: lo último que se ejecuta reemplaza lo anterior. Lo dibuja `shared/category-filter.js`.

**Elementos:** `<h2>` «Filtrar por categoría», etiqueta «Categoría», un `<select>` y el botón «Filtrar». El primer elemento del `<select>` es «Elija una categoría» (sin valor). Las categorías se cargan al abrir la página y se vuelven a cargar tras un 404 del filtro y, en el área de administración, al volver a «Buscar libros». El filtro no se ejecuta al cambiar el `<select>`, solo al pulsar «Filtrar».

| Estado | Texto |
|---|---|
| Cargando las categorías | El `<select>` desactivado con «Cargando…». |
| Sin categorías creadas | «Todavía no hay categorías.» El `<select>` y el botón desactivados. |
| Error al cargar las categorías | «No se pudieron cargar las categorías. Inténtelo de nuevo.» |
| «Filtrar» sin categoría elegida | No se consulta la API. «Elija una categoría para ver sus libros.» No se muestra ningún libro. |
| Cargando los libros | «Cargando…» |
| Con libros | «N libros en la categoría «X».» (singular: «1 libro en la categoría «X».») |
| Sin libros | «No hay libros en esta categoría.» |
| 404 (la categoría ya no existe) | «La categoría no existe.» Se recarga el `<select>`. |
| Otro error | «No se pudo filtrar por categoría. Inténtelo de nuevo.» |

Los resultados usan la tarjeta de §7.1.

### 7.4. `admin/index.html`: estructura

- Encabezado con el nombre de la aplicación, «Administración» y los botones «Buscar libros», «Registrar libro», «Asignar estantes», «Gestionar categorías» y «Cerrar sesión».
- Siete secciones (D-44), una visible a la vez. Al cargar se muestra «Buscar libros». El botón de la sección activa se marca con `aria-current`. Mientras se ve «Editar libro», «Digitalizar libro» o «Categorías del libro» se marca «Buscar libros», por ser su origen.
- Todas las secciones tienen una zona de mensajes con `aria-live`.
- Tras guardar una edición, eliminar un libro, guardar un texto digitalizado o guardar las categorías de un libro, se vuelve a «Buscar libros» y se repite la última acción de listado: la búsqueda o el filtro (D-44). El foco va a la zona de mensajes.

### 7.5. Sección «Gestionar categorías» (HU-009)

Cada vez que se pulsa «Gestionar categorías» se recarga la lista desde el servidor.

**Estructura:**
- `<h2>` «Gestionar categorías».
- Formulario «Nueva categoría»: etiqueta «Nombre de la categoría» (campo de texto, `maxlength` 50) y botón «Crear categoría».
- Resumen y lista de categorías. Cada fila muestra el nombre y los botones «Renombrar» (secundario) y «Eliminar» (de peligro), con nombre accesible que incluye el de la categoría.
- «Renombrar» sustituye el nombre de la fila por un campo con el nombre actual, con los botones «Guardar» y «Cancelar». El foco va al campo.
- Los formularios usan `novalidate`. La validación visible usa los mismos mensajes que el backend, que es siempre la autoridad. Los botones se desactivan mientras se espera la respuesta.

**Estados de la lista:**

| Estado | Texto |
|---|---|
| Cargando | «Cargando…» |
| Con categorías | «N categorías.» (singular: «1 categoría.») |
| Vacía | «Todavía no hay categorías.» |
| Error al cargar | «No se pudieron cargar las categorías. Inténtelo de nuevo.» |

**Resultados de las acciones:**

| Situación | Resultado |
|---|---|
| Crear, éxito (201) | «Categoría creada: «X».» El campo se vacía y el foco permanece en él. La lista se actualiza. |
| Renombrar, éxito (200) | «Categoría renombrada: «A» ahora es «B».» Vuelve a mostrarse el nombre en la fila y el foco va al botón «Renombrar» de esa fila. |
| 400 | El mensaje junto al campo con `aria-describedby`. El foco va al campo. Se conserva el valor escrito. |
| 409 | Alerta «Esa categoría ya existe.» Se conserva el valor. |
| 404 | Alerta «La categoría no existe.» y se recarga la lista. |
| 401 | `api.js` redirige a `/login.html`. |
| Otro error | «No se pudo guardar la categoría. Inténtelo de nuevo.» |

**Eliminación con confirmación:** «Eliminar» abre un `<dialog>` modal con título «¿Eliminar esta categoría?» (`aria-labelledby`), el nombre de la categoría y el texto «Se quitará de todos los libros que la tienen. Los libros no se eliminan.» Botones: «Cancelar» (con el foco inicial) y «Eliminar categoría» (de peligro).

| Situación | Resultado |
|---|---|
| Cancelar o Escape | Cierra el diálogo sin enviar nada. El foco vuelve al botón «Eliminar» de origen. |
| 204 | Cierra el diálogo, recarga la lista y muestra «Categoría eliminada: «X».» El foco va a la zona de mensajes. |
| 404 | Cierra el diálogo, muestra «La categoría no existe. Puede que ya haya sido eliminada.» y recarga la lista. |
| Otro error | El diálogo sigue abierto con «No se pudo eliminar la categoría. Inténtelo de nuevo.» |

### 7.6. Sección «Categorías del libro» (HU-009)

Se abre al pulsar «Categorías» en una tarjeta. Muestra «Cargando…» y consulta `GET /api/books/:id/details` (categorías actuales) y `GET /api/categories`.

**Estructura:**
- `<h2>` «Categorías de «título»».
- Un `<fieldset>` con la leyenda «Categorías» y una casilla por categoría existente, marcadas las que el libro ya tiene. Nota: «Un libro puede tener hasta 10 categorías.»
- Botones «Guardar categorías» y «Cancelar».

| Situación | Resultado |
|---|---|
| No existen categorías | «Todavía no hay categorías. Créelas en «Gestionar categorías».» El botón «Guardar categorías» queda desactivado. |
| Éxito (200) | Vuelve a «Buscar libros», repite la última acción de listado y muestra «Categorías guardadas para «título».» (D-44). Dejar todas sin marcar es válido. |
| 400 | El mensaje junto al grupo de casillas con `aria-describedby`. Si alguna categoría ya no existe, se recarga la lista de casillas conservando la selección posible. El foco va al grupo. |
| 404 al cargar o guardar | «El libro no existe.» Vuelve a «Buscar libros» y repite la acción. |
| 401 | `api.js` redirige a `/login.html`. |
| Otro error | Al cargar: «No se pudo cargar el libro. Inténtelo de nuevo.» Al guardar: «No se pudieron guardar las categorías. Inténtelo de nuevo.» |
| Cancelar | Vuelve a «Buscar libros» sin guardar. El foco vuelve al botón «Categorías» de esa tarjeta, si sigue en la lista. |

### 7.7. Sección «Digitalizar libro» (HU-008)

Se abre al pulsar «Digitalizar» en una tarjeta. Muestra «Cargando…» y consulta `GET /api/books/:id/details`, para conocer el título y si el libro ya tiene texto del índice o de la portada.

**Paso 1: elegir sección y fotografías.**

| Elemento | Detalle |
|---|---|
| Título | `<h2>` «Digitalizar «título»». |
| Sección | `<fieldset>` con la leyenda «¿Qué desea digitalizar?» y dos opciones de radio: «Índice» y «Portada». Ninguna viene marcada. |
| Fotografías | Etiqueta «Fotografías». Selector de archivos múltiple (`accept` con JPEG, PNG y WebP). Ayuda: «Hasta 5 fotografías de 5 MB cada una (JPEG, PNG o WebP). Se procesan en el orden de la lista.» |
| Lista de fotografías | Cada selección se añade al final de la lista (D-45). Cada fila muestra el nombre del archivo y el botón «Quitar» con nombre accesible. |
| Botones | «Extraer texto» y «Cancelar». |

La validación visible es previa y no sustituye a la del backend: sin sección elegida, «Elija qué desea digitalizar: índice o portada.»; sin fotografías, «Seleccione al menos una fotografía.»; más de 5, de más de 5 MB o de formato no admitido, los mismos mensajes de §6.1. En esos casos no se envía nada.

**Paso 2: extracción.** Al pulsar «Extraer texto» se envía `POST /api/books/:id/ocr` y se muestra «Extrayendo texto… Esto puede tardar unos segundos.» en la zona `aria-live`. Todos los botones quedan desactivados salvo «Cancelar».

**Paso 3: revisión.** Si la extracción tiene éxito:
- Se muestra un área de texto editable con la etiqueta «Texto extraído (revíselo y corríjalo antes de guardar)», `maxlength` 20000, llena con el texto devuelto. El foco va al área de texto.
- Si `meta.truncated` es verdadero, una alerta: «El texto superó los 20000 caracteres y se recortó. Revise el final.»
- Botones «Guardar texto» y «Cancelar». Todavía no se ha guardado nada.

**Reemplazo (HU-008 CA-004).** Si la sección elegida ya tenía texto, al pulsar «Guardar texto» se abre un `<dialog>` modal con título «¿Reemplazar el texto del índice?» (o «de la portada»), el texto «Este libro ya tiene texto del índice. Si continúa, se reemplazará por el texto revisado.» y los botones «Cancelar» (con el foco inicial) y «Reemplazar texto». Cancelar o Escape cierra el diálogo sin enviar nada y el texto actual se conserva. Si la sección no tenía texto, se guarda directamente.

| Situación | Resultado |
|---|---|
| Éxito al guardar (200) | Vuelve a «Buscar libros», repite la última acción de listado y muestra «Texto del índice guardado para «título».» (o «de la portada») (D-44). |
| Texto vacío o solo espacios | No se envía. «El texto no puede estar vacío.» junto al área de texto con `aria-describedby`. El foco va al área. Si el backend responde 400, se muestra igual. |
| 400 de las fotografías | El mensaje junto al selector. Se conserva la lista. |
| 422 o 500 en la extracción | «No se pudo obtener el texto de las fotografías. Intente de nuevo con otras fotografías.» Vuelve al paso 1 conservando la lista, para quitar o añadir fotografías. |
| 429 | «Demasiados intentos de digitalización. Espere unos minutos e inténtelo de nuevo.» |
| 404 (al abrir, extraer o guardar) | «El libro no existe.» Vuelve a «Buscar libros» y repite la acción. |
| 401 | `api.js` redirige a `/login.html`. |
| Otro error al guardar | «No se pudo guardar el texto. Inténtelo de nuevo.» El texto revisado se conserva en pantalla. |
| Cancelar (en cualquier paso) | Descarta la lista de fotografías y el texto. Si hay una extracción en curso, se cancela la solicitud. No se guarda nada. Vuelve a «Buscar libros» y el libro conserva todos sus datos. El foco vuelve al botón «Digitalizar» de esa tarjeta, si sigue en la lista. |

### 7.8. Componentes nuevos

- Panel de información: estilos del `<dialog>` con desplazamiento interno, bloques de título y valor, y bloque de texto digitalizado (`white-space: pre-wrap`).
- Filtro por categoría: formulario con `<select>` y botón.
- Lista de categorías: fila con nombre y acciones, y variante de edición del nombre.
- Lista de fotografías: fila con nombre y botón «Quitar».
- Área de revisión del texto: área de texto grande con altura mínima.
- Se reutilizan el botón de peligro y el diálogo de confirmación de SPEC-002 §7.6.
- Todos usan los tokens de SPEC-000 §9.2. No se añaden valores sueltos. Contraste mínimo 4.5:1.

## 8. Seguridad

- `requireAdmin` protege `POST /api/books/:id/ocr`, `PUT /api/books/:id/scanned-text/:section`, `POST`, `PUT` y `DELETE` de `/api/categories` y `PUT /api/books/:id/categories`. Son públicas `GET /api/books/:id/details`, `GET /api/categories` y `GET /api/categories/:id/books` (D-32, D-33).
- **Nueva exposición pública:** la descripción y los textos digitalizados se devuelven por `GET /api/books/:id/details`, sin sesión. Es la información que HU-007 muestra a los estudiantes. `GET /api/books/:id` sigue exigiendo sesión y `GET /api/books?q=` no devuelve esos datos. Los derechos de autor del contenido digitalizado son responsabilidad de la institución (HU-008 RN-009).
- **Origen:** `multipart/form-data` es un tipo de contenido que un formulario de otro sitio puede enviar sin comprobación previa del navegador. Por eso la verificación de `Origin` es obligatoria también en la ruta de extracción y no se omite (§6.10).
- **Carga de archivos:** `multer` 2.1.0 o superior, en memoria, con límites de archivos (5), tamaño (5 MB) y campos. El formato se valida por los primeros bytes. Nada se escribe en disco ni se registra. Ningún nombre de archivo del cliente se usa para nada.
- **Consumo de recursos:** un único trabajador de OCR, tiempo máximo de 60 s por extracción, limitador propio de 10 solicitudes por IP cada 15 minutos y el limitador general. El límite de carga de Nginx debe ser coherente: al menos 30 MB (5 × 5 MB más la sobrecarga del formulario).
- **Sin red:** el OCR no descarga nada en ejecución y ningún dato sale del servidor (RN-O07). Se verifica con la red desactivada (§3.5 y §10).
- Todas las consultas son parametrizadas. Los identificadores de la ruta se validan como enteros positivos antes de usarse.
- Los datos de la API se muestran con `textContent`, nunca con `innerHTML`. Un nombre de categoría, un título o un texto digitalizado con marcas HTML se guardan y se muestran como texto.
- Los mensajes de error no revelan información interna. Los cuerpos de las solicitudes, las fotografías y los textos extraídos no se registran.
- Se mantiene el límite general de 100 solicitudes por IP por minuto en `/api`.
- Las restricciones `CHECK`, `UNIQUE` y las claves foráneas de §5 actúan como segunda barrera.
- Las dependencias de producción se revisan con `npm audit` antes del cierre del sprint (§11).

## 9. Casos de prueba

Pruebas con `node:test` y `node:assert`, sin frameworks nuevos. Se usa `tests/test-app.js` (servidor en puerto efímero, base temporal creada desde `schema.sql`), ampliado para aceptar un motor de OCR simulado (D-46). El motor simulado devuelve un texto configurable, puede fallar o demorarse a voluntad, y registra cuántas veces fue invocado. Las fotografías de prueba son búferes mínimos con la firma correcta de JPEG, PNG o WebP: no hace falta decodificarlas. Se envían con `fetch`, `FormData` y `Blob` nativos de Node.js.

**Pruebas de los Sprints 1 y 2 (las pruebas PA de autenticación no existen en el repositorio, SPRINT-002 §8.4):** la suite completa (PN, PB, PC, PD, PE y PF; 117 pruebas al cierre del Sprint 2) se ejecuta antes de empezar HU-008 y se registra el resultado (§3.5 A). Ninguna prueba nueva debe romperla.

Los prefijos continúan los de SPEC-002: PG (migraciones y arranque), PH (HU-008), PI (HU-007) y PJ (HU-009).

### 9.1. Migraciones y arranque (`tests/books/migrations.test.js`)

| ID | Caso | Referencia |
|---|---|---|
| PG-01 | Sobre una base con el esquema del Sprint 2 y libros, `migrate` aplica `001` y `002` en orden y registra ambos nombres. Los libros conservan sus datos y `index_text` y `cover_text` quedan nulos. | D-30 |
| PG-02 | Ejecutar `migrate` dos veces: la segunda no aplica nada ni falla. | §5.4 |
| PG-03 | Una migración que falla (se simula con un archivo inválido en un directorio de pruebas) se revierte por completo, no se registra y el proceso se detiene sin aplicar las siguientes. | §5.4 |
| PG-04 | `init-db` sobre una base nueva crea el esquema vigente completo y registra `001` y `002` como aplicadas: no queda ninguna pendiente. | D-31 |
| PG-05 | `init-db` sobre una base existente no modifica tablas ni datos. | D-31 |
| PG-06 | La comprobación de arranque detecta migraciones pendientes y devuelve el mensaje que indica `npm run db:migrate`. Sin pendientes, no devuelve error. | D-31 |
| PG-07 | La estructura de una base migrada desde el Sprint 2 es igual a la de una base creada con `schema.sql` (tablas, columnas, restricciones y claves foráneas). | §5.6 |
| PG-08 | Directo sobre la base: `CHECK` rechaza `index_text` y `cover_text` vacíos o de más de 20000 caracteres. Los nulos se aceptan. | §5.2 |
| PG-09 | Directo sobre la base: `name` vacío o de 51 caracteres y `name_normalized` repetido se rechazan. | §5.3 |
| PG-10 | Con claves foráneas activas, eliminar un libro borra sus filas de `book_categories` y no la categoría. Eliminar una categoría borra sus vínculos y no el libro. | D-34 |
| PG-11 | `book_categories` rechaza un par repetido y referencias a un libro o una categoría inexistentes. | §5.3 |

### 9.2. Digitalización (`tests/books/scanned-text.test.js`)

| ID | Caso | CA |
|---|---|---|
| PH-01 | Sin sesión, `POST /api/books/:id/ocr` y `PUT /api/books/:id/scanned-text/index`: 401, el motor no se invoca y nada se guarda. | HU-008 CA-010 |
| PH-02 | Una fotografía válida: 200, `data.text` es el texto del motor, `meta.photos` 1 y `truncated` falso. La base no cambia. | CA-002 |
| PH-03 | Tres fotografías: el texto se une en el orden enviado, separado por una línea en blanco. | CA-002 |
| PH-04 | Una fotografía sin texto entre otras con texto: se omite. Todas sin texto: 422 `OCR_NO_TEXT` y el libro no cambia. | CA-007 |
| PH-05 | El motor falla: 500 `INTERNAL_ERROR` con mensaje genérico, sin detalles internos, y el libro no cambia. | CA-007, D-41 |
| PH-06 | El motor excede el tiempo máximo (simulado): 500 `INTERNAL_ERROR` igual que PH-05, y la siguiente solicitud funciona. | D-39 |
| PH-07 | Sin fotografías: 400 con `fields.photos`. Seis fotografías: 400. Cinco: 200. | CA-006 |
| PH-08 | Una fotografía de exactamente 5 MB: 200. De más de 5 MB: 400. | CA-006 |
| PH-09 | Un archivo de texto declarado como `image/jpeg` con extensión `.jpg`, un PDF y un GIF: 400. Se valida por los primeros bytes, no por el tipo declarado. JPEG, PNG y WebP válidos: 200. | CA-006, D-38 |
| PH-10 | Archivos en un campo con nombre distinto de `photos`: 400. | CA-006 |
| PH-11 | Libro inexistente o con `id` inválido (`abc`, `0`, `-1`, `1.5`): 404 incluso con fotografías inválidas, y el motor no se invoca. | CA-009, D-21 |
| PH-12 | El motor devuelve más de 20000 caracteres: `text` mide 20000 y `meta.truncated` es verdadero. | D-40 |
| PH-13 | `Content-Type` JSON en la ruta de extracción: 400. `Origin` distinto: 403. | CA-010, §6.10 |
| PH-14 | Tras varias extracciones, correctas y fallidas, no se crea ningún archivo nuevo en `data/` ni en el directorio temporal de la prueba. | RN-O06 |
| PH-15 | `PUT .../scanned-text/index` válido: 200 con `indexText` guardado (recortado) y `coverText` sin cambios. Persiste tras reabrir la base. | CA-003 |
| PH-16 | Lo mismo con `cover`: las dos secciones son independientes. | CA-003, RN-O02 |
| PH-17 | Guardar sobre una sección con texto lo reemplaza por completo. | CA-004 |
| PH-18 | `text` ausente, nulo, vacío o solo espacios: 400 con `fields.text` y nada cambia. Un número, un objeto o una lista: 400. | CA-008 |
| PH-19 | Texto de 20000 caracteres: 200. De 20001: 400. | CA-008 |
| PH-20 | Los saltos de línea internos se conservan, `\r\n` pasa a `\n` y los espacios al inicio y al final se eliminan. | RN-O05 |
| PH-21 | Sección distinta de `index` y `cover`: 404 con «La sección no existe.» y nada cambia. | RN-T10 |
| PH-22 | Libro inexistente al guardar: 404 y nada se guarda, incluso con cuerpo inválido (el 404 prevalece). | CA-009, D-21 |
| PH-23 | Guardar el mismo texto: 200 y `updatedAt` sin cambios. Guardar un texto distinto cambia `updatedAt` y no `createdAt`. | D-43 |
| PH-24 | Un cuerpo JSON de unos 100 kB (texto de 20000 caracteres con tildes) se acepta en la ruta de guardado. El mismo tamaño en otra ruta (por ejemplo `PUT /api/books/:id`) da 400 por tamaño, sin `fields`. | D-40 |
| PH-25 | La solicitud número 11 de la misma IP en 15 minutos a la ruta de extracción: 429 `RATE_LIMITED` y el motor no se invoca. | D-42 |
| PH-26 | En `PUT .../scanned-text/...`: JSON mal formado 400, `Origin` distinto 403, `Content-Type` no JSON 400. | CA-010, SPEC-001 §8.2 |
| PH-27 | Un texto con marcas HTML se guarda y se devuelve como texto, sin cambios. | §8 |
| PH-28 | La búsqueda por una palabra que solo aparece en el texto del índice no devuelve el libro. | RN-O08 |
| PH-29 | Eliminar un libro con texto de índice y de portada: no queda ninguna fila con su `id`. | RN-O10 |

### 9.3. Información del libro (`tests/books/details.test.js`)

| ID | Caso | CA |
|---|---|---|
| PI-01 | Sin sesión, `GET /api/books/:id/details`: 200 con la información del libro. | HU-007 CA-001, CA-008 |
| PI-02 | Con sesión de Administración y sin sesión, la respuesta es exactamente la misma. | CA-008 |
| PI-03 | Un libro completo devuelve `id`, `title`, `author`, `description`, `quantity`, `shelfLabel`, `categories`, `indexText` y `coverText`, y no incluye `createdAt`, `updatedAt` ni columnas normalizadas. | CA-001, CA-003, RN-I05 |
| PI-04 | Un libro sin descripción, sin estante, sin categorías y sin textos devuelve nulos y `categories` vacía. | CA-002, CA-004, CA-006, CA-011 |
| PI-05 | Un libro con cantidad 0 devuelve `quantity` 0. | CA-005 |
| PI-06 | Las categorías se devuelven con `id` y `name`, ordenadas por nombre normalizado e identificador. | CA-010 |
| PI-07 | Un texto con saltos de línea y marcas HTML se devuelve sin alterar. | CA-003, RN-I04 |
| PI-08 | Libro inexistente o con `id` inválido (`abc`, `0`, `-1`, `1.5`): 404 «El libro no existe.» | CA-007 |
| PI-09 | Un libro eliminado después de una primera consulta responde 404 en la segunda. | CA-007 |
| PI-10 | La consulta refleja los datos vigentes tras editar, asignar estante o categorías, o guardar un texto. | RN-I05 |
| PI-11 | La ruta no modifica ningún dato (la base queda igual antes y después). | RN-I01 |
| PI-12 | `GET /api/books/:id` sigue dando 401 sin sesión y no devuelve `categories` ni textos digitalizados. | D-32 |
| PI-13 | `GET /api/books?q=` sigue sin devolver descripción, categorías ni textos. | SPEC-001 §6 |

### 9.4. Categorías (`tests/books/categories.test.js`)

| ID | Caso | CA |
|---|---|---|
| PJ-01 | Sin sesión, `POST`, `PUT` y `DELETE` de `/api/categories` y `PUT /api/books/:id/categories`: 401 y nada cambia. | HU-009 CA-009 |
| PJ-02 | Sin sesión, `GET /api/categories` y `GET /api/categories/:id/books`: 200. | CA-010 |
| PJ-03 | Crear con nombre válido: 201, `name` recortado, aparece en `GET /api/categories` y persiste tras reabrir la base. | CA-001 |
| PJ-04 | Nombre ausente, nulo, vacío, solo espacios o que no es texto: 400 con `fields.name`. De 50 caracteres: 201. De 51: 400. | CA-002 |
| PJ-05 | Crear una categoría repetida (con otras mayúsculas, tildes o espacios): 409 y no se crea. | CA-003 |
| PJ-06 | Mayúsculas y espacios internos se guardan tal como se escriben (`" Ciencia  Ficción "` → `"Ciencia  Ficción"`). | RN-C03 |
| PJ-07 | Renombrar con un nombre válido: 200. Los libros que la tienen la muestran con el nombre nuevo en `details`. | CA-004 |
| PJ-08 | Renombrar al nombre de otra categoría: 409. Cambiar solo mayúsculas o tildes de su propio nombre, o enviar el mismo: 200. | CA-003, RN-C04 |
| PJ-09 | Renombrar con nombre inválido: 400. Categoría inexistente: 404 incluso con cuerpo inválido. | CA-002, D-21 |
| PJ-10 | Eliminar: 204. La categoría desaparece de la lista y de los libros. Los libros conservan sus demás datos y su `updatedAt`. | CA-005, RN-C05 |
| PJ-11 | Eliminar una categoría inexistente, ya eliminada o con `id` inválido: 404 «La categoría no existe.» `DELETE /api/categories` sin identificador: 404 y no se elimina nada. | RN-C09 |
| PJ-12 | Asignar dos categorías: 200 con ambas. `details` las muestra y persisten tras reabrir la base. | CA-006 |
| PJ-13 | Asignar `[3]` a un libro con `[1, 2]` deja únicamente `[3]`. | RN-C06 |
| PJ-14 | Asignar `[]`: 200 y el libro queda sin categorías y fuera de todos los filtros. | CA-007 |
| PJ-15 | `[1, 1, 2]` se trata como `[1, 2]`. | D-36 |
| PJ-16 | Diez categorías: 200. Once: 400 con `fields.categoryIds`. | D-35 |
| PJ-17 | `categoryIds` ausente, que no es lista, o con elementos que no son enteros positivos (`"1"`, `1.5`, `0`, `-1`, `null`): 400 y nada cambia. | §6.9 |
| PJ-18 | Una categoría inexistente en la lista: 400 con `fields.categoryIds` y no se guarda nada, ni siquiera las demás. Libro inexistente: 404, que prevalece. | CA-008, D-21 |
| PJ-19 | Asignar categorías no modifica los demás datos del libro ni su `updatedAt`. | D-34 |
| PJ-20 | `GET /api/categories`: todas las categorías, también las sin libros, ordenadas por nombre normalizado. Sin categorías: 200, lista vacía y `total` 0. | CA-013, RN-C08 |
| PJ-21 | `GET /api/categories/:id/books`: solo los libros con esa categoría, con `id`, `title`, `author`, `quantity` y `shelfLabel`, en el orden indicado, con `meta.total` y `meta.category`. | CA-010, CA-014 |
| PJ-22 | Un libro agotado y un libro sin estante aparecen en el filtro con sus datos. | CA-010 |
| PJ-23 | Categoría sin libros: 200, lista vacía y `total` 0. | CA-011 |
| PJ-24 | Categoría inexistente o con `id` inválido (`abc`, `0`, `-1`, `1.5`): 404 «La categoría no existe.» | CA-015 |
| PJ-25 | Un libro con varias categorías aparece una sola vez en el filtro de cada una de ellas. | CA-010 |
| PJ-26 | Tras eliminar un libro, desaparece del filtro y su categoría sigue existiendo. | HU-005, D-34 |
| PJ-27 | `GET /api/books?q=` no cambia: buscar el nombre de una categoría no devuelve libros por ese motivo. | RN-C10 |
| PJ-28 | En las rutas de modificación de categorías: JSON mal formado 400, `Origin` distinto 403, `Content-Type` no JSON 400. | SPEC-001 §8.2 |
| PJ-29 | Un nombre de categoría con marcas HTML se guarda y se devuelve como texto, sin cambios. | §8 |

### 9.5. Interfaz

Se verifica manualmente (§10). Además, una revisión del código confirma que no hay atributos `style`, manejadores `on…`, bloques `<script>` o `<style>` con contenido, ni uso de `innerHTML`, y que `tesseract.js` solo se importa en `ocr.service.js`.

## 10. Plan de verificación

Cada paso lo ejecuta una persona. El resultado lo registra quien lo ejecutó (SPEC-000 §7.2). No se marca como ejecutado un paso que no se ejecutó. La numeración continúa la de SPEC-002 (último: V-63).

### 10.1. Preparación

1. Partir de `develop` con el Sprint 2 integrado. Instalar dependencias con `npm install`.
2. Con la aplicación detenida, **copiar el archivo de la base de desarrollo** antes de migrar. Trabajar siempre con la base de **desarrollo**, nunca con la de producción.
3. Ejecutar `npm test` con la suite completa de los Sprints 1 y 2 (117 pruebas al cierre del Sprint 2) y registrar el resultado real (§3.5 A).
4. Ejecutar y registrar el prototipo del OCR (§3.5 B).
5. Tener en la base de desarrollo al menos cuatro libros, entre ellos uno con cantidad 0 y uno sin estante. Preparar tres fotografías de prueba (un índice, una portada y una con poca luz), una imagen en blanco, un PDF y una imagen de más de 5 MB.

### 10.2. Migraciones

| Paso | Acción | Resultado esperado |
|---|---|---|
| V-64 | Con la copia de la base del Sprint 2 con libros, ejecutar `npm run db:migrate`. | Se aplican `001` y `002`. Los libros conservan sus datos. |
| V-65 | Ejecutar `npm run db:migrate` otra vez. | Informa que no hay migraciones pendientes y no cambia nada. |
| V-66 | Con otra copia de la base del Sprint 2 sin migrar, ejecutar `npm run dev`. | El servidor no inicia e indica ejecutar `npm run db:migrate`. |
| V-67 | Con una base nueva creada con `npm run db:init`, ejecutar `npm run db:migrate` y luego `npm run dev`. | No se aplica ninguna migración y el servidor inicia. |

### 10.3. HU-008

| Paso | Acción | Resultado esperado |
|---|---|---|
| V-68 | Iniciar sesión, buscar un libro y pulsar «Digitalizar». | Aparece la sección con las opciones «Índice» y «Portada» sin marcar y el selector de fotografías. |
| V-69 | Pulsar «Extraer texto» sin elegir sección y luego sin fotografías. | Mensajes que indican qué falta. No se envía nada. |
| V-70 | Elegir «Índice», seleccionar la fotografía de un índice y pulsar «Extraer texto». | Se muestra «Extrayendo texto…» y después un cuadro editable con el texto. Todavía no se guardó nada. |
| V-71 | Añadir tres fotografías en selecciones sucesivas, quitar una de la lista y extraer. | El texto se une en el orden de la lista, sin la fotografía quitada. |
| V-72 | Probar un PDF, una imagen de más de 5 MB y seis fotografías. | No se procesa nada. Se indica el motivo y no se guarda nada. |
| V-73 | Extraer con la imagen en blanco. | Mensaje de que no se pudo obtener el texto. Se puede intentar con otras fotografías. |
| V-74 | Corregir el texto y pulsar «Guardar texto». | Confirmación y regreso a la búsqueda. El texto aparece en la información del libro (V-86). |
| V-75 | Digitalizar de nuevo el índice del mismo libro y pulsar «Guardar texto». Cancelar el aviso y repetir confirmando. | El aviso de reemplazo aparece. Cancelar conserva el texto actual. Confirmar lo reemplaza. |
| V-76 | Vaciar el cuadro (o dejar solo espacios) y guardar. | «El texto no puede estar vacío.» No se guarda nada. |
| V-77 | Cancelar en el paso de selección y en el de revisión. | Vuelve a la búsqueda. El libro conserva todos sus datos. |
| V-78 | Eliminar el libro desde otra sesión y luego extraer o guardar desde la primera. | «El libro no existe.» Vuelve a la búsqueda. |
| V-79 | Digitalizar la «Portada» del mismo libro. | Se guarda sin modificar el texto del índice. |
| V-80 | Con la conexión a Internet del equipo desactivada, repetir V-70. | La extracción funciona sin descargar nada. |
| V-81 | Reiniciar el servidor y abrir la información del libro. | Los textos siguen guardados. |
| V-82 | Tras varias extracciones, revisar `data/` y las carpetas temporales de la aplicación. | No hay archivos de fotografías. |

### 10.4. HU-007

| Paso | Acción | Resultado esperado |
|---|---|---|
| V-83 | En la página pública, buscar un libro con descripción, categorías y estante, y pulsar «Ver información». | Panel con título, autor, descripción, categorías, estante y cantidad. |
| V-84 | Abrir la información de un libro sin descripción, sin categorías y sin estante. | «Sin descripción», «Sin categorías» y «Estante no asignado». |
| V-85 | Abrir la información de un libro con cantidad 0. | Cantidad 0 con la marca «agotado». |
| V-86 | Abrir un libro con texto de índice y de portada, y otro sin ellos. | El primero muestra las secciones con sus saltos de línea. El segundo no muestra secciones ni mensajes. |
| V-87 | Cerrar el panel con el botón y con Escape. | Se vuelve a los mismos resultados. El foco vuelve al botón «Ver información». |
| V-88 | Eliminar el libro desde otra sesión y pulsar «Ver información» en la lista que sigue abierta. | «El libro no existe.» sin datos. |
| V-89 | Abrir la información del mismo libro con sesión de Administración y sin sesión. | Los mismos datos. Solo el administrador ve «Editar» y «Eliminar» en la tarjeta. |
| V-90 | Registrar un libro con marcas HTML en título y descripción (por ejemplo `<b>x</b>`) y abrir su información. | Se muestran como texto literal. |
| V-91 | Abrir el panel con el teclado y recorrerlo. Probar con un texto largo. | El foco queda dentro del panel. El texto largo se desplaza dentro del panel, no en la página. |

### 10.5. HU-009

| Paso | Acción | Resultado esperado |
|---|---|---|
| V-92 | Sin categorías, pulsar «Gestionar categorías». | «Todavía no hay categorías.» |
| V-93 | Crear una categoría válida. | Confirmación y aparece en la lista. |
| V-94 | Crear con nombre vacío, de solo espacios y de 51 caracteres. | No se crea. Se indica el motivo. |
| V-95 | Crear una categoría repetida con otras mayúsculas o tildes. | «Esa categoría ya existe.» |
| V-96 | Renombrar una categoría que tiene libros y abrir la información de uno. | Los libros la muestran con el nombre nuevo. |
| V-97 | Desde un resultado, pulsar «Categorías», marcar dos y guardar. | Confirmación. La información del libro muestra ambas. |
| V-98 | Volver a «Categorías» del libro, dejar todas sin marcar y guardar. | El libro queda «Sin categorías». |
| V-99 | Con once categorías creadas, marcar las once y guardar. | Se rechaza con el mensaje del máximo de 10. No se guarda nada. |
| V-100 | Con «Categorías del libro» abierta, eliminar una categoría desde otra sesión, marcarla y guardar. | Mensaje de que alguna categoría ya no existe. La lista de casillas se actualiza. |
| V-101 | Eliminar una categoría con libros: cancelar y luego confirmar. | Cancelar no cambia nada. Confirmar la elimina y los libros siguen sin ella. |
| V-102 | Pulsar «Filtrar» sin elegir una categoría. | «Elija una categoría para ver sus libros.» No se muestra ningún libro. |
| V-103 | Sin sesión, en la página pública, elegir una categoría con libros y pulsar «Filtrar». | Lista con título, autor, cantidad y estante, con «agotado» y «Estante no asignado» donde corresponda, en orden alfabético. Cada tarjeta solo ofrece «Ver información». |
| V-104 | Filtrar por una categoría sin libros. | «No hay libros en esta categoría.» |
| V-105 | Eliminar la categoría desde otra sesión y filtrar con la lista antigua. | «La categoría no existe.» y el selector se actualiza. |
| V-106 | En el área de administración, filtrar, editar uno de los libros y guardar. | Las tarjetas ofrecen las cinco acciones. Tras guardar, se repite el filtro. |
| V-107 | Sin categorías creadas, abrir el filtro. | «Todavía no hay categorías.» y el selector desactivado. |

### 10.6. Perfiles y acceso (cierre de HU-006 CA-009 y CA-010)

| Paso | Acción | Resultado esperado |
|---|---|---|
| V-108 | En la página pública, con y sin sesión, revisar las tarjetas de la búsqueda y del filtro. | Cada tarjeta ofrece solo «Ver información». |
| V-109 | En el área de administración, revisar las tarjetas de la búsqueda y del filtro. | Cada tarjeta ofrece «Ver información», «Editar», «Eliminar», «Digitalizar» y «Categorías». |
| V-110 | Sin sesión, enviar con `curl` solicitudes de modificación a la extracción, el guardado de texto, las categorías y la asignación de categorías. Comprobar también `GET /api/books/:id`. | 401 en todas. No cambia nada. |
| V-111 | Con la sesión cerrada en otra pestaña, ejecutar «Digitalizar», «Categorías» o crear una categoría. | Redirige a `login.html`. |

### 10.7. Interfaz

| Paso | Acción | Resultado esperado |
|---|---|---|
| V-112 | Revisar las siete secciones, el panel y los diálogos a 320 px y en escritorio. | Se ven y se usan bien. Sin desplazamiento horizontal. |
| V-113 | Usar todo solo con teclado: filtro, panel, lista de fotografías, formularios y diálogos. | Todo es alcanzable. El foco es visible y queda atrapado en los diálogos. Escape los cierra. |
| V-114 | Revisar los anuncios `aria-live` de éxito, error y «Extrayendo texto…». | Se anuncian. |
| V-115 | Revisar contraste y los botones de peligro. | Mínimo 4.5:1. Se entienden sin color. |
| V-116 | Revisar la consola del navegador. | Sin errores de política de seguridad de contenido. |
| V-117 | Si Nginx ya está configurado, subir cinco fotografías de 5 MB. | No responde 413. Si no está configurado, se deja registrado como no ejecutado. |

## 11. Definition of Done aplicable

Se aplica la Definition of Done de SPEC-000 §7 completa para este incremento:

| Apartado | Aplica |
|---|---|
| §7.1 Código | Sí. |
| §7.2 Calidad | Sí. Pasan las pruebas de §9, incluida la suite de los Sprints 1 y 2, y se ejecutan los pasos de §10. |
| §7.3 Seguridad | Sí. `npm audit` sin vulnerabilidades altas en las dependencias de producción, y `multer` en 2.1.0 o superior. |
| §7.4 Base de datos | Sí. Hay cambios de esquema: las migraciones `001` y `002` están reflejadas en `schema.sql` (PG-07). Se verifica la persistencia (PH-15, PJ-03, PJ-12). |
| §7.5 Interfaz | Sí. |
| §7.6 Documentación y Git | Sí. Ramas y commits según SPEC-000 §6. `README.md` actualizado. |
| §7.7 Cierre de SPEC-000 | No aplica. |

**Excepciones cerradas:** HU-006 CA-009 y CA-010, que quedaron parcialmente verificadas desde el Sprint 1, se verifican completas con V-108 y V-109 (D-47).

**Cierre de esta especificación:** el archivo existe en `docs/SPECT/`, fue aprobado por el equipo y se registró con un commit `docs:` en la rama correspondiente.

---

## Anexo A. Matriz de trazabilidad HU → CA → SPEC-003

Las tareas que implementan cada fila se asignan en `docs/sprint/SPRINT-003-backlog.md`.

| HU | CA | Elementos de SPEC-003 | Pruebas |
|---|---|---|---|
| HU-008 | CA-001 Iniciar la digitalización desde la búsqueda | §7.1, §7.7 | V-68 |
| | CA-002 Extracción y revisión | §6.1, §7.7, RN-O04 | PH-02, PH-03, PH-14, V-70, V-71 |
| | CA-003 Guardar el texto revisado | §6.2, §7.7, RN-O05 | PH-15, PH-16, PH-20, V-74, V-81 |
| | CA-004 Reemplazo de un texto existente | §6.2, §7.7, D-43 | PH-17, PH-23, V-75 |
| | CA-005 Cancelación | §7.7, RN-O06 | PH-14, V-77 |
| | CA-006 Archivo no válido | §6.1, D-38 | PH-07 a PH-10, V-72 |
| | CA-007 Fallo de extracción | §6.1, D-41 | PH-04, PH-05, PH-06, V-73 |
| | CA-008 Texto vacío al confirmar | §6.2 | PH-18, PH-19, V-76 |
| | CA-009 Libro inexistente | §6.1, §6.2, RN-O09 | PH-11, PH-22, V-78 |
| | CA-010 Restringida a la Administración | §6.1, §6.2, §8 | PH-01, PH-13, PH-26, V-110, V-111 |
| HU-007 | CA-001 Abrir la información desde la búsqueda | §6.3, §7.2 | PI-01, PI-03, V-83 |
| | CA-002 Libro sin descripción | RN-I03 | PI-04, V-84 |
| | CA-003 Texto del índice y de la portada existentes | §6.3, RN-I02, RN-I04 | PI-03, PI-07, V-86 |
| | CA-004 Texto del índice y de la portada inexistentes | RN-I03 | PI-04, V-86 |
| | CA-005 Libro agotado | RN-I03 | PI-05, V-85 |
| | CA-006 Libro sin estante | RN-I03 | PI-04, V-84 |
| | CA-007 Libro inexistente | §6.3, §7.2 | PI-08, PI-09, V-88 |
| | CA-008 Misma información para todos | §6.3, RN-I07, RN-T08 | PI-02, V-89 |
| | CA-009 Cerrar el panel | §7.2, RN-I06 | V-87 |
| | CA-010 Libro con categorías | §6.3 | PI-06, V-83, V-97 |
| | CA-011 Libro sin categorías | RN-I03 | PI-04, V-84 |
| HU-009 | CA-001 Crear una categoría | §6.5, §7.5 | PJ-03, V-93 |
| | CA-002 Nombre de categoría no válido | RN-C03, §6.5, §6.6 | PJ-04, PJ-09, V-94 |
| | CA-003 Categoría repetida | RN-C04, §6.5, §6.6 | PJ-05, PJ-08, V-95 |
| | CA-004 Renombrar una categoría | §6.6, §7.5 | PJ-07, V-96 |
| | CA-005 Eliminar una categoría | §6.7, RN-C05, D-34 | PJ-10, V-101 |
| | CA-006 Asignar categorías a un libro | §6.9, §7.6, RN-C06 | PJ-12, PJ-13, V-97 |
| | CA-007 Libro sin categorías | §6.9 | PJ-14, V-98 |
| | CA-008 Libro o categoría inexistente | §6.9, RN-C09 | PJ-18, V-100 |
| | CA-009 Gestión restringida a la Administración | §6.5 a §6.7, §6.9, §8 | PJ-01, V-110, V-111 |
| | CA-010 Filtrar por una categoría | §6.8, §7.3, D-33 | PJ-02, PJ-21, PJ-22, PJ-25, V-103 |
| | CA-011 Categoría sin libros | §6.8, §7.3 | PJ-23, V-104 |
| | CA-012 Sin categoría elegida | §7.3, RN-C07 | V-102 |
| | CA-013 Sin categorías creadas | §6.4, §7.3 | PJ-20, V-92, V-107 |
| | CA-014 Orden de los resultados | §6.8, RN-C11 | PJ-21, V-103 |
| | CA-015 Categoría eliminada antes de filtrar | §6.8, RN-C09 | PJ-24, V-105 |
| | CA-016 Opciones por perfil | §7.1, RN-T08 | V-103, V-106, V-108, V-109 |
| HU-006 | CA-009 Búsqueda del estudiante (cierre) | §7.1, RN-T08 | V-108 |
| | CA-010 Búsqueda del administrador (cierre) | §7.1, RN-T08 | V-109 |

---

## Anexo B. Ajustes documentales y actualizaciones propuestas

### B.1. Actualizaciones propuestas a SPEC-000

Conforme a SPEC-000 §12.3, este SPEC-003 declara las siguientes excepciones y propone actualizar SPEC-000:

| Sección | Propuesta | Aplicado |
|---|---|---|
| §10 #2 (Listado) | Añadir la excepción del filtro por categoría (D-33): «No existe listado completo del catálogo. Se llega a los libros mediante búsqueda (Estudiantes y Administración). Excepciones: la Administración, con sesión válida, dispone de las listas de asignación de estante; y Estudiantes y Administración pueden elegir una categoría y ver sus libros (filtro por categoría).» | Terminado (02/12/2026) |
| §4.1 (tecnologías del Sprint 3) | Añadir `multer` (2.1.0 o superior) y `@tesseract.js-data/spa` (D-38 y D-39). La capacidad 9 no añade tecnologías. | Terminado (02/12/2026) |
| §4.4 y §4.8 (carga de archivos y tipo de contenido) | En §4.4, sustituir «El tipo de contenido `multipart` de esas rutas se declara en SPEC-003» por la declaración: `POST /api/books/:id/ocr` exige `multipart/form-data` con `Origin` verificado, y `PUT /api/books/:id/scanned-text/:section` admite JSON de hasta 128 kB (D-40). En §4.8 (protección CSRF), añadir a «Los métodos que modifican exigen `Content-Type: application/json`» la excepción de `POST /api/books/:id/ocr`. | Terminado (02/12/2026) |
| §4.7 (códigos de error) | Añadir 422 `OCR_NO_TEXT`: la extracción no obtuvo texto legible (D-41). | Terminado (02/12/2026) |
| §4.11 (operación de la base de datos) | Añadir el comportamiento de `init-db.js` ante bases nuevas y existentes, y la comprobación de migraciones pendientes al iniciar el servidor (D-31). | Terminado (02/12/2026) |
| §4.12 (scripts npm) | Añadir `npm run db:migrate`, que ejecuta `scripts/migrate.js`. | Terminado (02/12/2026) |
| §8.1 (reglas anticipadas) | Las reglas de §4.1 y §4.4 sobre OCR y carga de archivos dejan de ser anticipadas: son vigentes desde el Sprint 3. | Terminado (02/12/2026) |
| §10 #3 (Detalle del libro) | Ampliar «Muestra el estante asignado, si lo tiene» con: «Muestra título, autor, descripción, categorías, estante, cantidad y, si existen, el texto del índice y el de la portada.» | Terminado (02/12/2026) |
| §10 (Límites de campos) | Añadir a la tabla: nombre de categoría, obligatorio, de 1 a 50 caracteres; categorías por libro, de 0 a 10; texto digitalizado del índice y de la portada, opcional, de 1 a 20000 caracteres; fotografías por digitalización, de 1 a 5, de hasta 5 MB cada una. | Terminado (02/12/2026) |
| §11 (Glosario) | Añadir «Categoría» (nombre de una lista gestionada por la Administración con el que se agrupan libros; un libro puede tener varias) y «Texto digitalizado» (texto extraído por OCR del índice o de la portada de un libro y revisado por la Administración). | Terminado (02/12/2026) |

Sin cambios en §3 (la carpeta `src/database/migrations/` ya está prevista) ni en §4.9 (no hay variables de entorno nuevas).

### B.2. Ajustes propuestos a SPEC-001 y SPEC-002

| Sección | Ajuste | Aplicado |
|---|---|---|
| SPEC-002 §6.3 | Sustituir «La consulta pública de detalle se definirá con la capacidad 7» por «La consulta pública de detalle es `GET /api/books/:id/details` (SPEC-003 §6.3)» (D-32). | Pendiente |
| SPEC-002 §8 | Ampliar «La descripción solo se expone por `GET /api/books/:id`» con «y por `GET /api/books/:id/details`, pública (SPEC-003 D-32)». | Pendiente |
| SPEC-002 §4.4, RN-T07 | Anotar que RN-T08 de SPEC-003 sustituye a RN-T07. | Pendiente |
| SPEC-002 §2.1, D-22 | Anotar que las primeras migraciones llegan en el Sprint 3 (SPEC-003 D-30) y que SPEC-002 §3.2 deja de excluir el mecanismo de migraciones. | Pendiente |
| SPEC-002 §2.1, D-25 | Anotar que SPEC-003 D-44 amplía la repetición de la última búsqueda a la última acción de listado, sea búsqueda o filtro. | Pendiente |
| SPEC-002 §2.1, D-27 | Anotar que «Ver información» y el panel de detalle se completan en el Sprint 3 (SPEC-003 D-47). | Pendiente |
| SPEC-001 §7.5 | Anotar que el panel de detalle se define en SPEC-003 §7.2. | Pendiente |

### B.3. Historias de usuario

No se requieren ajustes adicionales a HU-001 a HU-009 respecto a lo ya aplicado. Los límites que las historias delegan a esta especificación quedan fijados así:

| Historia | Límite delegado | Valor y decisión |
|---|---|---|
| HU-008 RN-004 | Tamaño máximo por archivo y número máximo de fotografías | 5 MB y 5 fotografías (D-38) |
| HU-008 RN-008 | Longitud máxima del texto digitalizado | 20000 caracteres (D-40) |
| HU-009 RN-003 | Longitud máxima del nombre y máximo de categorías por libro | 50 caracteres y 10 categorías (D-35) |

Los valores son iniciales: se confirman con el equipo al aprobar esta especificación.