document.addEventListener('DOMContentLoaded', async () => {
  const registerForm = document.getElementById('registerForm');
  const loginForm = document.getElementById('loginForm');

  // If user is already logged in on Login page, send them to their dashboard
  if (loginForm) {
    const session = await getCurrentUser();
    if (session && session.user) {
      redirectByRole(session.user.role);
      return;
    }
  }

  // Handle Registration Page
  if (registerForm) {
    const roleInputs = document.querySelectorAll('input[name="role"]');
    const sellerFields = document.getElementById('sellerFields');
    const shopNameInput = document.getElementById('shopName');
    const descriptionInput = document.getElementById('description');
    const phoneInput = document.getElementById('phone');

    function toggleSellerFields() {
      const selectedRole = document.querySelector('input[name="role"]:checked').value;
      const isSeller = selectedRole === 'seller';

      sellerFields.classList.toggle('hidden', !isSeller);
      shopNameInput.required = isSeller;
      descriptionInput.required = isSeller;
      phoneInput.required = isSeller;
    }

    roleInputs.forEach((radio) => {
      radio.addEventListener('change', toggleSellerFields);
    });
    toggleSellerFields();

    registerForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage('messageBox');

      const role = document.querySelector('input[name="role"]:checked').value;
      const name = document.getElementById('name').value.trim();
      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;
      const confirmPassword = document.getElementById('confirmPassword').value;

      if (password !== confirmPassword) {
        showMessage('messageBox', 'Password and confirm password do not match.', 'error');
        return;
      }

      const payload = {
        role,
        name,
        email,
        password,
        confirmPassword
      };

      if (role === 'seller') {
        payload.shopName = shopNameInput.value.trim();
        payload.description = descriptionInput.value.trim();
        payload.phone = phoneInput.value.trim();
      }

      try {
        const response = await fetch('/api/auth/register', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload)
        });

        const data = await response.json();

        if (!response.ok) {
          showMessage('messageBox', data.message || 'Registration failed.', 'error');
          return;
        }

        showMessage('messageBox', data.message + ' Redirecting to login...', 'success');
        registerForm.reset();
        toggleSellerFields();

        setTimeout(() => {
          window.location.href = '/login.html';
        }, 1200);
      } catch (error) {
        showMessage('messageBox', 'Could not connect to server. Please try again.', 'error');
      }
    });
  }

  // Handle Login Page
  if (loginForm) {
    loginForm.addEventListener('submit', async (event) => {
      event.preventDefault();
      clearMessage('messageBox');

      const email = document.getElementById('email').value.trim();
      const password = document.getElementById('password').value;

      try {
        const response = await fetch('/api/auth/login', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ email, password })
        });

        const data = await response.json();

        if (!response.ok) {
          showMessage('messageBox', data.message || 'Login failed.', 'error');
          return;
        }

        showMessage('messageBox', 'Login successful! Redirecting...', 'success');
        setTimeout(() => {
          redirectByRole(data.user.role);
        }, 600);
      } catch (error) {
        showMessage('messageBox', 'Could not connect to server. Please try again.', 'error');
      }
    });
  }
});

// Send logged-in user to the correct dashboard based on their role
function redirectByRole(role) {
  if (role === 'admin') {
    window.location.href = '/admin-dashboard.html';
  } else if (role === 'seller') {
    window.location.href = '/seller-dashboard.html';
  } else {
    window.location.href = '/customer-dashboard.html';
  }
}
