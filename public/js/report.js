/* Sillon — rapport d'inventaire imprimable (PDF via le navigateur) */
document.addEventListener('DOMContentLoaded', async () => {
  'use strict';
  const S = window.Sillon, { api, esc, $, coverHtml, paint, money, sqlDate, where } = S;
  $('#print-btn').addEventListener('click', () => window.print());
  try {
    const r = await api('/api/export/report');
    const cur = r.currency, d = new Date(r.generated_at);
    $('#r-count').textContent = r.count;
    $('#r-value').textContent = r.valued ? money(r.total_value, cur) : '—';
    $('#r-valued').textContent = `${r.valued} / ${r.count} disques cotés`;
    $('#r-purchase').textContent = r.total_purchase ? money(r.total_purchase) : '—';
    $('#r-date').textContent = d.toLocaleDateString('fr-FR');
    $('#r-owner').textContent = `par ${r.owner}`;
    $('#r-sub').textContent = `Document établi le ${d.toLocaleDateString('fr-FR', { dateStyle: 'long' })} pour l’assurance.`;
    document.title = `Inventaire Sillon ${d.toISOString().slice(0, 10)}`;
    $('#r-body').innerHTML = r.albums.map(a => `<tr><td>${coverHtml(a, '')}</td><td>${esc(a.artist)}</td><td><strong>${esc(a.title)}</strong></td>
      <td>${esc(a.year || '')}</td><td>${esc([a.label, a.catalog_id].filter(Boolean).join(' · '))}</td><td>${esc(a.format || '')}</td>
      <td>${esc([a.vinyl_condition, a.sleeve_condition].filter(Boolean).join(' / '))}</td><td>${esc(where(a))}</td>
      <td class="num">${a.purchase_price != null ? esc(money(a.purchase_price)) : ''}</td>
      <td class="num">${a.value_estimate != null ? `${esc(money(a.value_estimate, a.value_currency))}<br><small class="faint">${esc(sqlDate(a.value_updated_at)?.toLocaleDateString('fr-FR') || '')}</small>` : ''}</td></tr>`).join('');
    $('#r-foot').innerHTML = `<tr><td colspan="8">Total (${r.count} disques)</td><td class="num">${r.total_purchase ? esc(money(r.total_purchase)) : ''}</td><td class="num">${r.valued ? esc(money(r.total_value, cur)) : ''}</td></tr>`;
    paint($('#r-body'));
    document.querySelectorAll('#r-body img').forEach(i => { i.loading = 'eager'; });          // sinon images absentes à l'impression
  } catch (e) { S.toast(e.message, 'err'); }
});
