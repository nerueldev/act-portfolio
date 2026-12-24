// AI 상담 화면: 대화, 추천 질문, 말투, 상담 맥락 표시, 멘토 연결 잠금.
// 서버 요청 본문: { userText, summary, history(최근 6개), persona, growthLog? } → backend/http/validate.js가 검사합니다.
import { clean, esc, fmtChat, sourceList } from '../lib/format.js';
import { request } from '../lib/api.js';
import * as growth from '../lib/growth.js';
import { app, save, on, addSerializer } from '../state.js';
import { $, icon, toast } from '../ui/dom.js';
import { profileKey } from './result.js';

/* 멘토 연결은 AI 상담을 건너뛰지 않도록 UNLOCK_TURNS번 대화하거나 AI가 추천하면 열립니다.
   열린 뒤 안내를 닫으면 COOLDOWN_TURNS턴 쉬고, 직접 요청하면 언제든 다시 보여줍니다. */
const UNLOCK_TURNS = 3, COOLDOWN_TURNS = 3, NUDGE_TURN = 3;
const MENTOR_REQUEST_RE = /(멘토|선배|현직자|페이스메이커|1:1|일대일|사람(과|이랑|한테)|직접\s*상담|상담\s*(연결|받|신청))/;
// 최초 상담에서만 보여주는 추천 질문. 이후에는 AI가 생성한 질문으로 바뀝니다.
const INITIAL_QUESTIONS = ['추천 활동으로 3개월 실행 계획을 짜주세요', '지금 지원할 수 있는 인턴 공고가 있나요?', '희망 직무에 도움이 되는 교육과정을 알려주세요'];
// 웹 검색이 섞이면 답변까지 수십 초 걸릴 수 있어, 기다리는 동안 진행 단계를 보여줍니다.
const TYPING_STEPS = [[0, '질문을 살펴보고 있어요'], [4000, '필요한 정보를 찾고 있어요'], [14000, '자료의 출처를 확인하고 있어요'], [28000, '답변을 정리하고 있어요. 조금만 기다려주세요']];
const MENTOR_COPY = {
  request: '원하시면 지금 바로 페이스메이커와 1:1로 이야기해볼 수 있어요.',
  ai: '이 부분은 실제 경험이 있는 페이스메이커에게 물어보면 더 구체적으로 들을 수 있어요.',
  long: '지금까지 나눈 이야기를 바탕으로 페이스메이커와 함께 코스를 점검해볼 수도 있어요.',
  prep: '멘토에게 가져갈 질문을 AI와 먼저 정리해볼까요? 궁금한 점을 조금 더 이야기해주시면 멘토 연결이 열려요.'
};
const PERSONA_NAME = { coach: '든든한 코치', senior: '친근한 선배', expert: '냉철한 전문가' };

const freshMentor = () => ({ turn: 0, cooldownUntil: 0, shownOnce: false, unlocked: false });
let started = false, sending = false;
let chatLog = [], historyStart = 0, lastSuggest = [], mentor = freshMentor(), persona = 'coach';
let chatEl, suggestEl, inputEl, sendEl, liveEl;

export const isMentorUnlocked = () => mentor.unlocked;

/* 대화 목록만 스크롤합니다. scrollIntoView는 화면 전체를 움직입니다. */
function scrollToEnd(){ chatEl.scrollTo({ top: chatEl.scrollHeight, behavior: 'smooth' }); }

const AVATAR = '<span class="msg-av"><img src="assets/logo.jpg" alt="ACT 튜터" width="32" height="32" /></span>';
function answerTags(m){
  const tags = [];
  if(m.mode === 'demo') tags.push('<span class="tag tag-demo bub-demo" title="외부 AI를 호출하지 않은 예시 응답입니다">데모 예시 응답</span>');
  if(m.searchStatus === 'cited') tags.push('<span class="tag tag-info">' + icon('search') + '웹 검색 · 출처 ' + (m.sources || []).length + '건</span>');
  if(m.searchStatus === 'unverified' || m.searchStatus === 'fallback') tags.push('<span class="tag tag-demo">최신 정보 확인 필요</span>');
  return tags.length ? '<div class="bub-tags">' + tags.join('') + '</div>' : '';
}

// m: { role:'user'|'act', text, sources?, mode?, searchStatus? }
function bubble(m){
  const el = document.createElement('article');
  if(m.role === 'user'){
    el.className = 'msg me';
    el.innerHTML = '<div class="bub">' + esc(m.text) + '</div>';
  } else {
    el.className = 'msg ai';
    // 출처는 본문에 섞지 않고 답변 아래 목록 한곳에만 보여줍니다.
    const refs = (m.sources || []).filter(s => s && (s.title || /^https?:\/\//.test(s.url)));
    el.innerHTML = AVATAR + '<div class="bub">' + answerTags({ ...m, sources: refs }) + '<div class="bub-body">' + fmtChat(m.text, refs) + '</div>' + (refs.length ? sourceList(refs) : '') + '</div>';
  }
  chatEl.insertBefore(el, suggestEl);
  scrollToEnd();
  return el;
}

function typing(){
  const el = document.createElement('article');
  el.className = 'msg ai';
  el.innerHTML = AVATAR + '<div class="bub"><span class="typing" aria-hidden="true"><i></i><i></i><i></i></span><span class="typing-lb"></span></div>';
  const lb = el.querySelector('.typing-lb');
  const timers = TYPING_STEPS.map(([ms, text]) => setTimeout(() => { lb.textContent = text; }, ms));
  chatEl.insertBefore(el, suggestEl); scrollToEnd();
  return () => { timers.forEach(clearTimeout); el.remove(); };
}

/* 추천 질문은 항상 마지막 답변 바로 아래에 둡니다. */
function showSuggestions(questions){
  const items = (questions || []).filter(Boolean).slice(0, 3);
  if(!items.length){ suggestEl.innerHTML = ''; suggestEl.hidden = true; return; }
  lastSuggest = items;
  suggestEl.hidden = false;
  suggestEl.innerHTML = items.map(s => '<button class="chip" type="button">' + esc(s) + '</button>').join('');
  chatEl.appendChild(suggestEl);
  scrollToEnd();
}

function renderMentorLink(){
  const link = $('mentorLink'), journey = $('journeyMentor');
  link.classList.toggle('locked', !mentor.unlocked);
  link.setAttribute('aria-disabled', String(!mentor.unlocked));
  journey.setAttribute('aria-disabled', String(!mentor.unlocked));
  // 잠긴 동안에는 data-go를 빼서 공통 화면 이동이 동작하지 않게 합니다.
  if(mentor.unlocked){
    link.dataset.go = 'pacemaker'; journey.dataset.go = 'pacemaker';
    link.innerHTML = '멘토 연결하기 <span aria-hidden="true">→</span>';
    $('mentorHint').textContent = '멘토 연결이 열렸어요. (프로토타입)';
  } else {
    delete link.dataset.go; delete journey.dataset.go;
    const left = Math.max(1, UNLOCK_TURNS - mentor.turn);
    link.innerHTML = icon('lock') + '멘토 연결 · ' + left + '회 남음';
    $('mentorHint').textContent = 'AI와 ' + left + '번 더 이야기하거나 AI가 추천하면 열려요.';
  }
}
function lockedMentorClick(e){
  if(mentor.unlocked) return;
  e.preventDefault();
  toast('AI와 ' + Math.max(1, UNLOCK_TURNS - mentor.turn) + '번 더 이야기하면 멘토 연결이 열려요');
}

// 상담에 함께 전달되는 정보를 그대로 보여줍니다. (사용자가 무엇이 AI에게 가는지 알 수 있게)
export function renderContext(log = growth.getProfileLog(profileKey())){
  const s = app.sum || {};
  const sent = growth.toChatPayload(log);
  $('chatContext').innerHTML = [
    ['희망 직무', s.job], ['전공 · 학년', [s.major, s.grade].filter(Boolean).join(' · ')],
    ['추천 과제', (s.actions || []).length + '개'], ['실행 기록', sent.length ? sent.length + '건 전달' : '없음']
  ].map(([k, v]) => '<div><dt>' + k + '</dt><dd title="' + esc(v || '') + '">' + esc(v || '미입력') + '</dd></div>').join('');
}

/* 직접 요청은 항상, AI 추천은 쉬는 턴이 아닐 때만, 대화가 길어지면 한 번만 가볍게 안내합니다. */
function nudgeKind(userText, aiMentor){
  // 긴 글은 본문의 '선배'·'멘토' 같은 단어가 아니라 첫 줄·마지막 줄의 짧은 요청 문장만 봅니다. (backend/services/intent.js intentPart와 같은 기준)
  let ask = userText;
  if(userText.length > 300){
    const lines = userText.split('\n').map(s => s.trim()).filter(Boolean);
    ask = [lines[0], lines[lines.length - 1]].filter(s => s.length <= 150).join(' ');
  }
  if(MENTOR_REQUEST_RE.test(ask)) return mentor.unlocked ? 'request' : 'prep';
  if(mentor.turn < mentor.cooldownUntil) return '';
  if(aiMentor) return 'ai';
  if(!mentor.shownOnce && mentor.turn >= NUDGE_TURN) return 'long';
  return '';
}
function showMentorNudge(kind){
  chatEl.querySelector('.mentor-nudge')?.remove();
  if(!kind) return;
  // 잠긴 상태의 준비 안내는 멘토 안내로 치지 않아, 해금되는 턴에 한 번 안내가 나가도록 둡니다.
  if(kind !== 'prep') mentor.shownOnce = true;
  const el = document.createElement('div');
  el.className = 'mentor-nudge';
  el.innerHTML = esc(MENTOR_COPY[kind]) + (kind === 'prep' ? '' :
    '<div class="mentor-nudge-acts"><button class="mentor-nudge-go" type="button" data-go="pacemaker">멘토 보기</button>'
    + '<button class="mentor-nudge-x" type="button">계속 질문하기</button></div>');
  chatEl.insertBefore(el, suggestEl);
}

function afterReply(res, userText){
  mentor.turn++;
  if(res.mentor || mentor.turn >= UNLOCK_TURNS) mentor.unlocked = true;
  renderMentorLink();
  showMentorNudge(nudgeKind(userText, Boolean(res.mentor)));
  showSuggestions(res.suggestions && res.suggestions.length ? res.suggestions : INITIAL_QUESTIONS);
}

/* 실패한 답변은 대화 기록과 멘토 해금 횟수에 넣지 않고, 같은 질문을 다시 보낼 수 있게 합니다. */
function failBubble(userEl, text, message){
  const el = bubble({ role: 'act', text: '답변을 받아오지 못했어요. ' + (message || '잠시 후 다시 시도해주세요.') });
  el.classList.add('err');
  const actions = document.createElement('div');
  actions.className = 'msg-actions';
  actions.innerHTML = '<button class="btn-sm quiet retry" type="button">' + icon('refresh') + '다시 보내기</button>';
  actions.querySelector('button').addEventListener('click', () => { el.remove(); userEl.remove(); send(text); });
  el.querySelector('.bub').appendChild(actions);
  liveEl.textContent = '답변을 받아오지 못했어요. 다시 보내기 버튼을 눌러주세요.';
  showSuggestions(lastSuggest);
}

async function send(raw){
  const text = String(raw || '').trim();
  // 답변을 기다리는 동안 다시 보내면 순서가 꼬이고 멘토 해금 횟수가 부풀어 막아둡니다.
  if(!text || sending) return;
  sending = true; sendEl.disabled = true;
  const v = app.ver;
  showSuggestions([]);
  const userEl = bubble({ role: 'user', text });
  inputEl.value = ''; fitInput();
  const stopTyping = typing();
  try {
    const history = chatLog.slice(Math.max(historyStart, chatLog.length - 6)).map(m => ({ role: m.role, text: m.text.slice(0, 3000) }));
    const body = { userText: text, summary: app.sum, history, persona };
    const growthLog = growth.toChatPayload(growth.getProfileLog(profileKey()));
    if(growthLog.length) body.growthLog = growthLog;
    const res = await request('chat', body);
    stopTyping();
    if(v !== app.ver) return; // 기다리는 사이 입력이나 기록이 바뀌었습니다.
    const reply = { role: 'act', text: clean(res.text), raw: res.text, sources: res.sources || [], mode: res.mode, searchStatus: res.searchStatus };
    bubble({ ...reply, text: res.text });
    liveEl.textContent = 'AI 답변: ' + reply.text;
    chatLog.push({ role: 'user', text }, reply);
    afterReply(res, text);
    save();
  } catch(err){
    console.error('[ACT] 상담 오류:', err);
    stopTyping();
    if(v === app.ver) failBubble(userEl, text, err.message);
  } finally {
    sending = false; sendEl.disabled = false;
  }
}

function fitInput(){
  inputEl.style.height = 'auto';
  inputEl.style.height = Math.min(160, inputEl.scrollHeight) + 'px';
}

function syncPersona(){
  $('persona').querySelectorAll('.pchip').forEach(x => {
    const isOn = x.dataset.p === persona;
    x.classList.toggle('on', isOn); x.setAttribute('aria-checked', String(isOn)); x.tabIndex = isOn ? 0 : -1;
  });
}

export function startChat(){
  renderContext();
  if(started || !app.sum) return;
  started = true;
  bubble({ role: 'act', mode: null, text: '무엇을 도와드릴까요?\n궁금한 내용을 질문해주세요.\n\n먼저 질문하기 어려우시다면, 추천 질문은 다음과 같습니다.' });
  // 새로고침 전에 나눈 대화가 있으면 이어서 보여줍니다.
  chatLog.forEach(m => bubble(m.role === 'user' ? m : { ...m, text: m.raw || m.text }));
  renderMentorLink();
  showSuggestions(lastSuggest.length ? lastSuggest : INITIAL_QUESTIONS);
}

export function resetChat(){
  if(!started && !chatLog.length) return;
  started = false; historyStart = 0; chatLog = []; lastSuggest = []; mentor = freshMentor();
  chatEl.querySelectorAll('.msg, .mentor-nudge').forEach(el => el.remove());
  showSuggestions([]); renderMentorLink();
}

// 기록을 지운 뒤에는 대화는 화면에 남기되, 지운 기록을 인용했을 수 있는 답변을 다음 요청에 보내지 않습니다.
export function restartContext(){
  historyStart = chatLog.length;
  lastSuggest = [];
  if(started) showSuggestions(INITIAL_QUESTIONS);
  save();
}

export function restoreChat(saved, analyzed){
  if(analyzed && Array.isArray(saved.chatLog)) chatLog = saved.chatLog;
  historyStart = analyzed && Number.isInteger(saved.historyStart) ? Math.max(0, Math.min(chatLog.length, saved.historyStart)) : 0;
  if(Array.isArray(saved.lastSuggest)) lastSuggest = saved.lastSuggest;
  if(analyzed && saved.mentor) mentor = Object.assign(freshMentor(), saved.mentor);
  persona = PERSONA_NAME[saved.persona] ? saved.persona : 'coach';
  syncPersona();
  renderMentorLink();
}

export function initChat(){
  chatEl = $('chat'); suggestEl = $('chatSuggest'); inputEl = $('chatTa'); sendEl = $('chatSend'); liveEl = $('chatLive');
  addSerializer(() => ({ historyStart, chatLog, lastSuggest, mentor, persona }));
  on('invalidate', resetChat);
  on('restart-context', restartContext);
  on('growth', log => renderContext(log));

  $('chatForm').addEventListener('submit', e => { e.preventDefault(); send(inputEl.value); });
  inputEl.addEventListener('input', fitInput);
  inputEl.addEventListener('keydown', e => {
    if(e.key === 'Enter' && !e.shiftKey && !e.isComposing){ e.preventDefault(); send(inputEl.value); }
  });
  suggestEl.addEventListener('click', e => { const c = e.target.closest('.chip'); if(c) send(c.textContent.trim()); });
  chatEl.addEventListener('click', e => {
    if(!e.target.closest('.mentor-nudge-x')) return;
    e.target.closest('.mentor-nudge')?.remove();
    mentor.cooldownUntil = mentor.turn + COOLDOWN_TURNS;
    save(); inputEl.focus();
  });

  /* 말투 선택 — 다음 답변부터 반영됩니다. 화살표 키로도 고를 수 있습니다(radiogroup). */
  const personaEl = $('persona');
  const pick = b => {
    if(!b || b.dataset.p === persona) return;
    persona = b.dataset.p; syncPersona(); save(); b.focus();
    toast('다음 답변부터 ' + PERSONA_NAME[persona] + ' 말투로 이야기할게요');
  };
  personaEl.addEventListener('click', e => pick(e.target.closest('.pchip')));
  personaEl.addEventListener('keydown', e => {
    if(!['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'].includes(e.key)) return;
    e.preventDefault();
    const chips = [...personaEl.querySelectorAll('.pchip')];
    const i = chips.findIndex(c => c.dataset.p === persona);
    pick(chips[(i + (['ArrowRight', 'ArrowDown'].includes(e.key) ? 1 : chips.length - 1)) % chips.length]);
  });

  $('mentorLink').addEventListener('click', lockedMentorClick);
  $('journeyMentor').addEventListener('click', lockedMentorClick);
  syncPersona();
  renderMentorLink();
}
