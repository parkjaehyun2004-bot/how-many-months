// data/snapshot + config -> dist/ (static files). Visitors never reach the API.
import { readFile, writeFile, mkdir, rm, cp, readdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { message, readState, MONTH_CHOICES, OTHER, TYPES, mentionedNames } from '../lib/core.mjs';
import { esc, hookHtml, howHtml, ruleHtml, sourceHtml, ticketsHtml, verdictHtml, whyHtml } from '../lib/render.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const TITLE = '몇 달 끊을까';
const DISCLAIMER = 'AI 추천 순서는 교육 품질 순위가 아닙니다.';

const particle = (word) => {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  return code >= 0 && code % 28 ? '을' : '를';
};
const option = (value, text, selected) => `<option value="${esc(value)}"${selected ? ' selected' : ''}>${esc(text)}</option>`;

export function page({ question, snapshot, questions, root, url, ogImage }) {
  const state = readState(new URLSearchParams(), question, snapshot);
  const title = `${question.label}, 몇 달 치 결제할까 | ${TITLE}`;
  const description = `AI가 추천한 ${question.label}에 몇 달 치를 결제하기 전에, 추천이 8주 동안 그대로였는지와 그만둘 때 돌려받는 돈을 확인하세요.`;
  const data = JSON.stringify({ question, snapshot, root }).replace(/</g, '\\u003c');
  const names = mentionedNames(snapshot, question.aliases);
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta property="og:type" content="website">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
${url ? `<link rel="canonical" href="${esc(url)}">\n<meta property="og:url" content="${esc(url)}">` : ''}
${ogImage ? `<meta property="og:image" content="${esc(ogImage)}">\n<meta name="twitter:card" content="summary_large_image">` : ''}
<link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect x='3' y='7' width='26' height='18' fill='%23fffaf0' stroke='%23a8321f' stroke-width='3'/%3E%3Cpath d='M19 7v18' stroke='%23a8321f' stroke-width='2' stroke-dasharray='3 3'/%3E%3C/svg%3E">
<link rel="stylesheet" href="${root}style.css">
</head>
<body>
<main>
<header>
<h1><a href="${root}">${TITLE}</a></h1>
<p>AI가 추천한 과외·학습앱, 결제 전에 기간부터 정하세요</p>
</header>
<p id="stale" class="notice" role="status" hidden></p>
<p id="broken" class="notice" role="alert" hidden>값을 바꾸는 기능에 문제가 생겼어요. 아래는 저장된 예시예요. 새로고침해 주세요.</p>
<div id="since"></div>
<div id="hook">${hookHtml(question, snapshot)}</div>

<form id="sentence" class="sentence" autocomplete="off">
<p>
<span class="nowrap"><select name="category" aria-label="무엇을">${questions.map((q) => option(q.path, q.label, q.slug === question.slug)).join('')}</select>${particle(question.label)}</span>
<span class="nowrap"><select name="type" aria-label="누구에게">${question.types.map((t) => option(t, TYPES[t], t === state.type)).join('')}</select><span id="type-particle">${state.type === 'tutor' ? '께' : '에'}</span></span>
<span class="nowrap"><select name="months" aria-label="몇 달 치">${MONTH_CHOICES.map((m) => option(m, `${m}개월`, m === state.months)).join('')}</select>치,</span>
<span class="nowrap">한 달 <input name="monthly" type="number" inputmode="numeric" min="1" max="1000" value="${state.monthly}" aria-label="한 달 금액(만 원)" aria-describedby="amount-error">만 원에</span>
<span class="nowrap">결제하려 해요.</span>
</p>
<p id="amount-error" class="field-error" role="alert" hidden>한 달 금액은 1에서 1,000(만 원) 사이 정수로 넣어 주세요.</p>
<p class="place"><span class="nowrap">AI가 추천한 곳 <select name="place" aria-label="AI가 추천한 곳">${names.map((n) => option(n, n, n === state.place)).join('')}${option(OTHER, '목록에 없는 곳', state.place === OTHER)}</select></span>
<label id="remote-row" class="remote"${state.type === 'platform' ? ' hidden' : ''}><input type="checkbox" name="remote"${state.remote ? ' checked' : ''}> 화상(원격) 수업</label></p>
</form>
<noscript><p class="notice">자바스크립트를 켜면 값을 바꿔 볼 수 있어요. 아래는 저장된 예시예요.</p></noscript>

<article class="receipt" aria-label="수강증">
<div id="verdict">${verdictHtml(question, snapshot, state)}</div>
<label class="stopper" for="stop">몇 주 다니고 그만둔다면 <output id="stop-value">${state.stop}주</output></label>
<input id="stop" type="range" min="0" max="${state.months * 4}" step="1" value="${state.stop}">
<div id="tickets">${ticketsHtml(state)}</div>
<div class="tear" aria-hidden="true"></div>
<div id="why">${whyHtml(question, snapshot, state)}</div>
<div id="rule">${ruleHtml(state)}</div>
<p class="disclaimer">${DISCLAIMER}</p>
<p class="source">${sourceHtml(question, snapshot)}</p>
</article>

<section class="actions">
<h2>4주 뒤에 다시 확인</h2>
<p class="buttons"><button type="button" id="ics">달력에 넣기</button><button type="button" id="gcal" class="quiet">구글 캘린더로 열기</button></p>
<p id="calendar-status" class="status" role="status"></p>
<h2>환불 조건, 먼저 물어보기</h2>
<textarea id="sms" rows="11" readonly aria-label="보낼 문자">${esc(message({ ...state, label: question.label, monthly: state.monthly * 10_000 }))}</textarea>
<p class="buttons"><button type="button" id="copy">문자 복사</button></p>
<p id="copy-status" class="status" role="status"></p>
</section>

<details id="how">
<summary>어떻게 셌나요</summary>
${howHtml(question, snapshot)}
</details>

<footer>
<p><strong>${DISCLAIMER}</strong></p>
<p>${sourceHtml(question, snapshot)}</p>
<p>GenRank.com이 모은 AI 답변을 따로 센 서비스이며, GenRank.com이 어떤 업체를 보증한다는 뜻이 아니에요. 환불 안내는 참고용이고 법률 자문이 아니에요.</p>
</footer>
</main>
<script type="application/json" id="data">${data}</script>
<script type="module" src="${root}app.js"></script>
</body>
</html>
`;
}

async function readJson(file) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch (err) {
    if (err.code === 'ENOENT') return null;
    throw new Error(`${file}: ${err.message}`);
  }
}

async function filesUnder(dir) {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries.filter((e) => e.isFile()).map((e) => join(e.parentPath, e.name));
}

export async function build({ out = join(ROOT, 'dist'), site = process.env.SITE_URL ?? '' } = {}) {
  const base = site && !site.endsWith('/') ? `${site}/` : site;
  const questions = await readJson(join(ROOT, 'config/questions.json'));
  await rm(out, { recursive: true, force: true });
  await mkdir(out, { recursive: true });
  await cp(join(ROOT, 'lib'), join(out, 'lib'), { recursive: true });
  await cp(join(ROOT, 'src/app.js'), join(out, 'app.js'));
  await cp(join(ROOT, 'src/style.css'), join(out, 'style.css'));
  await cp(join(ROOT, 'static'), out, { recursive: true });

  const urls = [];
  for (const [i, question] of questions.entries()) {
    const snapshot = await readJson(join(ROOT, 'data/snapshot', `${question.slug}.json`));
    const path = `q/${encodeURIComponent(question.path)}/`;
    const ogImage = base ? `${base}og/${question.slug}.png` : '';
    const dir = join(out, 'q', question.path);
    await mkdir(dir, { recursive: true });
    await writeFile(join(dir, 'index.html'), page({ question, snapshot, questions, root: '../../', url: base && base + path, ogImage }));
    if (i === 0) {
      await writeFile(join(out, 'index.html'), page({ question, snapshot, questions, root: './', url: base, ogImage }));
    }
    urls.push(base + path);
  }

  const home = base ? new URL(base).pathname : '/';
  await writeFile(join(out, '404.html'), `<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>없는 페이지 | ${TITLE}</title>
<body style="font-family:serif;background:#f4efe2;color:#221d17;padding:48px 24px"><h1>없는 페이지예요</h1><p>주소가 바뀌었거나 잘못 적혔어요.</p><p><a href="${esc(home)}">${TITLE} 첫 화면으로</a></p></body></html>
`);
  if (base) {
    await writeFile(join(out, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${[base, ...urls].map((u) => `<url><loc>${esc(u)}</loc></url>`).join('')}</urlset>\n`);
    await writeFile(join(out, 'robots.txt'), `User-agent: *\nAllow: /\nSitemap: ${base}sitemap.xml\n`);
  }

  // Never ship a key.
  for (const file of await filesUnder(out)) {
    if (/grk_[0-9a-f]{16,}/i.test(await readFile(file, 'utf8'))) throw new Error(`API key found in ${file}`);
  }
  return { out, pages: urls.length };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { out, pages } = await build();
  console.log(`built ${pages} questions -> ${out}`);
}
