'use strict';
// 데모 서버를 띄워 주요 화면을 실제 Chrome으로 캡처합니다. (README 스크린샷 재생성용)
// 사용: node scripts/screenshots.js [출력 폴더=docs/screenshots]
// 외부 요청(글꼴 CDN 포함)은 그대로 허용하므로 실제 글꼴로 렌더링됩니다. 네트워크가 없으면 시스템 글꼴로 대체됩니다.
const path = require('node:path');
const fs = require('node:fs');
const { once } = require('node:events');
const { chromium } = require('playwright-core');

process.env.DEMO_MODE = 'true';
process.env.FACTCHAT_API_KEY = '';
const app = require('../server');

const outDir = path.resolve(process.argv[2] || path.join(__dirname, '..', 'docs', 'screenshots'));

async function walk(page, origin, shot) {
  await page.goto(origin + '/#start');
  await page.waitForTimeout(2600);
  await shot('start');
  await page.click('#startBtn');
  await page.click('label:has(#agreeChk)');
  await shot('consent');
  await page.click('#consentNext');
  await page.click('[data-sample="0"]');
  await shot('input');
  await page.click('#inputNext');
  await shot('strength');
  await page.click('#strengthNext');
  await page.click('#worryNext');
  await page.waitForSelector('#sumBody .sum-val');
  await page.waitForTimeout(700);
  await shot('summary');
  await page.click('#summaryNext');
  await page.waitForSelector('[data-task-toggle]');
  await page.waitForTimeout(700);
  await shot('result');
  await page.locator('#rec-plan').scrollIntoViewIfNeeded();
  await shot('plan');
  await page.click('#toChat');
  const reply = page.waitForResponse(origin + '/api/chat');
  await page.locator('#chatSuggest .chip').first().click();
  await reply;
  await page.waitForTimeout(700);
  await shot('chat');
  await page.goto(origin + '/#pacemaker');
  await page.waitForTimeout(500);
  await page.mouse.move(0, 0); // 앞 화면에서 누른 자리에 커서가 남아 멘토 카드가 펼쳐진 채 찍히지 않게 합니다.
  await shot('pacemaker');
  await page.goto(origin + '/evaluation.html');
  await page.waitForSelector('#evBoard:not([hidden])');
  await shot('evaluation');
}

(async () => {
  fs.mkdirSync(outDir, { recursive: true });
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const [label, viewport] of [['desktop', { width: 1440, height: 900 }], ['mobile', { width: 390, height: 844 }]]) {
      const context = await browser.newContext({ viewport, deviceScaleFactor: label === 'mobile' ? 2 : 1 });
      const page = await context.newPage();
      page.on('pageerror', err => console.error('[pageerror]', err.message));
      page.on('console', msg => { if (msg.type() === 'error') console.error('[console]', msg.text()); });
      page.setDefaultTimeout(8000);
      const shot = async name => { await page.evaluate(() => document.getElementById('toast')?.classList.remove('on')); await page.waitForTimeout(250); return page.screenshot({ path: path.join(outDir, `${label}-${name}.png`) }); };
      await walk(page, origin, shot);
      await context.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
  console.log('screenshots →', outDir);
})().catch(err => { console.error(err); process.exitCode = 1; });
