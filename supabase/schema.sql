-- 한국사 한컷 이벤트 수집 테이블. Supabase SQL 편집기에서 한 번 실행한다.
-- 브라우저(anon)는 저장만 할 수 있고 읽을 수 없다. 조회는 SQL 편집기(관리자 권한)에서 한다.

create table if not exists public.events (
  id         bigint generated always as identity primary key,
  anon_id    uuid        not null,
  name       text        not null check (name in
             ('session_start', 'card_view', 'quiz_prompt_shown', 'quiz_start', 'quiz_answer', 'quiz_complete', 'review_open')),
  props      jsonb       not null default '{}' check (jsonb_typeof(props) = 'object' and octet_length(props::text) <= 1000),
  variant    text        check (variant in ('A', 'B')),
  env        text        not null default 'prod' check (env in ('dev', 'prod')),
  created_at timestamptz not null default now()
);

create index if not exists events_name_created_at on public.events (name, created_at);
create index if not exists events_anon_id on public.events (anon_id);

alter table public.events enable row level security;

-- 저장만 허용한다. 읽기·수정·삭제 정책은 만들지 않는다.
drop policy if exists "anon can insert" on public.events;
create policy "anon can insert" on public.events
  for insert to anon with check (true);

-- 테이블 권한도 저장만 남긴다(정책과 이중으로 막는다).
revoke all on public.events from anon, authenticated;
grant insert on public.events to anon;
