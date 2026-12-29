document.addEventListener('DOMContentLoaded', async () => {
  const { api, $, toast } = window.Sillon;
  const u = await window.Sillon.me();
  $('#account-sub').textContent = `Connecté en tant que ${u.username} · ${u.role === 'admin' ? 'Administrateur' : 'Lecture seule'}`;
  $('#pwd-user').value = u.username;
  $('#must-change').hidden = !u.mustChangePassword;
  $('#username-card').hidden = u.mustChangePassword;
  // Thème
  const picker = $('#theme-picker'), S = window.Sillon;
  const drawThemes = cur => {
    picker.innerHTML = S.THEMES.map(t => `<button class="theme-swatch" type="button" data-theme-id="${t.id}" aria-pressed="${t.id === cur}"><span class="dot" data-sw="${t.brand}|${t.primary}"></span>${t.label}</button>`).join('');
    picker.querySelectorAll('[data-sw]').forEach(el => { const [b, p] = el.dataset.sw.split('|'); el.style.setProperty('--sw-brand', b); el.style.setProperty('--sw-primary', p); });
    $('#theme-name').textContent = S.THEMES.find(t => t.id === cur)?.label || '';
  };
  drawThemes(u.theme || 'violet');
  picker.addEventListener('click', async e => {
    const id = e.target.closest('[data-theme-id]')?.dataset.themeId; if (!id) return;
    const prev = document.documentElement.dataset.theme;
    S.applyTheme(id); drawThemes(id);
    try { await api('/api/me/theme', { method: 'PUT', json: { theme: id } }); toast(`Thème « ${S.THEMES.find(t => t.id === id).label} » appliqué.`); }
    catch (ex) { S.applyTheme(prev); drawThemes(prev); toast(ex.message, 'err'); }
  });
  if (location.hash === '#theme') $('#theme').scrollIntoView({ behavior: 'smooth', block: 'start' });

  const st = (id, msg, ok) => { const el = $(id); el.className = `status ${ok ? 'ok' : 'err'}`; el.textContent = msg; };

  const meter = $('#pwd-meter');
  $('#pwd-new').addEventListener('input', e => {
    const v = e.target.value;
    let score = Math.min(v.length / 20, 1) * 60 + [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter(r => r.test(v)).length * 10;
    if (v.length < 12) score = Math.min(score, 30);
    meter.style.width = score + '%';
    meter.style.background = score < 45 ? 'var(--danger)' : score < 75 ? 'var(--warning)' : 'var(--success)';
  });
  $('#pwd-form').addEventListener('submit', async e => {
    e.preventDefault();
    const cur = $('#pwd-current').value, nw = $('#pwd-new').value;
    if (nw !== $('#pwd-confirm').value) return st('#pwd-status', 'La confirmation ne correspond pas.');
    try {
      const r = await api('/api/me/password', { method: 'POST', json: { currentPassword: cur, newPassword: nw } });
      st('#pwd-status', r.message, true); e.target.reset(); meter.style.width = '0';
      if (u.mustChangePassword) { toast('Mot de passe mis à jour. Bienvenue !'); setTimeout(() => { location.href = '/'; }, 900); }
    } catch (ex) { st('#pwd-status', ex.message); }
  });
  $('#name-form').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      const r = await api('/api/me', { method: 'PATCH', json: { username: $('#name-new').value.trim(), currentPassword: $('#name-pass').value } });
      st('#name-status', r.message, true); e.target.reset(); await window.Sillon.renderTopbar(await window.Sillon.me(true));
    } catch (ex) { st('#name-status', ex.message); }
  });
});
