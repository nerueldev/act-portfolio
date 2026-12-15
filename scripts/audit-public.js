const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const phrase = 'Social Science Meets AI';
const forbidden = /mentor-kim-jiwon|mentor-lee-sua|mentor-park-hyunwoo|pacer[123]\.png|김지원|이수아|박현우/i;
const keyPattern = /sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{35}/;
const assets = new Set(['logo.jpg', 'pace1.svg', 'pace2.svg', 'pace3.svg']);

function runAudit() {
  const violations = [];
  const required = new Set(['README.md', 'docs/PROJECT.md']);
  function gitFiles(...args) {
    return execFileSync('git', ['ls-files', '-z', ...args], { cwd: root, encoding: 'utf8' })
      .split('\0').filter(Boolean);
  }
  const tracked = gitFiles('--cached');
  for (const file of tracked) {
    if (/(?:^|\/)\.env$|\.pptx$/i.test(file)) violations.push(`${file}: private file tracked by Git`);
  }

  const files = new Set([...tracked, ...gitFiles('--others', '--exclude-standard')]);
  // Include ignored files in published directories, even before staging.
  for (const dir of ['public', 'backend', 'docs', 'eval']) {
    for (const entry of fs.readdirSync(path.join(root, dir), { recursive: true })) {
      files.add(`${dir}/${entry.split(path.sep).join('/')}`);
    }
  }
  for (const file of files) {
    const absolute = path.join(root, file);
    if (!fs.existsSync(absolute)) continue;
    const stat = fs.lstatSync(absolute);
    if (stat.isDirectory()) continue;
    if (file.startsWith('public/assets/') && (!stat.isFile() || !assets.has(file.slice('public/assets/'.length)))) {
      violations.push(`${file}: unapproved public asset`);
    }
    const scoped = file === 'README.md' || /^(public|backend|docs|eval)\//.test(file);
    if (scoped && forbidden.test(file)) violations.push(`${file}: forbidden name in path`);
    if (!stat.isFile() || /(?:^|\/)\.env$|\.pptx$/i.test(file)) continue;
    const data = fs.readFileSync(absolute);
    if (data.includes(0)) continue;
    const text = data.toString('utf8');
    if (text.includes(phrase)) required.delete(file);
    const browserSource = /^public\/.*\.(html?|[cm]?js|css)$/i.test(file);
    for (const [i, line] of text.split('\n').entries()) {
      const location = `${file}:${i + 1}`;
      if (scoped && forbidden.test(line)) violations.push(`${location}: forbidden name or mentor image`);
      if (browserSource && line.includes(phrase)) violations.push(`${location}: submission phrase exposed`);
      if (keyPattern.test(line)) violations.push(`${location}: possible API key`);
    }
  }
  for (const file of required) violations.push(`${file}: missing "${phrase}"`);
  return violations;
}

if (require.main === module) {
  const violations = runAudit();
  if (violations.length) {
    console.error(`Public audit failed (${violations.length}):\n${violations.join('\n')}`);
    process.exitCode = 1;
  } else {
    console.log('Public audit passed: names, submission phrase, private files/API keys and assets (0 violations).');
  }
}

module.exports = { runAudit };
