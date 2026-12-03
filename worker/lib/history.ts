import type { Offer } from "../connectors/serpapi";

/** Une baisse de plus de 60 % d'un relevé à l'autre est suspecte : à vérifier, pas une bonne affaire. */
export const SUSPECT_DROP_RATIO = 0.6;

export const merchantKey = (merchant: string) => merchant.trim().toLowerCase();

/** Garde l'offre la moins chère de chaque marchand (un marchand peut apparaître sur plusieurs fiches). */
export function cheapestPerMerchant(offers: Offer[]): Offer[] {
  const best = new Map<string, Offer>();
  for (const o of offers) {
    const key = merchantKey(o.merchant);
    const current = best.get(key);
    if (!current || o.priceCents < current.priceCents) best.set(key, o);
  }
  return [...best.values()].sort((a, b) => a.priceCents - b.priceCents);
}

/** Vrai si `next` est plus de 60 % sous `previous`. Sans relevé précédent : jamais suspect. */
export function isSuspiciousDrop(previous: number | null, next: number): boolean {
  if (previous === null || previous <= 0) return false;
  return next < previous * (1 - SUSPECT_DROP_RATIO);
}

export type CheckPoint = { offerId: number; merchant: string; priceCents: number | null; status: string; checkedAt: Date };
export type SeriesPoint = { day: string; priceCents: number };

const dayOf = (d: Date) => d.toISOString().slice(0, 10);

/** Prix valides seulement : ni absents, ni « à vérifier ». */
const usable = (c: CheckPoint): c is CheckPoint & { priceCents: number } => c.priceCents !== null && c.status === "ok";

/** Prix le plus bas par jour, tous marchands confondus. */
export function dailyMinSeries(checks: CheckPoint[]): SeriesPoint[] {
  const byDay = new Map<string, number>();
  for (const c of checks.filter(usable)) {
    const day = dayOf(c.checkedAt);
    byDay.set(day, Math.min(byDay.get(day) ?? Infinity, c.priceCents));
  }
  return [...byDay.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([day, priceCents]) => ({ day, priceCents }));
}

/** Prix le plus bas par jour pour chaque marchand. */
export function dailySeriesByMerchant(checks: CheckPoint[]): Record<string, SeriesPoint[]> {
  const groups = new Map<string, CheckPoint[]>();
  for (const c of checks) groups.set(c.merchant, [...(groups.get(c.merchant) ?? []), c]);
  return Object.fromEntries([...groups.entries()].map(([m, list]) => [m, dailyMinSeries(list)]));
}
