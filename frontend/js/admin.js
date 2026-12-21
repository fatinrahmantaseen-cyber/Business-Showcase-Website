document.addEventListener('DOMContentLoaded', async () => {
  const content = document.getElementById('adminDashboardContent');
  const deniedBox = document.getElementById('accessDeniedBox');
  const deniedText = document.getElementById('accessDeniedText');

  async function loadStats() {
    const res = await fetch('/api/admin/stats', { credentials: 'include' });
    if (res.status === 401) {
      window.location.href = '/login.html';
      return false;
    }
    const data = await res.json();
    if (res.status === 403) {
      deniedText.textContent = data.message || 'Admin access required.';
      deniedBox.classList.remove('hidden');
      return false;
    }
    if (!res.ok) return false;

    const s = data.stats;
    document.getElementById('statUsers').textContent = s.totalUsers;
    document.getElementById('statCustomers').textContent = s.totalCustomers;
    document.getElementById('statSellers').textContent = s.totalSellers;
    document.getElementById('statProducts').textContent = s.totalProducts;
    document.getElementById('statEnquiries').textContent = s.totalEnquiries;
    document.getElementById('statNewEnquiries').textContent = s.newEnquiries;
    return true;
  }

  async function loadEnquiries() {
    const statusVal = document.getElementById('enquiryStatusFilter').value;
    const url = statusVal ? '/api/admin/enquiries?status=' + encodeURIComponent(statusVal) : '/api/admin/enquiries';
    const res = await fetch(url, { credentials: 'include' });
    const data = await res.json();
    const tbody = document.getElementById('adminEnquiriesBody');
    const emptyBox = document.getElementById('adminEnquiriesEmpty');
    const wrap = document.getElementById('adminEnquiriesTableWrap');
    tbody.innerHTML = '';

    const items = data.enquiries || [];
    if (items.length === 0) {
      emptyBox.classList.remove('hidden');
      wrap.classList.add('hidden');
      return;
    }

    emptyBox.classList.add('hidden');
    wrap.classList.remove('hidden');

    items.forEach((item) => {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      tdName.textContent = item.customerName;
      const tdContact = document.createElement('td');
      tdContact.textContent = item.email + ' / ' + item.phone;
      const tdProd = document.createElement('td');
      tdProd.textContent = item.productId && item.productId.productName ? item.productId.productName : 'General';
      const tdMsg = document.createElement('td');
      tdMsg.textContent = item.subject + ': ' + item.message;

      const tdStatus = document.createElement('td');
      const sel = document.createElement('select');
      ['New', 'In Progress', 'Resolved'].forEach((st) => {
        const opt = document.createElement('option');
        opt.value = st;
        opt.textContent = st;
        sel.appendChild(opt);
      });
      sel.value = item.status || 'New';
      sel.addEventListener('change', async () => {
        const upRes = await fetch('/api/admin/enquiries/' + encodeURIComponent(item._id) + '/status', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ status: sel.value })
        });
        const upData = await upRes.json();
        showMessage('adminMessageBox', upData.message || 'Updated', upRes.ok ? 'success' : 'error');
        loadStats();
      });
      tdStatus.appendChild(sel);

      const tdDate = document.createElement('td');
      tdDate.textContent = new Date(item.createdAt).toLocaleDateString();

      tr.append(tdName, tdContact, tdProd, tdMsg, tdStatus, tdDate);
      tbody.appendChild(tr);
    });
  }

  async function loadCategories() {
    const res = await fetch('/api/categories');
    const data = await res.json();
    const tbody = document.getElementById('adminCategoriesBody');
    tbody.innerHTML = '';

    (data.categories || []).forEach((cat) => {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      tdName.textContent = cat.name;
      const tdDesc = document.createElement('td');
      tdDesc.textContent = cat.description || '-';
      const tdAct = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        if (!window.confirm('Delete category "' + cat.name + '"?')) return;
        const delRes = await fetch('/api/categories/' + encodeURIComponent(cat._id), {
          method: 'DELETE',
          credentials: 'include'
        });
        const delData = await delRes.json();
        showMessage('adminMessageBox', delData.message, delRes.ok ? 'success' : 'error');
        if (delRes.ok) loadCategories();
      });
      tdAct.appendChild(delBtn);
      tr.append(tdName, tdDesc, tdAct);
      tbody.appendChild(tr);
    });
  }

  async function loadUsers() {
    const res = await fetch('/api/admin/users', { credentials: 'include' });
    const data = await res.json();
    const tbody = document.getElementById('adminUsersBody');
    tbody.innerHTML = '';

    (data.users || []).forEach((u) => {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      tdName.textContent = u.name;
      const tdEmail = document.createElement('td');
      tdEmail.textContent = u.email;
      const tdRole = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'badge';
      badge.textContent = u.role;
      tdRole.appendChild(badge);
      const tdDate = document.createElement('td');
      tdDate.textContent = new Date(u.createdAt).toLocaleDateString();

      const tdAct = document.createElement('td');
      if (u.role === 'admin') {
        tdAct.textContent = 'Protected';
      } else {
        const nextRole = u.role === 'customer' ? 'seller' : 'customer';
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'btn btn-secondary btn-sm';
        btn.textContent = 'Make ' + nextRole;
        btn.addEventListener('click', async () => {
          const r = await fetch('/api/admin/users/' + encodeURIComponent(u._id) + '/role', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ role: nextRole })
          });
          const d = await r.json();
          showMessage('adminMessageBox', d.message, r.ok ? 'success' : 'error');
          if (r.ok) {
            loadUsers();
            loadStats();
          }
        });
        tdAct.appendChild(btn);

        const delBtn = document.createElement('button');
        delBtn.type = 'button';
        delBtn.className = 'btn btn-danger btn-sm';
        delBtn.style.marginLeft = '6px';
        delBtn.textContent = 'Delete';
        delBtn.addEventListener('click', async () => {
          if (!window.confirm('Delete user "' + u.name + '" and their products?')) return;
          const r = await fetch('/api/admin/users/' + encodeURIComponent(u._id), {
            method: 'DELETE',
            credentials: 'include'
          });
          const d = await r.json();
          showMessage('adminMessageBox', d.message, r.ok ? 'success' : 'error');
          if (r.ok) {
            loadUsers();
            loadProducts();
            loadStats();
          }
        });
        tdAct.appendChild(delBtn);
      }

      tr.append(tdName, tdEmail, tdRole, tdDate, tdAct);
      tbody.appendChild(tr);
    });
  }

  async function loadProducts() {
    const res = await fetch('/api/admin/products', { credentials: 'include' });
    const data = await res.json();
    const tbody = document.getElementById('adminProductsBody');
    const emptyBox = document.getElementById('adminProductsEmpty');
    const wrap = document.getElementById('adminProductsTableWrap');
    tbody.innerHTML = '';

    const items = data.products || [];
    if (items.length === 0) {
      emptyBox.classList.remove('hidden');
      wrap.classList.add('hidden');
      return;
    }

    emptyBox.classList.add('hidden');
    wrap.classList.remove('hidden');

    items.forEach((p) => {
      const tr = document.createElement('tr');
      const tdName = document.createElement('td');
      tdName.textContent = p.productName || 'Product';
      const tdCat = document.createElement('td');
      tdCat.textContent = p.category;
      const tdSeller = document.createElement('td');
      tdSeller.textContent = p.sellerId && p.sellerId.name ? p.sellerId.name : 'Unknown';
      const tdPrice = document.createElement('td');
      tdPrice.textContent = formatPrice(p.finalPrice);

      const tdAct = document.createElement('td');
      const delBtn = document.createElement('button');
      delBtn.type = 'button';
      delBtn.className = 'btn btn-danger btn-sm';
      delBtn.textContent = 'Delete';
      delBtn.addEventListener('click', async () => {
        if (!window.confirm('Delete product "' + (p.productName || 'this item') + '"?')) return;
        const r = await fetch('/api/admin/products/' + encodeURIComponent(p._id), {
          method: 'DELETE',
          credentials: 'include'
        });
        const d = await r.json();
        showMessage('adminMessageBox', d.message, r.ok ? 'success' : 'error');
        if (r.ok) {
          loadProducts();
          loadStats();
        }
      });
      tdAct.appendChild(delBtn);

      tr.append(tdName, tdCat, tdSeller, tdPrice, tdAct);
      tbody.appendChild(tr);
    });
  }

  const ok = await loadStats();
  if (!ok) return;

  content.classList.remove('hidden');
  document.getElementById('adminLogoutBtn').addEventListener('click', logoutUser);
  document.getElementById('enquiryStatusFilter').addEventListener('change', loadEnquiries);

  document.getElementById('addCategoryForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = document.getElementById('newCategoryName').value.trim();
    const description = document.getElementById('newCategoryDesc').value.trim();
    const r = await fetch('/api/categories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'include',
      body: JSON.stringify({ name, description })
    });
    const d = await r.json();
    showMessage('adminMessageBox', d.message, r.ok ? 'success' : 'error');
    if (r.ok) {
      e.target.reset();
      loadCategories();
    }
  });

  loadEnquiries();
  loadCategories();
  loadUsers();
  loadProducts();
  loadOrders();
  loadPayments();

  const paymentFilter = document.getElementById('adminPaymentFilter');
  if (paymentFilter) {
    paymentFilter.addEventListener('change', () => loadPayments());
  }
});

async function loadOrders() {
  const res = await fetch('/api/admin/orders', { credentials: 'include' });
  const data = await res.json();
  const tbody = document.getElementById('adminOrdersBody');
  const emptyBox = document.getElementById('adminOrdersEmpty');
  const wrap = document.getElementById('adminOrdersTableWrap');
  if (!tbody) return;
  tbody.innerHTML = '';

  const items = data.orders || [];
  if (items.length === 0) {
    emptyBox.classList.remove('hidden');
    wrap.classList.add('hidden');
    return;
  }

  emptyBox.classList.add('hidden');
  wrap.classList.remove('hidden');

  items.forEach((o) => {
    const tr = document.createElement('tr');
    const tdCust = document.createElement('td');
    tdCust.textContent = o.customerName + ' (' + o.phone + ')';
    const tdProd = document.createElement('td');
    tdProd.textContent = o.productId && o.productId.productName ? o.productId.productName : 'Product';
    const tdQty = document.createElement('td');
    tdQty.textContent = o.quantity;
    const tdTotal = document.createElement('td');
    tdTotal.textContent = formatPrice(o.totalAmount);

    const tdStatus = document.createElement('td');
    const sel = document.createElement('select');
    ['Pending', 'Confirmed', 'Processing', 'Shipped', 'Delivered', 'Cancelled'].forEach((st) => {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = st;
      sel.appendChild(opt);
    });
    sel.value = o.orderStatus;
    sel.addEventListener('change', async () => {
      const r = await fetch('/api/admin/orders/' + encodeURIComponent(o._id) + '/status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ orderStatus: sel.value })
      });
      const d = await r.json();
      showMessage('adminMessageBox', d.message, r.ok ? 'success' : 'error');
    });
    tdStatus.appendChild(sel);

    const tdDate = document.createElement('td');
    tdDate.textContent = new Date(o.createdAt).toLocaleDateString();
    tr.append(tdCust, tdProd, tdQty, tdTotal, tdStatus, tdDate);
    tbody.appendChild(tr);
  });
}

async function loadPayments() {
  const filterEl = document.getElementById('adminPaymentFilter');
  const archived = filterEl ? filterEl.value : 'false';
  const res = await fetch('/api/admin/payments?archived=' + encodeURIComponent(archived), { credentials: 'include' });
  const data = await res.json();
  const tbody = document.getElementById('adminPaymentsBody');
  const emptyBox = document.getElementById('adminPaymentsEmpty');
  const wrap = document.getElementById('adminPaymentsTableWrap');
  if (!tbody) return;
  tbody.innerHTML = '';

  const items = data.payments || [];
  if (items.length === 0) {
    emptyBox.classList.remove('hidden');
    wrap.classList.add('hidden');
    return;
  }

  emptyBox.classList.add('hidden');
  wrap.classList.remove('hidden');

  items.forEach((p) => {
    const tr = document.createElement('tr');
    const tdCust = document.createElement('td');
    tdCust.textContent = p.orderId && p.orderId.customerName ? p.orderId.customerName : 'Customer';
    const tdMethod = document.createElement('td');
    tdMethod.textContent = p.paymentMethod || 'Manual Reference';
    const tdTx = document.createElement('td');
    tdTx.textContent = p.transactionId || 'Not submitted';
    const tdAmt = document.createElement('td');
    tdAmt.textContent = formatPrice(p.amount);

    const tdStatus = document.createElement('td');
    const sel = document.createElement('select');
    ['Pending', 'Submitted', 'Verified', 'Rejected', 'Refunded'].forEach((st) => {
      const opt = document.createElement('option');
      opt.value = st;
      opt.textContent = st;
      sel.appendChild(opt);
    });
    sel.value = p.paymentStatus;
    sel.addEventListener('change', async () => {
      const r = await fetch('/api/admin/payments/' + encodeURIComponent(p._id) + '/status', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ paymentStatus: sel.value })
      });
      const d = await r.json();
      showMessage('adminMessageBox', d.message, r.ok ? 'success' : 'error');
    });
    tdStatus.appendChild(sel);

    const tdDate = document.createElement('td');
    tdDate.textContent = new Date(p.createdAt).toLocaleDateString();

    const tdAction = document.createElement('td');
    const archiveBtn = document.createElement('button');
    archiveBtn.type = 'button';
    archiveBtn.className = 'btn btn-secondary btn-sm';
    const nextArchived = !p.isArchived;
    archiveBtn.textContent = p.isArchived ? 'Unarchive' : 'Archive';
    archiveBtn.addEventListener('click', async () => {
      const r = await fetch('/api/admin/payments/' + encodeURIComponent(p._id) + '/archive', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ isArchived: nextArchived })
      });
      const d = await r.json();
      showMessage('adminMessageBox', d.message, r.ok ? 'success' : 'error');
      if (r.ok) loadPayments();
    });
    tdAction.appendChild(archiveBtn);

    tr.append(tdCust, tdMethod, tdTx, tdAmt, tdStatus, tdDate, tdAction);
    tbody.appendChild(tr);
  });
}
