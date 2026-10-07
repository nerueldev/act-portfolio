// 상담 답변의 출처를 화면 아래 목록 한곳으로 모읍니다.
// 모델이 본문에 링크나 '출처:' 줄을 써도 걷어내고, 실제로 사용한 출처만 중복 없이 남깁니다.
const MAX_SOURCES = 5;
const URL_IN_TEXT = /https?:\/\/[^\s()<>[\]"']+/g;

// 같은 페이지가 추적 파라미터(utm_*)나 끝 슬래시 차이로 여러 번 잡히지 않게 맞춥니다.
function normalizeUrl(raw) {
  try {
    const u = new URL(String(raw || '').trim().replace(/[.,;:!?。]+$/, ''));
    if (!/^https?:$/.test(u.protocol)) return '';
    [...u.searchParams.keys()].filter(k => /^utm_/i.test(k)).forEach(k => u.searchParams.delete(k));
    u.hash = '';
    return u.toString().replace(/\/$/, '');
  } catch {
    return '';
  }
}

function hostOf(url) {
  try { return new URL(url).hostname.replace(/^www\./, ''); } catch { return ''; }
}

// 검색 결과 제목은 '페이지 | 메뉴 | 사이트'처럼 길어 첫 부분만 씁니다.
function cleanTitle(title, url) {
  const t = String(title || '').split(' | ')[0].replace(/\s+/g, ' ').trim().slice(0, 80);
  return t || hostOf(url) || '출처';
}

function stripCitations(reply) {
  const found = [];
  let text = String(reply || '');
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
    return isDomain ? '' : label;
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
  const list = [];
  const seen = new Set();
  // 이름 없는 주소는 맨 뒤에 두고, 같은 사이트의 출처가 이미 있으면 중복으로 보고 뺍니다.
  const all = [...found, ...(Array.isArray(model) ? model : []), ...(cited || [])];
  const titled = all.filter(s => s && typeof s === 'object' && String(s.title || '').trim());
  const bare = all.filter(s => s && typeof s === 'object' && !String(s.title || '').trim());
  for (const s of [...titled, ...bare]) {
    const url = normalizeUrl(s.url);
    const title = typeof s.title === 'string' ? s.title.trim() : '';
    if (!url && !title) continue;
    const key = url || title;
    if (seen.has(key)) continue;
    if (!title && list.some(item => item.url && hostOf(item.url) === hostOf(url))) continue;
    if (list.length >= MAX_SOURCES) break;
    seen.add(key);
    list.push({ title: cleanTitle(title, url), url });
  }
  return { reply: text, sources: list };
}

module.exports = { collectSources };
