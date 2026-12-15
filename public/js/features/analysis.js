// 분석 요청 흐름: 요약(summary) → 사용자가 확인·수정 → 러닝 기록 보고서(report).
// 요약을 받으면 사용자가 읽는 동안 보고서를 미리 받아둡니다. AI 호출이 실패하면 입력 문장을 나눠 정리한 결과로 이어갑니다.
import { clean, list, isNone, actionList, parseJson } from '../lib/format.js';
import { REPORT_KEYS, DEFAULT_POINTS, userPayload, localAnalyze, localReport } from '../lib/store.js';
import { request } from '../lib/api.js';
import { app, save, emit } from '../state.js';
import { $ } from '../ui/dom.js';

let analyzing = null, reporting = null;

/* 1단계: 요약 화면에 필요한 항목만 받아 빠르게 보여줍니다. */
async function fetchSummary(){
  const state = app.profile;
  const res = await request('analysis', { stage: 'summary', userText: userPayload(state) });
  const m = parseJson(res.text, 'summary').summary;
  const fb = localAnalyze(state).summary;
  const out = {
    job: clean(m.job || fb.job), grade: clean(m.grade || fb.grade), major: clean(m.major || fb.major),
    certs: list(m.certs).length ? list(m.certs) : fb.certs,
    // AI가 해석한 exps를 우선하고, 없으면 experience, 둘 다 없을 때만 입력 원문을 나눈 값을 씁니다.
    exps: (list(m.exps).length ? list(m.exps) : list(m.experience).length ? list(m.experience) : fb.exps).slice(0, 3),
    worries: (list(m.worries).length ? list(m.worries) : fb.worries).slice(0, 2),
    // 강점은 AI가 준 값만 씁니다. 예시 문장을 채우면 근거 없는 서술이 상담 요청에 그대로 실립니다.
    strengths: list(m.strengths)
  };
  // 답하지 않은 항목은 AI가 예시를 채워도 사용자 사실이 아닙니다.
  ['job', 'grade', 'major'].forEach(key => { if(!state[key].trim()) out[key] = '미입력'; });
  [['cert', 'certs'], ['strength', 'exps'], ['worry', 'worries']].forEach(([input, key]) => { if(!state[input].trim()) out[key] = []; });
  if(isNone(state.cert)) out.certs = [];
  return { summary: out, mode: res.mode };
}

/* 2단계: 사용자가 확인한 요약을 바탕으로 러닝 기록 보고서를 받습니다. */
async function fetchReport(base){
  const state = app.profile;
  const confirmed = { job: base.job, grade: base.grade, major: base.major, certs: base.certs, exps: base.exps, worries: base.worries, strengths: base.strengths };
  const res = await request('analysis', { stage: 'report', userText: userPayload(state) + '\n[정리된 기록] ' + JSON.stringify(confirmed) });
  const r = parseJson(res.text, 'report').report;
  const fb = localAnalyze(state).summary;
  const experience = list(r.experience).length ? list(r.experience) : base.exps.slice();
  // 분석·피드백은 AI가 준 값만 씁니다. (예시 문장은 근거 없는 서술이 됩니다)
  return {
    experience,
    analysis: clean(r.analysis || ''),
    activities: list(r.activities).length ? list(r.activities) : experience.slice(),
    feedback: clean(r.feedback || ''),
    recommendations: list(r.recommendations).length ? list(r.recommendations) : fb.recommendations,
    recommendationText: clean(r.recommendationText || '') || fb.recommendationText,
    actions: actionList(r.actions),
    mapPoints: Array.isArray(r.mapPoints) && r.mapPoints.length ? r.mapPoints.slice(0, 4) : DEFAULT_POINTS
  };
}

export function setSummaryLoading(on){ $('sumLoading').classList.toggle('on', Boolean(on)); }
export function setReportLoading(on){
  $('recLoading').classList.toggle('on', Boolean(on));
  $('resultGrid').hidden = Boolean(on);
}
export function syncFallbackNote(){ $('fallbackNote').hidden = !app.usedFallback; }

/* 입력이 바뀌면 이전 분석과 그 분석을 바탕으로 한 상담을 모두 비웁니다. */
export function invalidate(){
  Object.assign(app, { analyzed: false, sum: null, reported: false, reportFallback: false });
  app.ver++;
  // 진행 중이던 요청은 버립니다. 남겨두면 화면이 버려질 결과를 기다리다 빈 채로 멈춥니다.
  analyzing = null; reporting = null;
  setSummaryLoading(false);
  emit('invalidate');
  save();
}

// after는 요청을 시작한 화면이 그대로일 때만 실행합니다. (기다리는 사이 다른 화면으로 옮겼다면 그리지 않습니다)
export function ensureAnalyzed(after){
  const view = app.view;
  const done = () => { if(after && app.view === view) after(); };
  if(app.analyzed && app.sum){ done(); return; }
  if(analyzing){ analyzing.then(done); return; }
  const v = app.ver;
  setSummaryLoading(true);
  analyzing = fetchSummary().then(res => ({ res }), err => {
    console.error('[ACT] AI 요약 오류 → 입력 내용만 정리해 진행:', err);
    return { res: localAnalyze(app.profile), err };
  }).then(r => {
    if(v !== app.ver) return; // 입력이 바뀐 뒤 도착한 결과
    analyzing = null; setSummaryLoading(false);
    app.sum = r.res.summary; app.usedFallback = Boolean(r.err); app.analyzed = true;
    if(r.res.mode) app.mode = r.res.mode;
    // 요약부터 대체 정리로 넘어갔다면 보고서 항목도 이미 들어 있습니다.
    app.reported = app.usedFallback; app.reportFallback = app.usedFallback;
    syncFallbackNote(); save(); done();
    ensureReport(); // 사용자가 요약을 읽는 동안 보고서를 미리 받아둡니다.
  });
}

export function ensureReport(after){
  const view = app.view;
  const done = () => { if(after && app.view === view) after(); };
  if(!app.analyzed || !app.sum) return;
  if(app.reported){ if(view === 'result') setReportLoading(false); done(); return; }
  if(view === 'result') setReportLoading(true);
  if(reporting){ reporting.then(done); return; }
  const v = app.ver, rv = app.repVer, base = app.sum;
  reporting = fetchReport(base).then(rep => ({ rep }), err => {
    console.error('[ACT] 러닝 기록 생성 오류 → 입력 내용만 정리해 진행:', err);
    return { rep: localReport(app.profile), err };
  }).then(r => {
    if(v !== app.ver || rv !== app.repVer) return;
    reporting = null;
    REPORT_KEYS.forEach(k => { app.sum[k] = r.rep[k]; });
    app.reported = true; app.reportFallback = Boolean(r.err);
    if(app.view === 'result') setReportLoading(false);
    save();
  });
  reporting.then(done);
}

/* 보고서는 요약을 바탕으로 만들어서, 요약을 고치면 고친 요약으로 다시 받습니다.
   대체 정리(통신 오류) 결과는 입력 원문으로 만든 것이라 다시 받지 않습니다. */
export function refreshReport(){
  if(app.usedFallback) return;
  app.repVer++; app.reported = false; app.reportFallback = false; reporting = null;
  save(); ensureReport();
}

// 보고서만 실패했다면 요약은 그대로 두고 보고서만 다시 받습니다.
export function retryReport(after){
  app.reported = false; app.reportFallback = false;
  ensureReport(after);
}
