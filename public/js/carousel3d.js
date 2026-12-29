/* Sillon — Platine 3D (Three.js / WebGL)
 * Coverflow de pochettes avec reflets au sol, vinyle qui sort de sa pochette et tourne à 33⅓ tr/min,
 * éclairage studio, poussières en suspension, parallaxe à la souris. */
import * as THREE from '/vendor/three/three.module.js';

const SLEEVE = 2, HALF = SLEEVE / 2, VISIBLE = 7, RPM33 = (33.333 / 60) * Math.PI * 2;
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const isColored = c => c && /^#[0-9a-f]{6}$/i.test(c) && !['#111111', '#000000'].includes(c.toLowerCase());
const ICON = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;

export function createCarousel(container, { albums, index = 0, onIndex = () => {}, onOpen = () => {} }) {
  const probe = document.createElement('canvas');
  if (!(probe.getContext('webgl2') || probe.getContext('webgl'))) throw new Error('WebGL indisponible');
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const css = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
  const themeBrand = css('--brand') || '#b03ab5', themePrimary = css('--primary') || '#abaafd', themeRgb = css('--primary-rgb') || '171, 170, 253';

  // --- Interface (HUD) --------------------------------------------------------------
  container.innerHTML = `
    <div class="hud-top"><span class="stage-hint">Glisser · molette · ← → · Entrée pour ouvrir</span>
      <div class="row"><button class="btn btn-icon btn-sm" type="button" data-a="spin" aria-label="Pause / lecture du disque">${ICON('<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>')}</button>
      <button class="btn btn-icon btn-sm" type="button" data-a="full" aria-label="Plein écran">${ICON('<path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/>')}</button></div></div>
    <div class="hud"><div class="hud-info" aria-live="polite"></div>
      <div class="hud-controls">
        <button class="btn btn-icon" type="button" data-a="prev" aria-label="Album précédent">${ICON('<path d="M15 18l-6-6 6-6"/>')}</button>
        <button class="btn btn-primary" type="button" data-a="open">Détails</button>
        <button class="btn btn-icon" type="button" data-a="next" aria-label="Album suivant">${ICON('<path d="M9 18l6-6-6-6"/>')}</button></div></div>
    <div class="scrubber"><input type="range" min="0" value="0" step="1" aria-label="Parcourir la collection"></div>`;
  const info = container.querySelector('.hud-info'), scrub = container.querySelector('.scrubber input');

  // --- Rendu -------------------------------------------------------------------------
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.prepend(renderer.domElement);
  const maxAniso = renderer.capabilities.getMaxAnisotropy();

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0x0e0a14, 7.5, 17);
  const camera = new THREE.PerspectiveCamera(36, 1, 0.1, 60);
  const lookAt = new THREE.Vector3(0.35, 0.82, 0);

  // Lumières : clé (spot avec ombres), ambiance, contre-jours violet & lavande
  scene.add(new THREE.HemisphereLight(0xc1c4ef, 0x1a0b1f, 1.1));
  const key = new THREE.SpotLight(0xfff4e8, 90, 0, 0.5, 0.65, 2);
  key.position.set(0.6, 6.5, 5.2); key.target.position.set(0, 0.9, 0);
  key.castShadow = true; key.shadow.mapSize.set(1024, 1024); key.shadow.bias = -0.0004; key.shadow.radius = 4;
  scene.add(key, key.target);
  const rimA = new THREE.PointLight(new THREE.Color(themeBrand), 30, 0, 2); rimA.position.set(-3.6, 2.6, -1.6);
  const rimB = new THREE.PointLight(new THREE.Color(themePrimary), 24, 0, 2); rimB.position.set(3.6, 2.4, -1.4);
  scene.add(rimA, rimB);

  // Sol miroir (les reflets sont des copies miroir atténuées sous un sol semi-transparent)
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.MeshStandardMaterial({ color: 0x0d0a12, roughness: 0.35, metalness: 0.2, transparent: true, opacity: 0.78 }));
  floor.rotation.x = -Math.PI / 2;
  const shadowCatcher = new THREE.Mesh(new THREE.PlaneGeometry(60, 60), new THREE.ShadowMaterial({ opacity: 0.5 }));
  shadowCatcher.rotation.x = -Math.PI / 2; shadowCatcher.position.y = 0.002; shadowCatcher.receiveShadow = true;
  const glow = new THREE.Mesh(new THREE.PlaneGeometry(9, 5), new THREE.MeshBasicMaterial({ map: radialTexture(`rgba(${themeRgb},0.55)`), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  glow.rotation.x = -Math.PI / 2; glow.position.set(0, 0.004, 0.4);
  scene.add(floor, shadowCatcher, glow);

  // Poussières en suspension dans le faisceau
  const DUST = reduceMotion ? 0 : 450;
  const dustGeo = new THREE.BufferGeometry();
  const dustPos = new Float32Array(DUST * 3), dustSpeed = new Float32Array(DUST);
  for (let i = 0; i < DUST; i++) { dustPos.set([(Math.random() - 0.5) * 12, Math.random() * 5, (Math.random() - 0.5) * 6 - 0.5], i * 3); dustSpeed[i] = 0.03 + Math.random() * 0.08; }
  dustGeo.setAttribute('position', new THREE.BufferAttribute(dustPos, 3));
  const dust = new THREE.Points(dustGeo, new THREE.PointsMaterial({ size: 0.035, map: radialTexture('rgba(230,225,255,1)'), color: 0xd8d4ff, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending, sizeAttenuation: true }));
  scene.add(dust);

  // --- Géométries & matériaux partagés --------------------------------------------------
  const sleeveGeo = new THREE.BoxGeometry(SLEEVE, SLEEVE, 0.045);
  const planeGeo = new THREE.PlaneGeometry(SLEEVE, SLEEVE);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x141016, roughness: 0.8 });
  const reflAlpha = gradientTexture();
  const loader = new THREE.TextureLoader();
  const texCache = new Map();

  function prepTex(t) { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = maxAniso; t.generateMipmaps = true; return t; }
  function coverTexture(album) {
    const k = album.cover_url ? 'u:' + album.cover_url : 'p:' + album.id;
    if (texCache.has(k)) { const v = texCache.get(k); texCache.delete(k); texCache.set(k, v); return v; }   // LRU
    const tex = prepTex(placeholderTexture(album));             // affichée pendant le chargement
    tex.userData.key = k;
    texCache.set(k, tex);
    if (album.cover_url) {
      loader.load(album.cover_url, real => {
        if (texCache.get(k) !== tex) { real.dispose(); return; }
        prepTex(real); real.userData.key = k; texCache.set(k, real);
        for (const o of pool.values()) if (o.tex === tex) { o.tex = real; o.front.map = real; o.back.map = real; o.reflMat.map = real; o.front.needsUpdate = o.back.needsUpdate = o.reflMat.needsUpdate = true; }
        if (labelMat.map === tex) { labelMat.map = real; disc.labelTex = real; labelMat.needsUpdate = true; }
        tex.dispose();
      }, undefined, () => {});
    }
    if (texCache.size > 80) { const [oldK, oldT] = texCache.entries().next().value; if (!inUse(oldT)) { oldT.dispose(); texCache.delete(oldK); } }
    return tex;
  }
  const inUse = t => [...pool.values()].some(o => o.tex === t) || disc.labelTex === t;

  // --- Disque vinyle --------------------------------------------------------------------
  const disc = new THREE.Group();          // translation (sortie de pochette)
  const spinner = new THREE.Group();       // rotation 33⅓
  disc.add(spinner);
  const vinylMat = new THREE.MeshPhysicalMaterial({ roughness: 0.32, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.18 });
  const vinylEdge = new THREE.MeshStandardMaterial({ color: 0x0a0a0a, roughness: 0.5 });
  const vinyl = new THREE.Mesh(new THREE.CylinderGeometry(0.94, 0.94, 0.014, 128, 1), [vinylEdge, vinylMat, vinylMat]);
  vinyl.rotation.x = Math.PI / 2; vinyl.castShadow = true;
  const labelMat = new THREE.MeshStandardMaterial({ roughness: 0.6 });
  const labelFront = new THREE.Mesh(new THREE.CircleGeometry(0.33, 96), labelMat); labelFront.position.z = 0.0075;
  const labelBack = labelFront.clone(); labelBack.rotation.y = Math.PI; labelBack.position.z = -0.0075;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.022, 24), new THREE.MeshBasicMaterial({ color: 0x050505 })); hole.position.z = 0.008;
  spinner.add(vinyl, labelFront, labelBack, hole);
  const sheen = new THREE.Mesh(new THREE.CircleGeometry(0.94, 96), new THREE.MeshBasicMaterial({ map: sheenTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0.55 }));
  sheen.position.z = 0.0085;                 // reflet fixe : ne tourne pas avec le disque
  disc.add(sheen);
  disc.userData = { album: -1, slide: 0, slideTarget: 0, spin: 0, spinSpeed: 0 };
  let spinning = !reduceMotion;

  function dressDisc(album) {
    const old = vinylMat.map; vinylMat.map = prepTex(grooveTexture(album.vinyl_color)); old?.dispose();
    const colored = isColored(album.vinyl_color);
    vinylMat.transparent = colored; vinylMat.opacity = colored ? 0.9 : 1;
    vinylMat.sheen = colored ? 0.6 : 0; vinylMat.sheenColor = new THREE.Color(colored ? album.vinyl_color : 0x000000);
    vinylMat.needsUpdate = true;
    const lt = album.label_url ? prepTex(loader.load(album.label_url)) : coverTexture(album);
    if (disc.labelTex && disc.labelOwned) disc.labelTex.dispose();
    disc.labelTex = lt; disc.labelOwned = !!album.label_url;
    labelMat.map = lt; labelMat.needsUpdate = true;
  }

  // --- Pochettes (pool virtualisé) -------------------------------------------------------
  const pool = new Map();
  function makeSleeve(i) {
    const album = list[i], tex = coverTexture(album);
    const group = new THREE.Group();
    const front = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.55, metalness: 0.02 });
    const back = new THREE.MeshStandardMaterial({ map: tex, color: 0x3a3540, roughness: 0.7 });
    const sleeve = new THREE.Mesh(sleeveGeo, [edgeMat, edgeMat, edgeMat, edgeMat, front, back]);
    sleeve.position.y = HALF; sleeve.castShadow = true; sleeve.userData.index = i;
    const reflMat = new THREE.MeshBasicMaterial({ map: tex, alphaMap: reflAlpha, transparent: true, opacity: 0.28, depthWrite: false });
    const refl = new THREE.Mesh(planeGeo, reflMat);
    refl.position.set(0, -HALF, 0.0225); refl.scale.y = -1;
    group.add(sleeve, refl);
    scene.add(group);
    return { group, sleeve, front, back, reflMat, tex, i };
  }
  function freeSleeve(o) {
    if (disc.parent === o.group) o.group.remove(disc);
    scene.remove(o.group); o.front.dispose(); o.back.dispose(); o.reflMat.dispose();
  }

  // --- État & disposition coverflow --------------------------------------------------------
  let list = albums.slice(), pos = clamp(index), target = pos, current = Math.round(pos);
  let settledAt = performance.now(), pointer = { x: 0, y: 0 }, raf = 0, last = performance.now(), visible = true;
  function clamp(i) { return Math.max(0, Math.min(list.length - 1, i)); }

  function layout(d) {
    const ad = Math.abs(d), s = Math.sign(d), t = Math.min(ad, 1);
    return {
      x: (ad <= 1 ? d * 2.45 : s * (2.45 + (ad - 1) * 0.6)) + (d > 0 ? disc.userData.slide * 0.9 * t : 0),   // on écarte la droite quand le disque sort
      z: 0.6 * (1 - t) - t * 0.9 - Math.max(ad - 1, 0) * 0.12,
      ry: -s * t * 1.05
    };
  }

  function updateHud() {
    const a = list[current]; if (!a) return;
    info.innerHTML = `<div class="fade"><div class="artist">${esc(a.artist)}</div><h2>${esc(a.title)}</h2>
      <div class="meta">${esc([a.year, a.label, a.format].filter(Boolean).join(' · '))} — ${current + 1} / ${list.length}</div></div>`;
    scrub.max = String(Math.max(0, list.length - 1)); scrub.value = String(current);
  }

  function frame(now) {
    raf = requestAnimationFrame(frame);
    if (!visible || !list.length) return;
    const dt = Math.min((now - last) / 1000, 0.05); last = now;
    pos += (target - pos) * (1 - Math.exp(-dt * 7.5));
    if (Math.abs(target - pos) < 0.0005) pos = target;
    const idx = Math.round(pos);
    if (idx !== current) { current = clamp(idx); onIndex(current); updateHud(); settledAt = now; }
    if (Math.abs(target - pos) > 0.02) settledAt = now;

    // pool visible
    const lo = Math.max(0, current - VISIBLE), hi = Math.min(list.length - 1, current + VISIBLE);
    for (const [i, o] of pool) if (i < lo || i > hi) { freeSleeve(o); pool.delete(i); }
    for (let i = lo; i <= hi; i++) {
      if (!pool.has(i)) pool.set(i, makeSleeve(i));
      const o = pool.get(i), L = layout(i - pos);
      o.group.position.set(L.x, 0, L.z);
      const center = i === current;
      const tiltY = center ? pointer.x * 0.16 : 0, tiltX = center ? -pointer.y * 0.05 : 0;
      o.group.rotation.y += ((L.ry + tiltY) - o.group.rotation.y) * Math.min(1, dt * 10);
      o.sleeve.rotation.x += (tiltX - o.sleeve.rotation.x) * Math.min(1, dt * 6);
      o.group.renderOrder = -Math.abs(i - pos);
    }

    // disque : rentre, change d'album, ressort une fois la sélection stabilisée
    const u = disc.userData, host = pool.get(current);
    if (u.album !== current) {
      u.slideTarget = 0;
      if (u.slide < 0.03 && host) { host.group.add(disc); dressDisc(list[current]); u.album = current; u.spin = 0; }
    } else u.slideTarget = now - settledAt > 380 ? 1.08 : 0;
    u.slide += (u.slideTarget - u.slide) * (1 - Math.exp(-dt * (u.slideTarget > u.slide ? 3.2 : 12)));
    disc.position.set(u.slide, HALF, -0.004);
    disc.rotation.z = -u.slide * 0.12;
    disc.visible = u.slide > 0.01 && !!host;
    const wanted = spinning && u.slide > 0.9 ? RPM33 : 0;
    u.spinSpeed += (wanted - u.spinSpeed) * Math.min(1, dt * 1.5);
    spinner.rotation.z -= u.spinSpeed * dt;

    // caméra : légère parallaxe
    camera.position.x += (0.35 + pointer.x * 0.35 - camera.position.x) * Math.min(1, dt * 3);
    camera.position.y += (1.45 + pointer.y * 0.15 - camera.position.y) * Math.min(1, dt * 3);
    camera.lookAt(lookAt);

    if (DUST) {
      const p = dustGeo.attributes.position;
      for (let i = 0; i < DUST; i++) { let y = p.getY(i) + dustSpeed[i] * dt; if (y > 5) y = 0; p.setY(i, y); p.setX(i, p.getX(i) + Math.sin(now / 1800 + i) * 0.0008); }
      p.needsUpdate = true;
    }
    glow.material.opacity = 0.85 + Math.sin(now / 900) * 0.08;
    renderer.render(scene, camera);
  }

  function resize() {
    const w = container.clientWidth, h = container.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.fov = w / h < 1 ? 50 : 34;                 // mobile portrait : on recule
    camera.position.z = w / h < 1 ? 9.2 : 7.4;
    camera.updateProjectionMatrix();
  }

  // --- Interactions -----------------------------------------------------------------------
  const canvas = renderer.domElement, ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  let drag = null;
  function pick(e) {
    const r = canvas.getBoundingClientRect();
    ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    const hit = ray.intersectObjects([...pool.values()].map(o => o.sleeve).concat(vinyl), false)[0];
    if (!hit) return -1;
    return hit.object === vinyl ? current : hit.object.userData.index;
  }
  const onDown = e => { drag = { x: e.clientX, start: target, moved: false, t: performance.now(), lastX: e.clientX, v: 0 }; canvas.setPointerCapture(e.pointerId); };
  const onMove = e => {
    const r = container.getBoundingClientRect();
    pointer.x = ((e.clientX - r.left) / r.width - 0.5) * 2; pointer.y = ((e.clientY - r.top) / r.height - 0.5) * 2;
    if (!drag) return;
    const dx = e.clientX - drag.x;
    if (Math.abs(dx) > 6) drag.moved = true;
    const now = performance.now(); drag.v = (e.clientX - drag.lastX) / Math.max(1, now - drag.t); drag.t = now; drag.lastX = e.clientX;
    if (drag.moved) target = Math.max(-0.4, Math.min(list.length - 0.6, drag.start - dx / 140));
  };
  const onUp = e => {
    if (!drag) return;
    if (!drag.moved) { const i = pick(e); if (i === current) onOpen(current); else if (i >= 0) goTo(i); }
    else target = clamp(Math.round(target - drag.v * 6));          // inertie
    drag = null;
  };
  let wheelAcc = 0, wheelT = 0;
  const onWheel = e => {
    e.preventDefault();
    const now = performance.now(); if (now - wheelT > 250) wheelAcc = 0; wheelT = now;
    wheelAcc += Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    if (Math.abs(wheelAcc) >= 60) { const step = Math.sign(wheelAcc) * Math.max(1, Math.floor(Math.abs(wheelAcc) / 60)); wheelAcc = 0; goTo(Math.round(target) + step); }
  };
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', () => { drag = null; target = clamp(Math.round(target)); });
  canvas.addEventListener('pointerleave', () => { if (!drag) pointer = { x: 0, y: 0 }; });
  canvas.addEventListener('wheel', onWheel, { passive: false });
  scrub.addEventListener('input', () => goTo(Number(scrub.value)));
  container.addEventListener('click', e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'prev') goTo(Math.round(target) - 1);
    if (a === 'next') goTo(Math.round(target) + 1);
    if (a === 'open') onOpen(current);
    if (a === 'spin') { spinning = !spinning; e.target.closest('button').innerHTML = ICON(spinning ? '<path d="M6 4h4v16H6zM14 4h4v16h-4z"/>' : '<path d="M5 3l14 9-14 9z"/>'); }
    if (a === 'full') document.fullscreenElement ? document.exitFullscreen() : container.requestFullscreen?.().catch(() => {});
  });
  const ro = new ResizeObserver(resize); ro.observe(container);
  const io = new IntersectionObserver(([en]) => { visible = en.isIntersecting; last = performance.now(); }); io.observe(container);
  const onVis = () => { visible = !document.hidden; last = performance.now(); };
  document.addEventListener('visibilitychange', onVis);

  resize(); updateHud(); onIndex(current);
  camera.position.set(0, 1.45, camera.position.z || 7.4);
  raf = requestAnimationFrame(frame);

  function goTo(i) { target = clamp(i); }
  return {
    goTo, next: () => goTo(Math.round(target) + 1), prev: () => goTo(Math.round(target) - 1),
    setAlbums(next, i = 0) {
      for (const o of pool.values()) freeSleeve(o); pool.clear();
      list = next.slice(); pos = target = clamp(i); current = Math.round(pos); disc.userData.album = -1; disc.userData.slide = 0;
      updateHud();
    },
    destroy() {
      cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); document.removeEventListener('visibilitychange', onVis);
      for (const o of pool.values()) freeSleeve(o); pool.clear();
      for (const t of texCache.values()) t.dispose(); texCache.clear();
      scene.traverse(o => { o.geometry?.dispose(); [].concat(o.material || []).forEach(m => { m.map?.dispose(); m.alphaMap?.dispose(); m.dispose(); }); });
      sleeveGeo.dispose(); planeGeo.dispose(); renderer.dispose(); renderer.forceContextLoss?.();
      container.innerHTML = '';
    }
  };
}

// --- Textures procédurales -------------------------------------------------------------------
function canvas2d(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; }

function grooveTexture(color) {
  const S = 1024, [c, g] = canvas2d(S), cx = S / 2, R = S / 2;
  const colored = isColored(color), base = colored ? color : '#0b0b0c';
  g.fillStyle = base; g.beginPath(); g.arc(cx, cx, R, 0, Math.PI * 2); g.fill();
  // sillons
  for (let r = R * 0.36; r < R * 0.985; r += 1.6) {
    g.strokeStyle = colored ? `rgba(0,0,0,${0.05 + Math.random() * 0.07})` : `rgba(255,255,255,${0.025 + Math.random() * 0.035})`;
    g.lineWidth = 0.8; g.beginPath(); g.arc(cx, cx, r, 0, Math.PI * 2); g.stroke();
  }
  // espaces entre les morceaux
  for (const f of [0.47, 0.58, 0.69, 0.8, 0.9]) {
    g.strokeStyle = colored ? 'rgba(0,0,0,.22)' : 'rgba(0,0,0,.65)'; g.lineWidth = 3.5; g.beginPath(); g.arc(cx, cx, R * f, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = 'rgba(255,255,255,.06)'; g.lineWidth = 1; g.beginPath(); g.arc(cx, cx, R * f + 2.5, 0, Math.PI * 2); g.stroke();
  }
  // zone lisse (dead wax) et bord
  g.fillStyle = colored ? shade(color, -0.12) : '#060606'; g.beginPath(); g.arc(cx, cx, R * 0.36, 0, Math.PI * 2); g.fill();
  g.strokeStyle = 'rgba(255,255,255,.12)'; g.lineWidth = 6; g.beginPath(); g.arc(cx, cx, R * 0.992, 0, Math.PI * 2); g.stroke();
  if (colored) {                               // marbrure légère pour les éditions colorées
    for (let i = 0; i < 18; i++) {
      const gr = g.createRadialGradient(Math.random() * S, Math.random() * S, 0, Math.random() * S, Math.random() * S, S * 0.25);
      gr.addColorStop(0, 'rgba(255,255,255,.07)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, S, S);
    }
  }
  return new THREE.CanvasTexture(c);
}
function sheenTexture() {
  const S = 512, [c, g] = canvas2d(S);
  const cg = g.createConicGradient ? g.createConicGradient(-Math.PI / 3, S / 2, S / 2) : null;
  if (cg) {
    for (const [o, a] of [[0, 0], [0.06, 0.55], [0.12, 0], [0.5, 0], [0.56, 0.4], [0.62, 0], [1, 0]]) cg.addColorStop(o, `rgba(255,255,255,${a})`);
    g.fillStyle = cg; g.beginPath(); g.arc(S / 2, S / 2, S / 2, 0, Math.PI * 2); g.fill();
  }
  g.globalCompositeOperation = 'destination-out';
  g.beginPath(); g.arc(S / 2, S / 2, S * 0.18, 0, Math.PI * 2); g.fill();      // pas de reflet sur l'étiquette
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function radialTexture(color) {
  const S = 256, [c, g] = canvas2d(S), gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, color); gr.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function gradientTexture() {
  const [c, g] = canvas2d(4, 256), gr = g.createLinearGradient(0, 0, 0, 256);
  gr.addColorStop(0, '#000'); gr.addColorStop(0.55, '#000'); gr.addColorStop(1, '#fff');
  g.fillStyle = gr; g.fillRect(0, 0, 4, 256);
  return new THREE.CanvasTexture(c);
}
function placeholderTexture(album) {
  const S = 512, [c, g] = canvas2d(S);
  let h = 0; for (const ch of (album.artist || '') + (album.title || '')) h = (h * 31 + ch.charCodeAt(0)) % 360;
  const gr = g.createLinearGradient(0, 0, S, S); gr.addColorStop(0, `hsl(${h},45%,32%)`); gr.addColorStop(1, `hsl(${(h + 50) % 360},50%,14%)`);
  g.fillStyle = gr; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,255,255,.08)';
  for (let r = 30; r < S; r += 26) { g.beginPath(); g.arc(S * 0.8, S * 0.85, r, 0, Math.PI * 2); g.stroke(); }
  g.fillStyle = 'rgba(255,255,255,.92)'; g.textAlign = 'left';
  g.font = '800 46px Nunito, system-ui, sans-serif'; wrap(g, album.title || 'Sans titre', 40, 90, S - 80, 52, 4);
  g.fillStyle = 'rgba(255,255,255,.65)'; g.font = '600 30px Nunito, system-ui, sans-serif'; wrap(g, album.artist || '', 40, S - 60, S - 80, 34, 1);
  return new THREE.CanvasTexture(c);
}
function wrap(g, text, x, y, max, lh, lines) {
  const words = String(text).split(/\s+/); let line = '', n = 0;
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (g.measureText(test).width > max && line) { g.fillText(line, x, y); y += lh; line = w; if (++n >= lines - 1) break; } else line = test;
  }
  if (line && n < lines) g.fillText(line, x, y);
}
function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16), f = v => Math.max(0, Math.min(255, Math.round(v + 255 * amt)));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}
