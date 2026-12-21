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

    if (openOrderBtn && typeof addToCart === 'function') {
      const qtyInput = document.createElement('input');
      qtyInput.type = 'number';
      qtyInput.id = 'detailAddQty';
      qtyInput.min = '1';
      qtyInput.step = '1';
      qtyInput.value = '1';
      qtyInput.setAttribute('aria-label', 'Quantity');
      qtyInput.style.width = '70px';
      qtyInput.style.padding = '0.5rem';
      qtyInput.style.borderRadius = '6px';
      qtyInput.style.border = '1px solid #d1d5db';

      const getSelectedQty = () => {
        const parsed = Number.parseInt(qtyInput.value, 10);
        if (!Number.isInteger(parsed) || parsed < 1) {
          qtyInput.value = '1';
          return 1;
        }
        return parsed;
      };

      const addCartBtn = document.createElement('button');
      addCartBtn.type = 'button';
      addCartBtn.className = 'btn btn-primary';
      addCartBtn.textContent = 'Add to Cart';
      addCartBtn.addEventListener('click', () => {
        const qty = getSelectedQty();
        addToCart({ ...product, seller }, qty);
        showMessage('detailsStatus', `${productTitle} (×${qty}) added to cart!`, 'success');
      });

      openOrderBtn.parentNode.insertBefore(qtyInput, openOrderBtn);
      openOrderBtn.parentNode.insertBefore(addCartBtn, openOrderBtn);
      openOrderBtn.remove();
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
