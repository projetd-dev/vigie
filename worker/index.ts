import { count } from "drizzle-orm";
import { drizzle } from "drizzle-orm/d1";
import { product } from "./db/schema";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/api/health") {
      const db = drizzle(env.DB);
      const [row] = await db.select({ n: count() }).from(product);
      return Response.json({ ok: true, produits: row?.n ?? 0 });
    }

    if (url.pathname.startsWith("/api/")) {
      return Response.json({ error: "Introuvable" }, { status: 404 });
    }

    // Le reste est servi par les fichiers statiques (application React)
    return new Response(null, { status: 404 });
  },

  async scheduled(_controller, _env, _ctx) {
    // Étape 3 : relevés planifiés. Rien à faire pour l'instant.
  },
} satisfies ExportedHandler<Env>;
