-- Run as the project database owner after study-sync.sql. Installing does not delete any users.
begin;
create or replace function public.hancut_membership(action text, confirmation text default '')
returns text language plpgsql security definer set search_path = ''
as $$
declare
  member uuid := auth.uid();
  signed_in_at timestamptz;
begin
  if member is null or auth.role() is distinct from 'authenticated' then
    raise insufficient_privilege;
  end if;
  select s.created_at into signed_in_at from auth.sessions s
    where s.id = (auth.jwt() ->> 'session_id')::uuid and s.user_id = member
      and (s.not_after is null or s.not_after > now());
  if signed_in_at is null or signed_in_at < now() - interval '10 minutes' then
    return 'reauth';
  end if;
  if action = 'status' then return 'ready'; end if;
  if action is distinct from 'withdraw' or confirmation is distinct from '탈퇴' then
    raise exception 'confirmation_required';
  end if;
  -- Both tables reference auth.users on delete cascade. No caller-supplied user ID.
  delete from auth.users where id = member;
  if not found then raise exception 'missing_user'; end if;
  return 'deleted';
end;
$$;
revoke all on function public.hancut_membership(text,text) from public, anon, authenticated;
grant execute on function public.hancut_membership(text,text) to authenticated;
notify pgrst, 'reload schema';
commit;
