import { describe, expect, it } from "vitest";

import {
  WHATSAPP_STAGE,
  WHATSAPP_TEMPLATES,
  normalizeWhatsappNumber,
  renderWhatsappTemplate,
  templateVariables,
  whatsappLink,
  whatsappMessage,
  whatsappReady,
} from "@/lib/whatsapp";

/**
 * V5-6.79 — WhatsApp étape 1.
 *
 * Ces tests ne touchent ni base ni réseau : ils vérifient les trois seules choses
 * qui peuvent réellement nuire — un mauvais numéro (message à un inconnu), un
 * message incomplet (trou chez le parent), et une confusion entre « ouvre
 * WhatsApp » et « message livré ».
 */
describe("le numéro WhatsApp", () => {
  it("accepte un numéro international écrit par un humain", () => {
    expect(normalizeWhatsappNumber("+1 514 555 0101")).toBe("15145550101");
    expect(normalizeWhatsappNumber("+33 6 12 34 56 78")).toBe("33612345678");
    expect(normalizeWhatsappNumber("+212 (6) 61-23-45-67")).toBe("212661234567");
  });

  it("accepte la forme internationale sans plus quand elle est évidente", () => {
    expect(normalizeWhatsappNumber("15145550101")).toBe("15145550101");
    expect(normalizeWhatsappNumber("0033 6 12 34 56 78")).toBe("33612345678");
  });

  it("refuse un numéro national quand l'indicatif de l'école n'est pas fourni", () => {
    expect(normalizeWhatsappNumber("514 555 0101")).toBeNull();
    expect(normalizeWhatsappNumber("06 12 34 56 78")).toBeNull();
  });

  it("ajoute l'indicatif de l'école et retire le zéro de tête", () => {
    expect(normalizeWhatsappNumber("514 555 0101", { defaultCountryCode: "1" })).toBe("15145550101");
    expect(normalizeWhatsappNumber("06 12 34 56 78", { defaultCountryCode: "33" })).toBe("33612345678");
    expect(normalizeWhatsappNumber("+33 06 12 34 56 78", { defaultCountryCode: "33" })).toBe("330612345678");
  });

  it("refuse le vide, le trop court et le trop long", () => {
    expect(normalizeWhatsappNumber("")).toBeNull();
    expect(normalizeWhatsappNumber(null)).toBeNull();
    expect(normalizeWhatsappNumber("1234")).toBeNull();
    expect(normalizeWhatsappNumber("+1234567890123456")).toBeNull();
  });
});

describe("le lien", () => {
  it("encode le texte et n'expose aucun caractère brut dangereux", () => {
    const lien = whatsappLink({ phone: "+1 514 555 0101", text: "السلام عليكم & welcome" });
    expect(lien).toBe(`https://wa.me/15145550101?text=${encodeURIComponent("السلام عليكم & welcome")}`);
    expect(lien).not.toContain(" ");
    expect(lien).not.toContain("#");
  });

  it("ne produit pas de lien sans texte ni sans numéro utilisable", () => {
    expect(whatsappLink({ phone: "+1 514 555 0101", text: "   " })).toBeNull();
    expect(whatsappLink({ phone: "514 555 0101", text: "bonjour" })).toBeNull();
    expect(whatsappLink({ phone: null, text: "bonjour" })).toBeNull();
  });
});

describe("les modèles", () => {
  it("couvrent les trois langues pour les dix cas du contrat", () => {
    for (const [cas, langues] of Object.entries(WHATSAPP_TEMPLATES)) {
      for (const langue of ["fr", "ar", "en"] as const) {
        expect(langues[langue], `${cas}/${langue}`).toBeTruthy();
        expect(langues[langue].trim().length, `${cas}/${langue}`).toBeGreaterThan(10);
      }
    }
  });

  it("n'utilisent que des variables prévues, jamais un champ vide par défaut", () => {
    const autorisees = new Set(["eleve", "montant", "type", "date", "texte", "ecole"]);
    for (const [cas, langues] of Object.entries(WHATSAPP_TEMPLATES)) {
      for (const langue of ["fr", "ar", "en"] as const) {
        for (const variable of templateVariables(langues[langue])) {
          expect(autorisees.has(variable), `${cas}/${langue} : {{${variable}}}`).toBe(true);
        }
      }
    }
  });

  it("remplissent les variables et signalent celles qui manquent", () => {
    const complet = renderWhatsappTemplate("{{eleve}} — {{montant}}", { eleve: "Omar", montant: "120 $" });
    expect(complet.ok).toBe(true);
    expect(complet.missing).toEqual([]);
    expect(complet.text).toBe("Omar — 120 $");

    const incomplet = renderWhatsappTemplate("{{eleve}} — {{montant}}", { eleve: "Omar", montant: "  " });
    expect(incomplet.ok).toBe(false);
    expect(incomplet.missing).toEqual(["montant"]);
    // La variable manquante reste visible : elle ne doit pas disparaître en silence.
    expect(incomplet.text).toContain("{{montant}}");
  });

  it("n'invente jamais une valeur pour un parent", () => {
    const rendu = whatsappMessage({ kind: "payment", lang: "fr", values: { eleve: "Mariam" } });
    expect(rendu.ok).toBe(false);
    expect(rendu.missing).toContain("montant");
    expect(rendu.text).not.toContain("{{eleve}}");
  });

  it("retombe sur le français pour une langue inconnue", () => {
    const rendu = whatsappMessage({ kind: "meeting", lang: "de", values: { eleve: "Omar" } });
    expect(rendu.ok).toBe(true);
    expect(rendu.text).toBe(WHATSAPP_TEMPLATES.meeting.fr.replace("{{eleve}}", "Omar"));
  });

  it("ajoute la signature de l'école quand elle est connue, sans l'exiger", () => {
    const sans = whatsappMessage({ kind: "absence", lang: "fr", values: { eleve: "Omar" } });
    const avec = whatsappMessage({ kind: "absence", lang: "fr", values: { eleve: "Omar", ecole: "École Noor" } });
    expect(sans.ok).toBe(true);
    expect(sans.text).not.toContain("École Noor");
    expect(avec.ok).toBe(true);
    expect(avec.text.endsWith("— École Noor")).toBe(true);
  });
});

describe("l'étape 1", () => {
  it("reste déclarée étape 1 : ouvrir WhatsApp n'est pas livrer", () => {
    expect(WHATSAPP_STAGE).toBe(1);
  });

  it("donne un lien seulement quand tout est complet", () => {
    const pret = whatsappReady({
      kind: "payment",
      lang: "fr",
      values: { eleve: "Omar", montant: "120 $", type: "scolarité" },
      phone: "+1 514 555 0101",
    });
    expect(pret.reason).toBe("ok");
    expect(pret.link).toContain("https://wa.me/15145550101?text=");

    const sansMontant = whatsappReady({ kind: "payment", lang: "fr", values: { eleve: "Omar" }, phone: "+15145550101" });
    expect(sansMontant.reason).toBe("missing_variables");
    expect(sansMontant.link).toBeNull();

    const sansNumero = whatsappReady({ kind: "meeting", lang: "fr", values: { eleve: "Omar" }, phone: null });
    expect(sansNumero.reason).toBe("no_phone");

    const numeroNational = whatsappReady({ kind: "meeting", lang: "fr", values: { eleve: "Omar" }, phone: "514 555 0101" });
    expect(numeroNational.reason).toBe("bad_phone");

    const avecIndicatif = whatsappReady({
      kind: "meeting",
      lang: "fr",
      values: { eleve: "Omar" },
      phone: "514 555 0101",
      defaultCountryCode: "1",
    });
    expect(avecIndicatif.reason).toBe("ok");
  });

  it("accepte un texte relu par l'école à la place du modèle", () => {
    const relu = whatsappReady({
      kind: "payment",
      lang: "fr",
      values: { eleve: "Omar", montant: "120 $" },
      phone: "+15145550101",
      text: "Bonjour, un rappel pour {{eleve}} : {{montant}}.",
    });
    expect(relu.reason).toBe("ok");
    expect(decodeURIComponent(relu.link!.split("text=")[1])).toBe("Bonjour, un rappel pour Omar : 120 $.");
  });
});
