# 카카오 회원가입 · 로그인

주소: `/#me/signup`, `/#me/login`. 내 기록에서 모달로 열며 배경은 블러 처리한다. 같은 카카오 OAuth를 사용하며 첫 인증 때 Supabase가 계정을 만든다. 개념 카드·퀴즈 기록·보상 배경은 브라우저 저장소에서 Supabase 사용자 ID별로 분리하고 로그인 중 서버에 동기화한다. 로그아웃하면 기존 비회원 기록으로 전환하고 계정 기록을 삭제하지 않는다. 기존 공용 기록의 소유자는 판별할 수 없어 비회원 영역에 보존하며 자동으로 계정에 복사하지 않는다. 서버의 RLS는 본인 기록만 허용한다. 자세한 내용은 [기록 동기화](study-sync.md)를 참고한다.

## 서비스 설정

1. Kakao Developers 앱에서 카카오 로그인을 켠다. Redirect URI는 `https://djvfgsjlvnycdzgfdqzc.supabase.co/auth/v1/callback`이다.
2. 닉네임(`profile_nickname`)을 선택 동의로 설정한다. 이메일·전화번호는 요청하지 않는다.
3. Supabase Authentication → Sign In / Providers → Kakao에서 REST API Key와 활성화된 Client Secret Code를 등록하고 Kakao를 켠다. **Allow users without an email**도 켠다.
4. Supabase Authentication → URL Configuration에서 Site URL은 `https://scroll-seven-lovat.vercel.app`, 허용 Redirect URL은 `https://scroll-seven-lovat.vercel.app/`로 등록한다. 로컬 개발은 `http://127.0.0.1:5173/`를 별도로 허용한다. 운영에 미리보기 전체 와일드카드는 등록하지 않는다.
5. Vercel 환경 변수의 `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`에 동일 프로젝트의 URL·공개 키를 넣고 `VITE_KAKAO_AUTH_ENABLED=true`로 설정 후 다시 빌드한다. Secret/service_role 키, 카카오 Client Secret을 프런트엔드 환경 변수에 넣지 않는다.

설정이 끝나기 전에는 `VITE_KAKAO_AUTH_ENABLED`를 비워 두거나 false로 유지한다. 버튼을 누르면 준비 중 안내를 표시하고, 게스트 학습은 계속 사용할 수 있다.

## 인증 흐름

공식 Supabase Auth SDK의 PKCE 방식을 쓴다. 카카오 → Supabase callback → 사이트 루트 `#me/login`으로 돌아오며 SDK가 인증 코드를 교환한다. 세션 복원이 끝나면 URL에서 인증 쿼리를 제거하고 내 기록으로 이동한다. 취소·실패 시 재시도 안내를 표시한다. 로그아웃은 현재 브라우저 세션만 종료하며 학습 기록은 지우지 않는다.

Supabase의 Kakao 기본 권한에는 이메일·프로필 사진이 포함된다. `scopes` 옵션은 여기에 추가할 뿐 대체하지 않으므로 `queryParams: { scope: 'profile_nickname' }`을 사용한다. 실제 브라우저에서 KOE205 오류를 재현한 뒤 닉네임만 요청하는 정상 동의 화면으로 바뀐 것을 확인했다.

2026-12-09 한국 시간 기준 Supabase Users에서 Kakao 제공자로 생성된 계정을 확인했다. 해당 사용자의 Logs에서 00:46:22 `login: request completed` (`POST /token`, 200), 00:46:53 `logout: request completed` (`POST /logout`, 204)를 확인했다. 회원 행이 남아 있는 것은 정상이며 로그아웃과 회원 탈퇴는 구분한다. 로그아웃은 해당 브라우저의 Supabase 세션을 종료하며 카카오톡 앱 자체를 로그아웃시키지 않는다.

## 운영 확인

- 모바일 Chrome/Safari에서 가입, 재로그인, 취소, 새로고침 후 세션 복원, 로그아웃을 확인한다.
- 카카오 계정이 없어도 홈·릴스·퀴즈는 사용할 수 있어야 한다.
- 실제 카카오 인증은 개발자 설정과 계정 소유자의 로그인 완료가 필요하다. 단위 테스트 통과만으로 운영 인증 성공으로 간주하지 않는다.

참고: [Supabase Kakao 안내](https://supabase.com/docs/guides/auth/social-sign-in/auth-kakao), [카카오 로그인 디자인 가이드](https://developers.kakao.com/docs/ko/kakaologin/design-guide).
