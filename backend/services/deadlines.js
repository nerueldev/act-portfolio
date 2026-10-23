// 상담 답변에서 마감이 지난 추천 항목을 걷어냅니다.
// 프롬프트로 "지난 공고는 쓰지 마세요"라고 해도 모델이 가끔 어기므로, 마지막 판단은 서버가 날짜를 직접 비교해 내립니다.
// 모델은 추천 항목을 한 줄씩 '■ 유형 | 이름 | 기관 | 모집기간 YYYY-MM-DD ~ YYYY-MM-DD | 대상 | 이유' 형식으로 씁니다. (prompt.js ITEM_FORMAT)
// 대외활동·공모전·인턴은 한 번 마감되면 끝이라 지우고, 자격증·교육과정은 다음 회차·기수가 있어 추천은 남기고 기간만 고칩니다.

// Vercel 서버 시각은 UTC라 그대로 쓰면 한국 날짜와 하루 어긋날 수 있어 한국 시간으로 계산합니다.
function todayKst(now = new Date()) {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Seoul' }).format(now);
}

const ITEM_LINE = /^\s*■\s*/;
const DATE = /(?:(\d{4})\s*[.\-/년]\s*)?(\d{1,2})\s*[.\-/월]\s*(\d{1,2})\s*일?/g;
const CLOSED = /종료|마감\s*$|마감\s*(됨|되었|완료)/;
const URL_IN_TEXT = /https?:\/\/[^\s()<>[\]"']+/g;
const PERIOD_LABEL = /^(모집|접수|신청|응시)\s*기간\s*[:：]?\s*/;
const pad = n => String(n).padStart(2, '0');

const TYPES = [
  [/^자격(증)?$/, '자격증'],
  [/^교육(과정)?$/, '교육과정'],
  [/^대외\s*활동$/, '대외활동'],
  [/^공모전$/, '공모전'],
  [/^(인턴|채용|인턴\s*[·/,]\s*채용)$/, '인턴·채용']
];
// 정기적으로 다시 열리는 유형입니다. 지난 회차를 적었으면 추천은 남기고 다음 회차를 확인하라고 고칩니다.
const RECURRING = { '자격증': '다음 회차', '교육과정': '다음 기수' };
// 모델이 유형 칸을 빼먹었을 때 이름·기간 칸으로 추정합니다.
const CERT_NAME = /\d\s*급|기사|기능사|기능장|자격|검정|SQLD|SQLP|ADsP|ADP|TOEIC|토익|토스|OPIc|JLPT|HSK|컴활/i;
const EDU_NAME = /트레이닝|부트\s*캠프|훈련\s*과정|교육\s*과정|아카데미|내일배움/;
// 'SQLD 제63회', '2026년 정기 3회', '빅데이터분석기사 제13회 실기'처럼 지난 회차 표기를 이름에서 뗍니다.
const ROUND = /\s*(\d{4}\s*년?\s*)?(정기\s*)?제?\s*\d+\s*(회차|회|기|차)(?![가-힣])/g;

// '모집기간 2026.10.27~11.3'처럼 연도가 빠진 날짜는 앞 날짜의 연도를 이어받고, 연도가 바뀌는 기간(12.20~1.10)도 처리합니다.
function periodEnd(field, today) {
  // '다음 모집 예정(매년 3월 1일)'처럼 정기 모집 안내는 지난 회차 날짜가 아니므로 마감 판단에서 뺍니다.
  if (/예정|매년|정기|상시/.test(field)) return null;
  let year = Number(today.slice(0, 4)), prev = null, found = false;
  for (const [, y, m, d] of field.matchAll(DATE)) {
    const month = Number(m), day = Number(d);
    if (month < 1 || month > 12 || day < 1 || day > 31) continue;
    if (y) year = Number(y);
    let date = `${year}-${pad(month)}-${pad(day)}`;
    if (!y && prev && date < prev) date = `${++year}-${pad(month)}-${pad(day)}`;
    prev = date; found = true;
  }
  return found ? prev : null;
}

function itemType(field) {
  const text = String(field || '').trim();
  const hit = TYPES.find(([re]) => re.test(text));
  return hit ? hit[1] : null;
}

function guessType(name, period) {
  if (CERT_NAME.test(name) || /^접수\s*기간/.test(period)) return '자격증';
  if (EDU_NAME.test(name)) return '교육과정';
  return null;
}

// 유형 칸이 있으면 6칸, 빼먹었으면 이전 형식인 5칸으로 읽습니다.
function parseItem(line) {
  const fields = line.replace(ITEM_LINE, '').split('|').map(s => s.trim());
  let type = itemType(fields[0]);
  const rest = type ? fields.slice(1) : fields;
  if (rest.length < 3) return null;
  const [name, org, period, target, ...why] = rest;
  type = type || guessType(name, period);
  const labelMatch = period.match(PERIOD_LABEL);
  const label = labelMatch ? labelMatch[1] + '기간' : (type === '자격증' ? '접수기간' : '모집기간');
  return { type, name, org, period, label, range: period.replace(PERIOD_LABEL, '').trim(), target, why: why.join(' | ').trim() };
}

// 형식에 맞는 항목 줄은 화면 목록('- ')에서 읽기 쉬운 한 줄로 바꿉니다.
function renderItem(it) {
  let range = it.range || '확인 필요';
  if (!it.renewed && /확인/.test(range)) range = '공고에서 확인 필요';
  return '- ' + (it.type ? `[${it.type}] ` : '') + it.name + (it.org ? ` (${it.org})` : '') + ` · ${it.label} ${range}`
    + (it.target ? ` · 대상 ${it.target}` : '') + (it.why ? ` — ${it.why}` : '');
}

// 항목 하나는 '■' 줄과 그 아래 이어지는 줄(빈 줄이나 다음 '■' 전까지)입니다.
function dropExpired(reply, today = todayKst()) {
  const lines = String(reply || '').split(/\r?\n/);
  const out = [], removed = [], renewed = [], removedUrls = new Set();
  let items = 0, skipping = false;
  for (const line of lines) {
    if (ITEM_LINE.test(line)) {
      items++;
      skipping = false;
      const it = parseItem(line);
      if (!it) { out.push('- ' + line.replace(ITEM_LINE, '').split('|').map(s => s.trim()).filter(Boolean).join(' ')); continue; }
      const end = periodEnd(it.period, today);
      // 날짜 없이 '접수기간 종료'처럼 끝났다고만 적은 항목도 지금 지원할 수 없습니다.
      const expired = Boolean((end && end < today) || (!end && CLOSED.test(it.period)));
      if (expired && RECURRING[it.type]) {
        const name = it.name.replace(ROUND, '').replace(/\s{2,}/g, ' ').trim() || it.name;
        renewed.push({ name: it.name, end });
        out.push(renderItem({ ...it, name, range: `${RECURRING[it.type]} 공고에서 확인 필요`, renewed: true }));
        continue;
      }
      if (expired) {
        skipping = true;
        removed.push({ name: it.name, end });
        (line.match(URL_IN_TEXT) || []).forEach(u => removedUrls.add(u));
        continue;
      }
      out.push(renderItem(it));
      continue;
    }
    if (skipping && line.trim()) { (line.match(URL_IN_TEXT) || []).forEach(u => removedUrls.add(u)); continue; }
    skipping = false;
    out.push(line);
  }
  let text = out.join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (items && removed.length === items) {
    text += '\n\n검색된 항목이 모두 마감되어 지금 지원할 수 있는 항목을 찾지 못했어요. 링커리어·사람인·잡코리아에서 최신 공고를 확인해보세요.';
  }
  return { text, removed, renewed, removedUrls };
}

// 지운 항목의 출처가 목록에 남지 않게 합니다. (같은 주소이거나, 제목에 지운 항목 이름이 들어간 출처)
function keepSource(result) {
  const names = result.removed.map(r => r.name.replace(/\s+/g, '')).filter(n => n.length >= 4);
  return s => {
    if (!s || typeof s !== 'object') return false;
    const url = String(s.url || '').replace(/[.,;:!?)]+$/, '');
    if (url && [...result.removedUrls].some(u => u.replace(/[.,;:!?)]+$/, '') === url)) return false;
    const title = String(s.title || '').replace(/\s+/g, '');
    return !names.some(n => title.includes(n));
  };
}

module.exports = { todayKst, periodEnd, dropExpired, keepSource };
