# Jevegis

**Open source.** MIT licensed. Live at https://jevegis.vercel.app. SDK/CLI: https://github.com/0xArx/jevegis-sdk

Guardrails for LLM apps in one API call. Security (prompt injection, jailbreaks,
credential/PII leaks, unauthorized actions, malicious code, indirect injection in
retrieved documents) and Trust & Safety moderation, both powered by TypeSafe's Jev
typed-judgment model: calibrated probabilities, no generated text, sub-second calls.

## Architecture

- **`src/lib/engine.ts`** — the whole detection engine. One declarative `CHECKS`
  array (each check knows how to phrase itself per target: input / output /
  document / content). `evaluate()` builds one Jev request, applies thresholds,
  and returns `{ verdict, reasons, flags, category, severity }`.
- **`src/lib/request.ts`** — parses `{ text }`, `{ direction }`, `{ messages }`
  (OpenAI-style; last message judged, rest = context), `thresholds`, `checks`.
- **`src/lib/apiAuth.ts`** — bearer-key auth (SHA-256 hashed), Postgres rate limit,
  usage logging (best-effort, never fails a scan).
- **Routes**: `/api/v1/{scan,moderate}` (authenticated, logged),
  `/api/{scan,moderate}` (unauthenticated playground for the landing demo),
  `/api/keys` (self-serve key issuance), `/api/dashboard/keys` (create/revoke, signed in).
- **Auth**: Supabase magic link (`/login`, `/auth/callback`, `/auth/finish`), session refresh in `src/proxy.ts`.
- **Pages**: `/` landing, `/docs`, `/get-started`, `/dashboard`, `/terms`, `/privacy`.

## Self-hosting and offline API tests

Use Node.js 22 or 24, Docker Compose v2 and Make. After the initial build, local
tests exercise the real route handlers with disposable in-memory HTTP fixtures.
They issue a key, check a block and an allow decision, verify the free-tier
limit and inspect protected Prometheus metrics. No paid inference is involved.

```bash
make test
make down
# With Kind, kubectl, Helm 3 and kubeconform installed
make validate
make cluster-up
make deploy-local
make smoke-test
make cluster-down
```

```mermaid
flowchart LR
  Caller[Application] -->|Bearer key| Edge[Internal TLS ingress]
  Edge --> Svc[ClusterIP]
  Svc --> API[Next.js replicas]
  HPA[CPU autoscaler] -. scales .-> API
  API -->|Keys, quotas and scores| DB[(Supabase Postgres via REST)]
  API -->|Linked key and evaluation input| TS[TypeSafe]
  Monitor[Prometheus] -->|Authorized scrape per pod| API
```

The [deployment guide](docs/deployment.md) covers environment-specific builds,
network restrictions, secret management and AKS. See [operations and tests](docs/operations.md)
for rollback, autoscaling and verification boundaries. The original npm and
Vercel deployment remain available.

## Supabase

Tables: `api_keys`, `scans`, `demo_hits`. Apply `supabase/schema.sql` followed by `supabase/service-only.sql` to a fresh, dedicated Supabase project before enabling clients. Put development credentials in `.env.local` (see `.env.example`).

## Evals

`npm run eval` runs every labeled case in `evals/cases.json` against the live engine and reports verdict accuracy, per-flag misses, p50/p95 latency, and cost. Current: 42/42.

## Run

```bash
node node_modules/next/dist/bin/next dev --port 4950
```

Copy `.env.example` to `.env.local`. Env: `TYPESAFE_API_KEY`, `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `KEY_ENCRYPTION_SECRET`,
optional `NEXT_PUBLIC_SITE_URL`.

## Positioning

The 2025 acquisitions (Lakera→Check Point, Robust Intelligence→Cisco, Prompt
Security→SentinelOne, Protect AI→Palo Alto) left the standalone guardrail market
enterprise-only and demo-gated. Jevegis is the self-serve, published-price,
probabilities-not-booleans alternative for developers shipping an LLM feature today.
