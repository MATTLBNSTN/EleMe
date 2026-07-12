import { cookies } from "next/headers";
import { sealData, unsealData } from "iron-session";

export interface SessionData {
  userId: number;
}

const COOKIE_NAME = "thelook_session";
const TTL_SECONDS = 60 * 60 * 24 * 30; // 30 days

function sealPassword(): string {
  const pw = process.env.SESSION_SECRET;
  if (!pw || pw.length < 32) {
    throw new Error(
      "SESSION_SECRET must be set to a 32+ char string in .env.local",
    );
  }
  return pw;
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: TTL_SECONDS,
  };
}

/** Read the current session. Safe in Server Components, Route Handlers, Server Actions. */
export async function getSession(): Promise<SessionData | null> {
  const store = await cookies();
  const sealed = store.get(COOKIE_NAME)?.value;
  if (!sealed) return null;
  try {
    const data = (await unsealData(sealed, {
      password: sealPassword(),
      ttl: TTL_SECONDS,
    })) as SessionData | null;
    return data && typeof data.userId === "number" ? data : null;
  } catch {
    return null;
  }
}

/** Create or refresh a session. Only call from a Server Action or Route Handler. */
export async function setSession(userId: number): Promise<void> {
  const store = await cookies();
  const sealed = await sealData({ userId }, {
    password: sealPassword(),
    ttl: TTL_SECONDS,
  });
  store.set(COOKIE_NAME, sealed, cookieOptions());
}

/** Destroy the session. Only call from a Server Action or Route Handler. */
export async function destroySession(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE_NAME);
}

/** Require a session or throw a redirect sentinel. Returns the user id. */
export async function requireSession(): Promise<number> {
  const session = await getSession();
  if (!session) throw new Error("UNAUTHORIZED");
  return session.userId;
}
