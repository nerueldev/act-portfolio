
(function(){
  'use strict';

  function userPayload(){
    return [
      "[호칭] " + (state.nick.trim() || "미입력"),
      "[학년] " + (state.grade.trim() || "미입력"),
      "[전공] " + (state.major.trim() || "미입력"),
      "[희망 직무] " + (state.job.trim() || "미입력"),
      "[어학·자격증] " + (state.cert.trim() || "미입력"),
      "[잘 뛰는 구간 - 경험과 강점] " + (state.strength.trim() || "미입력"),
      "[페이스가 흔들리는 구간 - 고민] " + (state.worry.trim() || "미입력")
    ].join("\n");
  }

  function clean(t){ return String(t).replace(/\*\*/g,'').replace(/^\s*[*#>-]+\s?/gm,'').replace(/`/g,'').trim(); }
  function list(v){ if(!Array.isArray(v)) return []; return v.map(String).map(clean).filter(Boolean); }
  /* 어학·자격증은 필수 항목이라 '없음'으로 답할 수 있습니다. 이 답은 보유 항목이 아닙니다. */
  function isNone(v){ return /^(없음|없어요|없습니다|아직\s*없(음|어요|습니다)?|무|x|-)$/i.test(String(v||'').trim()); }
  var ACTION_TYPES = ['자격증','교육과정','대외활동','인턴·채용'];
  function actionList(v){
    if(!Array.isArray(v)) return [];
    return v.filter(function(a){ return a && typeof a.title==='string' && a.title.trim(); }).slice(0,5).map(function(a){
      return { type: ACTION_TYPES.indexOf(a.type)>-1 ? a.type : '활동', title: clean(a.title), reason: clean(a.reason || '') };
    });
  }

  function parseJson(raw, key){
    var c = raw.replace(/```json|```/g,"").trim();
    var s = c.indexOf("{"), e = c.lastIndexOf("}");
    if(s>-1 && e>s) c = c.slice(s, e+1);
    var json = JSON.parse(c);
    if(!json || !json[key]) throw new Error("응답 형식이 올바르지 않습니다.");
    return json;
  }

  /* 1단계: 요약 화면에 필요한 항목만 받아 빠르게 보여줍니다. */
  async function analyze(){
    var json = parseJson((await ACTApi.request('analysis', { stage:'summary', userText: userPayload() })).text, 'summary');
    var fb = localAnalyze().summary;
    var m = json.summary;
    m.job = clean(m.job || fb.job); m.grade = clean(m.grade || fb.grade); m.major = clean(m.major || fb.major);
    m.certs   = list(m.certs).length ? list(m.certs) : fb.certs;
    // 요약 카드는 AI가 해석한 exps를 우선하고, 없으면 AI가 정리한 experience를 씁니다.
    // 입력 원문을 잘라 쓰는 fb는 AI가 두 값을 모두 주지 않았을 때만 사용합니다.
    m.exps    = (list(m.exps).length ? list(m.exps) : list(m.experience).length ? list(m.experience) : fb.exps).slice(0,3);
    m.worries = (list(m.worries).length ? list(m.worries) : fb.worries).slice(0,2);
    // Unanswered fields are not user facts, even if the AI supplies examples.
    ['job','grade','major'].forEach(function(key){
      if(!state[key].trim()) m[key] = '미입력';
    });
    [['cert','certs'],['strength','exps'],['worry','worries']].forEach(function(pair){
      if(!state[pair[0]].trim()) m[pair[1]] = [];
    });
    if(isNone(state.cert)) m.certs = [];
    // 강점은 AI가 준 값만 씁니다. 로컬 예시 문장을 채우면 근거 없는 서술이 되고,
    // summary가 상담 요청에 그대로 실려 AI 분석 결과처럼 재사용됩니다.
    m.strengths = list(m.strengths);
    return { summary:{ job:m.job, grade:m.grade, major:m.major, certs:m.certs, exps:m.exps, worries:m.worries, strengths:m.strengths } };
  }

  /* 2단계: 사용자가 확인한 요약을 바탕으로 러닝 기록 보고서를 받습니다. */
  var REPORT_KEYS = ['experience','analysis','activities','feedback','recommendations','recommendationText','actions','mapPoints'];
  async function analyzeReport(base){
    var userText = userPayload() + "\n[정리된 기록] " + JSON.stringify({ job:base.job, grade:base.grade, major:base.major,
      certs:base.certs, exps:base.exps, worries:base.worries, strengths:base.strengths });
    var r = parseJson((await ACTApi.request('analysis', { stage:'report', userText: userText })).text, 'report').report;
    var fb = localAnalyze().summary;
    var experience = list(r.experience).length ? list(r.experience) : base.exps.slice();
    // 분석·피드백은 AI가 준 값만 씁니다. (로컬 예시 문장은 근거 없는 서술이 됩니다)
    return {
      experience: experience,
      analysis: clean(r.analysis || ''),
      activities: list(r.activities).length ? list(r.activities) : experience.slice(),
      feedback: clean(r.feedback || ''),
      recommendations: list(r.recommendations).length ? list(r.recommendations) : fb.recommendations,
      recommendationText: clean(r.recommendationText || '') || fb.recommendationText,
      actions: actionList(r.actions),
      mapPoints: Array.isArray(r.mapPoints) && r.mapPoints.length ? r.mapPoints.slice(0,4) : fb.mapPoints
    };
  }
  function localReport(){
    var fb = localAnalyze().summary, out = {};
    REPORT_KEYS.forEach(function(k){ out[k] = fb[k]; });
    return out;
  }

  /* 로컬 폴백 — 특정 직무를 가정한 예시 데이터는 두지 않습니다. */
  var FALLBACK_RECOMMENDATIONS = ['현직자 인터뷰','채용 공고 비교','관련 교육 탐색'];
  var FALLBACK_RECOMMENDATION_TEXT = '관심 직무의 현직자 인터뷰나 직무 설명회에 참여해 실제 업무가 어떻게 돌아가는지 확인해보세요. '
    + '비슷한 직무의 채용 공고를 여러 건 모아 반복해서 등장하는 역량을 표시해두면 준비할 내용이 뚜렷해집니다. '
    + '관련 교육과 학습 자료를 살펴보며 지금까지의 경험과 실제 업무가 어디서 연결되는지 찾아보는 것도 도움이 됩니다.';
  function phrases(text, max, fb){
    if(!text) return fb.slice();
    var out = text.split(/[\n,·]|\.\s|그리고/).map(function(s){ return s.replace(/^[\s\-—•]+|[\s.]+$/g,'').trim(); })
      .filter(function(s){ return s.length>=2; }).slice(0,max)
      // 줄바꿈 없이 길게 쓴 글이 통째로 한 항목이 되면 요약이 상담 요청 한도(12000자)를 넘으므로 항목마다 자릅니다.
      .map(function(s){ return s.length > 120 ? s.slice(0,120).trim() + '…' : s; });
    return out.length ? out : fb.slice();
  }
  function localAnalyze(){
    return {
      summary:{
        job: state.job.trim() || '미입력',
        grade: state.grade.trim() || '미입력',
        major: state.major.trim() || '미입력',
        certs: isNone(state.cert) ? [] : phrases(state.cert.trim(),4,[]),
        exps: phrases(state.strength.trim(),3,[]),
        worries: phrases(state.worry.trim(),2,[]),
        experience: phrases(state.strength.trim(),3,[]),
        // 강점은 사람이 읽고 판단할 영역이라 로컬에서 만들어내지 않습니다.
        strengths: [],
        analysis:'통신 오류로 AI 분석을 받지 못했어요. 아래 내용은 적어주신 문장을 그대로 정리한 결과입니다.',
        activities: phrases(state.strength.trim(),3,[]),
        feedback:'경험을 상황·역할·행동·결과로 정리하면 희망 직무와의 연결을 더 분명하게 보여줄 수 있어요.',
        recommendations: FALLBACK_RECOMMENDATIONS.slice(),
        recommendationText: FALLBACK_RECOMMENDATION_TEXT,
        actions: [],
        mapPoints:[{label:'출발',type:'start'},{label:'경험',type:'experience'},{label:'활동',type:'activity'},{label:'추천',type:'recommendation'}]
      }
    };
  }

  /* ═══ STATE / ROUTER ═══ */
  var VIEWS = ['start','consent','input','strength','worry','summary','result','ai-chat','pacemaker'];
  var MOOD = { strength:'strength', worry:'worry' };
  var current='start';
  var state = { agree:false, nick:'', grade:'', major:'', job:'', cert:'', strength:'', worry:'' };
  var sum=null, analyzed=false, analyzing=null, chatStarted=false, usedFallback=false;
  // 보고서(러닝 기록)는 요약과 따로 받습니다. reported: 보고서 항목이 sum에 채워졌는지
  var reported=false, reporting=null, reportFallback=false;
  // 입력이 바뀔 때마다 올려서, 늦게 도착한 이전 분석 결과를 버리는 데 씁니다.
  var ver = 0;
  // 요약을 고칠 때마다 올려서, 고치기 전 요약으로 받던 보고서를 버리는 데 씁니다.
  var repVer = 0;

  /* 새로고침해도 입력·분석 결과·상담 기록이 남도록 탭 단위(sessionStorage)로 저장합니다. */
  var STORE_KEY = 'act-session-v1';
  function save(){
    try {
      sessionStorage.setItem(STORE_KEY, JSON.stringify({
        state: state, sum: analyzed ? sum : null, usedFallback: usedFallback,
        reported: analyzed && reported, reportFallback: reportFallback,
        chatLog: chatLog, lastSuggest: lastSuggest, mentor: mentorState, persona: persona
      }));
    } catch(e){ /* 저장 공간이 없거나 비공개 모드면 저장 없이 진행합니다. */ }
  }
  function load(){
    try { return JSON.parse(sessionStorage.getItem(STORE_KEY) || 'null'); } catch(e){ return null; }
  }
  /* 필수 입력을 마쳐야 다음 화면으로 갈 수 있습니다. 주소로 바로 들어와도 빈 입력으로 AI를 부르지 않습니다. */
  function ready(){
    return state.agree && !!(state.nick.trim() && state.grade && state.major.trim() && state.job.trim() && state.cert.trim());
  }
  var NEEDS_INPUT = ['strength','worry','summary','result','ai-chat','pacemaker'];
  function guard(name){
    if(name==='input' && !state.agree) return 'consent';
    if(NEEDS_INPUT.indexOf(name)>-1 && !ready()) return state.agree ? 'input' : 'start';
    return name;
  }
  /* 입력이 바뀌면 이전 분석과 그 분석을 바탕으로 한 상담을 모두 비웁니다. */
  function invalidate(){
    analyzed = false; sum = null; reported = false; reporting = null; reportFallback = false; ver++;
    // 진행 중이던 분석은 버립니다. 남겨두면 요약 화면이 새 분석 대신 버려질 결과를 기다리다 빈 채로 멈춥니다.
    analyzing = null; setLoading(false);
    resetChat(); save();
  }

  /* pacemaker.nickname : 온보딩에서 사용자가 지정한 호칭을 우선 사용 */
  var PACERS = [
    { nickname:'기획 멘토', name:'기획', role:'PACEMAKER 01', img:'assets/pace1.svg', badge:'기획 멘토 / 기업 HRD 담당자',
      job:'기업 HRD 담당자', headline:'교육기획 공모전 3회 · 대기업 HRD 3년 차',
      tags:['교육과정 설계','요구 분석','자기소개서'],
      course:'같은 전공으로 출발해 교육기획 자리로 옮겨간 선배 러너예요. 경험 하나를 어떻게 한 편의 이야기로 풀어냈는지 구간별로 알려드릴 수 있어요.',
      story:'요구 분석을 맡았던 경험이 저와 겹쳐요. 그 경험을 역량 언어로 바꾸는 방법부터 이야기해볼게요.',
      times:['11:00','13:30','15:00','18:30'] },
    { nickname:'분석 멘토', name:'분석', role:'PACEMAKER 02', img:'assets/pace2.svg', badge:'분석 멘토 / 조직문화 · 교육 운영',
      job:'조직문화 · 교육 운영', headline:'설문 데이터 분석 리포트 40건 작성',
      tags:['데이터 분석','SPSS','조직 진단'],
      course:'데이터로 사람을 설명하는 일을 오래 해온 선배 러너예요. 설문 분석 과제를 직무 역량으로 연결하는 구간을 함께 볼 수 있어요.',
      story:'설문 데이터를 다뤄본 기록이 눈에 띄었어요. 그 도구 경험이 어디까지 쓰이는지 알려드릴게요.',
      times:['12:30','14:00','17:00','20:00'] },
    { nickname:'콘텐츠 멘토', name:'콘텐츠', role:'PACEMAKER 03', img:'assets/pace3.svg', badge:'콘텐츠 멘토 / 교육 콘텐츠 기획',
      job:'교육 콘텐츠 기획', headline:'비전공 출발 · 이러닝 콘텐츠 2년 차',
      tags:['어학','포트폴리오','커리어 전환'],
      course:'전공과 다른 길로 출발해 지금 자리에 온 선배 러너예요. 방향이 흐릿할 때 무엇부터 잡았는지 그대로 나눠드려요.',
      story:'무엇부터 준비할지 모르겠다는 구간, 저도 똑같이 지나왔어요. 3개월 단위로 쪼개는 방법을 알려드릴게요.',
      times:['10:00','13:00','16:30','19:00'] }
  ];
  function pacerLabel(p){ return (p.nickname && p.nickname.trim()) ? p.nickname.trim() : p.name; }

  var toastEl = document.getElementById('toast'), toastT;
  function toast(msg){ toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function(){ toastEl.classList.remove('on'); }, 2600); }
  function esc(s){ return String(s).replace(/[&<>"]/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[m]; }); }

  /* 상단 고정 헤더와 안내 배너가 차지하는 높이를 CSS 변수로 내려줍니다.
     이 값이 없으면 100dvh 화면이 헤더 높이만큼 아래로 밀려 항상 여분 스크롤이 생기고,
     AI 상담 화면에서는 입력창이 화면 밖으로 내려갑니다. 배너 줄바꿈·글꼴 로딩으로 높이가 바뀌므로 관찰합니다.
     모바일 상담 화면에서 상단바를 접은 동안(hd-hide)에는 상단바 높이를 빼지 않습니다. */
  var syncChromeHeight;
  (function trackChromeHeight(){
    var parts = [document.querySelector('.hd'), document.getElementById('protoNote')].filter(Boolean);
    function apply(){
      var hdHidden = document.body.classList.contains('hd-hide');
      var h = parts.reduce(function(sum, el){
        return (hdHidden && el.classList.contains('hd')) ? sum : sum + el.getBoundingClientRect().height;
      }, 0);
      document.documentElement.style.setProperty('--chrome-h', Math.round(h) + 'px');
    }
    syncChromeHeight = apply;
    apply();
    if(window.ResizeObserver){
      var ro = new ResizeObserver(apply);
      parts.forEach(function(el){ ro.observe(el); });
    }else{
      window.addEventListener('resize', apply);
    }
  })();

  var menuBtn = document.getElementById('menuBtn'), menuPanel = document.getElementById('menuPanel');
  function closeMenu(){ menuPanel.classList.remove('open'); menuBtn.setAttribute('aria-expanded','false'); }

  function go(name, push){
    if(VIEWS.indexOf(name)===-1) name='start';
    var allowed = guard(name);
    if(allowed !== name){ name = allowed; push = false; history.replaceState({view:name},'','#'+name); }
    var next = document.getElementById('view-'+name); if(!next) return;
    closeEditors(); closeModal(); closeMs(); closeConfirm(); closeMenu();
    if(name!=='ai-chat') setHeaderHidden(false);
    document.querySelectorAll('.view.active').forEach(function(v){ v.classList.remove('active'); });
    next.classList.add('active'); current = name;
    document.body.setAttribute('data-mood', MOOD[name] || 'base');
    if(push!==false && location.hash !== '#'+name) history.pushState({view:name},'','#'+name);
    window.scrollTo({ top:0, behavior:'auto' });
    if(name==='start')     armReveal();
    if(name==='summary')   ensureAnalyzed(renderSummary);
    if(name==='result'){   setReportLoading(!reported); ensureAnalyzed(function(){ ensureReport(renderResult); }); }
    if(name==='ai-chat')   ensureAnalyzed(function(){ ensureReport(startChat); });
    if(name==='pacemaker') ensureAnalyzed(renderPacemaker);
  }

  document.addEventListener('click', function(e){
    var t = e.target.closest('[data-go]');
    if(t){
      e.preventDefault();
      if(t.disabled){ toast('동의를 체크해야 출발할 수 있어요'); return; }
      if(t.id==='inputNext' && !checkRequired()) return;
      go(t.getAttribute('data-go')); return;
    }
    var mi = e.target.closest('[data-menu]');
    if(mi){ closeMenu(); toast('곧 열리는 화면이에요'); return; }
    if(!menuPanel.contains(e.target) && !menuBtn.contains(e.target)) closeMenu();
  });
  window.addEventListener('popstate', function(e){ go((e.state&&e.state.view) || (location.hash||'#start').slice(1), false); });
  menuBtn.addEventListener('click', function(e){ e.stopPropagation();
    var open = menuPanel.classList.toggle('open'); menuBtn.setAttribute('aria-expanded', open?'true':'false'); });
  document.addEventListener('keydown', function(e){ if(e.key==='Escape'){ closeMenu(); closeEditors(); closeModal(); closeMs(); closeConfirm(); } });

  /* 로딩 / 폴백 */
  var loadingEl = document.getElementById('sumLoading'), fbNote = document.getElementById('fallbackNote');
  function setLoading(on){ loadingEl.classList.toggle('on', !!on); }
  function ensureAnalyzed(after){
    // 분석을 기다리는 사이 다른 화면으로 옮겼다면 그 화면에 결과를 그리지 않습니다.
    var view = current;
    function done(){ if(after && current===view) after(); }
    if(analyzed && sum){ done(); return; }
    if(analyzing){ analyzing.then(done); return; }
    var v = ver;
    setLoading(true);
    analyzing = analyze().then(function(res){ return { res:res }; }, function(err){
      console.error('[ACT] AI 분석 오류 → 입력 내용만 정리해 진행:', err);
      return { res:localAnalyze(), err:err };
    }).then(function(r){
      // 입력이 바뀐 뒤 도착한 결과는 버립니다. 새로 시작한 분석의 로딩 표시도 건드리지 않습니다.
      if(v !== ver) return;
      analyzing = null; setLoading(false);
      sum = r.res.summary; usedFallback = !!r.err;
      analyzed = true; fbNote.classList.toggle('on', usedFallback);
      // 요약부터 자체 정리로 넘어갔다면 보고서 항목도 이미 들어 있습니다.
      reported = usedFallback; reportFallback = usedFallback;
      save(); done();
      // 사용자가 요약을 읽는 동안 보고서를 미리 받아둡니다.
      ensureReport();
    });
  }
  var recLoading = document.getElementById('recLoading'), recParts = ['rmapWrap','rBody','srcBox'].map(function(id){ return document.getElementById(id); });
  function setReportLoading(on){
    recLoading.classList.toggle('on', !!on);
    recParts.forEach(function(el){ el.hidden = !!on; });
  }
  function ensureReport(after){
    var view = current;
    function done(){ if(after && current===view) after(); }
    if(!analyzed || !sum) return;
    if(reported){ if(view==='result') setReportLoading(false); done(); return; }
    if(view==='result') setReportLoading(true);
    if(reporting){ reporting.then(done); return; }
    var v = ver, rv = repVer, base = sum;
    reporting = analyzeReport(base).then(function(rep){ return { rep:rep }; }, function(err){
      console.error('[ACT] 러닝 기록 생성 오류 → 입력 내용만 정리해 진행:', err);
      return { rep:localReport(), err:err };
    }).then(function(r){
      if(v !== ver || rv !== repVer) return;
      reporting = null;
      REPORT_KEYS.forEach(function(k){ sum[k] = r.rep[k]; });
      reported = true; reportFallback = !!r.err;
      if(current==='result') setReportLoading(false);
      save();
    });
    reporting.then(done);
  }
  // 일시적인 오류일 수 있으니 예시 결과에 머물지 않고 다시 분석할 수 있게 합니다.
  document.getElementById('reAnalyze').addEventListener('click', function(){
    fbNote.classList.remove('on'); invalidate(); go(current, false);
  });

  /* CONSENT / FORM */
  var chk = document.getElementById('agreeChk'), agreeBox = document.getElementById('agreeBox'), consentNext = document.getElementById('consentNext');
  function syncAgree(){ agreeBox.classList.toggle('on', chk.checked); consentNext.disabled = !chk.checked; }
  chk.addEventListener('change', function(){ state.agree = chk.checked; syncAgree(); save(); });
  var fNick = document.getElementById('fNick'), fMajor = document.getElementById('fMajor'), fJob = document.getElementById('fJob'), fCert = document.getElementById('fCert');
  function fitTa(ta){ ta.style.height='auto'; ta.style.height = Math.max(92, ta.scrollHeight)+'px'; }
  [[fNick,'nick'],[fMajor,'major'],[fJob,'job'],[fCert,'cert']].forEach(function(p){
    p[0].addEventListener('input', function(){
      state[p[1]] = p[0].value; invalidate();
      if(p[0].tagName==='TEXTAREA') fitTa(p[0]);
    });
  });
  // 한 줄 입력칸에서 Enter(모바일 '다음')를 누르면 다음 항목으로 넘어갑니다.
  fNick.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); var g = document.querySelector('#gradeGrid button'); if(g) g.focus(); } });
  fMajor.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); fJob.focus(); } });
  var gradeGrid = document.getElementById('gradeGrid');
  gradeGrid.addEventListener('click', function(e){
    var b = e.target.closest('.gchip'); if(!b) return;
    var on = b.classList.contains('on');
    gradeGrid.querySelectorAll('.gchip').forEach(function(x){ x.classList.remove('on'); });
    if(!on){ b.classList.add('on'); state.grade = b.textContent.trim(); } else state.grade='';
    invalidate();
  });
  function checkRequired(){
    if(!state.nick.trim()){ toast('뭐라고 불러드릴지 먼저 알려주세요'); fNick.focus(); return false; }
    if(!state.grade){ toast('학년을 골라주세요'); return false; }
    if(!state.major.trim()){ toast('전공을 적어주세요'); fMajor.focus(); return false; }
    if(!state.job.trim()){ toast('희망 직무를 적어주세요. 아직 흐릿해도 괜찮아요'); fJob.focus(); return false; }
    if(!state.cert.trim()){ toast("어학·자격증을 적어주세요. 없다면 '없음'이라고 적어주세요"); fCert.focus(); return false; }
    return true;
  }
  [['taStrength','cStrength','strength'],['taWorry','cWorry','worry']].forEach(function(p){
    var ta = document.getElementById(p[0]), c = document.getElementById(p[1]);
    ta.addEventListener('input', function(){ state[p[2]] = ta.value; c.textContent = ta.value.length; invalidate(); });
  });
  /* 저장해둔 입력을 화면 입력칸에 되돌려 놓습니다. */
  const samples = [
    ['컴퓨터공학','웹 개발자','팀 프로젝트에서 검색 화면을 구현하고 오류를 수정했어요.','프로젝트를 포트폴리오로 어떻게 정리할까요?'],
    ['경영학','콘텐츠 마케터','동아리 홍보 채널을 운영하고 게시물별 반응을 비교했어요.','활동 성과를 어떻게 보여줄까요?'],
    ['사회학','미정','교내 설문조사를 설계하고 인터뷰 내용을 정리했어요.','어떤 직무부터 탐색할까요?']
  ];
  document.querySelectorAll('[data-sample]').forEach(button => button.addEventListener('click', () => {
    if ([state.major,state.job,state.strength,state.worry,state.nick,state.cert,state.grade].some(Boolean)
        && !confirm('입력 정보와 기존 분석·상담을 예시 프로필로 교체할까요?')) return;
    const [major,job,strength,worry] = samples[button.dataset.sample];
    Object.assign(state, {nick:'러너 '+button.textContent, grade:'3학년', major, job, strength, worry, cert:'없음'});
    invalidate(); fillForm(); save();
  }));
  fetch('/api/health').then(r => r.json()).then(info => {
    if (info.demoMode) document.getElementById('protoNote').textContent =
      '데모 · 입력에 따른 예시 답변입니다. 실시간 검색이나 실제 예약은 진행되지 않습니다.';
  }).catch(() => {});
  function fillForm(){
    chk.checked = state.agree; syncAgree();
    fNick.value = state.nick; fMajor.value = state.major; fJob.value = state.job; fCert.value = state.cert;
    [fJob, fCert].forEach(function(ta){ if(ta.value) fitTa(ta); });
    gradeGrid.querySelectorAll('.gchip').forEach(function(x){ x.classList.toggle('on', x.textContent.trim()===state.grade); });
    [['taStrength','cStrength','strength'],['taWorry','cWorry','worry']].forEach(function(p){
      document.getElementById(p[0]).value = state[p[2]]; document.getElementById(p[1]).textContent = state[p[2]].length;
    });
  }
  document.querySelectorAll('.chips[data-target]').forEach(function(box){
    var ta = document.getElementById(box.getAttribute('data-target'));
    box.addEventListener('click', function(e){
      var chip = e.target.closest('.chip'); if(!chip) return;
      var base = ta.value.replace(/\s+$/,'');
      ta.value = (base ? base+'\n' : '') + chip.textContent.trim() + ' — ';
      ta.dispatchEvent(new Event('input')); ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length);
    });
  });

  /* SUMMARY */
  var sumBody = document.getElementById('sumBody'), sumWrap = document.getElementById('sumWrap'),
      pop = document.getElementById('pop'), popTa = document.getElementById('popTa'), popKey = document.getElementById('popKey'),
      popSave = document.getElementById('popSave'), popCancel = document.getElementById('popCancel');
  var popTarget=null, inlineTarget=null, inlineOld='';
  var KEYNAME = { job:'다음 목적지', grade:'학년', major:'전공', certs:'갖춘 것', exps:'잘 뛰는 구간', worries:'페이스가 흔들리는 구간' };

  function renderSummary(){
    if(!sum) return;
    var nick = state.nick.trim() || '러너';
    document.getElementById('sumTitle').innerHTML = esc(nick)+' 님의 러닝 기록,<br />이렇게 정리해봤어요.';
    var d = new Date();
    document.getElementById('sumDate').textContent = 'AI SUMMARY · ' + fmtDate(d);
    function chip(f,i,v,warm){ return '<span class="hl'+(warm?' warm':'')+'" data-f="'+f+'"'+(i===null?'':' data-i="'+i+'"')+' role="button" tabindex="0">'+esc(v)+'</span>'; }
    function mark(f,i,v,cool){ return '<span class="mk'+(cool?' cool':'')+'" data-f="'+f+'" data-i="'+i+'" data-long="1" role="button" tabindex="0">'+esc(v)+'</span>'; }
    var delay=0;
    function card(k, inner){ delay+=90; return '<div class="sum-card" style="animation-delay:'+delay+'ms"><div class="sum-k">'+k+'</div><p class="sum-p">'+inner+'</p></div>'; }
    var html='';
    html += card('DESTINATION · 다음 목적지','지금은 '+chip('job',null,sum.job)+' 쪽을 목적지로 두고 계시네요.');
    html += card('CURRENT · 현재 위치', chip('major',null,sum.major)+' '+chip('grade',null,sum.grade)+' 구간을 달리고 있어요.');
    if(sum.certs.length) html += card('GEAR · 갖춘 것', sum.certs.map(function(c,i){ return chip('certs',i,c,true); }).join(' ')+' 을(를) 이미 챙겨두셨어요.');
    if(sum.exps.length){
      // 강점 문장은 AI가 뽑아준 값이 있을 때만 덧붙입니다. (고정 문구를 쓰면 입력과 무관한 서술이 됩니다)
      var strengthLead = (sum.strengths && sum.strengths[0]) ? sum.strengths[0] : '';
      html += card('STRENGTH · 잘 뛰는 구간','지금까지 '+sum.exps.map(function(e,i){ return mark('exps',i,e); }).join(', ')+' 같은 구간을 달려왔어요.'
        + (strengthLead ? ' 이 기록에서 드러난 강점은 <strong>'+esc(strengthLead)+'</strong>입니다.' : ''));
    }
    if(sum.worries.length) html += card('PACE · 페이스가 흔들리는 구간', sum.worries.map(function(w,i){ return mark('worries',i,w,true); }).join(', ')+' 에서 페이스가 흔들리고 있네요. 이 구간부터 함께 코스를 잡아볼게요.');
    sumBody.innerHTML = html;
  }
  function setVal(f,i,v){ if(i===null||i===undefined||i==='') sum[f]=v; else sum[f][parseInt(i,10)]=v; save(); refreshReport(); }
  /* 보고서는 요약을 바탕으로 만들어서, 요약을 고치면 고친 요약으로 다시 받습니다.
     자체 정리(통신 오류) 결과는 입력 원문으로 만든 것이라 다시 받지 않습니다. */
  function refreshReport(){
    if(usedFallback) return;
    repVer++; reported = false; reporting = null; reportFallback = false;
    save(); ensureReport();
  }
  function closeEditors(){
    if(inlineTarget){ inlineTarget.textContent = inlineOld; inlineTarget.classList.remove('editing'); inlineTarget=null; }
    pop.classList.remove('open'); popTarget=null;
  }
  function openInline(el){
    closeEditors(); inlineTarget=el; inlineOld=el.textContent;
    var wrap=document.createElement('span'); wrap.className='hl-edit';
    var inp=document.createElement('input'); inp.className='hl-inp'; inp.type='text'; inp.value=inlineOld; inp.size=Math.max(4,inlineOld.length);
    var ok=document.createElement('button'); ok.className='mini ok'; ok.type='button'; ok.textContent='✓';
    var no=document.createElement('button'); no.className='mini no'; no.type='button'; no.textContent='✕';
    wrap.appendChild(inp); wrap.appendChild(ok); wrap.appendChild(no);
    el.textContent=''; el.classList.add('editing'); el.appendChild(wrap); inp.focus(); inp.select();
    inp.addEventListener('input', function(){ inp.size = Math.max(4, inp.value.length); });
    inp.addEventListener('keydown', function(e){ if(e.key==='Enter'){ e.preventDefault(); commitInline(inp.value); } if(e.key==='Escape'){ e.preventDefault(); closeEditors(); } });
    ok.addEventListener('click', function(e){ e.stopPropagation(); commitInline(inp.value); });
    no.addEventListener('click', function(e){ e.stopPropagation(); closeEditors(); });
    wrap.addEventListener('click', function(e){ e.stopPropagation(); });
  }
  function commitInline(v){
    if(!inlineTarget) return;
    v = v.trim(); if(!v) v = inlineOld;
    var el = inlineTarget; inlineTarget=null;
    el.classList.remove('editing'); el.textContent = v;
    setVal(el.getAttribute('data-f'), el.getAttribute('data-i'), v);
    el.classList.add('saved'); setTimeout(function(){ el.classList.remove('saved'); },900);
    toast('고친 내용을 반영했어요');
  }
  function openPop(el){
    closeEditors(); popTarget=el;
    popKey.textContent = KEYNAME[el.getAttribute('data-f')] || 'EDIT';
    popTa.value = el.textContent.replace(/\s*✎\s*$/,'').trim();
    pop.classList.add('open');
    var r = el.getBoundingClientRect(), w = sumWrap.getBoundingClientRect();
    var left = r.left-w.left, maxLeft = w.width - pop.offsetWidth;
    if(left>maxLeft) left=maxLeft; if(left<0) left=0;
    pop.style.top = (r.bottom-w.top+10)+'px'; pop.style.left = left+'px';
    popTa.focus(); popTa.setSelectionRange(popTa.value.length, popTa.value.length);
  }
  popSave.addEventListener('click', function(){
    if(!popTarget) return;
    var v = popTa.value.trim();
    if(v){ popTarget.textContent=v; setVal(popTarget.getAttribute('data-f'), popTarget.getAttribute('data-i'), v);
      popTarget.classList.add('saved'); var t=popTarget; setTimeout(function(){ t.classList.remove('saved'); },900); toast('고친 내용을 반영했어요'); }
    pop.classList.remove('open'); popTarget=null;
  });
  popCancel.addEventListener('click', function(){ pop.classList.remove('open'); popTarget=null; });
  pop.addEventListener('click', function(e){ e.stopPropagation(); });
  popTa.addEventListener('keydown', function(e){
    if(e.key==='Escape'){ e.preventDefault(); pop.classList.remove('open'); popTarget=null; }
    if(e.key==='Enter' && (e.metaKey||e.ctrlKey)){ e.preventDefault(); popSave.click(); }
  });
  sumBody.addEventListener('click', function(e){
    var el = e.target.closest('.hl, .mk');
    if(!el){ closeEditors(); return; }
    if(el===inlineTarget) return;
    e.stopPropagation();
    if(el.getAttribute('data-long')) openPop(el); else openInline(el);
  });
  sumBody.addEventListener('keydown', function(e){
    if(e.key!=='Enter' && e.key!==' ') return;
    var el = e.target.closest('.hl, .mk'); if(!el) return; e.preventDefault();
    if(el.getAttribute('data-long')) openPop(el); else openInline(el);
  });
  document.addEventListener('click', function(e){
    if(current!=='summary') return;
    if(!e.target.closest('.hl, .mk, .pop')) closeEditors();
  });

  /* ═══ 결과 : 러닝 코스 ═══
     세로 코스로 그립니다. 출발점은 작게 두고, 실제 내용이 담긴 나머지 지점은 큰 카드로 보여줍니다. */
  var rmapEl = document.getElementById('rmap');
  var POINT_TYPE = {
    start:{ k:'START', name:'출발' }, experience:{ k:'RECORD', name:'달려온 경험' },
    activity:{ k:'RECORD', name:'해온 활동' }, recommendation:{ k:'NEXT', name:'다음 구간' }
  };
  var DEFAULT_POINTS = [{label:'출발',type:'start'},{label:'경험',type:'experience'},{label:'활동',type:'activity'},{label:'추천',type:'recommendation'}];
  function mapPoints(){ return Array.isArray(sum.mapPoints) && sum.mapPoints.length ? sum.mapPoints : DEFAULT_POINTS; }
  /* 지점마다 보여줄 실제 내용입니다. 추천 지점은 구체적 활동명을 우선합니다. */
  function pointItems(type){
    if(type==='recommendation') return (sum.actions && sum.actions.length)
      ? sum.actions.map(function(a){ return a.type+' · '+a.title; }) : (sum.recommendations || []);
    if(type==='experience') return (sum.exps && sum.exps.length) ? sum.exps : (sum.experience || []);
    if(type==='activity') return (sum.activities && sum.activities.length) ? sum.activities : (sum.experience || []);
    return [];
  }
  /* 현재 위치는 아직 달리지 않은 첫 추천 지점 바로 앞입니다. */
  function currentIdx(points){
    var r = points.findIndex(function(p,i){ return i>0 && p.type==='recommendation'; });
    return r>1 ? r-1 : Math.min(1, points.length-1);
  }

  function buildRunningMap(){
    var points = mapPoints(), now = currentIdx(points);
    // 현재 위치는 러닝화 아이콘으로 표시합니다.
    var shoe = '<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">'
      + '<path d="M3 15.2V9.6c0-.6.6-1 1.2-.8l2.3.9c.4.1.8 0 1-.4l1.2-2c.3-.5 1-.6 1.4-.2l5.4 4.6c.6.5 1.3.8 2.1.9l1.8.2c1 .1 1.6.9 1.6 1.8v.6c0 .6-.4 1-1 1H3.9"/>'
      + '<path d="M3 15.2c0 1.4 1.1 2.6 2.6 2.6h13.8c1.4 0 2.6-1.2 2.6-2.6"/>'
      + '<path d="M10.2 9.8l1.4-1.1M12.2 11.4l1.4-1.1M14.2 13l1.4-1.1"/></svg>';
    var km = 0;
    rmapEl.innerHTML = '<ol class="course">' + points.map(function(p,i){
      var t = POINT_TYPE[p.type] || POINT_TYPE.activity;
      if(i===0 && p.type==='start'){
        return '<li class="cp cp-start" data-i="0" role="button" tabindex="0">'
          + '<span class="cp-pin">✓</span><span class="cp-start-lb"><b>START</b>'+esc(p.label || '출발')+'</span></li>';
      }
      km++;
      var st = i<now ? 'done' : i===now ? 'now' : 'next';
      var items = pointItems(p.type);
      var preview = items.length ? items[0] + (items.length>1 ? ' 외 '+(items.length-1)+'개' : '') : '';
      return '<li class="cp cp-'+st+'" data-i="'+i+'" role="button" tabindex="0" style="animation-delay:'+(i*110)+'ms">'
        + '<span class="cp-pin">'+(st==='now' ? '<span class="cp-ring"></span>'+shoe : ('0'+km).slice(-2))+'</span>'
        + '<div class="cp-card">'
        +   '<div class="cp-top">'+(st==='now' ? '<span class="cp-badge">NOW 현재 위치</span>' : '')
        +     '<span class="cp-k">'+t.k+' · '+t.name+'</span></div>'
        +   '<div class="cp-title">'+esc(p.label || t.name)+'</div>'
        +   (preview ? '<div class="cp-sub">'+esc(preview)+'</div>' : '')
        +   '<span class="cp-more" aria-hidden="true">›</span>'
        + '</div></li>';
    }).join('') + '</ol>';
  }

  function onPoint(e){
    var nd = e.target.closest('.cp'); if(!nd) return;
    if(e.type==='keydown'){ if(e.key!=='Enter' && e.key!==' ') return; e.preventDefault(); }
    openMs(nd.getAttribute('data-i'));
  }
  rmapEl.addEventListener('click', onPoint);
  rmapEl.addEventListener('keydown', onPoint);

  /* 팝업을 열면 안으로 포커스를 옮기고, 닫으면 팝업을 연 요소로 되돌려 키보드·스크린리더 사용자가 길을 잃지 않게 합니다. */
  var lastFocus = null;
  function openDialog(el, focusEl){
    lastFocus = document.activeElement;
    el.classList.add('open'); document.body.style.overflow='hidden';
    if(focusEl) focusEl.focus({ preventScroll:true });
  }
  function closeDialog(el){
    if(!el.classList.contains('open')) return;
    el.classList.remove('open'); document.body.style.overflow='';
    if(lastFocus && document.contains(lastFocus)) lastFocus.focus({ preventScroll:true });
    lastFocus = null;
  }
  var msModal = document.getElementById('msModal'), msCard = document.getElementById('msCard');
  var POINT_GOAL = {
    start:'적어주신 기록을 바탕으로 러닝 코스를 시작했어요.',
    experience:'지금까지 쌓아온 경험 중 희망 진로와 이어지는 구간이에요.',
    activity:'실제로 해온 활동을 정리한 구간이에요.',
    recommendation:'다음으로 달려볼 만한 구간이에요. 언제, 무엇부터 할지는 AI 튜터와 내 일정에 맞춰 짜볼 수 있어요.'
  };
  function openMs(i){
    var point = mapPoints()[parseInt(i,10)] || { label:'구간', type:'activity' };
    var t = POINT_TYPE[point.type] || POINT_TYPE.activity;
    var items = pointItems(point.type), actEl = document.getElementById('msActions');
    document.getElementById('msK').textContent = t.k + ' · ' + t.name;
    document.getElementById('msName').textContent = point.label || t.name;
    document.getElementById('msGoal').textContent = POINT_GOAL[point.type] || POINT_GOAL.activity;
    document.getElementById('msActK').textContent = point.type==='recommendation' ? 'NEXT · 추천 활동' : 'DETAIL · 정리된 내용';
    actEl.innerHTML = items.map(function(a){ return '<li>'+esc(a)+'</li>'; }).join('');
    actEl.parentNode.style.display = items.length ? '' : 'none';
    openDialog(msModal, document.getElementById('msClose'));
  }
  function closeMs(){ closeDialog(msModal); }
  document.getElementById('msClose').addEventListener('click', closeMs);
  msModal.addEventListener('click', function(e){ if(!msCard.contains(e.target)) closeMs(); });

  function renderResult(){
    if(!sum) return;
    var nick = state.nick.trim() || '러너';
    document.getElementById('recTitle').innerHTML = esc(nick)+' 님의 러닝 기록이<br />완성됐어요.';
    document.getElementById('recLead').textContent = '적어주신 경험과 강점, 해온 활동을 바탕으로 현재까지의 기록과 참고할 만한 활동을 정리했어요.';
    document.getElementById('recMeta').innerHTML = '';

    buildRunningMap();

    var html = '';
    var experience = sum.experience || sum.exps || [];
    var strengths = sum.strengths || [];
    var activities = sum.activities || experience;
    var recommendations = sum.recommendations || [];
    html += '<div class="jcard"><div class="jk now"><i></i>RECORD · 달려온 코스</div>'
      + '<h3>경험과 강점을 바탕으로 지금까지의 기록을 정리했어요.</h3>'
      + '<ul class="jlist">'+experience.concat(strengths).map(function(item){ return '<li>'+esc(item)+'</li>'; }).join('')+'</ul>'
      + '<p>'+esc(sum.analysis || '')+'</p>'
      + (activities.length ? '<h3 style="margin-top:20px">해온 활동</h3><ul class="jlist">'+activities.map(function(item){ return '<li>'+esc(item)+'</li>'; }).join('')+'</ul>' : '')
      + '<p>'+esc(sum.feedback || '')+'</p></div>';

    // 구체적인 활동을 먼저 보여주고, 일정·실행 계획은 카드 아래 AI 튜터 버튼으로 넘깁니다.
    var recText = sum.recommendationText || recommendations.join(' ');
    var actions = sum.actions || [];
    html += '<div class="jcard"><div class="jk step"><i></i>NEXT · 다음 구간 추천</div>'
      + '<h3>지금 바로 찾아볼 수 있는 활동이에요.</h3>'
      + (actions.length ? (recText ? '<p class="jtext">'+esc(recText)+'</p>' : '')
          + '<ul class="act-list">' + actions.map(function(a){
              return '<li class="act-item"><span class="act-type">'+esc(a.type)+'</span>'
                + '<b class="act-title">'+esc(a.title)+'</b>'
                + (a.reason ? '<p class="act-why">'+esc(a.reason)+'</p>' : '') + '</li>';
            }).join('') + '</ul>'
        : recText.split(/\n+/).filter(Boolean).map(function(p){ return '<p class="jtext">'+esc(p)+'</p>'; }).join(''))
      + '<p class="jnote">* 추천 활동은 입력한 희망 직무를 기준으로 AI가 고른 것이에요. 모집 일정과 세부 조건은 각 공식 사이트에서 꼭 확인해주세요.</p>'
      + '</div>';

    document.getElementById('rBody').innerHTML = html;

    document.getElementById('srcNote').innerHTML =
      '이 기록은 <b>회원님이 직접 적어주신 내용</b>을 근거로 작성했어요. 경험과 강점, 해온 활동, AI 분석과 추천 활동을 구분해 보여드립니다.'
      + (reportFallback ? ' (이번 결과는 통신 오류로 자체 정리 로직을 사용했어요.)'
        + (usedFallback ? '' : ' <button class="re-analyze" id="reReport" type="button">러닝 기록 다시 받기</button>') : '');
  }
  // 보고서만 실패했다면 요약은 그대로 두고 보고서만 다시 받습니다.
  document.getElementById('srcNote').addEventListener('click', function(e){
    if(!e.target.closest('#reReport')) return;
    reported = false; reportFallback = false;
    ensureReport(renderResult);
  });

  /* ── AI 상담 ── */
  var chat = document.getElementById('chat'), chatTa = document.getElementById('chatTa'),
      chatSend = document.getElementById('chatSend'), chatSuggest = document.getElementById('chatSuggest');
  // 서버에 보내는 대화 기록입니다. raw·sources는 새로고침 뒤 말풍선을 다시 그릴 때만 씁니다.
  var chatLog = [], lastSuggest = [], sending = false;
  var chatFlow = chat.closest('.chat-flow'), chatLive = document.getElementById('chatLive');
  /* 멘토 연결은 AI 상담을 건너뛰지 않도록 MENTOR_UNLOCK_TURNS번 대화하거나 AI가 추천하면 열립니다.
     열린 뒤에는 닫으면 몇 턴 쉬고, 직접 요청하면 언제든 다시 보여줍니다. */
  var MENTOR_UNLOCK_TURNS = 3, MENTOR_COOLDOWN_TURNS = 3, MENTOR_NUDGE_TURN = 3;
  var MENTOR_REQUEST_RE = /(멘토|선배|현직자|페이스메이커|1:1|일대일|사람(과|이랑|한테)|직접\s*상담|상담\s*(연결|받|신청))/;
  function freshMentor(){ return { turn:0, cooldownUntil:0, shownOnce:false, unlocked:false }; }
  var mentorState = freshMentor();
  var mentorLink = document.getElementById('mentorLink');
  function turnsToUnlock(){ return Math.max(1, MENTOR_UNLOCK_TURNS - mentorState.turn); }
  function renderMentorLink(){
    mentorLink.classList.toggle('locked', !mentorState.unlocked);
    mentorLink.setAttribute('aria-disabled', String(!mentorState.unlocked));
    // 잠긴 동안에는 data-go를 빼서 공통 화면 이동 핸들러가 동작하지 않게 합니다.
    if(mentorState.unlocked){ mentorLink.setAttribute('data-go','pacemaker'); mentorLink.textContent = '멘토 연결하기 →'; }
    else { mentorLink.removeAttribute('data-go'); mentorLink.textContent = '🔒 멘토 연결 · '+turnsToUnlock()+'회 남음'; }
  }
  mentorLink.addEventListener('click', function(){
    if(!mentorState.unlocked) toast('AI와 '+turnsToUnlock()+'번 더 이야기하면 멘토 연결이 열려요');
  });
  renderMentorLink();
  /* 대화 목록만 스크롤합니다. scrollIntoView를 쓰면 고정해둔 화면 전체가 함께 움직입니다. */
  function scrollChatToEnd(){
    chat.scrollTo({ top: chat.scrollHeight, behavior:'smooth' });
  }
  function bubble(text, me, sources){
    var el = document.createElement('div');
    el.className = 'msg' + (me?' me':'');
    // 출처는 본문에 섞지 않고 말풍선 아래 목록 한곳에만 보여줍니다.
    var refs = (sources || []).filter(function(s){ return s && (s.title || /^https?:\/\//.test(s.url)); });
    var body = fmtChat(text, refs);
    el.innerHTML = (me ? '' : '<span class="msg-av"><img src="assets/logo.jpg" alt="" /></span>')
      + '<div class="bub">'+body + (refs.length ? sourceList(refs) : '') + '</div>';
    chat.appendChild(el); scrollChatToEnd(); return el;
  }
  function sourceList(refs){
    return '<div class="bub-src"><span>출처 · 누르면 확인하실 수 있어요</span>' + refs.map(function(s, i){
      var host = s.url ? hostOf(s.url) : '';
      var inner = '<b>'+(i+1)+'</b><em>'+esc(s.title || host)+'</em>' + (host ? '<small>'+esc(host)+'</small>' : '');
      // 링크가 없는 참고자료(직무 데이터 등)는 이름만 보여줍니다.
      return /^https?:\/\//.test(s.url)
        ? '<a href="'+esc(s.url)+'" target="_blank" rel="noopener noreferrer">'+inner+'</a>'
        : '<div class="src-item">'+inner+'</div>';
    }).join('') + '</div>';
  }
  function hostOf(url){
    try { return new URL(url).hostname.replace(/^(www|m)\./,''); } catch(e){ return ''; }
  }
  /* 서버가 본문의 링크를 걷어내지만, 이전 기록 등에 남은 주소는 여기서도 빼서 출처 목록으로 옮깁니다. */
  var URL_RE = /\(?\s*\[([^\]]*)\]\((https?:\/\/[^\s)]+)\)\s*\)?|\(?\s*(https?:\/\/[^\s()<>\]]+)\s*\)?/g;
  // 이미 같은 사이트의 출처가 있으면 이름 없는 주소는 중복으로 보고 넣지 않습니다.
  function addRef(url, refs){
    url = url.replace(/[.,;:!?。]+$/, '');
    var host = hostOf(url);
    if(host && !refs.some(function(r){ return r.url && hostOf(r.url)===host; })) refs.push({ title: host, url: url });
  }
  function stripLinks(line, refs){
    return line.replace(URL_RE, function(m, label, mdUrl, rawUrl){
      addRef(mdUrl || rawUrl, refs);
      return label && !/^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(label.trim()) ? label : '';
    }).replace(/\(\s*\)/g, '').replace(/\s+([.,])/g, '$1').trim();
  }
  function fmtChat(text, refs){
    refs = refs || [];
    var lines = String(text).replace(/\*\*/g,'').replace(/`/g,'').split(/\n+/)
      .filter(function(l){ return !/^\s*[-•*]?\s*출처\s*[:：]/.test(l); })
      .map(function(l){ return stripLinks(l.trim(), refs); }).filter(Boolean);
    var head = [], bullets = [];
    lines.forEach(function(l){
      if(/^[-•*]\s*/.test(l)) bullets.push(l.replace(/^[-•*]\s*/,'').trim());
      else if(bullets.length) bullets.push(l);
      else head.push(l);
    });
    var html = head.map(esc).join('<br>');
    if(bullets.length) html += '<ul class="bub-ul">' + bullets.map(function(b){ return '<li>'+esc(b)+'</li>'; }).join('') + '</ul>';
    return html;
  }
  /* 웹 검색이 섞이면 답변까지 수십 초 걸릴 수 있어, 기다리는 동안 진행 단계를 보여줍니다. */
  var TYPING_STEPS = [[0,'질문을 살펴보고 있어요'],[4000,'필요한 정보를 찾고 있어요'],[14000,'자료의 출처를 확인하고 있어요'],[28000,'답변을 정리하고 있어요. 조금만 기다려주세요']];
  function typing(){
    var el = document.createElement('div'); el.className='msg';
    el.innerHTML = '<span class="msg-av"><img src="assets/logo.jpg" alt="" /></span><div class="bub"><span class="typing"><i></i><i></i><i></i></span><span class="typing-lb"></span></div>';
    var lb = el.querySelector('.typing-lb');
    var timers = TYPING_STEPS.map(function(st){ return setTimeout(function(){ lb.textContent = st[1]; }, st[0]); });
    var remove = el.remove.bind(el);
    el.remove = function(){ timers.forEach(clearTimeout); remove(); };
    chat.appendChild(el); scrollChatToEnd(); return el;
  }
  /* 최초 상담에서만 노출하는 고정 추천 질문 3개. 이후에는 AI가 생성한 질문으로 교체됩니다. */
  var INITIAL_QUESTIONS = ['추천 활동으로 3개월 실행 계획을 짜주세요','지금 지원할 수 있는 인턴 공고가 있나요?','희망 직무에 도움이 되는 교육과정을 알려주세요'];

  /* 추천 질문은 항상 마지막 AI 답변 바로 아래에 오도록 채팅 흐름 끝으로 옮깁니다. */
  function showSuggestions(questions){
    var list = (questions || []).filter(Boolean).slice(0,3);
    if(!list.length){ chatSuggest.innerHTML = ''; chatSuggest.hidden = true; return; }
    lastSuggest = list;
    chatSuggest.hidden = false;
    chatSuggest.innerHTML = list.map(function(s){ return '<button class="chip" type="button">'+esc(s)+'</button>'; }).join('');
    chat.appendChild(chatSuggest);
    scrollChatToEnd();
  }

  function startChat(){
    if(chatStarted || !sum) return;
    chatStarted = true;
    bubble('무엇을 도와드릴까요?\n궁금한 내용을 질문해주세요.\n\n먼저 질문하기 어려우시다면, 추천 질문은 다음과 같습니다.');
    // 새로고침 전에 나눈 대화가 있으면 이어서 보여줍니다.
    chatLog.forEach(function(m){ bubble(m.raw || m.text, m.role==='user', m.sources); });
    if(chatLog.length) chatFlow.classList.add('started');
    renderMentorLink();
    showSuggestions(lastSuggest.length ? lastSuggest : INITIAL_QUESTIONS);
  }
  function resetChat(){
    if(!chatStarted && !chatLog.length) return;
    chatStarted = false; chatLog = []; lastSuggest = []; mentorState = freshMentor();
    chat.querySelectorAll('.msg, .mentor-nudge').forEach(function(el){ el.remove(); });
    showSuggestions([]); renderMentorLink();
    chatFlow.classList.remove('started');
  }
  /* 직접 요청은 AI 판단과 무관하게 항상, AI 추천은 쉬는 턴이 아닐 때만,
     대화가 길어지면 한 번만 가볍게 안내합니다. */
  function shouldNudgeMentor(userText, aiMentor){
    // 잠긴 상태의 직접 요청은 거절 대신 멘토에게 가져갈 질문을 정리하도록 안내합니다.
    // 긴 글은 본문의 '선배'·'멘토' 같은 단어가 아니라 첫 줄·마지막 줄의 짧은 요청 문장만 봅니다. (server.js intentPart와 같은 기준)
    var ask = userText;
    if(userText.length > 300){
      var lines = userText.split('\n').map(function(s){ return s.trim(); }).filter(Boolean);
      ask = [lines[0], lines[lines.length-1]].filter(function(s){ return s.length <= 150; }).join(' ');
    }
    if(MENTOR_REQUEST_RE.test(ask)) return mentorState.unlocked ? 'request' : 'prep';
    if(mentorState.turn < mentorState.cooldownUntil) return '';
    if(aiMentor) return 'ai';
    if(!mentorState.shownOnce && mentorState.turn >= MENTOR_NUDGE_TURN) return 'long';
    return '';
  }
  var MENTOR_COPY = {
    request:'원하시면 지금 바로 페이스메이커와 1:1로 이야기해볼 수 있어요.',
    ai:'이 부분은 실제 경험이 있는 페이스메이커에게 물어보면 더 구체적으로 들을 수 있어요.',
    long:'지금까지 나눈 이야기를 바탕으로 페이스메이커와 함께 코스를 점검해볼 수도 있어요.',
    prep:'멘토에게 가져갈 질문을 AI와 먼저 정리해볼까요? 궁금한 점을 조금 더 이야기해주시면 멘토 연결이 열려요.'
  };
  function showMentorNudge(kind){
    var old = chat.querySelector('.mentor-nudge'); if(old) old.remove();
    if(!kind) return;
    // 잠긴 상태의 준비 안내는 멘토 연결 안내로 치지 않아, 해금되는 턴에 한 번 안내가 나가도록 둡니다.
    if(kind !== 'prep') mentorState.shownOnce = true;
    var el = document.createElement('div');
    el.className = 'mentor-nudge';
    el.innerHTML = esc(MENTOR_COPY[kind]) + (kind === 'prep' ? '' :
      '<div class="mentor-nudge-acts"><button class="mentor-nudge-go" type="button" data-go="pacemaker">멘토 보기</button>'
      + '<button class="mentor-nudge-x" type="button">계속 질문하기</button></div>');
    chat.appendChild(el);
  }
  chat.addEventListener('click', function(e){
    if(!e.target.closest('.mentor-nudge-x')) return;
    var n = e.target.closest('.mentor-nudge'); if(n) n.remove();
    mentorState.cooldownUntil = mentorState.turn + MENTOR_COOLDOWN_TURNS;
    save(); chatTa.focus();
  });
  function updateTutorMeta(res, userText){
    mentorState.turn++;
    if(res.mentor || mentorState.turn >= MENTOR_UNLOCK_TURNS) mentorState.unlocked = true;
    renderMentorLink();
    showMentorNudge(shouldNudgeMentor(userText || '', !!res.mentor));
    // 추천 질문은 멘토 안내 아래에 두어 안내를 닫지 않아도 바로 다음 질문을 고를 수 있게 합니다.
    showSuggestions(res.suggestions && res.suggestions.length ? res.suggestions : INITIAL_QUESTIONS);
  }
  /* 말투 선택 — 다음 답변부터 반영됩니다. */
  var persona = 'coach', personaEl = document.getElementById('persona');
  personaEl.addEventListener('click', function(e){
    var b = e.target.closest('.pchip'); if(!b || b.getAttribute('data-p')===persona) return;
    persona = b.getAttribute('data-p');
    syncPersona(); save();
    toast('다음 답변부터 '+b.textContent.trim()+' 말투로 이야기할게요');
  });
  function syncPersona(){
    personaEl.querySelectorAll('.pchip').forEach(function(x){ var on = x.getAttribute('data-p')===persona; x.classList.toggle('on', on); x.setAttribute('aria-checked', String(on)); });
  }
  chatSuggest.addEventListener('click', function(e){ var c = e.target.closest('.chip'); if(!c) return; send(c.textContent.trim()); });
  /* 모바일 상담 화면에서는 대화를 아래로 읽어 내려가면 상단바를 접고, 대화 맨 위에 닿아야 다시 펼칩니다.
     (위로 조금 올릴 때마다 펼치면 상단바가 들락날락해 산만합니다)
     상단바가 접히면 대화창 높이가 바뀌어 scrollTop이 저절로 움직이므로, 전환 직후 잠깐은 스크롤을 무시합니다. */
  var mobileQuery = window.matchMedia('(max-width:599px)');
  var lastChatTop = 0, hdLockUntil = 0, hdAnimTimer = 0;
  function setHeaderHidden(hide){
    if(document.body.classList.contains('hd-hide') === hide) return;
    document.body.classList.add('hd-anim');
    clearTimeout(hdAnimTimer);
    hdAnimTimer = setTimeout(function(){ document.body.classList.remove('hd-anim'); }, 400);
    document.body.classList.toggle('hd-hide', hide);
    if(hide) closeMenu();
    syncChromeHeight();
    hdLockUntil = Date.now() + 400;
  }
  chat.addEventListener('scroll', function(){
    var top = chat.scrollTop;
    if(Date.now() < hdLockUntil){ lastChatTop = top; return; }
    if(!mobileQuery.matches || current !== 'ai-chat') return;
    if(top <= 0){ lastChatTop = top; setHeaderHidden(false); return; }
    var dy = top - lastChatTop;
    if(Math.abs(dy) < 10) return;
    lastChatTop = top;
    // 접은 뒤에도 스크롤할 내용이 남을 때만 접습니다. 넘치는 양이 상단바보다 적으면 접는 순간 스크롤이 사라져
    // 맨 위로 올릴 방법이 없어 상단바가 다시 나오지 못합니다.
    var hdH = document.querySelector('.hd').offsetHeight;
    if(dy > 0 && chat.scrollHeight - chat.clientHeight > hdH + 40) setHeaderHidden(true);
  }, { passive:true });
  mobileQuery.addEventListener('change', function(e){ if(!e.matches) setHeaderHidden(false); });

  chatTa.addEventListener('focus', function(){ setTimeout(scrollChatToEnd, 300); });
  chatTa.addEventListener('input', function(){ chatTa.style.height='auto'; chatTa.style.height = Math.min(120, chatTa.scrollHeight)+'px'; });
  chatTa.addEventListener('keydown', function(e){ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); send(chatTa.value); } });
  chatSend.addEventListener('click', function(){ send(chatTa.value); });

  async function send(text){
    text = (text||'').trim();
    // 답변을 기다리는 동안 다시 보내면 순서가 꼬이고 멘토 해금 횟수가 부풀어 막아둡니다.
    if(!text || sending) return;
    sending = true; chatSend.disabled = true;
    var v = ver;
    showSuggestions([]); // 답변이 올 때까지 이전 추천 질문은 숨깁니다.
    bubble(text, true); chatTa.value=''; chatTa.style.height='auto';
    chatFlow.classList.add('started');
    var t = typing();
    try{
      var history = chatLog.slice(-6).map(function(m){ return { role:m.role, text:m.text.slice(0, 3000) }; });
      var res = await ACTApi.request('chat', { userText: text, summary: sum, history: history, persona: persona });
      t.remove();
      if(v !== ver) return;
      bubble(res.text, false, res.sources);
      chatLive.textContent = 'AI 답변: ' + clean(res.text);
      chatLog.push({ role:'user', text:text }, { role:'act', text:clean(res.text), raw:res.text, sources:res.sources || [] });
      updateTutorMeta(res, text);
      save();
    }catch(err){
      console.error('[ACT] 채팅 오류:', err);
      t.remove();
      if(v === ver) failBubble(text, err.message);
    }finally{
      sending = false; chatSend.disabled = false;
    }
  }
  /* 실패한 답변은 대화 기록과 멘토 해금 횟수에 넣지 않고, 같은 질문을 다시 보낼 수 있게 합니다. */
  function failBubble(text, msg){
    var userEl = chat.lastElementChild;
    var el = bubble('답변을 받아오지 못했어요. ' + (msg || '잠시 후 다시 시도해주세요.'));
    el.classList.add('msg-err');
    var b = document.createElement('button');
    b.type = 'button'; b.className = 'retry'; b.textContent = '다시 보내기';
    b.addEventListener('click', function(){
      el.remove(); if(userEl && userEl.classList.contains('me')) userEl.remove();
      send(text);
    });
    el.querySelector('.bub').appendChild(b);
    chatLive.textContent = '답변을 받아오지 못했어요. 다시 보내기 버튼을 눌러주세요.';
    showSuggestions(lastSuggest);
  }

  /* ── 페이스메이커 카드 ── */
  var prow = document.getElementById('prow');
  function renderPacemaker(){
    prow.innerHTML = PACERS.map(function(p,i){
      // 카드 안에 예약 버튼이 있어 카드 자체는 버튼 역할을 두지 않습니다. (탭하면 정보가 펼쳐지는 장식 동작)
      return '<div class="pcard" data-i="'+i+'">'
        + '<img class="pfig" src="'+p.img+'" alt="" />'
        + '<span class="pind"><i></i>'+esc(p.badge)+'</span>'
        + '<div class="player">'
        +   '<div class="pl-n">'+esc(pacerLabel(p))+'</div>'
        +   '<div class="pl-r">'+esc(p.headline)+'</div>'
        +   '<div class="pl-tags">'+p.tags.map(function(t){ return '<span>'+esc(t)+'</span>'; }).join('')+'</div>'
        +   '<button class="pl-btn" type="button" data-book="'+i+'" aria-label="'+esc(pacerLabel(p))+'와 1:1 예약하기">1:1 예약하기</button>'
        + '</div></div>';
    }).join('');
  }
  prow.addEventListener('click', function(e){
    var bk = e.target.closest('[data-book]');
    if(bk){ e.stopPropagation(); openModal(parseInt(bk.getAttribute('data-book'),10)); return; }
    var c = e.target.closest('.pcard'); if(!c) return;
    prow.querySelectorAll('.pcard').forEach(function(x){ if(x!==c) x.classList.remove('open'); });
    c.classList.toggle('open');
  });

  /* ── 예약 : YYYY-MM-DD (요일) HH:mm ── */
  var DOW = ['일','월','화','수','목','금','토'];
  function fmtDate(d){
    return d.getFullYear()+'-'+('0'+(d.getMonth()+1)).slice(-2)+'-'+('0'+d.getDate()).slice(-2);
  }
  function fmtFull(d){ return fmtDate(d)+' ('+DOW[d.getDay()]+')'; }
  function plusHour(hhmm){
    var p = hhmm.split(':'), h = parseInt(p[0],10), m = parseInt(p[1],10);
    h = (h+1) % 24;
    return ('0'+h).slice(-2)+':'+('0'+m).slice(-2);
  }
  function nextDates(count){
    var out = [], d = new Date(); d.setHours(0,0,0,0);
    while(out.length < count){
      d.setDate(d.getDate()+1);
      var dow = d.getDay();
      if(dow!==0 && dow!==6) out.push(new Date(d));
    }
    return out;
  }

  var modal = document.getElementById('modal'), modalCard = document.getElementById('modalCard');
  var mcName = document.getElementById('mcName'), mcJob = document.getElementById('mcJob'),
      mcBadge = document.getElementById('mcBadge'), mcCourse = document.getElementById('mcCourse'),
      mcStory = document.getElementById('mcStory'), mcFig = document.getElementById('mcFig'),
      bkDates = document.getElementById('bkDates'), bkTimes = document.getElementById('bkTimes'), bkSel = document.getElementById('bkSel');
  var curPacer = null, pickedDate = null, pickedTime = '';

  function openModal(i){
    var p = PACERS[i]; if(!p) return;
    curPacer = p; pickedDate = null; pickedTime = '';
    mcFig.src = p.img;
    mcName.textContent = pacerLabel(p);
    mcJob.textContent = p.job + ' · ' + p.headline;
    mcBadge.textContent = p.badge;
    mcCourse.textContent = p.course;
    mcStory.textContent = p.story;

    var dates = nextDates(10);
    bkDates.innerHTML = dates.map(function(d,ix){
      return '<button class="bk-date" type="button" data-d="'+fmtDate(d)+'" data-ix="'+ix+'">'
        + '<span class="bd-d">'+fmtDate(d).slice(5)+' ('+DOW[d.getDay()]+')</span>'
        + '<span class="bd-n">'+('0'+d.getDate()).slice(-2)+'</span></button>';
    }).join('');
    renderTimes();
    updateSel();
    openDialog(modal, document.getElementById('modalClose'));
  }
  function renderTimes(){
    bkTimes.innerHTML = curPacer.times.map(function(t){
      return '<button class="bk-time" type="button" data-t="'+t+'"'+(pickedDate?'':' disabled')+'>'+t+'</button>';
    }).join('');
  }
  function updateSel(){
    if(pickedDate && pickedTime){
      bkSel.className = 'bk-sel';
      bkSel.textContent = fmtFull(pickedDate)+' '+pickedTime+' ~ '+plusHour(pickedTime)+' (60분 진행)';
    } else if(pickedDate){
      bkSel.className = 'bk-sel empty';
      bkSel.textContent = fmtFull(pickedDate)+' · 시간을 선택해주세요';
    } else {
      bkSel.className = 'bk-sel empty';
      bkSel.textContent = '날짜와 시간을 선택해주세요';
    }
  }
  bkDates.addEventListener('click', function(e){
    var b = e.target.closest('.bk-date'); if(!b) return;
    bkDates.querySelectorAll('.bk-date').forEach(function(x){ x.classList.remove('on'); });
    b.classList.add('on');
    pickedDate = new Date(b.getAttribute('data-d')+'T00:00:00');
    pickedTime = ''; renderTimes(); updateSel();
  });
  bkTimes.addEventListener('click', function(e){
    var b = e.target.closest('.bk-time'); if(!b || b.disabled) return;
    bkTimes.querySelectorAll('.bk-time').forEach(function(x){ x.classList.remove('on'); });
    b.classList.add('on'); pickedTime = b.getAttribute('data-t'); updateSel();
  });

  function closeModal(){ closeDialog(modal); }
  document.getElementById('modalClose').addEventListener('click', closeModal);
  modal.addEventListener('click', function(e){ if(!modalCard.contains(e.target)) closeModal(); });

  var bkConfirm = document.getElementById('bkConfirm');
  document.getElementById('bookBtn').addEventListener('click', function(){
    if(!pickedDate){ toast('예약할 날짜를 먼저 선택해주세요'); return; }
    if(!pickedTime){ toast('예약할 시간을 선택해주세요'); return; }
    document.getElementById('bkcName').textContent = pacerLabel(curPacer) + ' · 1:1 화상 상담';
    document.getElementById('bkcTime').textContent = fmtFull(pickedDate)+' '+pickedTime+' ~ '+plusHour(pickedTime)+' (60분 진행)';
    bkConfirm.classList.add('open');
    document.getElementById('bkcOk').focus({ preventScroll:true });
  });
  function closeConfirm(){ bkConfirm.classList.remove('open'); }
  document.getElementById('bkcNo').addEventListener('click', closeConfirm);
  document.getElementById('bkcOk').addEventListener('click', function(){
    var txt = fmtFull(pickedDate)+' '+pickedTime+' ~ '+plusHour(pickedTime);
    closeConfirm(); closeModal();
    // 예약 서버가 아직 없습니다. 확정됐다고 알리면 사실이 아닌 안내가 됩니다.
    toast(pacerLabel(curPacer)+' · '+txt+' (프로토타입 화면 · 실제 예약은 접수되지 않았습니다)');
  });
  bkConfirm.addEventListener('click', function(e){ if(e.target===bkConfirm) closeConfirm(); });

  /* 랜딩 러너 애니메이션 — 무대를 누르면 처음부터 다시 달립니다. */
  var heroStage = document.getElementById('heroStage');
  heroStage.addEventListener('click', function(){
    heroStage.classList.add('replay'); void heroStage.offsetWidth; heroStage.classList.remove('replay');
  });

  /* REVEAL — 랜딩은 ACT 애니메이션·제목 → COURSE PREVIEW → 1~4단계 → ACT 시작하기 순서로 올라옵니다.
     화면에 들어온 요소를 줄 세워, 히어로가 끝난 뒤부터 앞 요소보다 먼저 나오지 않게 차례로 보여줍니다. */
  var REVEAL_GAP = 160, HERO_MS = 2300;
  var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var revealEls = Array.prototype.slice.call(document.querySelectorAll('#view-start .sec-eyebrow, #view-start .sec h2, #view-start .loop-card, #view-start .cta-wrap'));
  var revealQueue = [], revealAt = 0, revealTimer = null;
  function pumpReveal(){
    revealTimer = null;
    if(!revealQueue.length) return;
    var wait = revealAt - performance.now();
    if(wait > 0){ revealTimer = setTimeout(pumpReveal, wait); return; }
    revealQueue.shift().classList.add('in');
    revealAt = performance.now() + REVEAL_GAP;
    pumpReveal();
  }
  var io = new IntersectionObserver(function(en){
    en.forEach(function(x){ if(x.isIntersecting){ revealQueue.push(x.target); io.unobserve(x.target); } });
    revealQueue.sort(function(a,b){ return revealEls.indexOf(a) - revealEls.indexOf(b); });
    if(!revealTimer) pumpReveal();
  }, { threshold:.2, rootMargin:'0px 0px -8% 0px' });
  revealEls.forEach(function(el){ el.classList.add('rv'); });
  // 랜딩이 처음 열릴 때 시작 시각을 잡습니다. (다른 화면으로 새로고침했다면 랜딩에 올 때까지 기다립니다)
  var revealArmed = false;
  function armReveal(){
    if(revealArmed) return; revealArmed = true;
    if(reduceMotion){ revealEls.forEach(function(el){ el.classList.add('in'); }); return; }
    revealAt = performance.now() + HERO_MS;
    revealEls.forEach(function(el){ io.observe(el); });
  }

  /* iOS Safari는 키보드가 올라와도 100dvh가 줄지 않아, 실제로 보이는 높이를 직접 내려줍니다. */
  if(window.visualViewport){
    var vv = window.visualViewport;
    var fitViewport = function(){ document.documentElement.style.setProperty('--app-h', Math.round(vv.height)+'px'); };
    vv.addEventListener('resize', fitViewport); fitViewport();
  }

  /* 저장된 진행 상황을 되살린 뒤 첫 화면을 엽니다. */
  (function restore(){
    var saved = load(); if(!saved || !saved.state) return;
    Object.keys(state).forEach(function(k){ if(typeof saved.state[k]===typeof state[k]) state[k] = saved.state[k]; });
    if(saved.sum && typeof saved.sum==='object'){ sum = saved.sum; analyzed = true; usedFallback = !!saved.usedFallback;
      // 분리 이전에 저장된 기록은 보고서 항목이 이미 함께 들어 있습니다.
      reported = saved.reported === undefined ? Array.isArray(sum.mapPoints) : !!saved.reported; reportFallback = !!saved.reportFallback; fbNote.classList.toggle('on', usedFallback); }
    if(analyzed && Array.isArray(saved.chatLog)) chatLog = saved.chatLog;
    if(Array.isArray(saved.lastSuggest)) lastSuggest = saved.lastSuggest;
    if(analyzed && saved.mentor) mentorState = Object.assign(freshMentor(), saved.mentor);
    if(saved.persona && personaEl.querySelector('[data-p="'+saved.persona+'"]')){ persona = saved.persona; syncPersona(); }
    fillForm();
  })();
  go((location.hash || '#start').slice(1), false);
})();
