// 화면 공통 도구: 요소 찾기, 토스트, 대화상자(포커스 이동·복귀), 아이콘 마크업.
export const $ = id => document.getElementById(id);

export const icon = (name, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

let toastTimer;
export function toast(message){
  const el = $('toast');
  el.textContent = message;
  el.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('on'), 2800);
}

/* 대화상자를 열면 안으로 포커스를 옮기고, 닫으면 연 요소로 되돌려 키보드·스크린리더 사용자가 길을 잃지 않게 합니다. */
const openStack = [];
export function openDialog(el, focusEl){
  openStack.push({ el, back: document.activeElement });
  el.classList.add('open');
  document.body.style.overflow = 'hidden';
  if(focusEl) focusEl.focus({ preventScroll: true });
}
export function closeDialog(el){
  if(!el.classList.contains('open')) return;
  el.classList.remove('open');
  const i = openStack.findIndex(entry => entry.el === el);
  const entry = i > -1 ? openStack.splice(i, 1)[0] : null;
  if(!openStack.length) document.body.style.overflow = '';
  if(entry && entry.back && document.contains(entry.back)) entry.back.focus({ preventScroll: true });
}
// Esc는 가장 나중에 연 대화상자부터 닫습니다.
export function closeTopDialog(){
  const top = openStack[openStack.length - 1];
  if(top) closeDialog(top.el);
  return Boolean(top);
}
export function closeAllDialogs(){
  [...openStack].reverse().forEach(entry => closeDialog(entry.el));
}
