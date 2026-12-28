// Bounded, loopback-only liveness traffic. Never spends inference credits.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
const seconds = Number(process.env.DURATION || 30);
assert.ok(seconds > 0 && seconds <= 120);
const url = new URL("http://127.0.0.1:" + (process.env.LOCAL_PORT || 4950) + "/api/health");
const start = performance.now();
const latencies = [];
await Promise.all(Array.from({ length: 4 }, async () => {
  while (performance.now() - start < seconds * 1000) {
    const now = performance.now();
    const result = await fetch(url, { signal: AbortSignal.timeout(5000), redirect: "error" });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).service, "jevegis");
    latencies.push(performance.now() - now);
    await sleep(30);
  }
}));
latencies.sort((a, b) => a - b);
console.log(JSON.stringify({
  endpoint: url.pathname,
  requests: latencies.length,
  seconds,
  p95Milliseconds: +latencies[Math.ceil(latencies.length * 0.95) - 1].toFixed(1),
}));
