// One Worker for everything: it serves the site and answers the API.
// Every API request is checked for a valid session, except the PIN screen itself.

import { checkPin, isSixDigits } from '../shared/pin.ts';
import { cleanPatch, type Kind } from './validate.ts';

export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  /** Hash of the 6 digit PIN. A Cloudflare secret, never in the repo. */
  PIN_HASH?: string;
}

const COOKIE = '__Host-pastry';
const YEAR_SECONDS = 365 * 24 * 60 * 60;
const LOCK_MS = 15 * 60 * 1000;
const MAX_TRIES = 5;
const MAX_PHOTO_BYTES = 300_000;
const MAX_SYNC_BYTES = 400_000;
const ID = /^[a-z0-9][a-z0-9-]{0,62}$/;
const TABLES: Record<Kind, string> = { ingredient: 'ingredients', pastry: 'pastries' };

const SAFE_HEADERS: Record<string, string> = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow, noarchive',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
};

function json(body: unknown, status = 200, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...SAFE_HEADERS, ...extra },
  });
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

function readCookie(request: Request): string | null {
  const header = request.headers.get('Cookie') ?? '';
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === COOKIE) return rest.join('=');
  }
  return null;
}

async function hasSession(request: Request, env: Env): Promise<boolean> {
  const token = readCookie(request);
  if (!token || token.length < 20 || token.length > 200) return false;
  const row = await env.DB.prepare('SELECT 1 AS ok FROM sessions WHERE token_hash = ? AND expires_at > ?')
    .bind(await sha256Hex(token), Date.now())
    .first();
  return row != null;
}

async function login(request: Request, env: Env): Promise<Response> {
  if (!env.PIN_HASH) return json({ error: 'no-pin' }, 503);
  const body = (await request.json().catch(() => null)) as { pin?: unknown } | null;
  const pin = typeof body?.pin === 'string' ? body.pin : '';
  if (!isSixDigits(pin)) return json({ error: 'wrong', triesLeft: null }, 400);

  const now = Date.now();
  // Count the try before checking it, so many tries at once cannot slip past the limit.
  const guard = await env.DB.prepare(
    'UPDATE login_guard SET fails = fails + 1 WHERE id = 1 AND locked_until <= ? RETURNING fails',
  )
    .bind(now)
    .first<{ fails: number }>();

  if (!guard) {
    const row = await env.DB.prepare('SELECT locked_until FROM login_guard WHERE id = 1').first<{ locked_until: number }>();
    const left = Math.max(0, (row?.locked_until ?? now) - now);
    return json({ error: 'locked', minutes: Math.max(1, Math.ceil(left / 60000)) }, 429);
  }

  const lock = () => env.DB.prepare('UPDATE login_guard SET fails = 0, locked_until = ? WHERE id = 1').bind(now + LOCK_MS).run();

  if (guard.fails > MAX_TRIES) {
    await lock();
    return json({ error: 'locked', minutes: 15 }, 429);
  }

  if (!(await checkPin(pin, env.PIN_HASH))) {
    if (guard.fails >= MAX_TRIES) {
      await lock();
      return json({ error: 'locked', minutes: 15 }, 429);
    }
    return json({ error: 'wrong', triesLeft: MAX_TRIES - guard.fails }, 401);
  }

  const tokenBytes = crypto.getRandomValues(new Uint8Array(32));
  const token = btoa(String.fromCharCode(...tokenBytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '');
  await env.DB.batch([
    env.DB.prepare('UPDATE login_guard SET fails = 0 WHERE id = 1'),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at <= ?').bind(now),
    env.DB.prepare('INSERT INTO sessions (token_hash, created_at, expires_at) VALUES (?, ?, ?)').bind(
      await sha256Hex(token),
      now,
      now + YEAR_SECONDS * 1000,
    ),
  ]);
  return json({ ok: true }, 200, {
    'Set-Cookie': `${COOKIE}=${token}; Path=/; Max-Age=${YEAR_SECONDS}; HttpOnly; Secure; SameSite=Strict`,
  });
}

interface Row {
  id: string;
  data: string;
  field_ts: string;
}

async function readState(env: Env) {
  const [ingredients, pastries] = await env.DB.batch<Row>([
    env.DB.prepare('SELECT id, data FROM ingredients'),
    env.DB.prepare('SELECT id, data FROM pastries'),
  ]);
  const unpack = (rows: Row[]) => rows.map((r) => ({ ...(JSON.parse(r.data) as object), id: r.id }));
  return { ingredients: unpack(ingredients.results), pastries: unpack(pastries.results), serverTime: Date.now() };
}

interface Op {
  kind: Kind;
  key: string;
  patch: Record<string, unknown>;
  ts: number;
}

/**
 * Apply changes from a device. Each field keeps the time it last changed, and
 * a change only lands if it is newer than what is there. So a phone that was
 * offline for a day cannot undo something newer from the iPad.
 */
async function sync(request: Request, env: Env): Promise<Response> {
  const text = await request.text();
  if (text.length > MAX_SYNC_BYTES) return json({ error: 'too-big' }, 413);
  let body: { ops?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return json({ error: 'bad-request' }, 400);
  }
  const ops = Array.isArray(body.ops) ? (body.ops as Op[]) : [];
  const now = Date.now();
  const changed: Record<Kind, Map<string, { data: Record<string, unknown>; fieldTs: Record<string, number> }>> = {
    ingredient: new Map(),
    pastry: new Map(),
  };
  const loaded: Partial<Record<Kind, Map<string, Row>>> = {};

  for (const op of ops) {
    if (!op || (op.kind !== 'ingredient' && op.kind !== 'pastry')) continue;
    if (typeof op.key !== 'string' || !ID.test(op.key)) continue;
    const patch = cleanPatch(op.kind, op.patch);
    if (!patch) continue;
    const ts = Math.min(typeof op.ts === 'number' && op.ts > 0 ? op.ts : now, now);

    if (!loaded[op.kind]) {
      const all = await env.DB.prepare(`SELECT id, data, field_ts FROM ${TABLES[op.kind]}`).all<Row>();
      loaded[op.kind] = new Map(all.results.map((r) => [r.id, r]));
    }
    let entry = changed[op.kind].get(op.key);
    if (!entry) {
      const row = loaded[op.kind]!.get(op.key);
      if (row) {
        entry = { data: JSON.parse(row.data), fieldTs: JSON.parse(row.field_ts || '{}') };
      } else {
        // A new record must arrive whole.
        if (typeof patch.name !== 'string') continue;
        entry = { data: {}, fieldTs: {} };
      }
      changed[op.kind].set(op.key, entry);
    }
    for (const [field, value] of Object.entries(patch)) {
      if (ts >= (entry.fieldTs[field] ?? 0)) {
        entry.data[field] = value;
        entry.fieldTs[field] = ts;
      }
    }
  }

  const writes: D1PreparedStatement[] = [];
  for (const kind of ['ingredient', 'pastry'] as const) {
    for (const [id, entry] of changed[kind]) {
      writes.push(
        env.DB.prepare(
          `INSERT INTO ${TABLES[kind]} (id, data, field_ts, updated_at) VALUES (?, ?, ?, ?)
           ON CONFLICT (id) DO UPDATE SET data = excluded.data, field_ts = excluded.field_ts, updated_at = excluded.updated_at`,
        ).bind(id, JSON.stringify(entry.data), JSON.stringify(entry.fieldTs), now),
      );
    }
  }
  if (writes.length > 0) await env.DB.batch(writes);
  return json({ ok: true, state: await readState(env) });
}

async function savePhoto(request: Request, env: Env, id: string): Promise<Response> {
  const mime = (request.headers.get('Content-Type') ?? '').split(';')[0].trim();
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(mime)) return json({ error: 'not-a-photo' }, 415);
  const declared = Number(request.headers.get('Content-Length') ?? '0');
  if (declared > MAX_PHOTO_BYTES) return json({ error: 'too-big' }, 413);
  const bytes = await request.arrayBuffer();
  if (bytes.byteLength === 0) return json({ error: 'empty' }, 400);
  if (bytes.byteLength > MAX_PHOTO_BYTES) return json({ error: 'too-big' }, 413);
  await env.DB.prepare('INSERT OR IGNORE INTO photos (id, mime, bytes, created_at) VALUES (?, ?, ?, ?)')
    .bind(id, mime, bytes, Date.now())
    .run();
  return json({ ok: true });
}

async function sendPhoto(env: Env, id: string): Promise<Response> {
  const row = await env.DB.prepare('SELECT mime, bytes FROM photos WHERE id = ?')
    .bind(id)
    .first<{ mime: string; bytes: ArrayBuffer | number[] }>();
  if (!row) return json({ error: 'not-found' }, 404);
  const bytes = row.bytes instanceof ArrayBuffer ? row.bytes : new Uint8Array(row.bytes).buffer;
  return new Response(bytes, {
    headers: {
      ...SAFE_HEADERS,
      'Content-Type': row.mime,
      // A photo never changes once saved. A new photo gets a new id.
      'Cache-Control': 'private, max-age=31536000, immutable',
    },
  });
}

async function api(request: Request, env: Env, url: URL): Promise<Response> {
  const path = url.pathname;
  const method = request.method;

  if (method !== 'GET' && method !== 'HEAD') {
    // Changes must come from our own pages.
    const origin = request.headers.get('Origin');
    if (origin) {
      const from = new URL(origin).host;
      if (from !== url.host && from !== request.headers.get('Host')) return json({ error: 'forbidden' }, 403);
    }
  }

  if (path === '/api/login' && method === 'POST') return login(request, env);

  const authed = await hasSession(request, env);
  if (path === '/api/session' && method === 'GET') return json({ authed });
  if (!authed) return json({ error: 'pin-needed' }, 401);

  if (path === '/api/state' && method === 'GET') return json(await readState(env));
  if (path === '/api/sync' && method === 'POST') return sync(request, env);

  const photo = /^\/api\/photos\/([a-z0-9][a-z0-9-]{0,62})$/.exec(path);
  if (photo && method === 'PUT') return savePhoto(request, env, photo[1]);
  if (photo && method === 'GET') return sendPhoto(env, photo[1]);

  return json({ error: 'not-found' }, 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith('/api/')) return env.ASSETS.fetch(request);
    try {
      return await api(request, env, url);
    } catch (error) {
      console.error('API error', error);
      return json({ error: 'server' }, 500);
    }
  },
} satisfies ExportedHandler<Env>;
