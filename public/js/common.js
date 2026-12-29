/* Sillon — utilitaires partagés (navigation, API, toasts, dialogues, icônes) */
(function () {
  'use strict';
  const P = 'fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"';
  const ICONS = {
    home: '<path d="M3 11l9-8 9 8"/><path d="M5 10v10h14V10"/>',
    disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/><path d="M12 3a9 9 0 0 1 9 9"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1-1.1a5.5 5.5 0 0 0-7.8 7.8l1 1.1L12 21l7.8-7.5 1-1.1a5.5 5.5 0 0 0 0-7.8z"/>',
    chart: '<path d="M3 3v18h18"/><rect x="7" y="10" width="3" height="7"/><rect x="12" y="6" width="3" height="11"/><rect x="17" y="13" width="3" height="4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    user: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>',
    users: '<circle cx="9" cy="8" r="4"/><path d="M2 21a7 7 0 0 1 14 0"/><path d="M16 3.5a4 4 0 0 1 0 7.5M22 21a7 7 0 0 0-4-6.3"/>',
    logout: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="M16 17l5-5-5-5M21 12H9"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M21 21l-4.3-4.3"/>',
    grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
    list: '<path d="M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01"/>',
    cube: '<path d="M21 16V8l-9-5-9 5v8l9 5 9-5z"/><path d="M3.3 7L12 12l8.7-5M12 22V12"/>',
    left: '<path d="M15 18l-6-6 6-6"/>', right: '<path d="M9 18l6-6-6-6"/>',
    x: '<path d="M18 6L6 18M6 6l12 12"/>', check: '<path d="M20 6L9 17l-5-5"/>',
    edit: '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>',
    trash: '<path d="M3 6h18M8 6V4h8v2M19 6l-1 14H6L5 6"/>',
    bag: '<path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"/><path d="M3 6h18M16 10a4 4 0 0 1-8 0"/>',
    sortAsc: '<path d="M11 5h10M11 9h7M11 13h4M3 17l3 3 3-3M6 18V4"/>', sortDesc: '<path d="M11 5h4M11 9h7M11 13h10M3 7l3-3 3 3M6 6v14"/>',
    barcode: '<path d="M3 5v14M7 5v14M10 5v14M14 5v14M17 5v14M21 5v14"/>',
    camera: '<path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/>',
    download: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3"/>',
    upload: '<path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M17 8l-5-5-5 5M12 3v12"/>',
    image: '<rect x="3" y="3" width="18" height="18" rx="2"/><circle cx="8.5" cy="8.5" r="1.5"/><path d="M21 15l-5-5L5 21"/>',
    key: '<circle cx="7.5" cy="15.5" r="5.5"/><path d="M21 2l-9.6 9.6M15.5 7.5l3 3L22 7l-3-3"/>',
    alert: '<path d="M10.3 3.9L1.8 18a2 2 0 0 0 1.7 3h17a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0z"/><path d="M12 9v4M12 17h.01"/>',
    info: '<circle cx="12" cy="12" r="10"/><path d="M12 16v-4M12 8h.01"/>',
    music: '<path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>',
    expand: '<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>', play: '<path d="M5 3l14 9-14 9z"/>', pause: '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>',
    refresh: '<path d="M23 4v6h-6M1 20v-6h6"/><path d="M3.5 9a9 9 0 0 1 14.9-3.4L23 10M1 14l4.6 4.4A9 9 0 0 0 20.5 15"/>',
    database: '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.7-4 3-9 3s-9-1.3-9-3M3 5v14c0 1.7 4 3 9 3s9-1.3 9-3V5"/>',
    file: '<path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><path d="M14 2v6h6"/>',
    headphones: '<path d="M3 18v-6a9 9 0 0 1 18 0v6"/><path d="M21 19a2 2 0 0 1-2 2h-1a2 2 0 0 1-2-2v-3a2 2 0 0 1 2-2h3zM3 19a2 2 0 0 0 2 2h1a2 2 0 0 0 2-2v-3a2 2 0 0 0-2-2H3z"/>',
    shelf: '<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M3 12h18M12 3v18"/>',
    tag: '<path d="M20.6 13.4l-7.2 7.2a2 2 0 0 1-2.8 0L2 12V2h10l8.6 8.6a2 2 0 0 1 0 2.8z"/><circle cx="7" cy="7" r="1.5"/>',
    printer: '<path d="M6 9V2h12v7"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/>',
    shuffle: '<path d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"/>',
    book: '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20V2H6.5A2.5 2.5 0 0 0 4 4.5v15z"/><path d="M6.5 17A2.5 2.5 0 0 0 4 19.5 2.5 2.5 0 0 0 6.5 22H20v-5"/>',
    external: '<path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/>',
    palette: '<circle cx="13.5" cy="6.5" r="1.5"/><circle cx="17.5" cy="10.5" r="1.5"/><circle cx="8.5" cy="7.5" r="1.5"/><circle cx="6.5" cy="12.5" r="1.5"/><path d="M12 2a10 10 0 0 0 0 20c1.1 0 2-.9 2-2 0-.5-.2-1-.5-1.3-.3-.4-.5-.8-.5-1.3 0-1.1.9-2 2-2h2.4A5.6 5.6 0 0 0 22 9.8C22 5.5 17.5 2 12 2z"/>'
  };
  const icon = (name, cls = '') => `<svg viewBox="0 0 24 24" ${P} aria-hidden="true" class="${cls}">${ICONS[name] || ''}</svg>`;

  const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

  // --- API ------------------------------------------------------------------
  let mePromise = null, csrf = '';
  function me(force) {
    if (!mePromise || force) {
      mePromise = fetch('/api/me', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(async r => {
        if (r.status === 401) { location.href = '/login'; throw new Error('Connexion requise'); }
        const data = await r.json();
        csrf = data.csrfToken;
        document.body.classList.toggle('is-admin', data.role === 'admin');
        applyTheme(data.theme);
        return data;
      });
    }
    return mePromise;
  }
  async function api(url, { method = 'GET', json, form, signal } = {}) {
    if (method !== 'GET' && !csrf) await me();
    const headers = { Accept: 'application/json' };
    if (method !== 'GET') headers['X-CSRF-Token'] = csrf;
    let body;
    if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = JSON.stringify(json); }
    if (form) body = form;
    const res = await fetch(url, { method, headers, body, credentials: 'same-origin', signal });
    let data = null;
    try { data = await res.json(); } catch { /* corps vide */ }
    if (res.status === 401) { location.href = '/login'; throw new Error('Session expirée'); }
    if (res.status === 403 && data?.mustChangePassword) { location.href = '/account'; throw new Error(data.error); }
    if (!res.ok) { const e = new Error(data?.error || `Erreur ${res.status}`); e.status = res.status; throw e; }
    return data;
  }

  // --- Thème & formats ------------------------------------------------------------
  const THEMES = [
    { id: 'violet', label: 'Violet', brand: '#831a86', primary: '#abaafd' },
    { id: 'argent', label: 'Argent', brand: '#5b6372', primary: '#d4d8e0' },
    { id: 'or', label: 'Or', brand: '#a6731c', primary: '#f2c86b' },
    { id: 'ocean', label: 'Océan', brand: '#1f5fae', primary: '#7cc4ff' },
    { id: 'rubis', label: 'Rubis', brand: '#a3172e', primary: '#ff9a9a' },
    { id: 'emeraude', label: 'Émeraude', brand: '#157a55', primary: '#6fe3b4' }
  ];
  function applyTheme(t) {
    const id = THEMES.some(x => x.id === t) ? t : 'violet';
    document.documentElement.dataset.theme = id;
    try { localStorage.setItem('sillon.theme', id); } catch { /* ignore */ }
    document.dispatchEvent(new CustomEvent('sillon:theme', { detail: id }));
    return id;
  }
  const cssVar = name => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  const money = (v, cur = 'EUR') => v == null || v === '' ? '—' : new Intl.NumberFormat('fr-FR', { style: 'currency', currency: /^[A-Z]{3}$/.test(cur || '') ? cur : 'EUR', maximumFractionDigits: v >= 100 ? 0 : 2 }).format(v);
  const sqlDate = d => d ? new Date(String(d).replace(' ', 'T') + 'Z') : null;
  function ago(d) {
    const t = sqlDate(d); if (!t) return '';
    const days = Math.floor((Date.now() - t) / 86400000);
    if (days < 1) return 'aujourd’hui'; if (days < 2) return 'hier'; if (days < 31) return `il y a ${days} jours`;
    if (days < 365) return `il y a ${Math.round(days / 30)} mois`; const y = Math.round(days / 365); return `il y a ${y} an${y > 1 ? 's' : ''}`;
  }
  const where = a => [a.location, a.location_slot].filter(Boolean).join(' · ');

  // --- Toasts & dialogues -------------------------------------------------------
  function toast(message, type = 'ok', ms = 3200) {
    let box = $('.toasts');
    if (!box) { box = document.createElement('div'); box.className = 'toasts'; box.setAttribute('role', 'status'); box.setAttribute('aria-live', 'polite'); document.body.append(box); }
    const t = document.createElement('div');
    t.className = `toast ${type}`;
    t.innerHTML = icon(type === 'err' ? 'alert' : type === 'info' ? 'info' : 'check') + `<span>${esc(message)}</span>`;
    box.append(t);
    setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
  }
  function confirmDialog(message, { title = 'Confirmation', ok = 'Confirmer', danger = false, input = null } = {}) {
    return new Promise(resolve => {
      const d = document.createElement('dialog');
      d.className = 'modal';
      d.innerHTML = `<div class="modal-head"><h2>${esc(title)}</h2></div>
        <div class="modal-body"><p>${esc(message)}</p>${input ? `<input class="input mt" placeholder="${esc(input)}" aria-label="${esc(input)}" autocomplete="off">` : ''}</div>
        <div class="modal-foot"><button class="btn btn-ghost" value="cancel">Annuler</button><button class="btn ${danger ? 'btn-danger' : 'btn-primary'}" value="ok">${esc(ok)}</button></div>`;
      const field = d.querySelector('input');
      document.body.append(d);
      const close = v => { d.close(); d.remove(); resolve(v); };
      d.querySelector('[value=cancel]').onclick = () => close(false);
      d.querySelector('[value=ok]').onclick = () => close(input ? field.value : true);
      d.addEventListener('cancel', e => { e.preventDefault(); close(false); });
      d.showModal();
      (field || d.querySelector('[value=ok]')).focus();
    });
  }

  // --- Visuels ---------------------------------------------------------------------
  function hue(str) { let h = 0; for (const c of String(str)) h = (h * 31 + c.charCodeAt(0)) % 360; return h; }
  function placeholderHtml(album, cls = 'placeholder') {
    const h = hue((album.artist || '') + (album.title || ''));
    return `<div class="${cls}" data-h="${h}"><div>${esc(album.title || 'Sans titre')}<small>${esc(album.artist || '')}</small></div></div>`;
  }
  // Applique les couleurs des vignettes (pas de style inline à cause de la CSP)
  function paint(root = document) {
    $$('.placeholder[data-h]', root).forEach(el => {
      const h = Number(el.dataset.h);
      el.style.setProperty('--ph1', `hsl(${h} 45% 30%)`);
      el.style.setProperty('--ph2', `hsl(${(h + 50) % 360} 50% 16%)`);
      el.removeAttribute('data-h');
    });
    $$('[data-color]', root).forEach(el => { el.style.background = el.dataset.color; el.removeAttribute('data-color'); });
    $$('[data-label-color]', root).forEach(el => { el.style.setProperty('--label', el.dataset.labelColor); el.removeAttribute('data-label-color'); });
  }
  function coverHtml(album, cls = 'cover') {
    return album.cover_url
      ? `<img class="${cls}" src="${esc(album.cover_url)}" alt="" loading="lazy" decoding="async">`
      : placeholderHtml(album);
  }
  const isColored = c => c && !['#111111', '#000000', '#111', 'black'].includes(String(c).toLowerCase());

  // --- Barre de navigation -------------------------------------------------------------
  const NAV = [
    { href: '/', label: 'Accueil', icon: 'home', key: 'home' },
    { href: '/inventory', label: 'Collection', icon: 'disc', key: 'inventory' },
    { href: '/wishlist', label: 'Wishlist', icon: 'heart', key: 'wishlist' },
    { href: '/journal', label: 'Journal', icon: 'headphones', key: 'journal' },
    { href: '/stats', label: 'Stats', icon: 'chart', key: 'stats' }
  ];
  async function renderTopbar() {
    const bar = $('#topbar');
    if (!bar) return;
    const active = document.body.dataset.page;
    bar.className = 'topbar';
    bar.innerHTML = `<a class="brand" href="/" aria-label="Sillon, accueil"><span class="disc brand-disc" aria-hidden="true"></span><span>SILLON</span></a>
      <nav class="nav" aria-label="Navigation principale">${NAV.map(n => `<a href="${n.href}"${n.key === active ? ' aria-current="page"' : ''}>${icon(n.icon)}<span>${n.label}</span></a>`).join('')}</nav>
      <div class="user-menu"><button type="button" aria-haspopup="true" aria-expanded="false"><span class="name"></span><span class="avatar"></span></button>
        <div class="menu" role="menu">
          <div class="menu-head"><strong class="uname"></strong><div class="role-badge"></div></div>
          <a href="/account" role="menuitem">${icon('user')} Mon compte</a>
          <a href="/account#theme" role="menuitem">${icon('palette')} Thème</a>
          <a href="/settings" role="menuitem" data-admin>${icon('settings')} Paramètres</a>
          <button type="button" class="danger" data-logout role="menuitem">${icon('logout')} Déconnexion</button>
        </div></div>`;
    const btn = $('.user-menu > button', bar), menu = $('.menu', bar);
    btn.onclick = e => { e.stopPropagation(); const open = menu.classList.toggle('open'); btn.setAttribute('aria-expanded', open); };
    document.addEventListener('click', () => { menu.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); });
    document.addEventListener('keydown', e => { if (e.key === 'Escape') menu.classList.remove('open'); });
    $('[data-logout]', bar).onclick = logout;
    const u = await me();
    $('.name', bar).textContent = u.username;
    $('.uname', bar).textContent = u.username;
    $('.avatar', bar).textContent = u.username.slice(0, 1).toUpperCase();
    $('.role-badge', bar).textContent = u.role === 'admin' ? 'Administrateur' : 'Lecture seule';
  }
  async function logout() {
    try { await api('/logout', { method: 'POST' }); } catch { /* ignore */ }
    location.href = '/login';
  }

  // Débrancher l'ancien service worker (évite d'afficher des pages en cache après mise à jour)
  if ('serviceWorker' in navigator) navigator.serviceWorker.getRegistrations().then(rs => rs.forEach(r => r.unregister())).catch(() => {});

  window.Sillon = { api, me, toast, confirmDialog, esc, icon, $, $$, coverHtml, placeholderHtml, paint, isColored, renderTopbar, logout,
    THEMES, applyTheme, cssVar, money, sqlDate, ago, where };
  document.addEventListener('DOMContentLoaded', () => {
    if (document.body.dataset.page !== 'login') renderTopbar().catch(() => {});
    $$('[data-icon]').forEach(el => { el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)); el.removeAttribute('data-icon'); });
  });
})();
