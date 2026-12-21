document.addEventListener('DOMContentLoaded', () => {
  const emptyBox = document.getElementById('emptyCartBox');
  const tableWrap = document.getElementById('cartTableWrap');
  const tbody = document.getElementById('cartTableBody');
  const grandTotalEl = document.getElementById('cartGrandTotal');
  const clearBtn = document.getElementById('clearCartBtn');

  function renderCart() {
    const cart = getCart();
    if (!cart.length) {
      emptyBox.classList.remove('hidden');
      tableWrap.classList.add('hidden');
      return;
    }

    emptyBox.classList.add('hidden');
    tableWrap.classList.remove('hidden');
    tbody.innerHTML = '';

    let grandTotal = 0;

    cart.forEach((item) => {
      const qty = Math.max(1, Number.parseInt(item.quantity, 10) || 1);
      const unitPrice = Number(item.unitPrice) || 0;
      const subtotal = unitPrice * qty;
      grandTotal += subtotal;

      const tr = document.createElement('tr');

      const tdProd = document.createElement('td');
      tdProd.style.display = 'flex';
      tdProd.style.alignItems = 'center';
      tdProd.style.gap = '0.75rem';
      const img = document.createElement('img');
      img.src = item.image || FALLBACK_IMAGE;
      img.alt = item.productName || 'Product';
      img.style.width = '48px';
      img.style.height = '48px';
      img.style.objectFit = 'cover';
      img.style.borderRadius = '6px';
      img.addEventListener('error', () => { img.src = FALLBACK_IMAGE; });
      const nameSpan = document.createElement('span');
      nameSpan.textContent = item.productName || 'Product';
      tdProd.append(img, nameSpan);

      const tdSeller = document.createElement('td');
      tdSeller.textContent = item.sellerName || 'Seller';

      const tdPrice = document.createElement('td');
      tdPrice.textContent = formatPrice(unitPrice);

      const tdQty = document.createElement('td');
      const decBtn = document.createElement('button');
      decBtn.type = 'button';
      decBtn.className = 'btn btn-secondary btn-sm';
      decBtn.textContent = '-';
      decBtn.addEventListener('click', () => {
        if (qty > 1) {
          updateCartQuantity(item.productId, qty - 1);
          renderCart();
        }
      });

      const qtySpan = document.createElement('span');
      qtySpan.textContent = ' ' + qty + ' ';
      qtySpan.style.margin = '0 0.5rem';

      const incBtn = document.createElement('button');
      incBtn.type = 'button';
      incBtn.className = 'btn btn-secondary btn-sm';
      incBtn.textContent = '+';
      incBtn.addEventListener('click', () => {
        updateCartQuantity(item.productId, qty + 1);
        renderCart();
      });
      tdQty.append(decBtn, qtySpan, incBtn);

      const tdSub = document.createElement('td');
      tdSub.textContent = formatPrice(subtotal);

      const tdAct = document.createElement('td');
      const rmBtn = document.createElement('button');
      rmBtn.type = 'button';
      rmBtn.className = 'btn btn-secondary btn-sm';
      rmBtn.textContent = 'Remove';
      rmBtn.addEventListener('click', () => {
        removeFromCart(item.productId);
        renderCart();
        showMessage('cartMessageBox', (item.productName || 'Product') + ' removed from cart.', 'info');
      });
      tdAct.appendChild(rmBtn);

      tr.append(tdProd, tdSeller, tdPrice, tdQty, tdSub, tdAct);
      tbody.appendChild(tr);
    });

    grandTotalEl.textContent = 'Grand Total: ' + formatPrice(grandTotal);
  }

  if (clearBtn) {
    clearBtn.addEventListener('click', () => {
      if (!getCart().length) return;
      if (!window.confirm('Are you sure you want to clear your entire cart?')) return;
      clearCart();
      renderCart();
      showMessage('cartMessageBox', 'Cart cleared.', 'info');
    });
  }

  renderCart();
});
