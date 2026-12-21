// Shared guard to verify the visitor is logged in as a Seller
async function verifySellerSession() {
  const accessDeniedBox = document.getElementById('accessDeniedBox');
  const accessDeniedText = document.getElementById('accessDeniedText');

  try {
    const response = await fetch('/api/auth/seller-dashboard', {
      method: 'GET',
      credentials: 'include'
    });

    if (response.status === 401) {
      window.location.href = '/login.html';
      return null;
    }

    const data = await response.json();

    if (response.status === 403) {
      if (accessDeniedText && accessDeniedBox) {
        accessDeniedText.textContent = data.message || 'Only Seller accounts can access this page.';
        accessDeniedBox.classList.remove('hidden');
      }
      return null;
    }

    if (!response.ok || !data.user) {
      window.location.href = '/login.html';
      return null;
    }

    return data;
  } catch (error) {
    window.location.href = '/login.html';
    return null;
  }
}

// Show live preview of finalPrice when editing price or discount
function bindFinalPricePreview(priceInput, discountInput, previewEl) {
  if (!priceInput || !discountInput || !previewEl) return;

  function updatePreview() {
    const price = Number(priceInput.value) || 0;
    const discount = Number(discountInput.value) || 0;
    if (price <= 0 || discount < 0 || discount > 100) {
      previewEl.textContent = 'Final Price Preview: Enter a valid price (> 0) and discount (0 - 100%)';
      return;
    }
    const finalPrice = Number((price - (price * discount) / 100).toFixed(2));
    previewEl.textContent =
      'Final Price Preview: ' + formatPrice(finalPrice) +
      (discount > 0 ? ' (' + discount + '% OFF from ' + formatPrice(price) + ')' : '');
  }

  priceInput.addEventListener('input', updatePreview);
  discountInput.addEventListener('input', updatePreview);
  updatePreview();
}

// Render seller product rows safely in a table
function renderProductRow(product, includeImageAndDelete, onDelete) {
  const tr = document.createElement('tr');

  if (includeImageAndDelete) {
    const imgTd = document.createElement('td');
    const img = document.createElement('img');
    img.className = 'table-thumb';
    img.src = product.image || FALLBACK_IMAGE;
    img.alt = product.productName;
    img.addEventListener('error', () => {
      img.src = FALLBACK_IMAGE;
    });
    imgTd.appendChild(img);
    tr.appendChild(imgTd);
  }

  const nameTd = document.createElement('td');
  nameTd.textContent = product.productName;
  tr.appendChild(nameTd);

  const catTd = document.createElement('td');
  catTd.textContent = product.category;
  tr.appendChild(catTd);

  const priceTd = document.createElement('td');
  priceTd.textContent = formatPrice(product.price);
  tr.appendChild(priceTd);

  const discountTd = document.createElement('td');
  discountTd.textContent = (product.discount || 0) + '%';
  tr.appendChild(discountTd);

  const finalTd = document.createElement('td');
  finalTd.textContent = formatPrice(product.finalPrice);
  tr.appendChild(finalTd);

  const actionTd = document.createElement('td');
  const actionsWrap = document.createElement('div');
  actionsWrap.className = 'table-actions';

  const viewLink = document.createElement('a');
  viewLink.href = '/product-details.html?id=' + encodeURIComponent(product._id);
  viewLink.className = 'btn btn-secondary btn-sm';
  viewLink.textContent = 'View';
  actionsWrap.appendChild(viewLink);

  const editLink = document.createElement('a');
  editLink.href = '/edit-product.html?id=' + encodeURIComponent(product._id);
  editLink.className = 'btn btn-primary btn-sm';
  editLink.textContent = 'Edit';
  actionsWrap.appendChild(editLink);

  if (includeImageAndDelete && onDelete) {
    const delBtn = document.createElement('button');
    delBtn.type = 'button';
    delBtn.className = 'btn btn-danger btn-sm';
    delBtn.textContent = 'Delete';
    delBtn.addEventListener('click', () => onDelete(product));
    actionsWrap.appendChild(delBtn);
  }

  actionTd.appendChild(actionsWrap);
  tr.appendChild(actionTd);
  return tr;
}

// Initialize Seller Dashboard page
async function initSellerDashboard(session) {
  const container = document.getElementById('sellerDashboardContent');
  if (!container) return;

  const user = session.user;
  const profile = session.sellerProfile;

  document.getElementById('sellerName').textContent = user.name;
  document.getElementById('infoName').textContent = user.name;
  document.getElementById('infoEmail').textContent = user.email;
  document.getElementById('infoRole').textContent = user.role;
  document.getElementById('infoCreated').textContent = new Date(user.createdAt).toLocaleDateString();

  const shopNameText = profile ? profile.shopName : 'Not set';
  document.getElementById('shopName').textContent = shopNameText;
  document.getElementById('statShopName').textContent = shopNameText;
  document.getElementById('shopPhone').textContent = profile ? profile.phone : 'Not set';
  document.getElementById('shopAddress').textContent =
    profile && profile.address ? profile.address : 'Not added yet';
  document.getElementById('shopDescription').textContent =
    profile && profile.description ? profile.description : 'Not set';
  document.getElementById('shopDescriptionTop').textContent =
    profile && profile.description
      ? shopNameText + ' — ' + profile.description
      : 'Manage your shop profile and products.';

  const logoutBtn = document.getElementById('dashboardLogoutBtn');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', logoutUser);
  }

  container.classList.remove('hidden');

  // Load this seller's own products
  try {
    const res = await fetch('/api/seller/products', { credentials: 'include' });
    const data = await res.json();

    if (!res.ok) {
      showMessage('dashboardProductsStatus', data.message || 'Failed to load products.', 'error');
      return;
    }

    const products = data.products || [];
    document.getElementById('totalProductsCount').textContent = products.length;
    document.getElementById('statDiscountCount').textContent = products.filter(
      (p) => Number(p.discount) > 0
    ).length;

    if (products.length === 0) {
      document.getElementById('dashboardProductsEmpty').classList.remove('hidden');
    } else {
      const tbody = document.getElementById('dashboardProductsBody');
      tbody.innerHTML = '';
      products.forEach((product) => {
        tbody.appendChild(renderProductRow(product, false));
      });
      document.getElementById('dashboardProductsTableWrap').classList.remove('hidden');
    }
  } catch (error) {
    showMessage('dashboardProductsStatus', 'Could not load your products.', 'error');
  }

  // Load enquiries and orders for this seller's own products
  loadSellerDashboardEnquiries();
  loadSellerDashboardOrders();
}

// Fetch and render enquiries belonging to the logged-in seller
async function loadSellerDashboardEnquiries() {
  const statusBox = document.getElementById('dashboardEnquiriesStatus');
  const emptyBox = document.getElementById('dashboardEnquiriesEmpty');
  const tableWrap = document.getElementById('dashboardEnquiriesTableWrap');
  const tbody = document.getElementById('dashboardEnquiriesBody');
  if (!tbody) return;

  try {
    const res = await fetch('/api/seller/enquiries', { credentials: 'include' });
    const data = await res.json();

    if (!res.ok) {
      showMessage('dashboardEnquiriesStatus', data.message || 'Failed to load enquiries.', 'error');
      return;
    }

    const enquiries = data.enquiries || [];
    if (enquiries.length === 0) {
      emptyBox.classList.remove('hidden');
      return;
    }

    tbody.innerHTML = '';
    enquiries.forEach((item) => {
      const tr = document.createElement('tr');

      const nameTd = document.createElement('td');
      nameTd.textContent = item.customerName;
      tr.appendChild(nameTd);

      const contactTd = document.createElement('td');
      contactTd.textContent = item.email + ' / ' + item.phone;
      tr.appendChild(contactTd);

      const prodTd = document.createElement('td');
      prodTd.textContent = item.productId && item.productId.productName ? item.productId.productName : 'General';
      tr.appendChild(prodTd);

      const subjTd = document.createElement('td');
      subjTd.textContent = item.subject;
      tr.appendChild(subjTd);

      const msgTd = document.createElement('td');
      msgTd.textContent = item.message;
      tr.appendChild(msgTd);

      const statusTd = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = item.status || 'New';
      statusTd.appendChild(badge);
      tr.appendChild(statusTd);

      const dateTd = document.createElement('td');
      dateTd.textContent = new Date(item.createdAt).toLocaleDateString();
      tr.appendChild(dateTd);

      tbody.appendChild(tr);
    });

    tableWrap.classList.remove('hidden');
  } catch (error) {
    if (statusBox) {
      showMessage('dashboardEnquiriesStatus', 'Could not load your enquiries.', 'error');
    }
  }
}

// Fetch and render orders belonging to the logged-in seller
async function loadSellerDashboardOrders() {
  const statusBox = document.getElementById('dashboardOrdersStatus');
  const emptyBox = document.getElementById('dashboardOrdersEmpty');
  const tableWrap = document.getElementById('dashboardOrdersTableWrap');
  const tbody = document.getElementById('dashboardOrdersBody');
  if (!tbody) return;

  try {
    const res = await fetch('/api/seller/orders', { credentials: 'include' });
    const data = await res.json();

    if (!res.ok) {
      showMessage('dashboardOrdersStatus', data.message || 'Failed to load orders.', 'error');
      return;
    }

    const orders = data.orders || [];
    if (orders.length === 0) {
      emptyBox.classList.remove('hidden');
      return;
    }

    tbody.innerHTML = '';
    orders.forEach((order) => {
      const tr = document.createElement('tr');
      const tdCust = document.createElement('td');
      tdCust.textContent = order.customerName + ' (' + order.phone + ')';
      if (order.deliveryAddress) {
        const addrDiv = document.createElement('div');
        addrDiv.style.fontSize = '0.8rem';
        addrDiv.style.color = '#6b7280';
        addrDiv.textContent = order.deliveryAddress;
        tdCust.appendChild(addrDiv);
      }
      const tdProd = document.createElement('td');
      tdProd.textContent = order.productId && order.productId.productName ? order.productId.productName : 'Product';
      const tdQty = document.createElement('td');
      tdQty.textContent = order.quantity;
      const tdTotal = document.createElement('td');
      tdTotal.textContent = formatPrice(order.totalAmount);
      const tdPay = document.createElement('td');
      tdPay.textContent = order.payment ? order.payment.paymentStatus : 'Pending';

      const tdStatus = document.createElement('td');
      const sel = document.createElement('select');
      ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].forEach((st) => {
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = st;
        sel.appendChild(opt);
      });
      sel.value = order.orderStatus;
      sel.addEventListener('change', async () => {
        const upRes = await fetch('/api/seller/orders/' + encodeURIComponent(order._id) + '/status', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ orderStatus: sel.value })
        });
        const upData = await upRes.json();
        showMessage('dashboardOrdersStatus', upData.message, upRes.ok ? 'success' : 'error');
      });
      tdStatus.appendChild(sel);

      tr.append(tdCust, tdProd, tdQty, tdTotal, tdPay, tdStatus);
      tbody.appendChild(tr);
    });

    tableWrap.classList.remove('hidden');
  } catch (error) {
    if (statusBox) {
      showMessage('dashboardOrdersStatus', 'Could not load your orders.', 'error');
    }
  }
}

// Add one specification input row (Name + Value + Remove)
function addSpecificationRow(container, nameValue, valValue) {
  if (!container) return;
  const row = document.createElement('div');
  row.className = 'spec-row';

  const nameInput = document.createElement('input');
  nameInput.type = 'text';
  nameInput.className = 'spec-name';
  nameInput.placeholder = 'Name (e.g. Color)';
  nameInput.value = nameValue || '';

  const valueInput = document.createElement('input');
  valueInput.type = 'text';
  valueInput.className = 'spec-value';
  valueInput.placeholder = 'Value (e.g. Black)';
  valueInput.value = valValue || '';

  const removeBtn = document.createElement('button');
  removeBtn.type = 'button';
  removeBtn.className = 'btn btn-danger btn-sm';
  removeBtn.textContent = 'Remove';
  removeBtn.addEventListener('click', () => row.remove());

  row.appendChild(nameInput);
  row.appendChild(valueInput);
  row.appendChild(removeBtn);
  container.appendChild(row);
}

// Collect non-empty specifications from the container
function collectSpecifications(container) {
  if (!container) return [];
  const rows = container.querySelectorAll('.spec-row');
  const specs = [];
  rows.forEach((row) => {
    const name = row.querySelector('.spec-name').value.trim();
    const value = row.querySelector('.spec-value').value.trim();
    if (name || value) {
      specs.push({ name, value });
    }
  });
  return specs;
}

// Parse newline-separated gallery image URLs
function parseGalleryImages(textareaEl) {
  if (!textareaEl) return [];
  return textareaEl.value
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

// Initialize Add Product page
async function initAddProduct() {
  const container = document.getElementById('addProductContent');
  if (!container) return;

  const form = document.getElementById('addProductForm');
  const categorySelect = document.getElementById('category');
  const priceInput = document.getElementById('price');
  const discountInput = document.getElementById('discount');
  const previewEl = document.getElementById('finalPricePreview');
  const galleryInput = document.getElementById('galleryImages');
  const specsContainer = document.getElementById('specsContainer');
  const addSpecBtn = document.getElementById('addSpecBtn');

  await populateCategorySelect(categorySelect, false);
  bindFinalPricePreview(priceInput, discountInput, previewEl);
  if (addSpecBtn) {
    addSpecBtn.addEventListener('click', () => addSpecificationRow(specsContainer, '', ''));
  }
  container.classList.remove('hidden');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessage('messageBox');

    const payload = {
      productName: document.getElementById('productName').value.trim(),
      description: document.getElementById('description').value.trim(),
      category: categorySelect.value,
      price: priceInput.value,
      discount: discountInput.value === '' ? 0 : discountInput.value,
      image: document.getElementById('image').value.trim(),
      galleryImages: parseGalleryImages(galleryInput),
      specifications: collectSpecifications(specsContainer)
    };

    try {
      const response = await fetch('/api/seller/products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });

      const data = await response.json();
      if (!response.ok) {
        showMessage('messageBox', data.message || 'Failed to add product.', 'error');
        return;
      }

      showMessage('messageBox', data.message, 'success');
      form.reset();
      if (specsContainer) specsContainer.innerHTML = '';
      discountInput.value = 0;
      previewEl.textContent = 'Final Price Preview: ৳0';
    } catch (error) {
      showMessage('messageBox', 'Unable to connect to server.', 'error');
    }
  });
}

// Initialize Manage Products page
async function initManageProducts() {
  const container = document.getElementById('manageProductsContent');
  if (!container) return;

  container.classList.remove('hidden');

  const tbody = document.getElementById('manageProductsBody');
  const tableWrap = document.getElementById('manageTableWrap');
  const emptyBox = document.getElementById('manageEmptyState');

  async function loadSellerProducts() {
    showMessage('manageMessageBox', 'Loading your products...', 'info');
    tableWrap.classList.add('hidden');
    emptyBox.classList.add('hidden');
    tbody.innerHTML = '';

    try {
      const response = await fetch('/api/seller/products', { credentials: 'include' });
      const data = await response.json();

      if (!response.ok) {
        showMessage('manageMessageBox', data.message || 'Failed to load products.', 'error');
        return;
      }

      clearMessage('manageMessageBox');
      const products = data.products || [];

      if (products.length === 0) {
        emptyBox.classList.remove('hidden');
        return;
      }

      products.forEach((product) => {
        tbody.appendChild(renderProductRow(product, true, handleDelete));
      });
      tableWrap.classList.remove('hidden');
    } catch (error) {
      showMessage('manageMessageBox', 'Could not load your products.', 'error');
    }
  }

  async function handleDelete(product) {
    const confirmed = window.confirm(
      'Are you sure you want to delete "' + product.productName + '"?'
    );
    if (!confirmed) return;

    try {
      const response = await fetch('/api/seller/products/' + encodeURIComponent(product._id), {
        method: 'DELETE',
        credentials: 'include'
      });
      const data = await response.json();

      if (!response.ok) {
        showMessage('manageMessageBox', data.message || 'Failed to delete product.', 'error');
        return;
      }

      await loadSellerProducts();
      showMessage('manageMessageBox', data.message, 'success');
    } catch (error) {
      showMessage('manageMessageBox', 'Could not connect to server.', 'error');
    }
  }

  loadSellerProducts();
}

// Initialize Edit Product page
async function initEditProduct() {
  const container = document.getElementById('editProductContent');
  if (!container) return;

  container.classList.remove('hidden');

  const params = new URLSearchParams(window.location.search);
  const productId = params.get('id');

  if (!productId) {
    showMessage('messageBox', 'No product ID specified in URL.', 'error');
    return;
  }

  const form = document.getElementById('editProductForm');
  const categorySelect = document.getElementById('category');
  const priceInput = document.getElementById('price');
  const discountInput = document.getElementById('discount');
  const previewEl = document.getElementById('finalPricePreview');
  const galleryInput = document.getElementById('galleryImages');
  const specsContainer = document.getElementById('specsContainer');
  const addSpecBtn = document.getElementById('addSpecBtn');

  await populateCategorySelect(categorySelect, false);
  if (addSpecBtn) {
    addSpecBtn.addEventListener('click', () => addSpecificationRow(specsContainer, '', ''));
  }
  showMessage('messageBox', 'Loading product...', 'info');

  try {
    const response = await fetch('/api/seller/products/' + encodeURIComponent(productId), {
      credentials: 'include'
    });
    const data = await response.json();

    if (!response.ok || !data.product) {
      showMessage('messageBox', data.message || 'Unable to load product.', 'error');
      return;
    }

    clearMessage('messageBox');
    const product = data.product;

    document.getElementById('productName').value = product.productName;
    document.getElementById('description').value = product.description;
    categorySelect.value = product.category;
    priceInput.value = product.price;
    discountInput.value = product.discount || 0;
    document.getElementById('image').value = product.image;
    if (galleryInput && Array.isArray(product.galleryImages)) {
      galleryInput.value = product.galleryImages.join('\n');
    }
    if (specsContainer && Array.isArray(product.specifications)) {
      specsContainer.innerHTML = '';
      product.specifications.forEach((s) => addSpecificationRow(specsContainer, s.name, s.value));
    }

    bindFinalPricePreview(priceInput, discountInput, previewEl);
    form.classList.remove('hidden');

    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage('messageBox');

      const payload = {
        productName: document.getElementById('productName').value.trim(),
        description: document.getElementById('description').value.trim(),
        category: categorySelect.value,
        price: priceInput.value,
        discount: discountInput.value === '' ? 0 : discountInput.value,
        image: document.getElementById('image').value.trim(),
        galleryImages: parseGalleryImages(galleryInput),
        specifications: collectSpecifications(specsContainer)
      };

      try {
        const updateRes = await fetch('/api/seller/products/' + encodeURIComponent(productId), {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload)
        });
        const updateData = await updateRes.json();

        if (!updateRes.ok) {
          showMessage('messageBox', updateData.message || 'Failed to update product.', 'error');
          return;
        }

        showMessage('messageBox', updateData.message, 'success');
      } catch (error) {
        showMessage('messageBox', 'Unable to connect to server.', 'error');
      }
    });
  } catch (error) {
    showMessage('messageBox', 'Failed to load product for editing.', 'error');
  }
}

// Initialize Seller Profile page
async function initSellerProfile() {
  const container = document.getElementById('sellerProfileContent');
  if (!container) return;

  container.classList.remove('hidden');

  try {
    const response = await fetch('/api/seller/profile', { credentials: 'include' });
    const data = await response.json();

    if (!response.ok) {
      showMessage('messageBox', data.message || 'Failed to load profile.', 'error');
      return;
    }

    document.getElementById('sellerNameInput').value = data.user.name;
    document.getElementById('sellerEmailInput').value = data.user.email;

    if (data.profile) {
      document.getElementById('shopName').value = data.profile.shopName || '';
      document.getElementById('phone').value = data.profile.phone || '';
      document.getElementById('address').value = data.profile.address || '';
      document.getElementById('description').value = data.profile.description || '';
    }

    const form = document.getElementById('sellerProfileForm');
    form.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage('messageBox');

      const payload = {
        shopName: document.getElementById('shopName').value.trim(),
        phone: document.getElementById('phone').value.trim(),
        address: document.getElementById('address').value.trim(),
        description: document.getElementById('description').value.trim()
      };

      try {
        const updateRes = await fetch('/api/seller/profile', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload)
        });
        const updateData = await updateRes.json();

        if (!updateRes.ok) {
          showMessage('messageBox', updateData.message || 'Failed to update shop profile.', 'error');
          return;
        }

        showMessage('messageBox', updateData.message, 'success');
      } catch (error) {
        showMessage('messageBox', 'Unable to connect to server.', 'error');
      }
    });
  } catch (error) {
    showMessage('messageBox', 'Could not load seller profile.', 'error');
  }
}

document.addEventListener('DOMContentLoaded', async () => {
  const session = await verifySellerSession();
  if (!session) return;

  initSellerDashboard(session);
  initAddProduct();
  initManageProducts();
  initEditProduct();
  initSellerProfile();
});
