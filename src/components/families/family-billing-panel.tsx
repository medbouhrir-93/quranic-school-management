"use client";

import { useEffect, useState } from "react";
import { BadgeCheck, Coins, HandCoins, LoaderCircle, Merge, Percent, Plus, Receipt, Trash2 } from "lucide-react";
import { Badge, Button, Modal } from "@/components/ui";
import { useI18n } from "@/i18n/provider";
import { authFetch } from "@/lib/client-session";
import { downloadCsv, money } from "@/lib/utils";
import { ADJUSTMENT_KINDS, statementCsvRows, type AdjustmentKind, type FamilyStatement, type DiscountRule } from "@/lib/family-billing";

/**
 * V5-6.76 — L'argent d'une famille, dans le panneau des familles.
 *
 * Pas de nouvel écran, pas de nouvelle entrée : ce bloc s'ouvre **dans** la
 * famille dépliée, sous ses enfants et ses tuteurs. Il répond aux quatre
 * questions qu'une école se pose au comptoir :
 *
 *   · que doit cette famille ce mois-ci, enfant par enfant ?
 *   · quelle remise fratrie s'applique, et à qui ?
 *   · qu'a-t-elle reçu comme allocation, bourse ou crédit ?
 *   · reste-t-il quelque chose à payer — ou au contraire un crédit à reporter ?
 *
 * Le relevé est **recalculé à chaque lecture** : il n'existe aucune copie à
 * rafraîchir, donc aucune occasion qu'il contredise la caisse.
 */

type Props = {
  familyId: number;
  familyName: string;
  familyCode: string;
  /** Autres familles : cibles possibles d'une fusion. */
  autres: { id: number; name: string; code: string }[];
  /** Vrai si l'utilisateur détient `finance.edit` : sinon, lecture seule. */
  peutModifier: boolean;
  onChanged: (message: string) => void | Promise<void>;
};

const KIND_LABEL: Record<AdjustmentKind, string> = {
  allocation: "Allocation",
  credit: "Credit",
  scholarship: "Scholarship",
  sibling_discount: "Sibling discount",
};

export function FamilyBillingPanel({ familyId, familyName, familyCode, autres, peutModifier, onChanged }: Props) {
  const { t } = useI18n();
  const [releve, setReleve] = useState<FamilyStatement | null>(null);
  const [regles, setRegles] = useState<DiscountRule[]>([]);
  const [erreur, setErreur] = useState<string | null>(null);
  const [periode, setPeriode] = useState<string>("");
  const [gesteOuvert, setGesteOuvert] = useState(false);
  const [fusionOuverte, setFusionOuverte] = useState(false);
  const [reglesOuvertes, setReglesOuvertes] = useState(false);
  const [charge, setCharge] = useState(true);

  async function charger() {
    try {
      const url = `/api/admin/families?statement=${familyId}${periode ? `&period=${periode}` : ""}`;
      const reponse = await authFetch(url);
      const charge = await reponse.json().catch(() => ({}));
      if (!reponse.ok) {
        setErreur(charge?.error ?? "Relevé indisponible");
        setReleve(null);
        return;
      }
      setReleve(charge.statement as FamilyStatement);
      setRegles(Array.isArray(charge.rules) ? (charge.rules as DiscountRule[]) : []);
      setErreur(null);
    } catch {
      setErreur("Relevé indisponible");
    } finally {
      setCharge(false);
    }
  }

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const url = `/api/admin/families?statement=${familyId}${periode ? `&period=${periode}` : ""}`;
        const reponse = await authFetch(url);
        const charge = await reponse.json().catch(() => ({}));
        if (!active) return;
        if (!reponse.ok) {
          setErreur(charge?.error ?? "Relevé indisponible");
          setReleve(null);
          return;
        }
        setReleve(charge.statement as FamilyStatement);
        setRegles(Array.isArray(charge.rules) ? (charge.rules as DiscountRule[]) : []);
        setErreur(null);
      } catch {
        if (active) setErreur("Relevé indisponible");
      } finally {
        if (active) setCharge(false);
      }
    })();
    return () => { active = false; };
    // `period` est une intention : changer de mois recharge le relevé.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [familyId, periode]);

  async function annulerGeste(id: number) {
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "adjustment-void", adjustmentId: id }),
    });
    if (!reponse.ok) {
      setErreur(t("Could not void the entry."));
      return;
    }
    await onChanged(t("Entry voided — it no longer counts, but it stays readable."));
    await charger();
  }

  function exporter() {
    if (!releve) return;
    downloadCsv(`${familyCode}-releve${periode ? `-${periode}` : ""}.csv`, statementCsvRows(familyName, familyCode, releve));
  }

  const totals = releve?.totals;

  return (
    <div className="mt-3 rounded-xl border border-[#e4e8e0] bg-[#fbfcf9] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[.12em] text-[#939c94]"><Receipt size={12} />{t("Family invoice")}</p>
        <div className="flex flex-wrap items-center gap-1.5">
          <input
            type="month"
            aria-label={t("Period")}
            className="h-8 rounded-lg border border-[#e0e6dd] bg-white px-2 text-[10px]"
            value={periode}
            onChange={(event) => { setCharge(true); setPeriode(event.target.value); }}
          />
          <Button size="sm" variant="ghost" onClick={exporter} disabled={!releve}>{t("Statement (CSV)")}</Button>
          {peutModifier && <Button size="sm" variant="ghost" onClick={() => setReglesOuvertes(true)}><Percent size={12} />{t("Sibling discounts")}</Button>}
        </div>
      </div>

      {charge && <p className="mt-2 flex items-center gap-2 text-[11px] text-[#879189]"><LoaderCircle size={13} className="animate-spin" />{t("Calculating…")}</p>}
      {erreur && <p className="mt-2 rounded-lg border border-[#f2d5d1] bg-[#fdf3f1] px-2.5 py-1.5 text-[11px] text-[#a3412f]">{erreur}</p>}

      {releve && totals && (
        <>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[420px] border-collapse text-[10px]">
              <thead>
                <tr className="text-[9px] uppercase tracking-wide text-[#9aa29b]">
                  <th className="pb-1 text-start">{t("Child")}</th>
                  <th className="pb-1 text-end">{t("Tuition")}</th>
                  <th className="pb-1 text-end">{t("Discount")}</th>
                  <th className="pb-1 text-end">{t("Paid")}</th>
                  <th className="pb-1 text-end">{t("Outstanding")}</th>
                </tr>
              </thead>
              <tbody>
                {releve.children.map((enfant) => (
                  <tr key={enfant.studentId} className="border-t border-[#eef1eb]">
                    <td className="py-1.5 pe-2">
                      {enfant.name}
                      <span className="ms-1 text-[9px] text-[#9aa29b]">#{enfant.rank}</span>
                      {enfant.appliedRules.length > 0 && <span className="ms-1 text-[9px] text-[#986236]">· {enfant.appliedRules.join(", ")}</span>}
                    </td>
                    <td className="py-1.5 text-end">{money(enfant.dueCents)}</td>
                    <td className="py-1.5 text-end text-[#986236]">{enfant.discountCents ? `−${money(enfant.discountCents)}` : "—"}</td>
                    <td className="py-1.5 text-end text-forest-700">{money(enfant.paidCents)}</td>
                    <td className="py-1.5 text-end font-semibold">{money(enfant.outstandingCents)}</td>
                  </tr>
                ))}
                {!releve.children.length && <tr><td colSpan={5} className="py-2 text-[#879189]">{t("No child attached to this family yet.")}</td></tr>}
              </tbody>
            </table>
          </div>

          <div className="mt-2 grid gap-1.5 sm:grid-cols-4">
            {[
              { label: t("Net due"), valeur: money(totals.netDueCents) },
              { label: t("Paid"), valeur: money(totals.paidCents) },
              { label: t("Outstanding"), valeur: money(totals.outstandingCents) },
              { label: t("Carried credit"), valeur: money(totals.creditCents) },
            ].map((item) => (
              <div key={item.label} className="rounded-lg bg-white px-2.5 py-1.5">
                <p className="text-[9px] text-[#879189]">{item.label}</p>
                <p className="text-[12px] font-semibold">{item.valeur}</p>
              </div>
            ))}
          </div>

          <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
            <p className="text-[9px] text-[#879189]">
              {t("Discounts:")} {money(totals.discountCents)} · {t("Allocations & credits:")} {money(totals.adjustmentsCents)}
            </p>
            {peutModifier && <Button size="sm" variant="secondary" onClick={() => setGesteOuvert(true)}><HandCoins size={12} />{t("Add an allocation or credit")}</Button>}
          </div>

          {releve.adjustments.length > 0 && (
            <div className="mt-2 space-y-1">
              {releve.adjustments.map((geste) => (
                <p key={geste.id} className="flex items-center justify-between rounded-lg bg-white px-2.5 py-1.5 text-[10px]">
                  <span><Badge tone="green">{t(KIND_LABEL[geste.kind])}</Badge> <span className="ms-1">{geste.label}</span></span>
                  <span className="flex items-center gap-2">
                    <strong>{money(geste.amountCents)}</strong>
                    {peutModifier && <button type="button" aria-label={t("Void")} className="text-[#a3412f] hover:opacity-70" onClick={() => annulerGeste(geste.id)}><Trash2 size={12} /></button>}
                  </span>
                </p>
              ))}
            </div>
          )}

          {releve.notices.length > 0 && (
            <ul className="mt-2 space-y-0.5">
              {releve.notices.map((notice) => <li key={notice} className="text-[9px] leading-4 text-[#8a6320]">• {notice}</li>)}
            </ul>
          )}

          {peutModifier && autres.length > 0 && (
            <div className="mt-2 flex justify-end">
              <Button size="sm" variant="ghost" onClick={() => setFusionOuverte(true)}><Merge size={12} />{t("Merge into another family")}</Button>
            </div>
          )}
        </>
      )}

      <AdjustmentModal
        open={gesteOuvert}
        onClose={() => setGesteOuvert(false)}
        familyId={familyId}
        onDone={async (texte) => { setGesteOuvert(false); await onChanged(texte); await charger(); }}
      />
      <MergeModal
        open={fusionOuverte}
        onClose={() => setFusionOuverte(false)}
        familyId={familyId}
        familyName={familyName}
        autres={autres}
        onDone={async (texte) => { setFusionOuverte(false); await onChanged(texte); await charger(); }}
      />
      <RulesModal
        open={reglesOuvertes}
        onClose={() => setReglesOuvertes(false)}
        regles={regles}
        onDone={async (texte) => { await onChanged(texte); await charger(); }}
      />
    </div>
  );
}

function AdjustmentModal({ open, onClose, familyId, onDone }: { open: boolean; onClose: () => void; familyId: number; onDone: (texte: string) => Promise<void> }) {
  const { t } = useI18n();
  const [kind, setKind] = useState<AdjustmentKind>("allocation");
  const [label, setLabel] = useState("");
  const [montant, setMontant] = useState("");
  const [periode, setPeriode] = useState("");
  const [note, setNote] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre() {
    const centimes = Math.round(Number(montant.replace(",", ".")) * 100);
    if (!Number.isFinite(centimes) || centimes <= 0) { setErreur(t("Enter a positive amount.")); return; }
    setEnvoi(true);
    setErreur(null);
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "adjustment-add", familyId, kind,
        label: label || t(KIND_LABEL[kind]),
        amountCents: centimes,
        period: periode || null,
        note: note || null,
      }),
    });
    const charge = await reponse.json().catch(() => ({}));
    setEnvoi(false);
    if (!reponse.ok) { setErreur(charge?.error ?? t("Could not record the entry.")); return; }
    setLabel(""); setMontant(""); setPeriode(""); setNote("");
    await onDone(`${t("Entry recorded:")} ${money(centimes)}`);
  }

  return (
    <Modal open={open} onClose={onClose} title={t("Add an allocation or credit")} description={t("A gesture belongs to the family, not to one child chosen at random.")}>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-[11px] font-semibold">{t("Type")}
          <select className="input mt-1" value={kind} onChange={(event) => setKind(event.target.value as AdjustmentKind)}>
            {ADJUSTMENT_KINDS.filter((valeur) => valeur !== "sibling_discount").map((valeur) => <option key={valeur} value={valeur}>{t(KIND_LABEL[valeur])}</option>)}
          </select>
        </label>
        <label className="text-[11px] font-semibold">{t("Amount (CAD)")}
          <input className="input mt-1" inputMode="decimal" value={montant} onChange={(event) => setMontant(event.target.value)} placeholder="150.00" />
        </label>
        <label className="text-[11px] font-semibold">{t("Label")}<input className="input mt-1" value={label} onChange={(event) => setLabel(event.target.value)} placeholder={t("Allocation — November")} /></label>
        <label className="text-[11px] font-semibold">{t("Period")}<input type="month" className="input mt-1" value={periode} onChange={(event) => setPeriode(event.target.value)} /></label>
        <label className="text-[11px] font-semibold sm:col-span-2">{t("Internal note")}<input className="input mt-1" value={note} onChange={(event) => setNote(event.target.value)} /></label>
      </div>
      <p className="mt-2 text-[9px] text-[#879189]">{t("Leave the period empty for a gesture that applies to the whole year.")}</p>
      {erreur && <p className="mt-2 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
        <Button onClick={soumettre} loading={envoi}><Plus size={13} />{t("Record the entry")}</Button>
      </div>
    </Modal>
  );
}

function MergeModal({ open, onClose, familyId, familyName, autres, onDone }: {
  open: boolean; onClose: () => void; familyId: number; familyName: string;
  autres: { id: number; name: string; code: string }[];
  onDone: (texte: string) => Promise<void>;
}) {
  const { t } = useI18n();
  const [cible, setCible] = useState<number | "">("");
  const [raison, setRaison] = useState("");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function soumettre() {
    if (cible === "") return;
    setEnvoi(true);
    setErreur(null);
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "merge", familyId, targetFamilyId: cible, reason: raison || null }),
    });
    const charge = await reponse.json().catch(() => ({}));
    setEnvoi(false);
    if (!reponse.ok) { setErreur(charge?.error ?? t("Could not merge the families.")); return; }
    await onDone(String(charge.note ?? t("Families merged.")));
  }

  return (
    <Modal open={open} onClose={onClose} title={`${t("Merge into another family")} · ${familyName}`} description={t("Children, guardians and entries move to the kept family. The merged family is archived — never deleted — and the merge is written down.")}>
      <label className="text-[11px] font-semibold">{t("Family to keep")}
        <select className="input mt-1" value={cible} onChange={(event) => setCible(event.target.value === "" ? "" : Number(event.target.value))}>
          <option value="">{t("Choose a family")}</option>
          {autres.map((famille) => <option key={famille.id} value={famille.id}>{famille.name} · {famille.code}</option>)}
        </select>
      </label>
      <label className="mt-3 block text-[11px] font-semibold">{t("Reason")}<input className="input mt-1" value={raison} onChange={(event) => setRaison(event.target.value)} placeholder={t("Same household, two files")} /></label>
      <div className="mt-3 rounded-xl border border-[#f0dcc0] bg-[#fdf7ec] p-3 text-[10px] leading-5 text-[#8a6320]">
        {t("Nothing is deleted: payments, history and the archived family stay readable. The kept family's code wins.")}
      </div>
      {erreur && <p className="mt-2 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}
      <div className="mt-4 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>{t("Cancel")}</Button>
        <Button onClick={soumettre} loading={envoi} disabled={cible === ""}><Merge size={13} />{t("Merge")}</Button>
      </div>
    </Modal>
  );
}

function RulesModal({ open, onClose, regles, onDone }: { open: boolean; onClose: () => void; regles: DiscountRule[]; onDone: (texte: string) => Promise<void> }) {
  const { t } = useI18n();
  const [label, setLabel] = useState("");
  const [fromChild, setFromChild] = useState("2");
  const [percent, setPercent] = useState("10");
  const [erreur, setErreur] = useState<string | null>(null);
  const [envoi, setEnvoi] = useState(false);

  async function creer() {
    setEnvoi(true);
    setErreur(null);
    const reponse = await authFetch("/api/admin/families", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        action: "rule-save",
        label: label || `${t("Sibling")} — ${fromChild}${t("th child")} ${percent}%`,
        kind: "sibling",
        fromChild: Number(fromChild),
        percent: Number(percent),
        amountCents: null,
      }),
    });
    const charge = await reponse.json().catch(() => ({}));
    setEnvoi(false);
    if (!reponse.ok) { setErreur(charge?.error ?? t("Could not save the rule.")); return; }
    setLabel(""); setFromChild("2"); setPercent("10");
    await onDone(t("Sibling discount rule saved."));
  }

  return (
    <Modal open={open} onClose={onClose} title={t("Sibling discounts")} description={t("A rule reads: from the 2nd child, 10 %. The most specific rule wins, and it is capped by what that child actually owes.")} size="lg">
      <div className="space-y-1.5">
        {regles.length ? regles.map((regle) => (
          <div key={regle.id} className="flex items-center justify-between rounded-lg border border-[#e6ebe2] px-3 py-2 text-[11px]">
            <span>
              <span className="font-semibold">{regle.label}</span>
              <span className="ms-2 text-[9px] text-[#879189]">
                {regle.kind === "sibling" ? `${t("from child")} ${regle.fromChild}` : regle.kind}
                {regle.percent !== null ? ` · ${regle.percent}%` : regle.amountCents !== null ? ` · ${money(regle.amountCents)}` : ""}
              </span>
            </span>
            <Badge tone={regle.active ? "green" : "neutral"}>{regle.active ? t("Active") : t("Inactive")}</Badge>
          </div>
        )) : <p className="rounded-lg bg-[#fbfaf5] px-3 py-2 text-[11px] text-[#8a6320]">{t("No rule yet: every child pays full tuition.")}</p>}
      </div>

      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <label className="text-[11px] font-semibold sm:col-span-2">{t("Rule name")}<input className="input mt-1" value={label} onChange={(event) => setLabel(event.target.value)} placeholder={t("Sibling — 2nd child 10%")} /></label>
        <label className="text-[11px] font-semibold">{t("From child")}<input className="input mt-1" type="number" min={1} max={10} value={fromChild} onChange={(event) => setFromChild(event.target.value)} /></label>
        <label className="text-[11px] font-semibold">{t("Percent")}<input className="input mt-1" type="number" min={1} max={100} value={percent} onChange={(event) => setPercent(event.target.value)} /></label>
      </div>
      {erreur && <p className="mt-2 rounded-xl border border-[#f2d5d1] bg-[#fdf3f1] px-3 py-2 text-[11px] text-[#a3412f]">{erreur}</p>}
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-1 text-[9px] text-[#879189]"><BadgeCheck size={11} />{t("Rules are read by the API, not only by this screen.")}</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose}>{t("Close")}</Button>
          <Button onClick={creer} loading={envoi}><Coins size={13} />{t("Add the rule")}</Button>
        </div>
      </div>
    </Modal>
  );
}
