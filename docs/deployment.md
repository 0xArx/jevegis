# Deploy the guardrail API

Jevegis keeps API keys, quota history and result metadata in Supabase. TypeSafe
performs judgments with the linked customer's key. Only the anonymous playground
uses the server key. No GPU, model cache or writable application volume is
required here. Do not place this API in front of restricted data until the
customer approves sending the evaluation input and selected history to TypeSafe.

## Run locally without customer credentials

Use Node.js 22.16+ or 24, Docker with Compose v2, Bash and Make. The first build
downloads npm packages and the Google fonts already used by the site.

```sh
make setup                       # writes an ignored mode-0600 .env.fixture
make dev                         # http://127.0.0.1:4950
make test                        # builds if needed and exercises both APIs
bash scripts/test-database.sh    # ephemeral PostgreSQL with mock Supabase roles
make down
```

The HTTP fixtures implement only the PostgREST operations used by the routes and
the TypeSafe judgment response. They recognize a fixed input to exercise the
block decision, share ephemeral state across API replicas and discard data on
restart. Never put real data, keys or email addresses in this sandbox. Browser
login and email delivery require a real Supabase Auth setup. The existing
`npm run eval` contacts the provider and can incur usage charges.

For Kubernetes use Kind, kubectl, Helm 3 and kubeconform. Tests use a local
cluster named `jevegis` and a namespace of the same name. Set `CLUSTER` only
when intentionally using another disposable Kind cluster.

```sh
make validate
make cluster-up
make deploy-local
make smoke-test
bash scripts/kind-metrics.sh       # optional, cluster-wide, local Kind only
make scale-test                    # needs Metrics Server and fresh CPU samples
make rollback                      # return to the preceding Helm revision
make smoke-test
make cluster-down                  # deletes this Kind cluster
```

The Metrics Server helper verifies the downloaded manifest and disables kubelet
certificate validation for local Kind only. Use managed resource metrics in AKS.
If pod metrics are still warming up, check `kubectl top pods -n jevegis` again
after one collection interval. The load driver uses four clients and one
loopback port forward. It measures a single pod's liveness handler.

## Prepare an approved staging or production release

1. Create a dedicated Supabase environment. Run [schema.sql](../supabase/schema.sql)
   and then [service-only.sql](../supabase/service-only.sql) before enabling client access.
   Ensure row-level security blocks direct browser reads. Configure site URLs
   and allow only approved Auth callback URLs. Review any pre-existing grants
   separately before applying this policy to a shared database.
2. Build for the nodes' architecture. Next.js embeds public values at build
   time. Rebuild for each distinct public Supabase project and site. Set the
   following three public environment variables in your trusted build runner.
   Use the project's browser-safe publishable or anon key. A privileged key in
   a public build argument exposes it to users.
3. In a separate namespace per environment, supply a Secret named
   `jevegis-staging` or `jevegis-prod` through the operator's secret manager.
   Set `SUPABASE_SERVICE_ROLE_KEY`, `TYPESAFE_API_KEY`, a stable
   `KEY_ENCRYPTION_SECRET` (64 hex characters) and an independent
   `METRICS_TOKEN`. In AKS, a Key Vault integration can materialize the Secret.
   Keep secrets out of Helm values, Git, build arguments and terminal history.
   The optional `supabaseServerUrl` is a trusted internal HTTPS gateway for
   privileged REST requests. Browser and session traffic still uses the public URL.
4. Use an enforcing CNI. Set `network.httpsCidrs` to approved /32 destinations
   or gateway ranges for Supabase and TypeSafe. Non-dev egress otherwise allows
   cluster DNS only. Check CoreDNS labels, node-local DNS and any proxy rules
   on the target cluster. Standard NetworkPolicy cannot follow DNS name changes.
   Use a firewall or FQDN-aware CNI when upstream addresses change frequently.
5. Bind a TLS secret and internal Ingress class if exposure is required.
   Configure the upstream proxy to enforce body limits, reset forwarded IP
   headers, restrict anonymous endpoints and block public access to metrics.
   Set `network.ingressNamespaces` for your ingress and monitoring namespaces.
   Keep the application namespace limited to trusted workloads.
6. Use a protected runner inside the private network with reviewed release
   permissions. AKS kubelet identity needs ACR pull access. The app service
   account mounts no API token and needs no RoleBinding.

```sh
: "${NEXT_PUBLIC_SUPABASE_URL:?}" "${NEXT_PUBLIC_SUPABASE_ANON_KEY:?}" "${NEXT_PUBLIC_SITE_URL:?}"
: "${ACR_LOGIN_SERVER:?}" "${AKS_CONTEXT:?}" "${APPROVED_VALUES:?}"
image="$ACR_LOGIN_SERVER/jevegis"
tag=$(git rev-parse HEAD)
docker build --platform linux/amd64 --build-arg NEXT_PUBLIC_SITE_URL \
  --build-arg NEXT_PUBLIC_SUPABASE_URL --build-arg NEXT_PUBLIC_SUPABASE_ANON_KEY \
  -t "$image:$tag" .
trivy image --scanners vuln --ignore-unfixed --severity HIGH,CRITICAL --exit-code 1 "$image:$tag"
docker push "$image:$tag"
# Use the registry-reported digest of the reviewed push.
: "${DIGEST:?}"
helm upgrade --install jevegis helm/jevegis --kube-context "$AKS_CONTEXT" \
  -n jevegis-staging -f helm/jevegis/values-staging.yaml -f "$APPROVED_VALUES" \
  --set-string image.repository="$image" --set-string image.digest="$DIGEST" \
  --atomic --wait --timeout 5m
helm test jevegis --kube-context "$AKS_CONTEXT" -n jevegis-staging
```

The approved non-secret file supplies network ranges and optional ingress
parameters. Use the production profile and namespace only after approval,
including an independent check that the image points to the correct Supabase
project. No workflow in this repository publishes images or deploys to AKS.

## Restricted sites

Mirror the built, signed image, chart, dependency archives and validation
schemas into the customer's approved registry. Use private DNS and the same
TLS and egress restrictions on premises. A fully disconnected site can run
the sandbox. Real judgments require access to the TypeSafe service. A different
backend would need to implement and validate its typed judgments and calibration.
A general text-generation endpoint alone cannot provide that contract.
