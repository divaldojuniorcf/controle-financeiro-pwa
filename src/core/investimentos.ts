import { anualDoDiario, fatorCDI, serieCDIEmUso, ultimoCDI, type SerieCDI } from "./cdi";
import { isoParaSerial } from "./datas";
import { somar } from "./numeros";
import type { Investimento } from "./tipos";

/** Linha de tblInv com as colunas calculadas (seção 4.10). null = célula vazia. */
export interface InvestimentoCalculado extends Investimento {
  diasAplicados: number | null;
  rendimentoAteHoje: number | null;
  valorAtual: number | null;
  rendimentoProjetado12m: number | null;
  totalProjetado12m: number | null;
  rendimentoNoResgate: number | null;
  /** Taxa ao ano usada: a % ao ano informada ou, em % do CDI, a equivalente com o CDI de hoje. */
  taxaAA: number | null;
}

export interface ResumoInvestimentos {
  totalInvestido: number;
  rendimentoAcumulado: number;
  carteiraAtual: number;
  rendimentoProjetado: number;
  totalProjetado: number;
  rentabilidadeMediaPonderada: number;
}

const serial = (iso: string | null) => (iso ? isoParaSerial(iso) : 0);

export function calcularInvestimento(
  inv: Investimento,
  hoje: number,
  diasProjecao: number,
  serie: SerieCDI | null = serieCDIEmUso(),
): InvestimentoCalculado {
  const vazio = {
    diasAplicados: null, rendimentoAteHoje: null, valorAtual: null,
    rendimentoProjetado12m: null, totalProjetado12m: null, rendimentoNoResgate: null, taxaAA: null,
  };
  if (inv.valorInvestido === null) return { ...inv, ...vazio };
  if (inv.pctCDI && inv.pctCDI > 0) return calcularEmCDI(inv, inv.valorInvestido, inv.pctCDI, hoje, diasProjecao, serie);

  const valor = inv.valorInvestido;
  const taxa = inv.rentabilidadeAA ?? 0;
  const aporte = serial(inv.dataAporte);
  const resgate = inv.dataResgate ? isoParaSerial(inv.dataResgate) : null;
  const juros = (dias: number) => valor * ((1 + taxa) ** (dias / 365) - 1);

  const diasAplicados = Math.max(0, Math.min(hoje, resgate ?? hoje) - aporte);
  const rendimentoAteHoje = juros(diasAplicados);
  const fimProjecao = hoje + diasProjecao;
  const rendimentoProjetado12m = juros(Math.max(0, Math.min(fimProjecao, resgate ?? fimProjecao) - aporte));

  return {
    ...inv,
    diasAplicados,
    rendimentoAteHoje,
    valorAtual: valor + rendimentoAteHoje,
    rendimentoProjetado12m,
    totalProjetado12m: valor + rendimentoProjetado12m,
    rendimentoNoResgate: resgate === null ? null : juros(resgate - aporte),
    taxaAA: inv.rentabilidadeAA,
  };
}

/** Investimento em % do CDI: cada dia útil rende o CDI daquele dia (ver cdi.ts). Sem série ainda, rende 0. */
function calcularEmCDI(inv: Investimento, valor: number, pct: number, hoje: number, diasProjecao: number, serie: SerieCDI | null): InvestimentoCalculado {
  const aporte = serial(inv.dataAporte);
  const resgate = inv.dataResgate ? isoParaSerial(inv.dataResgate) : null;
  const rendimentoAte = (fim: number) => valor * ((fatorCDI(serie, aporte, fim, pct) ?? 1) - 1);
  const fimHoje = Math.min(hoje, resgate ?? hoje);
  const fimProjecao = Math.min(hoje + diasProjecao, resgate ?? hoje + diasProjecao);
  const rendimentoAteHoje = rendimentoAte(fimHoje);
  const rendimentoProjetado12m = rendimentoAte(fimProjecao);
  const u = ultimoCDI(serie);
  return {
    ...inv,
    diasAplicados: Math.max(0, fimHoje - aporte),
    rendimentoAteHoje,
    valorAtual: valor + rendimentoAteHoje,
    rendimentoProjetado12m,
    totalProjetado12m: valor + rendimentoProjetado12m,
    rendimentoNoResgate: resgate === null ? null : rendimentoAte(resgate),
    taxaAA: u ? anualDoDiario(u.taxaDiaria, pct) : null,
  };
}

export function calcularInvestimentos(
  invs: Investimento[],
  hoje: number,
  diasProjecao: number,
): InvestimentoCalculado[] {
  return invs.map((i) => calcularInvestimento(i, hoje, diasProjecao));
}

export function resumirInvestimentos(calc: InvestimentoCalculado[]): ResumoInvestimentos {
  const totalInvestido = somar(calc.map((c) => c.valorInvestido));
  const somaProduto = calc.reduce(
    (s, c) => s + (c.valorInvestido ?? 0) * (c.taxaAA ?? c.rentabilidadeAA ?? 0),
    0,
  );
  return {
    totalInvestido,
    rendimentoAcumulado: somar(calc.map((c) => c.rendimentoAteHoje)),
    carteiraAtual: somar(calc.map((c) => c.valorAtual)),
    rendimentoProjetado: somar(calc.map((c) => c.rendimentoProjetado12m)),
    totalProjetado: somar(calc.map((c) => c.totalProjetado12m)),
    rentabilidadeMediaPonderada: totalInvestido !== 0 ? somaProduto / totalInvestido : 0,
  };
}

export interface GrupoInvestimentos {
  nome: string;
  /** Aportes já feitos (até hoje). */
  investido: number;
  valorHoje: number;
  rendimento: number;
  aportes: number;
}

/**
 * Totais por nome (para que é) ou por tipo (pedido da usuária): só aportes já feitos (data do aporte até hoje),
 * do maior valor para o menor. `chave` diz como agrupar; vazio vira "Sem tipo".
 */
export function agruparInvestimentos(calc: InvestimentoCalculado[], hoje: number, chave: (i: InvestimentoCalculado) => string): GrupoInvestimentos[] {
  const grupos = new Map<string, GrupoInvestimentos>();
  for (const c of calc) {
    if (c.valorInvestido === null || !c.dataAporte || isoParaSerial(c.dataAporte) > hoje) continue;
    const nome = chave(c).trim() || "Sem tipo";
    const g = grupos.get(nome) ?? { nome, investido: 0, valorHoje: 0, rendimento: 0, aportes: 0 };
    g.investido += c.valorInvestido;
    g.valorHoje += c.valorAtual ?? c.valorInvestido;
    g.rendimento += c.rendimentoAteHoje ?? 0;
    g.aportes += 1;
    grupos.set(nome, g);
  }
  return [...grupos.values()].sort((a, b) => b.valorHoje - a.valorHoje);
}

/** Tipos de investimento (lista padrão; a usuária edita em Parâmetros). */
export const TIPOS_INVESTIMENTO_PADRAO = [
  "CDB (Renda fixa)", "LCI (Renda fixa)", "LCA (Renda fixa)", "Tesouro Selic", "Tesouro IPCA+", "Tesouro Prefixado",
  "Poupança", "Fundo imobiliário (FII)", "Ações", "Fundos de investimento", "Previdência", "Criptomoedas", "Outros",
];

export const tiposDeInvestimento = (p: { tiposInvestimento?: string[] }) =>
  (p.tiposInvestimento?.length ? p.tiposInvestimento : TIPOS_INVESTIMENTO_PADRAO).filter((t) => t.trim() !== "");
