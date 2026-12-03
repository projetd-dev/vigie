import { describe, expect, it } from "vitest";
import { cheapestPerMerchant, dailyMinSeries, dailySeriesByMerchant, isSuspiciousDrop, type CheckPoint } from "../worker/lib/history";
import type { Offer } from "../worker/connectors/serpapi";

const offer = (merchant: string, priceCents: number): Offer => ({
  title: "t", capacityGb: null, merchant, productId: "1", priceCents, oldPriceCents: null, link: null, promo: false,
});

describe("cheapestPerMerchant", () => {
  it("garde le moins cher par marchand, sans tenir compte de la casse", () => {
    const r = cheapestPerMerchant([offer("Orange Mobile", 45000), offer("orange mobile", 42900), offer("Amazon.fr", 43000)]);
    expect(r.map((o) => [o.merchant, o.priceCents])).toEqual([["orange mobile", 42900], ["Amazon.fr", 43000]]);
  });
  it("renvoie une liste vide si aucune offre", () => expect(cheapestPerMerchant([])).toEqual([]));
});

describe("isSuspiciousDrop", () => {
  it("signale une baisse de plus de 60 %", () => {
    expect(isSuspiciousDrop(40000, 15000)).toBe(true);
    expect(isSuspiciousDrop(40000, 16000)).toBe(false); // exactement -60 % : toléré
    expect(isSuspiciousDrop(40000, 30000)).toBe(false);
  });
  it("ne signale rien sans historique ou en cas de hausse", () => {
    expect(isSuspiciousDrop(null, 100)).toBe(false);
    expect(isSuspiciousDrop(10000, 20000)).toBe(false);
  });
});

describe("séries pour la courbe", () => {
  const c = (offerId: number, merchant: string, priceCents: number | null, day: string, status = "ok"): CheckPoint => ({
    offerId, merchant, priceCents, status, checkedAt: new Date(`${day}T07:00:00Z`),
  });
  const checks = [
    c(1, "A", 43000, "2026-12-01"), c(2, "B", 42000, "2026-12-01"),
    c(1, "A", 41000, "2026-12-02"), c(2, "B", null, "2026-12-02", "missing"),
    c(2, "B", 5000, "2026-12-03", "to_verify"), c(1, "A", 44000, "2026-12-03"),
  ];
  it("prix minimum par jour, en ignorant absents et « à vérifier »", () => {
    expect(dailyMinSeries(checks)).toEqual([
      { day: "2026-12-01", priceCents: 42000 },
      { day: "2026-12-02", priceCents: 41000 },
      { day: "2026-12-03", priceCents: 44000 },
    ]);
  });
  it("séries par marchand", () => {
    const s = dailySeriesByMerchant(checks);
    expect(s.A).toHaveLength(3);
    expect(s.B).toEqual([{ day: "2026-12-01", priceCents: 42000 }]);
  });
});
