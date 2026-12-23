// Weekly collection: GenRank API v2 -> data/snapshot/<slug>.json
// The key is read from GENRANK_API_KEY only. It is never printed or written.
import { readFile, writeFile, rename, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const BASE = 'https://www.genrank.com/api/v2';
const KEEP_WEEKS = 26;
const FETCH_WEEKS = 13; // 8-week comparison + 4-week "since last visit" + 1
const OUT = new URL('../data/snapshot/', import.meta.url);

// Keep only what the verdict needs: no answer text, no citations.
export function compact(result) {
  const weights = new Map(result.models.map((m) => [m.model_id, m.weight]));
  const answers = result.responses
    .filter((r) => r.status !== 'failed')
    .map((r) => ({
      ai: r.model_id,
      weight: weights.get(r.model_id) ?? 0,
      names: [...r.entities].sort((a, b) => a.rank - b.rank).map((e) => e.name),
    }));
  return { week: result.week_start, version: result.methodology_version, answers };
}

export function usable(week) {
  return week.answers.some((a) => a.names.length > 0);
}

export function createClient({ key, fetchImpl = fetch, gapMs = 6500, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) }) {
  let last = 0;
  return async function get(path) {
    for (let attempt = 1; ; attempt++) {
      const wait = last + gapMs - Date.now();
      if (wait > 0) await sleep(wait);
      last = Date.now();
      let res;
      try {
        res = await fetchImpl(BASE + path, {
          headers: { Authorization: `Bearer ${key}` },
          signal: AbortSignal.timeout(30_000),
        });
      } catch (err) {
        if (attempt < 3) continue;
        throw new Error(`GET ${path}: ${err.name}`);
      }
      if (res.ok) return res.json();
      if (res.status === 404) return null;
      const retryAfter = Number(res.headers.get('retry-after'));
      if (res.status === 429 && retryAfter <= 90 && attempt < 3) {
        await sleep((retryAfter || 60) * 1000);
        continue;
      }
      if (res.status >= 500 && attempt < 3) continue;
      throw new Error(`GET ${path}: HTTP ${res.status}`);
    }
  };
}

export async function collect(question, get, weeks, previous) {
  const kept = new Map((previous?.weeks ?? []).map((w) => [w.week, w]));
  const latest = weeks.at(-1);
  let text = previous?.question;
  for (const week of weeks) {
    if (kept.has(week) && week !== latest) continue; // finished weeks do not change
    const result = await get(`/questions/${question.slug}/results?language=ko&week=${week}`);
    if (!result) continue;
    const row = compact(result);
    if (!usable(row)) continue;
    text = result.question.text;
    kept.set(week, row);
  }
  if (!kept.has(latest)) throw new Error(`${question.slug}: no usable answers for ${latest}`);
  const rows = [...kept.values()].sort((a, b) => a.week.localeCompare(b.week)).slice(-KEEP_WEEKS);
  return { slug: question.slug, question: text, weeks: rows };
}

async function readJson(url) {
  try {
    return JSON.parse(await readFile(url, 'utf8'));
  } catch {
    return null;
  }
}

async function main() {
  const key = process.env.GENRANK_API_KEY;
  if (!key) {
    console.error('GENRANK_API_KEY is not set.');
    process.exit(1);
  }
  const questions = await readJson(new URL('../config/questions.json', import.meta.url));
  const get = createClient({ key });
  const runs = await get('/runs?language=ko&weeks=26');
  const weeks = [...new Set(runs.runs.filter((r) => r.status === 'completed' && r.scope === 'national').map((r) => r.week_start))]
    .sort()
    .slice(-FETCH_WEEKS);
  if (!weeks.length) throw new Error('no completed run');

  await mkdir(OUT, { recursive: true });
  let failed = 0;
  for (const q of questions) {
    const file = new URL(`${q.slug}.json`, OUT);
    try {
      const snapshot = await collect(q, get, weeks, await readJson(file));
      const tmp = new URL(`${q.slug}.json.tmp`, OUT);
      await writeFile(tmp, JSON.stringify(snapshot) + '\n');
      await rename(tmp, file);
      console.log(`${q.slug}: ${snapshot.weeks.length} weeks, latest ${snapshot.weeks.at(-1).week}`);
    } catch (err) {
      failed++;
      console.error(`kept the previous copy. ${err.message}`);
    }
  }
  if (failed) process.exit(1);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
