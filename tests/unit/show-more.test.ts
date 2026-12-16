import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { LimitedRows, resteLabel } from "@/components/show-more";

/**
 * V5-6.71 — Le comportement du repli, vérifié plutôt que supposé.
 *
 * Ce composant est la réponse au motif `.slice(0, 40)` : une liste courte est
 * permise, une liste courte qui ne dit pas qu'elle est courte ne l'est pas.
 */

const lignes = ["a", "b", "c", "d", "e", "f", "g", "h"];

function rendre(limit: number, lang: "fr" | "en" | "ar" = "fr") {
  return renderToStaticMarkup(
    createElement(LimitedRows<string>, {
      rows: lignes,
      limit,
      lang,
      children: (visibles: string[]) =>
        createElement("ul", null, visibles.map((l) => createElement("li", { key: l }, l))),
    }),
  );
}

describe("LimitedRows", () => {
  it("affiche tout quand la liste tient, sans bouton", () => {
    const html = rendre(20);
    expect(html.match(/<li>/g)?.length).toBe(8);
    expect(html).not.toContain("button");
  });

  it("coupe au-delà de la limite MAIS annonce le reste", () => {
    const html = rendre(5);
    expect(html.match(/<li>/g)?.length).toBe(5);
    expect(html).toContain("Voir les 3 autres");
  });

  it("parle la langue de la plateforme", () => {
    expect(rendre(5, "en")).toContain("Show 3 more");
    expect(rendre(5, "ar")).toContain("عرض 3 أخرى");
  });

  it("la coupe est un multiple exact : pas de bouton menteur", () => {
    expect(rendre(8)).not.toContain("Voir les");
  });
});

describe("resteLabel", () => {
  it("écrit le reste là où aucun bouton n'est possible", () => {
    expect(resteLabel(4)).toBe("+4 autres");
    expect(resteLabel(1)).toBe("+1 autre");
    expect(resteLabel(2, "en")).toBe("+2 more");
    expect(resteLabel(3, "ar")).toBe("+3");
  });

  it("ne dit rien quand il ne reste rien", () => {
    expect(resteLabel(0)).toBeNull();
  });
});
