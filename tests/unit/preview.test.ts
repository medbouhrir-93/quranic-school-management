import { describe, expect, it } from "vitest";
import { PREVIEW_LIMIT, previewLabel, previewRows } from "@/lib/preview";

describe("previewRows", () => {
  it("rend les premières lignes et compte celles qui restent", () => {
    const lignes = ["a", "b", "c", "d", "e", "f", "g"];
    const apercu = previewRows(lignes, 5);
    expect(apercu.visibles).toEqual(["a", "b", "c", "d", "e"]);
    expect(apercu.caches).toBe(2);
    expect(apercu.total).toBe(7);
  });

  it("ne annonce rien quand tout est visible", () => {
    const apercu = previewRows([1, 2, 3], 5);
    expect(apercu.visibles).toHaveLength(3);
    expect(apercu.caches).toBe(0);
    expect(previewLabel(apercu)).toBe("");
  });

  it("supporte une liste vide, absente ou nulle sans mentir", () => {
    for (const entree of [[], null, undefined]) {
      const apercu = previewRows(entree as unknown[], 5);
      expect(apercu).toEqual({ visibles: [], caches: 0, total: 0 });
      expect(previewLabel(apercu)).toBe("");
    }
  });

  it("ramène une limite absurde à la limite par défaut", () => {
    const lignes = Array.from({ length: 20 }, (_, i) => i);
    expect(previewRows(lignes, 0).visibles).toHaveLength(PREVIEW_LIMIT);
    expect(previewRows(lignes, -3).visibles).toHaveLength(PREVIEW_LIMIT);
    expect(previewRows(lignes, Number.NaN).visibles).toHaveLength(PREVIEW_LIMIT);
  });

  it("écrit « +12 sur 24 » et jamais « +0 sur 24 »", () => {
    expect(previewLabel({ caches: 12, total: 24 })).toBe("+12 / 24");
    expect(previewLabel({ caches: 0, total: 24 })).toBe("");
  });
});
