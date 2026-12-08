-- Additive migration. Run once in the Supabase SQL editor as administrator.
begin;
create table if not exists public.study_records (
  user_id uuid primary key references auth.users(id) on delete cascade,
  revision bigint not null default 1 check (revision > 0),
  snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 524288),
  updated_at timestamptz not null default now()
);
alter table public.study_records enable row level security;
revoke all on public.study_records from anon, authenticated;
grant select, insert, update on public.study_records to authenticated;
create policy "own study records" on public.study_records for all to authenticated
  using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);

create or replace function public.read_study_record() returns jsonb
language sql security invoker set search_path = '' as $$
  select to_jsonb(r) - 'user_id' from public.study_records r where r.user_id = auth.uid();
$$;
create or replace function public.save_study_record(expected_revision bigint, payload jsonb) returns jsonb
language plpgsql security invoker set search_path = '' as $$
declare result public.study_records;
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  if jsonb_typeof(payload->'concept') is distinct from 'object'
     or jsonb_typeof(payload->'record') is distinct from 'object'
     or octet_length(payload::text) > 524288 then raise exception 'invalid snapshot'; end if;
  if expected_revision = 0 then
    insert into public.study_records(user_id, snapshot) values (auth.uid(), payload)
      on conflict (user_id) do nothing returning * into result;
  else
    update public.study_records set snapshot = payload, revision = revision + 1, updated_at = now()
      where user_id = auth.uid() and revision = expected_revision returning * into result;
  end if;
  if result.user_id is null then return null; end if;
  return to_jsonb(result) - 'user_id';
end;
$$;

create table if not exists public.operation_logs (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  operation text not null check (operation in ('sync_ok','sync_failed','sync_conflict','auth_failed','logout_requested','client_error')),
  result_code text not null check (result_code in ('ok','network','auth','server','conflict','storage','runtime')),
  duration_ms integer not null check (duration_ms between 0 and 120000),
  request_id uuid not null,
  environment text not null check (environment in ('prod','dev')),
  created_at timestamptz not null default now()
);
create index if not exists operation_logs_created on public.operation_logs(created_at);
create index if not exists operation_logs_user_created on public.operation_logs(user_id, created_at);
alter table public.operation_logs enable row level security;
revoke all on public.operation_logs from anon, authenticated;
-- No direct client inserts or reads; the function restricts volume and fields.
create or replace function public.record_operation(operation text, result_code text, duration_ms integer, request_id uuid, environment text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(hashtextextended(auth.uid()::text, 0));
  if (select count(*) from public.operation_logs l where l.user_id = auth.uid() and l.created_at > now() - interval '1 day') >= 200 then return; end if;
  insert into public.operation_logs(user_id, operation, result_code, duration_ms, request_id, environment)
    values (auth.uid(), operation, result_code, duration_ms, request_id, environment);
end;
$$;
revoke all on function public.read_study_record() from public, anon;
revoke all on function public.save_study_record(bigint,jsonb) from public, anon;
revoke all on function public.record_operation(text,text,integer,uuid,text) from public, anon;
grant execute on function public.read_study_record() to authenticated;
grant execute on function public.save_study_record(bigint,jsonb) to authenticated;
grant execute on function public.record_operation(text,text,integer,uuid,text) to authenticated;
commit;
