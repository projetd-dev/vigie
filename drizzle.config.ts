import { defineConfig } from "drizzle-kit";

// Drizzle ne fait que générer le SQL ; Wrangler l'applique (db:migrate:local/remote).
export default defineConfig({
  dialect: "sqlite",
  schema: "./worker/db/schema.ts",
  out: "./migrations",
});
