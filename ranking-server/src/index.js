import { MAX_AGE, better, checkName, checkResult, isPlayer, today } from './rules.js';
import { adminPage } from './admin.js';

const TOP = 100, CACHE_MS = 10_000;
const text = new TextEncoder();
let signingKey = null;
const lists = new Map(); // short-lived copies of the top lists, to keep database reads low

class Refusal extends Error { constructor(status, message) { super(message); this.status = status; } }

async function key(env) {
  if (!signingKey) {
    const row = await env.DB.prepare("SELECT value FROM settings WHERE key = 'signing_key'").first();
    signingKey = await crypto.subtle.importKey('raw', text.encode(row.value), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
  }
  return signingKey;
}
const toHex = buf => [...new Uint8Array(buf)].map(b => b.toString(16).padStart(2, '0')).join('');
const fromHex = s => new Uint8Array((s.match(/../g) ?? []).map(h => parseInt(h, 16)));

// The token proves when this player's game began. Nothing is stored until a result is registered.
async function startGame(env, player, now) {
  const mark = await crypto.subtle.sign('HMAC', await key(env), text.encode(`${player}|${now}`));
  return { token: `${now}.${toHex(mark)}` };
}
async function readToken(env, player, token) {
  const [, at, mark] = /^(\d{13})\.([0-9a-f]{64})$/.exec(String(token)) ?? [];
  if (!at || !await crypto.subtle.verify('HMAC', await key(env), fromHex(mark), text.encode(`${player}|${at}`))) throw new Refusal(400, 'この記録は登録できません。');
  return Number(at);
}

async function rankOf(env, board, { score, tosses }) {
  const row = await env.DB.prepare(`SELECT
    (SELECT COALESCE(SUM(n), 0) FROM tally_score WHERE board = ?1 AND score > ?2) +
    (SELECT COALESCE(SUM(n), 0) FROM tally_tosses WHERE board = ?1 AND score = ?2 AND tosses > ?3) AS ahead`).bind(board, score, tosses).first();
  return row.ahead + 1;
}
function tallies(env, board, { score, tosses }, by) {
  return [
    env.DB.prepare('INSERT INTO tally_score VALUES (?1, ?2, ?3) ON CONFLICT DO UPDATE SET n = n + ?3').bind(board, score, by),
    env.DB.prepare('INSERT INTO tally_tosses VALUES (?1, ?2, ?3, ?4) ON CONFLICT DO UPDATE SET n = n + ?4').bind(board, score, tosses, by)
  ];
}

async function register(env, body, now) {
  const { player, token } = body;
  const result = checkResult(body.result);
  if (!result) throw new Refusal(400, 'この記録は登録できません。');
  const { name, error } = checkName(body.name);
  if (error) throw new Refusal(400, error);
  const began = await readToken(env, player, token);
  if (now - began < Number(env.MIN_PLAY_SECONDS) * 1000) throw new Refusal(400, 'この記録は登録できません。');
  if (now - began > MAX_AGE) throw new Refusal(400, '時間がたちすぎたため、登録できません。');

  // Claim the game first, so the same game cannot be sent twice.
  const claim = await env.DB.prepare('INSERT INTO players VALUES (?1, ?2) ON CONFLICT DO UPDATE SET last_start = ?2 WHERE last_start < ?2').bind(player, began).run();
  if (!claim.meta.changes) throw new Refusal(409, 'この記録は登録済みです。');

  const boards = ['all', today(now)];
  const old = await env.DB.batch(boards.map(b => env.DB.prepare('SELECT name, score, tosses FROM scores WHERE board = ? AND player = ?').bind(b, player)));
  const writes = [];
  boards.forEach((board, i) => {
    const before = old[i].results[0];
    if (better(result, before)) {
      writes.push(env.DB.prepare('INSERT INTO scores VALUES (?1, ?2, ?3, ?4, ?5, ?6) ON CONFLICT DO UPDATE SET name = ?3, score = ?4, tosses = ?5, at = ?6').bind(board, player, name, result.score, result.tosses, now));
      if (before) writes.push(...tallies(env, board, before, -1));
      writes.push(...tallies(env, board, result, 1));
    } else if (before.name !== name) writes.push(env.DB.prepare('UPDATE scores SET name = ? WHERE board = ? AND player = ?').bind(name, board, player));
  });
  if (writes.length) await env.DB.batch(writes);
  for (const b of boards) lists.delete(b);
  const [all, day] = await Promise.all(boards.map(b => rankOf(env, b, result)));
  return { ranks: { today: day, all }, improved: old.some(o => better(result, o.results[0])) };
}

async function topList(env, board, now) {
  const kept = lists.get(board);
  if (kept && now - kept.at < CACHE_MS) return kept.rows;
  const { results } = await env.DB.prepare('SELECT player, name, score, tosses, at FROM scores WHERE board = ? ORDER BY score DESC, tosses DESC, at LIMIT ?').bind(board, TOP).all();
  results.forEach((row, i) => {
    const up = results[i - 1];
    row.rank = up && up.score === row.score && up.tosses === row.tosses ? up.rank : i + 1; // equal results share a rank
  });
  if (lists.size > 8) lists.clear();
  lists.set(board, { at: now, rows: results });
  return results;
}
async function ranking(env, period, player, now) {
  const board = period === 'all' ? 'all' : today(now);
  const rows = await topList(env, board, now);
  let me = null;
  if (isPlayer(player)) {
    const mine = await env.DB.prepare('SELECT name, score, tosses FROM scores WHERE board = ? AND player = ?').bind(board, player).first();
    if (mine) me = { ...mine, rank: await rankOf(env, board, mine) };
  }
  // Player ids stay on the server: whoever knows one could post under it.
  return { rows: rows.map(({ player: p, at, ...row }) => ({ ...row, me: p === player })), me };
}

async function isAdmin(env, request) {
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 12) return false;
  const hash = s => crypto.subtle.digest('SHA-256', text.encode(s));
  const [a, b] = await Promise.all([hash(request.headers.get('x-admin-key') ?? ''), hash(encodeURIComponent(env.ADMIN_KEY))]);
  return crypto.subtle.timingSafeEqual(a, b);
}
async function remove(env, player) {
  const { results } = await env.DB.prepare("SELECT board, score, tosses FROM scores WHERE player = ? AND board IN ('all', ?)").bind(player, today(Date.now())).all();
  if (!results.length) return { removed: 0 };
  await env.DB.batch(results.flatMap(r => [env.DB.prepare('DELETE FROM scores WHERE board = ? AND player = ?').bind(r.board, player), ...tallies(env, r.board, r, -1)]));
  lists.clear();
  return { removed: results.length };
}

async function route(request, env) {
  const url = new URL(request.url), at = `${request.method} ${url.pathname}`, now = Date.now();
  if (at === 'GET /admin') return new Response(adminPage, { headers: { 'content-type': 'text/html; charset=utf-8', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'", 'cache-control': 'no-store' } });
  const { success } = await env.LIMITER.limit({ key: request.headers.get('cf-connecting-ip') ?? 'local' });
  if (!success) throw new Refusal(429, '混み合っています。少し待ってからもう一度お試しください。');
  if (at === 'GET /ranking') return Response.json(await ranking(env, url.searchParams.get('period'), request.headers.get('x-player'), now));
  if (at === 'GET /admin/list' || at === 'POST /admin/remove') {
    if (!await isAdmin(env, request)) throw new Refusal(403, 'パスワードが違います。');
    if (at === 'GET /admin/list') return Response.json({ rows: await topList(env, url.searchParams.get('period') === 'all' ? 'all' : today(now), now) });
    return Response.json(await remove(env, String((await request.json()).player)));
  }
  if (at === 'POST /start' || at === 'POST /register') {
    if (Number(request.headers.get('content-length')) > 2000) throw new Refusal(413, 'この記録は登録できません。');
    const body = await request.json().catch(() => null);
    if (!isPlayer(body?.player)) throw new Refusal(400, 'この記録は登録できません。');
    return Response.json(at === 'POST /start' ? await startGame(env, body.player, now) : await register(env, body, now));
  }
  throw new Refusal(404, '見つかりません。');
}

export default {
  async fetch(request, env) {
    const cors = { 'access-control-allow-origin': env.ALLOWED_ORIGIN, 'access-control-allow-headers': 'content-type, x-player', 'access-control-allow-methods': 'GET, POST', 'access-control-max-age': '86400', vary: 'origin' };
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    let response;
    try { response = await route(request, env); } catch (e) {
      if (!(e instanceof Refusal)) console.error(e);
      response = Response.json({ error: e instanceof Refusal ? e.message : 'サーバーでエラーが起きました。' }, { status: e.status ?? 500 });
    }
    for (const [k, v] of Object.entries(cors)) response.headers.set(k, v);
    return response;
  }
};
