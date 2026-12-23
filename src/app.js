import {
  addDays, googleCalendarUrl, ics, judge, message, readState, weekShort, writeState,
  MONTH_CHOICES, OTHER, TYPES, WEEKS_PER_MONTH,
} from './lib/core.mjs';
import { ruleHtml, sinceHtml, stampName, ticketsHtml, verdictHtml, whyHtml } from './lib/render.mjs';

const $ = (id) => document.getElementById(id);
const STALE_DAYS = 9; // a new edition every Sunday, fetched on Monday


// Make each blank as wide as what is in it.
function fit(el) {
  const text = el.tagName === 'SELECT' ? el.options[el.selectedIndex]?.text ?? '' : el.value;
  const ctx = (fit.canvas ??= document.createElement('canvas')).getContext('2d');
  const style = getComputedStyle(el);
  ctx.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const extra = el.tagName === 'SELECT' ? 30 : 14;
  el.style.width = `${Math.ceil(ctx.measureText(text || '00').width) + extra}px`;
}

function start() {
  const { question, snapshot, root } = JSON.parse($('data').textContent);
  const state = readState(new URLSearchParams(location.search), question, snapshot);
  const latest = snapshot?.weeks?.at(-1)?.week ?? null;
  const form = $('sentence');
  const { place, type, months, monthly, remote } = form.elements;
  const stop = $('stop');

  place.value = state.place;
  type.value = state.type;
  months.value = String(state.months);
  monthly.value = String(state.monthly);
  if (remote) remote.checked = state.remote;

  const pageUrl = (since) => `${location.origin}${location.pathname}?${writeState(state, since)}`;

  function draw() {
    stop.max = String(state.months * WEEKS_PER_MONTH);
    stop.value = String(state.stop);
    $('stop-value').textContent = state.stop === 0 ? '시작 전' : `${state.stop}주`;
    $('verdict').innerHTML = verdictHtml(question, snapshot, state);
    $('tickets').innerHTML = ticketsHtml(state);
    $('why').innerHTML = whyHtml(question, snapshot, state);
    $('rule').innerHTML = ruleHtml(state);
    $('since').innerHTML = sinceHtml(question, snapshot, state);
    $('sms').value = message({ ...state, label: question.label, monthly: state.monthly * 10_000 });
    $('type-particle').textContent = state.type === 'tutor' ? '께' : '에';
    $('remote-row').hidden = state.type === 'platform';
    $('copy-status').textContent = '';
    for (const el of [form.elements.category, place, type, months, monthly]) fit(el);
  }

  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', (e) => {
    const el = e.target;
    if (el.name === 'category') {
      const q = new URLSearchParams({ t: state.type, m: String(state.months), w: String(state.monthly) });
      location.href = `${root}q/${encodeURIComponent(el.value)}/?${q}`;
      return;
    }
    if (el.name === 'monthly') {
      const n = Number(el.value);
      const ok = Number.isInteger(n) && n >= 1 && n <= 1000;
      $('amount-error').hidden = ok;
      el.setAttribute('aria-invalid', String(!ok));
      fit(el);
      if (!ok) return;
      state.monthly = n;
    }
    if (el.name === 'place') state.place = el.value;
    if (el.name === 'type' && el.value in TYPES) state.type = el.value;
    if (el.name === 'months' && MONTH_CHOICES.includes(Number(el.value))) {
      state.months = Number(el.value);
      state.stop = Math.min(state.stop, state.months * WEEKS_PER_MONTH);
    }
    if (el.name === 'remote') state.remote = el.checked;
    history.replaceState(null, '', `?${writeState(state, state.since)}`);
    draw();
  });

  stop.addEventListener('input', () => {
    state.stop = Number(stop.value);
    $('stop-value').textContent = state.stop === 0 ? '시작 전' : `${state.stop}주`;
    $('tickets').innerHTML = ticketsHtml(state);
  });

  function calendarEvent() {
    const today = new Date();
    const ymd = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
    const v = judge(snapshot, question.aliases, state.place);
    const name = state.place === OTHER ? '목록에 없는 곳' : state.place;
    return {
      date: addDays(ymd, 28),
      title: `몇 달 끊을까: ${question.label} 추천 다시 확인`,
      details: `${name} · ${latest ? weekShort(latest) : ''} 판정: ${stampName(v.kind)}. 아래 주소를 열면 달라진 점이 먼저 보여요.`,
      url: pageUrl(latest),
    };
  }

  $('ics').addEventListener('click', () => {
    const stamp = new Date().toISOString().replace(/[-:]|\.\d{3}/g, '');
    const blob = new Blob([ics({ ...calendarEvent(), stamp })], { type: 'text/calendar;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = 'check-again.ics';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    $('calendar-status').textContent = `${calendarEvent().date} 일정 파일을 만들었어요. 열어서 달력에 저장하세요.`;
  });
  $('gcal').addEventListener('click', () => {
    window.open(googleCalendarUrl(calendarEvent()), '_blank', 'noopener');
  });

  $('copy').addEventListener('click', async () => {
    const box = $('sms');
    let ok = false;
    try {
      // Some in-app browsers never answer the permission request, so do not wait for ever.
      await Promise.race([
        navigator.clipboard.writeText(box.value),
        new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 1500)),
      ]);
      ok = true;
    } catch {
      box.focus();
      box.select();
      box.setSelectionRange(0, box.value.length);
      ok = document.execCommand('copy');
    }
    $('copy-status').textContent = ok ? '복사했어요. 문자에 붙여 넣으세요.' : '복사하지 못했어요. 위 글을 길게 눌러 복사하세요.';
  });

  if (latest) {
    const age = (Date.now() - Date.parse(`${latest}T00:00:00+09:00`)) / 86_400_000;
    if (age > STALE_DAYS) {
      $('stale').textContent = `새 측정을 가져오지 못해 ${weekShort(latest)} 저장본을 보여 드려요.`;
      $('stale').hidden = false;
    }
  }

  document.documentElement.classList.add('ready');
  draw();
}

try {
  start();
} catch (err) {
  console.error(err);
  document.getElementById('broken').hidden = false;
}

