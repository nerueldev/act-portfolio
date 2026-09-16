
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
  function softenReason(t){
    var out = clean(t).split(/(?<=[.!?])\s+/).filter(function(s){ return !/(자격|충족|탈락|미달|평가 결과|부합)/.test(s); }).join(' ').trim();
    return out || '적어주신 경험과 희망 직무가 같은 흐름 위에 있어, 다음 걸음만 짧게 끊어두면 바로 움직일 수 있어요.';
  }
  function list(v){ if(!Array.isArray(v)) return []; return v.map(String).map(clean).filter(Boolean); }

  async function analyze(){
    var raw = await ACTApi.request('analysis', { userText: userPayload() });
    var c = raw.replace(/```json|```/g,"").trim();
    var s = c.indexOf("{"), e = c.lastIndexOf("}");
    if(s>-1 && e>s) c = c.slice(s, e+1);
    var json = JSON.parse(c);
    if(!json || !json.summary) throw new Error("응답 형식이 올바르지 않습니다.");
    var m = json.summary, fb = localAnalyze().summary;
    m.job = clean(m.job || fb.job); m.grade = clean(m.grade || fb.grade); m.major = clean(m.major || fb.major);
    m.certs   = list(m.certs).length ? list(m.certs) : fb.certs;
    m.exps    = (list(m.exps).length ? list(m.exps) : fb.exps).slice(0,3);
    m.worries = (list(m.worries).length ? list(m.worries) : fb.worries).slice(0,2);
    m.courses = list(m.courses).length ? list(m.courses) : fb.courses;
    // Unanswered fields are not user facts, even if the AI supplies examples.
    ['job','grade','major'].forEach(function(key){
      if(!state[key].trim()) m[key] = '미입력';
    });
    [['cert','certs'],['strength','exps'],['worry','worries']].forEach(function(pair){
      if(!state[pair[0]].trim()) m[pair[1]] = [];
    });
    m.strengthLine = state.strength.trim() ? clean(m.strengthLine || fb.strengthLine) : '미입력';
    m.reason = softenReason(m.reason || fb.reason);
    m.gaps = (Array.isArray(m.gaps) && m.gaps.length) ? m.gaps.slice(0,4).map(function(g){
      return { name: clean(g.name||'역량'), current: num(g.current,45), target: num(g.target,80), fix: clean(g.fix||'보완 액션 설정') };
    }) : fb.gaps;
    m.milestones = (Array.isArray(m.milestones) && m.milestones.length) ? m.milestones.slice(0,4).map(function(x){
      return { title: clean(x.title||'다음 걸음'), goal: clean(x.goal||''), actions: list(x.actions).slice(0,3) };
    }) : fb.milestones;
    var rm = m.roadmap || {};
    m.roadmap = { m1: list(rm.m1).length?list(rm.m1):fb.roadmap.m1,
                  m3: list(rm.m3).length?list(rm.m3):fb.roadmap.m3,
                  m6: list(rm.m6).length?list(rm.m6):fb.roadmap.m6 };
    return { summary:m, isPacemakerEligible: !!json.isPacemakerEligible };
  }
  function num(v,d){ var n = parseInt(v,10); return isNaN(n) ? d : Math.max(0, Math.min(100,n)); }

  /* 로컬 더미 폴백 */
  var DUMMY = {
    job:'HRD 담당자', grade:'3학년', major:'창의인재개발학과',
    certs:['토익 800점','컴퓨터활용능력 1급'],
    exps:['기업 교육기획 공모전에서 팀장으로 요구 분석을 맡았던 일','사회조사분석 수업에서 SPSS로 설문 데이터를 분석한 과제'],
    worries:['지금 무엇부터 준비해야 할지 모르겠다는 점'],
    courses:['HRD 담당자','교육기획','조직문화','교육 콘텐츠 기획'],
    gaps:[
      { name:'교육과정 설계', current:45, target:85, fix:'ADDIE 기반 1개 과정 설계' },
      { name:'데이터 분석', current:55, target:80, fix:'SPSS 실습 리포트 2건 작성' },
      { name:'어학(영어)', current:40, target:75, fix:'OPIc IH 취득' },
      { name:'직무 이해도', current:50, target:85, fix:'채용 공고 10건 역량 매핑' }
    ],
    milestones:[
      { title:'채용 공고 10건 역량 매핑', goal:'HRD 공고 10건에서 반복 역량 상위 5개를 표로 정리한다',
        actions:['주 2회, 공고 5건씩 수집해 스프레드시트에 기록','반복 등장 키워드 상위 5개 추출','내 경험과 매칭되는 항목에 표시'] },
      { title:'대표 경험 STAR 재작성', goal:'대표 경험 1건을 상황·역할·행동·결과 4단락 600자로 완성한다',
        actions:['공모전 경험을 STAR 4칸으로 분해','결과 항목에 정량 수치 1개 이상 삽입','페이스메이커 피드백 1회 반영'] },
      { title:'OPIc IH 이상 취득', goal:'3개월 내 OPIc IH 등급을 취득한다',
        actions:['주 3회 30분 스피킹 훈련 진행','2주마다 모의 응시 1회','시험 응시일 사전 예약'] },
      { title:'교육 과정 설계 산출물 1건', goal:'ADDIE 모델 기반 2시간 분량 교육 과정 기획서를 완성한다',
        actions:['요구 분석 설문 20부 수집','학습목표·차시 구성표 작성','평가 문항 10개 설계'] }
    ],
    roadmap:{
      m1:['HRD 채용 공고 10건 수집 후 요구 역량 상위 5개 표로 정리','대표 경험 1건을 STAR 4단락 600자로 재작성','주 3회 30분 영어 스피킹 훈련 루틴 고정'],
      m3:['OPIc IH 이상 취득 (2주 간격 모의 응시 3회)','ADDIE 기반 교육 과정 기획서 1건 완성','SPSS 설문 분석 리포트 2건 작성'],
      m6:['HRD 직무 인턴십 5곳 이상 지원','포트폴리오 3개 산출물로 재구성 후 PDF 완성','페이스메이커 1:1 상담 2회로 서류 검증']
    }
  };
  function phrases(text, max, fb){
    if(!text) return fb.slice();
    var out = text.split(/[\n,·]|\.\s|그리고/).map(function(s){ return s.replace(/^[\s\-—•]+|[\s.]+$/g,'').trim(); })
      .filter(function(s){ return s.length>=2; }).slice(0,max);
    return out.length ? out : fb.slice();
  }
  function localAnalyze(){
    var s = state.strength||'', w = state.worry||'';
    var c1 = !!state.job.trim() && s.replace(/\s/g,'').length>=40;
    var c2 = /(맡|주도|팀장|리드|기획|설계|분석|해결|운영|정리|조율|개선|제안)/.test(s);
    var c3 = w.replace(/\s/g,'').length>=15 && s.replace(/\s/g,'').length>=70;
    return {
      summary:{
        job: state.job.trim() || '미입력',
        grade: state.grade.trim() || '미입력',
        major: state.major.trim() || '미입력',
        certs: phrases(state.cert.trim(),4,[]),
        exps: phrases(state.strength.trim(),3,[]),
        worries: phrases(state.worry.trim(),2,[]),
        strengthLine: state.strength.trim() ? '맡은 일을 끝까지 끌고 가는 힘' : '미입력',
        reason:'희망 직무와 적어주신 경험이 같은 흐름 위에 있고, 역할을 맡아 무엇을 해결했는지가 문장에 잘 드러나요. 지금 필요한 건 속도가 아니라 구간을 짧게 끊는 일이라, 다음 걸음만 하나씩 밟아도 충분히 나아갑니다.',
        courses: DUMMY.courses.slice(),
        gaps: JSON.parse(JSON.stringify(DUMMY.gaps)),
        milestones: JSON.parse(JSON.stringify(DUMMY.milestones)),
        roadmap: JSON.parse(JSON.stringify(DUMMY.roadmap))
      },
      isPacemakerEligible: c1 && c2 && c3
    };
  }

  /* ═══ STATE / ROUTER ═══ */
  var VIEWS = ['start','consent','input','strength','worry','summary','result','ai-chat','pacemaker'];
  var MOOD = { strength:'strength', worry:'worry' };
  var current='start';
  var state = { agree:false, nick:'', grade:'', major:'', job:'', cert:'', strength:'', worry:'' };
  var sum=null, eligible=false, analyzed=false, analyzing=null, chatStarted=false, usedFallback=false;

  /* pacemaker.nickname : 온보딩에서 사용자가 지정한 호칭을 우선 사용 */
  var PACERS = [
    { nickname:'지원 선배', name:'김지원', role:'PACEMAKER 01', img:'assets/pacer1.png', badge:'페이스메이커 활동 12회',
      job:'기업 HRD 담당자', headline:'교육기획 공모전 3회 · 대기업 HRD 3년 차',
      tags:['교육과정 설계','요구 분석','자기소개서'],
      course:'같은 전공으로 출발해 교육기획 자리로 옮겨간 선배 러너예요. 경험 하나를 어떻게 한 편의 이야기로 풀어냈는지 구간별로 알려드릴 수 있어요.',
      story:'요구 분석을 맡았던 경험이 저와 겹쳐요. 그 경험을 역량 언어로 바꾸는 방법부터 이야기해볼게요.',
      times:['11:00','13:30','15:00','18:30'] },
    { nickname:'현우 코치', name:'박현우', role:'PACEMAKER 02', img:'assets/pacer2.png', badge:'페이스메이커 활동 8회',
      job:'조직문화 · 교육 운영', headline:'설문 데이터 분석 리포트 40건 작성',
      tags:['데이터 분석','SPSS','조직 진단'],
      course:'데이터로 사람을 설명하는 일을 오래 해온 선배 러너예요. 설문 분석 과제를 직무 역량으로 연결하는 구간을 함께 볼 수 있어요.',
      story:'설문 데이터를 다뤄본 기록이 눈에 띄었어요. 그 도구 경험이 어디까지 쓰이는지 알려드릴게요.',
      times:['12:30','14:00','17:00','20:00'] },
    { nickname:'수아 러너', name:'이수아', role:'PACEMAKER 03', img:'assets/pacer3.png', badge:'페이스메이커 활동 5회',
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

  var menuBtn = document.getElementById('menuBtn'), menuPanel = document.getElementById('menuPanel');
  function closeMenu(){ menuPanel.classList.remove('open'); menuBtn.setAttribute('aria-expanded','false'); }

  function go(name, push){
    if(VIEWS.indexOf(name)===-1) name='start';
    var next = document.getElementById('view-'+name); if(!next) return;
    closeEditors(); closeModal(); closeMs(); closeConfirm(); closeMenu();
    document.querySelectorAll('.view.active').forEach(function(v){ v.classList.remove('active'); });
    next.classList.add('active'); current = name;
    document.body.setAttribute('data-mood', MOOD[name] || 'base');
    if(push!==false && location.hash !== '#'+name) history.pushState({view:name},'','#'+name);
    window.scrollTo({ top:0, behavior:'auto' });
    if(name==='summary')   ensureAnalyzed(renderSummary);
    if(name==='result')    ensureAnalyzed(renderResult);
    if(name==='ai-chat')   ensureAnalyzed(startChat);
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
    if(analyzed && sum){ if(after) after(); return; }
    if(analyzing){ analyzing.then(function(){ if(after) after(); }); return; }
    setLoading(true);
    analyzing = analyze().then(function(res){
      sum = res.summary; eligible = !!res.isPacemakerEligible; usedFallback = false;
      analyzed = true; analyzing = null; setLoading(false); fbNote.classList.remove('on'); if(after) after();
    }).catch(function(err){
      console.error('[ACT] Gemini 오류 → 로컬 더미 데이터로 진행:', err);
      setLoading(false); alert("AI 요청 실패: " + (err.message || "알 수 없는 오류") + "\n이후 표시되는 내용은 실제 AI 분석이 아닌 예시 응답입니다.");
      var fb = localAnalyze(); sum = fb.summary; eligible = fb.isPacemakerEligible; usedFallback = true;
      analyzed = true; analyzing = null; fbNote.classList.add('on'); if(after) after();
    });
  }

  /* CONSENT / FORM */
  var chk = document.getElementById('agreeChk'), agreeBox = document.getElementById('agreeBox'), consentNext = document.getElementById('consentNext');
  chk.addEventListener('change', function(){ state.agree = chk.checked; agreeBox.classList.toggle('on', chk.checked); consentNext.disabled = !chk.checked; });
  var fNick = document.getElementById('fNick'), fMajor = document.getElementById('fMajor'), fJob = document.getElementById('fJob'), fCert = document.getElementById('fCert');
  [[fNick,'nick'],[fMajor,'major'],[fJob,'job'],[fCert,'cert']].forEach(function(p){
    p[0].addEventListener('input', function(){
      state[p[1]] = p[0].value; analyzed = false; sum = null;
      p[0].style.height='auto'; p[0].style.height = Math.max(p[0].classList.contains('two')?80:92, p[0].scrollHeight)+'px';
    });
  });
  var gradeGrid = document.getElementById('gradeGrid');
  gradeGrid.addEventListener('click', function(e){
    var b = e.target.closest('.gchip'); if(!b) return;
    var on = b.classList.contains('on');
    gradeGrid.querySelectorAll('.gchip').forEach(function(x){ x.classList.remove('on'); });
    if(!on){ b.classList.add('on'); state.grade = b.textContent.trim(); } else state.grade='';
    analyzed = false; sum = null;
  });
  function checkRequired(){
    if(!state.nick.trim()){ toast('뭐라고 불러드릴지 먼저 알려주세요'); fNick.focus(); return false; }
    if(!state.grade){ toast('학년을 골라주세요'); return false; }
    if(!state.major.trim()){ toast('전공을 적어주세요'); fMajor.focus(); return false; }
    return true;
  }
  [['taStrength','cStrength','strength'],['taWorry','cWorry','worry']].forEach(function(p){
    var ta = document.getElementById(p[0]), c = document.getElementById(p[1]);
    ta.setAttribute('maxlength','800');
    ta.addEventListener('input', function(){ state[p[2]] = ta.value; c.textContent = ta.value.length; analyzed = false; sum = null; });
  });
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
    if(sum.exps.length) html += card('STRENGTH · 잘 뛰는 구간','지금까지 '+sum.exps.map(function(e,i){ return mark('exps',i,e); }).join(', ')+' 같은 구간을 달려왔어요. <strong>'+esc(sum.strengthLine)+'</strong>이 기록에 그대로 남아 있습니다.');
    if(sum.worries.length) html += card('PACE · 페이스가 흔들리는 구간', sum.worries.map(function(w,i){ return mark('worries',i,w,true); }).join(', ')+' 에서 페이스가 흔들리고 있네요. 이 구간부터 함께 코스를 잡아볼게요.');
    sumBody.innerHTML = html;
  }
  function setVal(f,i,v){ if(i===null||i===undefined||i==='') sum[f]=v; else sum[f][parseInt(i,10)]=v; }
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

  /* ═══ 결과 : 러닝맵 + Gap + 로드맵 ═══ */
  var rmapEl = document.getElementById('rmap');

  function buildRunningMap(){
    var ms = sum.milestones;
    var nodes = [{ k:'진단 완료', done:true, type:'start' }]
      .concat(ms.map(function(m,i){ return { k:'STEP '+(i+1), title:m.title, done:false, type:'step', i:i }; }))
      .concat([{ k:'목적지', title:sum.job, done:false, type:'goal' }]);
    var n = nodes.length;
    var runnerIdx = 1; /* 진단 완료 이후, 첫 번째 다음 걸음 지점 */
    var pct = function(i){ return (i/(n-1))*100; };

    var html = '<div class="rm-line"><div class="rm-fill" id="rmFill"></div></div>';
    nodes.forEach(function(nd,i){
      var cls = 'rm-node' + (nd.done?' done':'') + (nd.type==='goal'?' goal':'');
      var inner = nd.done ? '✓' : (nd.type==='goal' ? '★' : String(i));
      html += '<div class="'+cls+'" style="left:'+pct(i)+'%" data-t="'+nd.type+'" data-i="'+(nd.i===undefined?'':nd.i)+'" role="button" tabindex="0">'
            + '<span class="rm-dot">'+inner+'</span>'
            + '<span class="rm-lb">'+esc(nd.k)+'</span></div>';
    });
    html += '<div class="rm-runner" style="left:'+pct(runnerIdx)+'%">'
          + '<span class="rr-ring"></span>'
          + '<span class="rr-body"><svg viewBox="0 0 32 32"><g transform="translate(16,15.5) scale(.95)" stroke="#2E6BFF" fill="#2E6BFF"><use href="#runnerGlyph"/></g></svg></span>'
          + '</div>';
    html += '<div class="rm-bubble" style="left:'+pct(runnerIdx)+'%"><b>NEXT STEP</b>다음 목표: '+esc(ms[0].title)+'</div>';

    rmapEl.innerHTML = html;
    setTimeout(function(){
      var f = document.getElementById('rmFill'); if(f) f.style.width = pct(runnerIdx)+'%';
    }, 120);
  }

  rmapEl.addEventListener('click', function(e){
    var nd = e.target.closest('.rm-node'); if(!nd) return;
    openMs(nd.getAttribute('data-t'), nd.getAttribute('data-i'));
  });
  rmapEl.addEventListener('keydown', function(e){
    if(e.key!=='Enter' && e.key!==' ') return;
    var nd = e.target.closest('.rm-node'); if(!nd) return; e.preventDefault();
    openMs(nd.getAttribute('data-t'), nd.getAttribute('data-i'));
  });

  var msModal = document.getElementById('msModal'), msCard = document.getElementById('msCard');
  function openMs(type, i){
    var k='MILESTONE', name='', goal='', actions=[];
    if(type==='start'){
      k='COMPLETED · 완료'; name='진단 완료';
      goal='적어주신 경험과 강점을 바탕으로 현재 위치를 확정했어요.';
      actions=['요약 화면에서 내용 확인 및 수정 완료','다음 걸음 '+sum.milestones.length+'개 확정'];
    } else if(type==='goal'){
      k='DESTINATION · 목적지'; name=sum.job;
      goal='다음 걸음 '+sum.milestones.length+'개를 모두 통과하면 도착하는 지점이에요.';
      actions=sum.roadmap.m6.slice();
    } else {
      var m = sum.milestones[parseInt(i,10)];
      k='NEXT STEP 0'+(parseInt(i,10)+1); name=m.title; goal=m.goal; actions=m.actions;
    }
    document.getElementById('msK').textContent = k;
    document.getElementById('msName').textContent = name;
    document.getElementById('msGoal').textContent = goal;
    document.getElementById('msActions').innerHTML = actions.map(function(a){ return '<li>'+esc(a)+'</li>'; }).join('');
    msModal.classList.add('open'); document.body.style.overflow='hidden';
  }
  function closeMs(){ msModal.classList.remove('open'); document.body.style.overflow=''; }
  document.getElementById('msClose').addEventListener('click', closeMs);
  msModal.addEventListener('click', function(e){ if(!msCard.contains(e.target)) closeMs(); });

  function renderResult(){
    if(!sum) return;
    var nick = state.nick.trim() || '러너';
    document.getElementById('recTitle').innerHTML = esc(nick)+' 님의 러닝 기록이<br />완성됐어요.';
    document.getElementById('recLead').textContent = '적어주신 기록을 바탕으로 현재 위치와 '+sum.job+'까지 남은 다음 걸음을 단계별로 정리했어요.';
    document.getElementById('recMeta').innerHTML =
        '<span>잘 뛰는 구간 <b>'+sum.exps.length+'</b>개</span>'
      + '<span>다음 걸음 <b>'+sum.milestones.length+'</b>개</span>'
      + '<span>보완 역량 <b>'+sum.gaps.length+'</b>개</span>';

    buildRunningMap();

    var html = '';
    /* 현재 위치 */
    html += '<div class="jcard"><div class="jk now"><i></i>NOW · 현재 위치</div>'
          + '<h3>'+esc(sum.strengthLine)+'</h3>'
          + '<ul class="jlist">'+sum.exps.map(function(e){ return '<li>'+esc(e)+'</li>'; }).join('')+'</ul>'
          + '<p>'+esc(sum.reason)+'</p></div>';

    /* 1) 역량 Gap */
    html += '<div class="jcard"><div class="jk step"><i></i>GAP · 직무 역량 차이</div>'
          + '<h3>'+esc(sum.job)+' 요구치와 지금의 거리</h3><div class="gap">'
          + sum.gaps.map(function(g,i){
              return '<div class="gap-row">'
                + '<div class="gap-top"><span class="gap-n">'+esc(g.name)+'</span>'
                + '<span class="gap-v">현재 <b>'+g.current+'</b> / 목표 '+g.target+'</span></div>'
                + '<div class="gap-bar"><span class="gap-cur" data-v="'+g.current+'"></span>'
                + '<span class="gap-tgt" style="left:calc('+g.target+'% - 1.5px)"></span></div>'
                + '<button class="gap-fix" data-pacer="'+(i % PACERS.length)+'">'+esc(g.fix)+' · 페이스메이커 연결 →</button>'
                + '</div>';
            }).join('')
          + '</div></div>';

    /* 2·3) SMART 3단계 로드맵 */
    html += '<div class="jcard"><div class="jk step"><i></i>ROADMAP · 3단계 실행 계획</div>'
          + '<h3>측정 가능한 행동으로 끊어둔 6개월</h3>'
          + rmStep('s1','1단계 · 1개월 내 (단기)', sum.roadmap.m1)
          + rmStep('s2','2단계 · 3개월 내 (중기)', sum.roadmap.m3)
          + rmStep('s3','3단계 · 6개월 내 (실전)', sum.roadmap.m6)
          + '</div>';

    /* 페이스 구간 */
    if(sum.worries.length){
      html += '<div class="jcard"><div class="jk"><i style="background:var(--violet)"></i>PACE · 페이스가 흔들리는 구간</div>'
            + '<ul class="jlist">'+sum.worries.map(function(w){ return '<li>'+esc(w)+'</li>'; }).join('')+'</ul>'
            + '<p>한 번에 전 구간을 볼 필요는 없어요. <strong>1단계 3가지</strong>만 이번 달에 끝내면 페이스가 다시 잡힙니다.</p></div>';
    }

    /* 목적지 */
    html += '<div class="goalcard"><div class="gk">DESTINATION · 목적지</div>'
          + '<div class="goalchip">'+esc(sum.job)+'</div>'
          + '<p>지금 기록이라면 아래 코스도 같은 트랙 위에 있어요.</p>'
          + '<div class="tagrow">'+sum.courses.map(function(c){ return '<span class="tag">'+esc(c)+'</span>'; }).join('')+'</div></div>';

    document.getElementById('rBody').innerHTML = html;
    setTimeout(function(){
      document.querySelectorAll('.gap-cur').forEach(function(b){ b.style.width = b.getAttribute('data-v')+'%'; });
    }, 200);

    document.getElementById('srcNote').innerHTML =
      '이 기록은 <b>회원님이 직접 적어주신 내용</b>만을 근거로 작성했어요 — ① 잘 뛰는 구간의 경험과 강점, ② 페이스가 흔들리는 구간의 고민, '
      + '③ 워밍업의 전공·학년·희망 직무·어학과 자격 사항. 요약 화면에서 고치신 내용도 그대로 반영되어 있습니다.'
      + (usedFallback ? ' (이번 결과는 통신 오류로 자체 정리 로직을 사용했어요.)' : '');
  }
  function rmStep(cls, title, items){
    return '<div class="rmstep"><div class="rm-h"><span class="rm-badge '+cls+'">'+(cls==='s1'?'1 MONTH':cls==='s2'?'3 MONTHS':'6 MONTHS')+'</span><b>'+esc(title)+'</b></div>'
         + '<ul class="rm-ul">'+items.map(function(x){ return '<li>'+esc(x)+'</li>'; }).join('')+'</ul></div>';
  }
  document.getElementById('rBody').addEventListener('click', function(e){
    var b = e.target.closest('.gap-fix'); if(!b) return;
    go('pacemaker');
    setTimeout(function(){ openModal(parseInt(b.getAttribute('data-pacer'),10)); }, 420);
  });

  /* ── AI 상담 ── */
  var chat = document.getElementById('chat'), chatTa = document.getElementById('chatTa'),
      chatSend = document.getElementById('chatSend'), chatSuggest = document.getElementById('chatSuggest');
  var chatLog = [];
  function bubble(text, me){
    var el = document.createElement('div');
    el.className = 'msg' + (me?' me':'');
    el.innerHTML = (me ? '' : '<span class="msg-av"><img src="assets/logo.jpg" alt="" /></span>')
      + '<div class="bub">'+fmtChat(text)+'</div>';
    chat.appendChild(el); el.scrollIntoView({ behavior:'smooth', block:'end' }); return el;
  }
  function fmtChat(text){
    var lines = String(text).replace(/\*\*/g,'').replace(/`/g,'').split(/\n+/).map(function(l){ return l.trim(); }).filter(Boolean);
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
  function typing(){
    var el = document.createElement('div'); el.className='msg';
    el.innerHTML = '<span class="msg-av"><img src="assets/logo.jpg" alt="" /></span><div class="bub"><span class="typing"><i></i><i></i><i></i></span></div>';
    chat.appendChild(el); el.scrollIntoView({ behavior:'smooth', block:'end' }); return el;
  }
  function startChat(){
    if(chatStarted || !sum) return;
    chatStarted = true;
    bubble('진단 결과가 정리됐습니다. 궁금한 점을 물어보세요.');
    setTimeout(function(){
      bubble('가장 먼저 실행할 항목은 "'+sum.milestones[0].title+'"입니다.\n- 달성 기준: '+sum.milestones[0].goal+'\n- 첫 액션: '+sum.milestones[0].actions[0]);
    }, 700);
    chatSuggest.innerHTML = ['첫 번째 다음 걸음부터 알려주세요','제 경험을 어떻게 풀어야 할까요?','이번 달에 뭘 채우면 좋을까요?']
      .map(function(s){ return '<button class="chip">'+s+'</button>'; }).join('');
  }
  chatSuggest.addEventListener('click', function(e){ var c = e.target.closest('.chip'); if(!c) return; send(c.textContent.trim()); });
  chatTa.addEventListener('input', function(){ chatTa.style.height='auto'; chatTa.style.height = Math.min(120, chatTa.scrollHeight)+'px'; });
  chatTa.addEventListener('keydown', function(e){ if(e.key==='Enter' && !e.shiftKey){ e.preventDefault(); send(chatTa.value); } });
  chatSend.addEventListener('click', function(){ send(chatTa.value); });

  async function send(text){
    text = (text||'').trim(); if(!text) return;
    bubble(text, true); chatTa.value=''; chatTa.style.height='auto';
    var t = typing();
    try{
      var reply = await ACTApi.request('chat', { userText: text, summary: sum, history: chatLog.slice(-6) });
      t.remove(); bubble(reply);
      chatLog.push({role:'user',text:text}); chatLog.push({role:'act',text:clean(reply)});
    }catch(err){
      console.error('[ACT] 채팅 오류 → 로컬 응답으로 대체:', err);
      t.remove(); alert("AI 요청 실패: " + (err.message || "알 수 없는 오류") + "\n이후 표시되는 내용은 실제 AI 분석이 아닌 예시 응답입니다.");
      var fb = localReply(text); bubble(fb);
      chatLog.push({role:'user',text:text}); chatLog.push({role:'act',text:fb});
    }
  }
  function localReply(t){
    if(/경험|공모전|과제|풀어/.test(t))
      return '경험은 "무엇을 했다"가 아니라 "어떤 문제를 어떻게 해결했다"로 써야 직무 역량으로 읽힙니다. '
           + (sum.exps[0]||'대표 경험')+'을 STAR 구조로 재작성하는 것이 가장 빠릅니다.\n'
           + '- 상황·역할·행동·결과 4단락으로 분해해 600자로 작성\n'
           + '- 결과 칸에 정량 수치 1개 이상 포함 (인원, 기간, 만족도 등)\n'
           + '- 행동 칸은 본인이 직접 결정한 내용만 3줄로 정리';
    if(/달|채우|부족|준비/.test(t))
      return '이번 달은 1단계 3가지만 처리하면 충분합니다. 우선순위는 '+sum.roadmap.m1[0]+'입니다.\n'
           + '- '+sum.roadmap.m1[0]+'\n'
           + (sum.roadmap.m1[1] ? '- '+sum.roadmap.m1[1]+'\n' : '')
           + '- 이번 주 목표: 채용 공고 5건 수집 후 요구 역량 키워드 표기';
    return '현재 방향은 유효합니다. 먼저 "'+sum.milestones[0].title+'"부터 처리하세요.\n'
         + '- 달성 기준: '+sum.milestones[0].goal+'\n'
         + sum.milestones[0].actions.slice(0,3).map(function(a){ return '- '+a; }).join('\n');
  }

  /* ── 페이스메이커 카드 ── */
  var prow = document.getElementById('prow');
  function renderPacemaker(){
    prow.innerHTML = PACERS.map(function(p,i){
      return '<div class="pcard" data-i="'+i+'" tabindex="0" role="button" aria-label="페이스메이커 상세 보기">'
        + '<img class="pfig" src="'+p.img+'" alt="" />'
        + '<span class="pind"><i></i>'+esc(p.badge)+'</span>'
        + '<div class="player">'
        +   '<div class="pl-n">'+esc(pacerLabel(p))+'</div>'
        +   '<div class="pl-r">'+esc(p.headline)+'</div>'
        +   '<div class="pl-tags">'+p.tags.map(function(t){ return '<span>'+esc(t)+'</span>'; }).join('')+'</div>'
        +   '<button class="pl-btn" data-book="'+i+'">1:1 예약하기</button>'
        + '</div></div>';
    }).join('');
    var optin = document.getElementById('optin');
    if(eligible){
      optin.classList.add('show');
      document.getElementById('optinWhy').textContent =
        '지금까지의 기록이라면, '+(state.nick.trim()||'러너')+' 님의 이야기가 다음 러너의 코스를 훨씬 짧게 만들어줄 수 있어요.';
    } else optin.classList.remove('show');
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
    modal.classList.add('open'); document.body.style.overflow='hidden';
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

  function closeModal(){ modal.classList.remove('open'); document.body.style.overflow=''; }
  document.getElementById('modalClose').addEventListener('click', closeModal);
  modal.addEventListener('click', function(e){ if(!modalCard.contains(e.target)) closeModal(); });

  var bkConfirm = document.getElementById('bkConfirm');
  document.getElementById('bookBtn').addEventListener('click', function(){
    if(!pickedDate){ toast('예약할 날짜를 먼저 선택해주세요'); return; }
    if(!pickedTime){ toast('예약할 시간을 선택해주세요'); return; }
    document.getElementById('bkcName').textContent = pacerLabel(curPacer) + ' 페이스메이커 · 1:1 화상 상담';
    document.getElementById('bkcTime').textContent = fmtFull(pickedDate)+' '+pickedTime+' ~ '+plusHour(pickedTime)+' (60분 진행)';
    bkConfirm.classList.add('open');
  });
  function closeConfirm(){ bkConfirm.classList.remove('open'); }
  document.getElementById('bkcNo').addEventListener('click', closeConfirm);
  document.getElementById('bkcOk').addEventListener('click', function(){
    var txt = fmtFull(pickedDate)+' '+pickedTime+' ~ '+plusHour(pickedTime);
    closeConfirm(); closeModal();
    toast(pacerLabel(curPacer)+' · '+txt+' 예약이 확정됐어요');
  });
  bkConfirm.addEventListener('click', function(e){ if(e.target===bkConfirm) closeConfirm(); });

  document.getElementById('optinBtn').addEventListener('click', function(){
    this.textContent = '활동 신청이 접수됐어요'; this.disabled = true; this.style.opacity = '.75';
    toast('페이스메이커 활동 신청이 접수됐어요');
  });

  /* REVEAL */
  var io = new IntersectionObserver(function(en){
    en.forEach(function(x){ if(x.isIntersecting){ x.target.classList.add('in'); io.unobserve(x.target); } });
  }, { threshold:.2, rootMargin:'0px 0px -8% 0px' });
  document.querySelectorAll('.loop-card').forEach(function(el,i){ el.style.transitionDelay = (i*90)+'ms'; io.observe(el); });

  go((location.hash || '#start').slice(1), false);
})();
