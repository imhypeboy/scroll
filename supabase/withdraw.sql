-- Run in a test project first, after study-sync.sql. This script never deletes a user.
-- The Edge Function is the only application entry point: it verifies Kakao unlink before finishing.
begin;
create schema if not exists hancut_private;
revoke all on schema hancut_private from public, anon, authenticated;
create table if not exists hancut_private.withdrawals (
  user_id uuid primary key references auth.users(id) on delete cascade,
  session_id uuid not null,
  attempt_id uuid not null,
  reserved_until timestamptz not null,
  unlinked_at timestamptz
);
alter table hancut_private.withdrawals enable row level security;
revoke all on table hancut_private.withdrawals from public, anon, authenticated;

-- Independent database release gate. An Edge-only change cannot activate production.
-- Test deletion also removes the allowlist row, immediately closing the database gate.
create table if not exists hancut_private.withdrawal_release (
  singleton boolean primary key default true check (singleton),
  mode text not null default 'disabled' check (mode in ('disabled', 'test', 'live')),
  test_user_id uuid references auth.users(id) on delete cascade,
  check ((mode = 'test') = (test_user_id is not null))
);
alter table hancut_private.withdrawal_release enable row level security;
revoke all on table hancut_private.withdrawal_release from public, anon, authenticated, service_role;
insert into hancut_private.withdrawal_release (singleton)
values (true) on conflict (singleton) do nothing;

create or replace function public.hancut_withdraw_admin(
  p_action text, p_member uuid, p_session uuid, p_attempt uuid default null, p_provider_id text default null
) returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
  issued_at timestamptz;
  identity_id text;
  request hancut_private.withdrawals%rowtype;
begin
  if p_action = 'finish' then
    -- Serialize finalization before locking the pending receipt. In test mode deleting
    -- the user also deletes this release row, so acquire the exclusive row lock first.
    perform 1 from hancut_private.withdrawal_release r
    where r.singleton and (r.mode = 'live' or (r.mode = 'test' and r.test_user_id = p_member))
    for update;
  else
    perform 1 from hancut_private.withdrawal_release r
    where r.singleton and (r.mode = 'live' or (r.mode = 'test' and r.test_user_id = p_member))
    for share;
  end if;
  if not found then return jsonb_build_object('state', 'unavailable'); end if;

  select s.created_at into issued_at from auth.sessions s
  where s.id = p_session and s.user_id = p_member
    and (s.not_after is null or s.not_after > now());
  if issued_at is null then return jsonb_build_object('state', 'reauth'); end if;

  if p_action in ('gate', 'begin') then
    select min(i.provider_id) into identity_id from auth.identities i
    where i.user_id = p_member and i.provider = 'kakao'
    having count(*) = 1;
    if identity_id is null or identity_id !~ '^[1-9][0-9]{0,18}$' then
      return jsonb_build_object('state', 'unavailable');
    end if;
    select * into request from hancut_private.withdrawals w where w.user_id = p_member;

    -- A retry in the verified session resumes DB cleanup without reusing the now-invalid Kakao token.
    if request.session_id = p_session and request.unlinked_at is not null then
      return jsonb_build_object('state', 'confirmed', 'attempt', request.attempt_id);
    end if;
    if issued_at < now() - interval '10 minutes' then
      return jsonb_build_object('state', 'reauth');
    end if;
    if p_action = 'gate' then
      return jsonb_build_object('state', 'ready', 'providerId', identity_id);
    end if;
    if p_attempt is null or p_provider_id is distinct from identity_id then
      return jsonb_build_object('state', 'reauth');
    end if;

    insert into hancut_private.withdrawals as w (user_id, session_id, attempt_id, reserved_until)
    values (p_member, p_session, p_attempt, now() + interval '2 minutes')
    on conflict (user_id) do update
      set session_id = p_session, attempt_id = p_attempt, reserved_until = excluded.reserved_until, unlinked_at = null
      where (w.unlinked_at is null and w.reserved_until <= now())
        or (w.unlinked_at is not null and w.session_id <> p_session)
    returning * into request;
    if found then return jsonb_build_object('state', 'started'); end if;
    return jsonb_build_object('state', 'retry');
  end if;

  select * into request from hancut_private.withdrawals w where w.user_id = p_member for update;
  if request.session_id is distinct from p_session or request.attempt_id is distinct from p_attempt then
    return jsonb_build_object('state', 'retry');
  end if;
  if p_action = 'confirm' then
    update hancut_private.withdrawals w set unlinked_at = coalesce(w.unlinked_at, now())
      where w.user_id = p_member;
    return jsonb_build_object('state', 'confirmed');
  elsif p_action = 'finish' and request.unlinked_at is not null then
    -- This cascades to study records, operation logs and auth sessions in this project.
    delete from auth.users where id = p_member;
    if found then return jsonb_build_object('state', 'deleted'); end if;
  end if;
  return jsonb_build_object('state', 'retry');
end;
$$;
revoke all on function public.hancut_withdraw_admin(text,uuid,uuid,uuid,text) from public, anon, authenticated;
revoke all on function public.hancut_withdraw_admin(text,uuid,uuid,uuid,text) from service_role;
-- Disable the superseded directly callable deletion function if the earlier migration was installed.
do $$
begin
  if to_regprocedure('public.hancut_membership(text,text)') is not null then
    execute 'revoke all on function public.hancut_membership(text,text) from public, anon, authenticated';
  end if;
end;
$$;
notify pgrst, 'reload schema';
commit;
