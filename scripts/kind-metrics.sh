#!/usr/bin/env bash
# Opt-in for a disposable Kind cluster only. Do not use these TLS settings on AKS.
set -euo pipefail
cluster=${CLUSTER:-jevegis}
kind get clusters | grep -Fxq -- "$cluster"
k=(kubectl --context "kind-$cluster")
if "${k[@]}" get apiservice v1beta1.metrics.k8s.io >/dev/null 2>&1; then
  "${k[@]}" top node
  exit 0
fi
manifest=$(mktemp)
trap 'rm -f "$manifest"' EXIT
curl -fsSL --retry 3 https://github.com/kubernetes-sigs/metrics-server/releases/download/v0.9.2/components.yaml -o "$manifest"
echo "2c8b89d78dadd8e0b73c8d00a684d5e5e067f622616ef0f6af9b0278638cf504  $manifest" | shasum -a 256 -c -
sed '/--kubelet-use-node-status-port/a\
        - --kubelet-insecure-tls
' "$manifest" | "${k[@]}" apply -f -
"${k[@]}" rollout status deployment/metrics-server -n kube-system --timeout=6m
"${k[@]}" wait --for=condition=Available apiservice/v1beta1.metrics.k8s.io --timeout=90s
"${k[@]}" top node
