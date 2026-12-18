import { randomBytes } from "crypto";
import { getPlatformIdentity, getSchoolLegacyId } from "@/lib/platform/session";
import { appendSessionToPath, hashSchoolPassword, verifySchoolPassword } from "@/lib/school-auth-common";
import { cookies } from "next/headers";
import { and, eq } from "drizzle-orm";
import { db } from "@/db";
import { sessions, users } from "@/db/schema";
import type { Role, User } from "@/lib/types";
import { isLocale } from "@/i18n/locales";

const COOKIE_NAME = "noor_session";

/**
 * Embedded previews can block cookies and localStorage entirely, so the session
 * token travels in the URL. Every internal redirect must preserve it, otherwise
 * the user is bounced back to /login even though they are signed in.
 */
export function sessionPath(path: string, token?: string | null) {
  return appendSessionToPath(path, token);
}

export function hashPassword(password: string) {
  return hashSchoolPassword(password);
}

export function verifyPassword(password: string, stored: string) {
  return verifySchoolPassword(password, stored);
}

export async function getCurrentUser(_tokenOverride?: string | null): Promise<User | null> {
  const identity = await getPlatformIdentity();
  if (identity) {
    const legacyId = await getSchoolLegacyId("otrojah");
    if (legacyId === null) return null;
    const [row] = await db.select({ id: users.id, name: users.name, email: users.email, role: users.role, phone: users.phone, language: users.language }).from(users).where(eq(users.id, legacyId)).limit(1);
    if (!row) return null;
    // V1 comptes — une clé temporaire n'ouvre pas l'école : tant que
    // `must_change_password` est vrai, le compte existe mais n'entre pas.
    // Seul `/changer-mot-de-passe`, qui passe par l'identité plateforme, reste
    // ouvert. La lecture tolère une base sans migration 0035 : sans la colonne,
    // rien ne change au comportement d'avant.
    const flag = await db
      .select({ must: users.mustChangePassword })
      .from(users)
      .where(eq(users.id, row.id))
      .limit(1)
      .catch(() => [{ must: false }]);
    if (flag[0]?.must) return null;
    return { ...row, role: row.role as Role, language: isLocale(row.language) ? row.language : "en" };
  }
  return null;
}

/**
 * V5-6.74 — Une connexion réussie laisse une trace, et active un compte invité.
 *
 * L'appel est fait ici, à la création de la session, parce que c'est le seul
 * endroit qui soit certain : `getCurrentUser` passe à chaque requête, et écrire
 * à chaque requête remplirait le journal pour rien.
 */
async function markSignIn(userId: number) {
  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId)).catch(() => undefined);
  await db.update(users).set({ status: "active" }).where(and(eq(users.id, userId), eq(users.status, "invited"))).catch(() => undefined);
}

export async function createSession(userId: number) {
  const token = randomBytes(32).toString("hex");
  const expiresAt = new Date(Date.now() + 30 * 86400000);
  await db.insert(sessions).values({ token, userId, expiresAt });
  await markSignIn(userId);
  const cookieStore = await cookies();
  // The preview environment can be served over plain HTTP inside an iframe, so a
  // Secure cookie is dropped and users bounce back to /login. Keep it non-secure
  // and pair it with a header-based token fallback in the client.
  cookieStore.set(COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    expires: expiresAt,
    path: "/",
  });
  return token;
}

export async function destroySession() {
  const cookieStore = await cookies();
  const token = cookieStore.get(COOKIE_NAME)?.value;
  if (token) await db.delete(sessions).where(eq(sessions.token, token));
  cookieStore.delete(COOKIE_NAME);
}

