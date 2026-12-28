import { Counter, Histogram, Registry } from "@prometheus-io/client";
import type { EvaluateResult } from "./engine";

// Route bundles share this registry in a single long-running Node process.
// Labels are bounded by application constants. Never label by input, ID or key.
function createMetrics() {
  const registry = new Registry();
  const registers = [registry];
  const requests = new Histogram({
    name: "jevegis_request_seconds",
    help: "Scan and moderation POST duration, including authentication and logging",
    registers,
    labelNames: ["route", "status"] as const,
    buckets: [0.01, 0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30],
  });
  const inference = new Histogram({
    name: "jevegis_inference_seconds",
    help: "TypeSafe latency for successful evaluations",
    registers,
    labelNames: ["target", "verdict"] as const,
    buckets: [0.05, 0.1, 0.25, 0.5, 1, 2, 5, 10, 30],
  });
  const tokens = new Counter({
    name: "jevegis_tokens_total",
    help: "Tokens reported by TypeSafe for successful evaluations",
    registers,
    labelNames: ["direction"] as const,
  });
  return { registry, requests, inference, tokens };
}

const shared = globalThis as typeof globalThis & { jevegisMetrics?: ReturnType<typeof createMetrics> };
export const metrics = process.env.METRICS_TOKEN ? (shared.jevegisMetrics ??= createMetrics()) : undefined;

export function observeEvaluation(result: EvaluateResult) {
  if (!metrics) return;
  metrics.inference.observe({ target: result.target, verdict: result.verdict }, result.latency_ms / 1000);
  for (const direction of ["input", "output"] as const) {
    const count = result.usage?.[`${direction}_tokens`];
    if (Number.isFinite(count) && count >= 0) metrics.tokens.inc({ direction }, count);
  }
}

export function observeRoute(
  route: "scan" | "moderate" | "v1/scan" | "v1/moderate",
  handle: (request: Request) => Promise<Response>,
) {
  return async (request: Request) => {
    const start = performance.now();
    let status = 500;
    try {
      const response = await handle(request);
      status = response.status;
      return response;
    } finally {
      metrics?.requests.observe({ route, status }, (performance.now() - start) / 1000);
    }
  };
}
