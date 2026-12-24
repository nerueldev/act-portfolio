// 멘토(페이스메이커) 화면 — 프로토타입. 예약은 화면 흐름만 있고 서버로 아무것도 보내지 않습니다.
import { esc, DOW, fmtDate, fmtFull, plusHour, nextDates } from '../lib/format.js';
import { PACERS, pacerLabel } from '../lib/store.js';
import { $, openDialog, closeDialog, toast } from '../ui/dom.js';

let current = null, pickedDate = null, pickedTime = '';

export function renderMentors(){
  $('prow').innerHTML = PACERS.map((p, i) => '<article class="pcard" aria-labelledby="pl' + i + '">'
    + '<img class="pfig" src="' + p.img + '" alt="' + esc(p.name) + ' 멘토 (가상 인물, AI 생성 이미지)" width="400" height="500" />'
    + '<p class="pind"><i></i>' + esc(p.badge) + '</p>'
    + '<div class="player"><h2 class="pl-n" id="pl' + i + '">' + esc(pacerLabel(p)) + '</h2><p class="pl-r">' + esc(p.headline) + '</p>'
    + '<div class="pl-tags">' + p.tags.map(t => '<span>' + esc(t) + '</span>').join('') + '</div>'
    + '<button class="pl-btn" type="button" data-book="' + i + '" aria-label="' + esc(pacerLabel(p)) + '와 1:1 예약하기">1:1 예약하기</button></div>'
    + '</article>').join('');
}

function renderTimes(){
  $('bkTimes').innerHTML = current.times.map(t =>
    '<button class="bk-time" type="button" data-t="' + t + '"' + (pickedDate ? '' : ' disabled') + (t === pickedTime ? ' aria-pressed="true"' : '') + '>' + t + '</button>').join('');
}
function updateSelection(){
  const sel = $('bkSel');
  sel.className = 'bk-sel' + (pickedDate && pickedTime ? '' : ' empty');
  sel.textContent = pickedDate && pickedTime ? fmtFull(pickedDate) + ' ' + pickedTime + ' ~ ' + plusHour(pickedTime) + ' (60분 진행)'
    : pickedDate ? fmtFull(pickedDate) + ' · 시간을 선택해주세요' : '날짜와 시간을 선택해주세요';
}

function openModal(i){
  const p = PACERS[i]; if(!p) return;
  current = p; pickedDate = null; pickedTime = '';
  $('mcFig').src = p.img;
  $('mcName').textContent = pacerLabel(p);
  $('mcJob').textContent = p.job + ' · ' + p.headline;
  $('mcBadge').textContent = p.badge;
  $('mcCourse').textContent = p.course;
  $('mcStory').textContent = p.story;
  $('bkDates').innerHTML = nextDates(10).map(d => '<button class="bk-date" type="button" data-d="' + fmtDate(d) + '">'
    + '<span class="bd-d">' + (d.getMonth() + 1) + '월 (' + DOW[d.getDay()] + ')</span><span class="bd-n">' + d.getDate() + '</span></button>').join('');
  renderTimes(); updateSelection();
  openDialog($('modal'), $('modalClose'));
}
export const closeModal = () => closeDialog($('modal'));
export const closeConfirm = () => closeDialog($('bkConfirm'));

export function initMentor(){
  $('prow').addEventListener('click', e => {
    const b = e.target.closest('[data-book]');
    if(b){ openModal(Number(b.dataset.book)); return; }
    // 마우스는 올리면, 터치는 누르면 카드 아래에서 프로필이 올라옵니다. 한 번에 한 명만 펼칩니다.
    const card = e.target.closest('.pcard'); if(!card) return;
    $('prow').querySelectorAll('.pcard').forEach(x => x.classList.toggle('open', x === card && !card.classList.contains('open')));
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
    if(!pickedDate){ toast('예약할 날짜를 먼저 선택해주세요'); return; }
    if(!pickedTime){ toast('예약할 시간을 선택해주세요'); return; }
    $('bkcName').textContent = pacerLabel(current) + ' · 1:1 화상 상담';
    $('bkcTime').textContent = fmtFull(pickedDate) + ' ' + pickedTime + ' ~ ' + plusHour(pickedTime) + ' (60분 진행)';
    openDialog($('bkConfirm'), $('bkcOk'));
  });
  $('bkcNo').addEventListener('click', closeConfirm);
  $('bkConfirm').addEventListener('click', e => { if(e.target === $('bkConfirm')) closeConfirm(); });
  $('bkcOk').addEventListener('click', () => {
    // 예약 서버가 없습니다. 고른 시간은 보여주되 접수되지 않았다고 함께 알립니다.
    const picked = pacerLabel(current) + ' · ' + fmtFull(pickedDate) + ' ' + pickedTime + ' ~ ' + plusHour(pickedTime);
    closeConfirm(); closeModal();
    toast(picked + ' (프로토타입 화면 · 실제 예약은 접수되지 않았습니다)');
  });
}
