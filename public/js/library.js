/* Sillon — bibliothèque (collection & wishlist) : grille, liste, platine 3D, fiche album */
document.addEventListener('DOMContentLoaded', () => {
  'use strict';
  const S = window.Sillon, { api, esc, icon, $, $$, toast, coverHtml, paint, isColored, money, ago, sqlDate, where } = S;
  const WISHLIST = location.pathname.startsWith('/wishlist');
  const CONDITIONS = [['M', 'Mint (M)'], ['NM', 'Near Mint (NM)'], ['VG+', 'Very Good Plus (VG+)'], ['VG', 'Very Good (VG)'], ['G+', 'Good Plus (G+)'], ['G', 'Good (G)'], ['F', 'Fair (F)'], ['P', 'Poor (P)']];
  const LETTERS = [...'#ABCDEFGHIJKLMNOPQRSTUVWXYZ'];
  const params = new URLSearchParams(location.search);
  const store = { get: k => localStorage.getItem('sillon.' + k), set: (k, v) => localStorage.setItem('sillon.' + k, v) };

  const state = {
    all: [], list: [], user: null, carousel: null, current: -1,
    q: params.get('q') || '', style: params.get('style') || '', loc: params.get('loc') || '',
    sort: params.get('sort') || store.get('sort') || 'artist',
    dir: params.get('dir') || store.get('dir') || 'asc',
    view: params.get('view') || store.get('view') || 'grid'
  };

  // --- En-tête & barre d'outils ---------------------------------------------------
  document.body.dataset.page = WISHLIST ? 'wishlist' : 'inventory';
  document.title = (WISHLIST ? 'Ma wishlist' : 'Ma collection') + ' · Sillon';
  $('#lib-title').firstChild.textContent = WISHLIST ? 'Ma wishlist' : 'Ma collection';
  $('#lib-sub').textContent = WISHLIST ? 'Les disques que vous cherchez encore.' : 'Toute votre discothèque, triée intelligemment.';
  $('#add-link').href = WISHLIST ? '/add-wishlist' : '/add';
  const viewLabels = { grid: ['grid', 'Grille'], list: ['list', 'Liste'], '3d': ['cube', 'Platine 3D'] };
  $$('.segmented [data-view]').forEach(b => { const [ic, lb] = viewLabels[b.dataset.view]; b.innerHTML = icon(ic) + `<span class="lbl">${lb}</span>`; });

  const searchEl = $('#search'), sortEl = $('#sort-field'), dirEl = $('#sort-dir'), styleEl = $('#filter-style'), locEl = $('#filter-location'), lib = $('#library'), rail = $('#alpha-rail');
  searchEl.value = state.q; sortEl.value = state.sort;
  const paintDir = () => { dirEl.innerHTML = icon(state.dir === 'asc' ? 'sortAsc' : 'sortDesc'); dirEl.title = state.dir === 'asc' ? 'Ordre croissant' : 'Ordre décroissant'; };
  paintDir();

  // --- Normalisation (recherche & regroupement) ---------------------------------------
  const norm = s => String(s ?? '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[’‘]/g, "'").toLowerCase();
  const ART = /^(?:the|a|an|le|la|les|el|los|las|il|lo|gli|die|der|das)\s+|^l'\s*/;
  const titleLetter = t => { const k = norm(t).replace(/^[^a-z0-9]+/, ''); const c = (k.replace(ART, '') || k).charAt(0).toUpperCase(); return /[A-Z]/.test(c) ? c : '#'; };
  const groupOf = a => state.sort === 'artist' ? a.sort_letter : state.sort === 'title' ? titleLetter(a.title)
    : state.sort === 'year' ? (a.year ? `${Math.floor(a.year / 10) * 10}s` : 'Année inconnue') : '';

  function applyFilters() {
    const terms = norm(state.q).split(/\s+/).filter(Boolean);
    state.list = state.all.filter(a => {
      if (state.style && (a.style || '') !== state.style) return false;
      if (state.loc && (a.location || '') !== state.loc) return false;
      if (!terms.length) return true;
      const hay = norm([a.artist, a.title, a.label, a.year, a.style, a.catalog_id, a.barcode, a.format, a.tracklist, a.notes, a.location, a.location_slot].join(' '));
      return terms.every(t => hay.includes(t));
    });
  }

  function syncUrl(push = false) {
    const p = new URLSearchParams();
    if (state.q) p.set('q', state.q);
    if (state.style) p.set('style', state.style);
    if (state.loc) p.set('loc', state.loc);
    if (state.sort !== 'artist') p.set('sort', state.sort);
    if (state.dir !== 'asc') p.set('dir', state.dir);
    if (state.view !== 'grid') p.set('view', state.view);
    if (state.current >= 0 && dialog.open) p.set('album', state.list[state.current]?.id);
    const url = location.pathname + (p.toString() ? '?' + p : '');
    history[push ? 'pushState' : 'replaceState'](null, '', url);
  }

  // --- Chargement ---------------------------------------------------------------------
  async function load() {
    lib.innerHTML = `<div class="album-grid">${Array.from({ length: 12 }, () => '<div><div class="skeleton sleeve-sk"></div></div>').join('')}</div>`;
    $$('.sleeve-sk', lib).forEach(el => { el.style.aspectRatio = '1'; el.style.borderRadius = '6px'; });
    state.all = await api(`/api/albums?wishlist=${WISHLIST}&sort=${encodeURIComponent(state.sort)}&direction=${encodeURIComponent(state.dir)}`);
    const styles = [...new Set(state.all.map(a => a.style).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr'));
    styleEl.innerHTML = '<option value="">Tous les styles</option>' + styles.map(s => `<option${s === state.style ? ' selected' : ''}>${esc(s)}</option>`).join('');
    styleEl.hidden = styles.length < 2;
    const locs = [...new Set(state.all.map(a => a.location).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'fr', { numeric: true }));
    locEl.innerHTML = '<option value="">Tous les meubles</option>' + locs.map(s => `<option${s === state.loc ? ' selected' : ''}>${esc(s)}</option>`).join('');
    locEl.hidden = !locs.length;
    render();
  }

  // --- Rendu ----------------------------------------------------------------------------
  function render() {
    applyFilters();
    $('#lib-count').textContent = state.list.length === state.all.length ? state.all.length : `${state.list.length} / ${state.all.length}`;
    $$('.segmented [data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === state.view)));
    if (state.view !== '3d' && state.carousel) { state.carousel.destroy(); state.carousel = null; }
    renderRail();
    if (!state.all.length) return empty(WISHLIST ? 'Votre wishlist est vide' : 'Votre collection est vide', 'Ajoutez votre premier disque : un code-barres suffit.');
    if (!state.list.length) return empty('Aucun résultat', 'Essayez un autre mot-clé ou retirez les filtres.');
    if (state.view === '3d') return render3d();
    const groups = new Map();
    for (const [i, a] of state.list.entries()) { const g = groupOf(a); if (!groups.has(g)) groups.set(g, []); groups.get(g).push([i, a]); }
    const tileId = g => g ? ` id="grp-${esc(g)}"` : '';
    if (state.view === 'list') {
      lib.innerHTML = [...groups].map(([g, items]) => `<section class="letter-group"${tileId(g)}>${g ? `<h2 class="letter-heading">${esc(g)}</h2>` : ''}
        <div class="album-list">${items.map(([i, a]) => rowHtml(a, i)).join('')}</div></section>`).join('');
    } else {        // grille continue : la lettre occupe une case (pas de lignes à moitié vides)
      lib.innerHTML = `<div class="album-grid">${[...groups].map(([g, items]) => (g ? `<div class="letter-tile${g.length > 1 ? ' wide' : ''}"${tileId(g)} aria-hidden="true"><b>${esc(g)}</b><small>${items.length} album${items.length > 1 ? 's' : ''}</small></div>` : '')
        + items.map(([i, a]) => cardHtml(a, i)).join('')).join('')}</div>`;
    }
    paint(lib);
  }
  const cardHtml = (a, i) => `<button class="album-card" type="button" data-i="${i}" aria-label="${esc(a.artist)} — ${esc(a.title)}">
      <div class="sleeve"><div class="disc" data-label-color="${esc(isColored(a.vinyl_color) ? a.vinyl_color : 'var(--brand)')}"></div>${coverHtml(a)}
      ${a.play_count ? `<span class="plays-dot" title="Écouté ${a.play_count} fois">${a.play_count}</span>` : ''}
      ${isColored(a.vinyl_color) ? `<span class="color-dot" data-color="${esc(a.vinyl_color)}" title="Vinyle coloré"></span>` : ''}</div>
      <div class="meta"><div class="title">${esc(a.title)}</div><div class="artist">${esc(a.artist)}</div><div class="year">${esc([a.year, a.format].filter(Boolean).join(' · '))}</div>
      ${where(a) ? `<div class="loc-badge">${icon('shelf')}${esc(where(a))}</div>` : ''}</div></button>`;
  const rowHtml = (a, i) => `<button class="album-row" type="button" data-i="${i}">${coverHtml(a, '')}
      <span class="title">${esc(a.title)}</span><span class="muted hide-sm">${esc(a.artist)}</span><span class="faint">${esc(a.year || '')}</span>
      <span class="muted hide-sm">${esc(a.label || '')}</span><span class="hide-sm"><span class="chip">${esc(a.format || '—')}</span></span></button>`;
  function empty(title, text) {
    lib.innerHTML = `<div class="empty"><div class="disc spin" aria-hidden="true"></div><h2>${esc(title)}</h2><p>${esc(text)}</p>
      ${state.user?.role === 'admin' && !state.all.length ? `<a class="btn btn-primary mt" href="${WISHLIST ? '/add-wishlist' : '/add'}">${icon('plus')} Ajouter un album</a>` : ''}</div>`;
  }
  function renderRail() {
    const alpha = state.sort === 'artist' || state.sort === 'title';
    rail.hidden = !alpha || !state.list.length;
    if (rail.hidden) return;
    const present = new Set(state.list.map(groupOf));
    rail.innerHTML = LETTERS.map(l => `<button type="button" data-letter="${l}"${present.has(l) ? '' : ' disabled'} aria-label="Aller à ${l === '#' ? 'chiffres et symboles' : l}">${l}</button>`).join('');
  }

  async function render3d() {
    if (state.carousel) { state.carousel.setAlbums(state.list, Math.max(0, state.current)); return; }
    lib.innerHTML = `<div class="stage3d" id="stage3d"><div class="stage-loading"><div><div class="disc spin empty-disc"></div>Chargement de la platine…</div></div></div>`;
    try {
      const { createCarousel } = await import('/js/carousel3d.js');
      if (state.view !== '3d') return;
      state.carousel = createCarousel($('#stage3d'), {
        albums: state.list, index: Math.max(0, state.current),
        onIndex: i => { state.current = i; },
        onOpen: i => openAlbum(i)
      });
    } catch (e) {
      console.error(e);
      toast('Affichage 3D indisponible sur cet appareil (WebGL).', 'err');
      setView('grid');
    }
  }

  function setView(v) {
    state.view = v; store.set('view', v); syncUrl(); render();
    if (v !== '3d') window.scrollTo({ top: 0 });
  }

  // --- Fiche album --------------------------------------------------------------------
  const dialog = $('#album-dialog'), dBody = $('#dlg-body'), dFoot = $('#dlg-foot');
  const isAdmin = () => state.user?.role === 'admin';

  function parseTracks(text) {
    return String(text || '').split('\n').map(l => l.trim()).filter(Boolean).map(l => {
      const h = l.match(/^—\s*(.+?)\s*—$/); if (h) return { heading: h[1] };
      const m = l.match(/^([A-Z]{0,2}\d{0,3}[a-z]?)[.)]?\s+(.+?)(?:\s+\((\d{1,2}:\d{2}(?::\d{2})?)\))?$/);
      return m && m[1] ? { pos: m[1], title: m[2], dur: m[3] || '' } : { pos: '', title: l, dur: '' };
    });
  }

  function openAlbum(i, push = true) {
    const a = state.list[i]; if (!a) return;
    state.current = i;
    const tracks = parseTracks(a.tracklist);
    const cond = c => CONDITIONS.find(x => x[0] === c)?.[1] || c || '—';
    $('#dlg-title').textContent = `${a.artist} — ${a.title}`;
    dBody.innerHTML = `<div class="album-detail">
      <div class="detail-visual"><div class="stage"><div class="disc spin-slow" data-label-color="${esc(isColored(a.vinyl_color) ? a.vinyl_color : 'var(--brand)')}"></div>${coverHtml(a)}</div></div>
      <div class="detail-info">
        <div class="artist">${esc(a.artist)}</div><h2>${esc(a.title)}</h2>
        <div class="detail-chips">${[a.year, a.format, a.style].filter(Boolean).map(x => `<span class="chip accent">${esc(x)}</span>`).join('')}
          ${isColored(a.vinyl_color) ? `<span class="chip"><span class="color-swatch" data-color="${esc(a.vinyl_color)}"></span>Vinyle coloré</span>` : ''}
          ${WISHLIST ? '<span class="chip">Wishlist</span>' : ''}</div>
        ${WISHLIST ? '' : `<div class="listen-bar"><button class="btn btn-primary btn-sm" type="button" data-act="listen">${icon('headphones')} J’écoute</button>
          <span class="muted" id="listen-info">${listenText(a)}</span></div>`}
        <div class="facts">
          <div class="fact"><span class="label muted">Label</span><strong>${esc(a.label || '—')}</strong></div>
          <div class="fact"><span class="label muted">Référence</span><strong>${esc(a.catalog_id || '—')}</strong></div>
          <div class="fact"><span class="label muted">État vinyle</span><strong>${esc(cond(a.vinyl_condition))}</strong></div>
          <div class="fact"><span class="label muted">État pochette</span><strong>${esc(cond(a.sleeve_condition))}</strong></div>
          <div class="fact"><span class="label muted">Rangement</span><strong>${esc(where(a) || '—')}</strong></div>
          <div class="fact"><span class="label muted">Prix d’achat</span><strong>${a.purchase_price != null ? esc(money(a.purchase_price)) : '—'}</strong></div>
          ${WISHLIST ? '' : `<div class="fact wide"><div class="row"><div><span class="label muted">Cote Discogs</span>
            <span class="value-big">${a.value_estimate != null ? esc(money(a.value_estimate, a.value_currency)) : '—'}</span>
            <small>${a.value_updated_at ? `${a.value_low != null ? `Plus bas en vente : ${esc(money(a.value_low, a.value_currency))} · ` : ''}${a.value_for_sale != null ? `${a.value_for_sale} en vente · ` : ''}estimée ${ago(a.value_updated_at)}` : 'Pas encore estimée'}</small></div>
            ${isAdmin() ? `<button class="btn btn-sm" type="button" data-act="value">${icon('refresh')} Estimer</button>` : ''}</div></div>`}
        </div>
        <div class="detail-section"><h3>Pistes${tracks.filter(t => !t.heading).length ? ` · ${tracks.filter(t => !t.heading).length}` : ''}</h3>
          ${tracks.length ? `<ol class="tracklist">${tracks.map(t => t.heading ? `<li class="heading">${esc(t.heading)}</li>` : `<li><span class="pos">${esc(t.pos)}</span><span>${esc(t.title)}</span><span class="dur">${esc(t.dur)}</span></li>`).join('')}</ol>`
            : `<p class="muted">Aucune piste renseignée.</p>${isAdmin() ? `<button class="btn btn-sm mt" type="button" data-act="tracks">${icon('music')} Récupérer les pistes via Discogs</button>` : ''}`}
        </div>
        ${a.notes ? `<div class="detail-section"><h3>Notes</h3><p class="notes">${esc(a.notes)}</p></div>` : ''}
        <div class="detail-section"><h3>À propos</h3><div class="about" id="about"><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div><div class="skeleton skeleton-line"></div></div></div>
      </div></div>`;
    paint(dBody);
    loadAbout(a);
    requestAnimationFrame(() => requestAnimationFrame(() => $('.detail-visual .disc', dBody)?.classList.add('out')));
    dFoot.innerHTML = isAdmin() ? `<button class="btn btn-danger" type="button" data-act="delete">${icon('trash')} Supprimer</button><span class="spacer"></span>
        ${WISHLIST ? `<button class="btn btn-success" type="button" data-act="collect">${icon('bag')} Je l’ai acheté !</button>` : ''}
        <button class="btn btn-primary" type="button" data-act="edit">${icon('edit')} Modifier</button>`
      : `<span class="muted">Lecture seule</span>`;
    $('#dlg-prev').disabled = i <= 0; $('#dlg-next').disabled = i >= state.list.length - 1;
    if (!dialog.open) { dialog.showModal(); syncUrl(push); } else syncUrl();
    if (state.carousel) state.carousel.goTo(i);
  }

  function closeAlbum() { if (dialog.open) dialog.close(); }

  // --- Journal d'écoute, cote, à propos -------------------------------------------------
  function listenText(a) {
    return a.play_count ? `Écouté ${a.play_count} fois · dernière écoute ${ago(a.last_played)}` : 'Jamais écouté depuis Sillon';
  }
  async function listen() {
    const a = state.list[state.current], btn = $('[data-act="listen"]', dBody); btn.disabled = true;
    try {
      const r = await api(`/api/albums/${a.id}/plays`, { method: 'POST' });
      a.play_count = r.play_count; a.last_played = r.last_played;
      $('#listen-info').textContent = listenText(a);
      toast(`Bonne écoute : ${a.title} 🎶`);
      if (state.view !== '3d') { const card = lib.querySelector(`[data-i="${state.current}"]`); if (card) card.outerHTML = (state.view === 'list' ? rowHtml : cardHtml)(a, state.current); paint(lib); }
    } catch (e) { toast(e.message, e.status === 409 ? 'info' : 'err'); }
    btn.disabled = false;
  }
  async function refreshValue() {
    const a = state.list[state.current], btn = $('[data-act="value"]', dBody); btn.disabled = true;
    try {
      const r = await api(`/api/albums/${a.id}/value`, { method: 'POST' });
      toast(r.value_estimate != null ? `Cote : ${money(r.value_estimate, r.value_currency)}` : 'Aucune vente ni suggestion de prix sur Discogs.', r.value_estimate != null ? 'ok' : 'info');
      await reloadKeeping(a.id);
    } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
  }
  const aboutCache = new Map();
  async function loadAbout(a, refresh = false) {
    const box = () => $('#about', dBody);
    try {
      let data = !refresh && aboutCache.get(a.id);
      if (!data) { data = await api(`/api/albums/${a.id}/about${refresh ? '?refresh=1' : ''}`); aboutCache.set(a.id, data); }
      if (state.list[state.current]?.id !== a.id || !box()) return;           // l'utilisateur a changé d'album entre-temps
      if (data.notice) toast(data.notice, 'info');
      const item = (x, kind) => x ? `<article class="about-item${x.thumbnail ? '' : ' no-img'}">${x.thumbnail ? `<img src="${esc(x.thumbnail)}" alt="" loading="lazy">` : ''}
        <div><h4>${esc(kind)} · ${esc(x.title)}</h4>${x.description ? `<div class="desc">${esc(x.description)}</div>` : ''}<p class="extract">${esc(x.extract)}</p>
        <div class="src"><button type="button" data-act="more">Lire la suite</button>${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener noreferrer">${icon('external')} Source : ${esc(x.source)}</a>` : `<span>Source : ${esc(x.source)}</span>`}
        ${x.source.startsWith('Wiki') ? '<span>Texte sous licence CC BY-SA</span>' : ''}</div></div></article>` : '';
      const html = item(data.album, 'L’album') + item(data.artist, 'L’artiste');
      box().innerHTML = html || `<p class="muted">Aucune description trouvée sur Wikipédia${a.discogs_id ? ' ni Discogs' : ''}.</p>`;
      box().insertAdjacentHTML('beforeend', `<button class="btn btn-ghost btn-sm" type="button" data-act="about-refresh">${icon('refresh')} Actualiser</button>`);
    } catch (e) { if (box()) box().innerHTML = `<p class="muted">Description indisponible (${esc(e.message)}).</p>`; }
  }
  dialog.addEventListener('close', () => { syncUrl(); highlightCard(); });
  function highlightCard() { const el = lib.querySelector(`[data-i="${state.current}"]`); if (el && state.view !== '3d') el.focus({ preventScroll: false }); }

  function editAlbum() {
    const a = state.list[state.current];
    const opt = (v) => CONDITIONS.map(([k, l]) => `<option value="${k}"${k === v ? ' selected' : ''}>${l}</option>`).join('');
    const f = (name, label, val, attrs = '') => `<div class="field"><label for="e-${name}">${label}</label><input class="input" id="e-${name}" name="${name}" value="${esc(val ?? '')}" ${attrs}></div>`;
    dBody.innerHTML = `<form id="edit-form" class="form-grid" novalidate>
      ${f('artist', 'Artiste *', a.artist, 'required maxlength="200"')}${f('title', 'Titre *', a.title, 'required maxlength="300"')}
      ${f('year', 'Année', a.year, 'type="number" min="1890" max="2100"')}${f('style', 'Style', a.style, 'maxlength="120"')}
      ${f('label', 'Label', a.label, 'maxlength="200"')}${f('catalog_id', 'Référence', a.catalog_id, 'maxlength="100"')}
      ${f('format', 'Format', a.format, 'maxlength="50" list="formats"')}${f('barcode', 'Code-barres', a.barcode, 'inputmode="numeric" maxlength="20"')}
      <datalist id="formats"><option value="33T"><option value="45T"><option value="10"><option value="Double LP"><option value="Coffret"></datalist>
      <div class="field"><label for="e-vc">État vinyle</label><select class="select" id="e-vc" name="vinyl_condition">${opt(a.vinyl_condition)}</select></div>
      <div class="field"><label for="e-sc">État pochette</label><select class="select" id="e-sc" name="sleeve_condition">${opt(a.sleeve_condition)}</select></div>
      ${f('artist_sort', 'Nom de tri (optionnel)', a.artist_sort, 'maxlength="200" placeholder="Ex. Bowie, David"')}
      ${f('purchase_price', 'Prix d’achat (€)', a.purchase_price, 'inputmode="decimal" placeholder="Ex. 18,50"')}
      ${f('location', 'Meuble / étagère', a.location, 'maxlength="80" list="locations" placeholder="Ex. Kallax salon"')}
      ${f('location_slot', 'Case / position', a.location_slot, 'maxlength="40" placeholder="Ex. B3"')}
      <datalist id="locations">${[...new Set(state.all.map(x => x.location).filter(Boolean))].map(l => `<option value="${esc(l)}">`).join('')}</datalist>
      <div class="field"><label for="e-color">Couleur du vinyle</label><input class="input" type="color" id="e-color" name="vinyl_color" value="${esc(/^#[0-9a-f]{6}$/i.test(a.vinyl_color || '') ? a.vinyl_color : '#111111')}"></div>
      <div class="field"><label for="e-cover">Nouvelle pochette</label><input class="input" type="file" id="e-cover" name="cover_file" accept="image/*"></div>
      <div class="field"><label for="e-label">Nouveau macaron</label><input class="input" type="file" id="e-label" name="label_file" accept="image/*"></div>
      <div class="field full"><div class="row"><label for="e-tracks" class="label">Pistes</label><span class="spacer"></span>
        <button class="btn btn-sm" type="button" data-act="tracks">${icon('music')} Discogs</button></div>
        <textarea class="textarea" id="e-tracks" name="tracklist" rows="8">${esc(a.tracklist || '')}</textarea></div>
      <div class="field full"><label for="e-notes">Notes</label><textarea class="textarea" id="e-notes" name="notes" rows="3">${esc(a.notes || '')}</textarea></div>
    </form>`;
    dFoot.innerHTML = `<button class="btn btn-ghost" type="button" data-act="cancel">Annuler</button><button class="btn btn-primary" type="button" data-act="save">${icon('check')} Enregistrer</button>`;
    $('#e-artist').focus();
  }

  async function saveAlbum() {
    const form = $('#edit-form'), a = state.list[state.current];
    if (!form.artist.value.trim() || !form.title.value.trim()) return toast("L'artiste et le titre sont obligatoires.", 'err');
    const btn = $('[data-act="save"]', dFoot); btn.disabled = true;
    try {
      const fd = new FormData(form);
      if (!form.cover_file.files.length) fd.delete('cover_file');
      if (!form.label_file.files.length) fd.delete('label_file');
      await api(`/api/albums/${a.id}`, { method: 'PUT', form: fd });
      toast('Modifications enregistrées.');
      await reloadKeeping(a.id);
    } catch (e) { toast(e.message, 'err'); btn.disabled = false; }
  }

  async function reloadKeeping(id) {
    await load();
    const i = state.list.findIndex(x => x.id === id);
    if (i >= 0) openAlbum(i, false); else closeAlbum();
  }

  async function deleteAlbum() {
    const a = state.list[state.current];
    if (!(await S.confirmDialog(`« ${a.title} » de ${a.artist} sera supprimé définitivement.`, { title: 'Supprimer cet album ?', ok: 'Supprimer', danger: true }))) return;
    try { await api(`/api/albums/${a.id}`, { method: 'DELETE' }); toast('Album supprimé.'); closeAlbum(); await load(); }
    catch (e) { toast(e.message, 'err'); }
  }
  async function collectAlbum() {
    const a = state.list[state.current];
    try { await api(`/api/albums/${a.id}/collect`, { method: 'POST' }); toast('Bienvenue dans la collection !'); closeAlbum(); await load(); }
    catch (e) { toast(e.message, 'err'); }
  }

  // Sélecteur d'édition Discogs pour les pistes
  async function pickTracks() {
    const a = state.list[state.current];
    const editing = !!$('#edit-form');
    const artist = editing ? $('#e-artist').value : a.artist, title = editing ? $('#e-title').value : a.title;
    const picker = document.createElement('dialog');
    picker.className = 'modal';
    picker.innerHTML = `<div class="modal-head"><h2>Choisir l’édition</h2><button class="btn btn-icon btn-sm" type="button" aria-label="Fermer">${icon('x')}</button></div>
      <div class="modal-body"><p class="status info">Recherche sur Discogs…</p><div class="discogs-results"></div></div>`;
    document.body.append(picker);
    const close = () => { picker.close(); picker.remove(); };
    picker.querySelector('.modal-head button').onclick = close;
    picker.addEventListener('close', () => picker.remove());
    picker.showModal();
    try {
      const results = a.barcode ? await api(`/api/discogs/barcode/${encodeURIComponent(a.barcode)}`).catch(() => []) : [];
      const list = results.length ? results : await api(`/api/discogs/search?q=${encodeURIComponent(`${artist} ${title}`)}`);
      const box = picker.querySelector('.discogs-results'), status = picker.querySelector('.status');
      status.textContent = list.length ? `${list.length} édition(s) trouvée(s) — choisissez la vôtre :` : 'Aucune édition trouvée.';
      box.innerHTML = list.map(r => `<button class="result-item" type="button" data-id="${r.id}">${r.thumb ? `<img src="${esc(r.thumb)}" alt="">` : S.placeholderHtml({ title: r.title })}
        <span><span class="title">${esc(r.title)}</span><br><span class="sub">${esc([r.year, r.country, r.label, r.catno].filter(Boolean).join(' · '))}</span><br><span class="sub">${esc(r.format)}</span></span>${icon('right')}</button>`).join('');
      paint(box);
      box.onclick = async e => {
        const b = e.target.closest('[data-id]'); if (!b) return;
        status.textContent = 'Import des pistes…';
        try {
          const rel = await api(`/api/discogs/release/${b.dataset.id}`);
          if (!rel.tracklist) { status.textContent = 'Cette édition ne contient pas de liste de pistes.'; return; }
          if (editing) { $('#e-tracks').value = rel.tracklist; if (!$('#e-barcode').value && rel.barcode) $('#e-barcode').value = rel.barcode; toast('Pistes importées — pensez à enregistrer.', 'info'); close(); }
          else {
            await api(`/api/albums/${a.id}`, { method: 'PUT', json: { tracklist: rel.tracklist, discogs_id: rel.discogs_id, ...(a.barcode ? {} : { barcode: rel.barcode }) } });
            close(); toast(`${rel.tracklist.split('\n').length} pistes enregistrées.`); await reloadKeeping(a.id);
          }
        } catch (ex) { status.textContent = ex.message; }
      };
    } catch (e) { picker.querySelector('.status').textContent = e.message; }
  }

  // --- Événements -----------------------------------------------------------------------
  lib.addEventListener('click', e => { const el = e.target.closest('[data-i]'); if (el) openAlbum(Number(el.dataset.i)); });
  dFoot.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    ({ edit: editAlbum, delete: deleteAlbum, collect: collectAlbum, save: saveAlbum, cancel: () => openAlbum(state.current, false) })[act]?.();
  });
  dBody.addEventListener('click', e => {
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'tracks') pickTracks();
    if (act === 'listen') listen();
    if (act === 'value') refreshValue();
    if (act === 'more') { const it = e.target.closest('.about-item'); it.classList.toggle('open'); e.target.textContent = it.classList.contains('open') ? 'Réduire' : 'Lire la suite'; }
    if (act === 'about-refresh') { aboutCache.delete(state.list[state.current].id); loadAbout(state.list[state.current], true); }
  });
  $('#dlg-close').onclick = closeAlbum;
  $('#dlg-prev').onclick = () => !$('#edit-form') && openAlbum(state.current - 1, false);
  $('#dlg-next').onclick = () => !$('#edit-form') && openAlbum(state.current + 1, false);
  dialog.addEventListener('click', e => { if (e.target === dialog) closeAlbum(); });   // clic sur le fond

  let t;
  searchEl.addEventListener('input', () => { clearTimeout(t); t = setTimeout(() => { state.q = searchEl.value.trim(); state.current = -1; syncUrl(); render(); }, 140); });
  searchEl.addEventListener('keydown', e => { if (e.key === 'Escape') { searchEl.value = ''; state.q = ''; render(); syncUrl(); searchEl.blur(); } if (e.key === 'Enter' && state.list.length === 1) openAlbum(0); });
  sortEl.addEventListener('change', async () => { state.sort = sortEl.value; state.dir = state.sort === 'added' ? 'desc' : 'asc'; paintDir(); store.set('sort', state.sort); store.set('dir', state.dir); syncUrl(); await load(); });
  dirEl.addEventListener('click', async () => { state.dir = state.dir === 'asc' ? 'desc' : 'asc'; paintDir(); store.set('dir', state.dir); syncUrl(); await load(); });
  styleEl.addEventListener('change', () => { state.style = styleEl.value; syncUrl(); render(); });
  locEl.addEventListener('change', () => { state.loc = locEl.value; syncUrl(); render(); });
  $$('.segmented [data-view]').forEach(b => b.addEventListener('click', () => setView(b.dataset.view)));
  rail.addEventListener('click', e => {
    const l = e.target.closest('[data-letter]')?.dataset.letter; if (!l) return;
    $$('button', rail).forEach(b => b.classList.toggle('active', b.dataset.letter === l));
    if (state.view === '3d' && state.carousel) { const i = state.list.findIndex(a => groupOf(a) === l); if (i >= 0) state.carousel.goTo(i); }
    else document.getElementById('grp-' + l)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  });

  document.addEventListener('keydown', e => {
    const typing = /^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement?.tagName) || document.activeElement?.isContentEditable;
    if (dialog.open) {
      if (typing || $('#edit-form')) return;
      if (e.key === 'ArrowRight') { e.preventDefault(); openAlbum(Math.min(state.current + 1, state.list.length - 1), false); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); openAlbum(Math.max(state.current - 1, 0), false); }
      return;
    }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return;
    if (e.key === '/') { e.preventDefault(); searchEl.focus(); searchEl.select(); }
    else if (e.key === 'g') setView('grid'); else if (e.key === 'l') setView('list'); else if (e.key === 'p') setView('3d');
    else if (state.view === '3d' && state.carousel) {
      if (e.key === 'ArrowRight') { e.preventDefault(); state.carousel.next(); }
      if (e.key === 'ArrowLeft') { e.preventDefault(); state.carousel.prev(); }
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openAlbum(state.current); }
    }
  });
  window.addEventListener('popstate', () => {
    const id = Number(new URLSearchParams(location.search).get('album'));
    if (!id && dialog.open) dialog.close();
    else if (id) { const i = state.list.findIndex(a => a.id === id); if (i >= 0) openAlbum(i, false); }
  });

  // --- Démarrage ---------------------------------------------------------------------------
  (async () => {
    try {
      state.user = await S.me();
      await load();
      const id = Number(params.get('album'));
      if (id) { const i = state.list.findIndex(a => a.id === id); if (i >= 0) openAlbum(i, false); }
    } catch (e) { toast(e.message, 'err'); }
  })();
});
