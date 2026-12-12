// Gera os ícones PNG do app: o V prateado da logo original (public/marca/v-prata.png, recortado por
// scripts/recortar-logo.mjs) centralizado sobre o preto do fundo da logo.
// Uso: npm run icones
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const FUNDO = "#111113"; // cor do fundo da logo original (fundo escuro)
const v = readFileSync("public/marca/v-prata.png");
const larguraV = v.readUInt32BE(16);
const alturaV = v.readUInt32BE(20);
const dataUri = `data:image/png;base64,${v.toString("base64")}`;

/** Ícone quadrado: o V ocupa `ocupa` da altura (menor na versão "maskable", que o Android corta em círculo). */
function svg(ocupa) {
  const h = 100 * ocupa;
  const w = (h * larguraV) / alturaV;
  return `<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" viewBox="0 0 100 100">
  <rect width="100" height="100" fill="${FUNDO}"/>
  <image x="${(100 - w) / 2}" y="${(100 - h) / 2}" width="${w}" height="${h}" xlink:href="${dataUri}"/>
</svg>`;
}

const png = (fonte, lado) => new Resvg(fonte, { fitTo: { mode: "width", value: lado } }).render().asPng();

mkdirSync("public", { recursive: true });
for (const [nome, lado] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180], ["favicon.png", 64]]) {
  writeFileSync(`public/${nome}`, png(svg(0.62), lado));
}
writeFileSync("public/icon-maskable-512.png", png(svg(0.5), 512));
console.log("Ícones gerados em public/");
