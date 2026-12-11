import { defineConfig } from "vite";

// Service worker phải là một file duy nhất ở /sw.js.
export default defineConfig({
  publicDir: false,
  build: {
    emptyOutDir: false,
    lib: { entry: "src/client/sw.ts", formats: ["iife"], name: "sw", fileName: () => "sw.js" },
  },
});
