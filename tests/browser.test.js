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
    await click('#startBtn');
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
    await click('#strengthNext');
    if (sample === null) await page.fill('#taWorry','포트폴리오에 어떤 경험을 담을까요?');
    await click('#worryNext');
    await click('#summaryNext');
    const notes = page.locator('.growth-card ul.growth-log');
    await notes.waitFor({state:'attached'});
    assert.ok(!(await notes.textContent()).includes(marker));
    const tasks = page.locator('[data-task-toggle]');
    const taskCount = await tasks.count();
    assert.ok(taskCount > 0);
    const firstTask = tasks.first();
    assert.equal(await page.locator('[aria-current=step][data-plan-step]').count(), 1);
    assert.ok((await page.locator('.plan-crit').textContent()).includes('완료 기준'));
    const originalPlan = await page.locator('#rBody').innerText();
    await firstTask.focus();
    await page.keyboard.press('Space');
    assert.ok(await firstTask.isChecked());
    assert.ok(await firstTask.evaluate(el => el === document.activeElement));
    assert.notEqual(await page.locator('#rBody').innerText(), originalPlan);
    await page.keyboard.press('Space');
    assert.equal(await page.locator('#rBody').innerText(), originalPlan);
    assert.equal(await tasks.count(), taskCount);
    const write = width === 375 && sample === 0;
    if (write) {
      await page.locator('[data-task-toggle]').first().check();
      await page.fill('.growth-card input', marker);
      await click('.growth-card button[type=submit]');
      await page.reload();
      assert.ok((await notes.textContent()).includes(marker));
      assert.ok(await page.locator('[data-task-toggle]').first().isChecked());
    }
    await click('#toChat');
    await page.fill('#chatTa','무엇부터 준비할까요?');
    const response = page.waitForResponse(origin + '/api/chat');
    await click('#chatSend');
    const reply = await response;
    const log = reply.request().postDataJSON().growthLog || [];
    assert.equal(log.some(item => item.title === marker), write);
    assert.equal(log.some(item => item.kind === 'task'), write);
    assert.ok((await reply.json()).text);
    // 데모 응답은 실제 AI 답변으로 오인되지 않게 배지와 말풍선 표시를 함께 단다.
    assert.equal((await reply.json()).mode, 'demo');
    await page.locator('#chat .bub-demo').last().waitFor();
    assert.equal(await page.getAttribute('body', 'data-mode'), 'demo');
    if (sample === 1) {
      await click('.flow-back[data-go=result]');
      for (const task of await tasks.all()) await task.check();
      assert.equal(await page.locator('[data-task-toggle]:checked').count(), taskCount);
      assert.ok(await page.locator('.plan-head.complete').isVisible());
      await page.fill('.growth-card input',marker);
      await page.locator('.growth-card input').press('Enter');
      assert.ok((await notes.textContent()).includes(marker));
      await click('[data-remove-note]');
      assert.ok(!(await notes.textContent()).includes(marker));
      await page.goto(origin + '/#input');
      page.once('dialog', d => d.accept());
      await click('[data-sample="2"]');
      for (const next of ['#inputNext','#strengthNext','#worryNext','#summaryNext']) await click(next);
      await firstTask.waitFor({state:'attached'});
      assert.equal(await page.locator('[data-task-toggle]:checked').count(), 0);
      assert.ok(!(await notes.textContent()).includes(marker));
      assert.notEqual(await page.locator('#rBody').innerText(), originalPlan);
    }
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
  await first.click('.flow-back[data-go=result]');
  await first.locator('[data-task-toggle]').first().uncheck();
  await first.click('[data-remove-note]');
  await first.reload();
  await first.click('#toChat');
  await first.fill('#chatTa', '다시 시작해요');
  const nextResponse = first.waitForResponse(origin + '/api/chat');
  await first.click('#chatSend');
  const nextBody = (await nextResponse).request().postDataJSON();
  assert.equal(nextBody.growthLog, undefined);
  assert.deepEqual(nextBody.history, []);
  assert.ok(!JSON.stringify(nextBody).includes(marker));
  await first.evaluate(() => localStorage.setItem('act-growth-v1','{}'));
  await first.locator('#chat').evaluate(el => { el.scrollTop = 0; });
  await first.click('#menuBtn');
  await first.locator('#chat').evaluate(el => { el.scrollTop = el.scrollHeight; });
  await first.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await first.getAttribute('#menuBtn','aria-expanded'), 'true');
  first.once('dialog', d => d.accept());
  await first.click('#resetSessionBtn');
  await first.waitForURL('**/#start');
  assert.deepEqual(await first.evaluate(() => [
    sessionStorage.getItem('act-session-v1'), sessionStorage.getItem('act-growth-v2'),
    localStorage.getItem('act-growth-v1')
  ]), [null,null,null]);
  assert.deepEqual(errors, []);
});

test('Chrome: sample record preview needs no input and never leaks into my record', async t => {
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel:'chrome' });
  t.after(() => browser.close());
  const page = await browser.newPage({ viewport:{width:375,height:812}, reducedMotion:'reduce' });
  page.setDefaultTimeout(5000);
  const errors = [], dialogs = [];
  page.on('pageerror', err => errors.push(err.message));
  let accept = false;
  page.on('dialog', d => { dialogs.push(d.message()); return accept ? d.accept() : d.dismiss(); });
  await page.route('**/*', route => new URL(route.request().url()).origin === origin ?
    route.continue() : route.fulfill({contentType:'text/css',body:''}));
  const at = () => page.evaluate(() => location.hash);
  await page.goto(origin);
  await page.click('#previewBtn');
  await page.locator('.jcard').first().waitFor();
  assert.equal(await at(), '#result');
  assert.ok(await page.locator('#previewNote').isVisible());
  await page.reload();
  assert.ok(await page.locator('#previewNote').isVisible());
  await page.click('#previewStart');
  assert.equal(await at(), '#consent');
  assert.equal(await page.locator('#agreeChk').isChecked(), false);
  assert.equal(await page.inputValue('#fNick'), '');
  await page.click('label:has(#agreeChk)');
  await page.click('#consentNext');
  await page.fill('#fNick', '내 별명');
  await page.goto(origin + '/#start');
  await page.click('#previewBtn');
  assert.equal(dialogs.length, 1);
  assert.equal(await at(), '#start');
  assert.equal(await page.inputValue('#fNick'), '내 별명');
  accept = true;
  await page.click('#previewBtn');
  await page.locator('.jcard').first().waitFor();
  assert.equal(await at(), '#result');
  assert.deepEqual(errors, []);
});

test('Chrome: offline evaluation totals, keyboard filters and mobile layout', async t => {
  const snapshot = require('../public/evaluation.json');
  const server = app.listen(0,'127.0.0.1');
  await once(server,'listening');
  t.after(() => server.close());
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({channel:'chrome'});
  t.after(() => browser.close());
  for (const width of [375,1440]) {
    const page = await browser.newPage({viewport:{width,height:850},reducedMotion:'reduce'});
    page.setDefaultTimeout(4500);
    const errors = [];
    page.on('pageerror', err => errors.push(err.message));
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ?
      route.continue() : route.fulfill({contentType:'text/css',body:''}));
    await page.goto(origin);
    await page.locator('.eval-link').click();
    await page.waitForSelector('#evBoard');
    const ids = () => page.locator('#evList .row-id').allTextContents();
    assert.deepEqual(await ids(), snapshot.cases.map(row=>row.id));
    assert.deepEqual(await page.locator('#evSplits .v').allTextContents(),
      ['avg','p50','p95','max'].map(k => snapshot.latencyMs[k]+'ms'));
    const lanes = page.locator('#evLanes button');
    assert.equal(await lanes.count(),Object.keys(snapshot.byCategory).length);
    for(const [category, stats] of Object.entries(snapshot.byCategory)){
      const lane = page.locator('[data-category="' + category + '"]');
      assert.equal(await lane.locator('.lane-num b').textContent(),stats.passed+'/'+stats.total);
      await lane.press('Enter');
      assert.equal(await lane.getAttribute('aria-pressed'),'true');
      assert.deepEqual(await ids(),snapshot.cases.filter(c => c.category === category).map(c=>c.id));
    }
    await page.click('#evClear');
    await page.click('[data-status="failed"]');
    assert.equal((await ids()).length, snapshot.failed);
    await page.click('[data-status="all"]');
    await page.locator('.ev-more').first().click();
    assert.equal(await page.locator('.ev-more').first().getAttribute('aria-expanded'),'true');
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.route('**/evaluation.json',route => route.fulfill({json:{...snapshot,mode:'live'}}));
    await page.reload();
    await page.getByText('오프라인 평가 기록을 확인할 수 없습니다.').waitFor();
    assert.ok(await page.locator('#evBoard').isHidden());
    assert.deepEqual(errors,[]);
    await page.close();
  }
});
