(function(){
  'use strict';
  function createPacemakerController(deps){
    const { esc, DOW, fmtDate, fmtFull, plusHour, nextDates } = window.ACTFormat;
    const { pacerLabel } = window.ACTStore;
    const { PACERS, openDialog, closeDialog, toast } = deps;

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

    return { renderPacemaker, openModal, closeModal, closeConfirm };
  }

  window.ACTPacemaker = { createPacemakerController };
})();
