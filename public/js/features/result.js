// 러닝 기록 화면: 코스 요약, 기록 분석, 주간 로드맵(plan.js), 실행 기록(growth.js), 사이드 요약.
// 모든 AI·사용자 문자열은 esc()로 넣습니다.
import { esc, fmtDate } from '../lib/format.js';
import { DEFAULT_POINTS } from '../lib/store.js';
import * as growth from '../lib/growth.js';
import { build as buildPlan } from '../lib/plan.js';
import { app, emit } from '../state.js';
import { $, icon, toast } from '../ui/dom.js';
import { retryReport } from './analysis.js';

const POINT_TYPE = {
  start: { k: '출발', anchor: 'rec-record' },
  experience: { k: '달려온 경험', anchor: 'rec-record' },
  activity: { k: '해온 활동', anchor: 'rec-record' },
  recommendation: { k: '다음 구간', anchor: 'rec-plan' }
};

export const profileKey = () => growth.profileKeyOf(app.profile);

const items = arr => (Array.isArray(arr) ? arr : []).filter(Boolean);
const dotList = arr => '<ul class="dot-list">' + arr.map(t => '<li>' + esc(t) + '</li>').join('') + '</ul>';

// 현재 위치는 아직 달리지 않은 첫 추천 지점 바로 앞입니다.
function currentIndex(points){
  const r = points.findIndex((p, i) => i > 0 && p.type === 'recommendation');
  return r > 1 ? r - 1 : Math.min(1, points.length - 1);
}

function renderCourse(){
  const points = Array.isArray(app.sum.mapPoints) && app.sum.mapPoints.length ? app.sum.mapPoints : DEFAULT_POINTS;
  const now = currentIndex(points);
  $('course').innerHTML = points.map((p, i) => {
    const t = POINT_TYPE[p.type] || POINT_TYPE.activity;
    const st = i < now ? 'done' : i === now ? 'now' : 'next';
    return '<li class="' + st + '"' + (st === 'now' ? ' aria-current="step"' : '') + '><a href="#' + t.anchor + '" data-anchor="' + t.anchor + '">'
      + '<span class="pt-dot" aria-hidden="true"></span><span class="pt-k">' + (st === 'now' ? '현재 위치 · ' : '') + t.k + '</span>'
      + '<b>' + esc(p.label || t.k) + '</b></a></li>';
  }).join('');
}

function renderProfileCard(){
  const s = app.sum, nick = app.profile.nick.trim() || '러너';
  const certs = items(s.certs);
  $('profileCard').innerHTML = '<p class="profile-name">' + icon('user') + esc(nick) + '</p><dl>'
    + [['희망 직무', s.job], ['전공', s.major], ['학년', s.grade], ['어학 · 자격', certs.length ? certs.join(', ') : '없음']]
      .map(([k, v]) => '<div class="profile-row"><dt>' + k + '</dt><dd>' + esc(v || '미입력') + '</dd></div>').join('')
    + '</dl>';
}

function recordSection(){
  const s = app.sum;
  const experience = items(s.experience).length ? items(s.experience) : items(s.exps);
  const strengths = items(s.strengths);
  const activities = items(s.activities);
  const sameAsExperience = activities.join('\n') === experience.join('\n');
  return '<section class="r-sec" id="rec-record" aria-labelledby="recRecordTitle">'
    + '<header class="r-sec-head"><h2 id="recRecordTitle">지금까지의 기록</h2>' + (app.mode === 'live' && !app.reportFallback ? '<span class="tag tag-info">AI 분석</span>' : '') + '</header>'
    + (s.analysis ? '<p class="r-analysis">' + esc(s.analysis) + '</p>' : '')
    + '<div class="r-cols">'
    +   '<div><h3>경험</h3>' + (experience.length ? dotList(experience) : '<p class="sum-empty">적은 경험이 없어요</p>') + '</div>'
    +   '<div><h3>드러난 강점</h3>' + (strengths.length ? dotList(strengths) : '<p class="sum-empty">AI가 강점을 정리하지 못했어요</p>') + '</div>'
    + '</div>'
    + (activities.length && !sameAsExperience ? '<div class="r-cols"><div><h3>해온 활동</h3>' + dotList(activities) + '</div></div>' : '')
    + (s.feedback ? '<p class="r-feedback"><b>피드백</b><span>' + esc(s.feedback) + '</span></p>' : '')
    + '</section>';
}

// 활동마다 체크박스는 하나만 두고, 단계 상태·주차·완료 기준은 renderPlan이 채웁니다.
function planSection(actions){
  const s = app.sum;
  const recText = s.recommendationText || items(s.recommendations).join(' ');
  return '<section class="r-sec plan-card" id="rec-plan" aria-labelledby="recPlanTitle">'
    + '<header class="r-sec-head"><h2 id="recPlanTitle">다음 구간 로드맵</h2><p>한 주에 한 단계씩, 완료 기준을 채우면 다음 단계가 열려요.</p></header>'
    + (recText ? '<p class="r-text">' + esc(recText) + '</p>' : '')
    + (actions.length
      ? '<div class="plan-head" aria-live="polite"><div class="plan-track" aria-hidden="true">' + actions.map(() => '<i></i>').join('') + '</div><p class="plan-status"></p></div>'
        + '<ol class="plan-list">' + actions.map((a, i) =>
          '<li class="plan-step" data-plan-step="' + i + '"><span class="plan-dot" aria-hidden="true">' + (i + 1) + '</span>'
          + '<div class="plan-body"><div class="plan-top"><span class="tag act-type">' + esc(a.type) + '</span><span class="plan-week"></span>'
          + '<label class="growth-toggle"><input type="checkbox" data-task-toggle aria-label="' + esc(a.title) + ' 완료">완료</label></div>'
          + '<b class="act-title">' + esc(a.title) + '</b><div class="plan-detail"></div></div></li>').join('') + '</ol>'
      : '')
    + '<p class="r-note">추천 활동과 단계는 입력한 희망 직무와 기록을 기준으로 정리한 것이에요. 모집 일정과 세부 조건은 각 공식 사이트에서 꼭 확인해주세요.</p>'
    + '</section>';
}

function growthSection(){
  return '<section class="r-sec growth-card" id="rec-log" aria-labelledby="growthTitle">'
    + '<header class="r-sec-head"><h2 id="growthTitle">실행 기록</h2><span class="tag growth-count" aria-live="polite"></span>'
    + '<p>완료한 과제와 메모는 다음 AI 상담에 함께 전달돼요. (최근 과제 6개 · 메모 4개)</p></header>'
    + '<form class="growth-form"><input class="input" type="text" maxlength="200" aria-label="한 줄 실행 기록" placeholder="오늘 한 일을 한 줄로 남겨보세요" required>'
    + '<button class="btn btn-primary" type="submit">추가</button></form>'
    + '<ul class="growth-log" aria-live="polite"></ul>'
    + '<p class="r-note">실행 기록은 이 탭에 프로필별로 저장되고 탭을 닫으면 사라집니다. 완료를 취소하거나 기록을 지우면 이전 대화는 화면에만 남고, 다음 상담은 새 맥락으로 시작합니다.</p>'
    + '<button class="btn btn-sm btn-quiet growth-clear" type="button">' + icon('trash') + '이 프로필의 실행 기록 삭제</button>'
    + '</section>';
}

function line(cls, label, text){
  return text ? '<p class="' + cls + '">' + (label ? '<b>' + label + '</b>' : '') + esc(text) + '</p>' : '';
}

function renderPlan(plan){
  const head = document.querySelector('#rBody .plan-head');
  if(!head) return;
  const steps = plan.steps;
  const doneCount = steps.filter(s => s.done).length;
  head.querySelectorAll('.plan-track i').forEach((bar, i) => {
    bar.className = steps[i] && steps[i].done ? 'done' : i === plan.currentIndex ? 'now' : '';
  });
  head.classList.toggle('complete', plan.complete);
  head.querySelector('.plan-status').innerHTML = plan.complete
    ? '<b>모든 단계 완료</b> · ' + doneCount + ' / ' + steps.length + '<span class="plan-after">실행 기록에 배운 점을 남기고 AI 튜터와 다음 목표를 정해 보세요.</span>'
    : '<b>이번 주 ' + (plan.currentIndex + 1) + '단계</b> · 완료 ' + doneCount + ' / ' + steps.length;
  document.querySelectorAll('#rBody [data-plan-step]').forEach((item, i) => {
    const s = steps[i] || {};
    const st = s.done ? 'done' : i === plan.currentIndex ? 'now' : 'next';
    item.dataset.state = st;
    if(st === 'now') item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
    item.querySelector('.plan-dot').innerHTML = s.done ? icon('check') : String(i + 1);
    item.querySelector('.plan-week').textContent = st === 'now' ? '이번 주' : st === 'done' ? '완료' : '예정';
    item.querySelector('.plan-detail').innerHTML = st === 'now'
      ? line('plan-action', '할 일', s.week) + line('plan-crit', '완료 기준', s.criterion) + line('act-why', '근거', s.reason)
      : st === 'done' ? line('plan-follow', '다음 행동', s.followUp)
        : line('plan-action', '', s.week);
  });
}

function bindGrowth(actions){
  const key = profileKey();
  const card = document.querySelector('#rBody .growth-card');
  const toggles = document.querySelectorAll('#rBody [data-task-toggle]');
  const input = card.querySelector('input');

  function refresh(log){
    let done = 0;
    toggles.forEach((box, index) => {
      const action = actions[index];
      box.checked = log.tasks.some(t => t.title === action.title && t.type === action.type);
      if(box.checked) done++;
    });
    if(actions.length) renderPlan(buildPlan(app.sum, actions, log));
    card.querySelector('.growth-count').textContent = '과제 완료 ' + done + ' / ' + actions.length;
    const entries = [
      ...log.tasks.map(t => ({ date: t.doneAt, text: '완료 · ' + t.title })),
      ...log.notes.map((n, index) => ({ date: n.date, text: '메모 · ' + n.text, index }))
    ].sort((a, b) => Date.parse(b.date) - Date.parse(a.date));
    card.querySelector('ul').innerHTML = entries.map(entry =>
      '<li><time>' + fmtDate(new Date(entry.date)) + '</time><span>' + esc(entry.text) + '</span>'
      + (entry.index === undefined ? '' : '<button type="button" data-remove-note="' + entry.index + '" aria-label="메모 삭제">삭제</button>') + '</li>'
    ).join('');
    emit('growth', log);
  }

  // 기록을 지우면 지운 내용을 인용했을 수 있는 이전 대화를 다음 상담에 보내지 않습니다.
  const restartContext = () => { app.ver++; emit('restart-context'); };

  toggles.forEach((box, index) => {
    // 체크박스를 교체하지 않아 키보드 포커스가 유지됩니다.
    box.onchange = () => {
      refresh(growth.toggleTask(key, actions[index]));
      if(!box.checked) restartContext();
      box.focus({ preventScroll: true });
    };
  });
  card.querySelector('form').onsubmit = e => {
    e.preventDefault();
    if(!input.value.trim()) return input.focus();
    refresh(growth.addNote(key, input.value));
    input.value = '';
    input.focus();
  };
  card.querySelector('ul').onclick = e => {
    const button = e.target.closest('[data-remove-note]');
    if(button){ refresh(growth.removeNote(key, Number(button.dataset.removeNote))); restartContext(); }
  };
  card.querySelector('.growth-clear').onclick = () => {
    if(!window.confirm('현재 프로필의 과제 완료 기록과 실행 메모를 모두 삭제할까요?')) return;
    growth.clearProfile(key);
    restartContext();
    refresh(growth.getProfileLog(key));
    toast('현재 프로필의 실행 기록을 삭제했어요');
  };
  refresh(growth.getProfileLog(key));
}

export function renderResult(){
  if(!app.sum) return;
  const nick = app.profile.nick.trim() || '러너';
  $('recTitle').textContent = nick + ' 님의 러닝 기록';
  $('recDate').textContent = '러닝 기록 · ' + fmtDate(new Date());
  renderCourse();
  renderProfileCard();
  const actions = app.sum.actions || [];
  $('rBody').innerHTML = recordSection() + planSection(actions) + growthSection();
  bindGrowth(actions);
  $('srcNote').innerHTML = '이 기록은 <b>직접 적어주신 내용</b>을 근거로 작성했어요. 입력한 사실과 AI의 해석(분석·강점·추천)을 구분해 표시합니다.'
    + (app.reportFallback ? ' 이번 결과는 통신 오류로 입력 문장만 정리한 것이에요.'
      + (app.usedFallback ? '' : '<br><button class="btn btn-sm btn-quiet" id="reReport" type="button">' + icon('refresh') + '러닝 기록 다시 받기</button>') : '');
}

export function initResult(){
  $('srcNote').addEventListener('click', e => {
    if(e.target.closest('#reReport')) retryReport(renderResult);
  });
  // 코스 지점은 해당 구역으로 스크롤합니다. (해시 라우팅과 겹치지 않게 기본 동작을 막습니다)
  $('course').addEventListener('click', e => {
    const a = e.target.closest('[data-anchor]'); if(!a) return;
    e.preventDefault();
    const target = $(a.dataset.anchor);
    if(target){ target.scrollIntoView({ behavior: 'smooth', block: 'start' }); target.setAttribute('tabindex', '-1'); target.focus({ preventScroll: true }); }
  });
}
