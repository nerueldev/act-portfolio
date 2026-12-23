// 시작 화면: 러너 애니메이션을 누르면 처음부터 다시 달리고, 아래 구간은 스크롤에 맞춰 차례로 나타납니다.
import { $ } from '../ui/dom.js';

export function initLanding(){
  const stage = $('heroStage');
  stage.addEventListener('click', () => {
    stage.classList.add('replay');
    void stage.offsetWidth; // 애니메이션을 다시 시작하도록 강제로 다시 그립니다.
    stage.classList.remove('replay');
  });

  // 스크립트가 준비된 뒤에만 숨기므로, 관찰기를 쓸 수 없는 환경에서도 내용이 그대로 보입니다.
  if(!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const watcher = new IntersectionObserver(entries => entries.forEach(entry => {
    if(!entry.isIntersecting) return;
    entry.target.classList.add('in');
    watcher.unobserve(entry.target);
  }), { rootMargin: '0px 0px -8% 0px' });
  document.querySelectorAll('#view-start .sec > h2, .loop-card, .trust-list li, .cta-wrap').forEach(el => {
    el.classList.add('rv');
    watcher.observe(el);
  });
}
