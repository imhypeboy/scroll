# 학습 기록 동기화와 운영

## 설치

인증을 구성한 프로젝트의 Supabase SQL Editor에서 `supabase/study-sync.sql`을 한 번 실행한다. 신규 테이블과 함수만 추가하며 기존 events·사용자 데이터는 변경하지 않는다. 정책 생성문 때문에 전체 파일의 반복 실행은 지원하지 않는다. 프런트엔드는 기존 공개 환경 변수만 사용하고 서버 비밀키는 사용하지 않는다.

## 데이터와 권한

- `study_records`: 사용자당 1행. 저장 카드, 개념 진도, 날짜별 푼 문제, 오답·복습 상태, 배경 선택을 JSON으로 보관한다. 최대 512 KiB.
- 읽기·쓰기 RPC는 security invoker, 사용자 ID는 인자로 받지 않고 `auth.uid()`에서 구한다. 테이블 RLS와 grants를 함께 적용한다. 익명 사용자는 접근할 수 없다.
- `save_study_record`는 예상 revision과 일치할 때만 갱신한다. 최초 생성의 중복 요청도 충돌로 반환한다. 충돌 시 다시 읽고 최대 3번 병합한다.
- `operation_logs`는 클라이언트에서 직접 읽거나 쓸 수 없다. `record_operation`만 고정 필드·허용 목록·하루 200건/계정 제한으로 저장한다. 제한은 DB 잠금으로 동시 요청에도 적용한다. 이 함수만 security definer이며 빈 search_path와 인증 검사를 사용한다.

## 병합·실패 대응

기기별 마지막 서버 스냅샷을 기준으로 변경을 비교한다. 저장 해제는 다른 기기에 반영되고, 서로 다른 카드 저장과 열람 진도·날짜별 풀이 ID는 합친다. 같은 설정을 동시에 바꾸면 나중에 반영하는 기기의 변경을 우선한다. 오답·확인 퀴즈 횟수는 최댓값을 사용하므로 두 기기에서 동시에 푼 횟수의 정확한 합계는 아니다. 정확한 시도별 이력이 필요해지면 고유 ID를 가진 풀이 이벤트 모델로 확장한다.

변경을 1.2초 묶어 전송하고, 화면 복귀·온라인 전환·60초 주기에 서버 기록을 다시 읽는다. 요청은 15초 내 중단한다. 실패 시 3·10·30초 간격으로 재시도하며 수동 재시도도 가능하다. 변경과 마지막 서버 기준값은 계정별 기기 저장소에 남는다. 동기화 중 발생한 추가 변경은 다음 요청에 반영한다. 계정 변경 후 도착한 이전 계정 응답은 적용하지 않는다. 로그아웃 직전 동기화를 시도하고, 실패한 변경도 해당 계정의 기기 캐시에 보존한다.

비회원 기록은 서버로 전송하지 않는다. 사이트 데이터를 지우거나 브라우저 저장이 차단되면 아직 서버에 도달하지 못한 변경은 보장할 수 없다. 암호화된 기기 저장소나 완전한 오프라인 앱을 제공하는 것은 아니다.

## 운영 확인

Supabase SQL Editor에서 관리자 권한으로 확인한다. 학습 내용과 계정 식별자를 불필요하게 공유하지 않는다.

```sql
select operation, result_code, environment, count(*) as count,
       round(avg(duration_ms)) as avg_ms,
       percentile_cont(.95) within group (order by duration_ms) as p95_ms
from public.operation_logs
where created_at > now() - interval '1 day'
group by 1,2,3;

select count(*) as accounts, max(updated_at) as latest_sync
from public.study_records;
```

운영 로그는 익명 방문자 통계 events와 별개다. 동기화 성공·실패·충돌, 로그아웃 요청, 로그인 상태에서의 클라이언트 오류를 구분한다. 계정 ID·고정 오류 코드·소요 시간·요청 ID·환경·발생 시각만 기록하며 토큰·닉네임·원본 오류 문자열·URL·답안 내용은 전송하지 않는다. 네트워크가 완전히 끊겼을 때의 오류 로그 전송은 보장하지 않는다. 로그아웃의 실제 성공은 Supabase Auth Logs의 `/logout` 응답으로 확인하며 `logout_requested`는 성공 증거가 아니다. 로그인 전 인증 오류도 Supabase Auth Logs에서 확인한다.

로그 보존 목표는 30일이다. 현재 자동 삭제 작업은 등록하지 않았으므로 관리자 정리·보존 정책 적용이 운영 후속 과제다. 일일 적재 상한이 전체 보관 용량 상한을 뜻하지는 않는다.

## 검증 범위

단위 테스트: 신규 캐시 복원, 실패 후 재시도·재시작, CAS 충돌 병합, 계정 전환 후 늦은 응답, 전송 중 추가 변경, 저장 해제, 빠른 변경 묶음 전송. 실제 Supabase에서 소유자 읽기·쓰기, 익명 함수 실행 차단, 다른 사용자 조회 차단, 오래된 revision 거부를 트랜잭션으로 검증하고 롤백했다. 실제 카카오 계정의 로컬 저장·동기화·로그아웃도 확인했다. 물리적 휴대폰 두 대를 이용한 검증은 별도로 필요하다.

참고: [Supabase API 보안](https://supabase.com/docs/guides/api/securing-your-api), [Database functions](https://supabase.com/docs/guides/database/functions).
