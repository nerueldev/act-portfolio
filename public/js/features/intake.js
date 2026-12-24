// 입력 단계: 동의, 기본 정보(호칭·학년·전공·희망 직무·자격), 경험, 고민.
// 입력이 바뀌면 이전 분석을 버립니다(invalidate). 화면 이동은 main.js 라우터가 맡습니다.
import { SAMPLES } from '../lib/store.js';
import { app, save } from '../state.js';
import { $, toast } from '../ui/dom.js';
import { invalidate } from './analysis.js';

const SHORT = [['fNick', 'nick'], ['fMajor', 'major'], ['fJob', 'job'], ['fCert', 'cert']];
// 예시 프로필 호칭. "○○ 님의 러닝 기록"으로 읽혀도 자연스러운 호칭을 씁니다.
const SAMPLE_NICKS = ['개발 지망생', '마케팅 지망생', '진로 탐색러'];
const LONG = [['taStrength', 'cStrength', 'strength'], ['taWorry', 'cWorry', 'worry']];

function fitTextarea(ta){
  ta.style.height = 'auto';
  ta.style.height = Math.max(ta.rows * 26 + 26, ta.scrollHeight + 2) + 'px';
}

function syncAgree(){
  $('agreeBox').classList.toggle('on', $('agreeChk').checked);
  $('consentNext').disabled = !$('agreeChk').checked;
}

/* 저장해둔 입력을 화면 입력칸에 되돌려 놓습니다. */
export function fillForm(){
  const s = app.profile;
  $('agreeChk').checked = s.agree; syncAgree();
  SHORT.forEach(([id, key]) => {
    const el = $(id); el.value = s[key];
    if(el.tagName === 'TEXTAREA' && el.value) fitTextarea(el);
  });
  $('gradeGrid').querySelectorAll('.gchip').forEach(b => {
    const on = b.textContent.trim() === s.grade;
    b.classList.toggle('on', on); b.setAttribute('aria-pressed', String(on));
  });
  LONG.forEach(([id, countId, key]) => { $(id).value = s[key]; $(countId).textContent = s[key].length.toLocaleString('ko-KR'); });
}

// 예시 프로필(합성 데이터)로 입력을 채웁니다. 저장과 화면 반영은 부르는 쪽이 맡습니다.
export function fillSample(index){
  const [major, job, strength, worry] = SAMPLES[index];
  Object.assign(app.profile, { nick: SAMPLE_NICKS[index], grade: '3학년', major, job, strength, worry, cert: '없음' });
}

// 기본 정보 화면의 '다음' 전에 필수 항목을 확인합니다. 빠진 항목으로 포커스를 옮겨 안내합니다.
export function checkRequired(){
  const s = app.profile;
  const missing = [
    [!s.nick.trim(), '뭐라고 불러드릴지 먼저 알려주세요', 'fNick'],
    [!s.grade, '학년을 골라주세요', null],
    [!s.major.trim(), '전공을 적어주세요', 'fMajor'],
    [!s.job.trim(), '희망 직무를 적어주세요. 아직 흐릿해도 괜찮아요', 'fJob'],
    [!s.cert.trim(), "어학·자격증을 적어주세요. 없다면 '없음'이라고 적어주세요", 'fCert']
  ].find(([empty]) => empty);
  if(!missing) return true;
  toast(missing[1]);
  (missing[2] ? $(missing[2]) : $('gradeGrid').querySelector('.gchip')).focus();
  return false;
}

export function initIntake(){
  $('agreeChk').addEventListener('change', () => { app.profile.agree = $('agreeChk').checked; syncAgree(); save(); });

  SHORT.forEach(([id, key]) => {
    const el = $(id);
    el.addEventListener('input', () => {
      app.profile[key] = el.value; invalidate();
      if(el.tagName === 'TEXTAREA') fitTextarea(el);
    });
  });
  // 한 줄 입력칸에서 Enter(모바일 '다음')를 누르면 다음 항목으로 넘어갑니다.
  $('fNick').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); $('gradeGrid').querySelector('.gchip').focus(); } });
  $('fMajor').addEventListener('keydown', e => { if(e.key === 'Enter'){ e.preventDefault(); $('fJob').focus(); } });

  $('gradeGrid').addEventListener('click', e => {
    const b = e.target.closest('.gchip'); if(!b) return;
    const wasOn = b.classList.contains('on');
    app.profile.grade = wasOn ? '' : b.textContent.trim();
    invalidate(); fillForm();
  });

  LONG.forEach(([id, countId, key]) => {
    const ta = $(id);
    ta.addEventListener('input', () => { app.profile[key] = ta.value; $(countId).textContent = ta.value.length.toLocaleString('ko-KR'); invalidate(); });
  });

  // 예시 칩: 눌러서 문장의 첫머리를 채웁니다.
  document.querySelectorAll('.chips[data-target]').forEach(box => {
    const ta = $(box.dataset.target);
    box.addEventListener('click', e => {
      const chip = e.target.closest('.chip'); if(!chip) return;
      const base = ta.value.replace(/\s+$/, '');
      ta.value = (base ? base + '\n' : '') + chip.textContent.trim() + ' — ';
      ta.dispatchEvent(new Event('input'));
      ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    });
  });

  // 예시 프로필(합성 데이터)로 채웁니다. 이미 입력한 내용이 있으면 확인합니다.
  document.querySelectorAll('[data-sample]').forEach(button => button.addEventListener('click', () => {
    const s = app.profile;
    if([s.major, s.job, s.strength, s.worry, s.nick, s.cert, s.grade].some(Boolean)
      && !confirm('입력 정보와 기존 분석·상담을 예시 프로필로 바꿀까요?')) return;
    fillSample(Number(button.dataset.sample));
    invalidate(); fillForm(); save();
    toast('예시 프로필로 채웠어요. 내용을 자유롭게 고쳐도 돼요');
  }));
}
