import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import path from "path";
import fs from "fs";
import { fileURLToPath } from "url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const HTML_ENTRY_ALIASES = [
  "results.html",
  "product.html",
  "profile.html",
  "saved.html",
  "login.html",
  "signup.html",
  "forgot-password.html",
  "reset-password.html",
  "add-product.html",
  "admin.html",
  "inventory.html"
];

function spaHtmlAliasesPlugin() {
  return {
    name: "nutrisearch-spa-html-aliases",
    closeBundle() {
      const outDir = path.resolve(__dirname, "dist");
      const indexFile = path.join(outDir, "index.html");
      if (!fs.existsSync(indexFile)) return;
      const html = fs.readFileSync(indexFile, "utf8");
      for (const alias of HTML_ENTRY_ALIASES) {
        fs.writeFileSync(path.join(outDir, alias), html, "utf8");
      }
    }
  };
}

export default defineConfig({
  plugins: [react(), spaHtmlAliasesPlugin()],
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src")
    }
  },
  server: {
    port: 5173,
    proxy: {
      "/api": {
        target: "http://localhost:3000",
        changeOrigin: true
      }
    }
  },
  build: {
    outDir: "dist",
    emptyOutDir: true
  }
});
