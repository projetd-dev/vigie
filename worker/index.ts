import { count, desc, eq, gte } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { searchShopping, SearchError } from "./connectors/serpapi";
import { product, searchLog } from "./db/schema";
import { isAuthorized } from "./lib/auth";
import { quotaExceeded } from "./lib/quota";
import { parseProductInput, parseSearchQuery } from "./lib/validation";

// API_TOKEN est un secret (fichier .dev.vars en local, `wrangler secret put` en production)
type AppEnv = Env & { API_TOKEN?: string; SERPAPI_KEY?: string };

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

      const now = new Date();
      const startOfDay = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
      const startOfMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
      const [[day], [month]] = await Promise.all([
        db.select({ n: count() }).from(searchLog).where(gte(searchLog.searchedAt, startOfDay)),
        db.select({ n: count() }).from(searchLog).where(gte(searchLog.searchedAt, startOfMonth)),
      ]);
      const blocked = quotaExceeded({ day: day?.n ?? 0, month: month?.n ?? 0 });
      if (blocked) return json({ error: blocked }, 429);

      // On journalise avant l'appel : une recherche échouée a pu consommer du quota
      await db.insert(searchLog).values({ query: q.value, searchedAt: now });
      try {
        const candidates = await searchShopping(q.value, env.SERPAPI_KEY);
        return json({ candidates, searchesToday: (day?.n ?? 0) + 1, searchesThisMonth: (month?.n ?? 0) + 1 });
      } catch (e) {
        const message = e instanceof SearchError ? e.message : "Recherche impossible.";
        return json({ error: message }, 502);
      }
    }

    const match = /^\/api\/products\/(\d+)$/.exec(pathname);
    if (match && request.method === "DELETE") {
      const deleted = await db.delete(product).where(eq(product.id, Number(match[1]))).returning({ id: product.id });
      return deleted.length ? json({ ok: true }) : json({ error: "Produit introuvable." }, 404);
    }

    return json({ error: "Introuvable." }, 404);
  },

  async scheduled(_controller, _env, _ctx) {
    // Étape 3 : relevés planifiés. Rien à faire pour l'instant.
  },
} satisfies ExportedHandler<AppEnv>;
