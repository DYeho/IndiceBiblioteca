# HU-010-Categorizar libros

## Historia de usuario
Como administrador de biblioteca, quiero asignar una categoría a cada libro y poder crear una categoría nueva desde el formulario, para organizar el catálogo según las materias y necesidades de la biblioteca.

## Criterios de aceptación

### CA-001-Categorías iniciales
**Dado** que la Administración registra o edita un libro,
**cuando** abre el campo Categoría,
**entonces** puede elegir entre Literatura, Matemáticas, Ciencias naturales, Ciencias sociales, Historia y geografía, Arte y cultura, Tecnología e informática, Idiomas, Referencia y consulta y Otros.

### CA-002-Categoría obligatoria
**Dado** que la Administración registra o edita un libro,
**cuando** intenta guardarlo sin seleccionar una categoría existente,
**entonces** el sistema no guarda cambios e indica que debe seleccionar una categoría.

### CA-003-Crear categoría desde el formulario
**Dado** que la categoría necesaria no existe,
**cuando** la Administración elige “Agregar categoría nueva” e ingresa un nombre válido,
**entonces** el sistema guarda la categoría, la agrega a la lista y la selecciona para el libro.

### CA-004-Nombre inválido o duplicado
**Dado** que la Administración intenta crear una categoría,
**cuando** deja el nombre vacío, supera 60 caracteres o usa un nombre que ya existe sin importar mayúsculas, tildes o espacios sobrantes,
**entonces** el sistema no crea un duplicado e informa el problema.

### CA-005-Categoría visible en el catálogo
**Dado** que existe un libro categorizado,
**cuando** una persona lo encuentra en la búsqueda o abre su información,
**entonces** puede ver el nombre de la categoría.

### CA-006-Acceso restringido
**Dado** que una persona no tiene una sesión válida de Administración,
**cuando** intenta crear una categoría,
**entonces** el sistema rechaza la solicitud y no guarda datos.

### CA-007-Conservar libros existentes
**Dado** que la base de datos contiene libros registrados antes de esta funcionalidad,
**cuando** se inicializa el esquema actualizado,
**entonces** esos libros se conservan y reciben la categoría “Otros”.

## Reglas del negocio
RN-001: Cada libro tiene exactamente una categoría obligatoria.
RN-002: Solo la Administración con sesión válida puede crear categorías. La lista se puede consultar sin iniciar sesión.
RN-003: Los nombres de categoría se recortan al guardar, tienen entre 1 y 60 caracteres y no pueden quedar vacíos después de normalizar.
RN-004: La unicidad no distingue mayúsculas, tildes ni espacios sobrantes al inicio, al final o repetidos.
RN-005: Las categorías iniciales se crean al inicializar la base de datos; las nuevas categorías quedan disponibles para todos los libros.
RN-006: Las categorías no se editan ni eliminan en esta funcionalidad.
RN-007: Los libros existentes reciben “Otros” durante la migración para conservar su registro sin asignarles una materia que no se conoce.

## Fuera de alcance
* Asignar más de una categoría a un libro.
* Crear subcategorías, editar o eliminar categorías.
* Filtrar o buscar libros por categoría.
