# 카카오 회원가입 · 로그인

주소: `/#me/signup`, `/#me/login`. 이전 주소와 인증 콜백에서만 로그인 시트를 표시한다. 내 기록에서는 카카오로 계속하기로 바로 인증한다. 같은 카카오 OAuth를 사용하며 첫 인증 때 Supabase가 계정을 만든다. 개념 카드·퀴즈 기록·보상 배경은 브라우저 저장소에서 Supabase 사용자 ID별로 분리하고 로그인 중 서버에 동기화한다. 로그아웃하면 기존 비회원 기록으로 전환하고 계정 기록을 삭제하지 않는다. 기존 공용 기록의 소유자는 판별할 수 없어 비회원 영역에 보존하며 자동으로 계정에 복사하지 않는다. 서버의 RLS는 본인 기록만 허용한다. 자세한 내용은 [기록 동기화](study-sync.md)를 참고한다.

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


## 회원탈퇴 활성화

1. 프로젝트의 `study-sync.sql`이 적용됐는지 확인한다. `study_records`와 `operation_logs`는 모두 `auth.users`에 삭제 연쇄 외래 키가 있어야 한다. 동일 프로젝트를 쓰는 별도 서비스가 없는지 확인한다.
2. Supabase SQL Editor에서 [withdraw.sql](../supabase/withdraw.sql)을 실행한다. 함수 등록만 하며 설치 시 사용자를 삭제하지 않는다. 웹 앱은 계정 관리를 열 때 읽기 전용 상태 확인을 한다. 함수가 없을 때는 삭제 버튼을 제공하지 않는다.
3. 테스트 전용 카카오 사용자로 가입해 별도 기기 동기화를 확인한다. 계정 관리에서 취소, 로그인 10분 경과 시 재로그인 안내, 정확한 확인 문구와 최종 버튼을 확인한다. 삭제 테스트는 폐기용 계정에서만 진행한다.
4. 계정 삭제 후 해당 사용자의 인증 정보, 학습 기록과 운영 로그가 제거되고 다른 회원 및 비회원 기록은 유지되는지 확인한다.

클라이언트에 관리자 키를 두지 않는다. 호출자의 JWT와 서버 세션으로 본인을 판별한다. 로그인 직후 10분은 세션 생성 시각을 기준으로 하며 카카오 비밀번호 재입력을 보장하지 않는다. 카카오 계정 자체와 카카오 앱 연결은 별도다. 다른 브라우저에 남은 오프라인 캐시, 익명 집계, 서비스 제공자의 별도 보관 로그는 이 함수의 대상이 아니다.

기능 비활성화는 `revoke execute on function public.hancut_membership(text,text) from authenticated;`로 처리한다. 이미 삭제한 계정은 이 조치로 복구되지 않는다.
