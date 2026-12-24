// 순수 텍스트·날짜 도우미. DOM에 의존하지 않아 tests/frontend-modules.test.js에서 그대로 검증합니다.
// HTML을 만드는 함수(fmtChat, sourceList)는 모든 사용자·AI 문자열을 esc()로 이스케이프합니다.

export function clean(t){ return String(t).replace(/\*\*/g, '').replace(/^\s*[*#>-]+\s?/gm, '').replace(/`/g, '').trim(); }
export function list(v){ return Array.isArray(v) ? v.map(String).map(clean).filter(Boolean) : []; }

/* 어학·자격증은 필수 항목이라 '없음'으로 답할 수 있습니다. 이 답은 보유 항목이 아닙니다. */
export function isNone(v){ return /^(없음|없어요|없습니다|아직\s*없(음|어요|습니다)?|무|x|-)$/i.test(String(v || '').trim()); }

export const ACTION_TYPES = ['자격증', '교육과정', '대외활동', '인턴·채용'];
export function actionList(v){
  if(!Array.isArray(v)) return [];
  return v.filter(a => a && typeof a.title === 'string' && a.title.trim()).slice(0, 5).map(a => ({
    type: ACTION_TYPES.includes(a.type) ? a.type : '활동', title: clean(a.title), reason: clean(a.reason || '')
  }));
}

export function parseJson(raw, key){
  let c = raw.replace(/```json|```/g, '').trim();
  const s = c.indexOf('{'), e = c.lastIndexOf('}');
  if(s > -1 && e > s) c = c.slice(s, e + 1);
  const json = JSON.parse(c);
  if(!json || !json[key]) throw new Error('응답 형식이 올바르지 않습니다.');
  return json;
}

// 줄바꿈·쉼표·문장 단위로 나눠 요약 항목으로 씁니다. (AI 요약을 받지 못했을 때의 대체 정리)
export function phrases(text, max, fb){
  if(!text) return fb.slice();
  const out = text.split(/[\n,·]|\.\s|그리고/).map(s => s.replace(/^[\s\-—•]+|[\s.]+$/g, '').trim())
    .filter(s => s.length >= 2).slice(0, max)
    // 줄바꿈 없이 길게 쓴 글이 통째로 한 항목이 되면 요약이 상담 요청 한도(12000자)를 넘으므로 항목마다 자릅니다.
    .map(s => (s.length > 120 ? s.slice(0, 120).trim() + '…' : s));
  return out.length ? out : fb.slice();
}

export function esc(s){ return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[m]); }

export function hostOf(url){
  try { return new URL(url).hostname.replace(/^(www|m)\./, ''); } catch { return ''; }
}

const icon = (name, cls = '') => `<svg class="i ${cls}" aria-hidden="true"><use href="#i-${name}"/></svg>`;

// 출처 목록. 링크가 없는 참고자료(공공 API 등)는 이름만 보여줍니다.
export function sourceList(refs){
  return '<div class="sources"><p class="sources-k">' + icon('search') + '출처 ' + refs.length + '건 · 원문에서 직접 확인해 주세요</p><ol>'
    + refs.map((s, i) => {
      const host = s.url ? hostOf(s.url) : '';
      const inner = '<span class="src-n">' + (i + 1) + '</span><span class="src-t">' + esc(s.title || host) + '</span>'
        + (host ? '<span class="src-h">' + esc(host) + '</span>' : '');
      return '<li>' + (/^https?:\/\//.test(s.url)
        ? '<a href="' + esc(s.url) + '" target="_blank" rel="noopener noreferrer">' + inner + icon('external', 'ext') + '</a>'
        : '<div>' + inner + '</div>') + '</li>';
    }).join('') + '</ol></div>';
}

/* 서버가 본문의 링크를 걷어내지만, 이전 기록 등에 남은 주소는 여기서도 빼서 출처 목록으로 옮깁니다. */
const URL_RE = /\(?\s*\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)\s*\)?|\(?\s*(https?:\/\/[^\s()<>\]]+)\s*\)?/g;
// 이미 같은 사이트의 출처가 있으면 이름 없는 주소는 중복으로 보고 넣지 않습니다.
function addRef(url, refs){
  url = url.replace(/[.,;:!?。]+$/, '');
  const host = hostOf(url);
  if(host && !refs.some(r => r.url && hostOf(r.url) === host)) refs.push({ title: host, url });
}
export function stripLinks(line, refs){
  return line.replace(URL_RE, (m, label, mdUrl, rawUrl) => {
    addRef(mdUrl || rawUrl, refs);
    return label && !/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(label.trim()) ? label : '';
  }).replace(/\(\s*\)/g, '').replace(/\s+([.,])/g, '$1').trim();
}

// 상담 답변을 문단 + 목록 HTML로 바꿉니다. '- '로 시작하는 줄부터는 목록으로 묶습니다.
export function fmtChat(text, refs = []){
  const lines = String(text).replace(/\*\*/g, '').replace(/`/g, '').split(/\n+/)
    .filter(l => !/^\s*[-•*]?\s*출처\s*[:：]/.test(l))
    .map(l => stripLinks(l.trim(), refs)).filter(Boolean);
  const head = [], bullets = [];
  for(const l of lines){
    if(/^[-•*]\s*/.test(l)) bullets.push(l.replace(/^[-•*]\s*/, '').trim());
    else if(bullets.length) bullets.push(l);
    else head.push(l);
  }
  let html = head.map(l => '<p>' + esc(l) + '</p>').join('');
  if(bullets.length) html += '<ul>' + bullets.map(b => '<li>' + esc(b) + '</li>').join('') + '</ul>';
  return html;
}

/* 날짜: YYYY-MM-DD (요일) HH:mm */
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
const pad = n => String(n).padStart(2, '0');
export function fmtDate(d){ return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); }
export function fmtFull(d){ return fmtDate(d) + ' (' + DOW[d.getDay()] + ')'; }
export function plusHour(hhmm){
  const [h, m] = hhmm.split(':').map(n => parseInt(n, 10));
  return pad((h + 1) % 24) + ':' + pad(m);
}
// 내일부터 주말을 뺀 날짜 count개
export function nextDates(count, from = new Date()){
  const out = [], d = new Date(from); d.setHours(0, 0, 0, 0);
  while(out.length < count){
    d.setDate(d.getDate() + 1);
    if(d.getDay() !== 0 && d.getDay() !== 6) out.push(new Date(d));
  }
  return out;
}

// 앞말의 받침에 맞는 조사를 고릅니다. 한글로 끝나지 않으면(영문·숫자·괄호) 받침과 상관없는 other를 씁니다.
export function josa(word, withFinal, withoutFinal, other){
  const code = String(word).trim().slice(-1).charCodeAt(0) - 0xAC00;
  if(!(code >= 0 && code <= 11171)) return other;
  return code % 28 ? withFinal : withoutFinal;
}
