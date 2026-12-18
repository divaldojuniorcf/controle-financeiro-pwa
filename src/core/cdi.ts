// Investimentos em % do CDI (pedido da usuária, 12/2026), como bancos e corretoras fazem no pós-fixado:
// cada dia útil rende o CDI DAQUELE dia (série 12 do Banco Central, taxa diária em %), vezes a % contratada.
// Ex.: aplicou com o CDI em 13% e no dia seguinte ele mudou: os dias até a mudança renderam 13%, os seguintes
// a taxa nova. Para o futuro (projeção e resgate), usa o CDI do último dia publicado, em dias úteis (seg. a sex.,
// sem contar feriados: é uma estimativa).
import { diaDaSemana, isoParaSerial, serialParaIso } from "./datas";
import type { DataISO } from "./tipos";

/** Série do CDI diário: [data, taxa do dia em %], em ordem de data (ex.: ["2026-12-17", 0.050788]). */
export interface SerieCDI {
  dias: [DataISO, number][];
}

/** Taxa ao ano (base 252 dias úteis) a partir da taxa diária em %. */
export const anualDoDiario = (taxaDiariaPct: number, pct = 1) => (1 + (pct * taxaDiariaPct) / 100) ** 252 - 1;
/** Taxa ao mês equivalente a uma taxa ao ano. */
export const mensalDoAnual = (aa: number) => (1 + aa) ** (1 / 12) - 1;

/** Último dia publicado (data e taxa diária), ou null sem série. */
export function ultimoCDI(serie: SerieCDI | null | undefined): { data: DataISO; taxaDiaria: number } | null {
  const u = serie?.dias.at(-1);
  return u ? { data: u[0], taxaDiaria: u[1] } : null;
}

/** Dias úteis (seg. a sex.) em [de, ate). */
export function diasUteis(de: number, ate: number): number {
  let n = 0;
  for (let d = de; d < ate; d++) {
    const s = diaDaSemana(d); // 0 = domingo, 6 = sábado
    if (s !== 0 && s !== 6) n++;
  }
  return n;
}

/**
 * Fator de correção de `de` até `ate` (exclusive), com `pct` do CDI (1 = 100%). Usa a taxa real de cada dia da
 * série; depois do último dia publicado, a última taxa em dias úteis. Sem série, devolve null.
 */
export function fatorCDI(serie: SerieCDI | null | undefined, de: number, ate: number, pct: number): number | null {
  const u = ultimoCDI(serie);
  if (!u || ate <= de) return u ? 1 : null;
  const deIso = serialParaIso(de);
  const ateIso = serialParaIso(ate);
  let fator = 1;
  for (const [data, taxa] of serie!.dias) {
    if (data >= deIso && data < ateIso) fator *= 1 + (pct * taxa) / 100;
  }
  const depoisDaSerie = Math.max(de, isoParaSerial(u.data) + 1);
  return fator * (1 + (pct * u.taxaDiaria) / 100) ** diasUteis(depoisDaSerie, ate);
}

/** Junta séries (a mais nova prevalece no mesmo dia), em ordem de data. */
export function juntarSeries(a: SerieCDI | null | undefined, b: SerieCDI | null | undefined): SerieCDI {
  const m = new Map<DataISO, number>([...(a?.dias ?? []), ...(b?.dias ?? [])]);
  return { dias: [...m.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)) };
}

/** Converte a resposta do Banco Central ([{data:"dd/mm/aaaa", valor:"0,05"}]) na série. */
export function serieDoBancoCentral(json: unknown): SerieCDI {
  if (!Array.isArray(json)) throw new Error("Resposta do Banco Central em formato inesperado.");
  const dias: [DataISO, number][] = [];
  for (const x of json as { data?: unknown; valor?: unknown }[]) {
    const m = typeof x?.data === "string" ? /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(x.data) : null;
    const v = typeof x?.valor === "string" ? Number(x.valor.replace(",", ".")) : NaN;
    if (m && Number.isFinite(v)) dias.push([`${m[3]}-${m[2]}-${m[1]}`, v]);
  }
  return juntarSeries(null, { dias });
}

// Série em uso pelo app (carregada do Banco Central e guardada no aparelho). Fica aqui para os cálculos
// (contas, Dashboard, Posso comprar?) usarem a mesma série sem passar por todas as funções.
let serieEmUso: SerieCDI | null = null;
export const usarSerieCDI = (s: SerieCDI | null) => { serieEmUso = s; };
export const serieCDIEmUso = () => serieEmUso;
