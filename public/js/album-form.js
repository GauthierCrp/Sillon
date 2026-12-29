/* Sillon — ajout d'un album (code-barres, recherche Discogs, saisie manuelle) */
document.addEventListener('DOMContentLoaded', () => {
  'use strict';
  const S = window.Sillon, { api, esc, icon, $, $$, toast, paint } = S;
  const WISHLIST = location.pathname === '/add-wishlist';
  const back = WISHLIST ? '/wishlist' : '/inventory';
  document.body.dataset.page = WISHLIST ? 'wishlist' : 'inventory';
  $('#form-title').textContent = WISHLIST ? 'Ajouter à la wishlist' : 'Ajouter un vinyle';
  $('#back-link').href = $('#cancel-link').href = back;
  $('#submit-btn').lastChild.textContent = WISHLIST ? 'Ajouter à la wishlist' : 'Ajouter à la collection';

  const form = $('#album-form');
  const CONDITIONS = [['M', 'Mint (M)'], ['NM', 'Near Mint (NM)'], ['VG+', 'Very Good Plus (VG+)'], ['VG', 'Very Good (VG)'], ['G+', 'Good Plus (G+)'], ['G', 'Good (G)'], ['F', 'Fair (F)'], ['P', 'Poor (P)']];
  for (const id of ['vinyl_condition', 'sleeve_condition']) $('#' + id).innerHTML = CONDITIONS.map(([k, l]) => `<option value="${k}"${k === (WISHLIST ? 'NM' : 'VG+') ? ' selected' : ''}>${l}</option>`).join('');
  Promise.all([api('/api/albums?wishlist=false'), api('/api/albums?wishlist=true')]).then(([a, b]) => {
    const styles = [...new Set([...a, ...b].map(x => x.style).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fr'));
    $('#styles').innerHTML = styles.map(s => `<option value="${esc(s)}">`).join('');
    const locs = [...new Set([...a, ...b].map(x => x.location).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'fr', { numeric: true }));
    $('#locations').innerHTML = locs.map(s => `<option value="${esc(s)}">`).join('');
  }).catch(() => {});

  // --- Aperçus -----------------------------------------------------------------------
  const vinylPreview = $('#vinyl-preview');
  function paintVinyl() {
    const c = $('#vinyl_color').value;
    vinylPreview.style.background = `radial-gradient(circle, var(--brand) 0 17%, #0b0b0b 17.5% 19%, transparent 19.5%), repeating-radial-gradient(circle, rgba(255,255,255,.07) 0 1px, ${c} 1px 3px)`;
  }
  $('#vinyl_color').addEventListener('input', paintVinyl); paintVinyl();
  function preview(input, img) {
    input.addEventListener('change', () => {
      const f = input.files[0];
      if (!f) return;
      if (f.size > 15 * 1024 * 1024) { toast('Image trop lourde (15 Mo max).', 'err'); input.value = ''; return; }
      img.src = URL.createObjectURL(f); img.hidden = false;
      if (input.id === 'cover_file') $('#cover_remote_url').value = '';
    });
    const drop = input.closest('.cover-drop');
    ['dragenter', 'dragover'].forEach(ev => drop.addEventListener(ev, () => drop.classList.add('drag')));
    ['dragleave', 'drop'].forEach(ev => drop.addEventListener(ev, () => drop.classList.remove('drag')));
  }
  preview($('#cover_file'), $('#cover-preview'));
  preview($('#label_file'), $('#label-preview'));

  // --- Recherche Discogs ---------------------------------------------------------------
  let mode = 'barcode';
  const q = $('#lookup-q'), status = $('#lookup-status'), results = $('#lookup-results');
  $$('.lookup [data-mode]').forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.mode;
    $$('.lookup [data-mode]').forEach(x => x.setAttribute('aria-pressed', String(x === b)));
    q.value = ''; q.inputMode = mode === 'barcode' ? 'numeric' : 'text';
    q.placeholder = mode === 'barcode' ? 'EAN / UPC (douchette ou saisie)' : 'Ex. Rita Mitsouko No Comprendo';
    $('#scan-btn').hidden = mode !== 'barcode' || !('BarcodeDetector' in window);
    $('#lookup-hint').textContent = mode === 'barcode' ? 'Astuce : une douchette USB/Bluetooth fonctionne directement dans ce champ.' : 'Artiste et titre, éventuellement l’année ou le label.';
    q.focus();
  }));
  $('#scan-btn').hidden = !('BarcodeDetector' in window);

  function setStatus(text, cls = 'info') { status.className = `status ${cls}`; status.textContent = text; }
  async function search(value) {
    value = value.trim();
    if (!value) return;
    results.innerHTML = ''; setStatus('Recherche sur Discogs…');
    try {
      const code = value.replace(/[\s-]/g, '');
      const isCode = /^\d{8,14}$/.test(code);
      const list = isCode ? await api(`/api/discogs/barcode/${code}`) : await api(`/api/discogs/search?q=${encodeURIComponent(value)}`);
      if (isCode) $('#barcode').value = code;
      if (!list.length) return setStatus(isCode ? 'Code-barres inconnu sur Discogs. Essayez la recherche par artiste / titre.' : 'Aucun résultat.', 'err');
      setStatus(list.length === 1 ? '1 édition trouvée :' : `${list.length} éditions trouvées — choisissez la vôtre :`, 'ok');
      results.innerHTML = list.map(r => `<button class="result-item" type="button" data-id="${r.id}">
        ${r.thumb ? `<img src="${esc(r.thumb)}" alt="" loading="lazy">` : S.placeholderHtml({ title: r.title })}
        <span><span class="title">${esc(r.title)}</span><br><span class="sub">${esc([r.year, r.country, r.label, r.catno].filter(Boolean).join(' · '))}</span><br><span class="sub">${esc(r.format)}</span></span>${icon('right')}</button>`).join('');
      paint(results);
      if (list.length === 1) importRelease(list[0].id);
    } catch (e) {
      setStatus(e.message, 'err');
      if (/token/i.test(e.message)) results.innerHTML = `<a class="btn btn-sm" href="/settings">${icon('settings')} Configurer Discogs</a>`;
    }
  }
  async function importRelease(id) {
    setStatus('Import de l’édition…');
    try {
      const r = await api(`/api/discogs/release/${id}`);
      for (const k of ['artist', 'title', 'year', 'label', 'catalog_id', 'style', 'tracklist', 'barcode']) if (r[k]) form.elements[k].value = r[k];
      if ([...form.format.options].some(o => o.value === r.format)) form.format.value = r.format;
      $('#discogs_id').value = r.discogs_id;
      if (r.cover_url && !$('#cover_file').files.length) { $('#cover_remote_url').value = r.cover_url; $('#cover-preview').src = r.cover_url; $('#cover-preview').hidden = false; }
      if (r.notes_hint && !form.notes.value) form.notes.value = `Édition : ${r.notes_hint}${r.country ? ` (${r.country})` : ''}`;
      const n = r.tracklist ? r.tracklist.split('\n').filter(l => !l.startsWith('—')).length : 0;
      setStatus(`Importé : ${n} piste(s)${r.cover_url ? ', pochette' : ''}. Vérifiez l’état puis validez.`, 'ok');
      $$('.result-item', results).forEach(b => b.classList.toggle('selected', b.dataset.id === String(id)));
      form.vinyl_condition.focus();
    } catch (e) { setStatus(e.message, 'err'); }
  }
  $('#lookup-form').addEventListener('submit', e => { e.preventDefault(); search(q.value); });
  results.addEventListener('click', e => { const b = e.target.closest('[data-id]'); if (b) importRelease(b.dataset.id); });

  // --- Scan caméra (BarcodeDetector : Chrome/Edge Android, Safari iOS 17+ partiel) ---------------
  const scanner = $('#scanner'), video = $('#scanner-video');
  let stream = null, scanTimer = 0;
  async function startScan() {
    try {
      const detector = new BarcodeDetector({ formats: ['ean_13', 'ean_8', 'upc_a', 'upc_e'] });
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      video.srcObject = stream; await video.play(); scanner.showModal();
      const tick = async () => {
        if (!stream) return;
        try { const [code] = await detector.detect(video); if (code) { stopScan(); if (navigator.vibrate) navigator.vibrate(80); q.value = code.rawValue; search(code.rawValue); return; } } catch { /* image pas prête */ }
        scanTimer = setTimeout(tick, 200);
      };
      tick();
    } catch (e) { stopScan(); toast(location.protocol !== 'https:' && location.hostname !== 'localhost' ? 'La caméra exige HTTPS.' : 'Caméra indisponible : ' + e.message, 'err'); }
  }
  function stopScan() { clearTimeout(scanTimer); stream?.getTracks().forEach(t => t.stop()); stream = null; if (scanner.open) scanner.close(); }
  $('#scan-btn').addEventListener('click', startScan);
  $('#scanner-close').addEventListener('click', stopScan);
  scanner.addEventListener('close', stopScan);

  // --- Enregistrement -----------------------------------------------------------------
  let again = false;
  $$('#album-form [type=submit]').forEach(b => b.addEventListener('click', () => { again = !!b.dataset.again; }));
  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (!form.artist.value.trim() || !form.title.value.trim()) { toast("L'artiste et le titre sont obligatoires.", 'err'); (form.artist.value.trim() ? form.title : form.artist).focus(); return; }
    const fd = new FormData(form);
    if (!$('#cover_file').files.length) fd.delete('cover_file');
    if (!$('#label_file').files.length) fd.delete('label_file');
    fd.set('is_wishlist', WISHLIST ? '1' : '0');
    const buttons = $$('#album-form [type=submit]'); buttons.forEach(b => { b.disabled = true; });
    try {
      const r = await api('/api/albums', { method: 'POST', form: fd });
      if (again) {
        toast(`« ${form.title.value} » ajouté. Au suivant !`);
        const keepLoc = form.location.value;                       // on range souvent plusieurs disques au même endroit
        form.reset(); paintVinyl(); form.location.value = keepLoc; results.innerHTML = ''; setStatus('');
        $$('#cover-preview, #label-preview').forEach(i => { i.hidden = true; i.removeAttribute('src'); });
        q.value = ''; q.focus(); window.scrollTo({ top: 0, behavior: 'smooth' });
      } else location.href = `${back}?album=${r.id}`;
    } catch (ex) { toast(ex.message, 'err'); }
    finally { buttons.forEach(b => { b.disabled = false; }); }
  });
  q.focus();
});
