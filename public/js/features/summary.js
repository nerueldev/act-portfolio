// 요약 확인 화면: AI가 정리한 기록을 이야기하듯 카드로 보여주고, 하이라이트된 값을 누르면 그 자리에서 고칩니다.
// 고친 값은 app.sum에 저장되고 러닝 기록 보고서를 다시 받습니다(refreshReport).
import { esc, fmtDate } from '../lib/format.js';
import { app, save } from '../state.js';
import { $, icon, toast } from '../ui/dom.js';
import { refreshReport } from './analysis.js';

const value = (cls, f, i, text, inner) => '<button type="button" class="sum-val ' + cls + '" data-f="' + f + '"'
  + (i === null ? '' : ' data-i="' + i + '"') + (inner ? ' data-long="1"' : '') + ' aria-label="' + esc(text) + ' 고치기">'
  + (inner ? '<span class="mk-in">' + esc(text) + '</span>' : esc(text)) + '</button>';
// 짧은 값은 칩, 긴 문장은 형광펜으로 표시합니다.
const chip = (f, i, text, warm) => value('hl' + (warm ? ' warm' : ''), f, i, text, false);
const mark = (f, i, text, cool) => value('mk' + (cool ? ' cool' : ''), f, i, text, true);
const list = key => (Array.isArray(app.sum[key]) ? app.sum[key] : []);

export function renderSummary(){
  const sum = app.sum; if(!sum) return;
  const nick = app.profile.nick.trim() || '러너';
  $('sumTitle').innerHTML = esc(nick) + ' 님의 러닝 기록,<br />이렇게 정리해봤어요.';
  $('sumDate').textContent = 'AI SUMMARY · ' + fmtDate(new Date());
  const exps = list('exps'), strengths = list('strengths'), certs = list('certs'), worries = list('worries');
  const cards = [
    ['DESTINATION · 다음 목적지', '지금은 ' + chip('job', null, sum.job || '미입력') + ' 쪽을 목적지로 두고 계시네요.'],
    ['CURRENT · 현재 위치', chip('major', null, sum.major || '미입력') + ' ' + chip('grade', null, sum.grade || '미입력') + ' 구간을 달리고 있어요.'],
    certs.length && ['GEAR · 갖춘 것', certs.map((t, i) => chip('certs', i, t, true)).join(' ') + ' 벌써 챙겨두셨네요.'],
    ['STRENGTH · 잘 뛰는 구간', exps.length
      ? '지금까지 ' + exps.map((t, i) => mark('exps', i, t)).join(', ') + ' 같은 구간을 달려왔어요.'
      : '아직 적은 경험이 없어서 기본 정보만으로 코스를 그릴게요.'],
    // 강점은 AI의 해석이므로 직접 적은 기록과 카드를 나누고, 뽑아준 값이 있을 때만 보여줍니다.
    strengths.length && ['AI READING · AI가 읽은 강점', strengths.map((t, i) => mark('strengths', i, t)).join(', ') + ' 이런 강점이 드러나요.'],
    worries.length && ['PACE · 페이스가 흔들리는 구간', worries.map((t, i) => mark('worries', i, t, true)).join(', ') + ' 이 고민에서 페이스가 흔들리고 있네요. 이 구간부터 함께 코스를 잡아볼게요.']
  ].filter(Boolean);
  $('sumBody').innerHTML = cards.map(([k, body], n) =>
    '<div class="sum-card" style="animation-delay:' + ((n + 1) * 90) + 'ms"><h2 class="sum-k">' + k + '</h2><p class="sum-p">' + body + '</p></div>').join('');
}

let editing = null; // { el, old }

export function closeEditor(){
  if(!editing) return;
  const { el, old } = editing; editing = null;
  el.hidden = false;
  el.nextElementSibling?.classList.contains('edit-box') && el.nextElementSibling.remove();
  if(old !== undefined) el.focus({ preventScroll: true });
}

function commit(input){
  const { el } = editing;
  const v = input.value.trim();
  const f = el.dataset.f, i = el.dataset.i;
  closeEditor();
  if(!v) return;
  if(i === undefined) app.sum[f] = v; else app.sum[f][Number(i)] = v;
  save(); refreshReport();
  renderSummary();
  const fresh = $('sumBody').querySelector('.sum-val[data-f="' + f + '"]' + (i === undefined ? '' : '[data-i="' + i + '"]'));
  if(fresh){ fresh.classList.add('saved'); fresh.focus({ preventScroll: true }); }
  toast('고친 내용을 반영했어요. 러닝 기록도 다시 정리할게요');
}

function openEditor(el){
  closeEditor();
  const old = el.textContent.trim();
  editing = { el, old };
  const box = document.createElement('span');
  box.className = 'edit-box';
  const input = document.createElement(el.dataset.long ? 'textarea' : 'input');
  input.className = 'edit-input';
  input.value = old;
  input.maxLength = 300;
  input.setAttribute('aria-label', '고칠 내용');
  if(input.tagName === 'TEXTAREA') input.rows = 2;
  const ok = document.createElement('button');
  ok.type = 'button'; ok.className = 'icon-btn ok'; ok.setAttribute('aria-label', '저장'); ok.innerHTML = icon('check');
  const no = document.createElement('button');
  no.type = 'button'; no.className = 'icon-btn'; no.setAttribute('aria-label', '취소'); no.innerHTML = icon('close');
  box.append(input, ok, no);
  el.hidden = true;
  el.after(box);
  input.focus(); input.select();
  input.addEventListener('keydown', e => {
    if(e.key === 'Enter' && (!e.shiftKey || input.tagName === 'INPUT')){ e.preventDefault(); commit(input); }
    if(e.key === 'Escape'){ e.preventDefault(); e.stopPropagation(); closeEditor(); }
  });
  ok.addEventListener('click', () => commit(input));
  no.addEventListener('click', () => closeEditor());
}

export function initSummary(){
  $('sumBody').addEventListener('click', e => {
    const el = e.target.closest('.sum-val');
    if(el) openEditor(el);
  });
}
