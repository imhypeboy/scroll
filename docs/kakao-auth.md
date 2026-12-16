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

별도 테스트 프로젝트를 우선 사용한다. 없다면 운영에서 **별도로 가입한 폐기 전용 카카오 계정 1개에 한해** 시험하며, 평소 쓰는 계정을 파괴 테스트에 사용하지 않는다.

### 비활성 설치

1. 대상 프로젝트가 한국사 한컷 전용이고 `study_records`와 `operation_logs`가 `auth.users`에 삭제 연쇄 외래 키를 갖는지, 다른 연동·스토리지 소유권이 삭제에 영향을 주지 않는지 확인한다.
2. [withdraw.sql](../supabase/withdraw.sql)을 해당 프로젝트 SQL Editor에서 적용한다. 계정을 삭제하지 않는다. 직통 탈퇴 RPC가 남아 있다면 실행 권한을 닫고, 새 RPC도 `service_role`에 실행 권한을 주지 않는다.
3. Edge Function `hancut-withdraw`을 배포한다. 예: `supabase functions deploy hancut-withdraw --project-ref <확인한 프로젝트 참조>`. 기본 JWT 검증을 유지한다. `HANCUT_WITHDRAW_MODE`가 없거나 `disabled`이면 비활성이며, 잘못된 값도 허용하지 않는다. 앱의 숫자 ID(`KAKAO_APP_ID`)만 설정해도 활성화되지 않는다. Kakao Admin key는 사용하지 않는다.

### 계정 한 개만 테스트

1. 최신 프런트엔드의 정확한 프리뷰 주소를 확인한다. `HANCUT_WITHDRAW_ORIGINS`는 슬래시 없는 그 주소의 origin 한 개로 제한한다. Supabase Auth → URL Configuration → Redirect URLs에는 그 주소의 루트(`https://<프리뷰 호스트>/`)를 개별 추가한다. 운영 Site URL과 카카오의 기존 Supabase 콜백 URI는 바꾸지 않고, 와일드카드·프리뷰 전체 공개는 피한다.
2. 폐기 계정으로 직접 카카오 로그인을 완료한 뒤, 대시보드에서 확인한 그 계정의 **Supabase UUID**만 함수의 `HANCUT_WITHDRAW_TEST_USER_ID`에 설정한다. 같은 환경의 Kakao 개발자 앱 숫자 ID를 `KAKAO_APP_ID`에 넣고, `HANCUT_WITHDRAW_MODE=test`로 설정한다. 실제 계정 식별자와 비밀값을 저장소나 채팅에 남기지 않는다.
3. SQL Editor에서도 **같은 UUID 한 개만** 허용하고 함수에 서버 권한을 부여한다. 다음 단계는 권한 변경이며 실행 자체가 회원을 삭제하지 않는다. 정확한 폐기 계정 UUID를 확인하기 전에는 실행하지 않는다.

```sql
begin;
insert into hancut_private.withdrawal_release (singleton, mode, test_user_id)
values (true, 'test', '<확인된 폐기 계정 Supabase UUID>'::uuid)
on conflict (singleton) do update set mode = excluded.mode, test_user_id = excluded.test_user_id;
grant execute on function public.hancut_withdraw_admin(text,uuid,uuid,uuid,text) to service_role;
commit;
```

4. 시험하는 계정에서만 탈퇴 버튼이 보이는지, 취소·오입력 때 유지되는지, 세션 만료 때 재로그인이 필요한지, 성공 시 카카오 연결과 서버·브라우저 기록이 제거되고 다른 계정 및 비회원 기록이 유지되는지 확인한다. 성공하면 폐기 계정의 DB 테스트 허용 행도 함께 삭제돼 DB 잠금이 다시 닫힌다.
5. 시험 직후 아래 비활성화 SQL을 실행하고 Edge 설정은 `HANCUT_WITHDRAW_MODE=disabled`로 되돌린다. 일시 저장한 `HANCUT_WITHDRAW_TEST_USER_ID` 및 테스트 프리뷰 origin·Auth 리디렉션 항목도 제거한다. 프리뷰 환경이나 운영 코드에 영구 TEST 설정을 남기지 않는다.

### 전체 사용자에게 출시

폐기 계정 검증과 명시적인 출시 결정 후에만 적용한다. `HANCUT_WITHDRAW_TEST_USER_ID`를 제거하고 Edge mode를 정확히 `live`로 설정한다. 허용 origin은 운영 주소만 남긴다. 별도로 SQL Editor에서 다음을 적용해야 전체 사용자에게 열린다. Edge 설정만 변경해서는 DB 제한이 해제되지 않는다.

```sql
begin;
insert into hancut_private.withdrawal_release (singleton, mode, test_user_id)
values (true, 'live', null)
on conflict (singleton) do update set mode = excluded.mode, test_user_id = excluded.test_user_id;
grant execute on function public.hancut_withdraw_admin(text,uuid,uuid,uuid,text) to service_role;
commit;
```

운영 사용자로 삭제 테스트를 하지 않는다. 배포 후 로그인, 계정 관리 준비 상태와 정확한 안내까지만 읽기 확인한다. 비활성화 시 진행 중인 탈퇴 요청의 결과를 먼저 확인한 뒤 Edge mode를 `disabled`로 하고 다음 SQL을 적용한다(긴급 차단은 즉시 적용). 예전 직접 탈퇴 RPC는 다시 열지 않는다. 이미 처리한 삭제·연결 해제는 되돌릴 수 없다.

```sql
begin;
insert into hancut_private.withdrawal_release (singleton, mode, test_user_id)
values (true, 'disabled', null)
on conflict (singleton) do update set mode = excluded.mode, test_user_id = excluded.test_user_id;
revoke execute on function public.hancut_withdraw_admin(text,uuid,uuid,uuid,text) from service_role;
commit;
```

### 동작과 실패 처리

- 로그인 후 10분은 Supabase 서버 세션 생성 시각 기준이며, 카카오 비밀번호 재입력을 보장하지 않는다. 최종 확인 요청에서만 방금 로그인할 때 받은 카카오 액세스 토큰을 해당 프로젝트의 함수에 전송한다. 카카오 앱 번호와 회원번호가 서버의 카카오 제공자 기록과 모두 일치할 때만 연결을 해제한다. 토큰은 별도로 저장하거나 로그로 남기지 않고, 사용자가 전송한 계정 ID로 삭제하지 않는다.
- 카카오 연결 해제의 확인 응답을 받은 뒤 서버 내부에 성공 상태를 저장하고 DB에서 해당 계정·기록을 지운다. 카카오와 PostgreSQL 사이에 단일 트랜잭션은 없으므로, DB 정리에 실패하면 같은 세션에서 최종 확인을 다시 눌러 정리만 재시도할 수 있다. 카카오 결과를 확인하지 못했다면 계정을 지우지 않고, 잠시 후 필요한 경우 카카오로 다시 로그인한 뒤 재시도한다. 새 세션에서는 카카오 연결이 다시 생길 수 있어 연결 해제를 다시 확인한다. 양쪽 처리가 확인될 때만 완료를 표시한다.
- 카카오 계정 자체, 비회원 기록, 다른 브라우저의 오프라인 캐시, 익명 집계, 서비스 제공자의 별도 보관 로그는 삭제 대상이 아니다.
