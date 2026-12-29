document.addEventListener('DOMContentLoaded', async () => {
  const S = window.Sillon, { api, toast, $, esc, coverHtml, paint, money } = S;
  await S.me().catch(() => {});                                   // applique le thème avant de lire les couleurs
  const v = S.cssVar, P = v('--primary') || '#abaafd', PS = v('--primary-soft') || '#c1c4ef', B = v('--brand') || '#831a86', B2 = v('--brand-2') || '#a43ba8', RGB = v('--primary-rgb') || '171, 170, 253';
  const palette = [P, B, PS, B2, `rgba(${RGB}, .55)`, `rgba(${RGB}, .35)`, '#e0e2ff', '#6f6b80', `rgba(${RGB}, .2)`, '#3b3f55'];
  try {
    const d = await api('/api/stats');
    $('#count-total').textContent = d.total; $('#count-colored').textContent = d.coloredCount;
    if (d.oldest) { $('#oldest-year').textContent = d.oldest.year; $('#oldest-name').textContent = `${d.oldest.artist} — ${d.oldest.title}`; }
    $('#value-total').textContent = d.value.valued ? money(d.value.total, d.value.currency) : '—';
    $('#value-sub').textContent = d.value.valued ? `${d.value.valued} / ${d.total} disques estimés${d.value.purchase ? ` · achat ${money(d.value.purchase)}` : ''}` : 'à estimer dans Paramètres';
    $('#plays-total').textContent = d.plays.total;
    const top = $('#top-valued');
    top.innerHTML = d.value.top.length ? d.value.top.map((a, i) => `<li><span class="n">${i + 1}</span><a href="/inventory?album=${a.id}">${coverHtml(a, '')}</a>
      <div><div class="t">${esc(a.title)}</div><div class="a">${esc(a.artist)}</div></div><span class="v">${esc(money(a.value_estimate, a.value_currency))}</span></li>`).join('')
      : '<li class="muted">Aucune cote : lancez l’estimation dans Paramètres › Discogs.</li>';
    paint(top);
    if (d.newest) { $('#newest-year').textContent = d.newest.year; $('#newest-name').textContent = `${d.newest.artist} — ${d.newest.title}`; }
    if (!window.Chart) return toast('Graphiques indisponibles (chart.js non installé : npm install).', 'err');
    Chart.defaults.color = '#a8a4b8'; Chart.defaults.font.family = 'Nunito, system-ui, sans-serif'; Chart.defaults.font.weight = 600;
    Chart.defaults.maintainAspectRatio = false; Chart.defaults.plugins.legend.labels.usePointStyle = true;
    const grid = { color: 'rgba(255,255,255,.06)' };
    const bar = (id, labels, data, horizontal) => new Chart($(id), { type: 'bar',
      data: { labels, datasets: [{ data, backgroundColor: P, hoverBackgroundColor: PS, borderRadius: 8, maxBarThickness: 34 }] },
      options: { indexAxis: horizontal ? 'y' : 'x', plugins: { legend: { display: false } }, scales: { x: { grid, ticks: { precision: 0 } }, y: { grid: { display: !horizontal, ...grid }, ticks: { precision: 0 } } } } });
    const ring = (id, rows, key) => new Chart($(id), { type: 'doughnut',
      data: { labels: rows.map(r => r[key]), datasets: [{ data: rows.map(r => r.count), backgroundColor: palette, borderColor: '#151119', borderWidth: 3 }] },
      options: { cutout: '62%', plugins: { legend: { position: 'right' } } } });
    bar('#chartArtists', d.topArtists.map(a => a.artist), d.topArtists.map(a => a.count), true);
    bar('#chartDecades', d.decades.map(x => `${x.decade}s`), d.decades.map(x => x.count));
    ring('#chartStyles', d.styles, 'style');
    ring('#chartFormats', d.formats, 'format');
    const order = ['M', 'NM', 'VG+', 'VG', 'G+', 'G', 'F', 'P', '?'];
    const sorted = rows => [...rows].sort((a, b) => order.indexOf(a.condition) - order.indexOf(b.condition));
    ring('#chartConditionVinyl', sorted(d.conditionsVinyl), 'condition');
    ring('#chartConditionSleeve', sorted(d.conditionsSleeve), 'condition');
    const months = []; const now = new Date();
    for (let i = 11; i >= 0; i--) { const m = new Date(now.getFullYear(), now.getMonth() - i, 1); months.push(`${m.getFullYear()}-${String(m.getMonth() + 1).padStart(2, '0')}`); }
    const byMonth = Object.fromEntries(d.plays.months.map(x => [x.month, x.count]));
    bar('#chartPlays', months.map(m => new Date(m + '-01T12:00:00').toLocaleDateString('fr-FR', { month: 'short' })), months.map(m => byMonth[m] || 0));
  } catch (e) { toast(e.message, 'err'); }
});
