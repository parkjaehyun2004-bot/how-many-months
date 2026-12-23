// Optional: draws the share images into static/og/. Needs Playwright and a Korean font.
import { readFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { esc } from '../lib/render.mjs';

const { chromium } = createRequire(import.meta.url)('playwright');
const out = fileURLToPath(new URL('../static/og/', import.meta.url));
const questions = JSON.parse(await readFile(new URL('../config/questions.json', import.meta.url), 'utf8'));
await mkdir(out, { recursive: true });
const browser = await chromium.launch();
const pageHandle = await browser.newPage({ viewport: { width: 1200, height: 630 } });
for (const q of questions) {
  await pageHandle.setContent(`<body style="margin:0;background:#f4efe2;color:#221d17;font-family:'NanumMyeongjo',serif;word-break:keep-all">
<div style="margin:60px;height:506px;box-sizing:border-box;border:3px solid #221d17;background:#fffaf0;display:flex">
<div style="flex:1;padding:64px"><div style="font-size:40px">몇 달 끊을까</div>
<div style="font-size:76px;font-weight:800;line-height:1.3;margin-top:44px">${esc(q.label)},<br>몇 달 치 결제할까?</div></div>
<div style="width:250px;border-left:5px dashed #221d17;display:flex;align-items:center;justify-content:center">
<div style="border:8px double #a8321f;color:#a8321f;font-size:54px;font-weight:800;padding:16px 26px;transform:rotate(-8deg)">수강증</div></div></div></body>`);
  await pageHandle.screenshot({ path: `${out}${q.slug}.png` });
}
await browser.close();
console.log(`drew ${questions.length} images`);
