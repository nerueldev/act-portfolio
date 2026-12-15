'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { once } = require('node:events');
const { chromium } = require('playwright-core');

process.env.DEMO_MODE = 'true';
process.env.FACTCHAT_API_KEY = '';
const app = require('../server');

test('Chrome: isolated demo profiles, growth, reload, chat and reset', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel:'chrome' });
  t.after(() => browser.close());
  const context = await browser.newContext({ reducedMotion:'reduce' });
  const errors = [];
  await context.route('**/*', route => {
    const url = new URL(route.request().url());
    if (url.origin === origin) return route.continue();
    // Keep the browser test offline even when the landing page loads its font CSS.
    if (route.request().resourceType() === 'stylesheet' &&
        ['https://cdn.jsdelivr.net', 'https://fonts.googleapis.com'].includes(url.origin)) {
      return route.fulfill({contentType:'text/css', body:''});
    }
    errors.push(url.origin);
    return route.abort();
  });
  const marker = '테스트용 실행 메모';
  for (const [width, sample] of [[375,0],[1440,0],[390,1],[375,2],[1440,null]]) {
    const page = await context.newPage();
    await page.setViewportSize({width, height: width < 600 ? 812 : 900});
    page.setDefaultTimeout(5000);
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', r => { if(!r.ok()) errors.push(r.status() + ' ' + r.url()); });
    await page.goto(origin);
    const click = async selector => {
      await page.locator(selector).click();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), selector);
    };
    await click('.btn[data-go=consent]');
    await click('label:has(#agreeChk)');
    await click('#consentNext');
    if (sample !== null) await click('[data-sample="' + sample + '"]');
    else {
      await page.fill('#fNick','러너 직접입력');
      await page.locator('.gchip').first().click();
      await page.fill('#fMajor','디자인');
      await page.fill('#fJob','제품 디자이너');
      await page.fill('#fCert','없음');
    }
    await click('#inputNext');
    if (sample === null) await page.fill('#taStrength','사용자 인터뷰를 진행했어요.');
    await click('.btn[data-go=worry]');
    if (sample === null) await page.fill('#taWorry','포트폴리오에 어떤 경험을 담을까요?');
    await click('.btn[data-go=summary]');
    await click('.btn[data-go=result]');
    const notes = page.locator('.growth-card ul');
    await notes.waitFor({state:'attached'});
    assert.ok(!(await notes.textContent()).includes(marker));
    const write = width === 375 && sample === 0;
    if (write) {
      await page.locator('[data-task-toggle]').first().check();
      await page.fill('.growth-card input', marker);
      await click('.growth-card button[type=submit]');
      await page.reload();
      assert.ok((await notes.textContent()).includes(marker));
      assert.ok(await page.locator('[data-task-toggle]').first().isChecked());
    }
    await click('.btn[data-go=ai-chat]');
    await page.fill('#chatTa','무엇부터 준비할까요?');
    const response = page.waitForResponse(origin + '/api/chat');
    await click('#chatSend');
    const reply = await response;
    const log = reply.request().postDataJSON().growthLog || [];
    assert.equal(log.some(item => item.title === marker), write);
    assert.equal(log.some(item => item.kind === 'task'), write);
    assert.ok((await reply.json()).text);
    if (!write) {
      await click('#menuBtn');
      page.once('dialog', d => d.accept());
      await click('#resetSessionBtn');
      await page.waitForURL('**/#start');
      assert.equal(await page.evaluate(() => sessionStorage.getItem('act-growth-v2')), null);
      await page.close();
    }
  }
  // The first tab still has its own log even after the independent tabs reset.
  const [first] = context.pages();
  assert.ok(await first.evaluate(text => sessionStorage.getItem('act-growth-v2')?.includes(text), marker));
  await first.evaluate(() => localStorage.setItem('act-growth-v1','{}'));
  await first.click('#menuBtn');
  first.once('dialog', d => d.accept());
  await first.click('#resetSessionBtn');
  await first.waitForURL('**/#start');
  assert.deepEqual(await first.evaluate(() => [
    sessionStorage.getItem('act-session-v1'), sessionStorage.getItem('act-growth-v2'),
    localStorage.getItem('act-growth-v1')
  ]), [null,null,null]);
  assert.deepEqual(errors, []);
});
