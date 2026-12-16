"use client";

import { useEffect, useMemo, useState } from "react";
import { ChevronDown, Download, FileUp, HeartHandshake, Link2, LoaderCircle, Plus, Search, UserPlus, Users } from "lucide-react";
import { Badge, Button, EmptyState, Modal, SectionHeading } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import { authFetch } from "@/lib/client-session";
import { downloadCsv } from "@/lib/utils";
import { FAMILY_COLUMNS, FAMILY_TEMPLATE_ROWS, GUARDIAN_ROLES, type GuardianRole } from "@/lib/families";
import { familyTemplateCsv } from "@/lib/family-csv";
import { FamilyBillingPanel } from "@/components/families/family-billing-panel";
import { useGrantedPermissions } from "@/lib/use-granted-permissions";
import type { FamilyRowView } from "@/lib/family-store";

/**
 * V5-6.75 — « Familles », dans l'annuaire des élèves.
 *
 * Le panneau ne crée ni écran ni onglet : il vit **sous** le répertoire des
 * élèves, là où la question se pose (« cette fratrie, c'est une famille ou
 * trois inscriptions ? »). Quatre gestes, et rien de plus :
 *
 *   · **créer une famille** — un nom, un tuteur, des enfants ;
 *   · **ajouter un tuteur** — le second parent, la grand-mère, le tuteur légal ;
 *   · **lier un compte Ahl Al-Quran** — la famille existe des deux côtés ;
 *   · **importer un fichier** — relu avant d'être appliqué, ligne par ligne.
 *
 * Ce que le panneau dit à voix haute, et que personne ne disait avant : quelle
 * famille est **injoignable** (aucun téléphone, aucune adresse), laquelle n'a
 * **aucun enfant** rattaché, et laquelle n'a **qu'un seul tuteur** alors que
 * deux parents existent.
 */

type StudentOption = { id: number; name: string; admissionNo: string; familyId: number | null };
type AqOption = { id: number; name: string; email: string };

/**
 * Les quatre liens de parenté. Traduits, comme tout le reste : un panneau
 * français au milieu d'un écran arabe est le défaut le plus visible d'une
 * plateforme trilingue.
 */
const ROLE_KEY: Record<GuardianRole, string> = {
  father: "Father",
  mother: "Mother",
  guardian: "Legal guardian",
  other: "Other",
};

export function FamilyPanel({ students, role }: { students: StudentOption[]; role?: string }) {
  const { t } = useI18n();
  // Le droit de toucher à l'argent se lit sur la même source que partout
  // ailleurs (`/api/admin/roles`), et la route le revérifie de toute façon.
  const { allows } = useGrantedPermissions(role ?? "admin", "otrojah");
  const peutFacturer = allows("finance.edit");
  const [families, setFamilies] = useState<FamilyRowView[] | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [recherche, setRecherche] = useState("");
  const [ouvertes, setOuvertes] = useState<number[]>([]);
  const [creation, setCreation] = useState(false);
  const [tuteurPour, setTuteurPour] = useState<FamilyRowView | null>(null);
  const [aqPour, setAqPour] = useState<FamilyRowView | null>(null);
  const [importOuvert, setImportOuvert] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  async function charger() {
    try {
      const reponse = await authFetch("/api/admin/families?school=otrojah");
      const charge = await reponse.json().catch(() => ({}));
      if (!reponse.ok) throw new Error(charge?.error ?? "Chargement impossible");
      setFamilies(Array.isArray(charge.families) ? (charge.families as FamilyRowView[]) : []);
      setErreur(null);
    } catch (error) {
      setFamilies([]);
      setErreur(error instanceof Error ? error.message : "Chargement impossible");
    }
  }

  // Le chargement suit le motif des autres panneaux du projet (rôles, comptes) :
  // une fonction asynchrone appelée dans l'effet, et un drapeau `active` pour ne
  // pas écrire dans un composant démonté. Jamais de `setState` synchrone ici.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const reponse = await authFetch("/api/admin/families?school=otrojah");
        const charge = await reponse.json().catch(() => ({}));
        if (!active) return;
        if (!reponse.ok) {
          setErreur(charge?.error ?? "Chargement impossible");
          setFamilies([]);
          return;
        }
        setFamilies(Array.isArray(charge.families) ? (charge.families as FamilyRowView[]) : []);
        setErreur(null);
      } catch {
        if (active) {
          setFamilies([]);
          setErreur("Chargement impossible");
        }
      }
    })();
    return () => { active = false; };
  }, []);

  const visibles = useMemo(() => {
    if (!families) return [];
    const q = recherche.trim().toLowerCase();
    if (!q) return families;
    return families.filter((famille) =>
      `${famille.name} ${famille.code} ${famille.guardians.map((g) => `${g.name} ${g.phone ?? ""} ${g.email ?? ""}`).join(" ")} ${famille.students.map((s) => `${s.name} ${s.admissionNo}`).join(" ")}`
        .toLowerCase()
        .includes(q),
    );
  }, [families, recherche]);

  const sansFamille = students.filter((student) => student.familyId === null);

  async function envoyer(corps: Record<string, unknown>) {
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(corps),
    });
    const charge = await reponse.json().catch(() => ({}));
    return { ok: reponse.ok, charge };
  }

  function basculer(id: number) {
    setOuvertes((courantes) => (courantes.includes(id) ? courantes.filter((x) => x !== id) : [...courantes, id]));
  }

  const panneauxFermes = families !== null && !families.length;

  return (
    <section className="card p-5 sm:p-6">
      <SectionHeading
        eyebrow={t("Admissions & progress")}
        title={t("Families")}
        description={t("A family groups the guardians and the children who live under the same roof. One code to say it, one place to find it.")}
        action={
          <>
            <Button size="sm" variant="secondary" onClick={() => setImportOuvert(true)}><FileUp size={13} />{t("Import families")}</Button>
            <Button size="sm" onClick={() => setCreation(true)}><Plus size={14} />{t("New family")}</Button>
          </>
        }
      />

      {message && <p className="mb-3 rounded-xl border border-[#d7e2d3] bg-[#f0f5ec] px-3 py-2 text-[11px] text-forest-900">{message}</p>}
      {erreur && <p className="mb-3 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="relative flex-1 min-w-[220px]">
          <Search size={15} className="absolute start-3.5 top-3 text-[#929b93]" />
          <input className="input ps-10" placeholder={t("Search a family, a guardian, an admission number…")} value={recherche} onChange={(event) => setRecherche(event.target.value)} />
        </div>
        <span className="text-[10px] text-[#879189]">{t("{count} families", { count: families?.length ?? 0 })}</span>
        <span className="text-[10px] text-[#879189]">·</span>
        <span className="text-[10px] text-[#879189]">{t("{count} learners without a family", { count: sansFamille.length })}</span>
      </div>

      {families === null && <p className="flex items-center gap-2 text-[11px] text-[#879189]"><LoaderCircle size={14} className="animate-spin" />{t("Loading families…")}</p>}

      {panneauxFermes && (
        <EmptyState
          icon={HeartHandshake}
          title={t("No family yet")}
          description={t("Import the families you already know, or create one from the learners of this school.")}
        />
      )}

      <div className="space-y-2">
        {visibles.map((famille) => {
          const ouverte = ouvertes.includes(famille.id);
          const manques: string[] = [];
          if (!famille.guardians.length) manques.push(t("no guardian"));
          if (famille.summary.unreachable) manques.push(t("no phone or email"));
          if (!famille.students.length) manques.push(t("no child attached"));
          if (famille.guardians.length === 1 && famille.students.length > 1) manques.push(t("single guardian for several children"));
          return (
            <article key={famille.id} className="rounded-2xl border border-[#e4e8e0] bg-white">
              <button type="button" onClick={() => basculer(famille.id)} className="flex w-full items-center gap-3 px-4 py-3 text-start">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-[#eaf1e6] text-forest-700"><Users size={16} /></span>
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-semibold">{famille.name}</span>
                    <span className="rounded-md bg-[#f2f4ef] px-1.5 py-0.5 text-[9px] font-semibold tracking-wide text-[#6d7a70]">{famille.code}</span>
                    {famille.aqLinks > 0 && <Badge tone="green">{t("Ahl Al-Quran link")}</Badge>}
                    {manques.length > 0 && <span className="rounded-md bg-[#fdf1e7] px-1.5 py-0.5 text-[9px] font-semibold text-[#986236]">{manques.join(" · ")}</span>}
                  </span>
                  <span className="mt-1 block text-[10px] text-[#879189]">
                    {t("{g} guardian(s) · {s} child(ren)", { g: famille.guardians.length, s: famille.students.length })}
                    {famille.summary.primaryGuardian ? ` · ${t("main contact:")} ${famille.summary.primaryGuardian}` : ""}
                  </span>
                </span>
                <ChevronDown size={15} className={ouverte ? "rotate-180 text-[#879189] transition" : "text-[#879189] transition"} />
              </button>

              {ouverte && (
                <div className="border-t border-[#eef1eb] px-4 py-3">
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">{t("Children")}</p>
                      <div className="mt-1.5 space-y-1">
                        {famille.students.length ? famille.students.map((enfant) => (
                          <p key={enfant.id} className="flex items-center justify-between rounded-lg bg-[#f7f9f4] px-2.5 py-1.5 text-[11px]">
                            <span>{enfant.name}</span>
                            <span className="text-[9px] text-[#929b93]">{enfant.admissionNo} · {enfant.level}</span>
                          </p>
                        )) : <p className="text-[11px] text-[#879189]">{t("No child attached to this family yet.")}</p>}
                      </div>
                    </div>
                    <div>
                      <p className="text-[9px] font-bold uppercase tracking-[.12em] text-[#939c94]">{t("Guardians")}</p>
                      <div className="mt-1.5 space-y-1">
                        {famille.guardians.length ? famille.guardians.map((tuteur) => (
                          <p key={tuteur.id} className="rounded-lg bg-[#f7f9f4] px-2.5 py-1.5 text-[11px]">
                            <span className="flex items-center justify-between">
                              <span className="font-semibold">{tuteur.name}</span>
                              <span className="text-[9px] text-[#929b93]">{t(ROLE_KEY[tuteur.role])}{tuteur.isPrimary ? ` · ${t("main")}` : ""}</span>
                            </span>
                            <span className="mt-0.5 block text-[9px] text-[#879189]">
                              {tuteur.phone ?? "—"} · {tuteur.email ?? "—"}
                              {tuteur.studentIds.length ? ` · ${t("covers")} ${tuteur.studentIds.length} ${t("child(ren)")}` : ` · ${t("covers the whole family")}`}
                            </span>
                          </p>
                        )) : <p className="text-[11px] text-[#879189]">{t("No guardian recorded.")}</p>}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        <Button size="sm" variant="secondary" onClick={() => setTuteurPour(famille)}><UserPlus size={12} />{t("Add a guardian")}</Button>
                        <Button size="sm" variant="ghost" onClick={() => setAqPour(famille)}><Link2 size={12} />{t("Ahl Al-Quran account")}</Button>
                      </div>
                    </div>
                  </div>
                  {/* V5-6.76 — l'argent de la famille, dans la famille. */}
                  <FamilyBillingPanel
                    familyId={famille.id}
                    familyName={famille.name}
                    familyCode={famille.code}
                    autres={(families ?? []).filter((autre) => autre.id !== famille.id && autre.status !== "archived").map((autre) => ({ id: autre.id, name: autre.name, code: autre.code }))}
                    peutModifier={peutFacturer}
                    onChanged={async (texte) => { setMessage(texte); await charger(); }}
                  />
                </div>
              )}
            </article>
          );
        })}
      </div>

      <CreationModal
        open={creation}
        onClose={() => setCreation(false)}
        students={students}
        onDone={async (texte) => { setCreation(false); setMessage(texte); await charger(); }}
      />
      <GuardianModal
        famille={tuteurPour}
        onClose={() => setTuteurPour(null)}
        onDone={async (texte) => { setTuteurPour(null); setMessage(texte); await charger(); }}
      />
      <AqLinkModal
        famille={aqPour}
        onClose={() => setAqPour(null)}
        envoyer={envoyer}
        onDone={async (texte) => { setAqPour(null); setMessage(texte); await charger(); }}
      />
      <ImportModal
        open={importOuvert}
        onClose={() => setImportOuvert(false)}
        onDone={async (texte) => { setImportOuvert(false); setMessage(texte); await charger(); }}
      />
    </section>
  );
}

function CreationModal({ open, onClose, students, onDone }: { open: boolean; onClose: () => void; students: StudentOption[]; onDone: (texte: string) => Promise<void> }) {
  const { t } = useI18n();
  const [nom, setNom] = useState("");
  const [tuteur, setTuteur] = useState("");
  const [role, setRole] = useState<GuardianRole>("father");
  const [telephone, setTelephone] = useState("");
  const [courriel, setCourriel] = useState("");
  const [enfants, setEnfants] = useState<number[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [duplicate, setDuplicate] = useState<{ familyName: string; message: string } | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre(force = false) {
    setEnvoi(true);
    setErreur(null);
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "create", name: nom, guardianName: tuteur, role, phone: telephone, email: courriel, studentIds: enfants, force }),
    });
    const charge = await reponse.json().catch(() => ({}));
    setEnvoi(false);
    if (reponse.status === 409 && charge?.duplicate) {
      setDuplicate({ familyName: charge.duplicate.familyName, message: charge.error });
      return;
    }
    if (!reponse.ok) { setErreur(charge?.error ?? t("Could not create the family.")); return; }
    const texte = `${t("Family created:")} ${charge.code}`;
    setNom(""); setTuteur(""); setTelephone(""); setCourriel(""); setEnfants([]); setDuplicate(null);
    await onDone(texte);
  }

  return (
    <Modal open={open} onClose={onClose} title={t("New family")} description={t("A name, one guardian, and the children who belong to this family.")} size="lg">
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[11px] font-semibold">{t("Family name")}<input className="input mt-1" value={nom} onChange={(event) => setNom(event.target.value)} placeholder={t("Family Haddad")} /></label>
        <label className="text-[11px] font-semibold">{t("Main guardian")}<input className="input mt-1" value={tuteur} onChange={(event) => setTuteur(event.target.value)} placeholder={t("Samir Haddad")} /></label>
        <label className="text-[11px] font-semibold">{t("Relationship")}
          <select className="input mt-1" value={role} onChange={(event) => setRole(event.target.value as GuardianRole)}>
            {GUARDIAN_ROLES.map((valeur) => <option key={valeur} value={valeur}>{t(ROLE_KEY[valeur])}</option>)}
          </select>
        </label>
        <label className="text-[11px] font-semibold">{t("Phone")}<input className="input mt-1" value={telephone} onChange={(event) => setTelephone(event.target.value)} placeholder="+1 514 555 0142" /></label>
        <label className="text-[11px] font-semibold sm:col-span-2">{t("Email")}<input className="input mt-1" value={courriel} onChange={(event) => setCourriel(event.target.value)} placeholder="famille@exemple.ca" /></label>
      </div>

      <p className="mt-4 text-[11px] font-semibold">{t("Children of this family")}</p>
      <div className="scroll-thin mt-1.5 max-h-52 space-y-1 overflow-y-auto rounded-xl border border-[#e6ebe2] p-2">
        {students.length ? students.map((student) => (
          <label key={student.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-[11px] hover:bg-[#f6f8f3]">
            <input
              type="checkbox"
              checked={enfants.includes(student.id)}
              onChange={(event) => setEnfants((actuels) => event.target.checked ? [...actuels, student.id] : actuels.filter((id) => id !== student.id))}
            />
            <span className="flex-1">{student.name}</span>
            <span className="text-[9px] text-[#929b93]">{student.admissionNo}{student.familyId ? ` · ${t("already in a family")}` : ""}</span>
          </label>
        )) : <p className="p-2 text-[11px] text-[#879189]">{t("No learner to attach.")}</p>}
      </div>

      {duplicate && (
        <div className="mt-3 rounded-xl border border-[#f0dcc0] bg-[#fdf7ec] p-3 text-[11px] text-[#8a6320]">
          <p>{duplicate.message}</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" variant="secondary" onClick={() => setDuplicate(null)}>{t("Change the contact")}</Button>
            <Button size="sm" variant="ghost" onClick={() => soumettre(true)} loading={envoi}>{t("It is a different family — create anyway")}</Button>
          </div>
        </div>
      )}
      {erreur && <p className="mt-3 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
        <Button onClick={() => soumettre(false)} loading={envoi} disabled={!tuteur.trim()}>{t("Create the family")}</Button>
      </div>
    </Modal>
  );
}

function GuardianModal({ famille, onClose, onDone }: { famille: FamilyRowView | null; onClose: () => void; onDone: (texte: string) => Promise<void> }) {
  const { t } = useI18n();
  const [nom, setNom] = useState("");
  const [role, setRole] = useState<GuardianRole>("mother");
  const [telephone, setTelephone] = useState("");
  const [courriel, setCourriel] = useState("");
  const [perimetre, setPerimetre] = useState<number[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  if (!famille) return null;

  async function soumettre() {
    setEnvoi(true);
    setErreur(null);
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "add-guardian", familyId: famille?.id, guardianName: nom, role, phone: telephone, email: courriel, studentIds: perimetre }),
    });
    const charge = await reponse.json().catch(() => ({}));
    setEnvoi(false);
    if (!reponse.ok) { setErreur(charge?.error ?? t("Could not add the guardian.")); return; }
    setNom(""); setTelephone(""); setCourriel(""); setPerimetre([]);
    await onDone(`${t("Guardian added to")} ${famille?.name}`);
  }

  return (
    <Modal open onClose={onClose} title={`${t("Add a guardian")} · ${famille.name}`} description={t("The second parent, a grandparent, a legal guardian. Leave the scope empty to cover the whole family.")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[11px] font-semibold sm:col-span-2">{t("Full name")}<input className="input mt-1" value={nom} onChange={(event) => setNom(event.target.value)} /></label>
        <label className="text-[11px] font-semibold">{t("Relationship")}
          <select className="input mt-1" value={role} onChange={(event) => setRole(event.target.value as GuardianRole)}>
            {GUARDIAN_ROLES.map((valeur) => <option key={valeur} value={valeur}>{t(ROLE_KEY[valeur])}</option>)}
          </select>
        </label>
        <label className="text-[11px] font-semibold">{t("Phone")}<input className="input mt-1" value={telephone} onChange={(event) => setTelephone(event.target.value)} /></label>
        <label className="text-[11px] font-semibold sm:col-span-2">{t("Email")}<input className="input mt-1" value={courriel} onChange={(event) => setCourriel(event.target.value)} /></label>
      </div>
      <p className="mt-4 text-[11px] font-semibold">{t("This guardian covers")}</p>
      <div className="mt-1.5 space-y-1">
        <label className="flex items-center gap-2 text-[11px]"><input type="checkbox" checked={perimetre.length === 0} onChange={() => setPerimetre([])} />{t("The whole family")}</label>
        {famille.students.map((enfant) => (
          <label key={enfant.id} className="flex items-center gap-2 text-[11px]">
            <input
              type="checkbox"
              checked={perimetre.includes(enfant.id)}
              onChange={(event) => setPerimetre((actuel) => event.target.checked ? [...actuel, enfant.id] : actuel.filter((id) => id !== enfant.id))}
            />
            {enfant.name} <span className="text-[9px] text-[#929b93]">{enfant.admissionNo}</span>
          </label>
        ))}
      </div>
      {erreur && <p className="mt-3 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
        <Button onClick={soumettre} loading={envoi} disabled={!nom.trim()}>{t("Add the guardian")}</Button>
      </div>
    </Modal>
  );
}

function AqLinkModal({ famille, onClose, envoyer, onDone }: {
  famille: FamilyRowView | null;
  onClose: () => void;
  envoyer: (corps: Record<string, unknown>) => Promise<{ ok: boolean; charge: { error?: string } }>;
  onDone: (texte: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [comptes, setComptes] = useState<AqOption[] | null>(null);
  const [choix, setChoix] = useState<number | "">("");
  const [tuteur, setTuteur] = useState<number | "">("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);
  const [charge, setCharge] = useState(true);

  // Les comptes Ahl Al-Quran sont lus dans la route du 6.74 : une seule liste
  // d'identités dans la plateforme, jamais une seconde copie.
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const reponse = await authFetch("/api/admin/identity?school=ahl-alquran");
        const corps = await reponse.json().catch(() => ({}));
        if (!active) return;
        const liste = Array.isArray(corps.accounts)
          ? corps.accounts
              .filter((compte: { role: string; status: string }) => compte.role !== "admin" && compte.status !== "suspended")
              .map((compte: { id: number; name: string; email: string }) => ({ id: compte.id, name: compte.name, email: compte.email }))
          : [];
        setComptes(liste);
        setCharge(false);
      } catch {
        if (active) {
          setComptes([]);
          setCharge(false);
        }
      }
    })();
    return () => { active = false; };
  }, []);

  if (!famille) return null;

  async function soumettre() {
    if (!famille || tuteur === "" || choix === "") return;
    setEnvoi(true);
    setErreur(null);
    const resultat = await envoyer({ action: "link-aq", guardianId: tuteur, aqUserId: choix });
    setEnvoi(false);
    if (!resultat.ok) { setErreur(resultat.charge?.error ?? t("Could not link the account.")); return; }
    await onDone(`${t("Ahl Al-Quran account linked to")} ${famille.name}`);
  }

  return (
    <Modal open onClose={onClose} title={`${t("Ahl Al-Quran account")} · ${famille.name}`} description={t("The same family, on both sides of the school. A parent who learns Quran at Ahl Al-Quran and enrols a child at Otrojah keeps one identity.")}>
      <label className="text-[11px] font-semibold">{t("Guardian of this family")}
        <select className="input mt-1" value={tuteur} onChange={(event) => setTuteur(event.target.value === "" ? "" : Number(event.target.value))}>
          <option value="">{t("Choose a guardian")}</option>
          {famille.guardians.map((g) => <option key={g.id} value={g.id}>{g.name}{g.aqUserId ? ` · ${t("already linked")}` : ""}</option>)}
        </select>
      </label>
      <label className="mt-3 block text-[11px] font-semibold">{t("Ahl Al-Quran account")}
        <select className="input mt-1" value={choix} onChange={(event) => setChoix(event.target.value === "" ? "" : Number(event.target.value))} disabled={!comptes}>
          <option value="">{charge ? t("Loading…") : t("Choose an account")}</option>
          {(comptes ?? []).map((compte) => <option key={compte.id} value={compte.id}>{compte.name} · {compte.email}</option>)}
        </select>
      </label>
      {comptes && !comptes.length && <p className="mt-2 text-[11px] text-[#879189]">{t("No Ahl Al-Quran account matches.")}</p>}
      {erreur && <p className="mt-3 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
        <Button onClick={soumettre} loading={envoi} disabled={tuteur === "" || choix === ""}>{t("Link the account")}</Button>
      </div>
    </Modal>
  );
}

function ImportModal({ open, onClose, onDone }: { open: boolean; onClose: () => void; onDone: (texte: string) => Promise<void> }) {
  const { t } = useI18n();
  const [texte, setTexte] = useState("");
  const [apercu, setApercu] = useState<{ counts: { new: number; duplicate: number; rejected: number }; entries: { line: number; status: string; familyName: string; guardianName?: string }[] } | null>(null);
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function apercevoir() {
    setErreur(null);
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "import-preview", csv: texte }),
    });
    const charge = await reponse.json().catch(() => ({}));
    if (!reponse.ok) { setErreur(charge?.error ?? t("Could not read the file.")); return; }
    setApercu(charge.plan);
  }

  async function appliquer() {
    setEnvoi(true);
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "import-apply", csv: texte }),
    });
    const charge = await reponse.json().catch(() => ({}));
    setEnvoi(false);
    if (!reponse.ok) { setErreur(charge?.error ?? t("Could not import the file.")); return; }
    const bilan = charge.outcome as { created: number; linked: number; rejected: number };
    await onDone(`${t("Import done:")} ${bilan.created} ${t("family(ies) created")}, ${bilan.linked} ${t("guardian(s) attached")}, ${bilan.rejected} ${t("line(s) rejected")}.`);
  }

  return (
    <Modal open={open} onClose={onClose} title={t("Import families")} description={t("One line per guardian. Children are given by admission number, separated by semicolons. Nothing is written until you apply.")} size="lg">
      <div className="flex flex-wrap gap-2">
        <Button size="sm" variant="secondary" onClick={() => downloadCsv("familles-modele.csv", FAMILY_TEMPLATE_ROWS)}><Download size={13} />{t("Download the template")}</Button>
        <label className="inline-flex h-9 cursor-pointer items-center gap-2 rounded-xl border border-[#dfe5dc] bg-white px-3 text-xs font-semibold text-forest-900">
          <FileUp size={13} />{t("Choose a CSV file")}
          <input
            type="file"
            accept=".csv,text/csv,text/plain"
            className="hidden"
            onChange={async (event) => {
              const fichier = event.target.files?.[0];
              if (!fichier) return;
              setTexte(await fichier.text());
              setApercu(null);
            }}
          />
        </label>
      </div>
      <textarea
        className="input mt-3 h-40 font-mono text-[10px]"
        placeholder={familyTemplateCsv(FAMILY_TEMPLATE_ROWS)}
        value={texte}
        onChange={(event) => { setTexte(event.target.value); setApercu(null); }}
      />
      <p className="mt-1 text-[9px] text-[#879189]">{t("Columns:")} {FAMILY_COLUMNS.join(", ")}</p>

      {apercu && (
        <div className="mt-3 rounded-xl border border-[#e6ebe2] p-3">
          <p className="text-[11px] font-semibold">{t("Before applying")} · {apercu.counts.new} {t("to create")} · {apercu.counts.duplicate} {t("to attach")} · {apercu.counts.rejected} {t("rejected")}</p>
          <div className="scroll-thin mt-2 max-h-40 space-y-1 overflow-y-auto">
            {apercu.entries.map((entree) => (
              <p key={entree.line} className="flex items-center justify-between text-[10px]">
                <span>{t("Line")} {entree.line} · {entree.familyName || "—"}{entree.guardianName ? ` · ${entree.guardianName}` : ""}</span>
                <span className={entree.status === "new" ? "text-forest-700" : entree.status === "duplicate" ? "text-[#986236]" : "text-[#a3412f]"}>{entree.status}</span>
              </p>
            ))}
          </div>
        </div>
      )}
      {erreur && <p className="mt-3 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}

      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
        <Button variant="secondary" onClick={apercevoir} disabled={!texte.trim()}>{t("Read and preview")}</Button>
        <Button onClick={appliquer} loading={envoi} disabled={!apercu}>{t("Apply the import")}</Button>
      </div>
    </Modal>
  );
}
