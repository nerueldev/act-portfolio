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
      // 504 같은 플랫폼 오류 페이지는 HTML로 옵니다. 원인은 콘솔에만 남기고 사용자에게는 쉬운 말로 안내합니다.
      if (!(response.headers.get('content-type') || '').includes('application/json')) {
        console.error('[ACT] API가 JSON이 아닌 응답을 반환했습니다. HTTP', response.status);
        throw new Error(response.status === 504 ? '답변이 너무 오래 걸려 중단됐어요. 질문을 조금 짧게 바꿔 다시 시도해주세요.' : '서버가 잠시 응답하지 않아요. 잠시 후 다시 시도해주세요.');
      }
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || '서버 요청에 실패했어요. (HTTP ' + response.status + ')');
      if (typeof data.text !== 'string') throw new Error('서버 응답 형식이 올바르지 않아요.');
      // 상담 응답은 text 외에 suggestions·mentor·sources를 함께 전달하므로 객체 전체를 반환합니다.
      return data;
    } catch (err) {
      if (err.name === 'AbortError') throw new Error('답변이 너무 오래 걸려 중단됐어요. 잠시 후 다시 시도해주세요.');
      if (err instanceof TypeError) throw new Error('인터넷 연결을 확인한 뒤 다시 시도해주세요.');
      throw err;
    } finally { clearTimeout(timer); }
  }
});
