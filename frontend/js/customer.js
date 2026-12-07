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
