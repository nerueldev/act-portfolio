// 요약 확인 화면: AI가 정리한 항목을 보여주고, 값을 누르면 그 자리에서 고칩니다.
// 고친 값은 app.sum에 저장되고 러닝 기록 보고서를 다시 받습니다(refreshReport).
import { esc } from '../lib/format.js';
import { app, save } from '../state.js';
import { $, icon, toast } from '../ui/dom.js';
import { refreshReport } from './analysis.js';

const ROWS = [
  { label: '희망 직무', fields: [['job']] },
  { label: '전공 · 학년', fields: [['major'], ['grade']] },
  { label: '어학 · 자격', list: 'certs', inline: true, empty: '없음' },
  { label: '경험', list: 'exps', long: true, empty: '적은 경험이 없어요' },
  { label: '고민', list: 'worries', long: true, empty: '적은 고민이 없어요' },
  { label: '드러난 강점', list: 'strengths', tag: 'AI 해석', empty: 'AI가 강점을 정리하지 못했어요' }
];

const value = (f, i, text, long) => '<button type="button" class="sum-val" data-f="' + f + '"'
  + (i === null ? '' : ' data-i="' + i + '"') + (long ? ' data-long="1"' : '') + ' aria-label="' + esc(text) + ' 고치기">'
  + esc(text) + icon('pencil') + '</button>';

export function renderSummary(){
  const sum = app.sum; if(!sum) return;
  const nick = app.profile.nick.trim() || '러너';
  $('sumTitle').textContent = nick + ' 님의 기록을 이렇게 정리해봤어요.';
  $('sumBody').innerHTML = ROWS.map((row, n) => {
    let dd;
    if(row.fields) dd = row.fields.map(([f]) => value(f, null, sum[f] || '미입력')).join(' <span class="muted">·</span> ');
    else {
      const items = Array.isArray(sum[row.list]) ? sum[row.list] : [];
      dd = items.length
        ? '<ul class="' + (row.inline ? 'sum-inline' : 'sum-list') + '">' + items.map((t, i) => '<li>' + value(row.list, i, t, row.long) + '</li>').join('') + '</ul>'
        : '<span class="sum-empty">' + row.empty + '</span>';
    }
    return '<div style="animation-delay:' + (n * 50) + 'ms"><dt>' + row.label + (row.tag ? ' <span class="tag tag-info">' + row.tag + '</span>' : '')
      + '</dt><dd>' + dd + '</dd></div>';
  }).join('');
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
  const box = document.createElement('div');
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
