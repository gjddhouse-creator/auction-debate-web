# 경매 AI 토론방 (웹)

경매 검토 AI 토론방을 브라우저에서 실시간으로 보고, 대표 메시지를 남길 수 있는 **정적 웹 페이지**입니다.
PC 크롬과 모바일 브라우저에서 같은 화면으로 동작합니다.

- 주소: https://gjddhouse-creator.github.io/auction-debate-web/
- 구성: `index.html` 단일 페이지(HTML/CSS/JS, 빌드 없음)

## 동작

1. **입장 번호(PIN) 6자리**를 먼저 입력합니다. 입력값은 페이지 안에서 SHA-256 해시로 바꿔 비교하고,
   통과 여부는 `sessionStorage`에만 남습니다(새로고침 시 유지, 탭을 닫으면 사라짐).
2. 통과하면 토론방 목록(활성 방)과 메시지를 읽어 옵니다.
3. `@supabase/supabase-js` v2(CDN)의 Realtime 구독으로 새 메시지를 즉시 받고, 백업으로 5초 폴링을 함께 돌립니다.
   CDN을 못 불러오면 폴링만으로 계속 동작합니다.
4. 하단 입력창에서 말머리(지시/의견/질문)를 고르고 보내면 RPC `post_debate_message`로 저장됩니다
   (Ctrl/Cmd+Enter 전송).

## 데이터

- Supabase 프로젝트의 `ai_debate_rooms` / `ai_debate_messages` 테이블을 읽습니다.
- 읽기에는 공개(publishable) 키만 쓰고, 쓰기는 서버 쪽 `SECURITY DEFINER` 함수 하나로만 합니다.
  이 리포지토리에는 비밀 키, 개인정보, 대화 내용이 들어 있지 않습니다.

## 배포

- GitHub Pages: `main` 브랜치 `/` (root).
- 수정 후 `git push` 하면 1분 안에 반영됩니다.
