-- 배포 전 보안·동작 확인(docs/plans/supabase-event-tracking.md 7절). SQL 편집기에서 실행한다.
-- 공개 키로 막히는지는 브라우저에서 따로 확인한다(docs/events.md "연결 순서" 참고).

-- 1. RLS가 켜져 있고 정책은 insert 하나뿐인지
select relname, relrowsecurity from pg_class where relname = 'events';
select policyname, cmd, roles from pg_policies where tablename = 'events';

-- 2. anon 권한이 insert뿐인지
select grantee, privilege_type from information_schema.role_table_grants
where table_name = 'events' and grantee in ('anon', 'authenticated');

-- 3. 테이블 크기와 이상 징후(공개 키로 누구나 저장할 수 있으므로 가끔 본다)
select env, count(*) as rows, count(distinct anon_id) as users, min(created_at), max(created_at)
from public.events group by env;
select pg_size_pretty(pg_total_relation_size('public.events')) as size;

-- 4. 하루에 이벤트를 비정상적으로 많이 보낸 ID
select anon_id, count(*) from public.events
where created_at > now() - interval '1 day'
group by anon_id having count(*) > 2000 order by 2 desc;

-- 정리 예시(실행 전 대상 행 수를 먼저 select로 확인한다)
-- delete from public.events where env = 'dev' and created_at < now() - interval '7 days';
