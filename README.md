# Índice Biblioteca

Catálogo digital para una biblioteca estudiantil. La Administración registra y
mantiene los libros; los estudiantes los buscan, filtran por categoría y ven su
información completa y ubicación en estante, sin necesidad de cuenta.

> **Estado:** Sprint 3 completado (capacidades 1 a 9 implementadas y probadas).

## Para quién es

| Quién | Qué puede hacer |
|-------|-----------------|
| **Administración** (con inicio de sesión) | Registrar, organizar por estante, editar, eliminar, digitalizar índice/portada mediante OCR y gestionar categorías. También puede buscar y consultar. |
| **Estudiantes** (sin cuenta) | Buscar libros por nombre o autor, filtrar por categoría y ver el detalle del libro. |

## Alcance

**Implementado (Sprints 1 a 3)**

1. Iniciar sesión (varias cuentas de Administración).
2. Registrar libros, con cantidad obligatoria (mínimo 1).
3. Organizar los libros por etiqueta de estante.
4. Editar libros, incluida la cantidad (puede llegar a 0).
5. Eliminar libros.
6. Buscar por nombre o autor. Cada resultado muestra título, autor, estante y
   la marca «agotado» si corresponde.
7. Ver información y detalles del libro: título, autor, descripción,
   categorías, estante, cantidad («agotado» si es 0) y texto digitalizado del
   índice y de la portada si existen.
8. Digitalizar el índice o la portada mediante fotografía (OCR local en español)
   y revisar/guardar el texto extraído.
9. Gestionar categorías y filtrar el catálogo por categoría.

Un título con cantidad 0 se muestra como **agotado** y sigue en el catálogo
hasta que la Administración lo elimine.

**Fuera del alcance**

- Crear, editar o eliminar cuentas de Administración desde la interfaz web.
- Recuperar o cambiar contraseñas.
- Cuentas para estudiantes.

## Tecnología

- **Pantallas:** HTML, CSS y JavaScript, sin frameworks.
- **Servidor:** Node.js (22 o superior) y Express.
- **Datos:** SQLite (`better-sqlite3`) con migraciones SQL en `src/database/migrations/`.
- **Carga de archivos y OCR local:** `multer` (`^2.5.0`) para recepción en memoria, `tesseract.js` (`^7.0.0`) y `@tesseract.js-data/spa` (`^1.0.0`) con datos de idioma en español alojados localmente (sin servicios externos ni descargas en tiempo de ejecución).
- **Pruebas:** `node --test` (`npm test`).

## Cómo ejecutarlo

Requisitos: Node.js 22 o superior.

1. Instalar dependencias:

   ```sh
   npm install