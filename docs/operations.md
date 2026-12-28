# Operate Jevegis

## Triage the failing layer

| Observation | First check | Next action |
| --- | --- | --- |
| Pod never starts | `kubectl describe pod` and previous container logs | Check the named Secret has all four keys, the registry digest exists for the node architecture and the image can be pulled. Avoid dumping environment values. |
| Liveness 200, readiness 503 | `GET /api/ready` checks the key format and a bounded metadata query against `api_keys` | Check database reachability, the service role, TLS, egress CIDRs, DNS and schema. A database outage should remove endpoints without restarting every pod. |
| Readiness 200, scans fail | Trace the HTTP status through the route | 401 covers missing, invalid or revoked keys and may mask a lookup error. 402 suggests a missing or rejected linked key. 429 may reflect either a local quota or provider throttling. 502 indicates a failed judgment. Probes never invoke the model. |
| One replica returns 500 for linked keys | Compare key-version metadata across replicas | Restore the correct encryption secret and restart the rollout. Changing the value alone breaks decryption of old keys. |
| HPA shows unknown CPU | Check `kubectl top pods`, HPA events and requests | Verify resource metrics, then wait for a full sample. Increasing API replicas cannot raise provider quotas or database capacity. |
| Browser login fails | Compare the built Supabase URL and callback origin | Rebuild for the intended public settings. Secrets injected at startup cannot rewrite a client bundle. |

The quota code counts previous successful scans. Concurrent requests can
overshoot that count. The playground throttle also fails open on database errors.
Use an independent gateway limit and budget. A hard account ceiling would need
atomic reservations and a release policy for failed evaluations.

## Metrics and diagnosis

The optional [ServiceMonitor](../monitoring/service-monitor.yaml) needs the
Prometheus Operator, a selector matching the monitor, and a dedicated
`jevegis-scrape` Secret in its namespace containing only `token`. Sync that
value with `METRICS_TOKEN`. Restrict the scrape network and use encrypted
pod transport for bearer credentials. Scrape each endpoint independently.
A load-balanced service would mix process-local counters across replicas.
The route returns 404 when metrics are disabled and 401 for an invalid token.

Example PromQL for a Grafana panel, scoped to one deployment by the job and
namespace labels configured on your collector.

```promql
# p95 including authentication and logging, by route, in seconds
histogram_quantile(0.95, sum by (le, route) (rate(jevegis_request_seconds_bucket[5m])))

# 5xx fraction, excluding ordinary 4xx outcomes from the numerator
sum(rate(jevegis_request_seconds_count{status=~"5.."}[5m]))
  / clamp_min(sum(rate(jevegis_request_seconds_count[5m])), 0.000001)

# Successful verdicts per second and reported token throughput
sum by (verdict) (rate(jevegis_inference_seconds_count[5m]))
sum by (direction) (rate(jevegis_tokens_total[5m]))
```

Compare request duration with `jevegis_inference_seconds_bucket`. A gap may
indicate database or authentication delays. The inference histogram excludes
failed requests. Inspect status rates before interpreting these percentiles.
Token counts describe successful responses only. Use provider billing data for
reconciliation. Do not enable SDK debug logging on customer traffic.

## Change and recover

A staging rollout uses two replicas. The production profile requests 250m CPU
per web pod and scales from two to six at 65% utilization. The chart omits
fixed replicas under HPA control. Budget for one surge replica during updates
and verify placement across failure domains. The disruption budget protects one
available replica during voluntary evictions. It cannot prevent node loss.

```sh
# Check your selected context first. Use an approved, known-good revision.
kubectl config current-context
helm history jevegis -n jevegis-staging
helm rollback jevegis "$REVISION" -n jevegis-staging --wait --timeout 5m
kubectl rollout status deployment/jevegis -n jevegis-staging --timeout=120s
helm test jevegis -n jevegis-staging
```

Rollback restores chart configuration. Database migrations, external Secrets,
provider keys and DNS have their own recovery steps. Preserve the encryption
secret with access controls and a tested restore path separate from database
backups. For disaster recovery, restore Supabase into an isolated environment,
restore matching key versions, check RLS and quotas, and verify an approved
canary before changing traffic. Rotate compromised keys through a reviewed
re-encryption migration or require customers to relink. Roll pods after a
Secret-only change. Dev images use a mutable local tag, so use immutable staging
digests when testing a binary rollback.

## Evidence and limits

Local checks used ARM64 Docker, Kind v0.33.0 with Kubernetes v1.34.11,
Helm v3.22.2 and kubeconform v0.8.0. The tests exercised the following.

- Compose built and ran non-root containers. Stopping the fixture returned
  503 from readiness while liveness stayed at 200. Restarting restored 200.
- Both Compose and Kind issued synthetic API keys, used linked credentials,
  exercised block and allow decisions, logged 20 successful scans and
  received 429 with a retry header on the next call. Metrics assertions
  checked authentication and absence of synthetic keys and input.
- A temporary PostgreSQL 17 instance applied both SQL files with simulated
  Supabase roles. Service-role writes, RLS and absence of client grants passed.
- Helm lint and strict schema checks accepted all three profiles, including
  optional TLS Ingress. In-cluster Service DNS, a rolling CPU-request change,
  Helm rollback and web pod deletion followed by recovery passed.
- A local 90-second health check run with Metrics Server v0.9.2 increased the
  development HPA from one to two replicas. It returned to one after load ended.
  The single-pod port forward cannot measure distributed model throughput.
- Hosted Supabase Auth, real TypeSafe evaluations, the optional Prometheus
  Operator integration, customer networking, AKS and production were outside
  these tests. The fixture provides no evidence of classifier accuracy.
