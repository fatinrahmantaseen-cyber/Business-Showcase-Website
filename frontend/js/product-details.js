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
    imgEl.alt = product.productName;
    imgEl.addEventListener('error', () => {
      imgEl.src = FALLBACK_IMAGE;
    });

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
  } catch (error) {
    showMessage('detailsStatus', 'Unable to load product details right now.', 'error');
  }
});
