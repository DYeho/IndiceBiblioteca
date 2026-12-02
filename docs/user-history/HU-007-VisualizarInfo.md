# HU-007-Visualizar información

## Historia de usuario
Como administrador de biblioteca o estudiante, quiero ver la información de un libro, para corroborar el contenido de este.

## Criterio de aceptación

### CA-001-Abrir la información desde la búsqueda
**Dado** que una persona (con o sin sesión) tiene resultados de búsqueda o de filtro por categoría (HU-009) en la página que le corresponde,
**cuando** selecciona la opción "Ver información" de un libro,
**entonces** el sistema abre un panel sobre la misma página de búsqueda con el título, autor, categoría, descripción, estante y cantidad de ese libro.

### CA-002-Libro sin descripción
**Dado** que el libro no tiene descripción registrada,
**cuando** se abre su información,
**entonces** el panel muestra el texto "Sin descripción" en lugar de la descripción.

### CA-003-Texto del índice y de la portada existentes
**Dado** que el libro tiene texto digitalizado del índice, de la portada o de ambos (HU-008),
**cuando** se abre su información,
**entonces** el panel muestra el texto del índice y el texto de la portada que existan, además de los demás datos.

### CA-004-Texto del índice y de la portada inexistentes
**Dado** que el libro no tiene texto digitalizado del índice ni de la portada,
**cuando** se abre su información,
**entonces** el panel no muestra esas secciones ni mensajes sobre su ausencia.

### CA-005-Libro agotado
**Dado** que el libro tiene cantidad 0,
**cuando** se abre su información,
**entonces** el panel muestra la cantidad 0 con la marca "agotado".

### CA-006-Libro sin estante
**Dado** que el libro todavía no tiene estante asignado,
**cuando** se abre su información,
**entonces** el panel muestra el texto "Estante no asignado".

### CA-007-Libro inexistente
**Dado** que el libro ya no existe (por ejemplo, fue eliminado después de la búsqueda),
**cuando** se intenta abrir su información,
**entonces** el sistema informa que el libro no existe y no muestra datos.

### CA-008-Misma información para todos
**Dado** que un estudiante sin sesión y un administrador con sesión válida abren la información del mismo libro,
**cuando** se muestra el panel,
**entonces** ambos ven los mismos datos. El administrador conserva además las opciones "Editar" y "Eliminar" (HU-004 y HU-005), que el estudiante no ve.

### CA-009-Cerrar el panel
**Dado** que el panel de información está abierto,
**cuando** la persona lo cierra,
**entonces** vuelve a los resultados que tenía (de búsqueda o de filtro por categoría), con el mismo texto buscado o la misma categoría elegida y los mismos resultados.

### CA-010-Libro con categorías
**Dado** que el libro tiene una o varias categorías asignadas (HU-009),
**cuando** se abre su información,
**entonces** el panel muestra todas sus categorías.

### CA-011-Libro sin categorías
**Dado** que el libro no tiene categorías asignadas,
**cuando** se abre su información,
**entonces** el panel muestra el texto "Sin categorías".

## Reglas del Negocio
RN-001: Ver la información es de solo lectura y no modifica ningún dato. Cualquier persona puede hacerlo sin cuenta ni sesión. El administrador la abre desde su página de búsqueda en el área de administración, que exige sesión válida (ver HU-001).
RN-002: La información de un libro incluye título, autor, categoría, descripción, estante y cantidad, y además el texto del índice y el texto de la portada cuando existen.
RN-003: Estudiantes y administradores ven los mismos datos. Las opciones "Editar" y "Eliminar" solo se muestran a la Administración con sesión válida.
RN-004: Cuando un dato no existe, se muestra así: descripción vacía como "Sin descripción", sin categorías como "Sin categorías", estante sin asignar como "Estante no asignado", cantidad 0 con la marca "agotado". El texto del índice y el de la portada ausentes no se muestran; no aparece su sección.
RN-005: Los textos se muestran como texto plano: no se interpreta formato ni código HTML. Se respetan los saltos de línea.
RN-006: Siempre se muestra la información vigente en el momento de abrirla, obtenida del backend. No se muestran identificadores internos ni fechas de registro o modificación.
RN-007: La información se presenta en un panel sobre la página de búsqueda o de filtro por categoría, sin dirección propia. En el MVP no existen enlaces directos a un libro.

## Dependencias
* SPEC-000-foundation v2.3 (stack, estructura, seguridad y convenciones). Esta historia no exige cambios en la estructura de directorios.
* HU-002-Registrar Libro físico (deben existir libros registrados con título, autor y cantidad).
* HU-010-Categorizar libros (la categoría se muestra en el detalle).
* HU-006-Búsqueda de libros por nombre o autor: la opción "Ver información" parte de sus resultados y de los del filtro por categoría (HU-010).
* HU-001-Inicio de sesión (necesaria para la página de búsqueda del administrador).
* HU-003-Organizar libros por estante: provee el estante que se muestra.
* HU-004-Editar Libros registrados: provee la descripción vigente, y "Editar" se ofrece desde el mismo punto de entrada. HU-005-Eliminar libro hace lo mismo con "Eliminar".
* HU-008-Digitalizar índice y portada: es el origen del texto del índice y de la portada. Es posterior al MVP, y hasta entonces no existe ninguna forma de cargarlos.
* HU-010-Categorizar libros: provee la categoría que se muestra. Cada libro tiene una categoría obligatoria.
* Tabla `books` en SQLite: SPEC-003 debe reservar campos opcionales para el texto del índice y el de la portada, aunque su carga llegue después.

## Fuera de Alcance
* Digitalizar, escanear, extraer, escribir o editar el texto del índice y el de la portada (HU-008).
* Página propia de detalle por libro y enlaces directos para compartir un libro.
* Fechas de registro o modificación, historial de cambios o identificadores internos.
* Imágenes del libro o la fotografía de la portada: solo se muestra el texto extraído (HU-008).
* Imprimir, descargar o compartir la información de un libro.
* Libros relacionados, sugerencias o recomendaciones.
* Reservar o solicitar préstamo de un libro (el sistema no maneja préstamos).
* Editar o eliminar libros (HU-004 y HU-005): esta historia solo coexiste con esas opciones.
* Asignar o cambiar las categorías (HU-009): esta historia solo las muestra.