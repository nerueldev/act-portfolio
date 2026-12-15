// 앱 전체가 공유하는 세션 상태와 저장·이벤트. 기능 모듈은 이 객체를 읽고, 바꾼 뒤 save()를 부릅니다.
//
//   profile   사용자가 입력한 원문 (lib/store.js createInitialState)
//   sum       AI가 정리한 기록: 요약 키(job, grade, major, certs, exps, worries, strengths) + 보고서 키(REPORT_KEYS)
//   ver       입력이 바뀔 때마다 1 증가. 늦게 도착한 이전 분석·상담 응답을 버리는 데 씁니다.
//   repVer    요약을 고칠 때마다 1 증가. 고치기 전 요약으로 받던 보고서를 버리는 데 씁니다.
import { createInitialState, saveSession } from './lib/store.js';

export const app = {
  view: 'start',
  mode: 'demo',
  profile: createInitialState(),
  sum: null,
  analyzed: false,
  usedFallback: false,
  reported: false,
  reportFallback: false,
  ver: 0,
  repVer: 0
};

const handlers = new Map();
export function on(event, fn){
  if(!handlers.has(event)) handlers.set(event, []);
  handlers.get(event).push(fn);
}
export function emit(event, detail){
  (handlers.get(event) || []).forEach(fn => fn(detail));
}

// 저장할 때 다른 모듈(상담 기록 등)의 상태를 함께 모읍니다.
const extras = [];
export function addSerializer(fn){ extras.push(fn); }
export function save(){
  saveSession(Object.assign({
    state: app.profile,
    sum: app.analyzed ? app.sum : null,
    usedFallback: app.usedFallback,
    reported: app.analyzed && app.reported,
    reportFallback: app.reportFallback
  }, ...extras.map(fn => fn())));
}
