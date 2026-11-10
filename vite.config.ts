import { defineConfig } from "vite";

export default defineConfig({
  clearScreen: false,
  server: {
    port: 3476,
    strictPort: true,
    watch: { ignored: ["**/src-tauri/**"] },
  },
  build: { target: "esnext", outDir: "dist", emptyOutDir: true },
});
