'use strict';
// A checkout-only audit cannot tell whether removed images are still reachable.
const { execFileSync } = require('node:child_process');
const git = (...args) => execFileSync('git', args, { encoding:'utf8' }).trim();
if (git('rev-parse','--is-shallow-repository') !== 'false') {
  throw new Error('전체 이력이 있는 저장소에서 검사하세요.');
}
const paths = git('log','HEAD','--format=','--name-only','--no-renames','--diff-filter=A',
  '--','public/assets').split(/\r?\n/);
// 가상 멘토 3명의 AI 생성 이미지. 내용 검사는 audit-public.js가 합니다.
const approved = new Set(['mentor-kim-jiwon.jpg', 'mentor-lee-sua.jpg', 'mentor-park-hyunwoo.jpg'].map(name => 'public/assets/' + name));
const flagged = new Set(paths.filter(file =>
  /^public\/assets\/(?:mentor-[^/]+|pacer\d+|runner)\.(?:jpe?g|png|webp)$/i.test(file) && !approved.has(file)));
console.log('현재 브랜치 이력의 검토 대상 인물 이미지 경로 수:', flagged.size);
if (flagged.size) {
  console.error('공개 보류. 기존 커밋의 이미지와 작성자 정보를 별도로 검토하세요.');
  process.exitCode = 1;
} else {
  console.log('알려진 이미지 경로 검사만 완료했습니다. 전체 개인정보 검토가 별도로 필요합니다.');
}
