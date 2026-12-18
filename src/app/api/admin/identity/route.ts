import { getAqUser } from "@/lib/ahl-alquran/auth";
import { getCurrentUser } from "@/lib/auth";
import { holdsPermission, permissionsForSchool } from "@/lib/server-permissions";
import { createAccount, emailTaken, listAccounts, revokeAccountSessions, setAccountStatus, type IdentitySchool } from "@/lib/identity-store";
import { isAccountStatus } from "@/lib/identity";
import { effectivePermissions, listRoles, listTemplates } from "@/lib/roles";
import { validateSchoolAccount } from "@/lib/school-user-validation";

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
  // Le catalogue de rôles, en version légère : le formulaire « Nouveau compte »
  // du panneau y choisit son rôle. Assez pour choisir, pas assez pour en copier
  // la configuration — le détail des droits reste derrière `roles.manage`.
  const roles = school === "otrojah"
    ? (await listRoles(school)).map(({ roleKey, displayName, status, isTemplate }) => ({
        roleKey, displayName: displayName ?? null, status: status ?? "active", isTemplate: isTemplate ?? false,
      }))
    : [];
  return Response.json({ school, accounts, roles });
}

export async function POST(request: Request) {
  const body = (await request.json().catch(() => ({}))) as {
    school?: string; action?: string; userId?: number; status?: string; reason?: string;
  };
  const school = schoolOf(body.school);
  if (!school) return Response.json({ error: "Unknown school." }, { status: 400 });

  const auth = await authorize(school);
  if (auth.error) return auth.error;
  // `create` et `check-email` ne visent pas de compte existant : la validation
  // de l'identifiant ne concerne que les gestes qui portent sur un compte.
  const userId = Number(body.userId);
  const viseUnCompte = body.action === "suspend" || body.action === "activate"
    || body.action === "revoke-sessions" || body.action === "set-status";
  if (viseUnCompte && (!Number.isSafeInteger(userId) || userId <= 0)) {
    return Response.json({ error: "A valid account id is required." }, { status: 400 });
  }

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

  if (body.action === "create") {
    // V1 comptes — l'admin crée le compte, le système crée le mot de passe
    // temporaire. Trois refus avant l'écriture : entrée invalide, rôle
    // inassignable, escalade de droits.
    if (school !== "otrojah") {
      return Response.json({ error: "Account creation is available for the main school only." }, { status: 400 });
    }
    const input = body as { name?: string; email?: string; role?: string; phone?: string; language?: string };
    const compte = validateSchoolAccount(input.name, input.email);
    if (!compte) return Response.json({ error: "A name and a valid email address are required." }, { status: 400 });

    const language = input.language === "fr" || input.language === "ar" || input.language === "en" ? input.language : "en";
    const roleKey = String(input.role ?? "");
    const catalogue = await listRoles("otrojah");
    const role = catalogue.find((r) => r.roleKey === roleKey);
    if (!role) {
      // `listRoles` écarte les modèles — ils se clonent, ils ne s'attribuent
      // pas. Quand la clé déposée est celle d'un modèle, on le dit au lieu de
      // parler de rôle inconnu : le refus est le même, l'explication ne l'est pas.
      const modeles = await listTemplates("otrojah");
      if (modeles.some((m) => m.roleKey === roleKey)) {
        return Response.json({ error: "A template is cloned, never assigned." }, { status: 400 });
      }
      return Response.json({ error: "Unknown role." }, { status: 400 });
    }
    if (role.status === "archived") return Response.json({ error: "An archived role can no longer be assigned." }, { status: 400 });

    // Anti-escalade : on n'offre jamais un droit que l'on ne détient pas soi-même.
    const detenus = await permissionsForSchool("otrojah", auth.actor.role);
    const promis = await effectivePermissions("otrojah", roleKey);
    const exces = promis.filter((permission) => !detenus.includes(permission));
    if (exces.length > 0) {
      return Response.json(
        { error: "You cannot grant rights you do not hold.", reason: "escalation", missing: exces },
        { status: 403 },
      );
    }

    const result = await createAccount({
      school, name: compte.name, email: compte.email, role: roleKey,
      phone: typeof input.phone === "string" && input.phone.trim() ? input.phone.trim() : null,
      language, actor: auth.actor,
    });
    if (!result.ok) return Response.json({ error: result.error, reason: result.reason }, { status: result.status });
    // tempPassword ne part qu'ici, une fois, vers l'écran qui l'affichera.
    return Response.json(
      { ok: true, userId: result.userId, tempPassword: result.tempPassword, accounts: await listAccounts(school) },
      { status: 201 },
    );
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}
