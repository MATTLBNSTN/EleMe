// One-off helper: mint a sealed session cookie for an existing user so we can
// curl an auth-gated page (e.g. /profile/setup) during verification. Reads
// SESSION_SECRET from .env.local; user id defaults to 1 (override via argv).
// Prints the sealed cookie value to stdout.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { sealData } from "iron-session";

for (const line of readFileSync(resolve(process.cwd(), ".env.local"), "utf8").split("\n")) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) process.env[m[1]] = m[2];
}
const pw = process.env.SESSION_SECRET;
if (!pw || pw.length < 32) {
  console.error("SESSION_SECRET missing or <32 chars in .env.local");
  process.exit(1);
}
const userId = Number(process.argv[2] ?? 1);

(async () => {
  const sealed = await sealData(
    { userId },
    { password: pw, ttl: 60 * 60 * 24 * 30 },
  );
  console.log(sealed);
})();
