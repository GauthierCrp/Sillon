document.addEventListener('DOMContentLoaded', () => {
  const form = document.getElementById('login-form'), err = document.getElementById('login-error');
  form.addEventListener('submit', async e => {
    e.preventDefault();
    err.textContent = '';
    const btn = form.querySelector('button'); btn.disabled = true;
    try {
      const r = await fetch('/login', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify({ username: form.username.value.trim(), password: form.password.value }) });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(data.error || 'Connexion impossible');
      const next = new URLSearchParams(location.search).get('next');
      location.href = data.mustChangePassword ? '/account' : (next && next.startsWith('/') && !next.startsWith('//') ? next : '/');
    } catch (ex) {
      err.textContent = ex.message; form.password.select(); btn.disabled = false;
    }
  });
});
