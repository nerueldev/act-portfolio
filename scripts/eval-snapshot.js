'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { runDryEval } = require('./eval-chat');

// Publish only synthetic questions and measurements. Never copy chat transcripts.
function publicReport(report) {
  if (report.mode !== 'dry-run') throw new Error('Only offline evaluations may be exported');
  const { version, mode, total, failed, routingAccuracy, latencyMs, byCategory } = report;
  const cases = report.results.map(({ id, category, question, passed, routing }) => ({
    id, category, question, passed, routingCorrect: routing.correct,
    needsSearch: routing.needsSearch, careerUnclear: routing.careerUnclear
  }));
  return { version, mode, total, failed, routingAccuracy, latencyMs, byCategory, cases };
}

if (require.main === module) {
  if (process.versions.node.split('.')[0] !== '22') throw new Error('Use Node 22 for comparable measurements');
  runDryEval().then(results => {
    const data = { ...publicReport(results), node: process.version, measuredAt: new Date().toISOString() };
    fs.writeFileSync(path.join(__dirname, '../public/evaluation.json'), JSON.stringify(data, null, 2) + '\n');
    console.log(data.total, 'cases;', data.failed, 'failed;', data.latencyMs);
    if (data.failed) process.exitCode = 1;
  }).catch(error => { console.error(error.message); process.exitCode = 1; });
}
module.exports = { publicReport };
