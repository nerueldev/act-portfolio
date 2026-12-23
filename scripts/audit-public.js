const fs = require('node:fs');
const { createHash } = require('node:crypto');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const phrase = 'Social Science Meets AI';
const scopedDirs = ['public', 'backend', 'docs', 'eval', 'scripts', 'tests'];
// 멘토 사진은 팀이 만든 가상 인물 3명의 AI 생성 이미지만 허용합니다.
// 파일 이름뿐 아니라 내용(SHA-256)까지 맞아야 하므로, 같은 이름으로 다른 사람 사진을 넣어도 걸립니다.
const mentorImages = new Map([
  ['mentor-kim-jiwon.jpg', 'c9b5737b3bc694a90f7dceaac93ce3c51c0225c82cff74300c63758a872e3bba'],
  ['mentor-lee-sua.jpg', '7a3ee68d3dd2d63d421876a5322663aa5d1e9f91c5206a2af8483363a81eeeab'],
  ['mentor-park-hyunwoo.jpg', '692e13db36e7b5fee594f95d3f21d72e72222cf299aa9cd4e484013166dde68c'],
]);
const portrait = /(?:mentor-[\w-]+|pacer\d+|runner)\.(?:png|jpe?g|webp)/gi;
const keyPattern = /sk-[A-Za-z0-9]{20,}|AIza[0-9A-Za-z_-]{35}/;
const assets = new Set(['logo.jpg', ...mentorImages.keys()]);

function isForbidden(text) {
  return [...text.matchAll(portrait)].some(([name]) => !mentorImages.has(name));
}

function isApprovedAsset(name, data) {
  if (!assets.has(name)) return false;
  return !mentorImages.has(name) || createHash('sha256').update(data).digest('hex') === mentorImages.get(name);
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
    if (file.startsWith('public/assets/') && (!stat.isFile() || !isApprovedAsset(file.slice('public/assets/'.length), fs.readFileSync(absolute)))) {
      violations.push(`${file}: unapproved public asset`);
    }
    const scoped = file === 'README.md' || scopedDirs.some(dir => file.startsWith(`${dir}/`));
    if (scoped && isForbidden(file)) violations.push(`${file}: forbidden portrait in path`);
    if (!stat.isFile() || /(?:^|\/)\.env$|\.pptx$/i.test(file)) continue;
    const data = fs.readFileSync(absolute);
    if (data.includes(0)) continue;
    const text = data.toString('utf8');
    if (text.includes(phrase)) required.delete(file);
    const browserSource = /^public\/.*\.(html?|[cm]?js|css)$/i.test(file);
    for (const [i, line] of text.split('\n').entries()) {
      const location = `${file}:${i + 1}`;
      if (scoped && isForbidden(line)) violations.push(`${location}: unapproved portrait reference`);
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
    console.log('Public audit passed: portraits, submission phrase, private files/API keys and assets (0 violations).');
  }
}

module.exports = { runAudit, isForbidden, isApprovedAsset };
