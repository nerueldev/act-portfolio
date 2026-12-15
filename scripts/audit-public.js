const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const phrase = 'Social Science Meets AI';
const scopedDirs = ['public', 'backend', 'docs', 'eval', 'scripts', 'tests'];
const portrait = /mentor-[\w-]+\.(?:png|jpe?g|webp)|pacer\d+\.png/i;
const nameDigests = new Set([
  '54bcbb82afbe58a6143ecec2c078c962102b9643993ef56c808e7475e46cf226',
  '0dba59c6b34b156c625cc2c88f20c6bfe74e4b67a198028dfd110e7409405dd6',
  '8c3d53d66ab2b5e9258315a8a1144094029381697541c00feab87c016df390c2',
  // Legacy portrait stems also appeared without file extensions.
  '1ea206b17a80893691601798978cb9925b5c284d6f7c1376a1148966a7f76d06',
  '57b1b558e7294e7bc9ecc8989ad739b0f6ff6694ab4b2009ce7e8f53f1c777a4',
  '6554b2e3af16c25fc9c390b80606b22b944c529fcb67d2d76d69cb2c2c85e9bd',
]);
const keyPattern = /sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{35}/;
const assets = new Set(['logo.jpg', 'pace1.svg', 'pace2.svg', 'pace3.svg']);

function matchesDigest(value) {
  return nameDigests.has(createHash('sha256').update(value).digest('hex'));
}

function isForbidden(text) {
  if (portrait.test(text)) return true;
  for (const [stem] of text.matchAll(/mentor-[a-z]+-[a-z]+/gi)) {
    if (matchesDigest(stem.toLowerCase())) return true;
  }
  // Look ahead so overlapping triples inside longer Korean words are checked.
  for (const [, triple] of text.matchAll(/(?=([가-힣]{3}))/g)) {
    if (matchesDigest(triple)) return true;
  }
  return false;
}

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
  // Include ignored files in scoped directories, even before staging.
  for (const dir of scopedDirs) {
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
    const scoped = file === 'README.md' || scopedDirs.some(dir => file.startsWith(`${dir}/`));
    if (scoped && isForbidden(file)) violations.push(`${file}: forbidden name in path`);
    if (!stat.isFile() || /(?:^|\/)\.env$|\.pptx$/i.test(file)) continue;
    const data = fs.readFileSync(absolute);
    if (data.includes(0)) continue;
    const text = data.toString('utf8');
    if (text.includes(phrase)) required.delete(file);
    const browserSource = /^public\/.*\.(html?|[cm]?js|css)$/i.test(file);
    for (const [i, line] of text.split('\n').entries()) {
      const location = `${file}:${i + 1}`;
      if (scoped && isForbidden(line)) violations.push(`${location}: forbidden name or mentor image`);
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
