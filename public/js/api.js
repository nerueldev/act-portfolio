window.ACTApi = Object.freeze({
  async request(kind, payload) {
    if (!/^https?:$/.test(location.protocol)) throw new Error('index.html을 직접 열지 말고 npm start 후 http://127.0.0.1:3000으로 접속하세요.');
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 150000);
    try {
      const response = await fetch('/api/' + kind, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload), signal: controller.signal
      });
      if (!(response.headers.get('content-type') || '').includes('application/json')) throw new Error('API가 JSON을 반환하지 않았습니다. Vercel의 Root Directory, Express 진입점 및 /api/health 응답을 확인하세요.');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '서버 요청 실패 (HTTP ' + response.status + ')');
      if (typeof data.text !== 'string') throw new Error('서버 응답 형식이 올바르지 않습니다.');
      // 상담 응답은 text 외에 suggestions·mentor를 함께 전달하므로 객체 전체를 반환합니다.
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('서버 응답 시간을 초과했습니다. 잠시 후 다시 시도하세요.');
      if (err instanceof TypeError) throw new Error('ACT 서버에 연결하지 못했습니다. 배포 상태와 접속 주소를 확인하세요.');
      throw err;
    } finally { clearTimeout(timer); }
  }
});
