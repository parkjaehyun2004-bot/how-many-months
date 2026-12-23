import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { sinceHtml } from '../lib/render.mjs';
import { build } from '../scripts/build.mjs';
import { addDays } from '../lib/core.mjs';

const questions = JSON.parse(await readFile(new URL('../config/questions.json', import.meta.url), 'utf8'));

test('every page carries the required lines and no key', async () => {
  const out = await mkdtemp(join(tmpdir(), 'site-'));
  try {
    await build({ out, site: 'https://example.test' });
    for (const q of questions) {
      const html = await readFile(join(out, 'q', q.path, 'index.html'), 'utf8');
      assert.match(html, /AI 추천 순서는 교육 품질 순위가 아닙니다\./);
      assert.match(html, /출처: GenRank\.com/);
      assert.match(html, /주차\(\d+월 \d+일 시작 주\) 측정|측정 자료 없음/);
      assert.doesNotMatch(html, /<table|<canvas|type="search"|grk_/);
    }
    assert.ok((await readdir(out)).includes('404.html'));
  } finally {
    await rm(out, { recursive: true, force: true });
  }
});

test('a return visit does not report missing data as a changed verdict', () => {
  const weeks = Array.from({ length: 13 }, (_, i) => ({
    week: addDays('2026-10-25', i * 7),
    version: '7.2',
    answers: [{ ai: 'a', weight: 1, names: ['x'] }],
  }));
  const q = { aliases: {} };
  assert.match(sinceHtml(q, { weeks }, { place: 'x', since: '2026-11-22' }), /견줄 판정이 없어요/);
  assert.match(sinceHtml(q, { weeks }, { place: 'x', since: '2026-12-20' }), /그대로예요/);
  assert.match(sinceHtml(q, { weeks }, { place: 'x', since: '2027-01-17' }), /새 측정이 아직 없어요/);
});
