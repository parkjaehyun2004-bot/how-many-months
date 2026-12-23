import { test } from 'node:test';
import assert from 'node:assert/strict';
import { addDays, ics, judge, message, rankWeek, readState, refund, survivors, weekNumber, won, OTHER } from '../lib/core.mjs';
import { esc, verdictHtml } from '../lib/render.mjs';

const AIS = ['a', 'b', 'c', 'd', 'e', 'f'];
// said: { name: how many of the six AIs named it }
function week(date, said, version = '7.2') {
  return { week: date, version, answers: AIS.map((ai, i) => ({ ai, weight: 1 / 6, names: Object.keys(said).filter((n) => said[n] > i) })) };
}
const dates = Array.from({ length: 9 }, (_, i) => addDays('2026-10-25', i * 7));
const snap = (fn) => ({ slug: 's', question: 'q', weeks: dates.map((d, i) => week(d, fn(i))) });
const fillers = Object.fromEntries(Array.from({ length: 10 }, (_, i) => [`f${i}`, 3]));

test('week labels follow the ISO week of the Monday, across a 53-week year', () => {
  assert.deepEqual(weekNumber('2026-10-25'), { year: 2026, week: 44 });
  assert.deepEqual(weekNumber('2026-12-20'), { year: 2026, week: 52 });
  assert.deepEqual(weekNumber('2026-12-27'), { year: 2026, week: 53 });
  assert.deepEqual(weekNumber('2027-01-03'), { year: 2027, week: 1 });
});

test('an AI naming one place twice through an alias counts once', () => {
  const w = { answers: [{ weight: 1, names: ['콴다', '콴다과외'] }] };
  assert.deepEqual(rankWeek(w, { 콴다: '콴다과외' }).map((t) => [t.name, t.mentions]), [['콴다과외', 1]]);
});

test('verdicts', () => {
  const kind = (s, place = 'x') => judge(s, {}, place).kind;
  assert.equal(kind(snap(() => ({ x: 4 }))), 'agree');
  assert.equal(kind(snap(() => ({ x: 3 }))), 'split');
  assert.equal(kind(snap((i) => (i === 4 ? { ...fillers, y: 6 } : { x: 6 }))), 'hold'); // out of the top 10 one week
  assert.equal(kind(snap((i) => (i < 8 ? { x: 6 } : { y: 6 }))), 'flipped');
  assert.equal(kind(snap(() => ({ y: 6 })), OTHER), 'unlisted');
  assert.equal(kind({ weeks: [] }), 'nodata');
  assert.equal(kind({ weeks: snap(() => ({ x: 6 })).weeks.slice(-4) }), 'hold'); // no week 8 weeks back
});

test('flipped wins over split', () => {
  assert.equal(judge(snap((i) => (i < 8 ? { ...fillers, x: 6 } : { ...fillers, x: 1 })), {}, 'x').kind, 'flipped');
});

test('a new major methodology version breaks the comparison, 4.x to 7.x does not', () => {
  const s = snap(() => ({ x: 6 }));
  s.weeks[0].version = '4.0';
  assert.equal(judge(s, {}, 'x').kind, 'agree');
  s.weeks[8].version = '8.0';
  assert.equal(judge(s, {}, 'x').why, 'method');
});

test('survivors counts the places of 8 weeks ago that are still in the top 10', () => {
  const s = snap((i) => (i === 0 ? { a: 6, b: 6, c: 6 } : { a: 6, d: 6 }));
  assert.deepEqual([survivors(s, {}).kept, survivors(s, {}).of], [1, 3]);
});

const M = 300_000;
const back = (months, weeks, extra = {}) => refund({ type: 'tutor', months, monthly: M, weeks, ...extra }).refund;

test('refund: one month boundaries', () => {
  assert.equal(back(1, 0), M);
  assert.equal(back(1, 1), 200_000); // 1/4 done: two thirds back
  assert.equal(back(1, 2), 0); // half done
  assert.equal(back(1, 4), 0);
});

test('refund: the month in progress plus the months not started', () => {
  assert.equal(back(3, 5), 500_000); // the worked example: 20 + 30
  assert.equal(back(3, 4), 600_000);
  assert.equal(back(3, 6), 300_000);
  assert.equal(back(3, 12), 0);
  assert.equal(refund({ type: 'academy', months: 3, monthly: M, weeks: 5 }).lost, 400_000);
});

test('refund: remote lessons return what was not taken, platforms are not calculated', () => {
  assert.equal(back(3, 5, { remote: true }), 525_000);
  assert.equal(refund({ type: 'platform', months: 3, monthly: M, weeks: 1 }), null);
});

test('won', () => {
  assert.equal(won(900_000), '90만 원');
  assert.equal(won(166_666), '16만 6,666원');
  assert.equal(won(0), '0원');
});

test('message matches the kind of seller', () => {
  const base = { label: '수학 과외', months: 3, monthly: M };
  assert.match(message({ ...base, type: 'tutor' }), /개인과외교습자로 신고/);
  assert.match(message({ ...base, type: 'tutor', remote: true }), /원격 수업/);
  assert.doesNotMatch(message({ ...base, type: 'platform' }), /2\/3/);
});

test('calendar file is one all-day event with escaped text', () => {
  const out = ics({ date: '2027-01-20', title: 'a, b', details: 'c;d', url: 'https://x.test/?p=1', stamp: '20261223T000000Z' });
  assert.match(out, /DTSTART;VALUE=DATE:20270120\r\nDTEND;VALUE=DATE:20270121/);
  assert.match(out, /SUMMARY:a\\, b/);
  assert.match(out, /DESCRIPTION:c\\;d\\nhttps/);
});

test('query string is validated', () => {
  const q = { types: ['tutor', 'platform'], aliases: {} };
  const s = readState(new URLSearchParams('t=zzz&m=999&w=-1&p=<script>&since=no'), q, snap(() => ({ x: 6 })));
  assert.deepEqual([s.type, s.months, s.monthly, s.place, s.since], ['tutor', 3, 30, OTHER, null]);
});

test('names from the API are escaped', () => {
  assert.equal(esc('<img onerror="1">'), '&lt;img onerror=&quot;1&quot;&gt;');
  const s = snap(() => ({ '<b>x</b>': 6 }));
  assert.doesNotMatch(verdictHtml({ aliases: {} }, s, { place: '<b>x</b>' }), /<b><b>/);
});
