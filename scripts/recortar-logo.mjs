// Recorta a logo original da usuária (scripts/logo-original/*.png, 1024×1024) em partes com fundo
// transparente, sem redesenhar: o V, cada letra de "VÉRANO" (para a abertura) e o nome inteiro.
// Uso: node scripts/recortar-logo.mjs   (depois: npm run icones)
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import pngjs from "pngjs";

const { PNG } = pngjs;

// Posições medidas nas imagens originais (as duas versões têm o mesmo desenho e o mesmo lugar).
export const CAIXA_V = { x0: 395, x1: 629, y0: 280, y1: 546 };
export const NOME_Y = { y0: 567, y1: 692 }; // inclui o acento do É
export const LETRAS = [[223, 301], [328, 384], [416, 485], [503, 585], [612, 681], [711, 800]]; // V É R A N O
const MARGEM = 3;

function ler(arquivo) {
  return PNG.sync.read(readFileSync(new URL(`./logo-original/${arquivo}`, import.meta.url)));
}

/** Recorta e tira o fundo: a transparência vem da distância de cada ponto até a cor do fundo. */
function recortar(img, x0, y0, x1, y1, fundoEscuro) {
  const w = x1 - x0 + 1 + 2 * MARGEM;
  const h = y1 - y0 + 1 + 2 * MARGEM;
  const out = new PNG({ width: w, height: h });
  const i0 = 0;
  const fundo = [img.data[i0], img.data[i0 + 1], img.data[i0 + 2]];
  const lumFundo = 0.299 * fundo[0] + 0.587 * fundo[1] + 0.114 * fundo[2];
  const lumTinta = fundoEscuro ? 235 : 20;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = x0 - MARGEM + x;
      const sy = y0 - MARGEM + y;
      const i = (sy * img.width + sx) * 4;
      const o = (y * w + x) * 4;
      const c = [img.data[i], img.data[i + 1], img.data[i + 2]];
      const lum = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2];
      const a = Math.max(0, Math.min(1, (lum - lumFundo) / (lumTinta - lumFundo)));
      for (let k = 0; k < 3; k++) {
        // Tira a mistura com o fundo para a cor da tinta ficar igual à original.
        const v = a > 0.02 ? (c[k] - fundo[k] * (1 - a)) / a : c[k];
        out.data[o + k] = Math.max(0, Math.min(255, Math.round(v)));
      }
      out.data[o + 3] = Math.round(a * 255);
    }
  }
  return PNG.sync.write(out);
}

mkdirSync("public/marca", { recursive: true });
const escura = ler("logo-fundo-escuro.png"); // prata sobre preto: abertura e ícone
const clara = ler("logo-fundo-claro.png"); // preto sobre branco: marca no topo das telas

const { x0, x1, y0, y1 } = CAIXA_V;
writeFileSync("public/marca/v-prata.png", recortar(escura, x0, y0, x1, y1, true));
writeFileSync("public/marca/v-preto.png", recortar(clara, x0, y0, x1, y1, false));
LETRAS.forEach(([a, b], k) => writeFileSync(`public/marca/letra-${k + 1}.png`, recortar(escura, a, NOME_Y.y0, b, NOME_Y.y1, true)));
writeFileSync("public/marca/nome-preto.png", recortar(clara, LETRAS[0][0], NOME_Y.y0, LETRAS[5][1], NOME_Y.y1, false));
console.log("Logo recortada em public/marca/");
