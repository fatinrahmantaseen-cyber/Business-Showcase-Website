document.addEventListener('DOMContentLoaded', async () => {
  const statusBox = document.getElementById('detailsStatus');
  const detailsCard = document.getElementById('productDetailsCard');

  const params = new URLSearchParams(window.location.search);
  const productId = params.get('id');

  if (!productId) {
    showMessage('detailsStatus', 'No product ID provided in the URL.', 'error');
    return;
  }

  showMessage('detailsStatus', 'Loading product details...', 'info');

  try {
    const response = await fetch('/api/products/' + encodeURIComponent(productId), {
      method: 'GET'
    });
    const data = await response.json();

    if (!response.ok || !data.product) {
      showMessage('detailsStatus', data.message || 'Product not found.', 'error');
      return;
    }

    clearMessage('detailsStatus');
    const product = data.product;
    const seller = product.seller || {};

    const imgEl = document.getElementById('detailImage');
    imgEl.src = product.image || FALLBACK_IMAGE;
    imgEl.alt = product.productName || 'Product image';
    imgEl.addEventListener('error', () => {
      imgEl.src = FALLBACK_IMAGE;
    });

    // Render gallery thumbnails if galleryImages exist
    const galleryEl = document.getElementById('detailGallery');
    const extraImages = Array.isArray(product.galleryImages) ? product.galleryImages : [];
    if (galleryEl && extraImages.length > 0) {
      const allImages = [product.image, ...extraImages].filter(Boolean);
      galleryEl.innerHTML = '';
      allImages.forEach((url, index) => {
        const thumb = document.createElement('img');
        thumb.className = 'gallery-thumb' + (index === 0 ? ' active' : '');
        thumb.src = url;
        thumb.alt = (product.productName || 'Product') + ' image ' + (index + 1);
        thumb.addEventListener('error', () => {
          thumb.src = FALLBACK_IMAGE;
        });
        thumb.addEventListener('click', () => {
          imgEl.src = url;
          galleryEl.querySelectorAll('.gallery-thumb').forEach((t) => t.classList.remove('active'));
          thumb.classList.add('active');
        });
        galleryEl.appendChild(thumb);
      });
      galleryEl.classList.remove('hidden');
    }

    // Render specifications if present
    const specsBox = document.getElementById('detailSpecsBox');
    const specsList = document.getElementById('detailSpecsList');
    const specs = Array.isArray(product.specifications) ? product.specifications : [];
    if (specsBox && specsList && specs.length > 0) {
      specsList.innerHTML = '';
      specs.forEach((spec) => {
        const li = document.createElement('li');
        const label = document.createElement('span');
        label.className = 'info-label';
        label.textContent = spec.name + ':';
        const val = document.createElement('span');
        val.textContent = ' ' + spec.value;
        li.appendChild(label);
        li.appendChild(val);
        specsList.appendChild(li);
      });
      specsBox.classList.remove('hidden');
    }

    document.getElementById('detailCategory').textContent = product.category;
    document.getElementById('detailName').textContent = product.productName;
    document.getElementById('detailDescription').textContent = product.description;

    const finalEl = document.getElementById('detailFinalPrice');
    const originalEl = document.getElementById('detailOriginalPrice');
    const discountEl = document.getElementById('detailDiscountBadge');

    finalEl.textContent = formatPrice(product.finalPrice);

    if (Number(product.discount) > 0) {
      originalEl.textContent = formatPrice(product.price);
      originalEl.classList.remove('hidden');
      discountEl.textContent = product.discount + '% OFF';
      discountEl.classList.remove('hidden');
    } else {
      originalEl.classList.add('hidden');
      discountEl.classList.add('hidden');
    }

    document.getElementById('sellerShopName').textContent = seller.shopName || 'Not specified';
    document.getElementById('sellerPersonName').textContent = seller.name || 'Not specified';
    document.getElementById('sellerEmail').textContent = seller.email || 'Not provided';
    document.getElementById('sellerPhone').textContent = seller.phone || 'Not provided';
    document.getElementById('sellerAddress').textContent = seller.address || 'Not added yet';
    document.getElementById('sellerDescription').textContent = seller.description || 'No shop description available.';

    detailsCard.classList.remove('hidden');

    // Setup Place Order button and form
    const openOrderBtn = document.getElementById('openOrderBtn');
    const cancelOrderBtn = document.getElementById('cancelOrderBtn');
    const orderCard = document.getElementById('productOrderCard');
    const orderForm = document.getElementById('productOrderForm');
    const orderQtyInput = document.getElementById('orderQty');
    const orderTotalPreview = document.getElementById('orderTotalPreview');

    const productTitle = product.productName || product.category || 'Product';

    if (openOrderBtn && orderCard && orderForm) {
      document.getElementById('orderProductContext').textContent = productTitle;

      function updateOrderTotal() {
        const qty = Math.max(1, Number.parseInt(orderQtyInput.value, 10) || 1);
        orderTotalPreview.textContent = 'Total Amount: ' + formatPrice(Number(product.finalPrice) * qty);
      }
      orderQtyInput.addEventListener('input', updateOrderTotal);
      updateOrderTotal();

      openOrderBtn.addEventListener('click', async () => {
        const session = await getCurrentUser();
        if (!session || !session.user) {
          window.location.href = '/login.html';
          return;
        }
        if (session.user.role !== 'customer') {
          showMessage('detailsStatus', 'Only Customer accounts can place orders.', 'error');
          return;
        }
        document.getElementById('orderName').value = session.user.name || '';
        document.getElementById('orderEmail').value = session.user.email || '';
        orderCard.classList.remove('hidden');
        orderCard.scrollIntoView({ behavior: 'smooth' });
      });

      if (cancelOrderBtn) {
        cancelOrderBtn.addEventListener('click', () => {
          orderCard.classList.add('hidden');
          clearMessage('orderMessageBox');
        });
      }

      orderForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearMessage('orderMessageBox');

        const payload = {
          productId: product._id,
          customerName: document.getElementById('orderName').value.trim(),
          email: document.getElementById('orderEmail').value.trim(),
          phone: document.getElementById('orderPhone').value.trim(),
          quantity: Number.parseInt(orderQtyInput.value, 10),
          paymentMethod: document.getElementById('orderPaymentMethod').value,
          transactionId: document.getElementById('orderTransactionId').value.trim()
        };

        try {
          const res = await fetch('/api/orders', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify(payload)
          });
          const resData = await res.json();

          if (!res.ok) {
            showMessage('orderMessageBox', resData.message || 'Failed to place order.', 'error');
            return;
          }

          showMessage('orderMessageBox', resData.message, 'success');
          orderForm.reset();
          orderQtyInput.value = 1;
          updateOrderTotal();
        } catch (err) {
          showMessage('orderMessageBox', 'Unable to connect to the server.', 'error');
        }
      });
    }

    // Setup Send Enquiry button and form
    const openEnquiryBtn = document.getElementById('openEnquiryBtn');
    const cancelEnquiryBtn = document.getElementById('cancelEnquiryBtn');
    const enquiryCard = document.getElementById('productEnquiryCard');
    const enquiryForm = document.getElementById('productEnquiryForm');
    const enquirySubject = document.getElementById('enquirySubject');

    if (openEnquiryBtn && enquiryCard && enquiryForm) {
      document.getElementById('enquiryProductContext').textContent = productTitle;
      enquirySubject.value = 'Enquiry about ' + productTitle;

      openEnquiryBtn.addEventListener('click', () => {
        enquiryCard.classList.remove('hidden');
        enquiryCard.scrollIntoView({ behavior: 'smooth' });
      });

      if (cancelEnquiryBtn) {
        cancelEnquiryBtn.addEventListener('click', () => {
          enquiryCard.classList.add('hidden');
          clearMessage('enquiryMessageBox');
        });
      }

      enquiryForm.addEventListener('submit', async (event) => {
        event.preventDefault();
        clearMessage('enquiryMessageBox');

        const payload = {
          productId: product._id,
          customerName: document.getElementById('enquiryName').value.trim(),
          email: document.getElementById('enquiryEmail').value.trim(),
          phone: document.getElementById('enquiryPhone').value.trim(),
          subject: enquirySubject.value.trim(),
          message: document.getElementById('enquiryMessage').value.trim()
        };

        try {
          const res = await fetch('/api/enquiries', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
          });
          const resData = await res.json();

          if (!res.ok) {
            showMessage('enquiryMessageBox', resData.message || 'Failed to submit enquiry.', 'error');
            return;
          }

          showMessage('enquiryMessageBox', resData.message, 'success');
          enquiryForm.reset();
          enquirySubject.value = 'Enquiry about ' + productTitle;
        } catch (err) {
          showMessage('enquiryMessageBox', 'Unable to connect to the server.', 'error');
        }
      });
    }
  } catch (error) {
    showMessage('detailsStatus', 'Unable to load product details right now.', 'error');
  }
});
