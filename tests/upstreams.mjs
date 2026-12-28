// In-memory subset of two HTTP contracts for a disposable local network only.
// No login, disk writes, model calls or request logging. Never expose this port.
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const keys = new Map();
const hits = [];
const scans = [];
const validated = new Set();
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!secret) throw new Error("Missing fixture credential");

const server = createServer(async (request, response) => {
  const url = new URL(request.url, "http://localhost");
  const { pathname: path, searchParams: query } = url;
  const send = (status, value, headers = {}) => {
    response.writeHead(status, { "content-type": "application/json", ...headers });
    response.end(JSON.stringify(value));
  };
  const count = (n) => send(200, null, { "content-range": `*/${n}` });
  const method = request.method;
  const auth = request.headers.authorization;
  const eq = (field) => query.get(field)?.slice("eq.".length);
  const since = () => Date.parse(query.get("created_at")?.slice("gte.".length));
  if (path === "/health") return send(200, { status: "ok" });
  try {
    let raw = "";
    for await (const chunk of request) raw += chunk;
    const body = raw ? JSON.parse(raw) : {};
    if (path === "/v1/systemone" && method === "POST") {
      if (body.questions.nonempty) validated.add(auth);
      if (!validated.has(auth) && auth !== `Bearer ${process.env.TYPESAFE_API_KEY}`) return send(401);
      const answers = {};
      for (const [name, question] of Object.entries(body.questions)) {
        const flagged = name === "prompt_injection" && body.state.user_message === "fixture-block";
        if (question.type === "noul") answers[name] = { type: "noul", noul: flagged ? 0.98 : 0.01 };
        if (question.type === "choice") answers[name] = { type: "choice", choice: "benign", confidence: 1 };
        if (question.type === "score") answers[name] = { type: "score", score: 0, confidence: 1 };
      }
      return send(200, { answers, model: "local-fixture", usage: { input_tokens: 7, output_tokens: 3 } });
    }
    if (request.headers.apikey !== secret) return send(401);
    if (path === "/rest/v1/api_keys") {
      if (method === "HEAD") return count([...keys.values()].filter(k => k.owner_email === eq("owner_email")).length);
      if (method === "POST") {
        keys.set(body.key_hash, { ...body, id: randomUUID() });
        return send(201);
      }
      if (method === "GET") {
        const key = keys.get(eq("key_hash"));
        return send(200, key ? [key] : []);
      }
      if (method === "PATCH") return send(204);
    }
    if (path === "/rest/v1/scans" || path === "/rest/v1/demo_hits") {
      const [log, field] = path.endsWith("scans") ? [scans, "api_key_id"] : [hits, "ip_hash"];
      if (method === "HEAD") return count(log.filter(row => row.id === eq(field) && row.time >= since()).length);
      if (method === "POST") {
        if ("text" in body || "messages" in body) return send(400);
        log.push({ id: body[field], time: Date.now() });
        return send(201);
      }
    }
    return send(404);
  } catch {
    return send(400);
  }
}).listen(9401, "0.0.0.0");

process.on("SIGTERM", () => server.close());
