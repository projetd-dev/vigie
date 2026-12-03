import { asc, desc, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { searchShopping, SearchError } from "./connectors/serpapi";
import { collectRun, offer, priceCheck, product } from "./db/schema";
import { isAuthorized } from "./lib/auth";
import { collectAll, collectProduct } from "./lib/collect";
import { dailyMinSeries, dailySeriesByMerchant } from "./lib/history";
import { isCollectTime } from "./lib/schedule";
import { reserveSearch } from "./lib/searchBudget";
import { parseProductInput, parseSearchQuery } from "./lib/validation";

// API_TOKEN est un secret (fichier .dev.vars en local, `wrangler secret put` en production)
// SERPAPI_BASE_URL : surcharge de test, acceptée seulement vers localhost (voir resolveBase)
type AppEnv = Env & { API_TOKEN?: string; SERPAPI_KEY?: string; SERPAPI_BASE_URL?: string };

const json = (data: unknown, status = 200) => Response.json(data, { status });

export default {
  async fetch(request, env: AppEnv) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (!pathname.startsWith("/api/")) {
      // Le reste est servi par les fichiers statiques (application React)
      return new Response(null, { status: 404 });
    }

    // Route publique et minimale : ne révèle aucune donnée
    if (pathname === "/api/health") return json({ ok: true });

    // Tout le reste exige le jeton. Sans jeton configuré, on refuse (échec sécurisé).
    if (!env.API_TOKEN) return json({ error: "API_TOKEN non configuré sur le serveur." }, 503);
    if (!(await isAuthorized(request, env.API_TOKEN))) return json({ error: "Non autorisé." }, 401);

    const db = drizzle(env.DB);

    if (pathname === "/api/products" && request.method === "GET") {
      const rows = await db.select().from(product).orderBy(desc(product.createdAt), desc(product.id));
      return json(rows);
    }

    if (pathname === "/api/products" && request.method === "POST") {
      const body = await request.json().catch(() => null);
      const parsed = parseProductInput(body);
      if (!parsed.ok) return json({ error: parsed.error }, 400);
      const [created] = await db
        .insert(product)
        .values({ ...parsed.value, createdAt: new Date() })
        .returning();
      return json(created, 201);
    }

    if (pathname === "/api/search" && request.method === "GET") {
      const q = parseSearchQuery(url.searchParams.get("q"));
      if (!q.ok) return json({ error: q.error }, 400);
      if (!env.SERPAPI_KEY) return json({ error: "SERPAPI_KEY non configurée sur le serveur." }, 503);

      const budget = await reserveSearch(db, q.value);
      if ("error" in budget) return json({ error: budget.error }, 429);
      try {
        const candidates = await searchShopping(q.value, env.SERPAPI_KEY, { baseUrl: env.SERPAPI_BASE_URL });
        return json({ candidates, searchesToday: budget.day, searchesThisMonth: budget.month });
      } catch (e) {
        const message = e instanceof SearchError ? e.message : "Recherche impossible.";
        return json({ error: message }, 502);
      }
    }

    const collectMatch = /^\/api\/products\/(\d+)\/collect$/.exec(pathname);
    if (collectMatch && request.method === "POST") {
      if (!env.SERPAPI_KEY) return json({ error: "SERPAPI_KEY non configurée sur le serveur." }, 503);
      const [p] = await db.select().from(product).where(eq(product.id, Number(collectMatch[1])));
      if (!p) return json({ error: "Produit introuvable." }, 404);
      const r = await collectProduct(db, p, { apiKey: env.SERPAPI_KEY, baseUrl: env.SERPAPI_BASE_URL, trigger: "manual" });
      return r.ok ? json(r) : json({ error: r.error }, r.quota ? 429 : 502);
    }

    const historyMatch = /^\/api\/products\/(\d+)\/history$/.exec(pathname);
    if (historyMatch && request.method === "GET") {
      const id = Number(historyMatch[1]);
      const [p] = await db.select().from(product).where(eq(product.id, id));
      if (!p) return json({ error: "Produit introuvable." }, 404);

      const offers = await db.select().from(offer).where(eq(offer.productId, id));
      const checks = offers.length
        ? await db
            .select({
              offerId: priceCheck.offerId,
              priceCents: priceCheck.priceCents,
              oldPriceCents: priceCheck.oldPriceCents,
              promo: priceCheck.promo,
              available: priceCheck.available,
              status: priceCheck.status,
              checkedAt: priceCheck.checkedAt,
            })
            .from(priceCheck)
            .where(inArray(priceCheck.offerId, offers.map((o) => o.id)))
            .orderBy(asc(priceCheck.checkedAt), asc(priceCheck.id))
        : [];
      const nameOf = new Map(offers.map((o) => [o.id, o.merchant]));
      const points = checks.map((c) => ({ ...c, merchant: nameOf.get(c.offerId) ?? "?" }));
      const runs = await db.select().from(collectRun).where(eq(collectRun.productId, id)).orderBy(desc(collectRun.ranAt), desc(collectRun.id)).limit(5);

      return json({
        product: p,
        offers: offers
          .map((o) => {
            const mine = points.filter((c) => c.offerId === o.id);
            const lastKnown = mine.filter((c) => c.priceCents !== null).at(-1);
            return {
              id: o.id,
              merchant: o.merchant,
              url: o.url,
              latest: mine.at(-1) ?? null,
              // Dernier prix connu : affiché grisé quand l'offre est absente du dernier relevé
              lastKnown: lastKnown ? { priceCents: lastKnown.priceCents, checkedAt: lastKnown.checkedAt } : null,
            };
          })
          .sort((a, b) => (a.latest?.priceCents ?? a.lastKnown?.priceCents ?? Infinity) - (b.latest?.priceCents ?? b.lastKnown?.priceCents ?? Infinity)),
        series: { min: dailyMinSeries(points), byMerchant: dailySeriesByMerchant(points) },
        runs,
      });
    }

    const match = /^\/api\/products\/(\d+)$/.exec(pathname);
    if (match && request.method === "DELETE") {
      const deleted = await db.delete(product).where(eq(product.id, Number(match[1]))).returning({ id: product.id });
      return deleted.length ? json({ ok: true }) : json({ error: "Produit introuvable." }, 404);
    }

    return json({ error: "Introuvable." }, 404);
  },

  async scheduled(controller, env, ctx) {
    // Deux crons (06:00 et 07:00 UTC) couvrent l'heure d'été et d'hiver : un seul tombe à 8h à Paris
    if (!isCollectTime(new Date(controller.scheduledTime))) return;
    if (!env.SERPAPI_KEY) return; // pas de clé : rien à relever
    ctx.waitUntil(collectAll(drizzle(env.DB), { apiKey: env.SERPAPI_KEY, baseUrl: env.SERPAPI_BASE_URL, trigger: "cron" }));
  },
} satisfies ExportedHandler<AppEnv>;
