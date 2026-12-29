/* Sillon — journal d'écoute */
document.addEventListener('DOMContentLoaded', () => {
  'use strict';
  const S = window.Sillon, { api, esc, icon, $, coverHtml, paint, toast, ago, where, sqlDate } = S;
  const dayLabel = d => {
    const t = sqlDate(d), today = new Date(); const y = new Date(); y.setDate(today.getDate() - 1);
    if (t.toDateString() === today.toDateString()) return 'Aujourd’hui';
    if (t.toDateString() === y.toDateString()) return 'Hier';
    return t.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', year: t.getFullYear() === today.getFullYear() ? undefined : 'numeric' });
  };
  async function loadJournal() {
    const d = await api('/api/plays?limit=200');
    $('#j-month').textContent = d.month; $('#j-total').textContent = d.total; $('#j-distinct').textContent = d.distinct; $('#j-never').textContent = d.never;
    let lastDay = '';
    $('#history').innerHTML = d.history.length ? d.history.map(p => {
      const day = dayLabel(p.played_at), head = day !== lastDay ? `<h3>${esc(day)}</h3>` : ''; lastDay = day;
      return `${head}<div class="history-row"><a href="/inventory?album=${p.album_id}">${coverHtml(p, '')}</a>
        <div><div class="t">${esc(p.title)}</div><div class="a">${esc(p.artist)}${where(p) ? ` · ${esc(where(p))}` : ''}</div></div>
        <time datetime="${esc(p.played_at)}">${sqlDate(p.played_at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}</time>
        <button class="btn btn-icon btn-sm btn-ghost" type="button" data-del="${p.id}" aria-label="Supprimer cette écoute">${icon('trash')}</button></div>`;
    }).join('') : '<p class="muted">Aucune écoute pour l’instant : ouvrez un disque et cliquez sur « J’écoute ».</p>';
    $('#top-played').innerHTML = d.top.length ? d.top.map((a, i) => `<li><span class="n">${i + 1}</span><a href="/inventory?album=${a.album_id}">${coverHtml(a, '')}</a>
      <div><div class="t">${esc(a.title)}</div><div class="a">${esc(a.artist)}</div></div><span class="v">${a.count}×</span></li>`).join('') : '<li class="muted">—</li>';
    paint($('#history')); paint($('#top-played'));
  }
  async function rediscover() {
    const box = $('#rediscover');
    const list = await api('/api/rediscover?limit=6');
    box.innerHTML = list.length ? list.map(a => `<div class="re-card"><a href="/inventory?album=${a.id}">${coverHtml(a)}</a>
      <div><div class="t">${esc(a.title)}</div><div class="a">${esc(a.artist)}</div>
      <div class="w">${a.last_played ? `Dernière écoute ${ago(a.last_played)}` : 'Jamais écouté'}${where(a) ? ` · ${esc(where(a))}` : ''}</div></div>
      <button class="btn btn-sm" type="button" data-listen="${a.id}">${icon('headphones')} J’écoute</button></div>`).join('') : '<p class="muted">Collection vide.</p>';
    paint(box);
  }
  document.addEventListener('click', async e => {
    const l = e.target.closest('[data-listen]'), del = e.target.closest('[data-del]');
    try {
      if (l) { l.disabled = true; await api(`/api/albums/${l.dataset.listen}/plays`, { method: 'POST' }); toast('Bonne écoute 🎶'); await Promise.all([loadJournal(), rediscover()]); }
      if (del) { await api(`/api/plays/${del.dataset.del}`, { method: 'DELETE' }); toast('Écoute supprimée.', 'info'); await loadJournal(); }
    } catch (ex) { toast(ex.message, ex.status === 409 ? 'info' : 'err'); if (l) l.disabled = false; }
  });
  $('#re-shuffle').addEventListener('click', () => rediscover().catch(ex => toast(ex.message, 'err')));
  Promise.all([loadJournal(), rediscover()]).catch(ex => toast(ex.message, 'err'));
});
