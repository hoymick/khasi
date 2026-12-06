// Minimal Cloudflare D1 stand-in over node:sqlite, for tests.
import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';

export function createD1(migrations = ['migrations/0002_social.sql', 'migrations/0003_notifications.sql', 'migrations/0004_avatars.sql', 'migrations/0005_team_badge.sql', 'migrations/0006_communities.sql', 'migrations/0007_spaces.sql', 'migrations/0008_chat_media.sql', 'migrations/0009_dm_requests.sql', 'migrations/0010_trust_chip.sql', 'migrations/0011_invites.sql', 'migrations/0012_pot_scan.sql', 'migrations/0013_username_change.sql', 'migrations/0014_gifts.sql', 'migrations/0015_typing.sql']) {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON');
  for (const f of migrations) db.exec(fs.readFileSync(f, 'utf8'));
  const norm = (row) => (row ? Object.fromEntries(Object.entries(row)) : null);
  const statement = (sql, params = []) => ({
    bind: (...p) => statement(sql, p),
    async first() { return norm(db.prepare(sql).get(...params)) ?? null; },
    async all() { return { results: db.prepare(sql).all(...params).map(norm), success: true }; },
    async run() { const r = db.prepare(sql).run(...params); return { success: true, meta: { changes: Number(r.changes) } }; },
    _exec() { return db.prepare(sql).all(...params); },
  });
  return {
    raw: db,
    prepare: (sql) => statement(sql),
    async batch(list) {
      db.exec('BEGIN');
      try { const out = list.map((s) => ({ results: s._exec() })); db.exec('COMMIT'); return out; }
      catch (e) { db.exec('ROLLBACK'); throw e; }
    },
  };
}
