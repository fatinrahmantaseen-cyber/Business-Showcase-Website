document.addEventListener('DOMContentLoaded', async () => {
  const form = document.getElementById('contactForm');
  const productSelect = document.getElementById('contactProduct');
  if (!form) return;

  // Load products dynamically for the optional product selector
  if (productSelect) {
    try {
      const res = await fetch('/api/products');
      const data = await res.json();
      if (res.ok && Array.isArray(data.products)) {
        data.products.forEach((product) => {
          const opt = document.createElement('option');
          opt.value = product._id;
          const name = product.productName || product.category || 'Product';
          const shop = product.seller && product.seller.shopName ? ' (' + product.seller.shopName + ')' : '';
          opt.textContent = name + shop;
          productSelect.appendChild(opt);
        });
      }
    } catch (error) {
      // Optional dropdown still works with "General Enquiry" if products fail to load
    }
  }

  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    clearMessage('contactMessageBox');

    const payload = {
      customerName: document.getElementById('contactName').value.trim(),
      email: document.getElementById('contactEmail').value.trim(),
      phone: document.getElementById('contactPhone').value.trim(),
      subject: document.getElementById('contactSubject').value.trim(),
      productId: productSelect ? productSelect.value : '',
      message: document.getElementById('contactMessage').value.trim()
    };

    if (!payload.customerName || !payload.email || !payload.phone || !payload.subject || !payload.message) {
      showMessage('contactMessageBox', 'Please fill in all required fields.', 'error');
      return;
    }

    try {
      const response = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      const data = await response.json();

      if (!response.ok) {
        showMessage('contactMessageBox', data.message || 'Failed to submit enquiry.', 'error');
        return;
      }

      showMessage('contactMessageBox', data.message, 'success');
      form.reset();
    } catch (error) {
      showMessage('contactMessageBox', 'Unable to connect to the server.', 'error');
    }
  });
});
