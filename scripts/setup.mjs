// Never read a developer's .env.local or reuse a real service credential.
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { readFileSync } from "node:fs";

const names = ["TYPESAFE_API_KEY", "SUPABASE_SERVICE_ROLE_KEY", "KEY_ENCRYPTION_SECRET", "METRICS_TOKEN"];
try {
  writeFileSync(".env.fixture", names.map(n => n + "=" + randomBytes(32).toString("hex") + "\n").join(""),
    { mode: 0o600, flag: "wx" });
} catch (err) {
  if (err.code !== "EEXIST") throw err;
  const env = parseEnv(readFileSync(".env.fixture", "utf8"));
  if (names.some(n => !/^[a-f0-9]{64}$/.test(env[n])) || Object.keys(env).length !== names.length) {
    throw new Error("Invalid generated fixture configuration. Move .env.fixture aside and rerun setup.");
  }
}
