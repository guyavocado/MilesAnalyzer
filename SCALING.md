# Shared research operations

Miles serves static assets and saved research through Netlify's CDN. Supabase stores only public music research, durable jobs, hashed quota buckets and backend credential hashes. Collection imports, notes and wishlists stay in the browser. New visitors select their own collection or explicitly open the demo.

Identical requests use canonical keys and one durable job. Provider leases coordinate workers across deployments; expired leases recover after crashes, and fencing rejects late writes. Successful results survive refresh failures. New work is limited to 60 jobs per IP-derived bucket per minute and 5,000 outstanding jobs. These are admission controls, not a promise of upstream throughput.

MusicBrainz and Wikipedia each have one active fetch and at least 1.1 seconds between starts. Retry-After and exponential retries persist in the database. A protected background function runs work, with a minute scheduler as recovery. The scheduler runs only on the published deploy. Song reports share their component research and complete separately from any browser tab.

## Configuration and rollout

Apply db/schema.sql, then db/gateway.sql using a privileged migration connection. Deploy supabase/functions/miles-research-store with JWT verification disabled: it uses a separate bearer token, validated by a database hash, and the RPC remains service-role only. Insert the SHA-256 hash of a random 32-byte base64url token into miles.backend_tokens. Set the matching MILES_STORE_SECRET and a separate MILES_QUOTA_SECRET as secret Netlify function environment values. See .env.example for names. Never commit values or use the database password in browser code.

Enable MILES_SHARED_RESEARCH on staging, deploy, and run npm test, npm run test:database and scripts/check-shared-live.mjs against that deployment. Test cached traffic with scripts/load-shared.mjs. Enable production only after the live report and load checks pass. Roll back by setting MILES_SHARED_RESEARCH=false and redeploying the previous release; retained public research remains in Supabase.

## Monitoring and recovery

GET /.netlify/functions/research-health requires Authorization: Bearer MILES_STORE_SECRET and returns saved/queued/running/failed counts and oldest queue age. Function logs contain research_result, research_lease_lost, research_dispatch_error and research_api_error events. Alert externally on failed jobs, sustained queue age over 120 seconds, repeated 503s and elevated request latency. No alerting destination is configured automatically.

Inspect miles.jobs.last_error and available_at for provider failures. Respect provider cooldowns. A failed job becomes eligible when a caller requests it after its retry time. Never clear saved resource bodies to retry. The scheduler cleans old quota/event records. Before schema changes, export the private schema using a privileged database connection; configure managed backups/PITR and exercise restoration for a paid launch. No backup retention or paid plan is assumed here.

## Capacity boundary

5,000 accounts and 1,000 simultaneous visitors are different from 1,000 simultaneous uncached searches. Cache hits can use the CDN; novel searches remain constrained by upstream services. Public MusicBrainz cannot deliver 1,000 new reports at once. Provision a licensed or self-hosted compatible data service before promising that workload, then set MILES_MUSICBRAINZ_ORIGIN and tune provider gates to its documented limits.

Production launch also needs a suitable Supabase compute/backup plan, Netlify concurrency and spending limits, measured cold-cache behavior, and external alerts. Embedded database tests prove queue invariants, not hosted capacity. Load results must state request mix, concurrency, duration, failures and percentile latency; a short cached burst does not certify sustained traffic or disaster recovery.

## Validation on December 5, 2026

Local regression, DOM rendering, quota, lease-recovery and gateway authorization tests passed. A thousand duplicate admissions created one job in the embedded database. Live staging completed Sweet Caroline (Neil Diamond, Frank Sinatra cover, 45 release groups) and Tuesday's Gone (Lynyrd Skynyrd, 36 release groups), including Wikipedia articles. Netlify registered the minute recovery schedule on deploy 6b14a38a71f043408ff33c39.

The cached burst on the preceding staging build used 1,000 concurrent clients, three requests each, from one Windows load generator. It completed 2,642 HTTP 200 responses, all CDN hits, with 358 connection errors/timeouts. Total duration was 33.959 seconds; latency including failed attempts was p50 153 ms, p95 9,407 ms and p99 30,015 ms. Subsequent single requests from that machine also timed out, while the Netlify control API and database remained reachable. The cause is unresolved; this is a failed capacity check, not proof of a server or client bottleneck.

## Follow-up validation on December 6, 2026 UTC

Independent hosted tests identified empty HTTP 429 responses during the single-IP burst. Distributing the traffic across ten synchronized runners avoided that rate-limit failure; the raw-fetch run then recorded 14 transient connection errors out of 3,000 requests. Local access recovered without DNS or firewall changes. Automated edge protections remain enabled.

The browser now retries transient connection failures and HTTP 429/502/503/504 responses with bounded backoff. Polling retains its durable job ID during a connection interruption. Cancellation still stops immediately. Tests cover recovery, cancellation and rejection of arbitrary polling URLs.

The distributed test using that exact browser implementation passed: 1,000 virtual clients, a measured peak of 1,000 requests in flight, 3,000 completed report requests, zero final failures, seven recovered transport errors, p50 187 ms, p95 489 ms and p99 652 ms. All successful responses were CDN hits. Total burst duration was 2.258 seconds. The raw attempts and retries are reported separately, not hidden. Evidence: validation/cached-capacity-20261206.json and https://github.com/guyavocado/MilesAnalyzer/actions/runs/47587777808.

This validates a cached-report burst with browser recovery, not 1,000 simultaneous uncached MusicBrainz lookups or sustained production traffic. No paid service upgrades have been made. Production uses the tested shared-research flag and recovery implementation; verify releases with scripts/verify-release.mjs.
