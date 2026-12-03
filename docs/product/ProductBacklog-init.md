# Capacidades de Índice Biblioteca

## Tabla de capacidades

| # | Capacidad | Clasificación | Administración | Estudiante | Valor |
|---|-----------|:---:|:---:|:---:|-------|
| 1 | **Iniciar sesión (varias cuentas de Administración)** | Esencial para MVP | ✅ | ❌ | Distingue a la Administración del Estudiante para que solo ella modifique el catálogo. |
| 2 | **Registrar libros físicos en la base de datos** (cantidad obligatoria, mínimo 1) | Esencial para MVP | ✅ | ❌ | Construye el catálogo y refleja cuántos ejemplares hay de cada título. |
| 3 | **Organizar libros según etiqueta por estante** | Esencial para MVP | ✅ | ❌ | Permite a la Administración asignar el estante, base de la ubicación que ven los estudiantes. |
| 4 | **Editar libros registrados** (cantidad editable, admite 0) | Esencial para MVP | ✅ | ❌ | Corrige errores y mantiene la cantidad y el estante actualizados. |
| 5 | **Eliminar libros registrados** (única vía para retirar un título agotado) | Esencial para MVP | ✅ | ❌ | Retira del catálogo los títulos que ya no se conservarán en la biblioteca. |
| 6 | **Buscar libro por nombre o autor** (cada resultado muestra título, autor, estante y marca "agotado" si aplica) | Esencial para MVP | ✅ | ✅ | Permite localizar un título y llegar a su estante en una sola acción. |
| 7 | **Ver información y detalles del libro** (estante, cantidad, "agotado" si es 0, categoría, descripción y texto del índice/portada si existe) | Esencial para MVP | ✅ | ✅ | Confirma que es el libro buscado y cuántos ejemplares hay antes de ir al estante. |
| 8 | **Digitalizar índice o portada mediante fotografía** (OCR; el texto extraído se muestra en el detalle del libro) | Posterior | ✅ | ❌ | Enriquece el detalle del libro sin captura manual. |
| 9 | **Filtrar lista de libros por categoría** | Posterior | ✅ | ✅ | Agiliza la exploración cuando el catálogo crece, sin depender de un modelo de IA. |

**Nota de avance (02/12/2026):** Las capacidades 1 a 9 quedan implementadas al cierre del Sprint 3 (capacidades 7, 8 y 9 completadas según SPEC-003).
