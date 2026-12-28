import { timingSafeEqual } from "node:crypto";
import { metrics } from "@/lib/metrics";

export const runtime = "nodejs";

export async function GET(request: Request) {
  if (!metrics) return new Response(null, { status: 404 });
  const header = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from(`Bearer ${process.env.METRICS_TOKEN}`);
  if (header.length !== expected.length || !timingSafeEqual(header, expected)) {
    return new Response(null, { status: 401, headers: { "WWW-Authenticate": "Bearer" } });
  }
  return new Response(await metrics.registry.metrics(), {
    headers: { "Content-Type": metrics.registry.contentType, "Cache-Control": "private, no-store" },
  });
}
