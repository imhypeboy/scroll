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

**테스트 프로젝트에서 먼저 적용하고, 폐기 전용 카카오 계정만 실제 탈퇴 테스트에 사용한다.** 운영 설정 확인과 함수 등록은 계정을 삭제하지 않는다.

1. 해당 Supabase 프로젝트가 한국사 한컷 전용인지 확인한다. `study-sync.sql`이 적용돼 `study_records`와 `operation_logs`가 `auth.users`에 삭제 연쇄 외래 키를 갖는지, 추가 연동·스토리지 소유권이 삭제에 영향을 주지 않는지 확인한다.
2. Supabase Edge Function `hancut-withdraw`에 같은 환경의 카카오 개발자 앱 숫자 ID를 `KAKAO_APP_ID`로 설정한다. 관리자 키나 추가 카카오 비밀값은 필요 없다. 테스트 환경은 그 환경의 카카오 앱 번호를 쓰고, `HANCUT_WITHDRAW_ORIGINS`에 쉼표로 구분한 정확한 HTTPS 주소(로컬은 해당 HTTP 주소)를 등록한다. 기본 허용 주소는 현재 Vercel 운영 주소다. 프런트엔드나 채팅에 관리자 키·토큰을 넣지 않는다.
3. 이 브랜치에서 `supabase functions deploy hancut-withdraw --project-ref <확인한 프로젝트 참조>`로 함수를 배포한다. 기본 JWT 검증을 그대로 두고, 함수도 Supabase Auth에서 사용자와 세션을 확인한다. 이후 해당 프로젝트 SQL Editor에서 [withdraw.sql](../supabase/withdraw.sql)을 실행한다. 이 마이그레이션은 이전 버전의 직접 탈퇴 RPC가 있다면 클라이언트 실행 권한을 제거한다. 새 프런트엔드를 같은 프로젝트·테스트 주소로 배포한다.
4. 폐기용 테스트 사용자로 실제 카카오 로그인, 취소, 정확한 확인 문구, 만료 후 재로그인, 정상 탈퇴 후 카카오 연결 해제·서버 및 해당 브라우저 기록 삭제·다른 사용자 및 비회원 기록 보존을 각각 확인한다. **테스트 통과 후** 운영에 1~3의 순서를 반복한다. 운영 실제 사용자로는 삭제 테스트를 하지 않는다. 운영 배포 후에는 로그인과 계정 관리 준비 상태까지만 읽기 검증한다.
5. 운영에서 기능을 즉시 비활성화하려면 Edge Function의 `KAKAO_APP_ID` 설정을 제거하거나 `revoke execute on function public.hancut_withdraw_admin(text,uuid,uuid,uuid,text) from service_role;`로 함수 권한을 차단한다. 이전의 직접 탈퇴 RPC는 다시 열지 않는다. 삭제·연결 해제는 배포 되돌리기로 복구되지 않는다.

### 동작과 실패 처리

- 로그인 후 10분은 Supabase 서버 세션 생성 시각 기준이며, 카카오 비밀번호 재입력을 보장하지 않는다. 최종 확인 요청에서만 방금 로그인할 때 받은 카카오 액세스 토큰을 해당 프로젝트의 함수에 전송한다. 카카오 앱 번호와 회원번호가 서버의 카카오 제공자 기록과 모두 일치할 때만 연결을 해제한다. 토큰은 별도로 저장하거나 로그로 남기지 않고, 사용자가 전송한 계정 ID로 삭제하지 않는다.
- 카카오 연결 해제의 확인 응답을 받은 뒤 서버 내부에 성공 상태를 저장하고 DB에서 해당 계정·기록을 지운다. 카카오와 PostgreSQL 사이에 단일 트랜잭션은 없으므로, DB 정리에 실패하면 같은 세션에서 최종 확인을 다시 눌러 정리만 재시도할 수 있다. 카카오 결과를 확인하지 못했다면 계정을 지우지 않고, 잠시 후 필요한 경우 카카오로 다시 로그인한 뒤 재시도한다. 새 세션에서는 카카오 연결이 다시 생길 수 있어 연결 해제를 다시 확인한다. 양쪽 처리가 확인될 때만 완료를 표시한다.
- 카카오 계정 자체, 비회원 기록, 다른 브라우저의 오프라인 캐시, 익명 집계, 서비스 제공자의 별도 보관 로그는 삭제 대상이 아니다.
