# Supabase 이벤트 수집 계획 (한국사 한컷 2·3단계)

> 아래 로그인 제외 범위는 초기 익명 이벤트 수집 작업에 한정한다. 현재 서비스의 인증·계정 기록·운영 로그는 [기록 동기화 문서](../study-sync.md)에 별도로 정의한다.

작성일: 2026-12-02 · 상위 문서: [PRD](../prd.md)

## 1. 목표와 한도

- 목표: 사용자 행동 이벤트를 저장하고, SQL로 퍼널과 A/B 결과를 본다
- 자체 서버 코드는 만들지 않는다 (브라우저에서 Supabase로 바로 저장)
- **한도: 작업 시간 10시간을 넘기면 외부 분석 도구로 전환한다**
- 예상: 약 10시간 (하루 5시간 기준 2일)

## 2. 범위

**한다:** 이벤트 테이블 1개, 보안 규칙(RLS), 클라이언트 이벤트 모듈, SQL 뷰 몇 개, A/B 배정
**하지 않는다:** 로그인, 실시간 기능, 별도 지표 웹 화면(결과는 SQL 조회와 캡처로 제출), 서버리스 함수

## 3. 테이블

```sql
create table events (
  id         bigint generated always as identity primary key,
  anon_id    uuid        not null,
  name       text        not null check (name in
             ('session_start','card_view','quiz_prompt_shown','quiz_start','quiz_answer','quiz_complete','review_open')),
  props      jsonb       not null default '{}' check (octet_length(props::text) <= 1000),
  variant    text        check (variant in ('A','B')),
  env        text        not null default 'prod' check (env in ('dev','prod')),
  created_at timestamptz not null default now()
);

alter table events enable row level security;

-- 브라우저(anon)는 저장만 가능. 읽기 정책은 만들지 않는다.
create policy "anon can insert" on events
  for insert to anon with check (true);
```

- 저장할 때 반환값을 요청하지 않는다 (읽기 권한이 없어서 반환 요청은 실패한다)
- 이벤트 종류와 속성 크기는 DB 제약으로 막는다

## 4. 클라이언트 (React/TS)

- 익명 ID: 첫 방문에 UUID 생성 후 localStorage 저장 (개인정보 수집 없음)
- 이벤트 모듈 1개: `track(name, props)`
  - 저장 실패해도 화면은 막히지 않는다 (비동기, 실패 무시)
  - 같은 이벤트 중복 전송 방지 (예: card_view는 카드당 세션 1회)
- 이벤트 정의는 `prd.md`의 퍼널을 따른다: session_start, card_view, quiz_prompt_shown, quiz_start, quiz_answer, quiz_complete, review_open
- `quiz_prompt_shown`: B 변형에서 "퀴즈 풀어볼까요?" 제안이 실제로 화면에 보인 순간. 이게 없으면 실험의 분모를 알 수 없다
- 개발·테스트 중에는 `env='dev'`로 보내 실제 데이터와 섞이지 않게 한다 (본인 테스트 이벤트가 지표를 오염시키는 것을 방지)
- Supabase URL과 공개 키는 환경 변수(Vite는 `VITE_` 접두사)로 두고, Vercel 프로젝트 설정에도 같은 값을 등록한다
- 수집 사실과 목적을 화면에 짧게 안내

## 5. A/B 배정

- 익명 ID 해시의 짝수/홀수로 A/B를 고정 배정 (한 사람은 항상 같은 변형)
- 모든 이벤트에 variant를 함께 저장
- 배정 함수는 순수 함수로 두고 테스트: 같은 ID는 항상 같은 결과

## 6. 분석 (SQL 편집기에서 조회)

```sql
-- 일별 퍼널 (한국 시간 기준)
create view funnel_daily as
select (created_at at time zone 'Asia/Seoul')::date as day,
  count(distinct anon_id) filter (where name='session_start')  as sessions,
  count(distinct anon_id) filter (where name='card_view')      as card_users,
  count(distinct anon_id) filter (where name='quiz_start')     as quiz_start_users,
  count(distinct anon_id) filter (where name='quiz_complete')  as quiz_complete_users
from events where env = 'prod' group by 1 order by 1;

-- 실험 결과 (변형별)
select variant,
  count(distinct anon_id) filter (where name='card_view')  as card_users,
  count(distinct anon_id) filter (where name='quiz_start') as quiz_users
from events where variant is not null and env = 'prod' group by variant;

-- D+1 재방문 (첫 방문 다음 날 다시 들어온 사용자)
with first as (
  select anon_id, min((created_at at time zone 'Asia/Seoul')::date) as d0
  from events where name = 'session_start' and env = 'prod' group by 1
)
select count(*) as new_users,
  count(*) filter (where exists (
    select 1 from events e
    where e.anon_id = first.anon_id and e.name = 'session_start' and e.env = 'prod'
      and (e.created_at at time zone 'Asia/Seoul')::date = first.d0 + 1
  )) as d1_users
from first;
```

- 실험 분모는 `quiz_prompt_shown`이 아니라 **변형에 배정되어 카드를 본 사용자**로 둔다 (B에서 제안이 보인 비율은 별도로 확인)

- 뷰는 소유자 권한으로 실행되므로, **브라우저 키로 조회되지 않는지 확인**한다 (필요하면 anon의 조회 권한 회수)
- 결과를 표로 적을 때 표본 수(n)와 기간을 함께 적는다

## 7. 보안 체크리스트 (배포 전 필수)

- [ ] 브라우저에는 공개 키(anon)만 둔다. 관리 키(service_role)는 어디에도 넣지 않는다
- [ ] 브라우저 키로 select를 시도했을 때 거부되는지 직접 확인
- [ ] 허용되지 않은 이벤트 이름·너무 큰 속성이 저장되지 않는지 확인
- [ ] 키와 URL은 환경 변수로 두고 저장소에 커밋하지 않는다 (공개 키라도 관리 키와 혼동 방지)
- [ ] 무료 플랜 한도와 미사용 시 일시정지 정책을 공식 문서로 확인
- [ ] 남용 대비: 공개 키로 누구나 저장할 수 있으므로 테이블 행 수와 용량을 가끔 확인하고, 이상하면 정리 쿼리로 삭제 (심하면 키 교체 또는 외부 도구로 전환)
- [ ] 보관 기간을 정해 PRD에 적고, 실험이 끝나면 결과를 CSV와 캡처로 따로 보관 (프로젝트 일시정지·삭제에 대비)
- [ ] 계정 생성과 키 관리는 직접 한다 (키·비밀번호를 대화나 문서에 붙여넣지 않는다)
- [ ] 저장 권한 확인: 브라우저 키로 insert가 실제로 되는지 한 번 시험 (권한 설정에 따라 막혀 있을 수 있음)

## 8. 작업 순서

| 순서 | 작업 | 시간 |
|---|---|---|
| 1 | Supabase 프로젝트 생성(계정·키는 직접 관리), 테이블·RLS 적용, 보안 체크 | 2시간 |
| 2 | 이벤트 모듈과 익명 ID, 실패 무시·중복 방지 | 2시간 |
| 3 | 화면에 이벤트 심기 (카드, 퀴즈, 복습, 세션) | 2.5시간 |
| 4 | A/B 배정 함수와 테스트, 변형 저장 | 1.5시간 |
| 5 | SQL 뷰 작성, 실제 기기로 end-to-end 확인 | 2시간 |

## 9. 완료 기준

- 실제 폰에서 쓴 이벤트가 테이블에 쌓인다
- 브라우저 키로 읽기가 거부된다
- 광고 차단 켠 상태와 끈 상태의 차이를 한 번 확인하고 한계로 기록한다
- 퍼널 쿼리 결과가 직접 센 값과 맞는다 (본인이 몇 번 눌러본 기록과 대조)
- 이벤트 스키마와 배정 함수 테스트 통과

## 10. 전환 기준

- 총 작업 10시간 초과, 또는 보안 규칙이 해결되지 않으면 → 외부 분석 도구로 전환하고, 그 결정과 이유를 `docs/decisions.md`에 기록한다

## 11. 알려진 한계 (서술에 그대로 적는다)

- 브라우저에서 보내는 데이터라 조작될 수 있다 (익명 ID, 변형 값)
- 광고 차단과 페이지 이탈 직전 전송 실패로 일부 이벤트가 빠질 수 있다
- 익명 ID는 브라우저·기기가 바뀌면 다른 사용자로 센다
- 표본이 작아 실험 결과는 방향성으로만 해석한다 (표본 수와 기간을 항상 함께 적는다)
- 수집 안내 문구의 법적 충분성은 제가 판단할 수 없으니, 필요하면 직접 확인한다
