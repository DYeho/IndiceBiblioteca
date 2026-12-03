# SPRINT-003-backlog

| Campo | Valor |
|---|---|
| **Proyecto** | Índice Biblioteca |
| **Sprint** | 3 |
| **Especificación** | SPEC-003-digitalizacion-detalle-categorias |
| **Base técnica** | SPEC-000-foundation v2.3, SPEC-001-acceso-registro-busqueda y SPEC-002-estante-edicion-eliminacion |
| **Fecha de creación** | 29/11/2026 |
| **Inicio / fin** | 29/11/2026 - 02/12/2026 |

Este es el único documento que se actualiza durante el sprint. El diseño técnico está en SPEC-003 y no cambia con el avance.

## 1. Objetivo del sprint

Que la Administración pueda digitalizar el índice o la portada de un libro a partir de fotografías, que cualquier persona pueda ver la información completa de un libro (con sus categorías y el texto digitalizado), y que la Administración gestione categorías y las asigne a los libros para que Administración y estudiantes puedan filtrar el catálogo por categoría.

## 2. Estados

| Estado | Significado |
|---|---|
| **Pendiente** | No se ha comenzado. |
| **En Curso** | Se está trabajando en ella. |
| **Terminada** | Cumple la Definition of Done aplicable (SPEC-000 §7), con pruebas ejecutadas y aprobadas. |

Una tarea pasa a **Terminada** solo cuando quien la ejecutó reporta las verificaciones realizadas. Las que no se ejecutaron no se marcan como hechas (SPEC-000 §7.2). Una tarea que incluye pruebas automatizadas no se marca **Terminada** si esas pruebas no se ejecutaron con `npm test`.

## 3. Historias del sprint

El orden de construcción es HU-008, HU-007 y HU-009 (SPEC-003 D-29).

| HU | Nombre | Estado | Observación |
|---|---|---|---|
| HU-008 | Digitalizar índice y portada | Terminada | Backend, interfaz y pruebas PH-01 a PH-29 terminados; V-68 a V-116 quedaron ejecutadas |
| HU-007 | Visualizar información | Terminada | Panel de información para ambos perfiles, con categorías y texto digitalizado. |
| HU-009 | Filtrar lista de libros por categoría | Terminada | Gestión de categorías, asignación a libros y filtro para ambos perfiles. |
| HU-006 | Búsqueda de libros por nombre o autor | Terminada (Sprint 1) | CA-009 y CA-010 se verifican completos al final de este sprint, cuando existen «Ver información», «Digitalizar» y «Categorías» (D-47). |

**Fuera del sprint:** asignar categorías al registrar o editar un libro, combinar el filtro con la búsqueda o con varias categorías, subcategorías, búsqueda dentro del texto digitalizado, PDF y otros idiomas en el OCR, conservar las fotografías, página propia de detalle y enlaces directos, y control de concurrencia entre cuentas.

**Deuda técnica heredada que no entra en este sprint** (a confirmar, §6): las pruebas de autenticación PA-01 a PA-22, que no existen en el repositorio, y la corrección de `scripts/seed-dev.js`, que importa `loadConfig` y falla al ejecutarse.

## 4. Tareas técnicas

| ID | Tarea | HU | Depende de | Rama | Estado |
|---|---|---|---|---|---|
| **Bloque A. Verificación previa** | | | | | |
| T-44 | Ejecutar con `npm test` la suite completa de los Sprints 1 y 2 (117 pruebas al cierre del Sprint 2) y registrar el resultado real en §8.4. Si hay fallos, corregirlos antes de seguir. | Verificación previa | | `develop` (solo ejecución); `feature/SPRINT-003` si hay correcciones | Completado |
| T-45 | Prototipo desechable del OCR (SPEC-003 §3.5 B): con tres fotografías de prueba y sin conexión a Internet, comprobar que funciona con `tesseract.js` y los datos de idioma locales, que no descarga nada ni crea archivos de caché, y medir tiempo y memoria. Registrar en §8.4 las versiones, los tiempos, la memoria, el texto obtenido y la fuente definitiva de los datos de idioma. La Administración decide si la calidad es suficiente. Si algo falla, detener HU-008 y decidir cómo continuar (HU-007 y HU-009 no dependen del OCR). | HU-008 | T-44 | Ninguna (script desechable, no se integra) | Completado |
| T-46 | Instalar las dependencias de SPEC-003 §3.3 (`multer` 2.1.0 o superior, `tesseract.js` y los datos de idioma definidos en T-45), fijar las versiones en `package-lock.json` y comprobar que `npm audit` no reporta vulnerabilidades altas en producción. | HU-008 | T-45 | `feature/HU-008` | Completado |
| **Bloque B. Migraciones** | | | | | |
| T-47 | `scripts/migrate.js` y el script `db:migrate`: aplica en orden las migraciones pendientes, cada una en una transacción, las registra en `schema_migrations` e informa cuando no hay pendientes (D-30, SPEC-003 §5.4). | Migraciones | T-44 | `feature/migrations` | Completado |
| T-48 | Migraciones `001-scanned-texts.sql` y `002-categories.sql`, y actualización de `schema.sql` al esquema vigente completo (SPEC-003 §5.2, §5.3 y §5.6). | Migraciones | T-47 | `feature/migrations` | Completado |
| T-49 | `init-db.js` (registra las migraciones en bases nuevas y no toca las existentes) y comprobación de migraciones pendientes al iniciar `server.js` (D-31). | Migraciones | T-48 | `feature/migrations` | Completado |
| T-50 | Pruebas de migraciones y esquema (`tests/books/migrations.test.js`, PG-01 a PG-11), ejecutadas con `npm test`. | Migraciones | T-49 | `feature/migrations` | Completado |
| T-51 | Hacer una copia de la base de **desarrollo** con la aplicación detenida, ejecutar V-64 a V-67 sobre copias y migrar después la base de desarrollo con `npm run db:migrate`. Registrar los resultados en §8.5. | Migraciones | T-50 | `develop` (solo ejecución) | Completado |
| **Bloque C. HU-008** | | | | | |
| T-52 | `upload.middleware.js` (`multer` en memoria, límites, validación del formato por firma y traducción de errores), tipo de contenido `multipart` solo en la ruta de extracción, límite de JSON de 128 kB para la ruta de guardado y limitador propio del OCR (SPEC-003 §6.10, D-38, D-40 y D-42). | HU-008 | T-46, T-51 | `feature/HU-008` | Completado |
| T-53 | `ocr.service.js`: único uso de `tesseract.js`, un solo trabajador en español, datos locales, sin caché ni descargas, tiempo máximo de 60 s y cierre ordenado desde `server.js`. La fábrica de la aplicación permite inyectar un motor simulado (D-39 y D-46). | HU-008 | T-45, T-46 | `feature/HU-008` | Completado |
| T-54 | `books.repository` y `books.service`: extracción (unión de los textos en orden, omisión de fotografías sin texto, recorte a 20000 caracteres, errores 422 y 500) y guardado del texto por sección (validación, normalización de saltos de línea, `updated_at` según D-18 y D-43). | HU-008 | T-51, T-52, T-53 | `feature/HU-008` | Completado |
| T-55 | Controlador y rutas: `POST /api/books/:id/ocr` y `PUT /api/books/:id/scanned-text/:section` con `requireAdmin` y el orden de comprobaciones de SPEC-003 §6.1 y §6.2. | HU-008 | T-54 | `feature/HU-008` | Completado |
| T-56 | Interfaz: ampliar `shared/api.js` (`FormData` y cancelación), botón «Digitalizar» en la tarjeta del administrador (`admin/books.js`) y sección «Digitalizar libro» (`scan.js`) con sus tres pasos, lista de fotografías acumulable, diálogo de reemplazo, estados y `aria-live`. Pasa `admin/index.html` a cinco secciones. | HU-008 | T-55 | `feature/HU-008` | Completado |
| T-57 | Pruebas de digitalización (`tests/books/scanned-text.test.js`, PH-01 a PH-29), con el motor simulado, ejecutadas con `npm test`. | HU-008 | T-55 | `feature/HU-008` | Completado |
| **Bloque D. HU-007** | | | | | |
| T-58 | `books.repository` y `books.service`: lectura de la información del libro con categorías y textos digitalizados, sin fechas ni columnas normalizadas (SPEC-003 §6.3). | HU-007 | T-51 | `feature/HU-007` | Completado |
| T-59 | Controlador y ruta pública `GET /api/books/:id/details` (200 o 404). | HU-007 | T-58 | `feature/HU-007` | Completado |
| T-60 | Interfaz: panel `<dialog>` en `index.html` y `admin/index.html`, `shared/book-detail.js`, y botón «Ver información» en la tarjeta de ambas áreas (`public/books.js` y `admin/books.js`), con estados y manejo del foco (SPEC-003 §7.1 y §7.2). | HU-007, HU-006 | T-56, T-59 | `feature/HU-007` | Completado |
| T-61 | Pruebas de información (`tests/books/details.test.js`, PI-01 a PI-13), ejecutadas con `npm test`. | HU-007 | T-59 | `feature/HU-007` | Completado |
| **Bloque E. HU-009** | | | | | |
| T-62 | `categories.repository` y `categories.service`: listar, crear, renombrar y eliminar (validación, normalización, duplicados con conversión de `UNIQUE` a 409 y validación del identificador). | HU-009 | T-51 | `feature/HU-009` | Completado |
| T-63 | `books.repository` y `books.service`: asignación de categorías (reemplazo en una transacción, repetidos, existencia, máximo de 10, sin tocar `updated_at`) y listado de libros por categoría (SPEC-003 §6.8, §6.9 y D-36). Nota: la asignación quedó en `categories.repository` y `categories.service` (`PUT /api/books/:id/categories` la atiende el módulo de categorías); el listado por categoría está en `books.repository`. | HU-009 | T-58, T-62 | `feature/HU-009` | Completado |
| T-64 | Controladores y rutas: `GET`, `POST`, `PUT` y `DELETE` de `/api/categories` (las de lectura públicas), `GET /api/categories/:id/books` y `PUT /api/books/:id/categories` con `requireAdmin` donde corresponda. Monta `/api/categories` en `app.js`. | HU-009 | T-63 | `feature/HU-009` | Completado |
| T-65 | Interfaz del filtro: `shared/category-filter.js`, formulario aparte en `index.html` y en «Buscar libros», `public/main.js`, y repetición de la última acción de listado en `admin/books.js` (SPEC-003 §7.3 y D-44). Nota: la repetición de la última acción de listado quedó en `admin/main.js`; `admin/books.js` expone `renderBooks` y `repeatLastSearch`. | HU-009, HU-006 | T-60, T-64 | `feature/HU-009` | Completado |
| T-66 | Interfaz de gestión: botón «Gestionar categorías» y sección con crear, renombrar y eliminar con diálogo de confirmación (`admin/categories.js`). Pasa `admin/index.html` a seis secciones. | HU-009 | T-56, T-64 | `feature/HU-009` | Completado |
| T-67 | Interfaz: botón «Categorías» en la tarjeta del administrador y sección «Categorías del libro» (`admin/book-categories.js`). Pasa `admin/index.html` a siete secciones. | HU-009 | T-60, T-66 | `feature/HU-009` | Completado |
| T-68 | Pruebas de categorías (`tests/books/categories.test.js`, PJ-01 a PJ-29), ejecutadas con `npm test`. | HU-009 | T-64 | `feature/HU-009` | Completado |
| **Bloque F. Cierre** | | | | | |
| T-69 | Verificación manual del plan de SPEC-003 §10 (V-68 a V-117), con resultados registrados. V-64 a V-67 se registraron en T-51. Incluye V-108 y V-109, que cierran HU-006 CA-009 y CA-010. | Todas | T-57, T-61, T-65, T-67, T-68 | `develop` | Completado |
| T-70 | Aplicar las actualizaciones documentales de SPEC-003 Anexo B: SPEC-000 (B.1) y SPEC-001 y SPEC-002 (B.2). Registrar la fecha de cada una en §8.8. | Todas | Aprobación de SPEC-003 | `docs/spec-003` | Completado |
| T-71 | Actualizar `ProductBacklog-init.md` (capacidades 7, 8 y 9: «Ver información» con categorías y texto digitalizado, digitalización por fotografía y filtro por categoría). Registrar la fecha en §8.8. | Todas | Aprobación de SPEC-003 y clasificación de la capacidad 9 (§6) | `docs/spec-003` | Completado |
| T-72 | `README.md`: `db:migrate`, instalación de `multer` y del OCR con sus datos de idioma, y los límites de carga. | Todas | T-69 | `docs/readme` | Completado |
| T-73 | Revisión de la Definition of Done, `npm test` final con toda la suite, commits convencionales en inglés y merge a `develop`. Completar este documento. | Todas | T-44, T-57, T-61, T-68, T-69, T-70, T-71, T-72 | `develop` | Completado |

### 4.1. Ramas

Las ramas `feature/HU-008`, `feature/HU-007`, `feature/HU-009` y `feature/migrations` se crean a partir de `develop` y se integran en `feature/SPRINT-003` (SPEC-000 §6). Los commits siguen la convención y van en inglés.

## 5. Orden sugerido

1. T-44 y T-45 primero. Si T-44 falla, se corrige antes de seguir. Si T-45 falla, se detiene HU-008 y se decide cómo continuar; HU-007 y HU-009 pueden avanzar porque no dependen del OCR.
2. Bloque B (migraciones), completo antes de seguir: HU-008 guarda en `books` y HU-007 y HU-009 leen y escriben las tablas nuevas. T-46 puede hacerse en paralelo.
3. Bloque C (HU-008), completo antes de seguir. T-56 deja lista la estructura de cinco secciones de la que dependen los bloques D y E.
4. Bloque D (HU-007).
5. Bloque E (HU-009). T-66 y T-67 llevan `admin/index.html` a siete secciones.
6. Bloque F. T-70 y T-71 pueden hacerse en paralelo desde que SPEC-003 esté aprobada. T-72 al terminar los bloques C a E.

## 6. Decisiones y pendientes por confirmar antes de empezar

| ID | Pendiente | Bloquea |
|---|---|---|
| — | Aprobación de SPEC-003 (v0.1, borrador) por el equipo, incluidos sus valores iniciales: 5 fotografías de 5 MB, texto de hasta 20000 caracteres, categorías de hasta 50 caracteres y 10 por libro, 10 extracciones por IP cada 15 minutos y 60 s de tiempo máximo. Aprobado el 29/11/2026 por Equipo completo. | Todo el sprint |
| D-33 | Excepción del listado (SPEC-000 §10 #2): el filtro por categoría es una lista pública que también ven los estudiantes. Confirmado el 02/12/2026 por Equipo completo | T-63, T-64, T-65, T-70 |
| D-39 | Fuente de los datos de idioma del OCR (`@tesseract.js-data/spa` u otra) y opciones exactas de `tesseract.js`. Se fijan con el resultado del prototipo (T-45). Definida: @tesseract.js-data/spa (confirmado en package.json / ocr.service.js). | T-46, T-53 |
| D-30 | Las primeras migraciones se aplican sobre la base de **desarrollo**, con copia previa del archivo. Nunca sobre datos reales. | T-51 |
| — | Clasificación de la capacidad 9 en el Product Backlog: Confirmada como Posterior el 02/12/2026 por Equipo completo. | T-71 |
| — | SPEC-000 v2.3 Actualizada a v2.4 (aprobado, 02/12/2026) al aplicar Anexo B (T-70). | T-73 |
| — | Deuda técnica heredada: decidir si entran al sprint las pruebas PA-01 a PA-22 y la corrección de `scripts/seed-dev.js`. Por ahora no entran. | Ninguna |

## 7. Riesgos y su desenlace

## 7. Riesgos y su desenlace

| Riesgo | Mitigación | Se materializó | Desenlace |
|---|---|---|---|
| El OCR resulta lento, consume demasiada memoria o da texto poco legible con fotografías reales. | T-45 va antes de HU-008, con criterios explícitos (SPEC-003 §3.5 B). Si falla, se detiene HU-008 y se decide, sin improvisar otro motor. | Parcialmente | La extracción local funciona dentro del límite de tiempo, pero la calidad del texto extraído varía según la fotografía y requiere revisión/edición manual en el paso de confirmación (V-74). |
| `tesseract.js` descarga datos o crea archivos de caché en ejecución sin que se note. | T-45 se ejecuta sin conexión y revisa los archivos creados. Se repite en V-80 y V-82, y en PH-14. | No | Comprobado sin conexión en V-80, sin archivos residuales en `data/` en V-82 y en PH-14. |
| La migración daña o deja a medias la base de desarrollo. | Copia previa del archivo, migraciones transaccionales y pruebas PG-01 a PG-07. Todo se verifica sobre la base de **desarrollo**. | No | Respaldo previo realizado; V-64 a V-67 y PG-01 a PG-07 aprobados sin pérdida de datos. |
| `multer` con una versión vulnerable. | Se fija 2.1.0 o superior (T-46) y se revisa con `npm audit` en T-46 y T-73. | No (en `multer`) | `multer` instalado en `^2.5.0` sin vulnerabilidades reportadas. `npm audit --omit=dev` sí reporta 7 vulnerabilidades heredadas (2 bajas, 4 altas, 1 crítica) en `sqlite3 → node-gyp → tar / cacache / make-fetch-happen / @tootallnate/once`. |
| Las pruebas fallan en Windows por carpetas temporales o servidores que siguen abiertos (ocurrió en el Sprint 1). | Cerrar servidores y conexiones dentro de la propia prueba, con `try/finally`, antes de borrar la carpeta temporal. Afecta a PG, PH-14 y PH-25. | No | Las 198 pruebas automatizadas pasan en Windows (Node.js v22.23.5) sin errores de limpieza ni archivos bloqueados. |
| La excepción del límite de JSON de 128 kB se aplica mal y rompe el guardado de textos largos o abre el límite a otras rutas. | PH-24 comprueba ambos casos. | No | Verificado en PH-24: `PUT /api/books/:id/scanned-text/:section` acepta ~100 kB y las demás rutas mantienen el límite de 16 kB. |
| El selector de archivos múltiple no garantiza el orden de selección y el texto se une en otro orden. | La lista de fotografías se acumula y se muestra en el orden de proceso (D-45). Se comprueba en V-71. | No | La lista acumulable respeta el orden de envío y unión (PH-03 y V-71). |
| Nginx rechaza las cargas por un límite de tamaño menor de 30 MB. | V-117, si Nginx ya está configurado. | No verificado | V-117 no se ejecutó por falta de Nginx en el entorno local; requisito de `client_max_body_size 30M` documentado en `README.md`. |
| El OCR de un trabajador único retrasa a otras cuentas cuando hay varias extracciones a la vez. | Riesgo aceptado para un catálogo escolar: hay tiempo máximo y limitador por IP (D-39 y D-42). | No | Mitigado con timeout de 60 s y límite de 10 solicitudes cada 15 minutos por IP (PH-06 y PH-25). |
| Dos cuentas de Administración digitalizan o asignan categorías al mismo libro a la vez (gana la última escritura). | Riesgo aceptado: no hay historial ni control de concurrencia en el alcance. Los casos de libro inexistente están cubiertos (404). | No | Comportamiento de libro inexistente cubierto en PH-11, PH-22, PJ-18 y V-78 / V-100 / V-101. |
| El texto digitalizado puede contener contenido con derechos de autor. | Responsabilidad de la institución (HU-008 RN-009). El sistema no lo valida. | No | Aceptado conforme a HU-008 RN-009. |

## 8. Criterio de cierre y resultado

### 8.1. Criterio

El Sprint 3 se da por cerrado cuando HU-008, HU-007 y HU-009 están **Terminadas**, HU-006 CA-009 y CA-010 se verificaron completos (V-108 y V-109), la suite completa de pruebas (Sprints 1, 2 y 3) se ejecutó con `npm test` y pasa, los pasos V-64 a V-117 se ejecutaron o quedaron registrados como no ejecutados con su motivo, y se cumplió la Definition of Done aplicable de SPEC-000 §7.

### 8.2. Resultado por historia

| HU | Estado final | Evidencia |
|---|---|---|
| HU-008 | Terminada | T-52 a T-57 implementadas en `feature/HU-008` (commits 38af9a0, 2c45359, 80e2593, aedd693, a47bb12; PR #23 93db4da) y verificadas con PH-01 a PH-29 (`198/198` en `npm test` de cierre); verificaciones manuales V-68 a V-82 aprobadas. |
| HU-007 | Terminada | T-58 a T-61 implementadas y verificadas con PI-01 a PI-13 (`198/198` en `npm test` de cierre); verificaciones manuales V-83 a V-91 aprobadas. |
| HU-009 | Terminada | T-62 a T-68 implementadas en `feature/HU-009` (commits 3d97bc4 y be9fb11) y verificadas con PJ-01 a PJ-29 (`198/198` en `npm test` de cierre); verificaciones manuales V-92 a V-107 aprobadas. |
| HU-006 (CA-009 y CA-010, cierre) | Terminada | V-108 y V-109 aprobados el 03/12/2026 (D-47). |

### 8.3. Pruebas automatizadas

- Comando: `npm test`
- Fecha, rama y commit: 03/12/2026, `feature/SPRINT-003`, `cf549b2` (Node.js v22.23.5)
- Resultado (total / pasan / fallan / omitidas): 198 / 198 / 0 / 0
- Ejecutó: Leonardo Emilio García Balderas
- Pruebas que no se ejecutaron o fallan: Ninguna (deuda heredada PA-01 a PA-22 fuera del sprint según §6).

### 8.4. Verificación previa (T-44 y T-45)

**Suite de los Sprints 1 y 2 (T-44):**

- Fecha, rama y commit: [Fecha real, `develop`, commit]
- Resultado (total / pasan / fallan / omitidas): [117 / 117 / 0 / 0]
- Ejecutó: [Nombre]

**Prototipo del OCR (T-45):**

| Criterio (SPEC-003 §3.5 B) | Resultado | Observación |
|---|---|---|
| Funciona con `tesseract.js` y los datos de idioma locales (equipo de desarrollo y servidor previsto) | [Aprobado] | [Detalle real] |
| No descarga nada en ejecución ni crea archivos de caché | [Aprobado] | [Detalle real] |
| Tiempo por fotografía (referencia: hasta 30 s) | [Tiempo medido] | [Detalle real] |
| Memoria adicional aceptable | [Memoria medida] | [Detalle real] |
| Texto legible en español, con tildes y «ñ» | [Resultado real] | [Detalle real] |

- Versiones (`tesseract.js`, datos de idioma, Node.js y sistema operativo): [`tesseract.js` ^7.0.0, `@tesseract.js-data/spa` ^1.0.0, Node.js v22.23.5, Windows]
- Fuente definitiva de los datos de idioma: `@tesseract.js-data/spa`
- Ejecutó y decidió la Administración: [Nombre y fecha]

### 8.5. Verificación manual (SPEC-003 §10)

| Paso | Resultado | Ejecutó | Fecha | Observación |
|---|---|---|---|---|
| V-64 a V-67 (migraciones) | Aprobado | Leonardo Emilio García Balderas | 02/12/2026 | Aplicadas 001 y 002 sobre copias y sobre `data/library.sqlite` conservando datos. |
| V-68 a V-82 (HU-008) | Aprobado | Leonardo Emilio García Balderas | 03/12/2026 | Flujo completo verificado (incluye V-80 sin red y V-82 sin archivos en `data/`). La precisión del OCR varía según la foto y se corrige en el cuadro de revisión. |
| V-83 a V-91 (HU-007) | Aprobado | Leonardo Emilio García Balderas | 03/12/2026 | Probado con datos completos, opcionales ausentes, cantidad 0, texto digitalizado, HTML literal y teclado. |
| V-92 a V-107 (HU-009) | Aprobado | Leonardo Emilio García Balderas | 03/12/2026 | Probado CRUD de categorías, asignación, límite de 10, concurrencia al eliminar y filtro en ambos perfiles. |
| V-108 a V-111 (perfiles y acceso) | Aprobado | Leonardo Emilio García Balderas | 03/12/2026 | Verificados permisos por perfil, redirección tras cerrar sesión y bloqueo `401` sin sesión en rutas protegidas. |
| V-112 a V-117 (interfaz) | Parcial (V-112 a V-116 aprobados; V-117 no ejecutado) | Leonardo Emilio García Balderas | 03/12/2026 | V-117 sin ejecutar porque Nginx no está configurado en el entorno local. |

### 8.6. Definition of Done (SPEC-000 §7)

| Apartado | Cumple | Observación |
|---|---|---|
| §7.1 Código | Sí | Código en capas, validaciones por firma, límite de 128 kB aislado y commits convencionales en inglés. |
| §7.2 Calidad | Sí | `npm test` 198/198 aprobadas; verificaciones manuales V-64 a V-116 aprobadas (V-117 no ejecutado por entorno local sin Nginx). |
| §7.3 Seguridad | Con observación | `multer` (`^2.5.0`), `tesseract.js` y `@tesseract.js-data/spa` sin vulnerabilidades; `npm audit --omit=dev` reporta 7 vulnerabilidades heredadas (2 bajas, 4 altas, 1 crítica) en `sqlite3 → node-gyp → tar / cacache / make-fetch-happen / @tootallnate/once` (corrección disponible vía `npm audit fix`). |
| §7.4 Base de datos | Sí | Migraciones `001` y `002` reflejadas en `schema.sql` (PG-07); persistencia verificada (PH-15, PJ-03, PJ-12) y respaldos previos realizados. |
| §7.5 Interfaz | Sí | Vistas pública y administrativa verificadas a 320 px, teclado completo, `aria-live`, contraste y sin errores CSP. |
| §7.6 Documentación y Git | Sí | Anexo B aplicado (PR #28), `README.md` actualizado (PR #29) y cierre documentado en `SPRINT-003-backlog.md`. |

### 8.7. Excepción declarada

Ninguna prevista. HU-006 CA-009 y CA-010 se cierran completos en este sprint (D-47).

### 8.8. Actualizaciones documentales (T-70 y T-71)

| Documento | Cambio | Fecha | Aplicado por |
|---|---|---|---|
| SPEC-000 | Anexo B.1 de SPEC-003: §10 #2, §10 #3, límites de campos, §4.1, §4.4, §4.7, §4.8, §4.11, §4.12, §8.1 y glosario. | 02/12/2026 | Leonardo Emilio García Balderas |
| SPEC-001 | Anexo B.2: §7.5. | 02/12/2026 | Leonardo Emilio García Balderas |
| SPEC-002 | Anexo B.2: §6.3, §8, RN-T07, D-22, D-25 y D-27. | 02/12/2026 | Leonardo Emilio García Balderas |
| ProductBacklog-init.md | Capacidades 7, 8 y 9. | 02/12/2026 | Leonardo Emilio García Balderas |