const CART_STORAGE_KEY = 'bsw_cart';

function getCart() {
  try {
    const raw = localStorage.getItem(CART_STORAGE_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch (e) {
    return [];
  }
}

function saveCart(cart) {
  localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(cart));
  updateCartBadge();
}

function addToCart(product, quantity = 1) {
  if (!product || !product._id) return getCart();
  const qty = Math.max(1, Number.parseInt(quantity, 10) || 1);
  const cart = getCart();
  const existing = cart.find((item) => item.productId === product._id);

  if (existing) {
    existing.quantity += qty;
  } else {
    cart.push({
      productId: product._id,
      productName: product.productName || product.category || 'Product',
      image: product.image || '',
      sellerName: (product.seller && (product.seller.shopName || product.seller.name)) || 'Seller',
      unitPrice: Number(product.finalPrice) || 0,
      quantity: qty
    });
  }

  saveCart(cart);
  return cart;
}

function updateCartQuantity(productId, quantity) {
  const qty = Number.parseInt(quantity, 10);
  if (!Number.isInteger(qty) || qty < 1) return getCart();
  const cart = getCart();
  const item = cart.find((i) => i.productId === productId);
  if (item) {
    item.quantity = qty;
    saveCart(cart);
  }
  return cart;
}

function removeFromCart(productId) {
  const cart = getCart().filter((i) => i.productId !== productId);
  saveCart(cart);
  return cart;
}

function clearCart() {
  saveCart([]);
  return [];
}

function getCartCount() {
  return getCart().reduce((sum, item) => sum + (Number(item.quantity) || 0), 0);
}

function updateCartBadge() {
  const count = getCartCount();
  const navLinks = document.querySelector('.nav-links');
  if (!navLinks) return;

  let cartLink = document.getElementById('navCartLink');
  if (!cartLink) {
    cartLink = document.createElement('a');
    cartLink.id = 'navCartLink';
    cartLink.href = '/cart.html';
    navLinks.appendChild(cartLink);
  }
  cartLink.textContent = `Cart (${count})`;

  const dashCount = document.getElementById('dashboardCartCount');
  if (dashCount) {
    dashCount.textContent = `${count} item(s) in cart`;
  }
}

document.addEventListener('DOMContentLoaded', () => {
  updateCartBadge();
});
