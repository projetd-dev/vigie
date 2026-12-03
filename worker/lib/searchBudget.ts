import { count, gte } from "drizzle-orm";
import type { DrizzleD1Database } from "drizzle-orm/d1";
import { searchLog } from "../db/schema";
import { quotaExceeded } from "./quota";

/**
 * Réserve une recherche SerpApi : vérifie les limites puis la journalise (avant l'appel :
 * une recherche échouée a pu consommer du quota). Renvoie un message d'erreur si une limite est atteinte.
 */
export async function reserveSearch(
  db: DrizzleD1Database,
  query: string,
  now = new Date(),
): Promise<{ error: string } | { day: number; month: number }> {
  const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
  const [[day], [month]] = await Promise.all([
    db.select({ n: count() }).from(searchLog).where(gte(searchLog.searchedAt, startOfDay)),
    db.select({ n: count() }).from(searchLog).where(gte(searchLog.searchedAt, startOfMonth)),
  ]);
  const used = { day: day?.n ?? 0, month: month?.n ?? 0 };
  const blocked = quotaExceeded(used);
  if (blocked) return { error: blocked };
  await db.insert(searchLog).values({ query, searchedAt: now });
  return { day: used.day + 1, month: used.month + 1 };
}
