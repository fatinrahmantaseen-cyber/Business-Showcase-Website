// Load products for Homepage featured section or Products Showcase page
async function loadProducts(container, emptyBox, statusBox, queryParams) {
  if (!container) return;

  if (statusBox) {
    statusBox.textContent = 'Loading products...';
    statusBox.className = 'message-box info';
  }
  if (emptyBox) {
    emptyBox.classList.add('hidden');
  }
  container.innerHTML = '';

  try {
    const query = new URLSearchParams(queryParams || {}).toString();
    const url = query ? '/api/products?' + query : '/api/products';
    const response = await fetch(url, { method: 'GET' });
    const data = await response.json();

    if (!response.ok) {
      if (statusBox) {
        statusBox.textContent = data.message || 'Failed to load products.';
        statusBox.className = 'message-box error';
      }
      return;
    }

    if (statusBox) {
      statusBox.textContent = '';
      statusBox.className = 'message-box';
    }

    const products = data.products || [];
    if (products.length === 0) {
      if (emptyBox) {
        emptyBox.classList.remove('hidden');
      }
      return;
    }

    products.forEach((product) => {
      container.appendChild(buildProductCard(product));
    });
  } catch (error) {
    if (statusBox) {
      statusBox.textContent = 'Unable to connect to the server while loading products.';
      statusBox.className = 'message-box error';
    }
  }
}

document.addEventListener('DOMContentLoaded', () => {
  // Homepage Featured Products (limit to 3 latest products)
  const featuredContainer = document.getElementById('featuredProductsGrid');
  if (featuredContainer) {
    loadProducts(
      featuredContainer,
      document.getElementById('featuredEmptyState'),
      document.getElementById('featuredStatus'),
      { limit: 3 }
    );
  }

  // Products Showcase Page (search + category filter)
  const productsGrid = document.getElementById('productsGrid');
  if (productsGrid) {
    const searchInput = document.getElementById('searchInput');
    const categoryFilter = document.getElementById('categoryFilter');
    const filterForm = document.getElementById('filterForm');
    const resetBtn = document.getElementById('resetFiltersBtn');
    const emptyState = document.getElementById('productsEmptyState');
    const statusBox = document.getElementById('productsStatus');

    populateCategorySelect(categoryFilter, true);

    // Check if URL has ?category=... (e.g. clicked from homepage category card)
    const urlParams = new URLSearchParams(window.location.search);
    const initialCategory = urlParams.get('category');
    if (initialCategory) {
      categoryFilter.value = initialCategory;
    }

    function applyFilters() {
      const params = {};
      const searchVal = searchInput.value.trim();
      const catVal = categoryFilter.value;

      if (searchVal) params.search = searchVal;
      if (catVal && catVal !== 'all') params.category = catVal;

      loadProducts(productsGrid, emptyState, statusBox, params);
    }

    filterForm.addEventListener('submit', (event) => {
      event.preventDefault();
      applyFilters();
    });

    categoryFilter.addEventListener('change', applyFilters);

    resetBtn.addEventListener('click', () => {
      searchInput.value = '';
      categoryFilter.value = 'all';
      applyFilters();
    });

    applyFilters();
  }
});
