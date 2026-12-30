import { defineConfig } from "drizzle-kit";

export default defineConfig({ dialect: "postgresql", schema: "./household/schema.ts", out: "./household/migrations", schemaFilter: ["estate"] });
