document.addEventListener('DOMContentLoaded', async () => {
  const session = await getCurrentUser();
  if (!session || !session.user) {
    window.location.href = '/login.html';
    return;
  }
  if (session.user.role !== 'customer') {
    showMessage('checkoutMessageBox', 'Only Customer accounts can complete checkout.', 'error');
    document.getElementById('checkoutForm').classList.add('hidden');
    return;
  }

  const cart = getCart();
  if (!cart.length) {
    window.location.href = '/cart.html';
    return;
  }

  document.getElementById('checkoutName').value = session.user.name || '';
  document.getElementById('checkoutEmail').value = session.user.email || '';

  const listEl = document.getElementById('checkoutItemsList');
  const totalEl = document.getElementById('checkoutGrandTotal');
  let grandTotal = 0;

  cart.forEach((item) => {
    const qty = Math.max(1, Number.parseInt(item.quantity, 10) || 1);
    const sub = (Number(item.unitPrice) || 0) * qty;
    grandTotal += sub;
    const li = document.createElement('li');
    li.style.padding = '0.5rem 0';
    li.style.borderBottom = '1px solid #e5e7eb';
    li.textContent = `${item.productName} × ${qty} — ${formatPrice(sub)}`;
    listEl.appendChild(li);
  });
  totalEl.textContent = 'Grand Total: ' + formatPrice(grandTotal);

  const methodSelect = document.getElementById('checkoutPaymentMethod');
  const manualTxGroup = document.getElementById('manualTxGroup');
  methodSelect.addEventListener('change', () => {
    manualTxGroup.style.display = methodSelect.value === 'Manual Reference' ? 'block' : 'none';
  });

  const form = document.getElementById('checkoutForm');
  const submitBtn = document.getElementById('placeCombinedOrderBtn');

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessage('checkoutMessageBox');
    submitBtn.disabled = true;

    const paymentMethod = methodSelect.value;
    const payload = {
      customerName: document.getElementById('checkoutName').value.trim(),
      email: document.getElementById('checkoutEmail').value.trim(),
      phone: document.getElementById('checkoutPhone').value.trim(),
      deliveryAddress: document.getElementById('checkoutAddress').value.trim(),
      paymentMethod,
      transactionId: document.getElementById('checkoutTransactionId').value.trim(),
      items: cart.map((i) => ({ productId: i.productId, quantity: i.quantity }))
    };

    try {
      const res = await fetch('/api/orders/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(payload)
      });
      const data = await res.json();

      if (!res.ok) {
        showMessage('checkoutMessageBox', data.message || 'Checkout failed.', 'error');
        submitBtn.disabled = false;
        return;
      }

      clearCart();

      if (paymentMethod === 'SSLCommerz Sandbox' && data.payment && data.payment._id) {
        const initRes = await fetch('/api/payment-gateway/initiate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ paymentId: data.payment._id })
        });
        const initData = await initRes.json();
        if (initRes.ok && initData.gatewayUrl) {
          window.location.href = initData.gatewayUrl;
          return;
        }
        showMessage('checkoutMessageBox', initData.message || 'Orders created, but unable to start online payment.', 'error');
        submitBtn.disabled = false;
        return;
      }

      showMessage('checkoutMessageBox', data.message + ' Redirecting to dashboard...', 'success');
      setTimeout(() => {
        window.location.href = '/customer-dashboard.html';
      }, 1200);
    } catch (err) {
      showMessage('checkoutMessageBox', 'Unable to connect to the server.', 'error');
      submitBtn.disabled = false;
    }
  });
});
