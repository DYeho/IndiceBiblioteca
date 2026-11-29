# HU-009-Filtrar lista de libros por categoría

## Historia de usuario
Como administrador de biblioteca, quiero crear categorías y asignarlas a los libros, para organizar el catálogo por temas.
Como administrador de biblioteca o estudiante, quiero elegir una categoría, para ver la lista de los libros que pertenecen a ella.

## Criterio de aceptación

### CA-001-Crear una categoría
**Dado** que el administrador tiene una sesión válida y está en la gestión de categorías de su página,
**cuando** escribe un nombre válido y confirma,
**entonces** el sistema crea la categoría, muestra un mensaje de confirmación y la incluye en la lista de categorías. Tras recargar la página o reiniciar el servidor, la categoría sigue existiendo.

### CA-002-Nombre de categoría no válido
**Dado** que el administrador está creando o renombrando una categoría,
**cuando** deja el nombre vacío, con solo espacios o con más caracteres que el máximo permitido, y confirma,
**entonces** el sistema no guarda nada e indica el motivo.

### CA-003-Categoría repetida
**Dado** que ya existe una categoría con cierto nombre,
**cuando** el administrador intenta crear o renombrar otra con el mismo nombre, sin importar mayúsculas, tildes ni espacios sobrantes,
**entonces** el sistema no guarda nada e indica que esa categoría ya existe.

### CA-004-Renombrar una categoría
**Dado** que existe una categoría,
**cuando** el administrador cambia su nombre por uno válido y confirma,
**entonces** el sistema actualiza el nombre, y los libros que la tienen asignada pasan a mostrarla con el nombre nuevo.

### CA-005-Eliminar una categoría
**Dado** que existe una categoría,
**cuando** el administrador elige eliminarla y confirma el aviso previo,
**entonces** el sistema la elimina de la lista y la quita de todos los libros que la tenían. Los libros no se eliminan. Si no confirma, no cambia nada.

### CA-006-Asignar categorías a un libro
**Dado** que el administrador tiene una sesión válida y buscó un libro,
**cuando** selecciona la opción "Categorías" de un resultado, elige una o varias categorías de la lista y confirma,
**entonces** el sistema guarda esas categorías como las del libro, en lugar de las anteriores, y muestra un mensaje de confirmación. Tras recargar la página o reiniciar el servidor, las categorías siguen asignadas, y la información del libro las muestra (HU-007).

### CA-007-Libro sin categorías
**Dado** que el administrador está asignando categorías a un libro,
**cuando** deja la selección vacía y confirma,
**entonces** el libro queda sin categorías. Un libro sin categorías es válido y no aparece en ningún filtro.

### CA-008-Libro o categoría inexistente
**Dado** que el libro o una de las categorías seleccionadas ya no existe (por ejemplo, fue eliminada durante el proceso),
**cuando** el administrador intenta guardar,
**entonces** el sistema no guarda nada e informa que el libro o la categoría no existe.

### CA-009-Gestión restringida a la Administración
**Dado** que el usuario no ha iniciado sesión o su sesión no es válida,
**cuando** intenta crear, renombrar o eliminar categorías, o asignarlas a un libro,
**entonces** el sistema no le muestra esas opciones, y si envía la solicitud de todos modos, la rechaza, no guarda nada y exige iniciar sesión.

### CA-010-Filtrar por una categoría
**Dado** que una persona (con o sin sesión) está en la página que le corresponde y existen categorías,
**cuando** elige una categoría en el filtro,
**entonces** el sistema muestra los libros que tienen esa categoría asignada, cada uno con su título, autor, cantidad y estante, incluyendo la marca "agotado" cuando la cantidad es 0 y el texto "Estante no asignado" cuando no tiene estante.

### CA-011-Categoría sin libros
**Dado** que la categoría elegida no tiene ningún libro asignado,
**cuando** la persona la elige en el filtro,
**entonces** el sistema muestra un mensaje que indica que no hay libros en esa categoría.

### CA-012-Sin categoría elegida
**Dado** que la persona no ha elegido ninguna categoría en el filtro,
**cuando** está en la página,
**entonces** el filtro no muestra ningún libro.

### CA-013-Sin categorías creadas
**Dado** que todavía no existe ninguna categoría,
**cuando** la persona abre el filtro,
**entonces** el sistema indica que todavía no hay categorías y no muestra libros.

### CA-014-Orden de los resultados
**Dado** que la categoría elegida tiene varios libros,
**cuando** el sistema los muestra,
**entonces** aparecen en orden alfabético por título, sin distinguir mayúsculas ni tildes. Si dos libros tienen el mismo título, se ordenan por autor.

### CA-015-Categoría eliminada antes de filtrar
**Dado** que la categoría fue eliminada después de que la persona cargó la página,
**cuando** la elige en el filtro,
**entonces** el sistema informa que la categoría no existe y no muestra libros.

### CA-016-Opciones por perfil
**Dado** que se muestran los resultados del filtro,
**cuando** la persona es un estudiante sin sesión,
**entonces** cada resultado le ofrece únicamente "Ver información".
**Y cuando** es un administrador con sesión válida en su página dentro del área de administración,
**entonces** cada resultado le ofrece "Ver información", "Editar", "Eliminar", "Digitalizar" y "Categorías", con las mismas reglas de HU-004, HU-005, HU-007, HU-008 y de esta historia.

## Reglas del Negocio
RN-001: Solo la Administración con sesión válida crea, renombra y elimina categorías y las asigna a los libros (ver HU-001). Esas opciones solo se muestran a la Administración, pero el backend rechaza igualmente cualquier solicitud sin sesión válida.
RN-002: Filtrar por categoría es de solo lectura y no modifica ningún dato. Cualquier persona puede hacerlo sin cuenta ni sesión. El administrador lo usa desde su página en el área de administración, que exige sesión válida.
RN-003: Una categoría es un nombre de una lista que gestiona la Administración. Un libro puede tener varias categorías o ninguna. No hay jerarquía ni subcategorías. La longitud máxima del nombre y el máximo de categorías por libro se definen en SPEC-003.
RN-004: El nombre de una categoría es obligatorio y se guarda sin espacios al inicio ni al final. Dos categorías no pueden tener el mismo nombre: la comparación ignora mayúsculas, tildes y espacios sobrantes, con la misma normalización de la búsqueda y de la detección de duplicados (SPEC-000 §10 #6). Las validaciones se ejecutan en el backend.
RN-005: Eliminar una categoría exige confirmación previa en la interfaz, es un borrado físico y la quita de todos los libros que la tenían. Los demás datos de esos libros no cambian.
RN-006: Al asignar, la selección enviada sustituye por completo el conjunto de categorías del libro. La asignación parte de la opción "Categorías" en los resultados de la búsqueda del administrador (HU-006). Las categorías no se asignan al registrar ni al editar el libro (HU-002 y HU-004).
RN-007: El filtro es independiente de la búsqueda por título o autor: se elige una categoría y se listan sus libros, sin combinarlo con el texto de búsqueda. Se elige una sola categoría a la vez. Está en la misma página de cada área, como un control aparte de la búsqueda. Sin categoría elegida no se muestra ningún libro. Esta es la excepción a «no existe listado del catálogo» (SPEC-000 §10 #2) para ambos perfiles.
RN-008: Cada resultado muestra título, autor, cantidad y estante, con la marca "agotado" cuando la cantidad es 0 y el texto "Estante no asignado" cuando no tiene estante, igual que en HU-006. Los libros agotados o sin estante pueden aparecer. El orden es el de HU-006 (RN-006). No hay paginación ni límite de resultados.
RN-009: La lista de categorías del filtro y de la gestión muestra todas las categorías existentes, incluso las que no tienen libros, en orden alfabético sin distinguir mayúsculas ni tildes.
RN-010: Siempre se muestran los datos vigentes en el momento de la consulta: renombrar, eliminar o asignar una categoría se refleja de inmediato en el filtro y en la información del libro (HU-007).
RN-011: La búsqueda por título o autor de HU-006 no cambia: la categoría no forma parte de ella.

## Dependencias
* SPEC-000-foundation v2.3: requiere actualizar §10 #2 (Listado) para declarar la excepción del filtro por categoría, que aplica a Estudiantes y a Administración.
* HU-001-Inicio de sesión (necesaria para gestionar y asignar categorías, y para la página del administrador).
* HU-002-Registrar Libro físico (deben existir libros registrados).
* HU-006-Búsqueda de libros por nombre o autor: comparte la página de cada área y el formato de resultados. La opción "Categorías" parte de sus resultados en la página del administrador.
* HU-007-Visualizar información: provee la opción "Ver información" y muestra las categorías del libro.
* HU-003-Organizar libros por estante, HU-004-Editar Libros registrados y HU-005-Eliminar libro: proveen el estante que se muestra y las opciones del administrador.
* HU-008-Digitalizar índice y portada: provee la opción "Digitalizar". No es requisito.
* SPEC-003: define el almacenamiento de categorías y de su relación con los libros (incluida su migración), el contrato de la API y los límites.
* Capacidad 9 del backlog, clasificada como Posterior: no forma parte del MVP.

## Fuera de Alcance
* Combinar el filtro con el texto de búsqueda o con varias categorías a la vez.
* Filtros por estante, disponibilidad u otros campos.
* Jerarquía o subcategorías.
* Asignar categorías al registrar o editar un libro (HU-002 y HU-004).
* Asignar categorías a varios libros en una sola operación.
* Buscar libros por el nombre de una categoría desde la búsqueda de HU-006.
* Mostrar el catálogo completo sin elegir una categoría.
* Estadísticas, historial o registro de los filtros usados.
* Filtrado o búsqueda mediante inteligencia artificial.
* Cambios en la búsqueda por título o autor (HU-006).