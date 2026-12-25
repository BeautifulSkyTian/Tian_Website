begin;
-- Do not queue live edits behind a long-running schema change.
set local lock_timeout = '3s';

-- Keep this schema outside PostgREST's exposed schemas.
create schema portfolio_monitoring;
revoke all on schema portfolio_monitoring from public, anon, authenticated;
grant usage on schema portfolio_monitoring to authenticated;

create table portfolio_monitoring.admin_audit_events (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null default clock_timestamp(),
  actor_user_id uuid not null,
  action text not null check (action in ('create','save','publish','unpublish','archive',
    'restore','delete','reserve','complete','remove','finish')),
  resource text not null check (resource in ('projects','experiences','media')),
  item_id uuid not null,
  revision int check (revision > 0)
);
create index audit_recent on portfolio_monitoring.admin_audit_events(occurred_at desc,id desc);

-- Only the original owner command can still call the implementation. Rebind
-- the public invoker wrapper explicitly so it cannot skip auditing.
alter function portfolio_internal.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean)
  rename to apply_entry;
revoke all on function portfolio_internal.apply_entry(text,text,uuid,int,jsonb,uuid[],boolean)
  from public, anon, authenticated, service_role;
create function portfolio_internal.edit_entry(resource text,action text,item uuid,expected int,
  payload jsonb default '{}',images uuid[] default '{}',confirmed boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare result uuid;
begin
  if not public.portfolio_admin() then raise insufficient_privilege; end if;
  result := portfolio_internal.apply_entry(resource,action,item,expected,payload,images,confirmed);
  insert into portfolio_monitoring.admin_audit_events(actor_user_id,action,resource,item_id,revision)
  values(auth.uid(),action,resource,result,case when action='create' then 1 else expected+1 end);
  return result;
end $$;
revoke all on function portfolio_internal.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean)
  from public, anon, authenticated;
grant execute on function portfolio_internal.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean) to authenticated;
create or replace function public.edit_entry(resource text,action text,item uuid,expected int,
    payload jsonb default '{}',images uuid[] default '{}',confirmed boolean default false)
returns uuid language sql security invoker set search_path='' as $$
  select portfolio_internal.edit_entry(resource,action,item,expected,payload,images,confirmed)
$$;

-- Runs as the existing mutation function owner. Also covers automatic archival
-- after the last reference disappears. A retried remove changes no state.
create function portfolio_monitoring.audit_asset() returns trigger
language plpgsql security invoker set search_path='' as $$
declare transition text;
begin
  if auth.uid() is null then return null; end if;
  if not public.portfolio_admin() then raise insufficient_privilege; end if;
  transition := case
    when tg_op='INSERT' then 'reserve'
    when tg_op='DELETE' then 'finish'
    when new.state <> old.state then case new.state when 'ready' then 'complete' else 'remove' end
    when old.archived_at is null and new.archived_at is not null then 'archive'
    when old.archived_at is not null and new.archived_at is null then 'restore'
  end;
  if transition is not null then
    insert into portfolio_monitoring.admin_audit_events(actor_user_id,action,resource,item_id)
    values(auth.uid(),transition,'media',coalesce(new.id,old.id));
  end if;
  return null;
end $$;
create trigger audit_asset after insert or update or delete on public.media_assets
  for each row execute function portfolio_monitoring.audit_asset();

create domain portfolio_monitoring.route as text check (
  value in ('/api/projects','/api/projects/{slug}','/api/experiences',
    '/api/admin/me','/api/admin/archive','/api/admin/summary','/api/admin/media',
    '/api/admin/media/{item}/archive','/api/admin/media/{item}/restore','/api/admin/media/{item}')
  or value ~ '^/api/admin/(projects|experiences)(/\{item\}(/(editor|draft|publish|archive|restore|unpublish))?)?$'
);
create domain portfolio_monitoring.verb as text check (value in ('GET','POST','DELETE','PATCH'));
create table portfolio_monitoring.traffic_hourly (
  bucket_start timestamptz not null,
  event_type text not null check(event_type in ('view','resume')),
  page_key text not null check(page_key='/' or (length(page_key)<=100 and page_key ~ '^/projects/[a-z0-9]+(-[a-z0-9]+)*$')),
  count bigint not null check(count>=0),
  primary key(bucket_start,event_type,page_key)
);
create table portfolio_monitoring.api_metrics_hourly (
  bucket_start timestamptz not null,
  method portfolio_monitoring.verb not null,
  route_key portfolio_monitoring.route not null,
  status_class smallint not null check(status_class between 2 and 5),
  request_count bigint not null check(request_count>=0),
  duration_sum_ms bigint not null check(duration_sum_ms>=0),
  primary key(bucket_start,method,route_key,status_class)
);
create table portfolio_monitoring.recent_errors (
  id uuid primary key default gen_random_uuid(),
  occurred_at timestamptz not null,
  method portfolio_monitoring.verb not null,
  route_key portfolio_monitoring.route not null,
  status smallint not null check(status between 500 and 599),
  category text not null check(category in ('upstream_timeout','upstream_unavailable','unexpected_error')),
  duration_ms int not null check(duration_ms>=0)
);
create index error_recent on portfolio_monitoring.recent_errors(occurred_at desc,id desc);
create table portfolio_monitoring.telemetry_receipts (
  event_id uuid primary key,
  expires_at timestamptz not null
);
create index receipt_expiry on portfolio_monitoring.telemetry_receipts(expires_at);
-- Writer check-ins distinguish an observed empty day from no coverage.
create table portfolio_monitoring.coverage (
  bucket_start timestamptz primary key,
  analytics boolean not null
);

revoke all on all tables in schema portfolio_monitoring from public, anon, authenticated;
do $$
declare t text;
begin
  foreach t in array array['admin_audit_events','traffic_hourly','api_metrics_hourly','recent_errors','coverage'] loop
    execute format('alter table portfolio_monitoring.%I enable row level security',t);
    execute format('grant select on portfolio_monitoring.%I to authenticated',t);
    execute format('create policy monitoring_admin on portfolio_monitoring.%I for select to authenticated using ((select public.portfolio_admin()))',t);
  end loop;
end $$;
alter table portfolio_monitoring.telemetry_receipts enable row level security;

-- Bound both feeds by an immutable (time, id) key and never return actor IDs.
create function public.monitoring_report(days int, page_size int default 25,
    activity_before uuid default null, errors_before uuid default null)
returns jsonb language plpgsql stable security invoker set search_path='' set timezone='UTC' as $$
declare since timestamptz;
begin
  if not public.portfolio_admin() then raise insufficient_privilege; end if;
  if days is null or days not in (1,7,30) or page_size is null or page_size not between 1 and 100
    then raise sqlstate 'PT422'; end if;
  since := current_date - (days - 1);
  return jsonb_build_object(
    'updated',now(),
    'entries',(select jsonb_agg(s) from (
      select e.kind,
        count(*) filter(where e.archived_at is not null) archived,
        count(*) filter(where e.archived_at is null and e.published_at is null) draft,
        count(*) filter(where e.published_at is not null and d.revision=p.revision) published,
        count(*) filter(where e.published_at is not null and d.revision<>p.revision) pending
      from public.entries e
      join public.entry_versions d on d.entry_id=e.id and d.version_kind='draft'
      left join public.entry_versions p on p.entry_id=e.id and p.version_kind='published'
      group by e.kind order by e.kind desc
    ) s),
    'media',(select jsonb_agg(s) from (
      select state,archived_at is not null archived,count(*) count,sum(byte_size) bytes
      from public.media_assets group by 1,2 order by 2,1
    ) s),
    'daily',(select jsonb_agg(s order by s.day) from (
      select d.day::date as day, coalesce(t.views,0) as views,coalesce(t.projects,0) projects,
        coalesce(t.clicks,0) clicks,coalesce(c.traffic,false) or t.day is not null observed,
        c.day is not null checked
      from generate_series(since,date_trunc('day',now()),interval '1 day') d(day)
      left join (
        select bucket_start::date as day, bool_or(analytics) traffic from portfolio_monitoring.coverage
        where bucket_start>=since group by 1
      ) c on c.day=d.day::date
      left join (
        select bucket_start::date as day,sum(count) filter(where event_type='view') as views,
          sum(count) filter(where event_type='view' and page_key<>'/') projects,
          sum(count) filter(where event_type='resume') clicks
        from portfolio_monitoring.traffic_hourly where bucket_start>=since group by 1
      ) t on t.day=d.day::date
    ) s),
    'pages',(select jsonb_agg(s) from (
      select page_key, sum(count) as views from portfolio_monitoring.traffic_hourly
      where bucket_start>=since and event_type='view' group by 1 order by 2 desc,1 limit 10
    ) s),
    'routes',(select jsonb_agg(s) from (
      select method,route_key,sum(request_count) requests,
        coalesce(sum(request_count) filter(where status_class=2),0) success,
        coalesce(sum(request_count) filter(where status_class=3),0) redirects,
        coalesce(sum(request_count) filter(where status_class=4),0) client_errors,
        coalesce(sum(request_count) filter(where status_class=5),0) server_errors,
        sum(duration_sum_ms) duration_ms
      from portfolio_monitoring.api_metrics_hourly where bucket_start>=since
      group by 1,2 order by 3 desc,1,2
    ) s),
    'activity',(select jsonb_agg(s order by occurred_at desc,id desc) from (
      select id,occurred_at,action,resource,item_id,revision from portfolio_monitoring.admin_audit_events
      where occurred_at>=since and (activity_before is null or (occurred_at,id) <
        (select occurred_at,id from portfolio_monitoring.admin_audit_events where id=activity_before))
      order by occurred_at desc,id desc limit page_size+1
    ) s),
    'errors',(select jsonb_agg(s order by occurred_at desc,id desc) from (
      select * from portfolio_monitoring.recent_errors
      where occurred_at>=since and (errors_before is null or (occurred_at,id) <
        (select occurred_at,id from portfolio_monitoring.recent_errors where id=errors_before))
      order by occurred_at desc,id desc limit page_size+1
    ) s)
  );
end $$;
revoke all on function public.monitoring_report(int,int,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.monitoring_report(int,int,uuid,uuid) to authenticated;

-- No login or password is enabled by the migration. The writer can execute
-- only the batch function here. Its NOLOGIN owner cannot access audit data.
create role portfolio_writer nologin noinherit nocreatedb nocreaterole nobypassrls;
create role portfolio_aggregator nologin noinherit nocreatedb nocreaterole nobypassrls;
grant usage on schema portfolio_monitoring to portfolio_writer,portfolio_aggregator;
grant select,insert,update on portfolio_monitoring.traffic_hourly,
  portfolio_monitoring.api_metrics_hourly,portfolio_monitoring.coverage to portfolio_aggregator;
grant select,insert on portfolio_monitoring.recent_errors,portfolio_monitoring.telemetry_receipts to portfolio_aggregator;
do $$
declare t text;
begin
  foreach t in array array['traffic_hourly','api_metrics_hourly','recent_errors','telemetry_receipts','coverage'] loop
    execute format('create policy aggregate_batches on portfolio_monitoring.%I to portfolio_aggregator using (true) with check (true)',t);
  end loop;
end $$;
-- Recheck the published slug at flush time, with column grants and RLS for
-- only the NOLOGIN function owner (not the writer).
grant usage on schema public to portfolio_aggregator;
grant select(id,slug,published_at,archived_at) on public.entries to portfolio_aggregator;
grant select(entry_id,version_kind,has_detail_page) on public.entry_versions to portfolio_aggregator;
create policy aggregate_public_entries on public.entries for select to portfolio_aggregator
  using (published_at is not null and archived_at is null);
create policy aggregate_public_details on public.entry_versions for select to portfolio_aggregator
  using (version_kind='published' and has_detail_page and exists (
    select 1 from public.entries where id=entry_id));

create function portfolio_monitoring.ingest(batch_id uuid, events jsonb, analytics boolean)
returns void language plpgsql security definer set search_path='' set timezone='UTC' as $$
declare
  event jsonb;
  at_time timestamptz;
  bucket timestamptz;
  hour_start timestamptz := date_trunc('hour',now());
  http_status int;
  duration int;
  page text;
  error_slots int;
begin
  if jsonb_typeof(events) is distinct from 'array' or jsonb_array_length(events)>100
    or octet_length(events::text)>50000 then raise sqlstate 'PT422'; end if;
  perform pg_advisory_xact_lock(81473630);
  insert into portfolio_monitoring.coverage values(hour_start,analytics)
    on conflict (bucket_start) do update set analytics=true
    where excluded.analytics and not portfolio_monitoring.coverage.analytics;
  if jsonb_array_length(events)=0 then return; end if;
  if (select count(*) from portfolio_monitoring.telemetry_receipts
      where expires_at>=hour_start+interval '2 hours') + jsonb_array_length(events)+1 > 12000
    then raise sqlstate 'PT429'; end if;
  insert into portfolio_monitoring.telemetry_receipts values(batch_id,hour_start+interval '2 hours')
    on conflict do nothing;
  if not found then return; end if;
  -- Include delivery skew so late batches cannot bypass the hourly budget.
  select 100-count(*) into error_slots from portfolio_monitoring.recent_errors
    where occurred_at>=hour_start-interval '5 minutes';
  for event in select jsonb_array_elements(events) loop
    at_time := (event->>'at')::timestamptz;
    if at_time is null or at_time not between now()-interval '5 minutes' and now()+interval '30 seconds'
      then raise sqlstate 'PT422'; end if;
    bucket := date_trunc('hour',at_time);
    if event->>'type'='api' then
      http_status := (event->>'status')::int;
      duration := (event->>'ms')::int;
      if duration not between 0 and 3600000 then raise sqlstate 'PT422'; end if;
      insert into portfolio_monitoring.api_metrics_hourly as a
        values(bucket,event->>'method',event->>'route',http_status/100,1,duration)
        on conflict (bucket_start,method,route_key,status_class) do update set
          request_count=a.request_count+1,duration_sum_ms=a.duration_sum_ms+excluded.duration_sum_ms;
      if http_status>=500 and error_slots>0 then
        insert into portfolio_monitoring.recent_errors(occurred_at,method,route_key,status,category,duration_ms)
          values(at_time,event->>'method',event->>'route',http_status,
            case when http_status=504 then 'upstream_timeout'
                 when http_status in (502,503) then 'upstream_unavailable'
                 else 'unexpected_error' end,duration);
        error_slots := error_slots-1;
      end if;
    else
      page := event->>'page';
      if analytics is not true or (event->>'type'='resume' and page<>'/') or (page<>'/' and not exists (
        select 1 from public.entries e join public.entry_versions v on e.id=v.entry_id
        where e.slug=substr(page,11) and page='/projects/'||e.slug and v.has_detail_page
      )) then continue; end if;
      insert into portfolio_monitoring.telemetry_receipts
        values((event->>'id')::uuid,hour_start+interval '2 hours') on conflict do nothing;
      if not found then continue; end if;
      insert into portfolio_monitoring.traffic_hourly as t values(bucket,event->>'type',page,1)
        on conflict (bucket_start,event_type,page_key) do update set count=t.count+1;
    end if;
  end loop;
end $$;

create function portfolio_monitoring.prune() returns void
language sql security invoker set search_path='' set timezone='UTC' as $$
  delete from portfolio_monitoring.telemetry_receipts where expires_at<=now();
  delete from portfolio_monitoring.recent_errors where occurred_at<now()-interval '30 days';
  delete from portfolio_monitoring.admin_audit_events where occurred_at<now()-interval '180 days';
  delete from portfolio_monitoring.traffic_hourly where bucket_start<now()-interval '90 days';
  delete from portfolio_monitoring.api_metrics_hourly where bucket_start<now()-interval '90 days';
  delete from portfolio_monitoring.coverage where bucket_start<now()-interval '90 days';
$$;
revoke all on all functions in schema portfolio_monitoring from public,anon,authenticated,portfolio_writer;
grant execute on function portfolio_monitoring.ingest(uuid,jsonb,boolean) to portfolio_writer;
grant portfolio_aggregator to current_user;
grant create on schema portfolio_monitoring to portfolio_aggregator;
alter function portfolio_monitoring.ingest(uuid,jsonb,boolean) owner to portfolio_aggregator;
revoke create on schema portfolio_monitoring from portfolio_aggregator;
revoke portfolio_aggregator from current_user;

-- Enable Supabase Cron when available. Plain PostgreSQL installations without
-- pg_cron (including the in-memory tests) need an external owner schedule.
do $$
begin
  if exists (select 1 from pg_available_extensions where name='pg_cron') then
    create extension if not exists pg_cron with schema pg_catalog;
    perform cron.schedule('portfolio-monitoring-prune','5 * * * *',
      'select portfolio_monitoring.prune()');
  end if;
end $$;
commit;
