import { describe, expect, it } from "vitest";

import { resoudreLangue } from "@/lib/display-language";

/**
 * V5-6.81 — le défaut du 05/12, écrit comme un test.
 *
 * Ce que ces cas décrivent, et pourquoi chacun compte :
 *
 *   1. **un geste explicite n'est jamais annulé** : cookie arabe, compte
 *      français — c'est exactement la configuration qui renvoyait l'écran en
 *      français au chargement suivant. L'affichage doit rester arabe ;
 *   2. **on aligne le compte, pas l'écran** : le compte français est mis à jour
 *      vers l'arabe, une fois, silencieusement. Un autre appareil retrouvera
 *      donc le choix — sans que celui-ci écrase jamais un geste local ;
 *   3. **sans geste, le compte fait foi** : première visite, pas de cookie ;
 *   4. **une valeur illisible ne compte pas** : un cookie `noor_lang=de` ou un
 *      compte vide ne doivent pas produire une langue qui n'existe pas ;
 *   5. **chaque école garde son défaut** : Otrojah et Ahl Al-Quran n'ouvrent pas
 *      sur la même langue quand personne n'a jamais choisi.
 */

describe("resoudreLangue", () => {
  it("garde le choix de l'appareil quand le compte dit autre chose", () => {
    const d = resoudreLangue({ cookie: "ar", compte: "fr", defaut: "en" });
    expect(d.langue).toBe("ar");
    expect(d.source).toBe("cookie");
  });

  it("aligne le compte sur ce choix, sans jamais forcer l'écran", () => {
    const d = resoudreLangue({ cookie: "ar", compte: "fr", defaut: "en" });
    expect(d.alignerCompte).toBe("ar");
  });

  it("ne réécrit rien quand les deux sources s'accordent", () => {
    expect(resoudreLangue({ cookie: "ar", compte: "ar", defaut: "en" }).alignerCompte).toBeNull();
  });

  it("prend la langue du compte à la première visite", () => {
    const d = resoudreLangue({ cookie: null, compte: "fr", defaut: "en" });
    expect(d.langue).toBe("fr");
    expect(d.source).toBe("compte");
    expect(d.alignerCompte).toBeNull();
  });

  it("ignore une valeur de cookie qui n'est pas une langue", () => {
    const d = resoudreLangue({ cookie: "de", compte: "ar", defaut: "en" });
    expect(d.langue).toBe("ar");
    expect(d.source).toBe("compte");
  });

  it("retombe sur le défaut de l'école quand rien n'est lisible", () => {
    expect(resoudreLangue({ cookie: "", compte: null, defaut: "ar" }).langue).toBe("ar");
    expect(resoudreLangue({ cookie: null, compte: "xx", defaut: "en" }).langue).toBe("en");
  });

  it("accepte un cookie valide même sans compte", () => {
    const d = resoudreLangue({ cookie: "en", compte: null, defaut: "ar" });
    expect(d.langue).toBe("en");
    expect(d.source).toBe("cookie");
    expect(d.alignerCompte).toBeNull();
  });
});
