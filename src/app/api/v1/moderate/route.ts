import { NextResponse } from "next/server";
import { observeRoute } from "@/lib/metrics";
import { authenticate, logScan } from "@/lib/apiAuth";
import { parseEvaluateRequest, runEvaluate } from "@/lib/request";

export const runtime = "nodejs";

export const POST = observeRoute("v1/moderate", async (request) => {
  const auth = await authenticate(request);
  if ("error" in auth) return auth.error;
  const parsed = await parseEvaluateRequest(request, "moderation");
  if ("error" in parsed) return parsed.error;
  const out = await runEvaluate({ ...parsed.input, typesafeApiKey: auth.key.typesafeApiKey });
  if ("error" in out) return out.error;
  await logScan(auth.key.id, "moderation", out.result);
  return NextResponse.json(out.result);
});

export function OPTIONS() {
  return new Response(null, { status: 204 });
}
