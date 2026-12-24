-- Keep owner privileges out of the PostgREST schema. These functions are
-- executable only by the intended roles and keep their internal auth checks.
create schema portfolio_internal;
revoke all on schema portfolio_internal from public;
grant usage on schema portfolio_internal to anon,authenticated;

alter function public.portfolio_admin() set schema portfolio_internal;
alter function public.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean) set schema portfolio_internal;
alter function public.edit_asset(text,uuid,int,boolean) set schema portfolio_internal;

create function public.portfolio_admin() returns boolean
language sql stable security invoker set search_path='' as $$
  select portfolio_internal.portfolio_admin()
$$;
create function public.edit_entry(resource text,action text,item uuid,expected int,
    payload jsonb default '{}',images uuid[] default '{}',confirmed boolean default false)
returns uuid language sql security invoker set search_path='' as $$
  select portfolio_internal.edit_entry(resource,action,item,expected,payload,images,confirmed)
$$;
create function public.edit_asset(action text,item uuid,bytes int default null,confirmed boolean default false)
returns uuid language sql security invoker set search_path='' as $$
  select portfolio_internal.edit_asset(action,item,bytes,confirmed)
$$;
revoke all on function public.portfolio_admin(),public.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean),
 public.edit_asset(text,uuid,int,boolean) from public,anon,authenticated;
-- read_entries is invoker and needs only the caller's own membership result.
grant execute on function public.portfolio_admin() to anon,authenticated;
grant execute on function public.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean),
 public.edit_asset(text,uuid,int,boolean) to authenticated;
create index entry_parent_kind on public.entry_versions(entry_id,kind);
