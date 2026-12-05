create table if not exists miles.backend_tokens (hash text primary key,created_at timestamptz not null default now());
alter table miles.backend_tokens enable row level security;
revoke all on miles.backend_tokens from public,anon,authenticated;
grant usage on schema miles to service_role;
grant select,insert,update,delete on all tables in schema miles to service_role;
grant usage,select on all sequences in schema miles to service_role;
grant execute on all functions in schema miles to service_role;
insert into miles.provider_gates(provider,interval_ms) values ('dispatch',1000) on conflict do nothing;
create or replace function public.miles_backend(p_token text,p_op text,p_args jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path=pg_catalog,miles as $$
declare result jsonb;
begin
  if not exists(select 1 from miles.backend_tokens where hash=encode(sha256(convert_to(p_token,'UTF8')),'hex')) then
    raise insufficient_privilege using message='Invalid backend credential';
  end if;
  case p_op
    when 'enqueue' then return miles.enqueue(p_args->>'key',p_args->>'provider',p_args->'request',p_args->>'client');
    when 'claim' then return miles.claim(p_args->>'provider',(p_args->>'token')::uuid);
    when 'finish' then return to_jsonb(miles.finish(p_args->>'key',(p_args->>'token')::uuid,p_args->'body',p_args->>'error',coalesce((p_args->>'delay')::integer,0)));
    when 'defer' then
      perform 1 from miles.provider_gates where provider='report' for update;
      update miles.jobs set state='queued',attempts=greatest(0,attempts-1),available_at=clock_timestamp()+interval '3 seconds',lease_until=null,lease_token=null
        where key=p_args->>'key' and lease_token=(p_args->>'token')::uuid and lease_until>clock_timestamp();
      if not found then return 'false'::jsonb; end if;
      update miles.provider_gates set lease_until=null,lease_token=null where provider='report' and lease_token=(p_args->>'token')::uuid;
      return 'true'::jsonb;
    when 'dispatch' then
      update miles.provider_gates set next_at=clock_timestamp()+interval '30 seconds' where provider='dispatch' and next_at<=clock_timestamp();
      return to_jsonb(found);
    when 'status' then
      select jsonb_build_object('key',r.key,'body',r.body,'fetchedAt',r.fetched_at,'state',j.state,'retryAt',j.available_at) into result
      from miles.resources r join miles.jobs j using(key) where r.key=p_args->>'key'; return result;
    when 'metrics' then
      return jsonb_build_object('resources',(select count(*) from miles.resources),'saved',(select count(*) from miles.resources where body is not null),
        'queued',(select count(*) from miles.jobs where state='queued'),'running',(select count(*) from miles.jobs where state='running'),
        'failed',(select count(*) from miles.jobs where state='failed'),'oldestQueuedSeconds',(select coalesce(extract(epoch from now()-min(created_at)),0) from miles.jobs where state='queued'));
    when 'maintenance' then
      delete from miles.quotas where window_at<now()-interval '1 day';
      delete from miles.events where created_at<now()-interval '14 days';
      update miles.jobs set state='failed',available_at=now()+interval '1 hour',last_error='worker_restart_limit'
        where state='running' and lease_until<now() and attempts>=6;
      return '{"ok":true}'::jsonb;
    else raise exception 'Unsupported backend operation';
  end case;
end $$;
revoke all on function public.miles_backend(text,text,jsonb) from public,anon,authenticated;
grant execute on function public.miles_backend(text,text,jsonb) to service_role;
