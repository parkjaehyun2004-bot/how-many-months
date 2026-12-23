// HTML fragments, rendered at build time and again in the browser.
import { judge, refund, survivors, won, weekShort, weekLong, OTHER, TOP } from './core.mjs';

export const esc = (s) =>
  String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function hookHtml(question, snapshot) {
  const s = survivors(snapshot, question.aliases);
  if (!s) {
    return `<p class="hook">8주 전과 견줄 AI 답변이 아직 모이지 않았어요.</p>`;
  }
  return `<p class="hook">8주 전 AI들이 많이 말한 ${esc(question.label)} <b>${s.of}곳</b> 가운데, 지금도 ${TOP}위 안은 <b>${s.kept}곳</b>이에요.</p>
<p class="basis-line">${weekShort(s.pastWeek)}와 ${weekShort(s.week)}의 답만 각각 센 결과 · <a href="#how">셈법 보기</a></p>`;
}

const STAMP = {
  agree: ['합의 강함', '추천이 8주째 그대로예요', '추천은 흔들리지 않았어요. 품질 보증은 아니니 환불 조건을 확인하고 기간을 정하세요.'],
  split: ['갈림', 'AI 절반 이상은 이곳을 말하지 않았어요', '이 추천만 믿고 길게 끊기엔 근거가 얇아요. 1개월부터 시작하는 편이 안전해요.'],
  flipped: ['뒤집힘', '두 달 전 추천이 지금은 빠졌어요', '1개월만 먼저 끊고 4주 뒤에 다시 확인하세요.'],
  hold: ['판단 보류', '어느 쪽이라고 말하기 어려워요', '추천 기록만으로는 정하지 말고, 1개월부터 시작해 보세요.'],
  unlisted: ['기록 없음', 'AI가 말하지 않은 곳이에요', '나쁜 곳이라는 뜻은 아니에요. 추천 기록이 없으니 환불 조건을 더 꼼꼼히 보세요.'],
  nodata: ['자료 없음', '아직 모은 AI 답변이 없어요', '환불 계산과 문자 복사는 그대로 쓸 수 있어요.'],
};
export const stampName = (kind) => STAMP[kind][0];

function reason(v) {
  if (v.kind === 'nodata') return '';
  if (v.kind === 'unlisted') return `최근 ${v.weeksMeasured}주 답변에서 이 이름을 찾지 못했어요.`;
  const said = v.mentions ? `이번 주 AI ${v.ais}곳 중 ${v.mentions}곳이 말했어요.` : `이번 주 AI ${v.ais}곳 모두 말하지 않았어요.`;
  const stayed = `측정한 ${v.weeksMeasured}주 중 ${v.weeksInTop}주 ${TOP}위 안.`;
  const why = v.why === 'method' ? ' 그사이 측정 방법이 크게 바뀌어 견줄 수 없어요.' : v.why === 'short' ? ' 8주 전 자료가 없어요.' : '';
  return `${said} ${stayed}${why}`;
}

export function verdictHtml(question, snapshot, state) {
  const v = judge(snapshot, question.aliases, state.place);
  const [name, line] = STAMP[v.kind];
  const place = state.place === OTHER ? '목록에 없는 곳' : state.place;
  return `<div class="verdict verdict-${v.kind}">
<p class="stamp">${name}</p>
<div><p class="who">${esc(place || '고른 곳')}</p><h2>${line}</h2></div>
</div>`;
}

export function whyHtml(question, snapshot, state) {
  const v = judge(snapshot, question.aliases, state.place);
  const text = reason(v);
  return `<div class="verdict-why verdict-${v.kind}">
${text ? `<p class="why">${text}</p>` : ''}
<p class="advice">${STAMP[v.kind][2]}</p>
</div>`;
}

export function ticketsHtml(state) {
  const r = refund({ ...state, monthly: state.monthly * 10_000, weeks: state.stop });
  if (!r) {
    return `<ol class="tickets">${Array.from({ length: state.months }, (_, i) => `<li class="ticket unknown"><span class="no">${i + 1}개월</span><span class="amt">약관 확인</span></li>`).join('')}</ol>
<p class="sum"><b>환불액을 계산하지 않아요.</b> 플랫폼과 앱은 업체마다 약관이 달라요. 결제 전에 아래 문자로 물어보세요.</p>`;
  }
  const items = r.tickets
    .map((t) => {
      const cls = t.elapsed === 0 ? 'fresh' : t.refund ? 'partial' : 'used';
      const amt = t.refund ? `<span class="amt">${won(t.refund)}</span><span class="tag">환불</span>` : `<span class="amt">환불 없음</span>`;
      return `<li class="ticket ${cls}"><span class="no">${t.month}개월</span>${amt}</li>`;
    })
    .join('');
  const when = state.stop === 0 ? '시작 전에 그만두면' : state.stop >= state.months * 4 ? '끝까지 다니면' : `${state.stop}주 다니고 그만두면`;
  return `<ol class="tickets">${items}</ol>
<p class="sum" aria-live="polite">${when} <b>${won(r.total)}</b> 중 <b class="back">${won(r.refund)}</b>을 돌려받아요.</p>`;
}

export function ruleHtml(state) {
  if (state.type === 'platform') return '';
  const rule = state.remote
    ? '원격 수업: 실제로 들은 부분만 빼고 환불'
    : '그만둔 달: 총 교습시간의 1/3 전 2/3, 1/2 전 1/2, 이후 없음 · 시작 안 한 달: 전액';
  return `<p class="rule">${rule}. 사유가 생기고 5일 안에 돌려줘야 해요. 한 달을 4주, 수업이 고르게 있다고 보고 계산했어요.
<a href="https://easylaw.go.kr/CSP/CnpClsMainBtr.laf?csmSeq=1140&amp;ccfNo=4&amp;cciNo=2&amp;cnpClsNo=1" rel="noopener" target="_blank">교습비 반환기준 보기</a>${state.type === 'tutor' ? '<br>신고 대상이 아닌 과외(예: 대학생 과외)는 이 기준이 그대로 적용되는지 따로 확인하세요.' : ''}</p>`;
}

// 로 / 으로
const toParticle = (word) => {
  const final = (word.charCodeAt(word.length - 1) - 0xac00) % 28;
  return final === 0 || final === 8 ? '로' : '으로';
};

export function sinceHtml(question, snapshot, state) {
  if (!state.since || !snapshot?.weeks?.length) return '';
  const latest = snapshot.weeks.at(-1).week;
  if (state.since >= latest) {
    return `<aside class="since">지난번에 본 ${weekShort(state.since)} 뒤로 새 측정이 아직 없어요.</aside>`;
  }
  const before = judge(snapshot, question.aliases, state.place, state.since);
  const now = judge(snapshot, question.aliases, state.place);
  if (before.kind === 'nodata') {
    return `<aside class="since">지난번(${weekShort(state.since)}) 자료는 보관 기간이 지났어요. 아래는 이번 결과예요.</aside>`;
  }
  if (before.why === 'short') {
    return `<aside class="since">지난번(${weekShort(state.since)})에는 8주치 자료가 없어 견줄 판정이 없어요. 아래는 이번 결과예요.</aside>`;
  }
  const changed =
    before.kind === now.kind
      ? `판정은 <b>${stampName(now.kind)}</b> 그대로예요.`
      : `판정이 <b>${stampName(before.kind)}</b>에서 <b>${stampName(now.kind)}</b>${toParticle(stampName(now.kind))} 바뀌었어요.`;
  return `<aside class="since"><p>지난번(${weekShort(state.since)})과 견주면, ${changed}</p><p>말한 AI: ${before.ais}곳 중 ${before.mentions}곳 → ${now.ais}곳 중 ${now.mentions}곳</p></aside>`;
}

export function howHtml(question, snapshot) {
  const s = survivors(snapshot, question.aliases);
  const groups = Object.entries(question.aliases).reduce((m, [from, to]) => m.set(to, [...(m.get(to) ?? []), from]), new Map());
  const merged = [...groups].map(([to, from]) => `${esc(to)} = ${from.map(esc).join(', ')}`).join(' · ');
  const versions = snapshot?.weeks?.slice(-9).map((w) => w.version) ?? [];
  return `<ul>
<li>GenRank.com이 매주 AI들에게 “${esc(snapshot?.question ?? '')}”라고 묻고 모은 답을 <b>이 서비스가 따로 셌어요.</b> GenRank.com의 순위(최근 4주 합산)와 다를 수 있어요.</li>
<li>한 주의 순서: 그 이름을 말한 AI들의 GenRank 가중치를 더해요. 같으면 답에서 먼저 말한 쪽이 앞이에요.</li>
<li><b>뒤집힘</b> 8주 전에는 10위 안, 이번 주에는 밖</li>
<li><b>갈림</b> 이번 주에 말한 AI가 절반 이하</li>
<li><b>합의 강함</b> AI 3분의 2 이상이 말했고, 측정한 모든 주에 10위 안</li>
<li><b>판단 보류</b> 위 어디에도 맞지 않음. 여러 개에 걸리면 뒤집힘, 갈림, 합의 강함 순이에요.</li>
${s ? `<li>8주 전(${weekShort(s.pastWeek)})에는 AI ${s.pastAis}곳, 이번 주(${weekShort(s.week)})에는 ${s.ais}곳의 답이에요.</li>` : ''}
${versions.length ? `<li>GenRank 측정 방법 ${esc(versions[0])} → ${esc(versions.at(-1))}. GenRank는 7.x까지를 이어지는 것으로 안내해요.</li>` : ''}
${merged ? `<li>같은 곳으로 묶은 이름: ${merged}</li>` : ''}
</ul>`;
}

export function sourceHtml(question, snapshot) {
  const latest = snapshot?.weeks?.at(-1)?.week;
  return `<a href="https://www.genrank.com/ko-kr/q/${esc(question.slug)}" rel="noopener" target="_blank">출처: GenRank.com</a> · ${latest ? `${weekLong(latest)} 측정` : '측정 자료 없음'}`;
}
