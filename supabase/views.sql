-- 지표 조회용 뷰. schema.sql 다음에 실행한다. 정의는 docs/events.md의 "지표" 절과 같다.
-- 뷰는 security_invoker로 만들어 호출한 사람의 권한으로 읽는다. anon은 events를 읽을 수 없으므로 뷰도 읽을 수 없다.
-- 그래도 공개 키로 조회되지 않도록 뷰 권한을 따로 회수한다.

-- 일별 퍼널(한국 시간, 사람 수 기준)
create or replace view public.funnel_daily with (security_invoker = true) as
select (created_at at time zone 'Asia/Seoul')::date as day,
  count(distinct anon_id) filter (where name = 'session_start') as session_users,
  count(distinct anon_id) filter (where name = 'card_view')     as card_users,
  count(distinct anon_id) filter (where name = 'quiz_start')    as quiz_start_users,
  count(distinct anon_id) filter (where name = 'quiz_complete') as quiz_complete_users,
  count(distinct anon_id) filter (where name = 'review_open')   as review_users
from public.events
where env = 'prod'
group by 1
order by 1;

-- 실험 001 변형별 결과. 분모는 배정되어 카드를 본 사람이다.
create or replace view public.experiment_001 with (security_invoker = true) as
select variant,
  count(distinct anon_id) filter (where name = 'card_view')         as card_users,
  count(distinct anon_id) filter (where name = 'quiz_prompt_shown') as prompt_shown_users,
  count(distinct anon_id) filter (where name = 'quiz_start')        as quiz_start_users
from public.events
where env = 'prod' and variant is not null
group by variant;

-- D+1 재방문: 첫 방문 다음 날 다시 앱을 연 사람
create or replace view public.retention_d1 with (security_invoker = true) as
with first_visit as (
  select anon_id, min((created_at at time zone 'Asia/Seoul')::date) as d0
  from public.events
  where name = 'session_start' and env = 'prod'
  group by anon_id
)
select count(*) as new_users,
  count(*) filter (where exists (
    select 1 from public.events e
    where e.anon_id = first_visit.anon_id and e.name = 'session_start' and e.env = 'prod'
      and (e.created_at at time zone 'Asia/Seoul')::date = first_visit.d0 + 1
  )) as d1_users
from first_visit;

-- 시대별 정답률(퀴즈 탭과 릴스)
create or replace view public.accuracy_by_era with (security_invoker = true) as
select props->>'era' as era, props->>'source' as source,
  count(*) as answers,
  count(*) filter (where (props->>'correct')::boolean) as correct
from public.events
where name = 'quiz_answer' and env = 'prod'
group by 1, 2
order by 1, 2;

-- 많이 틀리는 문항 상위 20
create or replace view public.most_missed with (security_invoker = true) as
select props->>'question_id' as question_id,
  count(*) as answers,
  count(*) filter (where not (props->>'correct')::boolean) as wrong
from public.events
where name = 'quiz_answer' and env = 'prod'
group by 1
having count(*) filter (where not (props->>'correct')::boolean) > 0
order by wrong desc, answers desc
limit 20;

revoke all on public.funnel_daily, public.experiment_001, public.retention_d1, public.accuracy_by_era, public.most_missed
  from anon, authenticated;
