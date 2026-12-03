begin;

create or replace function public.commit_personal_record(
 p_kind text,p_id text,p_expected_version bigint,p_mutation_id text,
 p_deleted boolean,p_summary jsonb,p_payload_path text,p_payload_hash text
) returns jsonb language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); existing public.personal_records;
begin
 if not public.personal_account_active() then raise exception 'Account unavailable' using errcode='42501'; end if;
 if p_kind is null or p_kind not in ('course','run') or p_id is null or p_id !~ '^[a-f0-9]{32}$'
   or p_mutation_id is null or p_mutation_id !~ '^[a-f0-9]{32}$' or p_expected_version is null or p_expected_version<0 or p_deleted is null
 then raise exception 'Invalid record request' using errcode='22023'; end if;
 if p_kind='run' then perform pg_advisory_xact_lock(hashtextextended('location/'||actor::text,0)); end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||'/'||p_kind||'/'||p_id,0));
 select * into existing from public.personal_records where owner_id=actor and kind=p_kind and record_id=p_id;
 if existing.deleted then
   return jsonb_build_object('outcome',case when p_deleted then 'applied' else 'conflict' end,'record',to_jsonb(existing));
 end if;
 if p_deleted then p_expected_version := coalesce(existing.version,0); end if;
 return public.commit_personal_record_before_location(p_kind,p_id,p_expected_version,p_mutation_id,p_deleted,p_summary,p_payload_path,p_payload_hash);
end; $$;

create function public.personal_record_payload_upload_allowed(p_name text) returns boolean
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid(); v_kind text; v_id text;
begin
 if not public.personal_account_active() or p_name is null then return false; end if;
 if p_name !~ ('^'||actor::text||'/(course|run)/[a-f0-9]{32}/[a-f0-9]{64}\.json$') then return false; end if;
 v_kind:=split_part(p_name,'/',2); v_id:=split_part(p_name,'/',3);
 if v_kind='run' then perform pg_advisory_xact_lock(hashtextextended('location/'||actor::text,0)); end if;
 perform pg_advisory_xact_lock(hashtextextended(actor::text||'/'||v_kind||'/'||v_id,0));
 return not exists(select 1 from public.personal_records r where r.owner_id=actor and r.kind=v_kind and r.record_id=v_id and r.deleted);
end; $$;

create policy personal_no_deleted_payload_upload on storage.objects as restrictive for insert to authenticated
with check(bucket_id<>'personal-records' or public.personal_record_payload_upload_allowed(name));

create function public.deleted_record_payloads(p_kind text,p_id text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare actor uuid:=auth.uid();
begin
 if not public.personal_account_active() or p_kind is null or p_kind not in ('course','run') or p_id is null or p_id !~ '^[a-f0-9]{32}$'
 or not exists(select 1 from public.personal_records where owner_id=actor and kind=p_kind and record_id=p_id and deleted)
 then raise exception 'Deletion unavailable' using errcode='42501'; end if;
 return (select coalesce(jsonb_agg(name),'[]'::jsonb) from (
   select name from storage.objects where bucket_id='personal-records'
    and ((storage.foldername(name))[1],(storage.foldername(name))[2],(storage.foldername(name))[3])=(actor::text,p_kind,p_id)
   order by name limit 100
 ) files);
end; $$;

revoke all on function public.personal_record_payload_upload_allowed(text),public.deleted_record_payloads(text,text) from public,anon,authenticated,service_role;
grant execute on function public.personal_record_payload_upload_allowed(text),public.deleted_record_payloads(text,text) to authenticated;
notify pgrst,'reload schema';
commit;
