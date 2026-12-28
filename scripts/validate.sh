#!/usr/bin/env bash
set -euo pipefail
chart=helm/jevegis
temp=$(mktemp -d)
trap 'rm -rf "$temp"' EXIT
for env in dev staging prod; do
  flags=(-f "$chart/values-$env.yaml")
  if [[ "$env" != dev ]]; then
    # Schema checks use an inert digest, never submitted to a cluster.
    flags+=(--set-string image.digest="$(printf 'sha256:%064d' 0)"
      --set-string 'network.httpsCidrs[0]=192.0.2.1/32'
      --set ingress.enabled=true --set ingress.host=guard.example.invalid
      --set ingress.className=internal --set ingress.tlsSecret=tls)
  fi
  helm lint "$chart" --strict "${flags[@]}"
  helm template jevegis "$chart" -n jevegis "${flags[@]}" > "$temp/$env.yaml"
  if [[ "$env" != dev ]] && grep -q 'fixture' "$temp/$env.yaml"; then
    echo "Fixture present in $env" >&2
    exit 1
  fi
  kubeconform -strict -summary -kubernetes-version 1.34.0 "$temp/$env.yaml"
done
if helm template jevegis "$chart" -f "$chart/values-prod.yaml" >/dev/null 2>&1; then
  echo "Production accepted a mutable image" >&2
  exit 1
fi
