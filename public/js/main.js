(function(){
  'use strict';
  const { clean, list, isNone, actionList, parseJson, esc, fmtDate } = window.ACTFormat;
  const { VIEWS, REPORT_KEYS, SAMPLES, createInitialState, userPayload, localAnalyze,
    localReport, guard, saveSession, loadSession } = window.ACTStore;

  /* 1단계: 요약 화면에 필요한 항목만 받아 빠르게 보여줍니다. */
  async function analyze(){
    var json = parseJson((await ACTApi.request('analysis', { stage:'summary', userText: userPayload(state) })).text, 'summary');
    var fb = localAnalyze(state).summary;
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
  async function analyzeReport(base){
    var userText = userPayload(state) + "\n[정리된 기록] " + JSON.stringify({ job:base.job, grade:base.grade, major:base.major,
      certs:base.certs, exps:base.exps, worries:base.worries, strengths:base.strengths });
    var r = parseJson((await ACTApi.request('analysis', { stage:'report', userText: userText })).text, 'report').report;
    var fb = localAnalyze(state).summary;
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

  /* ═══ STATE / ROUTER ═══ */
  var MOOD = { strength:'strength', worry:'worry' };
  var current='start';
  var state = createInitialState();
  var sum=null, analyzed=false, analyzing=null, usedFallback=false;
  // 보고서(러닝 기록)는 요약과 따로 받습니다. reported: 보고서 항목이 sum에 채워졌는지
  var reported=false, reporting=null, reportFallback=false;
  // 입력이 바뀔 때마다 올려서, 늦게 도착한 이전 분석 결과를 버리는 데 씁니다.
  var ver = 0;
  // 요약을 고칠 때마다 올려서, 고치기 전 요약으로 받던 보고서를 버리는 데 씁니다.
  var repVer = 0;

  function save(){
    saveSession({
      state, sum: analyzed ? sum : null, usedFallback,
      reported: analyzed && reported, reportFallback,
      ...chat.serialize()
    });
  }
  /* 입력이 바뀌면 이전 분석과 그 분석을 바탕으로 한 상담을 모두 비웁니다. */
  function invalidate(){
    analyzed = false; sum = null; reported = false; reporting = null; reportFallback = false; ver++;
    // 진행 중이던 분석은 버립니다. 남겨두면 요약 화면이 새 분석 대신 버려질 결과를 기다리다 빈 채로 멈춥니다.
    analyzing = null; setLoading(false);
    chat.resetChat(); save();
  }

  var toastEl = document.getElementById('toast'), toastT;
  function toast(msg){ toastEl.textContent = msg; toastEl.classList.add('on');
    clearTimeout(toastT); toastT = setTimeout(function(){ toastEl.classList.remove('on'); }, 2600); }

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
  menuBtn.hidden = menuPanel.hidden = false;
  menuPanel.inert = true;
  function closeMenu(){ menuPanel.inert = true; menuPanel.classList.remove('open'); menuBtn.setAttribute('aria-expanded','false'); }

  function go(name, push){
    if(VIEWS.indexOf(name)===-1) name='start';
    var allowed = guard(name, state);
    if(allowed !== name){ name = allowed; push = false; history.replaceState({view:name},'','#'+name); }
    var next = document.getElementById('view-'+name); if(!next) return;
    closeEditors(); pacemaker.closeModal(); closeMs(); pacemaker.closeConfirm(); closeMenu();
    if(name!=='ai-chat') chat.setHeaderHidden(false);
    document.querySelectorAll('.view.active').forEach(function(v){ v.classList.remove('active'); });
    next.classList.add('active'); current = name;
    document.body.setAttribute('data-mood', MOOD[name] || 'base');
    if(push!==false && location.hash !== '#'+name) history.pushState({view:name},'','#'+name);
    window.scrollTo({ top:0, behavior:'auto' });
    if(name==='start')     armReveal();
    if(name==='summary')   ensureAnalyzed(renderSummary);
    if(name==='result'){   setReportLoading(!reported); ensureAnalyzed(function(){ ensureReport(renderResult); }); }
    if(name==='ai-chat')   ensureAnalyzed(function(){ ensureReport(chat.startChat); });
    if(name==='pacemaker') ensureAnalyzed(pacemaker.renderPacemaker);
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
  menuBtn.addEventListener('focus', () => chat.setHeaderHidden(false));
  menuBtn.addEventListener('click', function(e){ e.stopPropagation();
    var open = menuPanel.classList.toggle('open'); menuPanel.inert = !open; menuBtn.setAttribute('aria-expanded', open?'true':'false'); });
  document.getElementById('resetSessionBtn').addEventListener('click', function(){
    if(!window.confirm('현재 탭의 입력·분석·상담과 모든 실행 기록을 지울까요? 이 브라우저에 남은 이전 베타 버전의 실행 기록도 삭제됩니다.')) return;
    ACTGrowth.clearAll();
    state = createInitialState();
    invalidate();
    chat.restore({ persona:'coach' }, false);
    document.getElementById('chatTa').value = '';
    document.getElementById('chatLive').textContent = '';
    fillForm();
    window.ACTStore.clearSession(); // invalidate()가 저장한 빈 세션도 제거합니다.
    history.replaceState({view:'start'}, '', '#start');
    go('start', false);
    toast('저장된 기록을 초기화했어요');
  });
  document.addEventListener('keydown', function(e){ if(e.key==='Escape'){ closeMenu(); closeEditors(); pacemaker.closeModal(); closeMs(); pacemaker.closeConfirm(); } });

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
      return { res:localAnalyze(state), err:err };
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
      return { rep:localReport(state), err:err };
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
  document.querySelectorAll('[data-sample]').forEach(button => button.addEventListener('click', () => {
    if ([state.major,state.job,state.strength,state.worry,state.nick,state.cert,state.grade].some(Boolean)
        && !confirm('입력 정보와 기존 분석·상담을 예시 프로필로 교체할까요?')) return;
    const [major,job,strength,worry] = SAMPLES[button.dataset.sample];
    Object.assign(state, {nick:'러너 '+button.textContent, grade:'3학년', major, job, strength, worry, cert:'없음'});
    invalidate(); fillForm(); save();
  }));
  fetch('/api/health').then(r => r.json()).then(info => {
    if (info.demoMode) document.getElementById('protoNote').textContent =
      '데모 · 입력에 따른 예시 답변입니다. 실시간 검색이나 실제 예약은 진행되지 않습니다.';
  }).catch(() => {});
  /* 저장해둔 입력을 화면 입력칸에 되돌려 놓습니다. */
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
      var strengthLead = (sum.strengths && sum.strengths[0]) ? String(sum.strengths[0]).trim() : '';
      // 강점 값이 이미 문장(~요/~다/~까 또는 문장부호로 끝남)이면 '입니다.'를 붙이지 않아 '~보여요입니다.' 같은 어색한 결합을 막습니다.
      var strengthHtml = '';
      if(strengthLead){
        var isSentence = /[요다까][.!?。]?$|[.!?。]$/.test(strengthLead);
        strengthHtml = isSentence
          ? ' 이 기록에서 드러난 강점: <strong>'+esc(strengthLead)+'</strong>'+(/[.!?。]$/.test(strengthLead)?'':'.')
          : ' 이 기록에서 드러난 강점은 <strong>'+esc(strengthLead)+'</strong>입니다.';
      }
      html += card('STRENGTH · 잘 뛰는 구간','지금까지 '+sum.exps.map(function(e,i){ return mark('exps',i,e); }).join(', ')+' 같은 구간을 달려왔어요.'
        + strengthHtml);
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

  // Use the same user-entered fields for both display and chat, independent of AI output.
  function currentProfileKey(){ return ACTGrowth.profileKeyOf(state); }
  function bindGrowth(actions){
    const key = currentProfileKey();
    const card = document.querySelector('#rBody .growth-card');
    const toggles = document.querySelectorAll('#rBody [data-task-toggle]');
    const input = card.querySelector('input');

    function line(cls, label, text){
      return text ? '<p class="'+cls+'"><b>'+label+'</b>'+esc(text)+'</p>' : '';
    }
    function renderPlan(plan){
      const head = document.querySelector('#rBody .plan-head');
      if(!head) return;
      const steps = plan.steps || [];
      const doneCount = steps.filter(s => s.done).length;
      head.querySelectorAll('.plan-track i').forEach((bar, i) => {
        bar.className = steps[i] && steps[i].done ? 'done' : i === plan.currentIndex ? 'now' : '';
      });
      const cur = steps[plan.currentIndex];

      head.classList.toggle('complete', !!plan.complete);
      head.querySelector('.plan-status').innerHTML = plan.complete
        ? '<b>모든 단계 완료</b> · '+doneCount+' / '+steps.length+'<span class="plan-after">실행 기록에 배운 점을 남기고 튜터와 다음 목표를 정해 보세요.</span>'
        : cur ? '<b>이번 주 '+(plan.currentIndex+1)+'단계</b> · 완료 '+doneCount+' / '+steps.length : '';
      document.querySelectorAll('#rBody [data-plan-step]').forEach((item, i) => {
        const s = steps[i] || {};
        const st = s.done ? 'done' : i === plan.currentIndex ? 'now' : 'next';
        item.dataset.state = st;
        if(st === 'now') item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
        item.querySelector('.plan-dot').textContent = s.done ? '✓' : String(i+1);
        item.querySelector('.plan-week').textContent = st === 'now' ? '진행 중' : st === 'done' ? '완료' : '예정';
        item.querySelector('.plan-detail').innerHTML = st === 'now'
          ? line('plan-action', '이번 주', s.week) + line('plan-crit', '완료 기준', s.criterion) + line('act-why', '근거', s.reason)
          : st === 'done' ? line('plan-follow', '다음 행동', s.followUp)
          : line('plan-action', '', s.week);
      });
    }

    function refresh(log){
      let done = 0;
      toggles.forEach((box, index) => {
        const action = actions[index];
        box.checked = log.tasks.some(t => t.title === action.title && t.type === action.type);
        if(box.checked) done++;
      });
      if(actions.length) renderPlan(ACTPlan.build(sum, actions, log));
      card.querySelector('h3').textContent = '추천 과제 완료 '+done+' / '+actions.length;
      const entries = [
        ...log.tasks.map(t => ({ date:t.doneAt, text:'완료 · '+t.title })),
        ...log.notes.map((n, index) => ({ date:n.date, text:'메모 · '+n.text, index }))
      ];
      entries.sort((a,b) => Date.parse(b.date) - Date.parse(a.date));
      card.querySelector('ul').innerHTML = entries.map(entry =>
        '<li><time>'+fmtDate(new Date(entry.date))+'</time><span>'+esc(entry.text)+'</span>'
        + (entry.index === undefined ? '' : '<button type="button" data-remove-note="'+entry.index+'" aria-label="메모 삭제">삭제</button>')+'</li>'
      ).join('');
    }

    toggles.forEach((box, index) => {
      // 체크박스를 교체하지 않아 키보드 포커스가 유지됩니다.
      box.onchange = () => {
        refresh(ACTGrowth.toggleTask(key, actions[index]));
        if(!box.checked) restartContext();
        box.focus({ preventScroll:true });
      };
    });
    function restartContext(){
      ver++; // Ignore an in-flight reply based on the removed record.
      chat.restartContext();
    }
    card.querySelector('form').onsubmit = function(e){
      e.preventDefault();
      if(!input.value.trim()) return input.focus();
      refresh(ACTGrowth.addNote(key, input.value));
      input.value = '';
      input.focus();
    };
    card.querySelector('ul').onclick = function(e){
      const button = e.target.closest('[data-remove-note]');
      if(button){ refresh(ACTGrowth.removeNote(key, Number(button.dataset.removeNote))); restartContext(); }
    };
    card.querySelector('.growth-clear').onclick = function(){
      if(!window.confirm('현재 프로필의 과제 완료 기록과 실행 메모를 모두 삭제할까요?')) return;
      ACTGrowth.clearProfile(key);
      restartContext();
      refresh(ACTGrowth.getProfileLog(key));
      toast('현재 프로필의 실행 기록을 삭제했어요');
    };
    refresh(ACTGrowth.getProfileLog(key));
  }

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

    var recText = sum.recommendationText || recommendations.join(' ');
    var actions = sum.actions || [];
    // 활동마다 체크박스는 하나만 두고, 단계 상태·주차·완료 기준은 bindGrowth의 refresh가 채웁니다.
    html += '<div class="jcard plan-card"><div class="jk step"><i></i>NEXT · 다음 구간 로드맵</div>'
      + '<h3>한 주에 한 단계씩, 순서대로 달려봐요.</h3>'
      + (actions.length ? (recText ? '<p class="jtext">'+esc(recText)+'</p>' : '')
          + '<div class="plan-head" aria-live="polite"><div class="plan-track" aria-hidden="true">'
          +   actions.map(function(){ return '<i></i>'; }).join('') + '</div><p class="plan-status"></p></div>'
          + '<ol class="act-list plan-list">' + actions.map(function(a, i){
              return '<li class="act-item" data-plan-step="'+i+'"><span class="plan-dot" aria-hidden="true">'+(i+1)+'</span>'
                + '<div class="plan-body"><div class="plan-top"><span class="act-type">'+esc(a.type)+'</span><span class="plan-week"></span>'
                + '<label class="growth-toggle"><input type="checkbox" data-task-toggle aria-label="'+esc(a.title)+' 완료">완료</label></div>'
                + '<b class="act-title">'+esc(a.title)+'</b><div class="plan-detail"></div></div></li>';
            }).join('') + '</ol>'
        : recText.split(/\n+/).filter(Boolean).map(function(p){ return '<p class="jtext">'+esc(p)+'</p>'; }).join(''))
      + '<p class="jnote">* 추천 활동과 단계는 입력한 희망 직무와 기록을 기준으로 정리한 것이에요. 모집 일정과 세부 조건은 각 공식 사이트에서 꼭 확인해주세요.</p>'
      + '</div>';

    html += '<div class="jcard growth-card"><div class="jk step"><i></i>RUNNING LOG · 나의 실행 기록</div>'
      + '<h3 aria-live="polite"></h3>'
      + '<form><input type="text" maxlength="200" aria-label="한 줄 실행 기록" placeholder="오늘 한 일을 한 줄로 남겨보세요" required><button type="submit">추가</button></form>'
      + '<ul aria-live="polite"></ul>'
      + '<p class="jnote">실행 기록은 현재 탭의 세션에 프로필별로 저장됩니다. 언제든 아래 버튼으로 삭제할 수 있어요.<br>상담할 때 최근 완료 과제와 메모를 함께 전송합니다. 완료를 취소하거나 기록을 지우면 이전 대화는 화면에만 남고 다음 상담부터 새로 시작합니다.</p>'
      + '<button class="growth-clear" type="button">실행 기록 삭제</button></div>';
    document.getElementById('rBody').innerHTML = html;
    bindGrowth(actions);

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

  const chat = window.ACTChat.createChatController({
    toast, save, syncChromeHeight, isMenuOpen: () => !menuPanel.inert,
    getVer: () => ver, getSummary: () => sum, getProfileKey: currentProfileKey, getView: () => current
  });
  var PACERS = window.ACTStore.PACERS;
  const pacemaker = window.ACTPacemaker.createPacemakerController({ PACERS, openDialog, closeDialog, toast });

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
    var saved = loadSession(); if(!saved || !saved.state) return;
    Object.keys(state).forEach(function(k){ if(typeof saved.state[k]===typeof state[k]) state[k] = saved.state[k]; });
    if(saved.sum && typeof saved.sum==='object'){ sum = saved.sum; analyzed = true; usedFallback = !!saved.usedFallback;
      // 분리 이전에 저장된 기록은 보고서 항목이 이미 함께 들어 있습니다.
      reported = saved.reported === undefined ? Array.isArray(sum.mapPoints) : !!saved.reported; reportFallback = !!saved.reportFallback; fbNote.classList.toggle('on', usedFallback); }
    chat.restore(saved, analyzed);
    fillForm();
  })();
  go((location.hash || '#start').slice(1), false);
})();
