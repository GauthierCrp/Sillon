/* Sillon — paramètres (administrateur) */
document.addEventListener('DOMContentLoaded', async () => {
  'use strict';
  const S = window.Sillon, { api, esc, icon, $, toast } = S;
  const me = await S.me();
  const st = (id, msg, cls = 'ok') => { const el = $(id); el.className = `status ${cls}`; el.textContent = msg; };
  const fmtDate = d => d ? new Date(d.replace(' ', 'T') + 'Z').toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : 'Jamais';

  // --- Utilisateurs -----------------------------------------------------------------
  async function loadUsers() {
    const users = await api('/api/users');
    $('#users-body').innerHTML = users.map(u => {
      const self = u.id === me.id;
      return `<tr data-id="${u.id}" data-name="${esc(u.username)}">
        <td><strong>${esc(u.username)}</strong>${self ? ' <span class="chip accent">vous</span>' : ''}${u.must_change_password ? ' <span class="chip">mdp provisoire</span>' : ''}</td>
        <td><select class="select" data-f="role" aria-label="Rôle de ${esc(u.username)}"${self ? ' disabled' : ''}>
          <option value="reader"${u.role === 'reader' ? ' selected' : ''}>Lecture seule</option><option value="admin"${u.role === 'admin' ? ' selected' : ''}>Administrateur</option></select></td>
        <td><label class="switch"><input type="checkbox" data-f="active"${u.active ? ' checked' : ''}${self ? ' disabled' : ''} aria-label="Compte actif"></label></td>
        <td class="muted">${fmtDate(u.last_login_at)}</td>
        <td><div class="row">${self ? '' : `<button class="btn btn-sm" type="button" data-a="reset">${icon('key')} Réinitialiser</button>
          <button class="btn btn-sm btn-icon btn-danger" type="button" data-a="delete" aria-label="Supprimer ${esc(u.username)}">${icon('trash')}</button>`}</div></td></tr>`;
    }).join('');
  }
  $('#users-body').addEventListener('change', async e => {
    const tr = e.target.closest('tr'), f = e.target.dataset.f;
    try {
      await api(`/api/users/${tr.dataset.id}`, { method: 'PATCH', json: { [f]: f === 'active' ? e.target.checked : e.target.value } });
      toast(f === 'active' ? (e.target.checked ? 'Compte réactivé.' : 'Compte désactivé, sessions fermées.') : 'Rôle mis à jour.');
    } catch (ex) { toast(ex.message, 'err'); }
    loadUsers();
  });
  $('#users-body').addEventListener('click', async e => {
    const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
    const tr = e.target.closest('tr'), name = tr.dataset.name;
    try {
      if (a === 'delete') {
        if (!(await S.confirmDialog(`Le compte « ${name} » sera supprimé.`, { title: 'Supprimer l’utilisateur ?', ok: 'Supprimer', danger: true }))) return;
        await api(`/api/users/${tr.dataset.id}`, { method: 'DELETE' }); toast('Utilisateur supprimé.');
      }
      if (a === 'reset') {
        const pwd = genPassword();
        if (!(await S.confirmDialog(`Nouveau mot de passe provisoire pour « ${name} » : ${pwd}\n\nNotez-le : il ne sera plus affiché. L’utilisateur devra le changer à la connexion.`, { title: 'Réinitialiser le mot de passe', ok: 'Appliquer' }))) return;
        await api(`/api/users/${tr.dataset.id}`, { method: 'PATCH', json: { password: pwd } });
        navigator.clipboard?.writeText(pwd).catch(() => {});
        toast('Mot de passe réinitialisé (copié dans le presse-papiers).');
      }
    } catch (ex) { toast(ex.message, 'err'); }
    loadUsers();
  });
  function genPassword() {
    const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789-_!';
    const buf = crypto.getRandomValues(new Uint32Array(16));
    return [...buf].map(n => chars[n % chars.length]).join('');
  }
  $('#nu-gen').addEventListener('click', () => { $('#nu-pass').value = genPassword(); });
  $('#user-create').addEventListener('submit', async e => {
    e.preventDefault();
    try {
      await api('/api/users', { method: 'POST', json: { username: $('#nu-name').value.trim(), password: $('#nu-pass').value, role: $('#nu-role').value } });
      st('#users-status', `Utilisateur « ${$('#nu-name').value.trim()} » créé. Transmettez-lui son mot de passe provisoire.`);
      e.target.reset(); loadUsers();
    } catch (ex) { st('#users-status', ex.message, 'err'); }
  });

  // --- Discogs ------------------------------------------------------------------------
  async function loadToken() {
    const t = await api('/api/settings/discogs');
    $('#token-state').textContent = t.configured ? `Configuré (${t.masked})` : 'Non configuré';
    $('#token-state').className = `chip${t.configured ? ' accent' : ''}`;
  }
  $('#token-form').addEventListener('submit', async e => {
    e.preventDefault();
    try { const r = await api('/api/settings/discogs', { method: 'PUT', json: { token: $('#token-input').value.trim() } }); st('#token-status', r.message); $('#token-input').value = ''; loadToken(); }
    catch (ex) { st('#token-status', ex.message, 'err'); }
  });
  $('#token-test').addEventListener('click', async () => {
    st('#token-status', 'Test en cours…', 'info');
    try { const r = await api('/api/settings/discogs/test', { method: 'POST' }); st('#token-status', `Connexion réussie : compte Discogs « ${r.username} ».`); }
    catch (ex) { st('#token-status', ex.message, 'err'); }
  });
  let es = null;
  $('#enrich-btn').addEventListener('click', () => {
    if (es) { es.close(); es = null; $('#enrich-btn').lastChild.textContent = 'Lancer l’enrichissement'; st('#enrich-status', 'Interrompu.', 'info'); return; }
    const covers = $('#enrich-covers').checked, tracks = $('#enrich-tracks').checked, prices = $('#enrich-prices').checked;
    if (!covers && !tracks && !prices) return st('#enrich-status', 'Cochez au moins une option.', 'err');
    const bar = $('#enrich-progress'); bar.hidden = false; bar.firstElementChild.style.width = '0';
    $('#enrich-btn').lastChild.textContent = 'Arrêter';
    st('#enrich-status', 'Préparation…', 'info');
    es = new EventSource(`/api/settings/enrich?covers=${covers ? 1 : 0}&tracks=${tracks ? 1 : 0}&prices=${prices ? 1 : 0}`);
    const stop = () => { es?.close(); es = null; $('#enrich-btn').lastChild.textContent = 'Lancer l’enrichissement'; };
    es.onmessage = ev => {
      const d = JSON.parse(ev.data);
      if (d.progress !== undefined) { bar.firstElementChild.style.width = d.progress + '%'; st('#enrich-status', `${d.current} / ${d.total} — ${d.title}`, 'info'); }
      if (d.info) st('#enrich-status', d.info, 'info');
      if (d.success) { st('#enrich-status', d.message); stop(); }
      if (d.error) { st('#enrich-status', d.error, 'err'); stop(); }
    };
    es.onerror = () => { if (es) { st('#enrich-status', 'Connexion interrompue.', 'err'); stop(); } };
  });

  // --- Import, sauvegarde, restauration, reset -----------------------------------------------
  $('#csv-btn').addEventListener('click', async () => {
    const f = $('#csv-file').files[0];
    if (!f) return st('#import-status', 'Choisissez un fichier CSV.', 'err');
    const fd = new FormData(); fd.append('csv_file', f);
    st('#import-status', 'Import en cours…', 'info');
    try { const r = await api('/api/settings/import-csv', { method: 'POST', form: fd }); st('#import-status', r.message); $('#csv-file').value = ''; }
    catch (ex) { st('#import-status', ex.message, 'err'); }
  });
  $('#restore-btn').addEventListener('click', () => $('#restore-file').click());
  $('#restore-file').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    if (!(await S.confirmDialog('Tous les albums actuels seront remplacés par ceux de la sauvegarde. Vos comptes utilisateurs sont conservés.', { title: 'Restaurer cette sauvegarde ?', ok: 'Restaurer', danger: true }))) { e.target.value = ''; return; }
    const fd = new FormData(); fd.append('backup', f);
    st('#restore-status', 'Restauration en cours…', 'info');
    try { const r = await api('/api/settings/restore', { method: 'POST', form: fd }); st('#restore-status', r.message); }
    catch (ex) { st('#restore-status', ex.message, 'err'); }
    e.target.value = '';
  });
  $('#reset-btn').addEventListener('click', async () => {
    const v = await S.confirmDialog('Action irréversible : tous les albums et toutes les images seront supprimés. Tapez SUPPRIMER pour confirmer.', { title: 'Vider la collection', ok: 'Vider', danger: true, input: 'SUPPRIMER' });
    if (v === false) return;
    try { const r = await api('/api/settings/reset', { method: 'POST', json: { confirm: v } }); st('#reset-status', r.message); }
    catch (ex) { st('#reset-status', ex.message, 'err'); }
  });

  $('#currency').addEventListener('change', async e => {
    try { const r = await api('/api/settings/currency', { method: 'PUT', json: { currency: e.target.value } }); st('#enrich-status', r.message, 'info'); }
    catch (ex) { st('#enrich-status', ex.message, 'err'); }
  });
  api('/api/settings/currency').then(r => { $('#currency').value = r.currency; }).catch(() => {});

  try { await Promise.all([loadUsers(), loadToken()]); } catch (ex) { toast(ex.message, 'err'); }
});
