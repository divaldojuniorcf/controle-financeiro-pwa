import basicSsl from "@vitejs/plugin-basic-ssl";
import react from "@vitejs/plugin-react";
import { readFileSync } from "node:fs";
import { defineConfig, type Plugin } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// O servidor de desenvolvimento serve a pasta do projeto; nunca entregar dados pessoais.
const PRIVADOS = /(^|\/)(dados\.json|backup-[^/]*\.json|[^/]*\.xlsx?|[^/]*\.xlsm)(\?|$)/i;
type Middleware = Parameters<Parameters<NonNullable<Plugin["configureServer"]>>[0]["middlewares"]["use"]>[0];
const bloquear: Middleware = (req, res, next) => {
  if (PRIVADOS.test(decodeURIComponent(req.url ?? ""))) {
    res.statusCode = 404;
    res.end();
    return;
  }
  next();
};
/** Publica a lista de novidades (src/app/novidades.json) para a página /admin mostrar o que será liberado. */
const publicarNovidades = (): Plugin => ({
  name: "publicar-novidades",
  generateBundle() {
    this.emitFile({ type: "asset", fileName: "novidades.json", source: readFileSync("src/app/novidades.json", "utf8") });
  },
});

const bloquearDadosPessoais = (): Plugin => ({
  name: "bloquear-dados-pessoais",
  configureServer: (server) => void server.middlewares.use(bloquear),
  configurePreviewServer: (server) => void server.middlewares.use(bloquear),
});

// base "./" permite publicar em qualquer subpasta (ex.: usuario.github.io/controle-financeiro-pwa/).
// Modo "iphone": HTTPS com certificado próprio, porque o Safari só libera a criptografia (PIN) em HTTPS.
export default defineConfig(({ mode }) => ({
  base: "./",
  plugins: [
    ...(mode === "iphone" ? [basicSsl()] : []),
    bloquearDadosPessoais(),
    publicarNovidades(),
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["apple-touch-icon.png", "favicon.png", "marca/*.png"],
      manifest: {
        name: "Vérano Finance",
        short_name: "Vérano Finance",
        description: "Vérano Finance: controle financeiro pessoal (dados só no aparelho).",
        lang: "pt-BR",
        start_url: ".",
        scope: ".",
        display: "standalone",
        orientation: "portrait",
        background_color: "#FFFFFF",
        theme_color: "#111214",
        icons: [
          { src: "icon-192.png", sizes: "192x192", type: "image/png" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
          { src: "icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,png,svg,webmanifest}"],
        navigateFallback: "index.html",
        // Recebe os pushes dos lembretes de vencimento.
        importScripts: ["sw-push.js"],
      },
    }),
  ],
}));
