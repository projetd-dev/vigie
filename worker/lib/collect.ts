import { and, desc, eq } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { fetchOffers, SearchError, type Offer } from "../connectors/serpapi";
import { collectRun, offer, priceCheck, product } from "../db/schema";
import { cheapestPerMerchant, isSuspiciousDrop, merchantKey } from "./history";
import { reserveSearch } from "./searchBudget";

type Product = typeof product.$inferSelect;
export type CollectOutcome =
  | { ok: true; kept: number; suspicious: number }
  | { ok: false; error: string; quota?: boolean };

export type CollectDeps = {
  apiKey: string;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
  now?: Date;
  trigger: "cron" | "manual";
};

const filterCapacity = (offers: Offer[], capacityGb: number | null) =>
  capacityGb === null ? offers : offers.filter((o) => o.capacityGb === capacityGb);

/**
 * Relevé d'un produit : 1 recherche SerpApi, offres filtrées (pertinence, neuf, capacité),
 * meilleur prix par marchand, enregistrement dans l'historique. Ne lève jamais : tout échec
 * est consigné dans `collect_run` (nécessaire au suivi des échecs consécutifs).
 */
export async function collectProduct(db: DrizzleD1Database, p: Product, deps: CollectDeps): Promise<CollectOutcome> {
  const now = deps.now ?? new Date();
  const log = (status: "ok" | "error", offersKept: number, error: string | null) =>
    db.insert(collectRun).values({ productId: p.id, ranAt: now, status, error, offersKept, trigger: deps.trigger });

  const budget = await reserveSearch(db, p.query, now);
  if ("error" in budget) {
    // Quota atteint : pas une panne du connecteur, donc pas comptée comme un échec
    return { ok: false, error: budget.error, quota: true };
  }

  let offers: Offer[];
  try {
    offers = await fetchOffers(p.query, deps.apiKey, { fetchImpl: deps.fetchImpl, baseUrl: deps.baseUrl });
  } catch (e) {
    const message = e instanceof SearchError ? e.message : "Relevé impossible.";
    await log("error", 0, message);
    return { ok: false, error: message };
  }

  const kept = cheapestPerMerchant(filterCapacity(offers, p.capacityGb));
  const keptKeys = new Set(kept.map((o) => merchantKey(o.merchant)));
  const known = await db.select().from(offer).where(eq(offer.productId, p.id));
  const byKey = new Map(known.map((o) => [merchantKey(o.merchant), o]));
  let suspicious = 0;

  for (const o of kept) {
    let row = byKey.get(merchantKey(o.merchant));
    if (!row) {
      [row] = await db
        .insert(offer)
        .values({ productId: p.id, merchant: o.merchant, url: o.link ?? "", method: "google_shopping" })
        .returning();
    } else if (o.link && o.link !== row.url) {
      await db.update(offer).set({ url: o.link }).where(eq(offer.id, row.id));
    }
    if (!row) continue;

    const [last] = await db
      .select({ priceCents: priceCheck.priceCents })
      .from(priceCheck)
      .where(and(eq(priceCheck.offerId, row.id), eq(priceCheck.status, "ok")))
      .orderBy(desc(priceCheck.checkedAt), desc(priceCheck.id))
      .limit(1);
    const suspect = isSuspiciousDrop(last?.priceCents ?? null, o.priceCents);
    if (suspect) suspicious++;

    await db.insert(priceCheck).values({
      offerId: row.id,
      priceCents: o.priceCents,
      oldPriceCents: o.oldPriceCents,
      currency: "EUR",
      available: true,
      promo: o.promo,
      checkedAt: now,
      status: suspect ? "to_verify" : "ok",
    });
  }

  // Marchands connus mais absents de ce relevé : trace d'indisponibilité (utile au « retour en stock »)
  for (const [key, row] of byKey) {
    if (keptKeys.has(key)) continue;
    await db
      .insert(priceCheck)
      .values({ offerId: row.id, priceCents: null, currency: "EUR", available: false, promo: false, checkedAt: now, status: "missing" });
  }

  await log("ok", kept.length, null);
  return { ok: true, kept: kept.length, suspicious };
}

/** Relevé de tous les produits actifs, l'un après l'autre. S'arrête quand le quota est atteint. */
export async function collectAll(db: DrizzleD1Database, deps: CollectDeps): Promise<{ done: number; failed: number }> {
  const products = await db.select().from(product).where(eq(product.active, true));
  let done = 0;
  let failed = 0;
  for (const p of products) {
    const r = await collectProduct(db, p, deps);
    if (r.ok) done++;
    else {
      failed++;
      if (r.quota) break;
    }
  }
  return { done, failed };
}
