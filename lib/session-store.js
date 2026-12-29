'use strict';
// Magasin de sessions persistant SQLite (survit aux redémarrages, permet de révoquer les sessions d'un utilisateur).
module.exports = function (session) {
  class SqliteStore extends session.Store {
    constructor(db) {
      super();
      this.db = db;
      db.exec(`CREATE TABLE IF NOT EXISTS sessions (sid TEXT PRIMARY KEY, sess TEXT NOT NULL, expire INTEGER NOT NULL, user_id INTEGER);
               CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);`);
      this.prune();
      setInterval(() => this.prune(), 15 * 60 * 1000).unref();
    }
    expiry(sess) { return sess?.cookie?.expires ? new Date(sess.cookie.expires).getTime() : Date.now() + 86400000; }
    prune() { try { this.db.prepare('DELETE FROM sessions WHERE expire < ?').run(Date.now()); } catch { /* ignore */ } }
    get(sid, cb) {
      try {
        const row = this.db.prepare('SELECT sess, expire FROM sessions WHERE sid = ?').get(sid);
        cb(null, row && row.expire > Date.now() ? JSON.parse(row.sess) : null);
      } catch (e) { cb(e); }
    }
    set(sid, sess, cb) {
      try {
        this.db.prepare(`INSERT INTO sessions (sid, sess, expire, user_id) VALUES (?, ?, ?, ?)
          ON CONFLICT(sid) DO UPDATE SET sess = excluded.sess, expire = excluded.expire, user_id = excluded.user_id`)
          .run(sid, JSON.stringify(sess), this.expiry(sess), sess.userId ?? null);
        cb?.(null);
      } catch (e) { cb?.(e); }
    }
    touch(sid, sess, cb) {
      try { this.db.prepare('UPDATE sessions SET expire = ? WHERE sid = ?').run(this.expiry(sess), sid); cb?.(null); } catch (e) { cb?.(e); }
    }
    destroy(sid, cb) {
      try { this.db.prepare('DELETE FROM sessions WHERE sid = ?').run(sid); cb?.(null); } catch (e) { cb?.(e); }
    }
    destroyUser(userId, exceptSid = '') {
      this.db.prepare('DELETE FROM sessions WHERE user_id = ? AND sid <> ?').run(userId, exceptSid);
    }
  }
  return SqliteStore;
};
