// 직무 관련 공공 API를 호출해 AI가 인용할 수 있는 공통 구조로 정규화합니다.
// 정규화 형태: { source, ok, items: [{ title, desc, link }], note }
// 서버리스 함수 시간 제한을 넘기지 않도록 출처마다 총 조회 예산(deadline)을 둡니다.
// 온통청년 공간(getSpace)·콘텐츠(getContent)는 현재 호출하지 않습니다. 사유는 아래 FETCHERS 주석 참고.
const DEFAULT_URLS = {
  ontongPolicy: 'https://www.youthcenter.go.kr/go/ythip/getPlcy',
  careernet: 'https://www.career.go.kr/cnet/openapi/getOpenApi.json',
  ncsLearning: 'https://apis.data.go.kr/B490007/ncsStudyModule/openapi21',
  hrdkoreaNcs: 'https://api.odcloud.kr/api/15083321/v1/uddi:d6120556-7544-44ee-ac57-8fa979a60247'
};
const LABELS = {
  ontongPolicy: '온통청년 정책',
  careernet: '커리어넷 직업정보',
  ncsLearning: 'NCS 학습모듈',
  hrdkoreaNcs: '한국산업인력공단 국가직무능력표준'
};
const KEYS = {
  ontongPolicy: 'ONTONG_CAREER_API_KEY',
  careernet: 'CAREERNET_API_KEY',
  ncsLearning: 'NCS_LEARNING_API_KEY',
  hrdkoreaNcs: 'HRDKOREA_NCS_API_KEY'
};
const URL_VARS = {
  ontongPolicy: 'ONTONG_CAREER_API_URL',
  careernet: 'CAREERNET_API_URL',
  ncsLearning: 'NCS_LEARNING_API_URL',
  hrdkoreaNcs: 'HRDKOREA_NCS_API_URL'
};

// NCS 학습모듈은 대분류 코드가 필수 파라미터입니다. 직무 키워드로 대분류를 고릅니다.
const NCS_LCLAS = [
  [/개발|프로그래|소프트웨어|아이티|IT|데이터|인공지능|\bAI\b|머신러닝|보안|네트워크|서버|백엔드|프론트|웹|앱|클라우드|정보통신|정보처리/i, '20'],
  [/간호|의료|의사|약사|보건|치료|임상|재활|영양사/, '06'],
  [/사회복지|복지|요양|보육|종교/, '07'],
  [/디자인|디자이너|방송|영상|예술|문화|공연|사진|콘텐츠|웹툰|편집|일러스트/, '08'],
  [/금융|보험|은행|증권|자산|투자/, '03'],
  [/교사|교수|강사|교육학|연구원|사회과학/, '04'],
  [/법률|변호사|법무|경찰|소방|교도|국방|군무원/, '05'],
  [/운전|운송|항공|철도|선박|물류/, '09'],
  [/영업|판매|유통|\bMD\b|머천다이|매장/i, '10'],
  [/경비|청소/, '11'],
  [/여행|호텔|숙박|관광|스포츠|미용|레저|오락/, '12'],
  [/요리|조리|외식|바리스타|제과|제빵|음식/, '13'],
  [/건설|건축|토목|시공|인테리어|플랜트/, '14'],
  [/기계|자동차|설비|정비|로봇|금형/, '15'],
  [/재료|금속|세라믹|용접|주조/, '16'],
  [/화학|바이오|제약|생명|화공/, '17'],
  [/섬유|의류|패션|봉제|한복/, '18'],
  [/전기|전자|반도체|디스플레이|전력/, '19'],
  [/식품가공|식품/, '21'],
  [/인쇄|목재|가구|공예/, '22'],
  [/환경|에너지|안전|원자력/, '23'],
  [/농업|임업|어업|축산|원예|농림/, '24'],
  [/프로젝트|사업관리|\bPM\b/i, '01']
];
const NCS_LCLAS_DEFAULT = '02'; // 경영·회계·사무 (마케팅·기획·인사·홍보 등)

function ncsLclasCd(job, question) {
  const text = `${job} ${question}`;
  for (const [pattern, code] of NCS_LCLAS) if (pattern.test(text)) return code;
  return NCS_LCLAS_DEFAULT;
}

// 공공 API는 긴 문장형 직무명을 대부분 찾지 못합니다.
// 전체 문구 → 개별 토큰 순으로 시도합니다. ('백엔드 개발자'는 커리어넷에서 '개발자'로만 검색됩니다.)
function searchTerms(job) {
  const base = String(job || '').trim();
  if (!base) return [];
  const terms = [base];
  for (const token of base.split(/[\s·,/]+/)) {
    if (token.length >= 2 && !terms.includes(token)) terms.push(token);
  }
  return terms.slice(0, 3);
}

function budgetMs() {
  return Math.min(20000, Math.max(2000, Number(process.env.CAREER_API_TIMEOUT_MS) || 7000));
}

function trim(value, max) {
  const text = String(value ?? '').replace(/\s+/g, ' ').trim();
  return text.length > max ? `${text.slice(0, max)}…` : text;
}

function item(title, desc, link) {
  const out = { title: trim(title, 80) };
  if (desc) out.desc = trim(desc, 220);
  if (link && /^https?:\/\//.test(link)) out.link = trim(link, 160);
  return out.title ? out : null;
}

function dedupe(items) {
  const seen = new Set();
  return items.filter(entry => {
    if (!entry || seen.has(entry.title)) return false;
    seen.add(entry.title);
    return true;
  });
}

// 남은 예산이 없으면 추가 요청을 시도하지 않습니다.
function remaining(ctx) {
  return ctx.deadline - Date.now();
}

// data.go.kr 계열은 간헐적으로 연결이 끊기므로 예산이 남아 있을 때만 1회 재시도합니다.
async function fetchJson(ctx, url, attempt = 0) {
  const left = remaining(ctx);
  if (left < 700) throw new Error('조회 예산 초과');
  let response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(left) });
  } catch (error) {
    if (attempt === 0 && error.name !== 'TimeoutError' && remaining(ctx) > 1500) return fetchJson(ctx, url, 1);
    throw new Error(error.name === 'TimeoutError' ? '응답 시간 초과' : '연결 실패');
  }
  const text = await response.text();
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  try {
    return JSON.parse(text);
  } catch {
    // 공공 API는 장애 시 JSON 대신 HTML 오류 페이지를 반환하는 경우가 있습니다.
    throw new Error(text.trim().startsWith('<') ? 'HTML 응답' : 'JSON 파싱 실패');
  }
}

function baseUrl(source) {
  return (process.env[URL_VARS[source]] || DEFAULT_URLS[source] || '').trim();
}

async function ontongPolicy(ctx, key, job, question) {
  const url = new URL(baseUrl('ontongPolicy'));
  url.searchParams.set('apiKeyNm', key);
  url.searchParams.set('pageNum', '1');
  url.searchParams.set('pageSize', '5');
  url.searchParams.set('rtnType', 'json');
  // plcyNm(정책명)만 실제로 필터링됩니다. 검색어가 없으면 전체 목록이 나오므로 호출하지 않습니다.
  for (const term of searchTerms(job || question)) {
    if (remaining(ctx) < 700) break;
    url.searchParams.set('plcyNm', term);
    const data = await fetchJson(ctx, url);
    const list = data?.result?.youthPolicyList || [];
    const items = dedupe(list.map(p => item(p.plcyNm, p.plcyExplnCn || p.plcySprtCn, p.aplyUrlAddr || p.refUrlAddr1)));
    if (items.length) return items;
  }
  return [];
}

async function careernet(ctx, key, job, question) {
  for (const term of searchTerms(job || question)) {
    if (remaining(ctx) < 700) break;
    const url = new URL(baseUrl('careernet'));
    url.searchParams.set('apiKey', key);
    url.searchParams.set('svcType', 'api');
    url.searchParams.set('svcCode', 'JOB');
    url.searchParams.set('contentType', 'json');
    url.searchParams.set('gubun', 'job_dic_list');
    url.searchParams.set('searchJobNm', term); // searchKeyword가 아니라 searchJobNm이 실제 필터입니다.
    const data = await fetchJson(ctx, url);
    const items = dedupe((data?.dataSearch?.content || []).slice(0, 5).map(j => item(
      j.job,
      [j.summary, j.salery && `평균 연봉: ${j.salery}`, j.prospect && `전망: ${j.prospect}`, j.similarJob && `유사 직업: ${j.similarJob}`]
        .filter(Boolean).join(' / '),
      j.jobdicSeq && `https://www.career.go.kr/cnet/front/base/job/jobView.do?SEQ=${j.jobdicSeq}`
    )));
    if (items.length) return items;
  }
  return [];
}

async function ncsLearning(ctx, key, job, question) {
  const url = new URL(baseUrl('ncsLearning'));
  url.searchParams.set('serviceKey', key);
  url.searchParams.set('pageNo', '1');
  url.searchParams.set('numOfRows', '5');
  url.searchParams.set('returnType', 'json');
  url.searchParams.set('ncsLclasCd', ncsLclasCd(job, question)); // 필수 파라미터
  const terms = searchTerms(job);
  // 전체 문구보다 도메인 토큰('마케팅', '백엔드')이 모듈명과 잘 맞습니다.
  const term = terms[1] || terms[0];
  if (term) url.searchParams.set('modulNm', term);
  let data = await fetchJson(ctx, url);
  if (!(data?.data || []).length && term && remaining(ctx) > 1500) {
    // 키워드로 결과가 없으면 같은 대분류의 대표 모듈을 보여줍니다.
    url.searchParams.delete('modulNm');
    data = await fetchJson(ctx, url);
  }
  return dedupe((data?.data || []).slice(0, 5).map(m => item(
    m.learnModulName,
    [m.ncsLclasCdnm, m.ncsMclasCdnm, m.ncsSclasCdnm].filter(Boolean).join(' > ')
  )));
}

async function hrdkoreaNcs(ctx, key, job, question) {
  for (const term of searchTerms(job || question)) {
    if (remaining(ctx) < 700) break;
    const url = new URL(baseUrl('hrdkoreaNcs'));
    url.searchParams.set('serviceKey', key);
    url.searchParams.set('page', '1');
    url.searchParams.set('perPage', '5');
    url.searchParams.set('returnType', 'JSON');
    url.searchParams.set('cond[명칭::LIKE]', term); // ODCloud 부분일치 필터
    const data = await fetchJson(ctx, url);
    const items = dedupe((data?.data || []).slice(0, 5).map(n => item(
      n['명칭'],
      [n['분류번호'] && `분류번호 ${n['분류번호']}`, n['수준'] && `수준 ${n['수준']}`, n['훈련시간'] && `훈련시간 ${n['훈련시간']}시간`]
        .filter(Boolean).join(' / ')
    )));
    if (items.length) return items;
  }
  return [];
}

// 온통청년 공간(getSpace)·콘텐츠(getContent)는 2026-09-22 기준 호출하지 않습니다.
//  - getSpace: HTTP 200이지만 목록 전 항목의 필드가 null로 내려와 인용할 내용이 없습니다.
//  - getContent: 공급자 측 HTTP 500(HTML 오류 페이지) 고정 응답입니다.
//  - 두 API 모두 직무로 좁힐 검색 파라미터가 없어, 정상화되더라도 필터링 없는 목록이 참고자료에 섞입니다.
// 정상화와 검색 파라미터가 확인되면 아래 목록에 다시 추가하세요. (docs/ROADMAP.md 참고)
const FETCHERS = {
  ontongPolicy,
  careernet,
  ncsLearning,
  hrdkoreaNcs
};

// 공공 API 키가 만료되면 매 상담마다 조회 예산(7초)만 쓰고 자료는 없어 기본값은 끔입니다.
// 끈 동안 직무·활동 정보는 웹 검색(링커리어·사람인·잡코리아 등)으로 찾습니다. 키를 갱신하면 CAREER_API=true로 켜세요.
function careerApiEnabled() {
  return String(process.env.CAREER_API || 'false').trim().toLowerCase() === 'true';
}

// 같은 직무·같은 질문 의도로 반복 상담하면 공공 API를 매번 다시 부르지 않도록 메모리에 잠시 보관합니다.
// 서버리스 인스턴스마다 따로 유지되는 단순 캐시입니다. CAREER_CACHE_TTL_MS=0이면 끕니다.
const CACHE_MAX = 50;
const CACHE_TTL_DEFAULT = 10 * 60 * 1000;
const cache = new Map();

function cacheTtlMs() {
  const raw = process.env.CAREER_CACHE_TTL_MS;
  if (raw === undefined || String(raw).trim() === '') return CACHE_TTL_DEFAULT;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : CACHE_TTL_DEFAULT;
}

function normalizeText(value) {
  return String(value || '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

// 조회 결과는 직무(없으면 질문)와 NCS 대분류에만 좌우됩니다. 같은 결과가 나오는 질문은 같은 키로 묶습니다.
function cacheKey(job, question) {
  const normJob = normalizeText(job);
  const intent = normJob ? '' : normalizeText(question).slice(0, 120);
  const configured = Object.keys(FETCHERS).filter(s => (process.env[KEYS[s]] || '').trim() && baseUrl(s)).join(',');
  return [normJob, ncsLclasCd(job, question), intent, configured].join('|');
}

function cacheGet(key) {
  const hit = cache.get(key);
  if (!hit) return null;
  if (hit.expires <= Date.now()) {
    cache.delete(key);
    return null;
  }
  cache.delete(key); // 최근 사용 순서를 갱신합니다.
  cache.set(key, hit);
  return hit.value;
}

function cacheSet(key, value, ttl) {
  cache.delete(key);
  cache.set(key, { value, expires: Date.now() + ttl });
  while (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value);
}

function clearCareerCache() {
  cache.clear();
}

async function lookupSources(job, question) {
  const ctx = { deadline: Date.now() + budgetMs() };
  let failed = false;
  const sources = await Promise.all(Object.keys(FETCHERS).map(async source => {
    const key = (process.env[KEYS[source]] || '').trim();
    const label = LABELS[source];
    if (!key || !baseUrl(source)) return { source: label, items: [], note: '미설정' };
    try {
      const items = await FETCHERS[source](ctx, key, job, question);
      return { source: label, items, note: items.length ? '' : '검색 결과 없음' };
    } catch (error) {
      failed = true;
      console.warn('[ACT] career source unavailable:', source, error.message);
      return { source: label, items: [], note: `조회 실패(${error.message})` };
    }
  }));
  // 근거로 쓸 수 있는 자료가 있는 출처만 AI에게 전달하고, 나머지는 상태만 알려 추정을 막습니다.
  return {
    failed,
    sources: sources.filter(s => s.items.length).map(s => ({ source: s.source, items: s.items })),
    unavailable: sources.filter(s => !s.items.length).map(s => `${s.source}: ${s.note}`)
  };
}

async function searchCareerData({ job = '', question = '' } = {}) {
  const ttl = cacheTtlMs();
  const key = cacheKey(job, question);
  let data = ttl > 0 ? cacheGet(key) : null;
  if (!data) {
    const { failed, ...result } = await lookupSources(job, question);
    data = result;
    // 일시적인 조회 실패는 다음 요청에서 다시 시도하도록 캐시하지 않습니다.
    if (ttl > 0 && !failed) cacheSet(key, data, ttl);
  }
  // 호출한 쪽이 결과를 바꿔도 캐시가 오염되지 않게 복사본을 돌려줍니다.
  return { query: { job, question: trim(question, 120) }, ...structuredClone(data) };
}

module.exports = { searchCareerData, careerApiEnabled, clearCareerCache, searchTerms, ncsLclasCd };
