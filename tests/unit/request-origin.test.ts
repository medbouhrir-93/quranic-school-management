import { describe, expect, it, afterEach } from "vitest";
import { hostOfOrigin, knownHosts, requestOriginAllowed } from "@/lib/request-origin";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/**
 * V5-6.67 — « Cross-origin request denied » sur les écritures financières.
 *
 * Le contrôle comparait l'origine au seul hôte interne de la requête. Derrière
 * un proxy (l'aperçu, un reverse-proxy d'école), l'hôte vu par le navigateur
 * n'est pas celui-là : tout paiement validé répondait 403.
 *
 * Ce fichier vérifie la règle **et** l'incident :
 *
 *  - une origine connue du serveur passe, quel que soit l'en-tête qui la porte ;
 *  - une même origine attestée par le navigateur passe ;
 *  - un appel `fetch` à origine opaque (iframe `sandbox` de l'aperçu) passe ;
 *  - un formulaire forgé depuis un autre site est **toujours refusé** ;
 *  - aucune route ne réimplémente la comparaison à la main.
 */

const ORIGINAL = process.env.ALLOWED_ORIGINS;
afterEach(() => {
  if (ORIGINAL === undefined) delete process.env.ALLOWED_ORIGINS;
  else process.env.ALLOWED_ORIGINS = ORIGINAL;
});

function request(headers: Record<string, string>, url = "http://localhost:3000/api/admin/finance?school=otrojah") {
  return new Request(url, { method: "POST", headers });
}

describe("hostOfOrigin", () => {
  it("lit l'hôte, en minuscules", () => {
    expect(hostOfOrigin("https://Ecole.Example.COM:8443")).toBe("ecole.example.com:8443");
  });
  it("ne prend pas une origine opaque pour un hôte", () => {
    expect(hostOfOrigin("null")).toBeNull();
    expect(hostOfOrigin("")).toBeNull();
    expect(hostOfOrigin(undefined)).toBeNull();
    expect(hostOfOrigin("pas une url")).toBeNull();
  });
});

describe("knownHosts", () => {
  it("réunit l'URL, Host, X-Forwarded-Host et X-Original-Host", () => {
    const hosts = knownHosts(request({
      host: "interne:3000",
      "x-forwarded-host": "public.example, relais.example",
      "x-original-host": "ecole.example",
    }));
    expect(hosts).toEqual(expect.arrayContaining(["localhost:3000", "interne:3000", "public.example", "relais.example", "ecole.example"]));
  });

  it("accepte les hôtes déclarés dans ALLOWED_ORIGINS", () => {
    process.env.ALLOWED_ORIGINS = "https://ecole.exemple.ma, https://www.ecole.exemple.ma";
    const hosts = knownHosts(request({}));
    expect(hosts).toEqual(expect.arrayContaining(["ecole.exemple.ma", "www.ecole.exemple.ma"]));
  });
});

describe("requestOriginAllowed", () => {
  it("laisse passer un appelant sans origine (cron, script, serveur)", () => {
    expect(requestOriginAllowed(request({}))).toBe(true);
  });

  it("laisse passer la même origine, quand l'hôte est celui de la requête", () => {
    expect(requestOriginAllowed(request({ origin: "http://localhost:3000" }))).toBe(true);
  });

  it("laisse passer derrière un proxy : l'hôte public est dans X-Forwarded-Host", () => {
    // L'incident exact : la base du navigateur est l'hôte public, la requête
    // arrive sur l'hôte interne.
    const req = request(
      { origin: "https://4173-abc.e2b.app", host: "localhost:3000", "x-forwarded-host": "4173-abc.e2b.app" },
      "http://localhost:3000/api/admin/finance?school=otrojah",
    );
    expect(requestOriginAllowed(req)).toBe(true);
  });

  it("laisse passer une origine déclarée dans ALLOWED_ORIGINS", () => {
    process.env.ALLOWED_ORIGINS = "https://ecole.exemple.ma";
    expect(requestOriginAllowed(request({ origin: "https://ecole.exemple.ma", host: "interne" }))).toBe(true);
    expect(requestOriginAllowed(request({ origin: "https://autre.exemple.ma", host: "interne" }))).toBe(false);
  });

  it("laisse passer quand le navigateur atteste la même origine", () => {
    expect(requestOriginAllowed(request({ origin: "https://4173-abc.e2b.app", "sec-fetch-site": "same-origin" }))).toBe(true);
    expect(requestOriginAllowed(request({ origin: "https://4173-abc.e2b.app", "sec-fetch-site": "same-site" }))).toBe(true);
  });

  it("laisse passer un fetch à origine opaque (aperçu dans une iframe sandbox)", () => {
    expect(requestOriginAllowed(request({ origin: "null", "sec-fetch-mode": "cors" }))).toBe(true);
    expect(requestOriginAllowed(request({ origin: "null", "sec-fetch-mode": "same-origin" }))).toBe(true);
  });

  it("refuse un formulaire forgé depuis un autre site", () => {
    const forge = request({
      origin: "https://attaquant.example",
      "sec-fetch-site": "cross-site",
      "sec-fetch-mode": "navigate",
      "host": "localhost:3000",
    });
    expect(requestOriginAllowed(forge)).toBe(false);
  });

  it("refuse une origine inconnue qui se réclame d'un fetch", () => {
    // Un `fetch` inter-sites reste une origine nommée : il n'a pas le bénéfice
    // de l'origine opaque.
    const cross = request({ origin: "https://attaquant.example", "sec-fetch-mode": "cors", "sec-fetch-site": "cross-site" });
    expect(requestOriginAllowed(cross)).toBe(false);
  });

  it("refuse une origine opaque en mode navigation (iframe sandbox hostile)", () => {
    expect(requestOriginAllowed(request({ origin: "null", "sec-fetch-mode": "navigate", "sec-fetch-site": "cross-site" }))).toBe(false);
  });
});

describe("aucune route ne réimplémente le contrôle", () => {
  const routes = [
    "src/app/api/admin/finance/route.ts",
    "src/app/api/admin/finance/documents/route.ts",
    "src/app/api/admin/payroll-reminders/route.ts",
    "src/app/api/admin/roles/route.ts",
  ];

  it("les quatre routes d'écriture appellent la règle partagée", () => {
    for (const route of routes) {
      const source = readFileSync(join(process.cwd(), route), "utf8");
      expect(source, route).toContain("requestOriginAllowed");
    }
  });

  it("plus aucune route ne compare l'hôte à la main (l'incident 6.67)", () => {
    for (const route of routes) {
      const source = readFileSync(join(process.cwd(), route), "utf8");
      expect(source, route).not.toContain("nextUrl.host");
      expect(source, route).not.toContain("new URL(origin).host");
      expect(source, route).not.toContain("new URL(request.url).host");
    }
  });
});
