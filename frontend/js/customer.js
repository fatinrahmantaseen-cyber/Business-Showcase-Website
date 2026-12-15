document.addEventListener('DOMContentLoaded', async () => {
  const dashboardContent = document.getElementById('dashboardContent');
  const profileContent = document.getElementById('profileContent');
  const accessDeniedBox = document.getElementById('accessDeniedBox');
  const accessDeniedText = document.getElementById('accessDeniedText');

  try {
    // Verify authentication and customer role on the backend
    const response = await fetch('/api/auth/customer-dashboard', {
      method: 'GET',
      credentials: 'include'
    });

    if (response.status === 401) {
      window.location.href = '/login.html';
      return;
    }

    const data = await response.json();

    if (response.status === 403) {
      accessDeniedText.textContent = data.message || 'Only Customer accounts can view this page.';
      accessDeniedBox.classList.remove('hidden');
      return;
    }

    if (!response.ok || !data.user) {
      window.location.href = '/login.html';
      return;
    }

    const user = data.user;

    // Populate Customer Dashboard page
    if (dashboardContent) {
      document.getElementById('customerName').textContent = user.name;
      document.getElementById('infoName').textContent = user.name;
      document.getElementById('infoEmail').textContent = user.email;
      document.getElementById('infoRole').textContent = user.role;
      document.getElementById('infoCreated').textContent = new Date(user.createdAt).toLocaleDateString();

      const logoutBtn = document.getElementById('dashboardLogoutBtn');
      if (logoutBtn) {
        logoutBtn.addEventListener('click', logoutUser);
      }

      dashboardContent.classList.remove('hidden');
      loadCustomerOrders();
    }

    // Populate and handle Customer Profile page
    if (profileContent) {
      const form = document.getElementById('customerProfileForm');
      const nameInput = document.getElementById('profileName');
      const emailInput = document.getElementById('profileEmail');
      const roleInput = document.getElementById('profileRole');

      nameInput.value = user.name;
      emailInput.value = user.email;
      roleInput.value = user.role;

      profileContent.classList.remove('hidden');

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearMessage('messageBox');

        try {
          const updateResponse = await fetch('/api/auth/profile', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({
              name: nameInput.value.trim(),
              email: emailInput.value.trim()
            })
          });

          const updateData = await updateResponse.json();

          if (!updateResponse.ok) {
            showMessage('messageBox', updateData.message || 'Failed to update profile.', 'error');
            return;
          }

          showMessage('messageBox', updateData.message, 'success');
          setupNavbar();
        } catch (error) {
          showMessage('messageBox', 'Could not connect to server.', 'error');
        }
      });
    }
  } catch (error) {
    window.location.href = '/login.html';
  }
});

// Load logged-in customer's orders and payment statuses
async function loadCustomerOrders() {
  const emptyBox = document.getElementById('customerOrdersEmpty');
  const wrap = document.getElementById('customerOrdersTableWrap');
  const tbody = document.getElementById('customerOrdersBody');
  if (!tbody) return;

  try {
    const res = await fetch('/api/orders/my', { credentials: 'include' });
    const data = await res.json();
    if (!res.ok) return;

    const orders = data.orders || [];
    if (orders.length === 0) {
      emptyBox.classList.remove('hidden');
      return;
    }

    tbody.innerHTML = '';
    orders.forEach((order) => {
      const tr = document.createElement('tr');
      const tdProd = document.createElement('td');
      tdProd.textContent = order.productId && order.productId.productName ? order.productId.productName : 'Product';
      const tdQty = document.createElement('td');
      tdQty.textContent = order.quantity;
      const tdTotal = document.createElement('td');
      tdTotal.textContent = formatPrice(order.totalAmount);

      const tdOrderStatus = document.createElement('td');
      const oBadge = document.createElement('span');
      oBadge.className = 'badge';
      oBadge.textContent = order.orderStatus;
      tdOrderStatus.appendChild(oBadge);

      const pay = order.payment;
      const tdPayStatus = document.createElement('td');
      const pBadge = document.createElement('span');
      pBadge.className = 'badge';
      pBadge.textContent = pay ? pay.paymentStatus : 'Pending';
      tdPayStatus.appendChild(pBadge);

      const tdTx = document.createElement('td');
      if (pay && pay.transactionId) {
        tdTx.textContent = pay.transactionId;
      } else {
        const txInput = document.createElement('input');
        txInput.type = 'text';
        txInput.placeholder = 'Enter Tx ID';
        txInput.style.maxWidth = '130px';
        const txBtn = document.createElement('button');
        txBtn.type = 'button';
        txBtn.className = 'btn btn-primary btn-sm';
        txBtn.style.marginLeft = '6px';
        txBtn.textContent = 'Submit';
        txBtn.addEventListener('click', async () => {
          const txVal = txInput.value.trim();
          if (!txVal) return;
          const upRes = await fetch('/api/orders/' + encodeURIComponent(order._id) + '/payment', {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ transactionId: txVal })
          });
          const upData = await upRes.json();
          showMessage('customerOrdersMessage', upData.message, upRes.ok ? 'success' : 'error');
          if (upRes.ok) loadCustomerOrders();
        });
        tdTx.append(txInput, txBtn);
      }

      tr.append(tdProd, tdQty, tdTotal, tdOrderStatus, tdPayStatus, tdTx);
      tbody.appendChild(tr);
    });

    wrap.classList.remove('hidden');
  } catch (error) {
    // Ignore silently
  }
}
