SHELL := /bin/bash
.SHELLFLAGS := -eu -o pipefail -c
CLUSTER ?= jevegis
export CLUSTER
K := kubectl --context kind-$(CLUSTER) -n jevegis
H := helm --kube-context kind-$(CLUSTER) -n jevegis
DEV := helm/jevegis/values-dev.yaml
.PHONY: setup images dev down test validate cluster-up deploy-local smoke-test load-test scale-test rollback cluster-down

setup:
	node scripts/setup.mjs

images: setup
	docker compose build

dev: setup
	docker compose up --wait --build -d

down:
	docker compose down

test: dev
	node tests/http.mjs

validate:
	bash scripts/validate.sh

cluster-up:
	kind create cluster --name $(CLUSTER) --wait 120s

deploy-local: images
	kind load docker-image jevegis:local jevegis-fixture:local --name $(CLUSTER)
	$(K) create namespace jevegis --dry-run=client -o yaml | $(K) apply -f -
	$(K) create secret generic jevegis-runtime --from-env-file=.env.fixture --dry-run=client -o yaml | $(K) apply --server-side -f -
	$(H) upgrade --install jevegis helm/jevegis -f $(DEV) --wait --atomic --timeout 3m --set-string localBuild="$$(docker image inspect --format '{{.Id}}' jevegis:local jevegis-fixture:local | shasum -a 256 | cut -c1-32)"

smoke-test:
	$(H) test jevegis --timeout 1m
	bash scripts/local-request.sh

load-test:
	bash scripts/local-request.sh load

scale-test:
	$(K) top pods
	$(H) upgrade jevegis helm/jevegis --reuse-values --set autoscaling.enabled=true --wait --timeout 2m
	DURATION=90 bash scripts/local-request.sh load
	$(K) get hpa jevegis
	$(K) wait --for=jsonpath='{.status.currentReplicas}'=2 hpa/jevegis --timeout=60s

rollback:
	$(H) rollback jevegis $(or $(REVISION),0) --wait --timeout 3m
	$(K) rollout status deployment/jevegis --timeout=90s

cluster-down:
	kind delete cluster --name $(CLUSTER)
