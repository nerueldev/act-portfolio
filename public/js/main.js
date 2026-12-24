// 앱 진입점: 화면 라우터(해시), 상단바(진행 단계·모드 표시·메뉴), 초기화, 저장된 세션 복원.
// 기능별 코드는 features/*, 순수 로직은 lib/*, 공유 상태는 state.js에 있습니다.
import { VIEWS, guard, createInitialState, loadSession, clearSession } from './lib/store.js';
import * as growth from './lib/growth.js';
import { health } from './lib/api.js';
import { app, save } from './state.js';
import { $, toast, closeTopDialog, closeAllDialogs } from './ui/dom.js';
import { invalidate, ensureAnalyzed, ensureReport, setReportLoading, syncFallbackNote } from './features/analysis.js';
import { initIntake, fillForm, fillSample, checkRequired } from './features/intake.js';
import { initSummary, renderSummary, closeEditor } from './features/summary.js';
import { initResult, renderResult } from './features/result.js';
import { initChat, startChat, restoreChat } from './features/chat.js';
import { initMentor, renderMentors } from './features/mentor.js';
import { initLanding } from './features/landing.js';

const PHASE = { consent: 'profile', input: 'profile', strength: 'profile', worry: 'profile', summary: 'profile', result: 'record', 'ai-chat': 'chat', pacemaker: 'mentor' };
const PHASES = ['profile', 'record', 'chat', 'mentor'];
const TITLE = { start: 'ACT · AI Career Tutor', consent: '시작 전 확인', input: '기본 정보', strength: '경험', worry: '고민', summary: '기록 확인', result: '러닝 기록', 'ai-chat': 'AI 상담', pacemaker: '멘토' };

const menuBtn = $('menuBtn'), menuPanel = $('menuPanel'), modeBtn = $('modeBadge'), modePanel = $('modePanel');
function setPopover(btn, panel, open){ panel.hidden = !open; btn.setAttribute('aria-expanded', String(open)); }
function closePopovers(){ setPopover(menuBtn, menuPanel, false); setPopover(modeBtn, modePanel, false); }

function syncJourney(name){
  const phase = PHASE[name];
  const at = PHASES.indexOf(phase);
  document.querySelectorAll('.journey a').forEach(a => {
    const i = PHASES.indexOf(a.dataset.phase);
    if(i === at) a.setAttribute('aria-current', 'step'); else a.removeAttribute('aria-current');
    a.classList.toggle('done', at > -1 && i < at);
  });
}

function go(name, push = true){
  if(!VIEWS.includes(name)) name = 'start';
  if(app.profile.preview && INTAKE.includes(name)) leavePreview();
  const allowed = guard(name, app.profile);
  if(allowed !== name){ name = allowed; push = false; history.replaceState({ view: name }, '', '#' + name); }
  const next = $('view-' + name); if(!next) return;
  closeEditor(); closeAllDialogs(); closePopovers();
  document.querySelectorAll('.view.active').forEach(v => v.classList.remove('active'));
  next.classList.add('active');
  app.view = name;
  document.body.dataset.view = name;
  document.title = name === 'start' ? TITLE.start : TITLE[name] + ' · ACT';
  syncJourney(name);
  if(push && location.hash !== '#' + name) history.pushState({ view: name }, '', '#' + name);
  window.scrollTo({ top: 0, behavior: 'auto' });
  if(name !== 'start') $('main').focus({ preventScroll: true });

  if(name === 'summary') ensureAnalyzed(renderSummary);
  if(name === 'result'){ $('previewNote').hidden = !app.profile.preview; setReportLoading(!app.reported); ensureAnalyzed(() => ensureReport(renderResult)); }
  if(name === 'ai-chat') ensureAnalyzed(() => ensureReport(startChat));
  if(name === 'pacemaker') renderMentors();
}

/* 예시 기록 먼저 보기: 결과 화면이 어떤 모습인지 입력 없이 바로 보여줍니다.
   합성 프로필만 쓰므로 동의를 받지 않고, 내 기록을 시작하면 예시를 비운 뒤 동의부터 받습니다.
   실시간 모드에서는 동의 없이 외부 AI를 부르게 되므로 버튼을 숨깁니다(landing.css). */
const INTAKE = ['consent', 'input', 'strength', 'worry'];
function leavePreview(){
  app.profile = createInitialState();
  invalidate(); fillForm(); save();
}
function startPreview(){
  if(app.mode === 'live') return go('consent');
  const { preview, agree, ...typed } = app.profile;
  if(!preview && Object.values(typed).some(Boolean)){
    if(!window.confirm('적어주신 내용과 기존 분석·상담을 비우고 예시 기록을 볼까요?')) return;
  }
  if(!preview){
    app.profile = createInitialState();
    fillSample(0);
    Object.assign(app.profile, { agree: true, preview: true });
    invalidate(); fillForm(); save();
  }
  go('result');
}

function applyMode(mode){
  app.mode = mode === 'live' ? 'live' : 'demo';
  document.body.dataset.mode = app.mode;
  if(app.mode === 'live'){
    $('modeLabel').textContent = '실시간 모드';
    $('modeTitle').textContent = '지금은 실시간 AI 모드예요';
    $('modeBody').textContent = '적어주신 내용과 상담을 외부 AI로 보내 답변을 받아요. 최신 정보가 필요한 질문은 웹 검색 출처와 함께 답해드려요.';
  }
}

function resetAll(){
  if(!window.confirm('이 탭의 입력·분석·상담과 모든 실행 기록을 지울까요? 이 브라우저에 남은 이전 버전의 실행 기록도 삭제됩니다.')) return;
  growth.clearAll();
  app.profile = createInitialState();
  invalidate();
  restoreChat({ persona: 'coach' }, false);
  $('chatTa').value = '';
  $('chatLive').textContent = '';
  fillForm();
  clearSession(); // invalidate()가 저장한 빈 세션도 지웁니다.
  history.replaceState({ view: 'start' }, '', '#start');
  go('start', false);
  toast('저장된 기록을 초기화했어요');
}

function bindShell(){
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-go]');
    if(t){
      e.preventDefault();
      if(t.disabled){ toast('동의를 체크해야 다음 걸음으로 갈 수 있어요'); return; }
      if(t.id === 'inputNext' && !checkRequired()) return;
      go(t.dataset.go);
      return;
    }
    if(!menuPanel.contains(e.target) && !menuBtn.contains(e.target) && !modePanel.contains(e.target) && !modeBtn.contains(e.target)) closePopovers();
  });
  $('previewBtn').addEventListener('click', startPreview);
  menuBtn.addEventListener('click', () => { const open = menuPanel.hidden; closePopovers(); setPopover(menuBtn, menuPanel, open); });
  modeBtn.addEventListener('click', () => { const open = modePanel.hidden; closePopovers(); setPopover(modeBtn, modePanel, open); });
  $('resetSessionBtn').addEventListener('click', () => { closePopovers(); resetAll(); });
  document.addEventListener('keydown', e => {
    if(e.key !== 'Escape') return;
    if(closeTopDialog()) return;
    if(!menuPanel.hidden || !modePanel.hidden){ closePopovers(); return; }
    closeEditor();
  });
  window.addEventListener('popstate', e => go((e.state && e.state.view) || (location.hash || '#start').slice(1), false));

  /* iOS Safari는 키보드가 올라와도 100dvh가 줄지 않아, 실제로 보이는 높이를 상담 화면 높이로 씁니다. */
  if(window.visualViewport){
    const vv = window.visualViewport;
    const fit = () => document.documentElement.style.setProperty('--app-h', Math.round(vv.height) + 'px');
    vv.addEventListener('resize', fit); fit();
  }
}

/* 저장된 진행 상황을 되살립니다. */
function restore(){
  const saved = loadSession(); if(!saved || !saved.state) return;
  Object.keys(app.profile).forEach(k => { if(typeof saved.state[k] === typeof app.profile[k]) app.profile[k] = saved.state[k]; });
  if(saved.sum && typeof saved.sum === 'object'){
    app.sum = saved.sum; app.analyzed = true; app.usedFallback = Boolean(saved.usedFallback);
    // 요약·보고서 분리 이전에 저장된 기록은 보고서 항목이 이미 들어 있습니다.
    app.reported = saved.reported === undefined ? Array.isArray(app.sum.mapPoints) : Boolean(saved.reported);
    app.reportFallback = Boolean(saved.reportFallback);
    syncFallbackNote();
  }
  restoreChat(saved, app.analyzed);
}

bindShell();
initLanding();
initIntake();
initSummary();
initResult();
initChat();
initMentor();
restore();
fillForm();
$('reAnalyze').addEventListener('click', () => { invalidate(); syncFallbackNote(); go(app.view, false); });
health().then(info => applyMode(info.mode || (info.demoMode ? 'demo' : 'live'))).catch(() => {});
go((location.hash || '#start').slice(1), false);
