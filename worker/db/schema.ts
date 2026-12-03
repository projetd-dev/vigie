import { sqliteTable, text, integer, index, uniqueIndex } from "drizzle-orm/sqlite-core";

// Tous les prix sont en centimes (entiers) pour éviter les erreurs d'arrondi.

export const product = sqliteTable("product", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  // Requête de recherche et identifiant Google Shopping du produit choisi
  query: text("query").notNull(),
  externalId: text("external_id"),
  // Variante : capacité de stockage (Go) à suivre ; null = toutes les capacités
  capacityGb: integer("capacity_gb"),
  targetPriceCents: integer("target_price_cents"),
  active: integer("active", { mode: "boolean" }).notNull().default(true),
  createdAt: integer("created_at", { mode: "timestamp" }).notNull(),
});

export const offer = sqliteTable(
  "offer",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id").notNull().references(() => product.id, { onDelete: "cascade" }),
    merchant: text("merchant").notNull(),
    url: text("url").notNull(),
    // Méthode de relevé : "google_shopping" | "ebay" | "page"
    method: text("method").notNull(),
  },
  // Une offre par marchand et par produit (on garde le prix le plus bas du marchand à chaque relevé)
  (t) => [index("offer_product_idx").on(t.productId), uniqueIndex("offer_product_merchant_uq").on(t.productId, t.merchant)],
);

export const priceCheck = sqliteTable(
  "price_check",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    offerId: integer("offer_id").notNull().references(() => offer.id, { onDelete: "cascade" }),
    priceCents: integer("price_cents"),
    // Ancien prix affiché par le marchand : sert à détecter une promo annoncée
    oldPriceCents: integer("old_price_cents"),
    currency: text("currency").notNull().default("EUR"),
    available: integer("available", { mode: "boolean" }),
    // Marqué « PROMOTION » par le marchand ou l'agrégateur
    promo: integer("promo", { mode: "boolean" }).notNull().default(false),
    checkedAt: integer("checked_at", { mode: "timestamp" }).notNull(),
    // "ok" | "missing" (offre absente du relevé) | "to_verify" (baisse > 60 %)
    status: text("status").notNull(),
    error: text("error"),
  },
  (t) => [index("price_check_offer_date_idx").on(t.offerId, t.checkedAt)],
);

export const alert = sqliteTable("alert", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  productId: integer("product_id").notNull().references(() => product.id, { onDelete: "cascade" }),
  offerId: integer("offer_id").references(() => offer.id, { onDelete: "set null" }),
  // "target" | "all_time_low" | "below_median" | "announced_promo" | "back_in_stock" | "connector_failing"
  type: text("type").notNull(),
  priceCents: integer("price_cents"),
  reason: text("reason").notNull(),
  sentAt: integer("sent_at", { mode: "timestamp" }).notNull(),
});

// Journal des recherches SerpApi, pour respecter le quota gratuit
export const searchLog = sqliteTable("search_log", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  query: text("query").notNull(),
  searchedAt: integer("searched_at", { mode: "timestamp" }).notNull(),
});

// Un passage de collecte par produit (cron ou manuel) : sert au suivi des échecs consécutifs
export const collectRun = sqliteTable(
  "collect_run",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    productId: integer("product_id").notNull().references(() => product.id, { onDelete: "cascade" }),
    ranAt: integer("ran_at", { mode: "timestamp" }).notNull(),
    // "ok" | "error"
    status: text("status").notNull(),
    error: text("error"),
    offersKept: integer("offers_kept").notNull().default(0),
    trigger: text("trigger").notNull(), // "cron" | "manual"
  },
  (t) => [index("collect_run_product_idx").on(t.productId, t.ranAt)],
);
