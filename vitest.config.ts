import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // Fuseau fixe pour que les tests d'agenda soient reproductibles.
    env: { TZ: "Europe/Paris" },
  },
});
