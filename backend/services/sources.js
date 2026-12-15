// 상담 답변의 출처를 화면 아래 목록 한곳으로 모읍니다.
// 모델이 본문에 링크나 '출처:' 줄을 써도 걷어내고, 실제로 사용한 출처만 중복 없이 남깁니다.
const MAX_SOURCES = 5;
const URL_IN_TEXT = /https?:\/\/[^\s()<>[\]"']+/g;

// 광고·SNS 클릭 추적용 파라미터입니다. 페이지 내용과 무관해 비교·표시에서 뺍니다.
const TRACKING_PARAM = /^(utm_.*|fbclid|gclid|dclid|gbraid|wbraid|msclkid|igshid|yclid|mc_cid|mc_eid)$/i;
const MAX_URL_LENGTH = 2048;

// 같은 페이지가 추적 파라미터나 끝 슬래시 차이로 여러 번 잡히지 않게 맞춥니다.
// http(s)가 아닌 주소(javascript:, data: 등)와 계정 정보가 들어간 주소는 화면에 링크로 내보내지 않습니다.
function normalizeUrl(raw) {
  const text = String(raw || '').trim().replace(/[.,;:!?。]+$/, '');
  if (!text || text.length > MAX_URL_LENGTH || /[\s\u0000-\u001f]/.test(text)) return '';
  try {
    const u = new URL(text);
    if (!/^https?:$/.test(u.protocol) || !u.hostname || u.username || u.password) return '';
    [...u.searchParams.keys()].filter(k => TRACKING_PARAM.test(k)).forEach(k => u.searchParams.delete(k));
    u.hash = '';
    if (u.pathname.length > 1) u.pathname = u.pathname.replace(/\/+$/, '') || '/';
    return u.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

function hostOf(url) {
  // m.·www. 차이는 같은 사이트로 봅니다.
  try { return new URL(url).hostname.replace(/^(www|m)\./, ''); } catch { return ''; }
}

// 모바일·PC 주소나 빈 파라미터만 다른 같은 페이지를 하나로 묶는 비교용 키입니다.
function pageKey(url) {
  const u = new URL(url);
  const params = [...u.searchParams].filter(([, v]) => v !== '').map(([k, v]) => k + '=' + v).sort().join('&');
  return hostOf(url) + u.pathname.replace(/\/$/, '') + '?' + params;
}

// 제목 자리에 사이트 주소만 적힌 경우는 이름이 없는 것으로 봅니다.
function realTitle(s) {
  const t = typeof s.title === 'string' ? s.title.trim() : '';
  return /^(https?:\/\/)?[\w.-]+\.[a-z]{2,}\/?$/i.test(t) ? '' : t;
}

// 검색 결과 제목은 '페이지 | 메뉴 | 사이트'처럼 길어 첫 부분만 씁니다.
function cleanTitle(title, url) {
  const t = String(title || '').split(' | ')[0].replace(/\s+/g, ' ').trim().slice(0, 80);
  return t || hostOf(url) || '출처';
}

function stripCitations(reply) {
  const found = [];
  // 답변 끝에 'Sources'·'출처' 제목으로 따로 붙인 목록 단락은 통째로 뺍니다. (출처는 아래 목록이 대신합니다)
  let text = String(reply || '').replace(/\n[ \t]*(?:sources|출처|참고\s*자료)[ \t]*[:：]?[ \t]*\n[\s\S]*$/i, '')
    // 'sources에서 확인하세요'처럼 내부 필드 이름을 언급한 줄도 뺍니다.
    .replace(/^.*\bsources?\b.*$/gim, '');
  // '출처: 제목 https://...' 줄은 통째로 빼고, 제목은 출처 이름으로 씁니다.
  text = text.replace(/^[ \t\-•*]*출처\s*[:：]\s*(.*)$/gm, (m, rest) => {
    const url = (rest.match(URL_IN_TEXT) || [])[0] || '';
    const title = rest.replace(URL_IN_TEXT, '').replace(/[()[\]]/g, ' ').replace(/\s*[-–·:]\s*$/, '').trim();
    found.push({ title, url });
    return '';
  });
  // ([사이트](링크)) 같은 인용 표시는 빼고, 문장 속 [이름](링크)는 이름만 남깁니다.
  text = text.replace(/\(?\s*\[([^\]]*)\]\((https?:\/\/[^)\s]+)\)\s*\)?/g, (m, label, url) => {
    const isDomain = !label.trim() || /^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(label.trim());
    found.push({ title: isDomain ? '' : label, url });
    if (isDomain) return '';
    return (/^\s/.test(m) ? ' ' : '') + label + (/\s$/.test(m) ? ' ' : '');
  });
  text = text.replace(/\(?\s*(https?:\/\/[^\s()<>[\]"']+)\s*\)?/g, (m, url) => {
    found.push({ title: '', url });
    return '';
  });
  text = text.replace(/\(\s*\)/g, '')
    .replace(/[ \t]+([.,])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
  return { text, found };
}

// 본문에서 걷어낸 출처, 모델이 sources에 적은 출처, 검색 인용(url_citation)을 합칩니다.
function collectSources(reply, { model = [], cited = [] } = {}) {
  const { text, found } = stripCitations(reply);
  const all = [...found, ...(Array.isArray(model) ? model : []), ...(cited || [])]
    .filter(s => s && typeof s === 'object')
    .map(s => ({ title: realTitle(s), url: normalizeUrl(s.url) }))
    .filter(s => s.title || s.url);
  // 링크 있는 출처가 있으면 이름만 있는 항목은 뺍니다. (대개 같은 출처를 이름만 다시 적은 것입니다)
  const linked = all.filter(s => s.url);
  const pool = linked.length ? linked : all;
  // 제목 있는 항목을 먼저 넣고, 이름 없는 주소는 같은 사이트가 이미 있으면 중복으로 보고 뺍니다.
  const ordered = [...pool.filter(s => s.title), ...pool.filter(s => !s.title)];
  const list = [];
  const seen = new Set();
  for (const s of ordered) {
    const key = s.url ? pageKey(s.url) : s.title;
    // 같은 사이트에서 제목까지 같은 항목은 목록에서 구분이 안 되어 하나만 남깁니다.
    const label = hostOf(s.url) + '|' + cleanTitle(s.title, s.url);
    if (seen.has(key) || (s.title && seen.has(label))) continue;
    if (!s.title && list.some(item => hostOf(item.url) === hostOf(s.url))) continue;
    if (list.length >= MAX_SOURCES) break;
    seen.add(key); seen.add(label);
    list.push({ title: cleanTitle(s.title, s.url), url: s.url });
  }
  return { reply: text, sources: list };
}

module.exports = { collectSources, normalizeUrl };
