-- Shared public music research only. Never store user libraries or notes here.
create schema if not exists miles;
revoke all on schema miles from public;

create table if not exists miles.resources (
  key text primary key,
  provider text not null check (provider in ('musicbrainz','wikipedia','report')),
  request jsonb not null,
  body jsonb,
  fetched_at timestamptz,
  expires_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists miles.jobs (
  key text primary key references miles.resources(key) on delete cascade,
  state text not null default 'queued' check (state in ('queued','running','done','failed')),
  attempts integer not null default 0,
  available_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists miles_jobs_pending on miles.jobs(available_at,created_at) where state in ('queued','running');
create table if not exists miles.provider_gates (
  provider text primary key,
  next_at timestamptz not null default now(),
  lease_token uuid,
  lease_until timestamptz,
  interval_ms integer not null check (interval_ms >= 1000)
);
insert into miles.provider_gates(provider,interval_ms) values ('musicbrainz',1100),('wikipedia',1100),('report',1000) on conflict do nothing;
create table if not exists miles.quotas (
  bucket text not null,
  window_at timestamptz not null,
  requests integer not null default 0,
  primary key(bucket,window_at)
);
create table if not exists miles.events (
  id bigint generated always as identity primary key,
  kind text not null,
  provider text,
  resource_key text,
  duration_ms integer,
  created_at timestamptz not null default now()
);
create index if not exists miles_events_created on miles.events(created_at);
alter table miles.resources enable row level security;
alter table miles.jobs enable row level security;
alter table miles.provider_gates enable row level security;
alter table miles.quotas enable row level security;
alter table miles.events enable row level security;

-- Call only from the trusted backend. Atomic quota and queue bound prevent
-- per-instance memory limits from multiplying as functions scale out.
create or replace function miles.enqueue(p_key text,p_provider text,p_request jsonb,p_client text default null)
returns jsonb language plpgsql security invoker set search_path = pg_catalog,miles as $$
declare r miles.resources; j miles.jobs; n integer; minute timestamptz := date_trunc('minute',clock_timestamp());
begin
  select * into r from miles.resources where key=p_key;
  if r.body is not null and r.expires_at > clock_timestamp() then
    return jsonb_build_object('state','ready','body',r.body,'fetchedAt',r.fetched_at);
  end if;
  -- Serialize only admission, never network IO. Existing jobs bypass admission.
  perform pg_advisory_xact_lock(827341);
  select * into r from miles.resources where key=p_key;
  if r.body is not null and r.expires_at > clock_timestamp() then
    return jsonb_build_object('state','ready','body',r.body,'fetchedAt',r.fetched_at);
  end if;
  select * into j from miles.jobs where key=p_key;
  if j.state in ('queued','running') then
    return jsonb_build_object('state',j.state,'body',r.body,'fetchedAt',r.fetched_at);
  end if;
  if j.state='failed' and j.available_at > clock_timestamp() then
    return jsonb_build_object('state','failed','body',r.body,'retryAt',j.available_at);
  end if;
  if p_client is not null then
    insert into miles.quotas values(p_client,minute,1)
      on conflict(bucket,window_at) do update set requests=miles.quotas.requests+1 returning requests into n;
    if n>60 then return jsonb_build_object('state','limited','body',r.body); end if;
  end if;
  select count(*) into n from miles.jobs where state in ('queued','running');
  if n>=5000 then return jsonb_build_object('state','busy','body',r.body); end if;
  insert into miles.resources(key,provider,request) values(p_key,p_provider,p_request) on conflict do nothing;
  insert into miles.jobs(key) values(p_key) on conflict(key) do update
    set state='queued',attempts=0,available_at=clock_timestamp(),lease_token=null,lease_until=null,updated_at=clock_timestamp();
  return jsonb_build_object('state','queued','body',r.body,'fetchedAt',r.fetched_at);
end $$;

-- One active fetch per provider. Expired leases can be reclaimed; fencing
-- tokens stop late workers from committing results over a new worker.
create or replace function miles.claim(p_provider text,p_token uuid)
returns jsonb language plpgsql security invoker set search_path=pg_catalog,miles as $$
declare g miles.provider_gates; j miles.jobs; r miles.resources; ts timestamptz:=clock_timestamp();
begin
  select * into g from miles.provider_gates where provider=p_provider for update;
  if not found or g.next_at>ts or g.lease_until>ts then return null; end if;
  select job.* into j from miles.jobs job join miles.resources resource on resource.key=job.key
    where resource.provider=p_provider and job.available_at<=ts
    and (job.state='queued' or (job.state='running' and job.lease_until<=ts))
    order by job.created_at limit 1 for update of job skip locked;
  if not found then return null; end if;
  update miles.provider_gates set lease_token=p_token,lease_until=ts+interval '30 seconds',next_at=ts+g.interval_ms*interval '1 millisecond' where provider=p_provider;
  update miles.jobs set state='running',attempts=attempts+1,lease_token=p_token,lease_until=ts+interval '30 seconds',updated_at=ts where key=j.key;
  select * into r from miles.resources where key=j.key;
  return jsonb_build_object('key',j.key,'provider',r.provider,'request',r.request,'attempts',j.attempts+1,'token',p_token);
end $$;

create or replace function miles.finish(p_key text,p_token uuid,p_body jsonb,p_error text,p_delay integer default 0)
returns boolean language plpgsql security invoker set search_path=pg_catalog,miles as $$
declare j miles.jobs; provider_name text; ts timestamptz:=clock_timestamp();
begin
  select provider into provider_name from miles.resources where key=p_key;
  -- Same lock order as claim.
  perform 1 from miles.provider_gates where provider=provider_name for update;
  select * into j from miles.jobs where key=p_key for update;
  if j.state<>'running' or j.lease_token is distinct from p_token or j.lease_until<=ts then return false; end if;
  if p_error is null then
    update miles.resources set body=p_body,fetched_at=ts,expires_at=ts+interval '7 days' where key=p_key;
    update miles.jobs set state='done',lease_token=null,lease_until=null,last_error=null,updated_at=ts where key=p_key;
  else
    update miles.jobs set state=case when attempts>=6 then 'failed' else 'queued' end,
      available_at=ts+greatest(case when attempts>=6 then 3600 else least(300,power(2,attempts)::integer) end,p_delay)*interval '1 second',
      lease_token=null,lease_until=null,last_error=left(p_error,200),updated_at=ts where key=p_key;
  end if;
  update miles.provider_gates set lease_token=null,lease_until=null,
    next_at=greatest(next_at,ts+greatest(0,p_delay)*interval '1 second') where provider=provider_name and lease_token=p_token;
  return true;
end $$;

revoke all on all tables in schema miles from public;
revoke all on all sequences in schema miles from public;
revoke all on all functions in schema miles from public;
-- Runtime role grants are applied by the provisioning script, not to anon or authenticated.
