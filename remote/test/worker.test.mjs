// Mock tests for the remote Worker (fixture data, in-memory Durable Object). Not a live game test,
// not Cloudflare's runtime. Run: node --test remote/test/*.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { tmpdir, homedir } from 'node:os';
import { join } from 'node:path';
import { makeEnv, call, UPLOAD_TOKEN, READ_TOKEN } from './harness.mjs';
import { advisorSource } from '../scripts/sync-advisor.mjs';

const fixture = JSON.parse(readFileSync(new URL('../../tests/fixtures/player-sample.json', import.meta.url), 'utf8').replace(/^﻿/, ''));
const now = () => Math.floor(Date.now() / 1000);
const live = () => ({ ...structuredClone(fixture), capturedAt: now() });
const history = [{ capturedAt: now() - 60, location: { zone: '贫瘠之地' }, changes: ['level 21 -> 22'] }];

const rpc = (id, method, params) => ({ jsonrpc: '2.0', id, method, ...(params ? { params } : {}) });
async function mcp(env, msg, path = '/mcp', token = READ_TOKEN) {
  const r = await call(env, path, { token, body: msg });
  return { status: r.status, body: r.status === 202 ? null : await r.json() };
}
async function tool(env, name, args) {
  const { body } = await mcp(env, rpc(9, 'tools/call', { name, arguments: args || {} }));
  assert.equal(body.result.isError, false, JSON.stringify(body));
  return JSON.parse(body.result.content[0].text);
}

test('upload requires the upload token', async () => {
  const env = makeEnv();
  assert.equal((await call(env, '/upload', { body: { snapshot: live() } })).status, 401);
  assert.equal((await call(env, '/upload', { token: 'wrong', body: { snapshot: live() } })).status, 401);
  assert.equal((await call(env, '/upload', { token: READ_TOKEN, body: { snapshot: live() } })).status, 401, 'read token cannot upload');
  assert.equal(env.storage.writes, 0);
  const ok = await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: live(), history } });
  assert.equal(ok.status, 200);
  assert.equal((await ok.json()).character, fixture.character.name);
  assert.equal(env.storage.writes, 2, 'two row writes per upload (character + index)');
  assert.equal((await call(env, '/upload', { method: 'GET', token: UPLOAD_TOKEN })).status, 200, 'GET /upload checks the token only');
});

test('mcp requires the read token (header or path)', async () => {
  const env = makeEnv();
  const ping = rpc(1, 'ping');
  assert.equal((await mcp(env, ping, '/mcp', null)).status, 401);
  const r401 = await call(env, '/mcp', { body: ping });
  assert.match(r401.headers.get('www-authenticate'), /^Bearer/);
  assert.equal((await mcp(env, ping, '/mcp', UPLOAD_TOKEN)).status, 401, 'upload token cannot read');
  assert.equal((await mcp(env, ping, '/mcp/wrong-token', null)).status, 401);
  assert.deepEqual((await mcp(env, ping)).body.result, {});
  assert.deepEqual((await mcp(env, ping, `/mcp/${READ_TOKEN}`, null)).body.result, {}, 'token in path works without header');
});

test('server refuses to run without strong, distinct secrets', async () => {
  for (const env of [makeEnv({ READ_TOKEN: undefined }), makeEnv({ UPLOAD_TOKEN: 'short' }), makeEnv({ READ_TOKEN: UPLOAD_TOKEN })]) {
    assert.equal((await call(env, '/mcp', { token: env.READ_TOKEN, body: rpc(1, 'ping') })).status, 503);
    assert.equal((await call(env, '/upload', { token: env.UPLOAD_TOKEN, body: { snapshot: live() } })).status, 503);
  }
});

test('secrets with a trailing newline (piped into wrangler) still match', async () => {
  const env = makeEnv({ UPLOAD_TOKEN: UPLOAD_TOKEN + '\n', READ_TOKEN: READ_TOKEN + '\r\n' });
  assert.equal((await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: live() } })).status, 200);
  assert.deepEqual((await mcp(env, rpc(1, 'ping'))).body.result, {});
});

test('upload validation', async () => {
  const env = makeEnv();
  const bad = async (body) => (await call(env, '/upload', { token: UPLOAD_TOKEN, body })).status;
  assert.equal(await bad('not json{'), 400);
  assert.equal(await bad({}), 400);
  assert.equal(await bad({ snapshot: { ...live(), schemaVersion: 2 } }), 400);
  assert.equal(await bad({ snapshot: { schemaVersion: 1, capturedAt: now() } }), 400);
  assert.equal(await bad({ snapshot: live(), history: 'x' }), 400);
  assert.equal(await bad({ snapshot: { ...live(), character: { level: 22 } } }), 400, 'character needs a name');
  assert.equal(await bad({ snapshot: live(), pad: 'x'.repeat(1024 * 1024) }), 413);
  assert.equal(env.storage.writes, 0);
});

test('MCP protocol over HTTP', async () => {
  const env = makeEnv();
  const init = await mcp(env, rpc(1, 'initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } }));
  assert.equal(init.body.result.protocolVersion, '2025-06-18');
  assert.ok(init.body.result.capabilities.tools && init.body.result.capabilities.prompts);
  assert.equal((await mcp(env, rpc(1, 'initialize', { protocolVersion: '1999-01-01' }))).body.result.protocolVersion, '2025-06-18');
  assert.equal((await mcp(env, { jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const tools = (await mcp(env, rpc(2, 'tools/list'))).body.result.tools;
  assert.deepEqual(tools.map((t) => t.name).sort(), ['get_equipment', 'get_game_profile', 'get_player_context', 'get_quests', 'get_recent_changes', 'list_characters']);
  for (const n of ['get_player_context', 'get_quests', 'get_equipment', 'get_recent_changes']) assert.equal(tools.find((t) => t.name === n).inputSchema.properties.character.type, 'string', `${n} takes character`);
  assert.ok(tools.every((t) => t.annotations.readOnlyHint === true));
  assert.equal((await mcp(env, rpc(3, 'tools/call', { name: 'nope' }))).body.error.code, -32602);
  assert.equal((await mcp(env, rpc(4, 'nope'))).body.error.code, -32601);
  const parse = await call(env, '/mcp', { token: READ_TOKEN, body: '{bad' });
  assert.equal(parse.status, 400);
  assert.equal((await parse.json()).error.code, -32700);
  assert.equal((await call(env, '/mcp', { method: 'GET', token: READ_TOKEN })).status, 405, 'no SSE stream');
  const batch = await mcp(env, [rpc(5, 'ping'), { jsonrpc: '2.0', method: 'notifications/x' }]);
  assert.equal(batch.body.length, 1);
  assert.equal((await call(env, '/other', { token: READ_TOKEN, body: {} })).status, 404);
});

test('what_next prompt is the ADVISOR.md body and in sync', async () => {
  assert.equal(readFileSync(new URL('../src/advisor.js', import.meta.url), 'utf8'), advisorSource(), 'run node remote/scripts/sync-advisor.mjs');
  const env = makeEnv();
  assert.deepEqual((await mcp(env, rpc(1, 'prompts/list'))).body.result.prompts.map((p) => p.name), ['what_next']);
  const text = (await mcp(env, rpc(2, 'prompts/get', { name: 'what_next', arguments: { focus: '升级' } }))).body.result.messages[0].content.text;
  assert.ok(text.includes('get_player_context') && text.includes('游戏顾问') && !text.includes('prompt:start') && text.endsWith('Focus on: 升级'));
  assert.equal((await mcp(env, rpc(3, 'prompts/get', { name: 'x' }))).body.error.code, -32602);
});

test('no upload yet: no fabricated character', async () => {
  const env = makeEnv();
  const ctx = await tool(env, 'get_player_context');
  assert.equal(ctx.status, 'no_data');
  assert.equal(ctx.freshness.stale, true);
  assert.equal(ctx.freshness.summary, 'no snapshot uploaded yet');
  assert.deepEqual((await tool(env, 'get_recent_changes')).changes, []);
  assert.deepEqual((await tool(env, 'list_characters')).characters, []);
});

test('tools return the uploaded snapshot (same fields as mcp-server.ps1)', async () => {
  const env = makeEnv();
  const snap = live();
  snap.quests[0] = { ...snap.quests[0], header: '贫瘠之地', level: 21, objectivesText: '把皮革交给某人。', poi: { mapID: 1413, x: 40, y: 60 } };
  snap.api = { GetQuestLogQuestText: true };
  await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: snap, history } });
  const ctx = await tool(env, 'get_player_context');
  assert.equal(ctx.character.name, fixture.character.name);
  assert.equal(ctx.character.level, fixture.character.level);
  assert.equal(ctx.freshness.stale, false);
  assert.equal(ctx.freshness.summary, 'live');
  assert.equal(ctx.freshness.readerLikelyRunning, true);
  assert.equal(ctx.freshness.staleAfterSeconds, 240);
  assert.equal(ctx.questCount, fixture.quests.length);
  assert.equal(ctx.questLogMayBeIncomplete, fixture.questLogMayBeIncomplete);
  assert.equal(ctx.quests[0].header, '贫瘠之地');
  assert.equal(ctx.quests[0].poi.x, 40);
  assert.ok(!('header' in ctx.quests[1]));
  assert.equal(ctx.questApi.GetQuestLogQuestText, true);
  assert.equal(ctx.equipment.length, fixture.equipment.filter((e) => e && e.id).length);
  assert.deepEqual(ctx.recentChanges[0].changes, ['level 21 -> 22']);
  assert.match(ctx.notice, /game data/);
  const q = await tool(env, 'get_quests', { includeCompletedIds: true });
  assert.equal(q.completedQuestIDs.length, fixture.completedQuestIDs.length);
  assert.ok(!('completedQuestIDs' in await tool(env, 'get_quests')));
  const eq = (await tool(env, 'get_equipment')).equipment;
  assert.equal(eq.length, 19);
  assert.ok(eq.some((e) => e.slotName === 'mainHand' && e.id));
  assert.equal((await tool(env, 'get_recent_changes', { limit: 5 })).changes.length, 1);
});

test('freshness: stale after 4 minutes, silent uploader reported', async () => {
  let env = makeEnv();
  await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: { ...live(), capturedAt: now() - 230 } } });
  assert.equal((await tool(env, 'get_player_context')).freshness.stale, false, '230 s is still fresh');
  env = makeEnv(); // an older snapshot would not replace the newer one (D24), so start empty
  await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: { ...live(), capturedAt: now() - 300 } } });
  let f = (await tool(env, 'get_player_context')).freshness;
  assert.equal(f.stale, true);
  assert.equal(f.readerLikelyRunning, true);
  assert.equal(f.summary, 'game not sending (offline, loading or in combat)');
  // Uploader stopped: last upload 10 minutes ago.
  const key = `char:${fixture.character.name}`;
  const state = await env.storage.get(key);
  state.receivedAt -= 600;
  await env.storage.put(key, state);
  f = (await tool(env, 'get_player_context')).freshness;
  assert.equal(f.readerLikelyRunning, false);
  assert.match(f.summary, /not sending; data is from the last upload/);
  // Historical fixture (capturedAt long ago) is never reported live.
  const env2 = makeEnv();
  await call(env2, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: fixture } });
  assert.equal((await tool(env2, 'get_player_context')).freshness.stale, true);
});

// ---------- D24: player -> character, several devices ----------
const charSnap = (name, realm, capturedAt, level = 22) => ({ ...structuredClone(fixture), capturedAt, character: { ...fixture.character, name, realm, level } });
const up = async (env, snapshot, hist) => {
  const r = await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot, ...(hist ? { history: hist } : {}) } });
  assert.equal(r.status, 200);
  return r.json();
};

test('characters are stored separately; default is the newest snapshot', async () => {
  const env = makeEnv();
  const t = now();
  await up(env, charSnap('Alpha', '', t - 100, 30));
  await up(env, charSnap('Beta', '', t - 10, 12));
  assert.equal(env.objectIds().length, 1, 'one player object (default)');
  assert.deepEqual(env.storage.keys().sort(), ['char:Alpha', 'char:Beta', 'index']);
  let ctx = await tool(env, 'get_player_context');
  assert.equal(ctx.character.name, 'Beta');
  assert.equal(ctx.characterId, 'Beta');
  assert.equal(ctx.characterCount, 2);
  ctx = await tool(env, 'get_player_context', { character: 'alpha' });
  assert.equal(ctx.character.name, 'Alpha', 'name match is case-insensitive');
  assert.equal(ctx.character.level, 30);
  assert.equal((await tool(env, 'get_quests', { character: 'Alpha' })).characterId, 'Alpha');
  const list = await tool(env, 'list_characters');
  assert.equal(list.defaultCharacter, 'Beta');
  assert.deepEqual(list.characters.map((c) => [c.id, c.level, c.default]), [['Beta', 12, true], ['Alpha', 30, false]]);
  assert.equal(list.characters[0].stale, false);
  // Unknown character: no fabricated data, the list instead.
  const miss = await tool(env, 'get_player_context', { character: 'Gamma' });
  assert.equal(miss.status, 'character_not_found');
  assert.equal(miss.characters.length, 2);
  assert.ok(!('character' in miss));
  // Alpha plays again: becomes the default.
  await up(env, charSnap('Alpha', '', t, 31));
  assert.equal((await tool(env, 'get_player_context')).character.level, 31);
});

test('same name on two realms: ids are Name-Realm, a bare name is ambiguous', async () => {
  const env = makeEnv();
  await up(env, charSnap('Same', 'RealmA', now() - 5));
  await up(env, charSnap('Same', 'RealmB', now()));
  assert.deepEqual((await tool(env, 'list_characters')).characters.map((c) => c.id).sort(), ['Same-RealmA', 'Same-RealmB']);
  assert.equal((await tool(env, 'get_player_context', { character: 'Same' })).status, 'ambiguous_character');
  assert.equal((await tool(env, 'get_player_context', { character: 'Same-RealmA' })).character.realm, 'RealmA');
});

test('two devices: history merged and deduplicated, older snapshot does not win', async () => {
  const env = makeEnv();
  const t = now();
  const h = (at, change) => ({ capturedAt: at, location: { zone: 'Z' }, changes: [change] });
  // Device A (played earlier) and device B (now) upload overlapping history.
  await up(env, charSnap('Alpha', '', t - 600, 20), [h(t - 900, 'baseline'), h(t - 700, 'level 19 -> 20')]);
  let r = await up(env, charSnap('Alpha', '', t, 21), [h(t - 700, 'level 19 -> 20'), h(t - 100, 'baseline'), h(t - 50, 'level 20 -> 21')]);
  assert.equal(r.snapshotAccepted, true);
  // Device A is still running and sends a heartbeat with its old snapshot and one extra entry.
  r = await up(env, charSnap('Alpha', '', t - 600, 20), [h(t - 900, 'baseline'), h(t - 700, 'level 19 -> 20'), h(t - 650, 'zone A -> B')]);
  assert.equal(r.snapshotAccepted, false, 'older snapshot is not stored');
  const ctx = await tool(env, 'get_player_context');
  assert.equal(ctx.character.level, 21, 'newest snapshot kept');
  const changes = (await tool(env, 'get_recent_changes', { limit: 200 })).changes.map((e) => e.changes[0]);
  assert.deepEqual(changes, ['baseline', 'level 19 -> 20', 'zone A -> B', 'baseline', 'level 20 -> 21'], 'union, no duplicates, oldest first');
  // Cap: at most 200 entries kept.
  const many = Array.from({ length: 150 }, (_, i) => h(t - 5000 + i, `step ${i}`));
  await up(env, charSnap('Alpha', '', t + 1, 21), many);
  await up(env, charSnap('Alpha', '', t + 2, 21), many.map((e) => ({ ...e, capturedAt: e.capturedAt + 2000 })));
  assert.equal((await tool(env, 'get_recent_changes', { limit: 200 })).changes.length, 200);
  assert.equal((await env.storage.get('char:Alpha')).history.length, 200);
});

test('history entries tagged with another character are dropped', async () => {
  const env = makeEnv();
  await up(env, charSnap('Beta', '', now()), [
    { capturedAt: now() - 30, character: 'Alpha', changes: ['level 5 -> 6'] },
    { capturedAt: now() - 20, character: 'Beta', changes: ['baseline'] },
    { capturedAt: now() - 10, changes: ['untagged (older uploader)'] },
  ]);
  assert.deepEqual((await tool(env, 'get_recent_changes')).changes.map((e) => e.changes[0]), ['baseline', 'untagged (older uploader)']);
});

test('a snapshot from a clock far in the future does not block later uploads', async () => {
  const env = makeEnv();
  await up(env, charSnap('Alpha', '', now() + 3600, 20));
  const r = await up(env, charSnap('Alpha', '', now(), 21));
  assert.equal(r.snapshotAccepted, true);
  assert.equal((await tool(env, 'get_player_context')).character.level, 21);
});

test('data stored before D24 (one `state` key) is migrated, not lost', async () => {
  const env = makeEnv();
  const snap = charSnap('Legacy', '', now() - 20, 22);
  await env.storage.put('state', { snapshot: snap, history: [{ capturedAt: now() - 60, location: null, changes: ['baseline'] }], receivedAt: now() - 20 });
  const ctx = await tool(env, 'get_player_context');
  assert.equal(ctx.character.name, 'Legacy');
  assert.equal(ctx.freshness.stale, false);
  assert.deepEqual(ctx.recentChanges.map((e) => e.changes[0]), ['baseline']);
  assert.deepEqual(env.storage.keys().sort(), ['char:Legacy', 'index']);
  // A later upload of the same character merges into the migrated record.
  await up(env, charSnap('Legacy', '', now(), 23), [{ capturedAt: now() - 5, changes: ['level 22 -> 23'] }]);
  assert.deepEqual((await tool(env, 'get_recent_changes')).changes.map((e) => e.changes[0]), ['baseline', 'level 22 -> 23']);
});

// Game profile (D23): bundled copy of config/game-profile.json, same version check as mcp-server.ps1.
const profileFile = JSON.parse(readFileSync(new URL('../../config/game-profile.json', import.meta.url), 'utf8'));

test('game profile: bundled, version check and what_next summary', async () => {
  const env = makeEnv();
  let gp = await tool(env, 'get_game_profile');
  assert.deepEqual(gp.profile, profileFile, 'bundled profile equals config/game-profile.json (run sync-advisor)');
  assert.equal(gp.versionCheck.status, 'unknown', 'no upload yet: cannot confirm version');
  await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: live() } });
  gp = await tool(env, 'get_game_profile');
  assert.equal(gp.versionCheck.status, 'match');
  assert.equal(gp.versionCheck.warning, null);
  assert.equal((await tool(env, 'get_player_context')).gameProfile.matches, true);
  const init = (await mcp(env, rpc(1, 'initialize', { protocolVersion: '2025-06-18' }))).body.result;
  assert.ok(init.instructions.includes('get_game_profile') && !init.instructions.includes('VERSION WARNING'));
  let text = (await mcp(env, rpc(2, 'prompts/get', { name: 'what_next' }))).body.result.messages[0].content.text;
  assert.ok(text.includes(profileFile.profileId) && text.includes('通用经验，未针对 Forever 验证') && !text.includes('VERSION WARNING'));
  assert.ok(profileFile.facts.every((f) => text.includes(f.fact)));
  // Newer build: still matches, with a note. Other version: clear warning everywhere.
  await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: { ...live(), client: { ...fixture.client, build: '71999' } } } });
  gp = await tool(env, 'get_game_profile');
  assert.equal(gp.versionCheck.status, 'build_differs');
  assert.equal(gp.versionCheck.matches, true);
  await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: { ...live(), client: { ...fixture.client, version: '1.61.0', interface: 16100 } } } });
  gp = await tool(env, 'get_game_profile');
  assert.equal(gp.versionCheck.status, 'mismatch');
  assert.match(gp.versionCheck.warning, /1\.61\.0.*may not fit/);
  assert.ok((await mcp(env, rpc(3, 'initialize', {}))).body.result.instructions.includes('VERSION WARNING'));
  text = (await mcp(env, rpc(4, 'prompts/get', { name: 'what_next' }))).body.result.messages[0].content.text;
  assert.ok(text.includes('VERSION WARNING'));
});

// Parity with the local server: same versionCheck and same what_next text for the same snapshot.
const PWSH = process.env.PWSH || [join(homedir(), '.local/bin/pwsh'), 'pwsh', 'powershell.exe'].find((c) => spawnSync(c, ['-NoProfile', '-Command', '1'], { timeout: 30000 }).status === 0);
test('game profile output matches mcp-server.ps1', { skip: !PWSH && 'PowerShell not found; set PWSH' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lcb-parity-'));
  try {
    for (const client of [fixture.client, { ...fixture.client, build: '71999', locale: 'enUS' }, { ...fixture.client, version: '1.61.0', interface: 16100 }]) {
      const snap = { ...live(), client };
      const player = join(dir, 'player.json');
      writeFileSync(player, JSON.stringify(snap));
      const reqs = [rpc(1, 'initialize', { protocolVersion: '2025-06-18' }), rpc(2, 'tools/call', { name: 'get_game_profile', arguments: {} }), rpc(3, 'prompts/get', { name: 'what_next' })];
      const out = spawnSync(PWSH, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', new URL('../../mcp-server.ps1', import.meta.url).pathname, '-PlayerPath', player],
        { input: reqs.map((r) => JSON.stringify(r)).join('\n') + '\n', encoding: 'utf8', timeout: 60000 }).stdout;
      const local = Object.fromEntries(out.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).map((m) => [m.id, m]));
      const env = makeEnv();
      await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: snap } });
      const remote = { 2: await tool(env, 'get_game_profile'), 3: (await mcp(env, reqs[2])).body.result.messages[0].content.text };
      assert.deepEqual(remote[2].versionCheck, JSON.parse(local[2].result.content[0].text).versionCheck, `versionCheck for ${JSON.stringify(client)}`);
      assert.equal(remote[3], local[3].result.messages[0].content.text, 'what_next text identical');
    }
  } finally { rmSync(dir, { recursive: true, force: true }); }
});

// Batch 1 (D26): same experience/money/bags/skills/talents output locally and remotely,
// including one-element and empty arrays (PowerShell unrolls those unless guarded).
const BATCH1 = ['experience', 'money', 'bindLocation', 'bags', 'skills', 'skillsMayBeIncomplete', 'professions', 'talents'];
test('batch 1 fields match mcp-server.ps1', { skip: !PWSH && 'PowerShell not found; set PWSH' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'lcb-parity1-'));
  try {
    const full = { ...live(), experience: { xp: 1200, xpMax: 9800, rested: 4000 }, money: 1234567, bindLocation: '十字路口',
      bags: { slots: 80, free: 3, questItems: [{ id: 5000, name: '任务物品', count: 3, questID: 123 }], consumables: [], junk: { count: 0, stacks: 0 } },
      skills: [{ header: '专业', name: '采矿', rank: 75, maxRank: 150, abandonable: true }], skillsMayBeIncomplete: true,
      professions: [{ slot: 1, name: '采矿', rank: 75, maxRank: 150 }],
      talents: { tabs: [{ name: '奥术', pointsSpent: 0 }, { name: '火焰', pointsSpent: 0 }, { name: '冰霜', pointsSpent: 11 }], pointsSpent: 11, unspent: 2, groups: 1, activeGroup: 1 } };
    for (const snap of [live(), full, { ...full, money: 0, experience: { xp: 5, xpMax: 100, rested: null } }]) {
      const player = join(dir, 'player.json');
      writeFileSync(player, JSON.stringify(snap));
      const reqs = [rpc(1, 'initialize', { protocolVersion: '2025-06-18' }), rpc(2, 'tools/call', { name: 'get_player_context', arguments: {} })];
      const out = spawnSync(PWSH, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', new URL('../../mcp-server.ps1', import.meta.url).pathname, '-PlayerPath', player],
        { input: reqs.map((r) => JSON.stringify(r)).join('\n') + '\n', encoding: 'utf8', timeout: 60000 }).stdout;
      const local = JSON.parse(out.split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l)).find((m) => m.id === 2).result.content[0].text);
      const env = makeEnv();
      await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: snap } });
      const remote = await tool(env, 'get_player_context');
      for (const k of BATCH1) assert.deepEqual(remote[k], local[k], `${k} identical`);
    }
    const env = makeEnv();
    await call(env, '/upload', { token: UPLOAD_TOKEN, body: { snapshot: full } });
    assert.deepEqual((await tool(env, 'get_player_context')).money, { copper: 1234567, text: '123g 45s 67c' });
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
