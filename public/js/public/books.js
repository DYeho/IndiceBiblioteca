import { createElement } from '../shared/utils.js';
import { initializeBookDetail } from '../shared/book-detail.js';

// Tarjetas del área pública. Rige RN-T08 (SPEC-003): la única acción es «Ver información» (HU-007).
export function createPublicBooksView({ resultsContainer }) {
  const detail = initializeBookDetail({ getFallbackFocus: () => resultsContainer });

  function renderBooks(books) {
    const grid = createElement('ul', { className: 'results-grid' });

    for (const book of books) {
      const item = document.createElement('li');
      const card = createElement('article', { className: 'book-card' });

      card.append(createElement('h2', { className: 'book-card-title', text: book.title }));
      card.append(createElement('p', { className: 'book-card-author', text: book.author }));
      if (book.category) {
        card.append(createElement('p', { className: 'book-card-category', text: `Categoría: ${book.category}` }));
      }

      if (book.shelfLabel) {
        card.append(createElement('p', { className: 'book-card-shelf', text: `Estante ${book.shelfLabel}` }));
      } else {
        card.append(createElement('p', { className: 'book-card-author', text: 'Sin estante asignado' }));
      }

      if (book.quantity === 0) {
        card.append(createElement('span', { className: 'badge-out-of-stock', text: 'Agotado' }));
      }

      const actions = createElement('div', { className: 'book-card-actions' });
      const detailButton = createElement('button', {
        className: 'button button-secondary',
        text: 'Ver información',
        attributes: { type: 'button', 'aria-label': `Ver información de «${book.title}»` },
      });
      detailButton.addEventListener('click', () => detail.open(book.id, detailButton));
      actions.append(detailButton);
      card.append(actions);

      item.append(card);
      grid.append(item);
    }

    resultsContainer.replaceChildren(grid);
  }

  return { renderBooks };
}
