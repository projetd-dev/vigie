import { describe, expect, it, vi } from "vitest";
import fixture from "./fixtures/serpapi-pixel-10a.json";
import {
  buildSearchUrl,
  canonicalQuery,
  resolveBase,
  dropPriceOutliers,
  extractCapacityGb,
  filterByCapacity,
  groupCandidates,
  matchesQuery,
  parseShoppingResults,
  searchShopping,
  SearchError,
} from "../worker/connectors/serpapi";

describe("parseShoppingResults (réponse enregistrée)", () => {
  const offers = parseShoppingResults(fixture);
  const merchants = offers.map((o) => o.merchant);

  it("écarte les mensualités", () => {
    expect(offers.some((o) => o.priceCents === 6799)).toBe(false);
  });
  it("écarte reconditionné et occasion", () => {
    for (const m of ["Back Market", "Reebelo.fr", "refurbed.fr", "Leboncoin"]) expect(merchants).not.toContain(m);
  });
  it("écarte les accessoires au prix aberrant", () => {
    expect(merchants).not.toContain("Valala");
  });
  it("garde les offres neuves, prix en centimes", () => {
    expect(merchants).toContain("Amazon.fr");
    expect(offers.find((o) => o.merchant === "Amazon.fr")?.priceCents).toBe(42900);
    expect(offers.find((o) => o.merchant === "Google Store")?.priceCents).toBe(74900);
  });
});

describe("parseShoppingResults (cas limites)", () => {
  it("lit ancien prix et promo", () => {
    const [o] = parseShoppingResults({
      shopping_results: [
        { title: "X", source: "M", product_id: "1", price: "80 €", extracted_price: 80, extracted_old_price: 100, tag: "PROMOTION" },
      ],
    });
    expect(o).toMatchObject({ priceCents: 8000, oldPriceCents: 10000, promo: true });
  });
  it("tolère une réponse vide ou invalide", () => {
    expect(parseShoppingResults(null)).toEqual([]);
    expect(parseShoppingResults({})).toEqual([]);
    expect(parseShoppingResults({ shopping_results: [{ title: "x" }] })).toEqual([]);
  });
});

describe("dropPriceOutliers", () => {
  it("ne touche pas aux listes de moins de 3 offres", () => {
    const o = [{ priceCents: 100 }, { priceCents: 100000 }] as never[];
    expect(dropPriceOutliers(o)).toHaveLength(2);
  });
});

describe("groupCandidates", () => {
  it("regroupe par fiche produit, le plus d'offres d'abord", () => {
    const c = groupCandidates(parseShoppingResults(fixture));
    expect(c[0]?.productId).toBe("6513511726591212766");
    expect(c[0]?.offers).toHaveLength(4);
    expect(c[0]?.minPriceCents).toBe(42900);
    expect(c[0]?.title).toBe("Google Pixel 10a");
  });
});

describe("buildSearchUrl", () => {
  it("cible la France en français et encode la requête", () => {
    const u = new URL(buildSearchUrl("pixel 10a & co", "K"));
    expect(u.origin + u.pathname).toBe("https://serpapi.com/search.json");
    expect(u.searchParams.get("gl")).toBe("fr");
    expect(u.searchParams.get("hl")).toBe("fr");
    expect(u.searchParams.get("engine")).toBe("google_shopping");
    expect(u.searchParams.get("q")).toBe("pixel 10a & co");
  });
});

describe("searchShopping", () => {
  const fake = (body: unknown, status = 200) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("renvoie les candidats", async () => {
    const c = await searchShopping("pixel 10a", "K", { fetchImpl: fake(fixture) });
    expect(c.length).toBeGreaterThan(0);
  });
  it("traite « aucun résultat » comme une liste vide", async () => {
    expect(await searchShopping("zzzz", "K", { fetchImpl: fake({ error: "Google hasn't returned any results for this query." }) })).toEqual([]);
  });
  it("lève une erreur sur panne SerpApi sans exposer la clé", async () => {
    await expect(searchShopping("x", "SECRET", { fetchImpl: fake({ error: "Invalid API key." }, 401) })).rejects.toThrow(SearchError);
    await expect(searchShopping("x", "SECRET", { fetchImpl: fake({ error: "Invalid API key." }, 401) })).rejects.not.toThrow(/SECRET/);
  });
});

describe("matchesQuery", () => {
  it("ignore casse, accents et espaces dans la référence", () => {
    expect(matchesQuery("Google Pixel 10a 128 Go", "pixel 10a")).toBe(true);
    expect(matchesQuery("GOOGLE PIXEL 10 A", "Pixel 10a")).toBe(true);
    expect(matchesQuery("Téléphone débloqué", "telephone debloque")).toBe(true);
  });
  it("refuse les titres sans tous les mots", () => {
    expect(matchesQuery("Easyfone T6 4G Téléphone Portable Senior", "pixel 10a")).toBe(false);
    expect(matchesQuery("Google Pixel 9", "pixel 10a")).toBe(false);
    expect(matchesQuery("Samsung A110a", "pixel 10a")).toBe(false);
  });
});

describe("pertinence avant médiane", () => {
  it("ne perd pas les bons résultats quand des téléphones bon marché dominent la liste", () => {
    const cheap = Array.from({ length: 8 }, (_, i) => ({
      title: `Téléphone senior ${i}`, source: `M${i}`, product_id: `${i}`, price: "60 €", extracted_price: 60,
    }));
    const pixel = { title: "Google Pixel 10a", source: "Amazon.fr", product_id: "99", price: "429 €", extracted_price: 429 };
    const offers = parseShoppingResults({ shopping_results: [...cheap, pixel] }, "pixel 10a");
    expect(offers.map((o) => o.merchant)).toEqual(["Amazon.fr"]);
  });
});

describe("extractCapacityGb", () => {
  it("distingue stockage et RAM", () => {
    expect(extractCapacityGb("Google Pixel 10a 6.3\" 8GB/128GB Obsidian")).toBe(128);
    expect(extractCapacityGb("Google Pixel 10A 5G 128 Go (8 Go RAM) Obsidienne")).toBe(128);
    expect(extractCapacityGb("Pixel 10a | 256 GB | Dual-SIM")).toBe(256);
    expect(extractCapacityGb("Galaxy S 1 To")).toBe(1024);
  });
  it("renvoie null sans capacité de stockage", () => {
    expect(extractCapacityGb("Google Pixel 10a")).toBeNull();
    expect(extractCapacityGb("Téléphone 8 Go RAM")).toBeNull();
    expect(extractCapacityGb("Batterie 5000 mAh 33 Go")).toBeNull();
  });
});

describe("filterByCapacity", () => {
  const offers = parseShoppingResults(fixture);
  it("ne garde que la capacité demandée et écarte les titres sans capacité", () => {
    const only128 = filterByCapacity(offers, 128);
    expect(only128.length).toBeGreaterThan(0);
    expect(only128.every((o) => o.capacityGb === 128)).toBe(true);
    expect(only128.map((o) => o.merchant)).not.toContain("Google Store");
  });
  it("garde tout si aucune capacité n'est imposée", () => {
    expect(filterByCapacity(offers, null)).toHaveLength(offers.length);
  });
  it("les candidats exposent leur capacité détectée", () => {
    const c = groupCandidates(offers);
    expect(c.find((x) => x.productId === "15223822678704320105")?.capacityGb).toBe(128);
    expect(c.find((x) => x.productId === "6513511726591212766")?.capacityGb).toBeNull();
  });
});

describe("resolveBase", () => {
  it("n'autorise que localhost comme surcharge", () => {
    expect(resolveBase()).toBe("https://serpapi.com");
    expect(resolveBase("http://localhost:9999")).toBe("http://localhost:9999");
    expect(resolveBase("https://evil.example")).toBe("https://serpapi.com");
    expect(resolveBase("pas une url")).toBe("https://serpapi.com");
  });
});

describe("canonicalQuery", () => {
  it("met une majuscule à chaque mot et normalise les espaces", () => {
    expect(canonicalQuery("pixel 10a")).toBe("Pixel 10a");
    expect(canonicalQuery("  PIXEL   10A ")).toBe("Pixel 10a");
    expect(canonicalQuery("rtx 5070 12go")).toBe("Rtx 5070 12go");
  });
  it("envoie toujours la même requête à SerpApi quelle que soit la casse saisie", async () => {
    const seen: string[] = [];
    const spy = (async (url: string) => {
      seen.push(new URL(url).searchParams.get("q")!);
      return new Response(JSON.stringify({ shopping_results: [] }));
    }) as unknown as typeof fetch;
    await searchShopping("pixel 10a", "K", { fetchImpl: spy });
    await searchShopping("PIXEL 10A", "K", { fetchImpl: spy });
    expect(seen).toEqual(["Pixel 10a", "Pixel 10a"]);
  });
});
