// 멘토(페이스메이커) 화면 — 프로토타입. 예약은 화면 흐름만 있고 서버로 아무것도 보내지 않습니다.
import { esc, DOW, fmtDate, fmtFull, plusHour, nextDates } from '../lib/format.js';
import { PACERS, pacerLabel } from '../lib/store.js';
import { $, openDialog, closeDialog, toast } from '../ui/dom.js';

let current = null, pickedDate = null, pickedTime = '';

export function renderMentors(){
  $('prow').innerHTML = PACERS.map((p, i) => '<article class="pcard">'
    + '<div class="pcard-top"><img class="pfig" src="' + p.img + '" alt="" width="52" height="52" />'
    + '<div><h2 class="pl-n">' + esc(pacerLabel(p)) + '</h2><p class="pl-r">' + esc(p.job) + '</p></div></div>'
    + '<p class="pl-head">' + esc(p.headline) + '</p>'
    + '<p class="pl-course">' + esc(p.course) + '</p>'
    + '<div class="pl-tags">' + p.tags.map(t => '<span class="tag">' + esc(t) + '</span>').join('') + '</div>'
    + '<button class="btn btn-quiet btn-block" type="button" data-book="' + i + '">상담 일정 보기</button>'
    + '</article>').join('');
}

function renderTimes(){
  $('bkTimes').innerHTML = current.times.map(t =>
    '<button class="bk-time" type="button" data-t="' + t + '"' + (pickedDate ? '' : ' disabled') + (t === pickedTime ? ' aria-pressed="true"' : '') + '>' + t + '</button>').join('');
}
function updateSelection(){
  const sel = $('bkSel');
  sel.className = 'bk-sel' + (pickedDate && pickedTime ? '' : ' empty');
  sel.textContent = pickedDate && pickedTime ? fmtFull(pickedDate) + ' ' + pickedTime + ' ~ ' + plusHour(pickedTime) + ' (60분)'
    : pickedDate ? fmtFull(pickedDate) + ' · 시간을 선택해주세요' : '날짜와 시간을 선택해주세요';
}

function openModal(i){
  const p = PACERS[i]; if(!p) return;
  current = p; pickedDate = null; pickedTime = '';
  $('mcFig').src = p.img;
  $('mcName').textContent = pacerLabel(p);
  $('mcJob').textContent = p.job + ' · ' + p.headline;
  $('mcCourse').textContent = p.course;
  $('mcStory').textContent = p.story;
  $('bkDates').innerHTML = nextDates(10).map(d => '<button class="bk-date" type="button" data-d="' + fmtDate(d) + '">'
    + '<span>' + (d.getMonth() + 1) + '월 (' + DOW[d.getDay()] + ')</span><b>' + d.getDate() + '</b></button>').join('');
  renderTimes(); updateSelection();
  openDialog($('modal'), $('modalClose'));
}
export const closeModal = () => closeDialog($('modal'));
export const closeConfirm = () => closeDialog($('bkConfirm'));

export function initMentor(){
  $('prow').addEventListener('click', e => {
    const b = e.target.closest('[data-book]');
    if(b) openModal(Number(b.dataset.book));
  });
  $('bkDates').addEventListener('click', e => {
    const b = e.target.closest('.bk-date'); if(!b) return;
    $('bkDates').querySelectorAll('.bk-date').forEach(x => x.classList.toggle('on', x === b));
    pickedDate = new Date(b.dataset.d + 'T00:00:00'); pickedTime = '';
    renderTimes(); updateSelection();
  });
  $('bkTimes').addEventListener('click', e => {
    const b = e.target.closest('.bk-time'); if(!b || b.disabled) return;
    $('bkTimes').querySelectorAll('.bk-time').forEach(x => x.classList.toggle('on', x === b));
    pickedTime = b.dataset.t; updateSelection();
  });
  $('modalClose').addEventListener('click', closeModal);
  $('modal').addEventListener('click', e => { if(e.target === $('modal')) closeModal(); });
  $('bookBtn').addEventListener('click', () => {
    if(!pickedDate){ toast('날짜를 먼저 선택해주세요'); return; }
    if(!pickedTime){ toast('시간을 선택해주세요'); return; }
    $('bkcName').textContent = pacerLabel(current) + ' · 1:1 화상 상담';
    $('bkcTime').textContent = fmtFull(pickedDate) + ' ' + pickedTime + ' ~ ' + plusHour(pickedTime);
    openDialog($('bkConfirm'), $('bkcOk'));
  });
  $('bkcNo').addEventListener('click', closeConfirm);
  $('bkConfirm').addEventListener('click', e => { if(e.target === $('bkConfirm')) closeConfirm(); });
  $('bkcOk').addEventListener('click', () => {
    closeConfirm(); closeModal();
    // 예약 서버가 없습니다. 확정됐다고 알리면 사실이 아닌 안내가 됩니다.
    toast('프로토타입 화면이라 실제 예약은 접수되지 않았어요');
  });
}
