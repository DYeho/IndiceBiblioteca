# HU-006-Búsqueda de libros por nombre o autor

## Historia de usuario
Como administrador de biblioteca o estudiante, quiero buscar un libro por título o autor, para encontrar la cantidad de ejemplares y su ubicación de forma más exacta.

## Criterio de aceptación

### CA-001-Búsqueda por título
**Dado** que una persona (con o sin sesión) está en la página de búsqueda que le corresponde,
**cuando** escribe parte del título de un libro registrado y ejecuta la búsqueda,
**entonces** el sistema muestra los libros cuyo título contiene ese texto, cada uno con su título, autor, categoría, cantidad y estante.

### CA-002-Búsqueda por autor
**Dado** que una persona está en la página de búsqueda que le corresponde,
**cuando** escribe parte del nombre de un autor y ejecuta la búsqueda,
**entonces** el sistema muestra los libros cuyo autor contiene ese texto, con los mismos datos que en CA-001.

### CA-003-Coincidencia flexible
**Dado** que existe un libro con título o autor "Gabriel García Márquez",
**cuando** la persona busca "garcia", "GARCÍA" o "marquez",
**entonces** el sistema encuentra el libro, sin importar mayúsculas, minúsculas ni tildes, y sin importar espacios al inicio o al final del texto escrito.

### CA-004-Búsqueda vacía
**Dado** que la persona está en la página de búsqueda,
**cuando** intenta buscar con el campo vacío o con solo espacios,
**entonces** el sistema no ejecuta la búsqueda, no muestra libros y muestra un mensaje que pide escribir un título o autor.

### CA-005-Sin resultados
**Dado** que ningún libro coincide con el texto buscado,
**cuando** la persona ejecuta la búsqueda,
**entonces** el sistema muestra un mensaje que indica que no se encontraron libros.

### CA-006-Libro agotado
**Dado** que un libro coincidente tiene cantidad 0,
**cuando** aparece en los resultados,
**entonces** se muestra con la marca "agotado" junto a su cantidad, y sigue apareciendo en los resultados.

### CA-007-Libro sin estante
**Dado** que un libro coincidente todavía no tiene estante asignado,
**cuando** aparece en los resultados,
**entonces** se muestra con el texto "Estante no asignado" y sigue apareciendo en los resultados.

### CA-008-Orden de los resultados
**Dado** que la búsqueda devuelve varios libros,
**cuando** el sistema los muestra,
**entonces** aparecen en orden alfabético por título, sin distinguir mayúsculas ni tildes. Si dos libros tienen el mismo título, se ordenan por autor.

### CA-009-Búsqueda del estudiante
**Dado** que un estudiante, sin cuenta ni sesión, está en la página pública de búsqueda,
**cuando** busca y ve los resultados,
**entonces** cada resultado le ofrece únicamente la opción "Ver información". No ve las opciones "Editar" ni "Eliminar".
*Nota:* en el Sprint 1 se verifica que el estudiante nunca vea "Editar" ni "Eliminar". La opción "Ver información" se completa con la capacidad 7.

### CA-010-Búsqueda del administrador
**Dado** que el administrador tiene una sesión válida y está en su página de búsqueda dentro del área de administración,
**cuando** busca y ve los resultados,
**entonces** se aplican las mismas reglas de búsqueda y cada resultado le ofrece las opciones "Ver información", "Editar" y "Eliminar".
*Nota:* en el Sprint 1 el administrador ve el contenedor de acciones vacío. "Editar" y "Eliminar" se completan en el Sprint 2 (HU-004 y HU-005) y "Ver información" con la capacidad 7.

### CA-011-Explorar por categoría en Administración
**Dado** que el administrador tiene una sesión válida,
**cuando** abre o vuelve a la página de búsqueda, o selecciona una categoría o "Todas las categorías" y, opcionalmente, escribe texto para buscar por título o autor,
**entonces** al abrir o volver se muestran todos los libros sin filtros; al seleccionar filtros se muestran los que coinciden con ambos, y sin texto se muestran todos los libros de la categoría seleccionada o del catálogo completo.

### CA-012-Paginación en Administración
**Dado** que la búsqueda administrativa devuelve resultados,
**cuando** hay más de 10 libros,
**entonces** se muestran 10 por página y el administrador puede avanzar o retroceder, conservando los filtros seleccionados. La página actual y el total de páginas se indican en la interfaz.

## Reglas del Negocio
RN-001: La búsqueda es de solo lectura y no modifica ningún dato. Cualquier persona puede buscar sin cuenta ni sesión. El administrador usa una página de búsqueda propia dentro del área de administración, que exige sesión válida (ver HU-001).
RN-002: Un único campo de texto busca en el título y en el autor. Un libro coincide si el texto buscado aparece en cualquiera de los dos.
RN-003: La coincidencia es parcial y no distingue mayúsculas ni tildes. Los espacios al inicio y al final del texto se ignoran. El texto se busca como una frase y los caracteres especiales se tratan como texto normal. La búsqueda y la regla de duplicados (HU-002 y HU-004) usan la misma normalización: ninguna distingue mayúsculas, tildes ni espacios sobrantes.
RN-004: En la búsqueda pública, un texto vacío o formado solo por espacios no ejecuta la búsqueda y no devuelve el catálogo. En la búsqueda administrativa el texto es opcional; sin texto se pueden explorar libros por categoría o el catálogo completo. La validación se ejecuta en el backend. La longitud máxima del texto es de 200 caracteres.
RN-005: Cada resultado muestra título, autor, categoría, cantidad y estante. Muestra la marca "agotado" cuando la cantidad es 0 y el texto "Estante no asignado" cuando no tiene estante. Los libros agotados o sin estante siempre pueden aparecer en los resultados.
RN-006: Los resultados se ordenan alfabéticamente por título, sin distinguir mayúsculas ni tildes, y por autor cuando los títulos coinciden. La búsqueda pública no tiene paginación ni límite. La administrativa devuelve 10 resultados por página.
RN-007: "Ver información" está disponible para todos. "Editar" y "Eliminar" solo se muestran a la Administración con sesión válida, y el backend rechaza igualmente cualquier intento de editar o eliminar sin sesión (ver HU-004 y HU-005).
RN-008: La exploración administrativa combina opcionalmente categoría y texto. El endpoint y sus resultados requieren sesión válida; los parámetros inválidos se rechazan con 400. La paginación administrativa devuelve metadatos de total, página actual, tamaño de página y total de páginas.

## Dependencias
* SPEC-000-foundation v2.3 (stack, estructura, seguridad y convenciones).
* HU-002-Registrar Libro físico (deben existir libros registrados).
* HU-001-Inicio de sesión (necesaria para la búsqueda del administrador y para mostrar "Editar" y "Eliminar").
* HU-003-Organizar libros por estante (el estante asignado se muestra en los resultados).
* HU-004-Editar Libros registrados y HU-005-Eliminar libro (sus acciones parten de estos resultados).
* Historia de información del libro (capacidad 7): provee la opción "Ver información". Sin ella, los resultados se muestran sin esa opción.
* HU-010-Categorizar libros (la categoría se muestra en los resultados).
* Tabla `books` y catálogo de categorías en SQLite. La especificación del modelo de datos debe definir cómo se logra la búsqueda sin distinguir tildes.
* HU-009-Filtrar lista de libros con IA comparte esta página de búsqueda y es la alternativa cuando falla la IA.
* HU-008-Digitalizar índice y portada y HU-010 añaden las opciones "Digitalizar" y "Categorías" a los resultados del administrador, junto a las de esta historia.

## Fuera de Alcance
* Ver la información completa del libro (capacidad 7).
* Filtros manuales adicionales, orden elegido por el usuario y paginación de la búsqueda pública.
* Búsqueda en lenguaje natural con IA (HU-009).
* Búsqueda por descripción, estante u otros campos.
* Búsqueda por palabras sueltas en cualquier orden, corrección de errores de escritura, sugerencias y autocompletado.
* Mostrar el catálogo completo sin escribir un texto de búsqueda.
* Historial o estadísticas de búsquedas.
* Reservar o solicitar préstamo de un libro (el sistema no maneja préstamos).
* Editar o eliminar libros (HU-004 y HU-005): esta historia solo provee el punto de entrada.
* Búsqueda dentro del texto del índice o de la portada digitalizados (HU-008 los guarda, pero no forman parte de la búsqueda).