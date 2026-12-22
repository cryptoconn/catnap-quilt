// Catnap Quilt leaderboard (Cloudflare Worker + D1).
// Ranks the daily quilt only: everyone gets the same puzzle, and each player's first finish per day counts.
// A player is a random id with a cat and a name: made up from word lists, or typed and then checked in names.js.
// No accounts, no IP addresses stored.
import { DAILY } from './daily.js';
import { cleanName } from './names.js';

const TOP = 50;               // rows per board
const LATE_DAYS = 2;          // offline tablets may hand in a result this many days late
const MIN_SECONDS = 8;        // nobody reads and solves a quilt faster
const NEW_PLAYERS_PER_DAY = 500;
const NAMES = { a: 20, b: 24, coat: 6 }; // must match the word lists in the game

const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, POST, OPTIONS', 'access-control-allow-headers': 'content-type', 'access-control-max-age': '86400' };
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { ...CORS, 'content-type': 'application/json', 'cache-control': 'no-store' } });
const fail = (error, status = 400) => json({ error }, status);

const isInt = (v, lo, hi) => Number.isInteger(v) && v >= lo && v <= hi;
const isDay = d => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d) && addDays(d, 0) === d;
function addDays(day, n) { const d = new Date(day + 'T12:00:00Z'); if (isNaN(d)) return ''; d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); }

export function points(t, hints, wrong) { return Math.max(100, 1000 - t - 50 * hints - 100 * wrong); }

export function range(period, day) {
  if (period === 'day') return [day, day];
  if (period === 'week') { const wd = (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7; const from = addDays(day, -wd); return [from, addDays(from, 6)]; }
  const [y, m] = day.split('-').map(Number);
  return [day.slice(0, 8) + '01', new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10)];
}

let ready = false;
async function setup(db) {
  if (ready) return;
  await db.batch([
    db.prepare('CREATE TABLE IF NOT EXISTS players (id TEXT PRIMARY KEY, key TEXT NOT NULL, a INTEGER NOT NULL, b INTEGER NOT NULL, num INTEGER NOT NULL, coat INTEGER NOT NULL, created TEXT NOT NULL)'),
    db.prepare('CREATE INDEX IF NOT EXISTS players_created ON players (created)'),
    db.prepare('CREATE TABLE IF NOT EXISTS scores (day TEXT NOT NULL, player TEXT NOT NULL, points INTEGER NOT NULL, t INTEGER NOT NULL, hints INTEGER NOT NULL, wrong INTEGER NOT NULL, PRIMARY KEY (day, player)) WITHOUT ROWID'),
    db.prepare('CREATE INDEX IF NOT EXISTS scores_player ON scores (player)'),
  ]);
  // added in 1.7: names chosen by the player
  const { results } = await db.prepare('PRAGMA table_info(players)').all();
  if (!results.some(c => c.name === 'name')) {
    try { await db.prepare('ALTER TABLE players ADD COLUMN name TEXT').run(); } catch (e) { if (!/duplicate column/i.test(String(e))) throw e; }
  }
  ready = true;
}

async function sha(text) {
  const b = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
}

// Checks id and key. Returns the hashed key, plus whether the player is already known.
async function auth(db, body) {
  if (!body || !/^[0-9a-f]{16}$/.test(body.id || '') || !/^[0-9a-f]{32}$/.test(body.key || '')) return null;
  const hash = await sha(body.key);
  const row = await db.prepare('SELECT key FROM players WHERE id = ?').bind(body.id).first();
  if (row && row.key !== hash) return null;
  return { hash, known: !!row };
}

const catOk = c => isInt(c.a, 0, NAMES.a - 1) && isInt(c.b, 0, NAMES.b - 1) && isInt(c.num, 10, 99) && isInt(c.coat, 0, NAMES.coat - 1);
// Returns an error text or null.
async function savePlayer(db, body, who, name) {
  const c = body.cat || {};
  if (!catOk(c)) return 'bad cat';
  if (who.known) { await db.prepare('UPDATE players SET a = ?, b = ?, num = ?, coat = ?, name = ? WHERE id = ?').bind(c.a, c.b, c.num, c.coat, name, body.id).run(); return null; }
  const today = new Date().toISOString().slice(0, 10);
  const { n } = await db.prepare('SELECT COUNT(*) AS n FROM players WHERE created = ?').bind(today).first();
  if (n >= NEW_PLAYERS_PER_DAY) return 'full today';
  await db.prepare('INSERT INTO players (id, key, a, b, num, coat, created, name) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').bind(body.id, who.hash, c.a, c.b, c.num, c.coat, today, name).run();
  return null;
}

async function board(db, period, day, id) {
  const [from, to] = range(period, day);
  const { results } = await db.prepare(`
    WITH agg AS (SELECT player, SUM(points) AS points, COUNT(*) AS days, SUM(t) AS t FROM scores WHERE day BETWEEN ?1 AND ?2 GROUP BY player),
    ranked AS (SELECT *, ROW_NUMBER() OVER (ORDER BY points DESC, t ASC, player) AS rank, COUNT(*) OVER () AS total FROM agg)
    SELECT r.rank, r.total, r.points, r.days, r.t, r.player = ?3 AS me, p.a, p.b, p.num, p.coat, p.name
    FROM ranked r JOIN players p ON p.id = r.player WHERE r.rank <= ?4 OR r.player = ?3 ORDER BY r.rank`).bind(from, to, id, TOP).all();
  const rows = results.map(r => ({ rank: r.rank, points: r.points, days: r.days, t: r.t, me: !!r.me, cat: { a: r.a, b: r.b, num: r.num, coat: r.coat, name: r.name || undefined } }));
  return { period, from, to, total: results.length ? results[0].total : 0, rows };
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url), path = url.pathname;
    try {
      await setup(env.DB);
      if (req.method === 'GET' && path === '/') return json({ ok: true, game: 'Catnap Quilt' });
      if (req.method === 'GET' && path === '/board') {
        const p = url.searchParams.get('period'), d = url.searchParams.get('day'), id = url.searchParams.get('id') || '';
        if (!['day', 'week', 'month'].includes(p) || !isDay(d)) return fail('bad request');
        return json(await board(env.DB, p, d, id));
      }
      if (req.method !== 'POST') return fail('not found', 404);
      const text = await req.text(); if (text.length > 2000) return fail('too big', 413);
      let body; try { body = JSON.parse(text); } catch (e) { return fail('bad json'); }
      const who = await auth(env.DB, body); if (!who) return fail('bad player', 403);

      const typed = body.cat && body.cat.name;
      if (path === '/me') {
        const name = typed ? cleanName(typed) : null;
        if (typed && !name) return fail('bad name');
        const err = await savePlayer(env.DB, body, who, name);
        return err ? fail(err) : json({ ok: true, name });
      }
      if (path === '/leave') {
        await env.DB.batch([env.DB.prepare('DELETE FROM scores WHERE player = ?').bind(body.id), env.DB.prepare('DELETE FROM players WHERE id = ?').bind(body.id)]);
        return json({ ok: true });
      }
      if (path === '/score') {
        const today = new Date().toISOString().slice(0, 10);
        // +1: it is already tomorrow in the east
        if (!isDay(body.day) || body.day > addDays(today, 1) || body.day < addDays(today, -LATE_DAYS)) return fail('day closed', 409);
        if (!DAILY[body.day] || body.solution !== DAILY[body.day]) return fail('wrong solution');
        if (!isInt(body.t, MIN_SECONDS, 86400) || !isInt(body.hints, 0, 999) || !isInt(body.wrong, 0, 999)) return fail('bad result');
        // cat and name of a known player only change through /me, so a name removed by hand stays removed
        if (!who.known) { const err = await savePlayer(env.DB, body, who, typed ? cleanName(typed) : null); if (err) return fail(err); }
        await env.DB.prepare('INSERT OR IGNORE INTO scores (day, player, points, t, hints, wrong) VALUES (?, ?, ?, ?, ?, ?)')
          .bind(body.day, body.id, points(body.t, body.hints, body.wrong), body.t, body.hints, body.wrong).run();
        const b = await board(env.DB, 'day', body.day, body.id), me = b.rows.find(r => r.me);
        return json({ ok: true, rank: me.rank, total: b.total, points: me.points });
      }
      return fail('not found', 404);
    } catch (e) {
      console.error(e);
      return fail('server error', 500);
    }
  }
};
