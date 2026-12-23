import { test } from 'node:test';
import assert from 'node:assert/strict';
import { collect, compact, createClient } from '../scripts/fetch.mjs';

const result = (week, names = ['x'], status = 'ok') => ({
  question: { text: 'q' },
  week_start: week,
  methodology_version: '7.2',
  models: [{ model_id: 'a', weight: 1 }],
  responses: [{ model_id: 'a', status, response_text: 'long answer', citations: [{ url: 'u' }], entities: names.map((name, i) => ({ name, rank: i + 1 })) }],
});

test('the stored copy keeps names only, no answer text or citations', () => {
  assert.doesNotMatch(JSON.stringify(compact(result('2026-12-20'))), /long answer|citations/);
});

test('an empty latest week fails instead of replacing the stored copy', async () => {
  const get = async () => result('2026-12-20', []);
  await assert.rejects(collect({ slug: 's' }, get, ['2026-12-20'], null), /no usable answers/);
});

test('finished weeks are not fetched again', async () => {
  const asked = [];
  const get = async (path) => (asked.push(path), result(path.split('week=')[1]));
  const previous = { weeks: [compact(result('2026-12-13'))] };
  const out = await collect({ slug: 's' }, get, ['2026-12-13', '2026-12-20'], previous);
  assert.equal(asked.length, 1);
  assert.deepEqual(out.weeks.map((w) => w.week), ['2026-12-13', '2026-12-20']);
});

test('errors carry the status and never the key', async () => {
  const key = 'secret-value';
  const get = createClient({ key, gapMs: 0, sleep: async () => {}, fetchImpl: async () => new Response('{}', { status: 401 }) });
  await assert.rejects(get('/runs'), (err) => /HTTP 401/.test(err.message) && !err.message.includes(key));
});

test('a short 429 is waited out', async () => {
  let calls = 0;
  const fetchImpl = async () => (++calls === 1 ? new Response('{}', { status: 429, headers: { 'retry-after': '3' } }) : new Response('{"ok":1}'));
  const get = createClient({ key: 'k', gapMs: 0, sleep: async () => {}, fetchImpl });
  assert.deepEqual(await get('/runs'), { ok: 1 });
});
