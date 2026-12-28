import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// Read a single column's metadata only. Do not spend inference credits on probes.
export async function GET() {
  const unavailable = () => Response.json({ status: "unavailable" }, { status: 503 });
  if (!process.env.TYPESAFE_API_KEY?.trim() || !/^[0-9a-f]{64}$/i.test(process.env.KEY_ENCRYPTION_SECRET ?? "")) {
    return unavailable();
  }
  try {
    const { error } = await supabaseAdmin
      .from("api_keys")
      .select("id", { head: true })
      .limit(1)
      .abortSignal(AbortSignal.timeout(1500));
    if (error) return unavailable();
    return Response.json({ status: "ready" });
  } catch {
    return unavailable();
  }
}
