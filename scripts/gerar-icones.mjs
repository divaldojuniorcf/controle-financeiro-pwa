// Gera os ícones PNG do app a partir de scripts/icone.svg (desenho escolhido pela usuária).
// Uso: npm run icones
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { Resvg } from "@resvg/resvg-js";

const svg = readFileSync(new URL("./icone.svg", import.meta.url), "utf8");

/** Versão "maskable" (Android corta em círculo): o desenho encolhe para caber na área segura. */
function comMargem(original, escala) {
  const d = (100 - 100 * escala) / 2;
  return original
    .replace(/<rect width="100" height="100" fill="(#[0-9A-Fa-f]+)"\/>/, (m, cor) => `${m}\n  <g transform="translate(${d} ${d}) scale(${escala})">`)
    .replace(/<\/svg>\s*$/, "  </g>\n</svg>\n");
}

const png = (fonte, lado) => new Resvg(fonte, { fitTo: { mode: "width", value: lado } }).render().asPng();

mkdirSync("public", { recursive: true });
for (const [nome, lado] of [["icon-192.png", 192], ["icon-512.png", 512], ["apple-touch-icon.png", 180], ["favicon.png", 64]]) {
  writeFileSync(`public/${nome}`, png(svg, lado));
}
writeFileSync("public/icon-maskable-512.png", png(comMargem(svg, 0.8), 512));
console.log("Ícones gerados em public/");
