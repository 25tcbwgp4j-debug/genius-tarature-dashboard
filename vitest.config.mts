// Test leggeri delle funzioni pure (14/12/2026, esame integrale lotto 3 punto 11): `npm test` (anche i vecchi node --test).
// Non tocca la build di Next: vitest è solo una dipendenza di sviluppo e legge solo tests/**/*.test.ts.
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) } },
  test: { include: ["tests/**/*.test.ts"], environment: "node" },
});
