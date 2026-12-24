-- Read both sides of an admin comparison in the same statement. RLS applies
-- even when called outside FastAPI. Public summaries omit Markdown entirely.
create function public.read_entries(resource text, private_data boolean default false,
  archived boolean default false, item uuid default null, detail_slug text default null)
returns jsonb language sql stable security invoker set search_path='' as $$
select coalesce(jsonb_agg(
  case when private_data then
    jsonb_build_object('id',e.id,'revision',e.revision,'slug',e.slug,'draft',to_jsonb(v),
      'status',case when e.archived_at is not null then 'Archived'
        when e.published_at is null then 'Draft'
        when v.revision <> snapshot.revision then 'Published with unpublished changes' else 'Published' end)
  else
    (to_jsonb(v) - array['version_kind','updated_at','revision','kind','entry_id','id','content_markdown'])
      || jsonb_build_object('id',e.id,'slug',e.slug)
      || case when detail_slug is not null then jsonb_build_object('content_markdown',v.content_markdown) else '{}'::jsonb end
  end order by v.display_order,v.start_date desc nulls last,e.created_at,e.id
), '[]'::jsonb)
from public.entries e join public.entry_versions v on e.id=v.entry_id
left join public.entry_versions snapshot on snapshot.entry_id=e.id and snapshot.version_kind='published' and private_data
where e.kind=resource and (item is null or e.id=item)
  and (detail_slug is null or (e.slug=detail_slug and v.has_detail_page))
  and case when private_data then public.portfolio_admin() and (e.archived_at is not null)=archived and v.version_kind='draft'
    else e.archived_at is null and e.published_at is not null and v.version_kind='published' end
$$;
revoke all on function public.read_entries(text,boolean,boolean,uuid,text) from public,anon,authenticated;
grant execute on function public.read_entries(text,boolean,boolean,uuid,text) to anon,authenticated;
