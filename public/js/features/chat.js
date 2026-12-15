(function(){
  'use strict';
  function createChatController(deps){
    const { clean, esc, fmtChat, sourceList } = window.ACTFormat;
    const { toast, save, syncChromeHeight } = deps;
    var chatStarted = false;
    /* ── AI 상담 ── */
    var chat = document.getElementById('chat'), chatTa = document.getElementById('chatTa'),
        chatSend = document.getElementById('chatSend'), chatSuggest = document.getElementById('chatSuggest');
    // 서버에 보내는 대화 기록입니다. raw·sources는 새로고침 뒤 말풍선을 다시 그릴 때만 씁니다.
    var historyStart = 0;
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
      if(chatStarted || !deps.getSummary()) return;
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
      chatStarted = false; historyStart = 0; chatLog = []; lastSuggest = []; mentorState = freshMentor();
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
      if(hide && deps.isMenuOpen()) return;
      if(document.body.classList.contains('hd-hide') === hide) return;
      document.body.classList.add('hd-anim');
      clearTimeout(hdAnimTimer);
      hdAnimTimer = setTimeout(function(){ document.body.classList.remove('hd-anim'); }, 400);
      document.body.classList.toggle('hd-hide', hide);

      syncChromeHeight();
      hdLockUntil = Date.now() + 400;
    }
    chat.addEventListener('scroll', function(){
      var top = chat.scrollTop;
      if(top > 0 && Date.now() < hdLockUntil){ lastChatTop = top; return; }
      if(!mobileQuery.matches || deps.getView() !== 'ai-chat') return;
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
      var v = deps.getVer();
      showSuggestions([]); // 답변이 올 때까지 이전 추천 질문은 숨깁니다.
      bubble(text, true); chatTa.value=''; chatTa.style.height='auto';
      chatFlow.classList.add('started');
      var t = typing();
      try{
        var history = chatLog.slice(Math.max(historyStart, chatLog.length - 6)).map(function(m){ return { role:m.role, text:m.text.slice(0, 3000) }; });
        var body = { userText: text, summary: deps.getSummary(), history: history, persona: persona };
        var currentLog = ACTGrowth.getProfileLog(deps.getProfileKey());
        var growthLog = ACTGrowth.toChatPayload(currentLog);
        if(growthLog.length) body.growthLog = growthLog;
        var res = await ACTApi.request('chat', body);
        t.remove();
        if(v !== deps.getVer()) return;
        bubble(res.text, false, res.sources);
        chatLive.textContent = 'AI 답변: ' + clean(res.text);
        chatLog.push({ role:'user', text:text }, { role:'act', text:clean(res.text), raw:res.text, sources:res.sources || [] });
        updateTutorMeta(res, text);
        save();
      }catch(err){
        console.error('[ACT] 채팅 오류:', err);
        t.remove();
        if(v === deps.getVer()) failBubble(text, err.message);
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

    // Keep the transcript visible, but stop forwarding replies that may quote removed notes.
    function restartContext(){
      historyStart = chatLog.length;
      lastSuggest = [];
      if(chatStarted) showSuggestions(INITIAL_QUESTIONS);
      save();
    }
    function serialize(){
      return { historyStart, chatLog: chatLog, lastSuggest: lastSuggest, mentor: mentorState, persona: persona };
    }
    function restore(saved, analyzed){
      if(analyzed && Array.isArray(saved.chatLog)) chatLog = saved.chatLog;
      historyStart = analyzed && Number.isInteger(saved.historyStart) ? Math.max(0, Math.min(chatLog.length, saved.historyStart)) : 0;
      if(Array.isArray(saved.lastSuggest)) lastSuggest = saved.lastSuggest;
      if(analyzed && saved.mentor) mentorState = Object.assign(freshMentor(), saved.mentor);
      if(saved.persona && personaEl.querySelector('[data-p="'+saved.persona+'"]')){ persona = saved.persona; syncPersona(); }
    }

    return { startChat, resetChat, restartContext, setHeaderHidden, serialize, restore };
  }

  window.ACTChat = { createChatController };
})();
