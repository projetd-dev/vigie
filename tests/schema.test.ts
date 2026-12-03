import { describe, expect, it } from "vitest";
import { getTableName } from "drizzle-orm";
import { alert, offer, priceCheck, product } from "../worker/db/schema";

describe("schéma", () => {
  it("expose les quatre tables du modèle de données", () => {
    expect([product, offer, priceCheck, alert].map(getTableName)).toEqual([
      "product",
      "offer",
      "price_check",
      "alert",
    ]);
  });
});
