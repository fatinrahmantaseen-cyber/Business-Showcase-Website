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
    const res = await fetch('/api/orders/my', { credentials: 'include', cache: 'no-store' });
    const data = await res.json();
    if (!res.ok) return;

    const orders = (data.orders || []).filter(
      (o) => String(o.orderStatus || '').trim().toLowerCase() !== 'cancelled'
    );
    if (orders.length === 0) {
      emptyBox.classList.remove('hidden');
      return;
    }

    tbody.innerHTML = '';
    const combinedContainer = document.getElementById('combinedPaymentsContainer');
    if (combinedContainer) combinedContainer.innerHTML = '';

    // Group orders by combined paymentId
    const groups = new Map();
    orders.forEach((order) => {
      const pay = order.payment;
      if (pay && !pay.isArchived && Array.isArray(pay.orderIds) && pay.orderIds.length > 1) {
        const key = pay._id;
        if (!groups.has(key)) groups.set(key, { payment: pay, orders: [] });
        groups.get(key).orders.push(order);
      }
    });

    if (combinedContainer) {
      groups.forEach(({ payment, orders: grpOrders }) => {
        if (grpOrders.length < 2) return;
        const card = document.createElement('div');
        card.className = 'card';
        card.style.marginBottom = '1rem';
        card.style.borderLeft = '4px solid #2563eb';

        const h3 = document.createElement('h3');
        h3.textContent = `Combined Order Payment (${grpOrders.length} Products)`;
        card.appendChild(h3);

        const note = document.createElement('p');
        note.className = 'text-muted';
        note.textContent = 'You are paying for all these products together in one transaction.';
        card.appendChild(note);

        const ul = document.createElement('ul');
        ul.style.listStyle = 'none';
        ul.style.padding = '0';
        ul.style.margin = '0.75rem 0';
        grpOrders.forEach((o) => {
          const li = document.createElement('li');
          const pName = o.productId ? o.productId.productName : 'Product';
          li.textContent = `${pName} — Qty: ${o.quantity} — ${formatPrice(o.totalAmount)}`;
          ul.appendChild(li);
        });
        card.appendChild(ul);

        const totalP = document.createElement('p');
        totalP.innerHTML = `<strong>Total Payable: ${formatPrice(payment.amount)}</strong>`;
        card.appendChild(totalP);

        if (payment.paymentStatus === 'Verified') {
          const paidBadge = document.createElement('span');
          paidBadge.className = 'badge';
          paidBadge.style.backgroundColor = '#dcfce7';
          paidBadge.style.color = '#166534';
          paidBadge.style.fontWeight = '600';
          paidBadge.textContent = 'PAYMENT COMPLETED';
          card.appendChild(paidBadge);
        } else {
          const payBtn = document.createElement('button');
          payBtn.type = 'button';
          payBtn.className = 'btn btn-primary';
          payBtn.textContent =
            grpOrders.length === 2
              ? `Pay for Both Products — ${formatPrice(payment.amount)}`
              : `Pay for All ${grpOrders.length} Products — ${formatPrice(payment.amount)}`;
          payBtn.addEventListener('click', async () => {
            payBtn.disabled = true;
            try {
              const initRes = await fetch('/api/payment-gateway/initiate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                credentials: 'include',
                body: JSON.stringify({ paymentId: payment._id })
              });
              const initData = await initRes.json();
              if (!initRes.ok || !initData.gatewayUrl) {
                showMessage('customerOrdersMessage', initData.message || 'Unable to start online payment.', 'error');
                payBtn.disabled = false;
                return;
              }
              window.location.href = initData.gatewayUrl;
            } catch (err) {
              showMessage('customerOrdersMessage', 'Unable to connect to payment gateway.', 'error');
              payBtn.disabled = false;
            }
          });
          card.appendChild(payBtn);
        }
        combinedContainer.appendChild(card);
      });
    }

    const seenPayOnlineGroups = new Set();

    orders.forEach((order) => {
      const tr = document.createElement('tr');
      const tdProd = document.createElement('td');
      tdProd.textContent = order.productId && order.productId.productName ? order.productId.productName : 'Product';
      const tdQty = document.createElement('td');
      tdQty.textContent = order.quantity;
      const tdTotal = document.createElement('td');
      tdTotal.textContent = formatPrice(order.totalAmount);

      const pay = order.payment;
      const isArchivedPay = Boolean(pay && pay.isArchived);
      const payStatusVal = isArchivedPay ? 'Archived' : (pay ? pay.paymentStatus : 'Pending');

      const tdOrderStatus = document.createElement('td');
      const oBadge = document.createElement('span');
      oBadge.className = 'badge';
      oBadge.textContent = order.orderStatus;
      if (order.orderStatus === 'Delivered') {
        oBadge.style.backgroundColor = '#dcfce7';
        oBadge.style.color = '#166534';
      } else if (order.orderStatus === 'Shipped') {
        oBadge.style.backgroundColor = '#dbeafe';
        oBadge.style.color = '#1e40af';
      } else if (order.orderStatus === 'Cancelled') {
        oBadge.style.backgroundColor = '#fee2e2';
        oBadge.style.color = '#991b1b';
      } else {
        oBadge.style.backgroundColor = '#fef3c7';
        oBadge.style.color = '#92400e';
      }
      tdOrderStatus.appendChild(oBadge);

      let statusHint = '';
      if (isArchivedPay) {
        statusHint = 'Payment history is hidden by admin.';
      } else if (order.orderStatus === 'Delivered') {
        statusHint = 'Your order has been delivered successfully.';
      } else if (order.orderStatus === 'Shipped') {
        statusHint = 'Your order has been shipped.';
      } else if (order.orderStatus === 'Processing' || order.orderStatus === 'Confirmed') {
        statusHint = 'The seller is preparing your order.';
      } else if (payStatusVal === 'Verified') {
        statusHint = 'Payment completed successfully. Waiting for the seller to process your order.';
      } else {
        statusHint = 'Your payment has not been completed yet.';
      }
      const hintEl = document.createElement('div');
      hintEl.style.fontSize = '0.78rem';
      hintEl.style.color = '#6b7280';
      hintEl.style.marginTop = '4px';
      hintEl.textContent = statusHint;
      tdOrderStatus.appendChild(hintEl);

      const tdPayStatus = document.createElement('td');
      const pBadge = document.createElement('span');
      pBadge.className = 'badge';
      pBadge.textContent = payStatusVal === 'Verified' ? 'Verified / Paid' : payStatusVal;
      if (payStatusVal === 'Verified') {
        pBadge.style.backgroundColor = '#dcfce7';
        pBadge.style.color = '#166534';
      } else if (isArchivedPay) {
        pBadge.style.backgroundColor = '#e5e7eb';
        pBadge.style.color = '#374151';
      } else if (payStatusVal === 'Rejected' || payStatusVal === 'Failed') {
        pBadge.style.backgroundColor = '#fee2e2';
        pBadge.style.color = '#991b1b';
      } else {
        pBadge.style.backgroundColor = '#fef3c7';
        pBadge.style.color = '#92400e';
      }
      tdPayStatus.appendChild(pBadge);

      const tdTx = document.createElement('td');
      if (isArchivedPay) {
        tdTx.textContent = 'Hidden by admin';
      } else if (pay && pay.transactionId) {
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

      if (!isArchivedPay && (!pay || pay.paymentStatus !== 'Verified') && order.orderStatus !== 'Cancelled') {
        const payOnlineBtn = document.createElement('button');
        payOnlineBtn.type = 'button';
        payOnlineBtn.className = 'btn btn-secondary btn-sm';
        payOnlineBtn.style.marginLeft = '6px';
        payOnlineBtn.textContent = `Pay This Product — ${formatPrice(order.totalAmount)}`;
        payOnlineBtn.addEventListener('click', async () => {
          payOnlineBtn.disabled = true;
          try {
            const initRes = await fetch('/api/payment-gateway/initiate', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              credentials: 'include',
              body: JSON.stringify({ orderId: order._id })
            });
            const initData = await initRes.json();
            if (!initRes.ok || !initData.gatewayUrl) {
              showMessage('customerOrdersMessage', initData.message || 'Unable to start online payment.', 'error');
              payOnlineBtn.disabled = false;
              return;
            }
            window.location.href = initData.gatewayUrl;
          } catch (err) {
            showMessage('customerOrdersMessage', 'Unable to connect to payment gateway.', 'error');
            payOnlineBtn.disabled = false;
          }
        });
        tdTx.appendChild(payOnlineBtn);
      }

      if (!isArchivedPay && order.orderStatus === 'Pending' && (!pay || pay.paymentStatus !== 'Verified')) {
        const cancelBtn = document.createElement('button');
        cancelBtn.type = 'button';
        cancelBtn.className = 'btn btn-secondary btn-sm';
        cancelBtn.style.marginLeft = '6px';
        cancelBtn.textContent = 'Cancel Order';
        cancelBtn.addEventListener('click', async () => {
          if (!window.confirm('Are you sure you want to cancel this order?')) return;
          cancelBtn.disabled = true;
          try {
            const cRes = await fetch('/api/orders/' + encodeURIComponent(order._id) + '/cancel', {
              method: 'PUT',
              credentials: 'include'
            });
            const cData = await cRes.json();
            showMessage('customerOrdersMessage', cData.message || 'Unable to cancel order.', cRes.ok ? 'success' : 'error');
            if (cRes.ok) {
              loadCustomerOrders();
            } else {
              cancelBtn.disabled = false;
            }
          } catch (err) {
            showMessage('customerOrdersMessage', 'Unable to connect to the server.', 'error');
            cancelBtn.disabled = false;
          }
        });
        tdTx.appendChild(cancelBtn);
      }

      tr.append(tdProd, tdQty, tdTotal, tdOrderStatus, tdPayStatus, tdTx);
      tbody.appendChild(tr);
    });

    wrap.classList.remove('hidden');
  } catch (error) {
    // Ignore silently
  }
}
