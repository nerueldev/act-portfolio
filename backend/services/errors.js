'use strict';
// 서비스 계층 공통 오류. code는 로그·클라이언트 분기용, status는 HTTP 응답 코드입니다.
// message는 사용자에게 그대로 보여도 되는 문장만 넣습니다. (게이트웨이 원문 오류는 로그에만 남깁니다)
function failure(code, message, status = 502) {
  return Object.assign(new Error(message), { code, status });
}

module.exports = { failure };
