'use strict';
// 저장소의 모든 JS 파일을 `node --check`로 문법 검사합니다. (빌드 단계가 없어 이 검사가 컴파일 대신입니다)
// public/js는 public/js/package.json의 "type":"module" 덕분에 ES 모듈로 검사됩니다.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const SKIP = new Set(['node_modules', '.git', 'docs']);

function collect(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP.has(entry.name)) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(full, out);
    else if (entry.name.endsWith('.js')) out.push(full);
  }
  return out;
}

const files = collect(root);
let failed = 0;
for (const file of files) {
  try {
    execFileSync(process.execPath, ['--check', file], { stdio: 'pipe' });
  } catch (err) {
    failed++;
    console.error(path.relative(root, file) + '\n' + String(err.stderr || err.message));
  }
}
console.log(`syntax check: ${files.length - failed}/${files.length} files OK`);
process.exit(failed ? 1 : 0);
