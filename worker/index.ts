import { desc, eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { product } from "./db/schema";
import { isAuthorized } from "./lib/auth";
import { parseProductInput } from "./lib/validation";

// API_TOKEN est un secret (fichier .dev.vars en local, `wrangler secret put` en production)
type AppEnv = Env & { API_TOKEN?: string };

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
