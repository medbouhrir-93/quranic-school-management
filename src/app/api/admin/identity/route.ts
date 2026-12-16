import { getAqUser } from "@/lib/ahl-alquran/auth";
import { getCurrentUser } from "@/lib/auth";
import { holdsPermission } from "@/lib/server-permissions";
import { emailTaken, listAccounts, revokeAccountSessions, setAccountStatus, type IdentitySchool } from "@/lib/identity-store";
import { isAccountStatus } from "@/lib/identity";

/**
 * V5-6.74 — Les comptes et leurs accès, côté serveur.
 *
 * Une seule route pour les deux écoles, parce que la question est la même :
 * « qui peut entrer, et depuis quand n'est-il pas entré ? ». Ce qui diffère est
 * **qui a le droit de demander** :
 *
 *   · Otrojah : le droit `school.staff` (« gérer le personnel ») ;
 *   · Ahl Al-Quran : la direction, dont c'est déjà la règle pour ses comptes.
 *
 * Aucune de ces réponses ne vient du nom du rôle côté Otrojah : c'est le droit
 * accordé dans l'école qui décide, comme depuis le 6.72.
 */

export const dynamic = "force-dynamic";

function schoolOf(value: unknown): IdentitySchool | null {
  return value === "otrojah" || value === "ahl-alquran" ? value : null;
}

async function authorize(school: IdentitySchool) {
  if (school === "ahl-alquran") {
    const user = await getAqUser();
    if (!user) return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
    if (user.role !== "admin") return { error: Response.json({ error: "Administrator access required." }, { status: 403 }) };
    return { actor: { id: user.id, role: user.role } };
  }
  const user = await getCurrentUser();
  if (!user) return { error: Response.json({ error: "Unauthorized" }, { status: 401 }) };
  if (!(await holdsPermission(user, "otrojah", "school.staff"))) {
    return { error: Response.json({ error: "Only staff managers can change access.", permission: "school.staff" }, { status: 403 }) };
  }
  return { actor: { id: user.id, role: user.role } };
}

export async function GET(request: Request) {
  const url = new URL(request.url);
  const school = schoolOf(url.searchParams.get("school"));
  if (!school) return Response.json({ error: "Unknown school." }, { status: 400 });

  const auth = await authorize(school);
  if (auth.error) return auth.error;

  const accounts = await listAccounts(school);
  return Response.json({ school, accounts });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    school?: string; action?: string; userId?: number; status?: string; reason?: string;
  };
  const school = schoolOf(body.school);
  if (!school) return Response.json({ error: "Unknown school." }, { status: 400 });

  const auth = await authorize(school);
  if (auth.error) return auth.error;
  const userId = Number(body.userId);
  if (!Number.isSafeInteger(userId) || userId <= 0) return Response.json({ error: "A valid account id is required." }, { status: 400 });

  if (body.action === "suspend" || body.action === "activate") {
    const status = body.action === "suspend" ? "suspended" : "active";
    const result = await setAccountStatus({ school, userId, status, reason: body.reason ?? null, actor: auth.actor });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ ...result, accounts: await listAccounts(school) });
  }

  if (body.action === "revoke-sessions") {
    const result = await revokeAccountSessions({ school, userId, actor: auth.actor });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ ...result, accounts: await listAccounts(school) });
  }

  if (body.action === "set-status") {
    if (!isAccountStatus(body.status)) return Response.json({ error: "Unknown account status." }, { status: 400 });
    const result = await setAccountStatus({ school, userId, status: body.status, reason: body.reason ?? null, actor: auth.actor });
    if (!result.ok) return Response.json({ error: result.error }, { status: result.status });
    return Response.json({ ...result, accounts: await listAccounts(school) });
  }

  if (body.action === "check-email") {
    // Utilisé par les formulaires de création avant l'envoi : l'utilisateur
    // apprend que l'adresse est prise en lisant une phrase, pas une erreur SQL.
    const email = String((body as { email?: string }).email ?? "");
    if (!email) return Response.json({ error: "An email is required." }, { status: 400 });
    return Response.json({ email, taken: await emailTaken(school, email, Number(body.userId) || null) });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}
