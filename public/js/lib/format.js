(function(){
  'use strict';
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

  function phrases(text, max, fb){
    if(!text) return fb.slice();
    var out = text.split(/[\n,·]|\.\s|그리고/).map(function(s){ return s.replace(/^[\s\-—•]+|[\s.]+$/g,'').trim(); })
      .filter(function(s){ return s.length>=2; }).slice(0,max)
      // 줄바꿈 없이 길게 쓴 글이 통째로 한 항목이 되면 요약이 상담 요청 한도(12000자)를 넘으므로 항목마다 자릅니다.
      .map(function(s){ return s.length > 120 ? s.slice(0,120).trim() + '…' : s; });
    return out.length ? out : fb.slice();
  }

  function esc(s){ return String(s).replace(/[&<>"]/g, function(m){ return ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'})[m]; }); }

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

  const Format = {
    clean, list, isNone, ACTION_TYPES, actionList, parseJson, phrases, esc,
    hostOf, stripLinks, fmtChat, sourceList, DOW, fmtDate, fmtFull, plusHour, nextDates
  };
  if(typeof window !== 'undefined') window.ACTFormat = Format;
  if(typeof module !== 'undefined' && module.exports) module.exports = Format;
})();
