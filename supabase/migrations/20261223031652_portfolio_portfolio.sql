begin;

create table public.admin_users (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create unique index sole_admin on public.admin_users ((true));
alter table public.admin_users enable row level security;
revoke all on public.admin_users from anon, authenticated, public;
grant select on public.admin_users to authenticated;
create policy own_membership on public.admin_users for select to authenticated
  using (user_id = (select auth.uid()));

create function public.portfolio_admin() returns boolean language sql
stable security definer set search_path = '' as $$
  select exists(select 1 from public.admin_users where user_id = auth.uid())
$$;
revoke all on function public.portfolio_admin() from public, anon, authenticated;
grant execute on function public.portfolio_admin() to anon, authenticated;

create table public.media_assets (
  id uuid primary key,
  bucket text not null default 'portfolio-media' check (bucket='portfolio-media'),
  object_key text generated always as ('images/' || id::text || '.webp') stored unique,
  mime_type text not null default 'image/webp' check (mime_type='image/webp'),
  byte_size int not null check (byte_size between 1 and 3145728),
  state text not null default 'uploading' check (state in ('uploading','ready','deleting')),
  created_at timestamptz not null default now(),
  archived_at timestamptz
);

-- The two resource types share one identity and lifecycle. Version-specific fields
-- stay typed, including dates, arrays and the foreign key for the cover/logo.
create table public.entries (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('projects','experiences')),
  slug text unique check (length(slug)<=90 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  revision integer not null default 1 check (revision>0),
  published_at timestamptz, archived_at timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  check ((kind='projects')=(slug is not null)),
  check (published_at is null or archived_at is null),
  unique(id,kind)
);
create index entry_visibility on public.entries(kind,archived_at,published_at);

create table public.entry_versions (
  id uuid primary key default gen_random_uuid(),
  entry_id uuid not null, kind text not null,
  foreign key(entry_id,kind) references public.entries(id,kind) on delete cascade,
  version_kind text not null check(version_kind in ('draft','published')),
  unique(entry_id,version_kind),
  revision integer not null,
  updated_at timestamptz not null default now(),
  description varchar(1200) not null default '',
  technologies text[] not null default '{}' check(cardinality(technologies)<=20),
  display_order int not null default 0 check(display_order between 0 and 1000000),
  title varchar(140), project_date date, award varchar(200),
  thumbnail_asset_id uuid references public.media_assets(id),
  github_url varchar(2048) check(github_url ~* '^https?://[^[:space:]]+$'),
  project_url varchar(2048) check(project_url ~* '^https?://[^[:space:]]+$'),
  project_link_label varchar(48),
  has_detail_page boolean not null default false,
  content_markdown text not null default '' check(length(content_markdown)<=100000),
  organization varchar(140), role varchar(140), location varchar(140),
  logo_asset_id uuid references public.media_assets(id),
  organization_url varchar(2048) check(organization_url ~* '^https?://[^[:space:]]+$'),
  start_date date, end_date date,
  check (end_date is null or start_date is null or end_date>=start_date),
  check ((kind='projects' and logo_asset_id is null and organization is null and role is null)
    or (kind='experiences' and thumbnail_asset_id is null and title is null and not has_detail_page and content_markdown='')),
  check (version_kind='draft' or (
    btrim(description)<>'' and
    case when kind='projects' then coalesce(btrim(title),'')<>'' and
      case when has_detail_page then btrim(content_markdown)<>'' else content_markdown='' end
    else coalesce(btrim(organization),'')<>'' and coalesce(btrim(role),'')<>'' and start_date is not null end
  ))
);
create index version_order on public.entry_versions(version_kind,display_order,start_date desc);
create index thumbnails on public.entry_versions(thumbnail_asset_id);
create index logos on public.entry_versions(logo_asset_id);
create table public.version_media (
  version_id uuid references public.entry_versions(id) on delete cascade,
  asset_id uuid references public.media_assets(id),
  primary key(version_id,asset_id)
);
create index inline_images on public.version_media(asset_id);

alter table public.entries enable row level security;
alter table public.entry_versions enable row level security;
alter table public.version_media enable row level security;
alter table public.media_assets enable row level security;
revoke all on public.entries, public.entry_versions, public.version_media, public.media_assets from public, anon, authenticated;
grant select on public.entries, public.entry_versions, public.version_media, public.media_assets to anon, authenticated;

create policy visible_entries on public.entries for select to anon, authenticated
  using ((published_at is not null and archived_at is null) or (select public.portfolio_admin()));
create policy visible_versions on public.entry_versions for select to anon, authenticated
  using ((select public.portfolio_admin()) or (version_kind='published' and
    exists(select 1 from public.entries e where e.id=entry_id and published_at is not null and archived_at is null)));
create policy visible_refs on public.version_media for select to anon, authenticated
  using ((select public.portfolio_admin()) or exists(
    select 1 from public.entry_versions v where v.id=version_id and v.has_detail_page));
-- Invoker reads only RLS-visible references. Under the mutation functions it
-- also sees archived drafts and retained snapshots, which must block deletion.
create function public.asset_referenced(asset uuid) returns boolean
language sql stable security invoker set search_path = '' as $$
  select exists(select 1 from public.entry_versions where thumbnail_asset_id=asset or logo_asset_id=asset)
      or exists(select 1 from public.version_media where asset_id=asset)
$$;
revoke all on function public.asset_referenced(uuid) from public, anon, authenticated;
grant execute on function public.asset_referenced(uuid) to anon, authenticated;
create policy visible_media on public.media_assets for select to anon, authenticated
  using ((select public.portfolio_admin()) or (state='ready' and archived_at is null and public.asset_referenced(id)));

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
values ('portfolio-media','portfolio-media',false,3145728,array['image/webp'])
on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types;
create policy portfolio_download on storage.objects for select to anon, authenticated
  using (bucket_id='portfolio-media' and exists(select 1 from public.media_assets a
    where a.object_key=name and a.bucket=bucket_id));
create policy portfolio_upload on storage.objects for insert to authenticated
  with check (bucket_id='portfolio-media' and public.portfolio_admin() and exists(
    select 1 from public.media_assets a where a.object_key=name and a.state='uploading'));
create policy portfolio_remove on storage.objects for delete to authenticated
  using (bucket_id='portfolio-media' and public.portfolio_admin() and exists(
    select 1 from public.media_assets a where a.object_key=name and a.state='deleting'));

-- No table writes are granted to API roles. These narrow owner functions check
-- membership before reading private data and never interpolate SQL identifiers.
create function public.edit_entry(
  resource text, action text, item uuid, expected int, payload jsonb default '{}',
  images uuid[] default '{}', confirmed boolean default false
) returns uuid language plpgsql security definer set search_path='' as $$
declare
  e public.entries;
  v public.entry_versions;
  old_assets uuid[];
  refs uuid[];
begin
  if not public.portfolio_admin() then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(81473629);
  if action='create' then
    insert into public.entries(id,kind,slug) values(item,resource,payload->>'slug') returning * into e;
  else
    select * into e from public.entries where id=item and kind=resource for update;
    if not found then raise sqlstate 'PT404'; end if;
    if e.revision is distinct from expected or
       (e.archived_at is not null) is distinct from (action in ('restore','delete')) then
      raise sqlstate 'PT409';
    end if;
    update public.entries set revision=revision+1,updated_at=now() where id=item returning * into e;
  end if;

  select array_agg(distinct asset) into old_assets from (
    select coalesce(thumbnail_asset_id,logo_asset_id) asset from public.entry_versions where entry_id=item
    union all select m.asset_id from public.version_media m join public.entry_versions t on t.id=m.version_id where t.entry_id=item
  ) s where asset is not null;

  if action in ('create','save','publish') then
    if action='publish' then
      select * into strict v from public.entry_versions where entry_id=item and version_kind='draft';
      if not v.has_detail_page then v.content_markdown:=''; end if;
      select array_agg(asset_id) into refs from public.version_media where version_id=v.id and v.has_detail_page;
      v.version_kind:='published';
      update public.entries set published_at=now() where id=item;
    else
      v:=jsonb_populate_record(null::public.entry_versions,payload);
      v.entry_id:=item; v.kind:=resource; v.version_kind:='draft'; v.revision:=e.revision;
      v.description:=coalesce(v.description,''); v.technologies:=coalesce(v.technologies,'{}');
      v.display_order:=coalesce(v.display_order,0);
      v.content_markdown:=coalesce(v.content_markdown,''); v.has_detail_page:=coalesce(v.has_detail_page,false);
      refs:=case when resource='projects' then images else '{}'::uuid[] end;
    end if;
    if exists(select 1 from unnest(array_append(refs,coalesce(v.thumbnail_asset_id,v.logo_asset_id))) i
      where i is not null and not exists(select 1 from public.media_assets a where a.id=i and a.state='ready' and a.archived_at is null))
      then raise sqlstate 'PT422'; end if;
    delete from public.entry_versions where entry_id=item and version_kind=v.version_kind;
    v.id:=gen_random_uuid(); v.updated_at:=now();
    insert into public.entry_versions select v.*;
    insert into public.version_media select distinct v.id,i from unnest(refs) i;
  elsif action='unpublish' and e.published_at is not null then
    update public.entries set published_at=null where id=item;
  elsif action='archive' then
    update public.entries set archived_at=now(),published_at=null where id=item;
  elsif action='restore' then
    update public.entries set archived_at=null,published_at=null where id=item;
  elsif action='delete' and confirmed is true then
    delete from public.entries where id=item;
  else raise sqlstate 'PT409';
  end if;
  update public.media_assets a set archived_at=now()
    where a.id=any(old_assets) and not public.asset_referenced(a.id);
  return item;
end $$;

create function public.edit_asset(action text, item uuid, bytes int default null, confirmed boolean default false)
returns uuid language plpgsql security definer set search_path='' as $$
declare a public.media_assets;
begin
  if not public.portfolio_admin() then raise insufficient_privilege; end if;
  perform pg_advisory_xact_lock(81473629);
  if action='reserve' then
    insert into public.media_assets(id,byte_size) values(item,bytes);
    return item;
  end if;
  select * into a from public.media_assets where id=item for update;
  if not found then raise sqlstate 'PT404'; end if;
  if public.asset_referenced(item) then raise sqlstate 'PT409'; end if;
  if action='complete' and a.state='uploading' and exists(
    select 1 from storage.objects where bucket_id=a.bucket and name=a.object_key) then
    update public.media_assets set state='ready' where id=item;
  elsif action='archive' and a.archived_at is null and a.state<>'deleting' then
    update public.media_assets set archived_at=now() where id=item;
  elsif action='restore' and a.archived_at is not null and a.state='ready' then
    update public.media_assets set archived_at=null where id=item;
  elsif action='remove' and confirmed is true and a.archived_at is not null then
    update public.media_assets set state='deleting' where id=item;
  elsif action='finish' and a.state='deleting' and not exists(
    select 1 from storage.objects where bucket_id=a.bucket and name=a.object_key) then
    delete from public.media_assets where id=item;
  else raise sqlstate 'PT409'; end if;
  return item;
end $$;
revoke all on function public.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean),
 public.edit_asset(text,uuid,int,boolean) from public,anon,authenticated;
grant execute on function public.edit_entry(text,text,uuid,int,jsonb,uuid[],boolean),
 public.edit_asset(text,uuid,int,boolean) to authenticated;
commit;
