import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { POST as financePost, PATCH as financePatch } from "@/app/api/admin/finance/route";

/**
 * V5-6.67 — L'incident, rejoué sur la vraie route.
 *
 * « Cross-origin request denied » au moment de valider un paiement : la route
 * comparait l'origine au seul hôte interne. Ici on appelle `POST` / `PATCH` de
 * la route financière avec les en-têtes d'un navigateur derrière un proxy.
 *
 * L'ordre des contrôles sert de sonde : l'origine est vérifiée **avant** le type
 * de contenu et avant l'authentification. Donc
 *
 *  - origine refusée  ⇒ 403 « Cross-origin request denied » ;
 *  - origine acceptée ⇒ on tombe sur le contrôle suivant : 415 « JSON required ».
 *
 * Aucune session n'est nécessaire : ce fichier ne prouve pas qu'on peut payer,
 * il prouve que la requête d'un écran légitime n'est plus jetée à la porte.
 */

const URL_FINANCE = "http://localhost:3000/api/admin/finance?school=otrojah";

function call(handler: (req: NextRequest) => Promise<Response>, headers: Record<string, string>, body?: string) {
  const request = new NextRequest(URL_FINANCE, {
    method: handler === financePatch ? "PATCH" : "POST",
    headers,
    ...(body ? { body } : {}),
  });
  return handler(request);
}

describe("route financière et origine", () => {
  it("accepte le navigateur derrière un proxy (l'hôte public est dans X-Forwarded-Host)", async () => {
    const response = await call(financePost, {
      origin: "https://4173-abc.e2b.app",
      host: "localhost:3000",
      "x-forwarded-host": "4173-abc.e2b.app",
      "content-type": "text/plain",
    });
    expect(response.status).toBe(415);
    expect(await response.text()).not.toContain("Cross-origin");
  });

  it("accepte une origine attestée par le navigateur (Sec-Fetch-Site)", async () => {
    const response = await call(financePost, {
      origin: "https://ecole.exemple.ma",
      "sec-fetch-site": "same-origin",
      "content-type": "text/plain",
    });
    expect(response.status).toBe(415);
  });

  it("accepte un PATCH de validation de paiement derrière un proxy", async () => {
    const response = await call(financePatch, {
      origin: "https://4173-abc.e2b.app",
      "x-forwarded-host": "4173-abc.e2b.app",
      "content-type": "text/plain",
    });
    expect(response.status).toBe(415);
  });

  it("refuse toujours un formulaire forgé depuis un autre site", async () => {
    const response = await call(financePost, {
      origin: "https://attaquant.example",
      "sec-fetch-site": "cross-site",
      "sec-fetch-mode": "navigate",
      "content-type": "application/x-www-form-urlencoded",
    });
    expect(response.status).toBe(403);
    expect((await response.json()).error).toBe("Cross-origin request denied");
  });

  it("refuse un fetch inter-sites vers la route de validation", async () => {
    const response = await call(financePatch, {
      origin: "https://attaquant.example",
      "sec-fetch-site": "cross-site",
      "sec-fetch-mode": "cors",
      "content-type": "application/json",
    });
    expect(response.status).toBe(403);
  });
});
