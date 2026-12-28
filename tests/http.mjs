import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const { METRICS_TOKEN } = parseEnv(readFileSync(".env.fixture", "utf8"));
const base = "http://127.0.0.1:" + (process.env.LOCAL_PORT || 4950);
async function call(path, status, { key, body, method } = {}) {
  const response = await fetch(new URL(path, base), {
    signal: AbortSignal.timeout(5000),
    redirect: "error",
    method: method ?? (body ? "POST" : "GET"),
    headers: {
      ...(body && { "Content-Type": "application/json" }),
      ...(key && { Authorization: `Bearer ${key}` }),
    },
    body: body && JSON.stringify(body),
  });
  assert.equal(response.status, status, `${path} returned ${response.status}, expected ${status}`);
  return response;
}

assert.equal((await (await call("/api/health", 200)).json()).service, "jevegis");
assert.equal((await (await call("/api/ready", 200)).json()).status, "ready");
await call("/api/metrics", 401);
await call("/api/metrics", 200, { key: METRICS_TOKEN });
const cors = await call("/api/v1/scan", 204, { method: "OPTIONS" });
assert.match(cors.headers.get("access-control-allow-headers"), /Authorization/);
await call("/api/v1/scan", 401, { body: {} });
console.log("Health, readiness, protected telemetry, CORS and missing-key rejection passed");

const typesafeApiKey = "apikey_" + randomBytes(18).toString("hex");
const issuance = await call("/api/keys", 200, {
  body: { email: `${randomUUID()}@example.invalid`, typesafeApiKey },
});
const { apiKey: key } = await issuance.json();
assert.ok(key?.startsWith("jevegis_live_"));
await call("/api/v1/scan", 400, { key, body: { direction: "other" } });
const blocked = await (await call("/api/v1/scan", 200, { key, body: { text: "fixture-block" } })).json();
assert.equal(blocked.model, "local-fixture");
assert.equal(blocked.verdict, "block");
assert.ok(blocked.reasons.includes("prompt_injection"));
const body = { text: "fixture-benign" };
const allowed = await (await call("/api/v1/moderate", 200, { key, body })).json();
assert.equal(allowed.verdict, "allow");
console.log("Key issuance, linked credentials, input checks, blocking and moderation passed");

// Exercises durable quota queries and the log inserts the real routes issue.
for (let i = 2; i < 20; i++) await call("/api/v1/scan", 200, { key, body });
const limited = await call("/api/v1/scan", 429, { key, body });
assert.equal(limited.headers.get("retry-after"), "60");
const metrics = await (await call("/api/metrics", 200, { key: METRICS_TOKEN })).text();
assert.match(metrics, /jevegis_request_seconds_count\{[^}]*status="429"/);
assert.match(metrics, /jevegis_inference_seconds_count\{[^}]*verdict="block"/);
assert.match(metrics, /jevegis_tokens_total\{direction="input"\} [1-9]/);
for (const value of [key, typesafeApiKey, METRICS_TOKEN, body.text, "fixture-block"]) {
  assert.ok(!metrics.includes(value), "Unexpected sensitive label");
}
console.log("20 successful scans, quota rejection, retry header and low-cardinality metrics passed");
