'use strict';
/* =====================================================================
 *  SILLON v3.1 — serveur Express
 *  Variables d'environnement : voir DEPLOIEMENT.md
 * ===================================================================== */
const express = require('express');
const session = require('express-session');
const Database = require('better-sqlite3');
const bcrypt = require('bcrypt');
const multer = require('multer');
const sharp = require('sharp');
const axios = require('axios');
const archiver = require('archiver');
const unzipper = require('unzipper');
const csv = require('csv-parser');
const crypto = require('crypto');
const path = require('path');
const fs = require('fs');
const { sortAlbums, indexLetter } = require('./sort');
const SqliteStore = require('./lib/session-store')(session);

// --- 0. CONFIGURATION ------------------------------------------------------
const IS_PROD = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT) || 3002;
const HOST = process.env.HOST || '0.0.0.0';
const TRUST_PROXY = parseTrustProxy(process.env.TRUST_PROXY ?? 'loopback, uniquelocal');   // proxys locaux / réseau Docker
const COOKIE_SECURE = (process.env.COOKIE_SECURE || 'auto').toLowerCase();     // auto | true | false
const PUBLIC_ORIGINS = (process.env.PUBLIC_ORIGIN || '').split(',').map(s => s.trim().replace(/\/$/, '')).filter(Boolean);
const SESSION_HOURS = Number(process.env.SESSION_HOURS) || 12;
const BCRYPT_COST = 12;
const ROOT = __dirname;
const DB_DIR = path.join(ROOT, 'database');
const DB_PATH = path.join(DB_DIR, 'collection.db');
const PUBLIC_DIR = path.join(ROOT, 'public');
const UPLOAD_DIR = path.join(PUBLIC_DIR, 'uploads');
const TMP_DIR = path.join(ROOT, 'tmp');
const DISCOGS_UA = 'Sillon/3.1 +https://github.com/GauthierCrp/Sillon';
const WIKI_UA = 'Sillon/3.1 (https://github.com/GauthierCrp/Sillon; collection de vinyles auto-hébergée)';
const THEMES = ['violet', 'argent', 'or', 'ocean', 'rubis', 'emeraude'];

function parseTrustProxy(v) {
  if (v === 'true') return true;
  if (v === 'false' || v === '0' || v === '') return false;
  return /^\d+$/.test(v) ? Number(v) : v;              // nombre de sauts ou liste d'IP/sous-réseaux
}
for (const dir of [DB_DIR, UPLOAD_DIR, TMP_DIR]) fs.mkdirSync(dir, { recursive: true });

// --- 1. BASE DE DONNÉES ------------------------------------------------------
let db = openDatabase();
const sessionDb = new Database(path.join(DB_DIR, 'sessions.db'));
try { sessionDb.pragma('journal_mode = WAL'); } catch { /* ignore */ }

function openDatabase() {
  const d = new Database(DB_PATH);
  try { d.pragma('journal_mode = WAL'); d.pragma('foreign_keys = ON'); } catch { /* ignore */ }
  migrate(d);
  return d;
}

function columns(d, table) { return d.prepare(`PRAGMA table_info(${table})`).all().map(c => c.name); }
function addColumn(d, table, def) {
  const name = def.split(' ')[0];
  if (!columns(d, table).includes(name)) d.exec(`ALTER TABLE ${table} ADD COLUMN ${def}`);
}

function migrate(d) {
  d.exec(`
    CREATE TABLE IF NOT EXISTS albums (
      id INTEGER PRIMARY KEY AUTOINCREMENT, catalog_id TEXT, artist TEXT, title TEXT, label TEXT, format TEXT,
      year INTEGER, style TEXT, vinyl_condition TEXT, sleeve_condition TEXT, notes TEXT, tracklist TEXT,
      cover_url TEXT, is_wishlist INTEGER DEFAULT 0, label_url TEXT, vinyl_color TEXT DEFAULT '#111111');
    CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT);
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT NOT NULL UNIQUE COLLATE NOCASE, password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin','reader')), active INTEGER NOT NULL DEFAULT 1);`);
  for (const c of ['style TEXT', 'label_url TEXT', "vinyl_color TEXT DEFAULT '#111111'", 'barcode TEXT', 'discogs_id INTEGER',
    'artist_sort TEXT', 'created_at TEXT', 'updated_at TEXT',
    // v3.1 : rangement physique, prix d'achat, cote Discogs
    'location TEXT', 'location_slot TEXT', 'purchase_price REAL',
    'value_estimate REAL', 'value_low REAL', 'value_currency TEXT', 'value_for_sale INTEGER', 'value_updated_at TEXT']) addColumn(d, 'albums', c);
  for (const c of ['must_change_password INTEGER NOT NULL DEFAULT 0', 'created_at TEXT', 'last_login_at TEXT', "theme TEXT NOT NULL DEFAULT 'violet'"]) addColumn(d, 'users', c);
  d.exec(`
    CREATE TABLE IF NOT EXISTS plays (
      id INTEGER PRIMARY KEY AUTOINCREMENT, album_id INTEGER NOT NULL REFERENCES albums(id) ON DELETE CASCADE,
      user_id INTEGER, played_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE INDEX IF NOT EXISTS idx_plays_album ON plays(album_id);
    CREATE INDEX IF NOT EXISTS idx_plays_user ON plays(user_id, played_at);
    CREATE TABLE IF NOT EXISTS info_cache (key TEXT PRIMARY KEY, data TEXT NOT NULL, fetched_at INTEGER NOT NULL);`);
  d.exec(`UPDATE albums SET created_at = datetime('now') WHERE created_at IS NULL;
          CREATE INDEX IF NOT EXISTS idx_albums_wishlist ON albums(is_wishlist);`);
  bootstrapAdmin(d);
}

function bootstrapAdmin(d) {
  if (d.prepare('SELECT COUNT(*) AS n FROM users').get().n > 0) {
    d.prepare("DELETE FROM settings WHERE key IN ('admin_login','admin_password')").run();
    return;
  }
  // Migration du compte historique (v1 : identifiants en clair dans settings)
  const legacyLogin = d.prepare("SELECT value FROM settings WHERE key='admin_login'").get()?.value;
  const legacyPass = d.prepare("SELECT value FROM settings WHERE key='admin_password'").get()?.value;
  let username = legacyLogin && /^[a-zA-Z0-9_.-]{3,40}$/.test(legacyLogin) ? legacyLogin : 'admin';
  let password = legacyPass || process.env.ADMIN_PASSWORD;
  let generated = false;
  if (!password) { password = crypto.randomBytes(12).toString('base64url'); generated = true; }
  d.prepare(`INSERT INTO users (username, password_hash, role, must_change_password, created_at)
             VALUES (?, ?, 'admin', 1, datetime('now'))`).run(username, bcrypt.hashSync(password, BCRYPT_COST));
  d.prepare("DELETE FROM settings WHERE key IN ('admin_login','admin_password')").run();
  console.warn('──────────────────────────────────────────────────────────');
  console.warn(` Compte administrateur initial : ${username}`);
  if (generated) console.warn(` Mot de passe temporaire        : ${password}`);
  else console.warn(' Mot de passe : celui de la version précédente (ou ADMIN_PASSWORD).');
  console.warn(' Le changement du mot de passe sera exigé à la première connexion.');
  console.warn('──────────────────────────────────────────────────────────');
}

const getSetting = key => db.prepare('SELECT value FROM settings WHERE key = ?').get(key)?.value ?? '';
const setSetting = (key, value) => db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);

// --- 2. APPLICATION & SÉCURITÉ HTTP -------------------------------------------
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', TRUST_PROXY);
app.use(express.json({ limit: '200kb' }));
app.use(express.urlencoded({ extended: false, limit: '200kb' }));

app.use((req, res, next) => {
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'", "script-src 'self'", "style-src 'self' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com", "img-src 'self' data: blob: https://i.discogs.com https://img.discogs.com https://upload.wikimedia.org",
    "connect-src 'self'", "media-src 'self' blob:", "worker-src 'self'", "object-src 'none'", "base-uri 'self'",
    "form-action 'self'", "frame-ancestors 'none'"].join('; '));
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');
  if (req.secure) res.setHeader('Strict-Transport-Security', 'max-age=15552000');
  next();
});

const store = new SqliteStore(sessionDb);
app.use(session({
  name: 'sillon.sid',
  secret: loadSessionSecret(),
  store,
  resave: false,
  saveUninitialized: false,
  rolling: true,
  proxy: TRUST_PROXY !== false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: COOKIE_SECURE === 'auto' ? 'auto' : COOKIE_SECURE === 'true',
    maxAge: SESSION_HOURS * 3600 * 1000
  }
}));

function loadSessionSecret() {
  if (process.env.SESSION_SECRET && process.env.SESSION_SECRET.length >= 32) return process.env.SESSION_SECRET;
  if (process.env.SESSION_SECRET) console.warn('⚠️  SESSION_SECRET trop court (< 32 caractères) : secret local utilisé.');
  const file = path.join(DB_DIR, '.session_secret');               // hors sauvegarde (seul collection.db est archivé)
  if (!fs.existsSync(file)) fs.writeFileSync(file, crypto.randomBytes(48).toString('hex'), { mode: 0o600 });
  return fs.readFileSync(file, 'utf8').trim();
}

// --- 3. OUTILS -----------------------------------------------------------------
const isApi = req => req.originalUrl.startsWith('/api/');
const deny = (req, res, status, error, extra = {}) =>
  isApi(req) ? res.status(status).json({ error, ...extra }) : res.redirect(status === 401 ? '/login' : '/');
const asyncRoute = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const USERNAME_RE = /^[a-zA-Z0-9_.-]{3,40}$/;
const ROLES = ['admin', 'reader'];

function passwordProblem(password, username = '') {
  if (typeof password !== 'string' || password.length < 12) return 'Le mot de passe doit contenir au moins 12 caractères.';
  if (password.length > 128) return 'Mot de passe trop long (128 caractères maximum).';
  if (username && password.toLowerCase().includes(username.toLowerCase())) return "Le mot de passe ne doit pas contenir l'identifiant.";
  if (/^(.)\1+$/.test(password) || ['motdepasse123', 'password1234', '123456789012', 'azertyuiop12'].includes(password.toLowerCase()))
    return 'Mot de passe trop prévisible.';
  return null;
}
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a || '')), y = Buffer.from(String(b || ''));
  return x.length === y.length && x.length > 0 && crypto.timingSafeEqual(x, y);
};

// Origine de la requête (protection CSRF complémentaire au jeton)
function originAllowed(req) {
  const origin = req.get('origin') || (req.get('referer') ? new URL(req.get('referer')).origin : null);
  if (!origin) return true;                                    // clients non navigateurs
  if (PUBLIC_ORIGINS.length) return PUBLIC_ORIGINS.includes(origin);
  try {
    const host = new URL(origin).host;
    const forwarded = TRUST_PROXY !== false ? (req.get('x-forwarded-host') || '').split(',')[0].trim() : '';
    return host === req.get('host') || (!!forwarded && host === forwarded);
  } catch { return false; }
}

// --- 4. AUTHENTIFICATION ---------------------------------------------------------
const MUST_CHANGE_ALLOWED = new Set(['/account', '/api/me', '/api/me/password', '/api/me/theme', '/logout']);

function requireAuth(req, res, next) {
  const id = req.session?.userId;
  const user = id && db.prepare('SELECT id, username, role, active, must_change_password, theme FROM users WHERE id = ?').get(id);
  if (!user || !user.active) {
    if (req.session) req.session.destroy(() => {});
    return deny(req, res, 401, 'Connexion requise');
  }
  req.user = user;
  if (user.must_change_password && !MUST_CHANGE_ALLOWED.has(req.path)) {
    return isApi(req) ? res.status(403).json({ error: 'Changement de mot de passe requis', mustChangePassword: true }) : res.redirect('/account');
  }
  next();
}
const requireAdmin = (req, res, next) => req.user?.role === 'admin' ? next() : deny(req, res, 403, 'Accès administrateur requis');

// Jeton CSRF exigé sur toute requête modifiante authentifiée
function csrfGuard(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  if (!originAllowed(req)) return res.status(403).json({ error: 'Origine refusée' });
  if (req.path === '/login') return next();
  if (!safeEqual(req.get('x-csrf-token'), req.session?.csrf)) return res.status(403).json({ error: 'Jeton CSRF invalide, rechargez la page.' });
  next();
}
app.use(csrfGuard);

// Limitation des tentatives de connexion (mémoire)
const attempts = new Map();
function tooManyAttempts(key, max, windowMs) {
  const now = Date.now();
  const list = (attempts.get(key) || []).filter(t => now - t < windowMs);
  attempts.set(key, list);
  return list.length >= max;
}
function recordFailure(...keys) { for (const k of keys) attempts.set(k, [...(attempts.get(k) || []), Date.now()]); }
setInterval(() => { const now = Date.now(); for (const [k, v] of attempts) if (!v.some(t => now - t < 3600000)) attempts.delete(k); }, 600000).unref();

const DUMMY_HASH = bcrypt.hashSync(crypto.randomBytes(16).toString('hex'), BCRYPT_COST);

app.post('/login', asyncRoute(async (req, res) => {
  const username = String(req.body?.username || '').trim().slice(0, 40);
  const password = String(req.body?.password || '').slice(0, 128);
  const ipKey = 'ip:' + req.ip, userKey = 'user:' + req.ip + ':' + username.toLowerCase();
  if (tooManyAttempts(ipKey, 20, 15 * 60000) || tooManyAttempts(userKey, 5, 15 * 60000)) {
    return res.status(429).json({ error: 'Trop de tentatives. Réessayez dans 15 minutes.' });
  }
  const user = db.prepare('SELECT * FROM users WHERE username = ? AND active = 1').get(username);
  const ok = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
  if (!user || !ok) {
    recordFailure(ipKey, userKey);
    return res.status(401).json({ error: 'Identifiants invalides' });
  }
  attempts.delete(userKey);
  req.session.regenerate(err => {
    if (err) return res.status(500).json({ error: 'Session indisponible' });
    req.session.userId = user.id;
    req.session.csrf = crypto.randomBytes(32).toString('hex');
    db.prepare("UPDATE users SET last_login_at = datetime('now') WHERE id = ?").run(user.id);
    req.session.save(() => res.json({ success: true, role: user.role, mustChangePassword: !!user.must_change_password }));
  });
}));

app.post('/logout', (req, res) => {
  req.session.destroy(() => { res.clearCookie('sillon.sid'); res.json({ success: true }); });
});

// --- 5. COMPTE COURANT & UTILISATEURS ------------------------------------------------
app.get('/api/me', requireAuth, (req, res) => {
  if (!req.session.csrf) req.session.csrf = crypto.randomBytes(32).toString('hex');
  res.json({ id: req.user.id, username: req.user.username, role: req.user.role, theme: req.user.theme || 'violet',
    mustChangePassword: !!req.user.must_change_password, csrfToken: req.session.csrf });
});

app.put('/api/me/theme', requireAuth, (req, res) => {
  const theme = String(req.body?.theme || '');
  if (!THEMES.includes(theme)) return res.status(400).json({ error: 'Thème inconnu.' });
  db.prepare('UPDATE users SET theme = ? WHERE id = ?').run(theme, req.user.id);
  res.json({ success: true, theme });
});

app.post('/api/me/password', requireAuth, asyncRoute(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!(await bcrypt.compare(String(currentPassword || ''), row.password_hash))) return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  const problem = passwordProblem(newPassword, req.user.username);
  if (problem) return res.status(400).json({ error: problem });
  if (await bcrypt.compare(newPassword, row.password_hash)) return res.status(400).json({ error: "Le nouveau mot de passe doit être différent de l'actuel." });
  db.prepare('UPDATE users SET password_hash = ?, must_change_password = 0 WHERE id = ?').run(await bcrypt.hash(newPassword, BCRYPT_COST), req.user.id);
  store.destroyUser(req.user.id, req.sessionID);                       // déconnecte les autres appareils
  res.json({ success: true, message: 'Mot de passe modifié. Vos autres sessions ont été fermées.' });
}));

app.patch('/api/me', requireAuth, asyncRoute(async (req, res) => {
  const username = String(req.body?.username || '').trim();
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: 'Identifiant : 3 à 40 caractères (lettres, chiffres, . _ -).' });
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(req.user.id);
  if (!(await bcrypt.compare(String(req.body?.currentPassword || ''), row.password_hash))) return res.status(400).json({ error: 'Mot de passe actuel incorrect.' });
  try { db.prepare('UPDATE users SET username = ? WHERE id = ?').run(username, req.user.id); }
  catch { return res.status(409).json({ error: 'Identifiant déjà utilisé.' }); }
  res.json({ success: true, message: 'Identifiant modifié.' });
}));

const activeAdmins = () => db.prepare("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").get().n;

app.get('/api/users', requireAuth, requireAdmin, (req, res) => {
  res.json(db.prepare('SELECT id, username, role, active, must_change_password, created_at, last_login_at FROM users ORDER BY username COLLATE NOCASE').all());
});

app.post('/api/users', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const username = String(req.body?.username || '').trim();
  const { password, role } = req.body || {};
  const mustChange = req.body?.mustChange === false ? 0 : 1;
  if (!USERNAME_RE.test(username)) return res.status(400).json({ error: 'Identifiant : 3 à 40 caractères (lettres, chiffres, . _ -).' });
  if (!ROLES.includes(role)) return res.status(400).json({ error: 'Rôle invalide.' });
  const problem = passwordProblem(password, username);
  if (problem) return res.status(400).json({ error: problem });
  try {
    const r = db.prepare(`INSERT INTO users (username, password_hash, role, must_change_password, created_at) VALUES (?, ?, ?, ?, datetime('now'))`)
      .run(username, await bcrypt.hash(password, BCRYPT_COST), role, mustChange);
    res.status(201).json({ success: true, id: Number(r.lastInsertRowid) });
  } catch { res.status(409).json({ error: 'Identifiant déjà utilisé.' }); }
}));

app.patch('/api/users/:id', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const id = Number(req.params.id);
  const target = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });
  const { role, active, password } = req.body || {};
  const self = id === req.user.id;
  if (role !== undefined) {
    if (!ROLES.includes(role)) return res.status(400).json({ error: 'Rôle invalide.' });
    if (self && role !== 'admin') return res.status(400).json({ error: 'Vous ne pouvez pas retirer votre propre rôle administrateur.' });
    if (target.role === 'admin' && role !== 'admin' && target.active && activeAdmins() <= 1) return res.status(400).json({ error: 'Il doit rester au moins un administrateur actif.' });
  }
  if (active !== undefined) {
    if (self && !active) return res.status(400).json({ error: 'Vous ne pouvez pas désactiver votre propre compte.' });
    if (target.role === 'admin' && target.active && !active && activeAdmins() <= 1) return res.status(400).json({ error: 'Il doit rester au moins un administrateur actif.' });
  }
  let hash = null;
  if (password !== undefined && password !== '') {
    const problem = passwordProblem(password, target.username);
    if (problem) return res.status(400).json({ error: problem });
    hash = await bcrypt.hash(password, BCRYPT_COST);
  }
  db.prepare(`UPDATE users SET role = COALESCE(?, role), active = COALESCE(?, active),
              password_hash = COALESCE(?, password_hash), must_change_password = CASE WHEN ? THEN 1 ELSE must_change_password END WHERE id = ?`)
    .run(role ?? null, active === undefined ? null : (active ? 1 : 0), hash, hash && !self ? 1 : 0, id);
  if ((hash && !self) || active === false) store.destroyUser(id);
  res.json({ success: true });
}));

app.delete('/api/users/:id', requireAuth, requireAdmin, (req, res) => {
  const id = Number(req.params.id);
  if (id === req.user.id) return res.status(400).json({ error: 'Vous ne pouvez pas supprimer votre propre compte.' });
  const target = db.prepare('SELECT role, active FROM users WHERE id = ?').get(id);
  if (!target) return res.status(404).json({ error: 'Utilisateur introuvable.' });
  if (target.role === 'admin' && target.active && activeAdmins() <= 1) return res.status(400).json({ error: 'Il doit rester au moins un administrateur actif.' });
  db.prepare('DELETE FROM users WHERE id = ?').run(id);
  store.destroyUser(id);
  res.json({ success: true });
});

// --- 6. FICHIERS STATIQUES & PAGES -------------------------------------------------
app.get('/healthz', (req, res) => res.type('text').send('ok'));
app.use('/uploads', requireAuth, express.static(UPLOAD_DIR, { index: false, dotfiles: 'deny', maxAge: '7d', immutable: true }));
app.use('/vendor/three', express.static(path.join(ROOT, 'node_modules', 'three', 'build'), { maxAge: '30d' }));
app.use('/vendor/chart', express.static(path.join(ROOT, 'node_modules', 'chart.js', 'dist'), { maxAge: '30d' }));
app.use(express.static(PUBLIC_DIR, { index: false, dotfiles: 'deny' }));

const page = file => (req, res) => { res.setHeader('Cache-Control', 'no-store'); res.sendFile(path.join(ROOT, 'views', file)); };
app.get('/login', (req, res, next) => req.session?.userId ? res.redirect('/') : page('login.html')(req, res, next));
app.get('/', requireAuth, page('index.html'));
app.get(['/inventory', '/wishlist'], requireAuth, page('library.html'));
app.get(['/add', '/add-wishlist'], requireAuth, requireAdmin, page('album-form.html'));
app.get('/stats', requireAuth, page('stats.html'));
app.get('/settings', requireAuth, requireAdmin, page('settings.html'));
app.get('/account', requireAuth, page('account.html'));
app.get('/journal', requireAuth, page('journal.html'));
app.get('/report', requireAuth, requireAdmin, page('report.html'));

// --- 7. ALBUMS -----------------------------------------------------------------------
const TEXT_FIELDS = { catalog_id: 100, artist: 200, title: 300, label: 200, format: 50, style: 120, vinyl_condition: 10,
  sleeve_condition: 10, notes: 5000, tracklist: 20000, barcode: 20, artist_sort: 200, location: 80, location_slot: 40 };

function cleanAlbum(body, partial) {
  const out = {};
  for (const [k, max] of Object.entries(TEXT_FIELDS)) {
    if (body[k] === undefined) { if (!partial) out[k] = null; continue; }
    const v = String(body[k]).replace(/\r\n/g, '\n').trim().slice(0, max);
    out[k] = v || null;
  }
  if (body.year !== undefined || !partial) {
    const y = parseInt(body.year, 10);
    out.year = y >= 1890 && y <= new Date().getFullYear() + 1 ? y : null;
  }
  if (body.vinyl_color !== undefined || !partial) out.vinyl_color = /^#[0-9a-f]{6}$/i.test(body.vinyl_color || '') ? body.vinyl_color : '#111111';
  if (body.purchase_price !== undefined || !partial) {
    const v = parseFloat(String(body.purchase_price ?? '').replace(',', '.'));
    out.purchase_price = Number.isFinite(v) && v >= 0 && v < 1e7 ? Math.round(v * 100) / 100 : null;
  }
  if (body.discogs_id !== undefined) out.discogs_id = /^\d{1,12}$/.test(String(body.discogs_id)) ? Number(body.discogs_id) : null;
  return out;
}

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/heic', 'image/heif'];
const imageUpload = multer({
  dest: TMP_DIR, limits: { fileSize: 15 * 1024 * 1024, files: 2, fields: 40 },
  fileFilter: (req, file, cb) => IMAGE_TYPES.includes(file.mimetype) ? cb(null, true) : cb(new multer.MulterError('LIMIT_UNEXPECTED_FILE', file.fieldname))
}).fields([{ name: 'cover_file', maxCount: 1 }, { name: 'label_file', maxCount: 1 }]);

async function saveImage(input, prefix, size) {
  const name = `${prefix}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.jpg`;
  await sharp(input, { limitInputPixels: 40_000_000 }).rotate().resize(size, size, { fit: 'cover' }).jpeg({ quality: 82, mozjpeg: true }).toFile(path.join(UPLOAD_DIR, name));
  return `/uploads/${name}`;
}
function removeUpload(url) {
  if (!url || !String(url).startsWith('/uploads/')) return;
  const file = path.join(UPLOAD_DIR, path.basename(url));
  fs.rm(file, { force: true }, () => {});
}
function cleanupTmp(req) {
  for (const list of Object.values(req.files || {})) for (const f of list) fs.rm(f.path, { force: true }, () => {});
  if (req.file) fs.rm(req.file.path, { force: true }, () => {});
}
async function downloadDiscogsImage(url) {
  let u;
  try { u = new URL(url); } catch { return null; }
  if (u.protocol !== 'https:' || !['i.discogs.com', 'img.discogs.com'].includes(u.hostname)) return null;   // anti-SSRF
  const r = await axios.get(u.href, { responseType: 'arraybuffer', timeout: 15000, maxRedirects: 0, maxContentLength: 10 * 1024 * 1024,
    headers: { 'User-Agent': DISCOGS_UA } });
  return Buffer.from(r.data);
}

const withLetter = a => ({ ...a, sort_letter: indexLetter(a.artist, a.artist_sort) });

app.get('/api/albums', requireAuth, (req, res) => {
  const wishlist = req.query.wishlist === 'true' ? 1 : 0;
  const rows = db.prepare(`SELECT a.*, COUNT(p.id) AS play_count, MAX(p.played_at) AS last_played FROM albums a
    LEFT JOIN plays p ON p.album_id = a.id AND p.user_id = ? WHERE a.is_wishlist = ? GROUP BY a.id`).all(req.user.id, wishlist);
  res.json(sortAlbums(rows, req.query.sort, req.query.direction).map(withLetter));
});

app.get('/api/albums/:id', requireAuth, (req, res) => {
  const a = db.prepare(`SELECT a.*, (SELECT COUNT(*) FROM plays p WHERE p.album_id = a.id AND p.user_id = ?) AS play_count,
    (SELECT MAX(played_at) FROM plays p WHERE p.album_id = a.id AND p.user_id = ?) AS last_played FROM albums a WHERE a.id = ?`)
    .get(req.user.id, req.user.id, Number(req.params.id));
  return a ? res.json(withLetter(a)) : res.status(404).json({ error: 'Album introuvable.' });
});

app.post('/api/albums', requireAuth, requireAdmin, imageUpload, asyncRoute(async (req, res) => {
  try {
    const a = cleanAlbum(req.body || {}, false);
    if (!a.artist || !a.title) return res.status(400).json({ error: "L'artiste et le titre sont obligatoires." });
    let cover = null, label = null;
    if (req.files?.cover_file) cover = await saveImage(req.files.cover_file[0].path, 'cover', 800);
    else if (req.body.cover_remote_url) {
      try { const buf = await downloadDiscogsImage(req.body.cover_remote_url); if (buf) cover = await saveImage(buf, 'cover', 800); }
      catch (e) { console.warn('Pochette Discogs non téléchargée :', e.message); }
    }
    if (req.files?.label_file) label = await saveImage(req.files.label_file[0].path, 'label', 500);
    const r = db.prepare(`INSERT INTO albums (catalog_id, artist, title, label, format, year, style, vinyl_condition, sleeve_condition, notes,
        tracklist, barcode, artist_sort, discogs_id, cover_url, label_url, vinyl_color, is_wishlist, location, location_slot, purchase_price, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, datetime('now'), datetime('now'))`)
      .run(a.catalog_id, a.artist, a.title, a.label, a.format, a.year, a.style, a.vinyl_condition, a.sleeve_condition, a.notes,
        a.tracklist, a.barcode, a.artist_sort, a.discogs_id ?? null, cover, label, a.vinyl_color, req.body.is_wishlist === '1' ? 1 : 0,
        a.location, a.location_slot, a.purchase_price);
    res.status(201).json({ success: true, id: Number(r.lastInsertRowid), message: 'Album ajouté.' });
  } finally { cleanupTmp(req); }
}));

app.put('/api/albums/:id', requireAuth, requireAdmin, imageUpload, asyncRoute(async (req, res) => {
  try {
    const id = Number(req.params.id);
    const old = db.prepare('SELECT cover_url, label_url FROM albums WHERE id = ?').get(id);
    if (!old) return res.status(404).json({ error: 'Album introuvable.' });
    const a = cleanAlbum(req.body || {}, true);
    if ('artist' in a && !a.artist) return res.status(400).json({ error: "L'artiste est obligatoire." });
    if ('title' in a && !a.title) return res.status(400).json({ error: 'Le titre est obligatoire.' });
    if (req.files?.cover_file) { a.cover_url = await saveImage(req.files.cover_file[0].path, 'cover', 800); removeUpload(old.cover_url); }
    if (req.files?.label_file) { a.label_url = await saveImage(req.files.label_file[0].path, 'label', 500); removeUpload(old.label_url); }
    const keys = Object.keys(a);
    if (keys.length) {
      db.prepare(`UPDATE albums SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`)
        .run(...keys.map(k => a[k]), id);
    }
    res.json({ success: true, message: 'Album mis à jour.' });
  } finally { cleanupTmp(req); }
}));

app.delete('/api/albums/:id', requireAuth, requireAdmin, (req, res) => {
  const a = db.prepare('SELECT cover_url, label_url FROM albums WHERE id = ?').get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Album introuvable.' });
  db.prepare('DELETE FROM albums WHERE id = ?').run(Number(req.params.id));
  db.prepare('DELETE FROM info_cache WHERE key LIKE ?').run(`about:${Number(req.params.id)}:%`);
  removeUpload(a.cover_url); removeUpload(a.label_url);
  res.json({ success: true });
});

app.post('/api/albums/:id/collect', requireAuth, requireAdmin, (req, res) => {
  const r = db.prepare("UPDATE albums SET is_wishlist = 0, updated_at = datetime('now') WHERE id = ?").run(Number(req.params.id));
  return r.changes ? res.json({ success: true, message: 'Album ajouté à la collection !' }) : res.status(404).json({ error: 'Album introuvable.' });
});

// --- 8. STATISTIQUES -------------------------------------------------------------------
app.get('/api/stats', requireAuth, (req, res) => {
  const q = sql => db.prepare(sql).all();
  const one = sql => db.prepare(sql).get();
  const C = 'FROM albums WHERE is_wishlist = 0';
  res.json({
    total: one(`SELECT COUNT(*) AS n ${C}`).n,
    wishlistCount: one('SELECT COUNT(*) AS n FROM albums WHERE is_wishlist = 1').n,
    artistCount: one(`SELECT COUNT(DISTINCT lower(artist)) AS n ${C}`).n,
    coloredCount: one(`SELECT COUNT(*) AS n ${C} AND lower(COALESCE(vinyl_color,'#111111')) NOT IN ('#111111','#000000','#111','black')`).n,
    oldest: one(`SELECT artist, title, year ${C} AND year > 0 ORDER BY year ASC LIMIT 1`) || null,
    newest: one(`SELECT artist, title, year ${C} AND year > 0 ORDER BY year DESC LIMIT 1`) || null,
    topArtists: q(`SELECT artist, COUNT(*) AS count ${C} GROUP BY lower(artist) ORDER BY count DESC, artist LIMIT 8`),
    styles: q(`SELECT COALESCE(NULLIF(style,''),'Non renseigné') AS style, COUNT(*) AS count ${C} GROUP BY 1 ORDER BY count DESC LIMIT 10`),
    decades: q(`SELECT (year / 10) * 10 AS decade, COUNT(*) AS count ${C} AND year > 0 GROUP BY 1 ORDER BY 1`),
    formats: q(`SELECT COALESCE(NULLIF(format,''),'Non renseigné') AS format, COUNT(*) AS count ${C} GROUP BY 1 ORDER BY count DESC`),
    conditionsVinyl: q(`SELECT COALESCE(NULLIF(vinyl_condition,''),'?') AS condition, COUNT(*) AS count ${C} GROUP BY 1`),
    conditionsSleeve: q(`SELECT COALESCE(NULLIF(sleeve_condition,''),'?') AS condition, COUNT(*) AS count ${C} GROUP BY 1`),
    recent: q('SELECT id, artist, title, cover_url, is_wishlist FROM albums ORDER BY id DESC LIMIT 10'),
    value: { total: one(`SELECT ROUND(COALESCE(SUM(value_estimate), 0), 2) AS v ${C}`).v, valued: one(`SELECT COUNT(*) AS n ${C} AND value_estimate IS NOT NULL`).n,
      purchase: one(`SELECT ROUND(COALESCE(SUM(purchase_price), 0), 2) AS v ${C}`).v, currency: currency(),
      top: q(`SELECT id, artist, title, cover_url, value_estimate, value_currency ${C} AND value_estimate IS NOT NULL ORDER BY value_estimate DESC LIMIT 8`) },
    plays: { total: db.prepare('SELECT COUNT(*) AS n FROM plays WHERE user_id = ?').get(req.user.id).n,
      months: db.prepare(`SELECT strftime('%Y-%m', played_at) AS month, COUNT(*) AS count FROM plays WHERE user_id = ? AND played_at >= datetime('now', 'start of month', '-11 months') GROUP BY 1 ORDER BY 1`).all(req.user.id) }
  });
});

// --- 9. DISCOGS --------------------------------------------------------------------------
const discogsToken = () => getSetting('token_discogs').trim();
const discogs = (url, params = {}) => axios.get(url, {
  params, timeout: 15000, headers: { 'User-Agent': DISCOGS_UA, Authorization: `Discogs token=${discogsToken()}` }
});
const requireDiscogs = (req, res, next) => discogsToken() ? next() : res.status(400).json({ error: 'Configurez le token Discogs dans les paramètres.' });
const discogsError = (res, e) => res.status(e.response?.status === 429 ? 429 : 502)
  .json({ error: e.response?.status === 429 ? 'Limite Discogs atteinte, patientez une minute.' : e.response?.status === 401 ? 'Token Discogs refusé.' : 'Discogs indisponible.' });
const mapSearch = x => ({ id: x.id, title: x.title, year: x.year || null, country: x.country || '', format: (x.format || []).join(', '),
  label: (x.label || [])[0] || '', catno: x.catno || '', thumb: x.thumb || '', cover: x.cover_image || '' });

function mapFormat(formats = []) {
  const f = formats[0] || {};
  const desc = (f.descriptions || []).join(' ');
  if (Number(f.qty) >= 2) return 'Double LP';
  if (/7"/.test(desc)) return '45T';
  if (/10"/.test(desc)) return '10';
  return '33T';
}
function mapTracklist(list = []) {
  const lines = [];
  for (const t of list) {
    if (t.type_ === 'heading') { lines.push(`— ${t.title} —`); continue; }
    const subs = t.sub_tracks?.length ? t.sub_tracks : [t];
    for (const s of subs) lines.push(`${s.position ? s.position + '. ' : ''}${s.title || ''}${s.duration ? ` (${s.duration})` : ''}`.trim());
  }
  return lines.join('\n');
}
async function fetchRelease(id) {
  const x = (await discogs(`https://api.discogs.com/releases/${id}`)).data;
  return {
    discogs_id: x.id, artist: (x.artists || []).map(a => a.name.replace(/\s\(\d+\)$/, '') + (a.join && a.join !== ',' ? ` ${a.join}` : '')).join(' ').replace(/\s+/g, ' ').trim(),
    title: x.title, year: x.year || null, label: x.labels?.[0]?.name?.replace(/\s\(\d+\)$/, '') || '', catalog_id: x.labels?.[0]?.catno || '',
    format: mapFormat(x.formats), style: (x.styles || x.genres || [])[0] || '', barcode: ((x.identifiers || []).find(i => i.type === 'Barcode')?.value || '').replace(/\D/g, ''),
    tracklist: mapTracklist(x.tracklist), cover_url: (x.images || []).find(i => i.type === 'primary')?.uri || x.images?.[0]?.uri || '',
    country: x.country || '', notes_hint: (x.formats || []).map(f => [f.name, ...(f.descriptions || []), f.text].filter(Boolean).join(', ')).join(' + ')
  };
}

app.get('/api/discogs/search', requireAuth, requireAdmin, requireDiscogs, asyncRoute(async (req, res) => {
  const q = String(req.query.q || '').trim().slice(0, 150);
  if (q.length < 2) return res.status(400).json({ error: 'Recherche trop courte.' });
  try { res.json(((await discogs('https://api.discogs.com/database/search', { q, type: 'release', format: 'Vinyl', per_page: 15 })).data.results || []).map(mapSearch)); }
  catch (e) { discogsError(res, e); }
}));
app.get('/api/discogs/barcode/:code', requireAuth, requireAdmin, requireDiscogs, asyncRoute(async (req, res) => {
  const code = String(req.params.code || '').replace(/[\s-]/g, '');
  if (!/^(\d{8}|\d{12}|\d{13}|\d{14})$/.test(code)) return res.status(400).json({ error: 'Code-barres EAN/UPC invalide (8, 12, 13 ou 14 chiffres).' });
  try { res.json(((await discogs('https://api.discogs.com/database/search', { barcode: code, type: 'release', per_page: 20 })).data.results || []).map(mapSearch)); }
  catch (e) { discogsError(res, e); }
}));
app.get('/api/discogs/release/:id', requireAuth, requireAdmin, requireDiscogs, asyncRoute(async (req, res) => {
  if (!/^\d{1,12}$/.test(req.params.id)) return res.status(400).json({ error: 'Identifiant invalide.' });
  try { res.json(await fetchRelease(req.params.id)); } catch (e) { discogsError(res, e); }
}));

// --- 9 bis. JOURNAL D'ÉCOUTE ------------------------------------------------------------
app.post('/api/albums/:id/plays', requireAuth, (req, res) => {
  const id = Number(req.params.id);
  const a = db.prepare('SELECT id, is_wishlist FROM albums WHERE id = ?').get(id);
  if (!a) return res.status(404).json({ error: 'Album introuvable.' });
  if (a.is_wishlist) return res.status(400).json({ error: 'Cet album est dans la wishlist.' });
  const last = db.prepare("SELECT id FROM plays WHERE album_id = ? AND user_id = ? AND played_at > datetime('now', '-5 minutes')").get(id, req.user.id);
  if (last) return res.status(409).json({ error: 'Écoute déjà enregistrée il y a moins de 5 minutes.' });
  const r = db.prepare("INSERT INTO plays (album_id, user_id, played_at) VALUES (?, ?, datetime('now'))").run(id, req.user.id);
  const s = db.prepare('SELECT COUNT(*) AS n, MAX(played_at) AS last FROM plays WHERE album_id = ? AND user_id = ?').get(id, req.user.id);
  res.status(201).json({ success: true, id: Number(r.lastInsertRowid), play_count: s.n, last_played: s.last });
});

app.delete('/api/plays/:id', requireAuth, (req, res) => {
  const r = db.prepare('DELETE FROM plays WHERE id = ? AND (user_id = ? OR ? = 1)').run(Number(req.params.id), req.user.id, req.user.role === 'admin' ? 1 : 0);
  return r.changes ? res.json({ success: true }) : res.status(404).json({ error: 'Écoute introuvable.' });
});

app.get('/api/plays', requireAuth, (req, res) => {
  const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 500);
  const uid = req.user.id;
  const history = db.prepare(`SELECT p.id, p.played_at, a.id AS album_id, a.artist, a.title, a.year, a.cover_url, a.location, a.location_slot
    FROM plays p JOIN albums a ON a.id = p.album_id WHERE p.user_id = ? ORDER BY p.played_at DESC LIMIT ?`).all(uid, limit);
  const one = sql => db.prepare(sql).get(uid);
  res.json({
    history,
    total: one('SELECT COUNT(*) AS n FROM plays WHERE user_id = ?').n,
    month: one("SELECT COUNT(*) AS n FROM plays WHERE user_id = ? AND played_at >= datetime('now', 'start of month')").n,
    distinct: one('SELECT COUNT(DISTINCT album_id) AS n FROM plays WHERE user_id = ?').n,
    never: db.prepare('SELECT COUNT(*) AS n FROM albums a WHERE a.is_wishlist = 0 AND NOT EXISTS (SELECT 1 FROM plays p WHERE p.album_id = a.id AND p.user_id = ?)').get(uid).n,
    top: db.prepare(`SELECT a.id AS album_id, a.artist, a.title, a.cover_url, COUNT(*) AS count FROM plays p JOIN albums a ON a.id = p.album_id
      WHERE p.user_id = ? GROUP BY a.id ORDER BY count DESC, MAX(p.played_at) DESC LIMIT 8`).all(uid)
  });
});

// « Ressortir un disque oublié » : jamais écoutés d'abord, puis les plus anciennement écoutés (tirage aléatoire parmi eux)
app.get('/api/rediscover', requireAuth, (req, res) => {
  const n = Math.min(Math.max(Number(req.query.limit) || 6, 1), 24);
  const pool = db.prepare(`SELECT a.id, a.artist, a.title, a.year, a.cover_url, a.location, a.location_slot, MAX(p.played_at) AS last_played
    FROM albums a LEFT JOIN plays p ON p.album_id = a.id AND p.user_id = ? WHERE a.is_wishlist = 0
    GROUP BY a.id ORDER BY last_played IS NOT NULL, last_played ASC, RANDOM() LIMIT ?`).all(req.user.id, n * 4);
  for (let i = pool.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [pool[i], pool[j]] = [pool[j], pool[i]]; }
  res.json(pool.slice(0, n));
});

// --- 9 ter. COTE DISCOGS (marketplace) ----------------------------------------------------
const DISCOGS_CONDITIONS = { M: 'Mint (M)', NM: 'Near Mint (NM or M-)', 'VG+': 'Very Good Plus (VG+)', VG: 'Very Good (VG)',
  'G+': 'Good Plus (G+)', G: 'Good (G)', F: 'Fair (F)', P: 'Poor (P)' };
const currency = () => (/^[A-Z]{3}$/.test(getSetting('currency')) ? getSetting('currency') : 'EUR');
async function findReleaseId(a) {
  if (a.discogs_id) return a.discogs_id;
  const params = a.barcode ? { barcode: a.barcode, type: 'release' } : { artist: a.artist, release_title: a.title, type: 'release', format: 'Vinyl' };
  const hit = ((await discogs('https://api.discogs.com/database/search', { ...params, per_page: 1 })).data.results || [])[0];
  return hit?.id || null;
}
// Retourne { value_estimate, value_low, value_currency, value_for_sale } ; la suggestion de prix exige un compte Discogs
// avec paramètres vendeur renseignés : à défaut, on se rabat sur le prix le plus bas en vente.
async function fetchValue(releaseId, condition) {
  const cur = currency();
  const stats = (await discogs(`https://api.discogs.com/marketplace/stats/${releaseId}`, { curr_abbr: cur })).data || {};
  let suggested = null, sugCur = null;
  try {
    const s = (await discogs(`https://api.discogs.com/marketplace/price_suggestions/${releaseId}`)).data || {};
    const pick = s[DISCOGS_CONDITIONS[condition]] || s[DISCOGS_CONDITIONS.VG] || null;
    if (pick?.value) { suggested = Math.round(pick.value * 100) / 100; sugCur = pick.currency; }
  } catch (e) { if (e.response?.status === 429) throw e; }        // 404/403 : paramètres vendeur absents
  const low = stats.lowest_price?.value ? Math.round(stats.lowest_price.value * 100) / 100 : null;
  return { value_estimate: suggested ?? low, value_low: low, value_currency: (suggested != null ? sugCur : stats.lowest_price?.currency) || cur,
    value_for_sale: Number.isFinite(stats.num_for_sale) ? stats.num_for_sale : null };
}
function saveValue(id, releaseId, v) {
  db.prepare(`UPDATE albums SET discogs_id = ?, value_estimate = ?, value_low = ?, value_currency = ?, value_for_sale = ?,
    value_updated_at = datetime('now') WHERE id = ?`).run(releaseId, v.value_estimate, v.value_low, v.value_currency, v.value_for_sale, id);
}
app.post('/api/albums/:id/value', requireAuth, requireAdmin, requireDiscogs, asyncRoute(async (req, res) => {
  const a = db.prepare('SELECT * FROM albums WHERE id = ?').get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Album introuvable.' });
  try {
    const rid = await findReleaseId(a);
    if (!rid) return res.status(404).json({ error: 'Édition introuvable sur Discogs : associez-la via « Récupérer les pistes ».' });
    const v = await fetchValue(rid, a.vinyl_condition);
    saveValue(a.id, rid, v);
    res.json({ success: true, ...v, discogs_id: rid });
  } catch (e) { discogsError(res, e); }
}));

// --- 9 quater. À PROPOS (Wikipédia, repli Discogs) -----------------------------------------
const wiki = (lang, pathPart, params) => axios.get(`https://${lang}.wikipedia.org${pathPart}`, { params, timeout: 10000, maxRedirects: 3,
  headers: { 'User-Agent': WIKI_UA, 'Api-User-Agent': WIKI_UA, Accept: 'application/json' } });
const strip = s => String(s || '').normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const MUSIC_RE = /(album|disque|enregistrement|bande originale|soundtrack|ep\b|compilation|live)/i;
const ARTIST_RE = /(groupe|chanteu|musicien|rappeu|compositeu|band|singer|musician|rapper|composer|dj\b|duo|trio|orchestre|orchestra|artiste|producteur|producer|auteur-compositeur|songwriter|pianiste|guitariste|jazz|rock|pop)/i;
async function wikiSummary(lang, query, mustMatch, kindRe) {
  const pages = (await wiki(lang, '/w/rest.php/v1/search/page', { q: query, limit: 6 })).data?.pages || [];
  const want = strip(mustMatch);
  const scored = pages.map(p => {
    const t = strip(p.title), d = String(p.description || '');
    let score = 0;
    if (t === want || t.startsWith(want + ' ')) score += 3; else if (t.includes(want)) score += 1; else return null;
    if (kindRe.test(d) || kindRe.test(p.title)) score += 2;
    if (/homonymie|disambiguation/i.test(d)) return null;
    return { p, score };
  }).filter(Boolean).sort((x, y) => y.score - x.score);
  const best = scored[0];
  if (!best || best.score < 3) return null;
  const s = (await wiki(lang, `/api/rest_v1/page/summary/${encodeURIComponent(best.p.key)}`)).data;
  if (!s?.extract || s.type === 'disambiguation') return null;
  return { title: s.title, description: s.description || '', extract: s.extract, url: s.content_urls?.desktop?.page || '',
    thumbnail: /^https:\/\/upload\.wikimedia\.org\//.test(s.thumbnail?.source || '') ? s.thumbnail.source : '', source: `Wikipédia (${lang})` };
}
async function discogsArtistProfile(releaseId) {
  if (!releaseId || !discogsToken()) return null;
  const rel = (await discogs(`https://api.discogs.com/releases/${releaseId}`)).data;
  const artist = rel.artists?.[0];
  if (!artist?.id) return null;
  const x = (await discogs(`https://api.discogs.com/artists/${artist.id}`)).data;
  const profile = String(x.profile || '').replace(/\[(?:a|l|m|r)=([^\]]+)\]/g, '$1').replace(/\[\/?(?:b|i|u|url[^\]]*)\]/g, '').replace(/\[[almr]\d+\]/g, '').trim();
  return profile ? { title: x.name, description: '', extract: profile.slice(0, 1500), url: x.uri || '', thumbnail: '', source: 'Discogs' } : null;
}
app.get('/api/albums/:id/about', requireAuth, asyncRoute(async (req, res) => {
  const a = db.prepare('SELECT id, artist, title, discogs_id FROM albums WHERE id = ?').get(Number(req.params.id));
  if (!a) return res.status(404).json({ error: 'Album introuvable.' });
  const key = `about:${a.id}:${strip(a.artist)}|${strip(a.title)}`;
  const cached = db.prepare('SELECT data FROM info_cache WHERE key = ?').get(key);
  const old = cached ? JSON.parse(cached.data) : null;
  const refresh = req.query.refresh === '1';
  if (old && !refresh) return res.json(old);

  let reached = false;
  const tryLangs = async fn => {
    for (const lang of ['fr', 'en']) {
      try { const r = await fn(lang); reached = true; if (r) return r; }
      catch (e) { if (e.response) reached = true; }
    }
    return null;
  };
  const [album, artistWiki] = await Promise.all([
    tryLangs(lang => wikiSummary(lang, `${a.title} ${a.artist}`, a.title, MUSIC_RE)),
    tryLangs(lang => wikiSummary(lang, a.artist, a.artist, ARTIST_RE))
  ]);
  let artist = artistWiki;
  if (!artist) { try { artist = await discogsArtistProfile(a.discogs_id); if (artist) reached = true; } catch { /* ignore */ } }

  if (!reached) {
    return old ? res.json({ ...old, notice: 'Wikipédia injoignable : description enregistrée conservée.' })
      : res.status(503).json({ error: 'Wikipédia injoignable (pas de connexion ?).' });
  }
  const data = { album: album || old?.album || null, artist: artist || old?.artist || null };
  const changed = JSON.stringify(data) !== JSON.stringify({ album: old?.album || null, artist: old?.artist || null });
  if (!old || changed) {
    db.prepare('INSERT INTO info_cache (key, data, fetched_at) VALUES (?, ?, ?) ON CONFLICT(key) DO UPDATE SET data = excluded.data, fetched_at = excluded.fetched_at')
      .run(key, JSON.stringify(data), Date.now());
  }
  res.json(refresh ? { ...data, notice: changed ? 'Description mise à jour.' : 'Aucune nouvelle information : description conservée.' } : data);
}));

// --- 9 quinquies. EXPORT (assurance) -------------------------------------------------------
const CSV_COLS = [['artist', 'Artiste'], ['title', 'Titre'], ['year', 'Année'], ['label', 'Label'], ['catalog_id', 'Référence'], ['format', 'Format'],
  ['barcode', 'Code-barres'], ['vinyl_condition', 'État vinyle'], ['sleeve_condition', 'État pochette'], ['location', 'Meuble'], ['location_slot', 'Case'],
  ['purchase_price', "Prix d'achat"], ['value_estimate', 'Valeur estimée'], ['value_low', 'Prix le plus bas'], ['value_currency', 'Devise'],
  ['value_updated_at', 'Date estimation'], ['discogs_url', 'Fiche Discogs'], ['notes', 'Notes']];
function csvCell(v) {
  if (v === null || v === undefined) return '';
  let s = typeof v === 'number' ? String(v).replace('.', ',') : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;                          // protection injection de formules (Excel)
  return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
function exportRows(wishlist) {
  return sortAlbums(db.prepare('SELECT * FROM albums WHERE is_wishlist = ?').all(wishlist ? 1 : 0), 'artist', 'asc')
    .map(a => ({ ...a, discogs_url: a.discogs_id ? `https://www.discogs.com/release/${a.discogs_id}` : '' }));
}
app.get('/api/export/collection.csv', requireAuth, requireAdmin, (req, res) => {
  const rows = exportRows(req.query.wishlist === 'true');
  const body = [CSV_COLS.map(c => c[1]).join(';'), ...rows.map(r => CSV_COLS.map(([k]) => csvCell(r[k])).join(';'))].join('\r\n');
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.attachment(`sillon-${req.query.wishlist === 'true' ? 'wishlist' : 'collection'}-${new Date().toISOString().slice(0, 10)}.csv`);
  res.send('\ufeff' + body);                                          // BOM : accents corrects dans Excel
});
app.get('/api/export/report', requireAuth, requireAdmin, (req, res) => {
  const rows = exportRows(false);
  const sum = k => Math.round(rows.reduce((t, r) => t + (Number(r[k]) || 0), 0) * 100) / 100;
  res.json({ generated_at: new Date().toISOString(), owner: req.user.username, currency: currency(), count: rows.length,
    valued: rows.filter(r => r.value_estimate != null).length, total_value: sum('value_estimate'), total_purchase: sum('purchase_price'), albums: rows });
});

// --- 10. PARAMÈTRES ------------------------------------------------------------------------
app.get('/api/settings/discogs', requireAuth, requireAdmin, (req, res) => {
  const t = discogsToken();
  res.json({ configured: !!t, masked: t ? '••••••••' + t.slice(-4) : '' });
});
app.put('/api/settings/discogs', requireAuth, requireAdmin, (req, res) => {
  const token = String(req.body?.token || '').trim();
  if (token && !/^[A-Za-z0-9]{20,64}$/.test(token)) return res.status(400).json({ error: 'Format de token invalide.' });
  setSetting('token_discogs', token);
  res.json({ success: true, message: token ? 'Token enregistré.' : 'Token supprimé.' });
});
app.get('/api/settings/currency', requireAuth, requireAdmin, (req, res) => res.json({ currency: currency() }));
app.put('/api/settings/currency', requireAuth, requireAdmin, (req, res) => {
  const c = String(req.body?.currency || '').toUpperCase();
  if (!['EUR', 'USD', 'GBP', 'CHF', 'CAD', 'AUD', 'JPY', 'SEK', 'NZD', 'MXN', 'BRL', 'ZAR'].includes(c)) return res.status(400).json({ error: 'Devise non prise en charge par Discogs.' });
  setSetting('currency', c);
  res.json({ success: true, message: `Devise : ${c}. Relancez l’estimation pour mettre à jour les cotes.` });
});

app.post('/api/settings/discogs/test', requireAuth, requireAdmin, requireDiscogs, asyncRoute(async (req, res) => {
  try { const r = await discogs('https://api.discogs.com/oauth/identity'); res.json({ success: true, username: r.data.username }); }
  catch (e) { discogsError(res, e); }
}));

// Enrichissement Discogs (pochettes et/ou pistes manquantes) — flux SSE
let enrichRunning = false;
app.get('/api/settings/enrich', requireAuth, requireAdmin, asyncRoute(async (req, res) => {
  const wantCovers = req.query.covers !== '0', wantTracks = req.query.tracks === '1', wantPrices = req.query.prices === '1';
  res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  const send = data => res.write(`data: ${JSON.stringify(data)}\n\n`);
  if (!discogsToken()) { send({ error: 'Token Discogs manquant.' }); return res.end(); }
  if (enrichRunning) { send({ error: 'Un enrichissement est déjà en cours.' }); return res.end(); }
  let aborted = false;
  req.on('close', () => { aborted = true; });
  const where = [wantCovers && "(cover_url IS NULL OR cover_url = '' OR cover_url = 'undefined')", wantTracks && "(tracklist IS NULL OR tracklist = '')",
    wantPrices && "(is_wishlist = 0 AND (value_updated_at IS NULL OR value_updated_at < datetime('now', '-30 days')))"].filter(Boolean).join(' OR ');
  if (!where) { send({ error: 'Rien à enrichir.' }); return res.end(); }
  if (wantCovers) {
    const missing = f => f && String(f).startsWith('/uploads/') && !fs.existsSync(path.join(UPLOAD_DIR, path.basename(f)));
    const rows = db.prepare("SELECT id, cover_url, label_url FROM albums WHERE cover_url LIKE '/uploads/%' OR label_url LIKE '/uploads/%'").all();
    let fixed = 0;
    for (const r of rows) {
      const c = missing(r.cover_url), l = missing(r.label_url);
      if (c || l) { db.prepare('UPDATE albums SET cover_url = CASE WHEN ? THEN NULL ELSE cover_url END, label_url = CASE WHEN ? THEN NULL ELSE label_url END WHERE id = ?').run(c ? 1 : 0, l ? 1 : 0, r.id); fixed++; }
    }
    if (fixed) send({ info: `${fixed} image(s) introuvable(s) sur le disque : elles vont être re-téléchargées.` });
  }
  const albums = db.prepare(`SELECT id, artist, title, barcode, discogs_id, cover_url, tracklist, is_wishlist, vinyl_condition, value_updated_at FROM albums WHERE ${where}`).all();
  enrichRunning = true;
  const wait = ms => new Promise(r => setTimeout(r, ms));
  let covers = 0, tracks = 0, prices = 0;
  const stale = a => !a.is_wishlist && (!a.value_updated_at || Date.parse(a.value_updated_at.replace(' ', 'T') + 'Z') < Date.now() - 30 * 86400000);
  try {
    for (let i = 0; i < albums.length && !aborted; i++) {
      const a = albums[i];
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          let releaseId = a.discogs_id, coverUrl = '';
          if (!releaseId) {
            const params = a.barcode ? { barcode: a.barcode, type: 'release' } : { artist: a.artist, release_title: a.title, type: 'release', format: 'Vinyl' };
            const hit = ((await discogs('https://api.discogs.com/database/search', { ...params, per_page: 5 })).data.results || [])
              .find(r => r.cover_image && !r.cover_image.includes('spacer.gif'));
            await wait(1100);
            if (!hit) break;
            releaseId = hit.id; coverUrl = hit.cover_image;
          }
          const updates = { discogs_id: releaseId };
          let rel = null;
          if (wantTracks && !a.tracklist) { rel = await fetchRelease(releaseId); await wait(1100); if (rel.tracklist) { updates.tracklist = rel.tracklist; tracks++; } }
          if (wantCovers && (!a.cover_url || a.cover_url === 'undefined')) {
            const src = rel?.cover_url || coverUrl;
            const buf = src && await downloadDiscogsImage(src);
            if (buf) { updates.cover_url = await saveImage(buf, 'discogs', 800); covers++; }
            await wait(1100);
          }
          const keys = Object.keys(updates);
          db.prepare(`UPDATE albums SET ${keys.map(k => `${k} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ?`).run(...keys.map(k => updates[k]), a.id);
          if (wantPrices && stale(a)) {
            const v = await fetchValue(releaseId, a.vinyl_condition); await wait(2200);
            saveValue(a.id, releaseId, v); if (v.value_estimate != null) prices++;
          }
          break;
        } catch (e) {
          if (e.response?.status === 429) { send({ info: 'Limite Discogs atteinte, pause de 60 s…' }); await wait(60000); continue; }
          if (e.response?.status === 401 || e.response?.status === 403) { send({ error: 'Discogs refuse l’accès (token invalide ?).' }); aborted = true; }
          break;
        }
      }
      send({ progress: Math.round(((i + 1) / albums.length) * 100), current: i + 1, total: albums.length, title: `${a.artist} — ${a.title}` });
    }
    send({ success: true, message: albums.length ? `${covers} pochette(s), ${tracks} liste(s) de pistes et ${prices} cote(s) récupérées.` : 'Rien à compléter : tout est déjà renseigné.' });
  } finally { enrichRunning = false; res.end(); }
}));

// Import CSV (séparateur ; — colonnes : catalogue;artiste;titre;label;format;année;état vinyle;état pochette;notes)
const csvUpload = multer({ dest: TMP_DIR, limits: { fileSize: 5 * 1024 * 1024, files: 1 } }).single('csv_file');
app.post('/api/settings/import-csv', requireAuth, requireAdmin, csvUpload, asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Aucun fichier reçu.' });
  try {
    const rows = await new Promise((resolve, reject) => {
      const out = [];
      fs.createReadStream(req.file.path)
        .pipe(csv({ separator: ';', skipLines: 1, headers: ['catalog_id', 'artist', 'title', 'label', 'format', 'year', 'vinyl_condition', 'sleeve_condition', 'notes'] }))
        .on('data', d => out.push(d)).on('end', () => resolve(out)).on('error', reject);
    });
    const valid = rows.map(r => cleanAlbum({ ...r, artist: r.artist || 'Inconnu', title: r.title || 'Sans titre' }, false));
    if (!valid.length) return res.status(400).json({ error: 'Le fichier CSV est vide.' });
    const ins = db.prepare(`INSERT INTO albums (catalog_id, artist, title, label, format, year, vinyl_condition, sleeve_condition, notes, vinyl_color, is_wishlist, created_at, updated_at)
                            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '#111111', 0, datetime('now'), datetime('now'))`);
    db.transaction(list => { for (const a of list) ins.run(a.catalog_id, a.artist, a.title, a.label, a.format, a.year, a.vinyl_condition, a.sleeve_condition, a.notes); })(valid);
    res.json({ success: true, message: `${valid.length} album(s) importé(s).` });
  } finally { cleanupTmp(req); }
}));

// Sauvegarde cohérente (VACUUM INTO) + images
app.get('/api/settings/backup', requireAuth, requireAdmin, (req, res, next) => {
  const snapshot = path.join(TMP_DIR, `backup-${Date.now()}.db`);
  try { db.exec(`VACUUM INTO '${snapshot.replace(/'/g, "''")}'`); } catch (e) { return next(e); }
  res.attachment(`sillon-backup-${new Date().toISOString().slice(0, 10)}.zip`);
  const archive = archiver('zip', { zlib: { level: 6 } });
  archive.on('error', err => { console.error('Backup :', err); res.destroy(err); });
  res.on('close', () => fs.rm(snapshot, { force: true }, () => {}));
  archive.pipe(res);
  archive.file(snapshot, { name: 'collection.db' });
  archive.directory(UPLOAD_DIR, 'uploads');
  archive.finalize();
});

// Restauration sécurisée (liste blanche des entrées, anti zip-slip, contrôle SQLite)
const zipUpload = multer({ dest: TMP_DIR, limits: { fileSize: 2 * 1024 * 1024 * 1024, files: 1 } }).single('backup');
app.post('/api/settings/restore', requireAuth, requireAdmin, zipUpload, asyncRoute(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Aucun fichier fourni.' });
  const work = path.join(TMP_DIR, 'restore-' + Date.now());
  fs.mkdirSync(path.join(work, 'uploads'), { recursive: true });
  try {
    const dir = await unzipper.Open.file(req.file.path);
    if (dir.files.length > 50000) return res.status(400).json({ error: 'Archive trop volumineuse.' });
    let dbEntry = null; const images = [];
    for (const f of dir.files) {
      if (f.type !== 'File') continue;
      const name = f.path.replace(/\\/g, '/');
      if (name === 'collection.db') dbEntry = f;
      else if (/^uploads\/[A-Za-z0-9._-]+\.(jpe?g|png|webp|gif|avif)$/i.test(name)) images.push(f);
    }
    if (!dbEntry) return res.status(400).json({ error: "L'archive ne contient pas collection.db." });
    const restoredDb = path.join(work, 'collection.db');
    await new Promise((ok, ko) => dbEntry.stream().pipe(fs.createWriteStream(restoredDb)).on('finish', ok).on('error', ko));
    const header = Buffer.alloc(16); const fd = fs.openSync(restoredDb, 'r'); fs.readSync(fd, header, 0, 16, 0); fs.closeSync(fd);
    if (header.toString('latin1') !== 'SQLite format 3\u0000') return res.status(400).json({ error: 'collection.db n’est pas une base SQLite valide.' });
    const check = new Database(restoredDb);
    const hasAlbums = check.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='albums'").get();
    check.close();
    if (!hasAlbums) return res.status(400).json({ error: 'Base invalide : table albums absente.' });

    const users = db.prepare('SELECT * FROM users').all();
    const token = discogsToken();
    db.close();
    for (const ext of ['-wal', '-shm']) fs.rmSync(DB_PATH + ext, { force: true });
    fs.copyFileSync(restoredDb, DB_PATH);
    db = openDatabase();
    db.transaction(() => {                                         // les comptes actuels sont conservés
      db.prepare('DELETE FROM users').run();
      const ins = db.prepare('INSERT INTO users (id, username, password_hash, role, active, must_change_password, created_at, last_login_at, theme) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      for (const u of users) ins.run(u.id, u.username, u.password_hash, u.role, u.active, u.must_change_password ?? 0, u.created_at ?? null, u.last_login_at ?? null, u.theme || 'violet');
    })();
    if (!discogsToken() && token) setSetting('token_discogs', token);
    for (const f of images) {
      const dest = path.join(UPLOAD_DIR, path.basename(f.path));
      await new Promise((ok, ko) => f.stream().pipe(fs.createWriteStream(dest)).on('finish', ok).on('error', ko));
    }
    res.json({ success: true, message: `Restauration terminée (${images.length} image(s)). Les comptes utilisateurs actuels sont conservés.` });
  } catch (e) {
    if (!db.open) db = openDatabase();
    throw e;
  } finally {
    fs.rm(work, { recursive: true, force: true }, () => {});
    cleanupTmp(req);
  }
}));

app.post('/api/settings/reset', requireAuth, requireAdmin, (req, res) => {
  if (req.body?.confirm !== 'SUPPRIMER') return res.status(400).json({ error: 'Confirmation invalide.' });
  db.prepare('DELETE FROM plays').run();
  db.prepare('DELETE FROM info_cache').run();
  db.prepare('DELETE FROM albums').run();
  db.exec('VACUUM');
  for (const f of fs.readdirSync(UPLOAD_DIR)) fs.rmSync(path.join(UPLOAD_DIR, f), { recursive: true, force: true });
  res.json({ success: true, message: 'Collection vidée et images supprimées.' });
});

// --- 11. ERREURS -----------------------------------------------------------------------------
app.use((req, res) => isApi(req) ? res.status(404).json({ error: 'Route inconnue.' }) : res.status(404).sendFile(path.join(ROOT, 'views', '404.html')));
app.use((err, req, res, next) => {          // eslint-disable-line no-unused-vars
  if (err instanceof multer.MulterError) {
    const msg = err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop volumineux.' : err.code === 'LIMIT_UNEXPECTED_FILE' ? 'Type de fichier non accepté.' : 'Envoi de fichier invalide.';
    return res.status(400).json({ error: msg });
  }
  if (err.type === 'entity.too.large') return res.status(413).json({ error: 'Requête trop volumineuse.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON invalide.' });
  console.error(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`, err);
  if (res.headersSent) return res.end();
  res.status(500).json({ error: 'Erreur interne du serveur.' });
});

// --- 12. LANCEMENT ---------------------------------------------------------------------------
const server = app.listen(PORT, HOST, () => {
  console.log(`💿 Sillon v3.1 sur http://${HOST}:${PORT} (${IS_PROD ? 'production' : 'développement'}, trust proxy = ${JSON.stringify(TRUST_PROXY)})`);
});
const shutdown = () => server.close(() => { try { db.close(); sessionDb.close(); } catch { /* ignore */ } process.exit(0); });
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
module.exports = app;
