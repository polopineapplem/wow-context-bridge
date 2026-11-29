// Cloudflare Worker: snapshot upload + read-only remote MCP (streamable HTTP, JSON responses).
// Storage (D24): one SQLite-backed Durable Object per player (only 'default' for now), holding one
// snapshot + merged history per character and a small index (two row writes per upload).
// Secrets (set with `wrangler secret put`, never in the repo): UPLOAD_TOKEN, READ_TOKEN.
import { handleRpc, parseUpload, mergeCharacter, selectCharacter, characterId, characterMeta, MAX_UPLOAD_BYTES, PLAYER_ID } from './core.js';

const MIN_TOKEN_LENGTH = 32;
const JSON_HEADERS = { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' };

const json = (obj, status = 200, extra = {}) => new Response(JSON.stringify(obj), { status, headers: { ...JSON_HEADERS, ...extra } });
const nowSeconds = () => Math.floor(Date.now() / 1000);

function safeEqual(a, b) {
  const enc = new TextEncoder();
  const x = enc.encode(a), y = enc.encode(b);
  let d = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) d |= (x[i] | 0) ^ (y[i] | 0);
  return d === 0;
}

// Returns null when the two secrets are usable, else a short reason.
// Secrets piped into `wrangler secret put` may carry a trailing newline.
const secret = (v) => (typeof v === 'string' ? v.trim() : v);

function configProblem(env) {
  const u = secret(env.UPLOAD_TOKEN), r = secret(env.READ_TOKEN);
  if (typeof u !== 'string' || u.length < MIN_TOKEN_LENGTH) return 'UPLOAD_TOKEN secret missing or shorter than 32 characters';
  if (typeof r !== 'string' || r.length < MIN_TOKEN_LENGTH) return 'READ_TOKEN secret missing or shorter than 32 characters';
  if (u === r) return 'UPLOAD_TOKEN and READ_TOKEN must differ';
  return null;
}

function bearer(request) {
  const h = request.headers.get('authorization') || '';
  const m = /^Bearer\s+(\S+)\s*$/i.exec(h);
  return m ? m[1] : null;
}

const unauthorized = () => json({ error: 'unauthorized' }, 401, { 'www-authenticate': 'Bearer realm="wow-context-bridge"' });

// Every token belongs to the one player for now. Multi-user later: map each token to its own
// player id here; the Durable Object name 'default' stays the first player's (no data migration).
function store(env, player = PLAYER_ID) {
  return env.CONTEXT.get(env.CONTEXT.idFromName(player));
}

async function loadView(env, selector) {
  const q = selector ? `?character=${encodeURIComponent(selector)}` : '';
  const res = await store(env).fetch(`https://store/get${q}`);
  if (!res.ok) throw new Error(`storage read failed (${res.status})`);
  return res.json();
}

async function handleUpload(request, env) {
  const token = bearer(request);
  if (!token || !safeEqual(token, secret(env.UPLOAD_TOKEN))) return unauthorized();
  if (request.method === 'GET') return json({ ok: true, message: 'upload token accepted' }); // used by configure-remote -Check
  if (request.method !== 'POST') return json({ error: 'method not allowed' }, 405, { allow: 'GET, POST' });
  const declared = Number(request.headers.get('content-length') || 0);
  if (declared > MAX_UPLOAD_BYTES) return json({ error: 'payload too large' }, 413);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_UPLOAD_BYTES) return json({ error: 'payload too large' }, 413);
  let body;
  try { body = JSON.parse(text); } catch { return json({ error: 'invalid JSON' }, 400); }
  const now = nowSeconds();
  const parsed = parseUpload(body, now);
  if (parsed.error) return json({ error: parsed.error }, 400);
  const res = await store(env).fetch('https://store/put', { method: 'POST', body: JSON.stringify(parsed.upload) });
  if (!res.ok) return json({ error: 'storage write failed' }, 502);
  const r = await res.json();
  return json({ ok: true, receivedAt: now, character: parsed.upload.id, snapshotAccepted: r.accepted });
}

async function handleMcp(request, env, pathToken) {
  const token = pathToken ?? bearer(request);
  if (!token || !safeEqual(token, secret(env.READ_TOKEN))) return unauthorized();
  if (request.method !== 'POST') return json({ error: 'method not allowed; this server has no SSE stream' }, 405, { allow: 'POST' });
  let msg;
  try { msg = JSON.parse(await request.text()); } catch { return json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } }, 400); }
  const cache = new Map();
  const load = async (selector) => {
    const k = selector || '';
    if (!cache.has(k)) cache.set(k, await loadView(env, selector));
    return cache.get(k);
  };
  const now = nowSeconds();
  if (Array.isArray(msg)) {
    const out = [];
    for (const m of msg) { const r = await handleRpc(m, load, now); if (r) out.push(r); }
    return out.length ? json(out) : new Response(null, { status: 202 });
  }
  const r = await handleRpc(msg, load, now);
  return r ? json(r) : new Response(null, { status: 202 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    if (path === '/') {
      return new Response('wow-context-bridge remote MCP (read-only). See the project README.\n', { headers: { 'content-type': 'text/plain; charset=utf-8' } });
    }
    const isUpload = path === '/upload';
    const mcpMatch = /^\/mcp(?:\/([^/]+))?$/.exec(path);
    if (!isUpload && !mcpMatch) return json({ error: 'not found' }, 404);
    const problem = configProblem(env);
    if (problem) return json({ error: 'server not configured', detail: problem }, 503);
    try {
      if (isUpload) return await handleUpload(request, env);
      return await handleMcp(request, env, mcpMatch[1] !== undefined ? decodeURIComponent(mcpMatch[1]) : null);
    } catch (e) {
      return json({ error: 'internal error' }, 500);
    }
  },
};

// SQLite-backed Durable Object (the only kind on the Workers Free plan). Key-value API:
// each put is billed as one row written. Read-modify-write is safe here: storage calls hold the
// object's input gate, so two uploads (two devices) never interleave.
const charKey = (id) => `char:${id}`;

export class ContextStore {
  constructor(ctx, env) {
    this.storage = ctx.storage;
    this.migrated = false;
  }

  // Before D24 everything was one key `state` = { snapshot, history, receivedAt }. Move it once.
  async migrate() {
    if (this.migrated) return;
    const legacy = await this.storage.get('state');
    if (legacy && legacy.snapshot && legacy.snapshot.character) {
      const id = characterId(legacy.snapshot.character);
      if (id) {
        const index = (await this.storage.get('index')) ?? { characters: {} };
        const existing = await this.storage.get(charKey(id));
        const { stored, accepted } = existing
          ? mergeCharacter(existing, { ...legacy, id })
          : { stored: { snapshot: legacy.snapshot, history: legacy.history || [], receivedAt: legacy.receivedAt }, accepted: true };
        await this.storage.put(charKey(id), stored);
        if (accepted) { index.characters[id] = characterMeta(id, stored); await this.storage.put('index', index); }
      }
    }
    if (legacy !== undefined) await this.storage.delete('state');
    this.migrated = true;
  }

  async fetch(request) {
    const url = new URL(request.url);
    await this.migrate();
    if (url.pathname === '/get') {
      const index = (await this.storage.get('index')) ?? { characters: {} };
      const sel = selectCharacter(index, url.searchParams.get('character'));
      const stored = sel.id ? ((await this.storage.get(charKey(sel.id))) ?? null) : null;
      return json({ stored, characters: Object.values(index.characters), selected: sel.id ?? null, defaultId: sel.defaultId, error: sel.error ?? null });
    }
    if (url.pathname === '/put' && request.method === 'POST') {
      const up = await request.json();
      const prev = (await this.storage.get(charKey(up.id))) ?? null;
      const { stored, accepted } = mergeCharacter(prev, up);
      await this.storage.put(charKey(up.id), stored);
      if (accepted) {
        const index = (await this.storage.get('index')) ?? { characters: {} };
        index.characters[up.id] = characterMeta(up.id, stored);
        await this.storage.put('index', index);
      }
      return json({ ok: true, accepted });
    }
    return json({ error: 'not found' }, 404);
  }
}
