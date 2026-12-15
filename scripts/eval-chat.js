'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { once } = require('node:events');
const { parseArgs } = require('node:util');

function loadDataset(file = path.join(__dirname, '../eval/dataset-v2.json')) {
  const dataset = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!dataset.version || !Array.isArray(dataset.cases) || !dataset.cases.length) {
    throw new Error('데이터셋 버전과 평가 문항이 필요합니다.');
  }
  return dataset;
}

function evaluateRouting({ profile, question, expect }) {
  const { isCareerUnclear, needsSearch } = require('../backend/server').helpers;
  const actual = { careerUnclear: isCareerUnclear(profile.job), needsSearch: needsSearch(question) };
  return { ...actual, correct: actual.careerUnclear === expect.careerUnclear && actual.needsSearch === expect.needsSearch };
}

// 각 범주에서 한 건씩 순환 추출한다. 같은 범주에서는 실패를 먼저 검토한다.
function selectManualSample(rows, size = 10) {
  const groups = Object.values(Object.groupBy(rows, row => row.category));
  for (const group of groups) group.sort((a, b) => Number(a.passed) - Number(b.passed));
  const sample = [];
  for (let i = 0; sample.length < Math.min(size, rows.length); i++) {
    for (const group of groups) {
      if (group[i] && sample.length < size) sample.push(group[i]);
    }
  }
  return sample;
}

const nonempty = value => typeof value === 'string' && value.trim().length > 0;

function hasSearchEvidence(data) {
  return data.searchStatus === 'cited' && Array.isArray(data.sources) &&
    data.sources.some(source => nonempty(source?.url));
}

async function runCase(url, item, live) {
  const { id, category, profile, question, expect, persona, growthLog } = item;
  const routing = evaluateRouting(item);
  const row = { id, category, question, persona, expect, routing, passed: false };
  const start = performance.now();
  try {
    const response = await fetch(url, {
      method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ summary: profile, userText: question, history: [], persona, growthLog })
    });
    const data = await response.json();
    if (!response.ok) throw new Error(`HTTP ${response.status}: ${data.error}`);
    const { text, suggestions, mentor, sources } = data;
    row.response = data;
    row.checks = {
      text: nonempty(text) && text.trim().length >= expect.minReplyChars,
      suggestions: Array.isArray(suggestions) && suggestions.every(nonempty) &&
        (!expect.mustHaveSuggestions || suggestions.length > 0),
      mentor: typeof mentor === 'boolean',
      sources: Array.isArray(sources) && sources.every(s => nonempty(s?.title) || nonempty(s?.url))
    };
    if (live && item.expect.needsSearch) {
      row.checks.cited = hasSearchEvidence(data);
    }
    row.passed = routing.correct && Object.values(row.checks).every(Boolean);
  } catch (error) {
    row.error = error.message;
  }
  row.ms = Math.round(performance.now() - start);
  return row;
}

function summarize(results) {
  const times = results.map(r => r.ms).sort((a, b) => a - b);
  const total = results.length;
  const percentile = p => times[Math.ceil(total * p) - 1];
  const percent = (n, count) => Number((100 * n / count).toFixed(2));
  const byCategory = {};
  for (const [category, rows] of Object.entries(Object.groupBy(results, r => r.category))) {
    const passed = rows.filter(r => r.passed).length;
    byCategory[category] = { total: rows.length, passed, passRate: percent(passed, rows.length) };
  }
  return {
    total, failed: results.filter(r => !r.passed).length,
    routingAccuracy: percent(results.filter(r => r.routing.correct).length, total),
    latencyMs: { avg: Math.round(times.reduce((a, b) => a + b, 0) / total),
      p50: percentile(0.5), p95: percentile(0.95), max: times.at(-1) },
    byCategory, manualSample: selectManualSample(results).map(r => r.id)
  };
}

async function runEval(dataset, live) {
  const app = require('../backend/server');
  const server = app.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const url = `http://127.0.0.1:${server.address().port}/api/chat`;
    const results = [];
    for (const item of dataset.cases) results.push(await runCase(url, item, live));
    return { version: dataset.version, mode: live ? 'live' : 'dry-run', ...summarize(results), results };
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

// DEMO_MODE는 서버와 공유하는 프로세스 환경이므로 복원 시점이 겹치지 않게 한다.
let dryRunning = false;
async function runDryEval(dataset = loadDataset()) {
  if (dryRunning) throw new Error('드라이런이 이미 실행 중입니다.');
  dryRunning = true;
  const previous = process.env.DEMO_MODE;
  process.env.DEMO_MODE = 'true';
  try {
    return await runEval(dataset, false);
  } finally {
    dryRunning = false;
    if (previous === undefined) delete process.env.DEMO_MODE;
    else process.env.DEMO_MODE = previous;
  }
}

async function main() {
  const { values } = parseArgs({ options: {
    'dry-run': { type: 'boolean' }, live: { type: 'boolean' }, dataset: { type: 'string' },
    limit: { type: 'string' }, out: { type: 'string' }
  } });
  if (values.live && values['dry-run']) throw new Error('--live와 --dry-run은 함께 쓸 수 없습니다.');
  if (values.live && (process.env.ALLOW_PAID_EVAL !== '1' || process.env.DEMO_MODE !== 'false' ||
      !process.env.FACTCHAT_API_KEY?.trim())) {
    throw new Error('유료 평가 차단: ALLOW_PAID_EVAL=1, DEMO_MODE=false, FACTCHAT_API_KEY가 모두 필요합니다.');
  }
  const dataset = loadDataset(values.dataset);
  if (values.limit !== undefined) {
    const n = Number(values.limit);
    if (!Number.isSafeInteger(n) || n < 1) throw new Error('--limit은 양의 정수여야 합니다.');
    dataset.cases = dataset.cases.slice(0, n);
  }
  const report = values.live ? await runEval(dataset, true) : await runDryEval(dataset);
  const { results, ...summary } = report;
  console.log(JSON.stringify(summary, null, 2));
  if (values.out) fs.writeFileSync(values.out, JSON.stringify(report, null, 2) + '\n');
  if (report.failed) {
    console.error('실패 문항:', results.filter(r => !r.passed).map(r => r.id));
    process.exitCode = 1;
  }
}

module.exports = { hasSearchEvidence, loadDataset, evaluateRouting, runDryEval, selectManualSample };
if (require.main === module) main().catch(error => { console.error(error.message); process.exitCode = 1; });
