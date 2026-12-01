# 이벤트 정의

[PRD](prd.md)의 퍼널을 재기 위한 이벤트다. 코드는 [`src/analytics/`](../src/analytics/), 테이블과 조회는 [`supabase/`](../supabase/)에 있다. 이벤트를 바꾸면 이 문서, [`schema.ts`](../src/analytics/schema.ts), [`schema.sql`](../supabase/schema.sql)의 이름 목록을 함께 바꾼다.

## 공통

| 열 | 내용 |
| --- | --- |
| `anon_id` | 브라우저마다 처음 방문할 때 만드는 UUID(localStorage `hancut-anon-id-v1`). 이름·연락처·기기 식별자는 모으지 않는다 |
| `variant` | 익명 ID의 해시로 고정 배정한 실험 변형 `A`/`B`. 같은 사람은 항상 같은 변형이다 |
| `env` | 운영 주소(`scroll-seven-lovat.vercel.app`)에서만 `prod`. 로컬·미리보기 배포는 `dev` |
| `created_at` | 서버가 저장한 시각. 이벤트는 최대 2초 모아 보내므로 그만큼 늦을 수 있다 |

운영 주소에서 내 테스트를 지표에서 빼려면 그 기기에서 한 번 `https://scroll-seven-lovat.vercel.app/?events=dev`로 연다. 그 뒤로 그 브라우저의 이벤트는 `dev`로 저장된다(`?events=prod`로 해제).

## 이벤트

| 이벤트 | 보내는 순간 | 속성 | 중복 처리 |
| --- | --- | --- | --- |
| `session_start` | 앱을 연 순간 | `days_since_last`: 이 브라우저에서 마지막으로 연 날로부터 지난 날 수(서울 기준, 첫 방문은 `null`) | 페이지를 열 때 한 번 |
| `card_view` | 릴스 카드가 화면의 60% 이상 들어온 순간 | `card_id`, `topic_id`, `era`, `position`(주제 안에서 1부터), `kind`(`lesson`/`quiz`) | 같은 카드는 페이지를 연 동안 한 번 |
| `quiz_prompt_shown` | 실험 001의 B 변형에서 퀴즈 제안이 보인 순간 | `after_cards` | 실험 001 구현 때 연결한다(아직 보내지 않음) |
| `quiz_start` | 퀴즈에서 **첫 답을 낸** 순간 | `source`(`reels`/`quiz`/`review`), `era`(퀴즈 탭은 고른 시대, 기본 `전체`) | 퀴즈 탭은 세트마다, 릴스는 확인 퀴즈마다 한 번 |
| `quiz_answer` | 답을 낼 때마다 | `source`, `question_id`, `era`(문항의 시대), `correct` | 없음 |
| `quiz_complete` | 퀴즈 탭에서 한 문제라도 답한 세트의 결과 화면에 도착한 순간 | `source`(`quiz`/`review`), `era`, `score`(맞힌 수), `count`(세트 문항 수), `answered`(답한 수) | 세트마다 한 번 |
| `review_open` | 틀린 문제 복습 화면에 들어온 순간 | `wrong_count`(복습할 문제 수, 0일 수 있음) | 없음 |

**정의에서 정한 것**
- 퀴즈 "시작"은 화면을 연 순간이 아니라 첫 답을 낸 순간이다. 퀴즈 탭은 들어오자마자 문제가 보여서, 화면을 연 것만으로는 풀려는 의사를 알 수 없다.
- 릴스 확인 퀴즈는 한 문제라서 `quiz_complete`를 보내지 않는다. 퀴즈 완료율은 `source in ('quiz', 'review')`로만 계산한다.
- 복습 진입률은 `wrong_count > 0`인 `review_open`만 센다. 복습할 문제가 없을 때 들어온 경우는 복습이 아니다.

## 지표

[`supabase/views.sql`](../supabase/views.sql)의 뷰로 조회한다. 모든 지표는 `env = 'prod'`만 쓰고, 표로 옮길 때 표본 수(n)와 기간을 함께 적는다.

| 지표 | 계산 | 뷰 |
| --- | --- | --- |
| 퀴즈 전환율 | `quiz_start` 사용자 ÷ `card_view` 사용자 | `funnel_daily` |
| 퀴즈 완료율 | `quiz_complete` ÷ `quiz_start` (`source`가 `quiz`·`review`) | 직접 조회 |
| 복습 진입률 | `wrong_count > 0`인 `review_open` 사용자 ÷ 틀린 답(`correct = false`)이 있는 사용자 | 직접 조회 |
| D+1 재방문율 | 첫 방문 다음 날 `session_start`가 있는 사용자 ÷ 첫 방문 사용자 | `retention_d1` |
| 실험 001 | 변형별 `quiz_start` 사용자 ÷ `card_view` 사용자 | `experiment_001` |
| 시대별 정답률 | `quiz_answer`의 `correct` 비율 | `accuracy_by_era` |
| 많이 틀리는 문항 | `quiz_answer` 오답 수 상위 20 | `most_missed` |

## 연결 순서

계정과 키는 직접 만들고 관리한다. 키를 대화나 문서, 저장소에 붙여넣지 않는다.

1. Supabase에서 프로젝트를 만들고 SQL 편집기에서 [`schema.sql`](../supabase/schema.sql), [`views.sql`](../supabase/views.sql)을 차례로 실행한다.
2. [`checks.sql`](../supabase/checks.sql)의 1·2번으로 RLS와 권한이 insert뿐인지 확인한다.
3. 프로젝트 설정의 API Keys에서 **publishable 키**(또는 이전 방식의 anon 키)와 프로젝트 URL을 확인한다. secret·service_role 키는 쓰지 않는다.
4. 로컬: 저장소 루트에 `.env.local`을 만들고 [`.env.example`](../.env.example)의 두 값을 채운다(커밋되지 않는다). `npm run dev`로 열면 이벤트가 `dev`로 저장된다.
5. Vercel: 프로젝트 Settings → Environment Variables에 같은 두 값을 등록하고 다시 배포한다. 등록하기 전까지 운영 사이트는 아무것도 보내지 않고 수집 안내도 보이지 않는다.
6. 공개 키로 읽기가 막히는지 확인한다. 브라우저 개발자 도구 콘솔에서 아래를 실행하면 빈 배열(`[]`) 또는 권한 오류가 나와야 한다.
   ```js
   fetch('<프로젝트 URL>/rest/v1/events?select=*&limit=1', { headers: { apikey: '<publishable 키>' } }).then((r) => r.json()).then(console.log)
   ```
7. 휴대폰으로 운영 사이트를 몇 번 써 본 뒤 SQL 편집기에서 `select name, count(*) from events group by 1;`로 쌓였는지, 직접 누른 횟수와 맞는지 확인한다. 광고 차단을 켠 상태에서도 한 번 해 보고 차이를 한계로 적는다.

## 알려진 한계

- 브라우저가 보내는 데이터라 익명 ID와 변형 값을 조작할 수 있다. 공개 키로 누구나 저장할 수 있으므로 [`checks.sql`](../supabase/checks.sql) 3·4번으로 가끔 행 수와 이상 ID를 본다.
- 광고 차단, 오프라인, 페이지를 닫는 순간의 전송 실패로 일부 이벤트가 빠질 수 있다.
- 브라우저나 기기가 바뀌면 다른 사용자로 센다. 브라우저 저장 공간을 지우면 새 사용자가 된다.
- 표본이 작으면 실험 결과는 방향성으로만 읽는다.
