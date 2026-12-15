// Fallback categories only used if /api/categories cannot be reached
const FALLBACK_CATEGORIES = [
  'Electronics',
  'Fashion & Apparel',
  'Home & Living',
  'Books & Stationery',
  'Crafts & Handmade',
  'Food & Beverages',
  'Other'
];

// Simple SVG fallback if a product image URL fails to load
const FALLBACK_IMAGE =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="260" viewBox="0 0 400 260">' +
      '<rect width="400" height="260" fill="#e2e8f0"/>' +
      '<text x="50%" y="50%" dominant-baseline="middle" text-anchor="middle" fill="#64748b" font-family="Arial, sans-serif" font-size="18">No Product Image</text>' +
    '</svg>'
  );

// Format price cleanly in Bangladeshi Taka
function formatPrice(amount) {
  const num = Number(amount || 0);
  return '৳' + (Number.isInteger(num) ? num : num.toFixed(2));
}

// Show a success, error, or info message inside a message container
function showMessage(elementId, message, type) {
  const box = document.getElementById(elementId);
  if (!box) return;

  box.textContent = message;
  box.className = 'message-box ' + type;
}

// Hide a message container
function clearMessage(elementId) {
  const box = document.getElementById(elementId);
  if (!box) return;

  box.textContent = '';
  box.className = 'message-box';
}

// Populate a <select> dropdown dynamically from GET /api/categories
async function populateCategorySelect(selectEl, includeAllOption, selectedValue) {
  if (!selectEl) return;
  selectEl.innerHTML = '';

  if (includeAllOption) {
    const allOpt = document.createElement('option');
    allOpt.value = 'all';
    allOpt.textContent = 'All Categories';
    selectEl.appendChild(allOpt);
  } else {
    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Select a category';
    selectEl.appendChild(placeholder);
  }

  let categoryNames = FALLBACK_CATEGORIES;
  try {
    const res = await fetch('/api/categories');
    const data = await res.json();
    if (res.ok && Array.isArray(data.categories) && data.categories.length > 0) {
      categoryNames = data.categories.map((c) => c.name);
    }
  } catch (error) {
    // Keep fallback categories if network fails
  }

  categoryNames.forEach((cat) => {
    const opt = document.createElement('option');
    opt.value = cat;
    opt.textContent = cat;
    selectEl.appendChild(opt);
  });

  if (selectedValue) {
    selectEl.value = selectedValue;
  }
}

// Build a clean product card DOM element safely (shared by Homepage and Showcase)
function buildProductCard(product) {
  const card = document.createElement('article');
  card.className = 'product-card';

  const img = document.createElement('img');
  img.className = 'product-image';
  img.src = product.image || FALLBACK_IMAGE;
  img.alt = product.productName || 'Product image';
  img.addEventListener('error', () => {
    img.src = FALLBACK_IMAGE;
  });
  card.appendChild(img);

  const body = document.createElement('div');
  body.className = 'product-card-body';

  const badge = document.createElement('span');
  badge.className = 'badge';
  badge.textContent = product.category;
  body.appendChild(badge);

  const title = document.createElement('h3');
  title.className = 'product-title';
  title.textContent =
    product.productName || (product.category ? product.category + ' Item' : 'Featured Product');
  body.appendChild(title);

  const sellerLine = document.createElement('p');
  sellerLine.className = 'product-seller';
  const rawShopName = product.seller && product.seller.shopName ? product.seller.shopName.trim() : '';
  const shopName = rawShopName && rawShopName !== 'Shop' ? rawShopName : 'Independent Seller';
  sellerLine.textContent = 'Seller: ' + shopName;
  body.appendChild(sellerLine);

  const desc = document.createElement('p');
  desc.className = 'product-desc-short';
  const rawDesc = product.description || '';
  desc.textContent = rawDesc.length > 90 ? rawDesc.slice(0, 90) + '...' : rawDesc;
  body.appendChild(desc);

  const priceRow = document.createElement('div');
  priceRow.className = 'price-row';

  const finalEl = document.createElement('span');
  finalEl.className = 'price-final';
  finalEl.textContent = formatPrice(product.finalPrice);
  priceRow.appendChild(finalEl);

  if (Number(product.discount) > 0) {
    const origEl = document.createElement('span');
    origEl.className = 'price-original';
    origEl.textContent = formatPrice(product.price);
    priceRow.appendChild(origEl);

    const discEl = document.createElement('span');
    discEl.className = 'discount-badge';
    discEl.textContent = product.discount + '% OFF';
    priceRow.appendChild(discEl);
  }
  body.appendChild(priceRow);

  const detailsLink = document.createElement('a');
  detailsLink.className = 'btn btn-primary btn-full btn-sm';
  detailsLink.href = '/product-details.html?id=' + encodeURIComponent(product._id);
  detailsLink.textContent = 'View Details';
  body.appendChild(detailsLink);

  card.appendChild(body);
  return card;
}

// Fetch the currently logged-in user (returns null if not logged in)
async function getCurrentUser() {
  try {
    const response = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include'
    });

    if (!response.ok) {
      return null;
    }

    return await response.json();
  } catch (error) {
    return null;
  }
}

// Log out the current user and return to the login page
async function logoutUser() {
  try {
    await fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include'
    });
  } finally {
    window.location.href = '/login.html';
  }
}

// Build the navigation bar based on public links and authentication state
async function setupNavbar() {
  const navLinks = document.getElementById('navLinks');
  if (!navLinks) return;

  const session = await getCurrentUser();
  const currentPath = window.location.pathname;
  navLinks.innerHTML = '';

  function addLink(href, label, extraClass) {
    const link = document.createElement('a');
    link.href = href;
    link.textContent = label;
    if (extraClass) {
      link.className = extraClass;
    } else if (currentPath === href || (href === '/' && currentPath === '/index.html')) {
      link.className = 'active';
    }
    navLinks.appendChild(link);
  }

  // Always show public navigation links
  addLink('/', 'Home');
  addLink('/products.html', 'Products');
  addLink('/about.html', 'About Us');
  addLink('/contact.html', 'Contact');

  if (!session || !session.user) {
    addLink('/login.html', 'Login');
    addLink('/register.html', 'Register', 'btn btn-primary btn-sm');
    return;
  }

  const user = session.user;

  // Update homepage CTA buttons if the visitor is already logged in
  const homeGuestActions = document.getElementById('homeGuestActions');
  const homeUserActions = document.getElementById('homeUserActions');
  const homeDashboardLink = document.getElementById('homeDashboardLink');
  if (homeGuestActions && homeUserActions && homeDashboardLink) {
    homeGuestActions.classList.add('hidden');
    homeUserActions.classList.remove('hidden');
    homeDashboardLink.href =
      user.role === 'admin'
        ? '/admin-dashboard.html'
        : user.role === 'seller'
          ? '/seller-dashboard.html'
          : '/customer-dashboard.html';
  }

  if (user.role === 'admin') {
    addLink('/admin-dashboard.html', 'Admin Dashboard');
  } else if (user.role === 'customer') {
    addLink('/customer-dashboard.html', 'Dashboard');
    addLink('/customer-profile.html', 'My Profile');
  } else if (user.role === 'seller') {
    addLink('/seller-dashboard.html', 'Dashboard');
    addLink('/manage-products.html', 'Manage Products');
  }

  const userLabel = document.createElement('span');
  userLabel.className = 'nav-user';
  userLabel.textContent = user.name + ' (' + user.role + ')';
  navLinks.appendChild(userLabel);

  const logoutBtn = document.createElement('button');
  logoutBtn.type = 'button';
  logoutBtn.className = 'btn btn-secondary btn-sm';
  logoutBtn.textContent = 'Logout';
  logoutBtn.addEventListener('click', logoutUser);
  navLinks.appendChild(logoutBtn);
}

document.addEventListener('DOMContentLoaded', setupNavbar);
