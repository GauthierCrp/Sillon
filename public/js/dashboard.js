document.addEventListener('DOMContentLoaded', async () => {
  const S = window.Sillon, { api, esc, coverHtml, paint, $, icon, money, ago, where } = S;

  // « Ressortir un disque oublié » : jamais écoutés ou écoutés il y a longtemps
  async function rediscover() {
    const box = $('#rediscover');
    try {
      const list = await api('/api/rediscover?limit=6');
      box.innerHTML = list.length ? list.map(a => `<div class="re-card" data-id="${a.id}">
          <a href="/inventory?album=${a.id}">${coverHtml(a)}</a>
          <div><div class="t">${esc(a.title)}</div><div class="a">${esc(a.artist)}</div>
          <div class="w">${a.last_played ? `Dernière écoute ${ago(a.last_played)}` : 'Jamais écouté'}${where(a) ? ` · ${esc(where(a))}` : ''}</div></div>
          <button class="btn btn-sm" type="button" data-listen="${a.id}">${icon('headphones')} J’écoute</button></div>`).join('')
        : '<p class="muted">Ajoutez des disques à votre collection pour recevoir des suggestions.</p>';
      paint(box);
    } catch (e) { box.innerHTML = `<p class="muted">${esc(e.message)}</p>`; }
  }
  $('#rediscover').addEventListener('click', async e => {
    const b = e.target.closest('[data-listen]'); if (!b) return;
    b.disabled = true;
    try { await api(`/api/albums/${b.dataset.listen}/plays`, { method: 'POST' }); S.toast('Écoute enregistrée. Bonne écoute 🎶'); b.closest('.re-card').querySelector('.w').textContent = 'Écouté aujourd’hui'; }
    catch (ex) { S.toast(ex.message, ex.status === 409 ? 'info' : 'err'); b.disabled = false; }
  });
  $('#re-shuffle').addEventListener('click', rediscover);

  try {
    const [u, s] = await Promise.all([S.me(), api('/api/stats')]);
    const h = new Date().getHours();
    $('#greeting').textContent = `${h < 18 && h >= 5 ? 'Bonjour' : 'Bonsoir'} ${u.username}, que met-on sur la platine ?`;
    $('#s-total').textContent = s.total; $('#s-artists').textContent = s.artistCount;
    $('#s-wish').textContent = s.wishlistCount; $('#s-color').textContent = s.coloredCount;
    $('#s-value').textContent = s.value.valued ? money(s.value.total, s.value.currency) : '—';
    $('#s-value-sub').textContent = s.value.valued ? `${s.value.valued} / ${s.total} disques estimés` : 'à estimer dans Paramètres';
    const shelf = $('#recent');
    shelf.innerHTML = s.recent.length ? s.recent.map(a => `<a href="${a.is_wishlist ? '/wishlist' : '/inventory'}?album=${a.id}">${coverHtml(a, '')}<div class="t">${esc(a.title)}</div><div class="a">${esc(a.artist)}</div></a>`).join('')
      : '<p class="muted">Aucun album pour l’instant.</p>';
    paint(shelf);
  } catch (e) { S.toast(e.message, 'err'); }
  rediscover();
});
