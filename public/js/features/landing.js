// 시작 화면: 러너 애니메이션을 누르면 처음부터 다시 달립니다.
import { $ } from '../ui/dom.js';

export function initLanding(){
  const stage = $('heroStage');
  stage.addEventListener('click', () => {
    stage.classList.add('replay');
    void stage.offsetWidth; // 애니메이션을 다시 시작하도록 강제로 다시 그립니다.
    stage.classList.remove('replay');
  });
}
