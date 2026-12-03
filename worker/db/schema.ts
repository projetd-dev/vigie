import { sqliteTable, text, integer, index } from "drizzle-orm/sqlite-core";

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
  (t) => [index("offer_product_idx").on(t.productId)],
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
    checkedAt: integer("checked_at", { mode: "timestamp" }).notNull(),
    // "ok" | "error" | "to_verify" (baisse > 60 %)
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
