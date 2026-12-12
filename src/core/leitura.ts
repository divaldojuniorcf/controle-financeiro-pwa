// Leitura pela câmera (Lançamentos): código de barras do boleto (44 dígitos, ITF) ou QR Code do Pix.
// Combinado com a usuária: preenche o código, o valor e, quando o boleto tiver, o vencimento.
// O código de barras é convertido na linha digitável (o que os apps de banco aceitam colar) e os
// dígitos verificadores são conferidos, para não aceitar uma leitura errada da câmera.
import { date, isoParaSerial, serialParaIso } from "./datas";
import type { DataISO } from "./tipos";

export interface Leitura {
  tipo: "boleto" | "convenio" | "pix";
  /** O que vai para o campo "Código Pix ou do boleto". */
  codigo: string;
  valor: number | null;
  vencimento: DataISO | null;
}

/** Módulo 10 (linha digitável e arrecadação com identificador 6 ou 7). */
export function modulo10(numeros: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = numeros.length - 1; i >= 0; i--) {
    const p = Number(numeros[i]) * peso;
    soma += p > 9 ? p - 9 : p;
    peso = peso === 2 ? 1 : 2;
  }
  return (10 - (soma % 10)) % 10;
}

/** Módulo 11 com pesos 2 a 9 (da direita para a esquerda). */
function soma11(numeros: string): number {
  let soma = 0;
  let peso = 2;
  for (let i = numeros.length - 1; i >= 0; i--) {
    soma += Number(numeros[i]) * peso;
    peso = peso === 9 ? 2 : peso + 1;
  }
  return soma;
}

/** DV geral do código de barras bancário: 0, 10 e 11 viram 1. */
function dvBancario(numeros: string): number {
  const dv = 11 - (soma11(numeros) % 11);
  return dv === 0 || dv === 10 || dv === 11 ? 1 : dv;
}

/** DV de arrecadação (contas de consumo e tributos) em módulo 11: resto 0 ou 1 vira 0; 10 vira 1. */
function dvArrecadacao11(numeros: string): number {
  const resto = soma11(numeros) % 11;
  return resto === 0 || resto === 1 ? 0 : resto === 10 ? 1 : 11 - resto;
}

const BASE_ANTIGA = date(1997, 10, 7);
/** A partir de 22/02/2025 o fator de vencimento recomeçou em 1000 (regra da FEBRABAN). */
const BASE_NOVA = date(2025, 2, 22);

/** Vencimento a partir do fator (4 dígitos): escolhe, entre as duas bases, a data mais perto de hoje. */
export function vencimentoDoFator(fator: number, hoje: number): DataISO | null {
  if (!fator) return null;
  const antiga = BASE_ANTIGA + fator;
  const nova = fator >= 1000 ? BASE_NOVA + (fator - 1000) : null;
  const escolhida = nova !== null && Math.abs(nova - hoje) < Math.abs(antiga - hoje) ? nova : antiga;
  return serialParaIso(escolhida);
}

/** Boleto bancário: código de barras de 44 dígitos → linha digitável de 47, valor e vencimento. */
function boletoBancario(b: string, hoje: number): Leitura | null {
  if (dvBancario(b.slice(0, 4) + b.slice(5)) !== Number(b[4])) return null;
  const campo = (s: string) => s + modulo10(s);
  const linha = campo(b.slice(0, 4) + b.slice(19, 24)) + campo(b.slice(24, 34)) + campo(b.slice(34, 44)) + b[4] + b.slice(5, 19);
  const valor = Number(b.slice(9, 19)) / 100;
  return { tipo: "boleto", codigo: linha, valor: valor > 0 ? valor : null, vencimento: vencimentoDoFator(Number(b.slice(5, 9)), hoje) };
}

/** Contas de consumo e tributos (começam com 8): 4 blocos de 11 dígitos, cada um com seu DV. */
function arrecadacao(b: string): Leitura | null {
  const id = b[2]!;
  const mod10 = id === "6" || id === "7";
  if (!mod10 && id !== "8" && id !== "9") return null;
  const dv = mod10 ? modulo10 : dvArrecadacao11;
  if (dv(b.slice(0, 3) + b.slice(4)) !== Number(b[3])) return null;
  const linha = [0, 11, 22, 33].map((i) => b.slice(i, i + 11) + dv(b.slice(i, i + 11))).join("");
  // 6 e 8: o campo é o valor em reais; 7 e 9: valor de referência (não é dinheiro).
  const valor = id === "6" || id === "8" ? Number(b.slice(4, 15)) / 100 : 0;
  return { tipo: "convenio", codigo: linha, valor: valor > 0 ? valor : null, vencimento: null };
}

/** Valor do Pix (campo 54 do "copia e cola"), se o QR tiver. */
export function valorDoPix(payload: string): number | null {
  let i = 0;
  while (i + 4 <= payload.length) {
    const tag = payload.slice(i, i + 2);
    const tam = Number(payload.slice(i + 2, i + 4));
    if (!Number.isInteger(tam)) return null;
    const v = payload.slice(i + 4, i + 4 + tam);
    if (tag === "54") {
      const n = Number(v);
      return Number.isFinite(n) && n > 0 ? n : null;
    }
    i += 4 + tam;
  }
  return null;
}

/** Interpreta o que a câmera leu. null = leitura inválida (a câmera continua tentando). */
export function interpretarLeitura(texto: string, hojeIso: DataISO): Leitura | null {
  const t = texto.trim();
  if (/^000201/.test(t)) return { tipo: "pix", codigo: t, valor: valorDoPix(t), vencimento: null };
  if (!/^\d{44}$/.test(t)) return null;
  return t[0] === "8" ? arrecadacao(t) : boletoBancario(t, isoParaSerial(hojeIso));
}
