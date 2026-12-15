/* ACT 오프라인 평가 기록판
   - /evaluation.json(드라이런 요약)을 읽어 그립니다. 외부 요청·의존성은 없습니다.
   - 모든 값은 textContent로만 넣습니다. (innerHTML 사용 안 함) */
(() => {
  'use strict';

  const CATEGORY_ORDER = ['posting', 'activity', 'learn', 'plan', 'document', 'direction', 'mentor', 'growth', 'edge'];
  const CATEGORY_LABEL = {
    posting: '채용 공고', activity: '대외활동', learn: '학습·시험', plan: '실행 계획', document: '서류 작성',
    direction: '진로 방향', mentor: '멘토 연결', growth: '성장 기록', edge: '예외 상황'
  };
  const STATUS_LABEL = { all: '전체', failed: '실패만', passed: '통과만' };
  const Q_PREVIEW = 220;

  const $ = id => document.getElementById(id);
  const state = { category: null, status: 'all', lanes: [], cases: [] };

  const num = v => (typeof v === 'number' && Number.isFinite(v) ? v : null);
  const int = v => { const n = num(v); return n !== null && n >= 0 ? Math.round(n) : null; };
  const fmt = (v, digits = 2) => (v === null ? '—' : v.toLocaleString('ko-KR', { maximumFractionDigits: digits }));
  const pct = (part, whole) => (whole > 0 ? (100 * part) / whole : 0);
  const labelOf = key => CATEGORY_LABEL[key] || key;

  function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined && text !== null) node.textContent = String(text);
    return node;
  }

  function setStatus(message, isError) {
    const box = $('evStatus');
    box.textContent = message;
    box.classList.toggle('err', Boolean(isError));
  }

  /* ── 데이터 정리 ─────────────────────────── */
  function normalizeCases(raw) {
    if (!Array.isArray(raw)) return [];
    return raw.filter(c => c && typeof c === 'object').map((c, i) => ({
      id: typeof c.id === 'string' && c.id.trim() ? c.id.trim() : `#${i + 1}`,
      category: typeof c.category === 'string' && c.category.trim() ? c.category.trim() : 'unknown',
      question: typeof c.question === 'string' ? c.question : '',
      passed: c.passed === true,
      routingCorrect: typeof c.routingCorrect === 'boolean' ? c.routingCorrect : null,
      needsSearch: typeof c.needsSearch === 'boolean' ? c.needsSearch : null,
      careerUnclear: typeof c.careerUnclear === 'boolean' ? c.careerUnclear : null
    }));
  }

  function buildLanes(byCategory, cases) {
    const src = byCategory && typeof byCategory === 'object' && !Array.isArray(byCategory) ? byCategory : {};
    const keys = new Set([...CATEGORY_ORDER.filter(k => k in src || cases.some(c => c.category === k))]);
    for (const k of Object.keys(src)) keys.add(k);
    for (const c of cases) keys.add(c.category);

    return [...keys].map(key => {
      const info = src[key] && typeof src[key] === 'object' ? src[key] : {};
      const rows = cases.filter(c => c.category === key);
      const total = int(info.total) ?? rows.length;
      let passed = int(info.passed);
      if (passed === null && rows.length) passed = rows.filter(c => c.passed).length;
      if (passed === null && num(info.passRate) !== null) passed = Math.round((total * info.passRate) / 100);
      passed = Math.min(passed ?? 0, total);
      const passRate = num(info.passRate) ?? pct(passed, total);
      return { key, total, passed, failed: total - passed, passRate };
    });
  }

  /* ── 상단 메타 ───────────────────────────── */
  function renderMeta(data) {
    $('mVersion').textContent = typeof data.version === 'string' && data.version ? data.version : '알 수 없음';
    $('mNode').textContent = 'Node.js ' + data.node;
    $('mDate').textContent = new Date(data.measuredAt).toLocaleDateString('ko-KR',{timeZone:'Asia/Seoul'});
    const mode = $('mMode');
    if (data.mode === 'dry-run') {
      mode.textContent = '오프라인 데모';
    } else {
      mode.textContent = typeof data.mode === 'string' ? `${data.mode} — 드라이런 아님` : '알 수 없음';
      mode.classList.add('warn');
    }
  }

  /* ── 기록판 ─────────────────────────────── */
  function stat(k, valueText, unit, desc, hot) {
    const box = el('div', hot ? 'ev-stat hot' : 'ev-stat');
    box.append(el('span', 'k', k));
    const v = el('span', 'v', valueText);
    if (unit) v.append(el('small', null, unit));
    box.append(v, el('span', 'd', desc));
    return box;
  }

  function renderScore(data, cases) {
    const total = int(data.total);
    const failed = int(data.failed);
    const passed = total !== null && failed !== null ? Math.max(total - failed, 0) : null;
    const routing = num(data.routingAccuracy);

    const routingMiss = cases.filter(c => c.routingCorrect === false).length;
    const otherFail = cases.filter(c => !c.passed && c.routingCorrect !== false).length;
    const failDesc = cases.length
      ? `라우팅 불일치 ${routingMiss}건 · 그 외 형식·요청 실패 ${otherFail}건`
      : '문항별 원인 정보 없음';

    const score = $('evScore');
    score.replaceChildren(
      stat('통과', fmt(passed, 0), total !== null ? ` / ${fmt(total, 0)}건` : '', '라우팅 판정과 응답 형식 검사를 모두 통과한 문항', true),
      stat('실패', fmt(failed, 0), '건', failDesc, false),
      stat('라우팅 일치', fmt(routing), '%', '‘검색 필요’·‘진로 미정’ 판정이 모두 기대값과 같은 비율', false)
    );

    const notes = [];
    if (data.mode !== 'dry-run') notes.push('이 파일은 드라이런 결과가 아닙니다. 이 화면의 안내 문구는 드라이런을 기준으로 작성되었습니다.');
    if (cases.length && total !== null && cases.length !== total) notes.push(`요약의 전체 ${total}건과 문항 목록 ${cases.length}건이 다릅니다.`);
    const caseFailed = cases.filter(c => !c.passed).length;
    if (cases.length && failed !== null && caseFailed !== failed) notes.push(`요약의 실패 ${failed}건과 문항 목록의 실패 ${caseFailed}건이 다릅니다.`);

    const note = $('evScoreNote');
    if (notes.length) {
      note.textContent = `확인 필요: ${notes.join(' ')}`;
      note.classList.add('warn');
    } else {
      note.textContent = failed === 0
        ? '실패 0건은 정해진 형식을 지켰다는 뜻일 뿐, 답변 내용이 맞다는 뜻은 아닙니다.'
        : '통과 기준: 라우팅 두 값 일치 + HTTP 성공 + 본문 30자 이상 + 추천 질문 1개 이상 + 멘토 여부(불리언) + 출처 배열.';
    }
  }

  /* ── 응답 시간 ───────────────────────────── */
  function renderSplits(latency) {
    const src = latency && typeof latency === 'object' ? latency : {};
    const items = [['avg', '평균'], ['p50', 'P50 중앙값'], ['p95', 'P95'], ['max', '최대']]
      .map(([k, label]) => ({ k, label, v: num(src[k]) }));
    const top = Math.max(1, ...items.map(i => i.v ?? 0));
    const wrap = $('evSplits');
    wrap.replaceChildren(...items.map(({ k, label, v }) => {
      const box = el('div', k === 'max' ? 'ev-split max' : 'ev-split');
      box.append(el('div', 'k', label));
      const val = el('div', 'v', fmt(v, 0));
      if (v !== null) val.append(el('small', null, 'ms'));
      const tick = el('div', 'tick');
      tick.setAttribute('aria-hidden', 'true');
      const bar = el('i');
      bar.style.width = `${v === null ? 0 : pct(v, top)}%`;
      tick.append(bar);
      box.append(val, tick);
      return box;
    }));
  }

  /* ── 범주 레인 ───────────────────────────── */
  function renderLanes() {
    const wrap = $('evLanes');
    wrap.replaceChildren(...state.lanes.map((lane, i) => {
      const btn = el('button', 'lane');
      btn.type = 'button';
      btn.dataset.category = lane.key;
      btn.setAttribute('aria-pressed', String(state.category === lane.key));
      btn.setAttribute('aria-label',
        `${labelOf(lane.key)}: ${lane.total}건 중 ${lane.passed}건 통과, 실패 ${lane.failed}건, 통과율 ${fmt(lane.passRate)}%. ` +
        (state.category === lane.key ? '선택됨. 다시 누르면 해제됩니다.' : '누르면 문항 목록을 이 범주로 거릅니다.'));

      const id = el('span', 'lane-id', String(i + 1).padStart(2, '0'));
      const name = el('span', 'lane-name', labelOf(lane.key));
      name.append(el('small', null, lane.key));

      const bar = el('span', 'lane-bar');
      const p = el('span', 'p');
      const f = el('span', 'f');
      p.style.width = `${pct(lane.passed, lane.total)}%`;
      f.style.width = `${pct(lane.failed, lane.total)}%`;
      bar.append(p, f);

      const numBox = el('span', 'lane-num');
      const b = el('b', null, `${lane.passed}/${lane.total}`);
      const sub = el('span', lane.failed ? 'bad' : null, lane.failed ? `실패 ${lane.failed} · ${fmt(lane.passRate, 1)}%` : `${fmt(lane.passRate, 1)}%`);
      numBox.append(b, sub);

      [id, name, bar, numBox].forEach(n => n.setAttribute('aria-hidden', 'true'));
      btn.append(id, name, bar, numBox);
      return btn;
    }));
  }

  /* ── 문항 목록 ───────────────────────────── */
  function questionNode(text) {
    const wrap = el('div', 'row-q');
    if (!text) { wrap.textContent = '(질문 없음)'; return wrap; }
    if (text.length <= Q_PREVIEW) { wrap.textContent = text; return wrap; }
    const body = el('span', null, `${text.slice(0, Q_PREVIEW)}…`);
    const more = el('button', 'ev-more', `전체 보기 (${text.length.toLocaleString('ko-KR')}자)`);
    more.type = 'button';
    more.setAttribute('aria-expanded', 'false');
    more.addEventListener('click', () => {
      const open = more.getAttribute('aria-expanded') !== 'true';
      body.textContent = open ? text : `${text.slice(0, Q_PREVIEW)}…`;
      more.setAttribute('aria-expanded', String(open));
      more.textContent = open ? '접기' : `전체 보기 (${text.length.toLocaleString('ko-KR')}자)`;
    });
    wrap.append(body, document.createTextNode(' '), more);
    return wrap;
  }

  function flagTag(value, yes, no) {
    if (value === null) return null;
    return el('span', 'tag', value ? yes : no);
  }

  function renderList() {
    const { cases, category, status } = state;
    const rows = cases.filter(c =>
      (!category || c.category === category) &&
      (status === 'all' || (status === 'failed' ? !c.passed : c.passed)));

    const list = $('evList');
    list.replaceChildren(...rows.map(c => {
      const li = el('li', c.passed ? 'row' : 'row failed');
      const res = el('span', c.passed ? 'row-res pass' : 'row-res fail', c.passed ? '통과' : '실패');
      const tags = el('div', 'row-tags');
      tags.append(el('span', 'tag cat', labelOf(c.category)));
      if (c.routingCorrect !== null) {
        tags.append(el('span', c.routingCorrect ? 'tag' : 'tag bad', c.routingCorrect ? '라우팅 일치' : '라우팅 불일치'));
      }
      [flagTag(c.needsSearch, '검색 필요', '검색 불필요'), flagTag(c.careerUnclear, '진로 미정', '진로 명확')]
        .forEach(t => t && tags.append(t));
      li.append(el('span', 'row-id', c.id), questionNode(c.question), res, tags);
      return li;
    }));

    $('evEmpty').hidden = rows.length > 0;
    const parts = [`${cases.length}건 중 ${rows.length}건 표시`];
    if (category) parts.push(`범주: ${labelOf(category)}`);
    if (status !== 'all') parts.push(STATUS_LABEL[status]);
    $('evCount').textContent = parts.join(' · ');

    $('evFilter').hidden = !category;
    $('evFilterLb').textContent = category ? `${labelOf(category)} 범주만 보는 중` : '';

    document.querySelectorAll('#evSeg button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.status === status)));
  }

  /* ── 상호작용 ───────────────────────────── */
  function bind() {
    $('evLanes').addEventListener('click', e => {
      const btn = e.target.closest('.lane');
      if (!btn) return;
      const key = btn.dataset.category;
      state.category = state.category === key ? null : key;
      renderLanes();
      renderList();
      const again = $('evLanes').querySelector(`.lane[data-category="${CSS.escape(key)}"]`);
      if (again) again.focus();
    });
    $('evSeg').addEventListener('click', e => {
      const btn = e.target.closest('button[data-status]');
      if (!btn || !(btn.dataset.status in STATUS_LABEL)) return;
      state.status = btn.dataset.status;
      renderList();
    });
    $('evClear').addEventListener('click', () => {
      const prev = state.category;
      state.category = null;
      renderLanes();
      renderList();
      const lane = prev && $('evLanes').querySelector(`.lane[data-category="${CSS.escape(prev)}"]`);
      if (lane) lane.focus();
    });
  }

  /* ── 시작 ──────────────────────────────── */
  async function init() {
    let data;
    try {
      const res = await fetch('/evaluation.json', { cache: 'no-store', credentials: 'same-origin' });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
    } catch (error) {
      setStatus(`평가 결과 파일(/evaluation.json)을 불러오지 못했습니다 (${error.message}). 드라이런 결과를 생성한 뒤 새로고침해 주세요.`, true);
      return;
    }
    if (!data || typeof data !== 'object' || int(data.total) === null || int(data.total) === 0) {
      setStatus('평가 결과 파일의 형식이 올바르지 않거나 문항이 0건입니다.', true);
      return;
    }

    if (data.mode !== 'dry-run' || !Array.isArray(data.cases) || !Number.isFinite(Date.parse(data.measuredAt))) {
      setStatus('오프라인 평가 기록을 확인할 수 없습니다.', true);
      return;
    }
    state.cases = normalizeCases(data.cases);
    state.lanes = buildLanes(data.byCategory, state.cases);

    renderMeta(data);
    renderScore(data, state.cases);
    renderSplits(data.latencyMs);
    renderLanes();
    renderList();
    bind();

    if (!state.cases.length) {
      $('evCount').textContent = '문항별 기록이 파일에 없어 목록을 표시할 수 없습니다.';
      $('evEmpty').hidden = true;
    }
    $('evBoard').hidden = false;
    setStatus('');
  }

  init();
})();
