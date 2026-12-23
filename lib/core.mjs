// Pure logic shared by the build script, the browser and the tests.

const DAY = 86_400_000;
export const LOOKBACK_WEEKS = 8;
export const TOP = 10;

const toTime = (ymd) => Date.parse(`${ymd}T00:00:00Z`);
export const toYmd = (time) => new Date(time).toISOString().slice(0, 10);
export const addDays = (ymd, days) => toYmd(toTime(ymd) + days * DAY);

// A GenRank week starts on Sunday; its label is the ISO week of the Monday after.
export function weekNumber(weekStart) {
  const d = new Date(toTime(weekStart) + DAY);
  const thursday = new Date(d.getTime() + (3 - ((d.getUTCDay() + 6) % 7)) * DAY);
  const year = thursday.getUTCFullYear();
  const week = 1 + Math.floor((thursday.getTime() - Date.UTC(year, 0, 1)) / (7 * DAY));
  return { year, week };
}
export const weekShort = (ws) => `${weekNumber(ws).week}주차`;
export const weekLong = (ws) => {
  const { year, week } = weekNumber(ws);
  const [, m, d] = ws.split('-').map(Number);
  return `${year}년 ${week}주차(${m}월 ${d}일 시작 주)`;
};

export const canonical = (name, aliases = {}) => aliases[name] ?? name;

// One week's order: sum of GenRank weights of the AIs that named it,
// then the sum of weight / position, then the name.
export function rankWeek(week, aliases = {}) {
  const totals = new Map();
  for (const answer of week.answers) {
    const seen = new Set();
    answer.names.forEach((raw, i) => {
      const name = canonical(raw, aliases);
      if (seen.has(name)) return;
      seen.add(name);
      const t = totals.get(name) ?? { name, weight: 0, early: 0, mentions: 0 };
      t.weight += answer.weight;
      t.early += answer.weight / (i + 1);
      t.mentions += 1;
      totals.set(name, t);
    });
  }
  return [...totals.values()].sort(
    (a, b) => b.weight - a.weight || b.early - a.early || a.name.localeCompare(b.name, 'ko'),
  );
}

export const topNames = (week, aliases) => rankWeek(week, aliases).slice(0, TOP).map((t) => t.name);

// GenRank: 7.0 continues 4.x-6.x without a break; a later major number breaks comparison.
const series = (version) => {
  const major = parseInt(version, 10);
  return major >= 4 && major <= 7 ? 4 : major;
};

export function windowFor(snapshot, endWeek) {
  const weeks = snapshot?.weeks ?? [];
  const end = endWeek ? weeks.find((w) => w.week === endWeek) : weeks.at(-1);
  if (!end) return null;
  const startDate = addDays(end.week, -7 * LOOKBACK_WEEKS);
  const inWindow = weeks.filter((w) => w.week >= startDate && w.week <= end.week);
  return { end, past: inWindow.find((w) => w.week === startDate) ?? null, weeks: inWindow, startDate };
}

export function survivors(snapshot, aliases, endWeek) {
  const win = windowFor(snapshot, endWeek);
  if (!win?.past) return null;
  const before = topNames(win.past, aliases);
  const now = new Set(topNames(win.end, aliases));
  return {
    kept: before.filter((n) => now.has(n)).length,
    of: before.length,
    pastWeek: win.past.week,
    week: win.end.week,
    pastAis: win.past.answers.length,
    ais: win.end.answers.length,
  };
}

export function mentionedNames(snapshot, aliases) {
  const win = windowFor(snapshot);
  const names = new Set();
  for (const w of win?.weeks ?? []) for (const t of rankWeek(w, aliases)) names.add(t.name);
  return [...names].sort((a, b) => a.localeCompare(b, 'ko'));
}

export function defaultPlace(snapshot, aliases) {
  const last = snapshot?.weeks?.at(-1);
  return last ? (topNames(last, aliases)[0] ?? '') : '';
}

// kind: agree | split | flipped | hold | unlisted | nodata
export function judge(snapshot, aliases, place, endWeek) {
  const win = windowFor(snapshot, endWeek);
  if (!win) return { kind: 'nodata' };
  const name = canonical(place, aliases);
  const perWeek = win.weeks.map((w) => {
    const ranked = rankWeek(w, aliases);
    const at = ranked.findIndex((t) => t.name === name);
    return { week: w.week, mentions: at < 0 ? 0 : ranked[at].mentions, inTop: at >= 0 && at < TOP };
  });
  const now = perWeek.at(-1);
  const past = win.past ? perWeek[0] : null;
  const facts = {
    week: win.end.week,
    pastWeek: win.past?.week ?? null,
    mentions: now.mentions,
    ais: win.end.answers.length,
    weeksInTop: perWeek.filter((p) => p.inTop).length,
    weeksMeasured: perWeek.length,
    inTopNow: now.inTop,
    inTopPast: past?.inTop ?? null,
  };
  if (!perWeek.some((p) => p.mentions > 0)) return { kind: 'unlisted', ...facts };
  if (new Set(win.weeks.map((w) => series(w.version))).size > 1) return { kind: 'hold', why: 'method', ...facts };
  if (!past) return { kind: 'hold', why: 'short', ...facts };
  if (past.inTop && !now.inTop) return { kind: 'flipped', ...facts };
  if (now.mentions * 2 <= facts.ais) return { kind: 'split', ...facts };
  if (now.mentions * 3 >= facts.ais * 2 && facts.weeksInTop === facts.weeksMeasured) return { kind: 'agree', ...facts };
  return { kind: 'hold', why: 'mixed', ...facts };
}

// ---- Refund -------------------------------------------------------------
// One month is counted as 4 weeks and lessons as evenly spread.
export const WEEKS_PER_MONTH = 4;

// Enforcement Decree of the Hagwon Act, table 4 (academies and private tutors).
// Remote lessons: only the part actually taken is kept.
export function refund({ type, months, monthly, weeks, remote }) {
  if (type === 'platform') return null;
  const totalWeeks = months * WEEKS_PER_MONTH;
  const w = Math.min(Math.max(0, weeks), totalWeeks);
  const total = months * monthly;
  const tickets = [];
  for (let i = 0; i < months; i++) {
    const elapsed = Math.min(Math.max(0, w - i * WEEKS_PER_MONTH), WEEKS_PER_MONTH);
    const share = elapsed / WEEKS_PER_MONTH;
    let back;
    if (elapsed === 0) back = monthly;
    else if (remote) back = monthly * (1 - share);
    else if (share < 1 / 3) back = (monthly * 2) / 3;
    else if (share < 1 / 2) back = monthly / 2;
    else back = 0;
    tickets.push({ month: i + 1, elapsed, refund: Math.floor(back) });
  }
  const back = tickets.reduce((s, t) => s + t.refund, 0);
  return { total, refund: back, lost: total - back, tickets };
}

export function won(amount) {
  const man = Math.floor(amount / 10_000);
  const rest = Math.floor(amount % 10_000);
  if (!man) return `${rest.toLocaleString('ko-KR')}원`;
  return rest ? `${man.toLocaleString('ko-KR')}만 ${rest.toLocaleString('ko-KR')}원` : `${man.toLocaleString('ko-KR')}만 원`;
}

// ---- Message and calendar ----------------------------------------------
export function message({ type, label, months, monthly, remote }) {
  const total = won(months * monthly);
  if (type === 'platform') {
    return [
      `안녕하세요. ${label} ${months}개월(${total}) 결제 전에 환불 조건을 확인하고 싶습니다.`,
      '1) 중간에 해지하면 환불액을 어떻게 계산하나요?',
      '2) 위약금이 있거나, 쓴 기간을 정상가로 다시 계산하나요?',
      '3) 자동 결제인가요? 해지는 어디에서 하나요?',
      '4) 환불까지 며칠 걸리나요?',
    ].join('\n');
  }
  const who = type === 'tutor' ? '선생님' : '원장님';
  const basis = remote
    ? '원격 수업은 실제로 들은 부분만 빼고 환불하는 것이 맞나요?'
    : months > 1
      ? '그만둔 달은 수업 1/3 전이면 2/3, 1/2 전이면 1/2을 돌려주고, 남은 달은 전액 환불되는 것이 맞나요?'
      : '수업 1/3 전이면 2/3, 1/2 전이면 1/2을 돌려주시는 것이 맞나요?';
  return [
    `안녕하세요, ${who}. ${label} ${months}개월 치(${total})를 결제하기 전에 환불 조건을 여쭙니다.`,
    `1) ${basis}`,
    '2) 한 달 수업은 총 몇 시간이고, 환불은 며칠 안에 받을 수 있나요?',
    '3) 1개월씩 결제해도 수업료가 같나요?',
    `4) 교육지원청에 ${type === 'tutor' ? '개인과외교습자로 신고' : '학원(교습소)으로 등록'}되어 있나요?`,
  ].join('\n');
}

const icsText = (s) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const compactDate = (ymd) => ymd.replace(/-/g, '');

export function ics({ date, title, details, url, stamp }) {
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//how-many-months//KO',
    'BEGIN:VEVENT',
    `UID:${stamp}-${compactDate(date)}@how-many-months`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${compactDate(date)}`,
    `DTEND;VALUE=DATE:${compactDate(addDays(date, 1))}`,
    `SUMMARY:${icsText(title)}`,
    `DESCRIPTION:${icsText(`${details}\n${url}`)}`,
    `URL:${url}`,
    'END:VEVENT',
    'END:VCALENDAR',
    '',
  ].join('\r\n');
}

export function googleCalendarUrl({ date, title, details, url }) {
  const q = new URLSearchParams({
    action: 'TEMPLATE',
    text: title,
    dates: `${compactDate(date)}/${compactDate(addDays(date, 1))}`,
    details: `${details}\n${url}`,
  });
  return `https://calendar.google.com/calendar/render?${q}`;
}

// ---- Input --------------------------------------------------------------
export const MONTH_CHOICES = [1, 2, 3, 6, 12];
export const TYPES = { tutor: '개인 과외 선생님', academy: '학원·교습소', platform: '플랫폼·앱' };
export const OTHER = '__other__';

const int = (v, min, max, fallback) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= min && n <= max ? n : fallback;
};

// Query string -> safe state. `monthly` is in units of 10,000 won.
export function readState(params, question, snapshot) {
  const type = question.types.includes(params.get('t')) ? params.get('t') : question.types[0];
  const months = MONTH_CHOICES.includes(Number(params.get('m'))) ? Number(params.get('m')) : 3;
  const monthly = int(params.get('w'), 1, 1000, type === 'platform' ? 3 : 30);
  const names = mentionedNames(snapshot, question.aliases);
  const p = params.get('p');
  const place = p === null ? defaultPlace(snapshot, question.aliases) : names.includes(p) ? p : OTHER;
  const remote = params.has('r') ? params.get('r') === '1' : Boolean(question.remote);
  const since = /^\d{4}-\d{2}-\d{2}$/.test(params.get('since') ?? '') ? params.get('since') : null;
  return { type, months, monthly, place, remote, since, stop: Math.min(5, months * WEEKS_PER_MONTH - 1) };
}

export function writeState(state, since) {
  const q = new URLSearchParams({ p: state.place, t: state.type, m: String(state.months), w: String(state.monthly) });
  if (state.type !== 'platform') q.set('r', state.remote ? '1' : '0');
  if (since) q.set('since', since);
  return q.toString();
}
