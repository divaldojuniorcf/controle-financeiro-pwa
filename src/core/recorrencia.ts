// Contas recorrentes: ao lançar, escolhe-se quantas vezes a conta se repete e o app cria
// todas as parcelas na hora (a geração automática de "meses futuros" da planilha foi retirada
// a pedido da usuária).
import { edate, isoParaSerial, serialParaIso } from "./datas";
import { analisarCodigo } from "./pagamento";
import type { Investimento, Lancamento } from "./tipos";

export const MAX_PARCELAS = 120;

/** Mensal: mesmo dia de cada mês. Semanal: a cada 7 dias (pedido da usuária, para quem recebe por semana). */
export type Frequencia = "Mensal" | "Semanal";
export const FREQUENCIAS: Frequencia[] = ["Mensal", "Semanal"];
export const ehRepeticao = (r: string): r is Frequencia => (FREQUENCIAS as string[]).includes(r);

/** Pix pode ser pago todo mês com o mesmo código; boleto (linha digitável ou código de barras) não. */
export function repeteCodigo(codigo: string | undefined): boolean {
  const c = analisarCodigo(codigo);
  return !!c && c.tipo !== "boleto" && c.tipo !== "barras" && c.tipo !== "convenio";
}

/** Tira o "(3/10)" do fim do nome (útil ao duplicar uma parcela). */
export function semMarcaDeParcela(descricao: string): string {
  return descricao.replace(/\s*\(\d+\/\d+\)\s*$/, "");
}

/**
 * Cria as `total` parcelas de um lançamento: vencimento e data de entrada avançam 1 mês por parcela
 * (mesmo dia, ajustado ao fim do mês) ou 7 dias (semanal), e o nome ganha "(1/10)", "(2/10)"...
 * O código Pix se repete; o código de barras de boleto fica só na primeira parcela.
 */
export function gerarParcelas(
  base: Omit<Lancamento, "id">, total: number, novoId: () => string, frequencia: Frequencia = "Mensal",
): Lancamento[] {
  const n = Math.trunc(total);
  if (!Number.isFinite(n) || n < 1 || n > MAX_PARCELAS) throw new Error(`O número de vezes deve ser de 1 a ${MAX_PARCELAS}.`);
  if (!base.vencimento) throw new Error("Informe o vencimento.");
  const venc = isoParaSerial(base.vencimento);
  const entrada = base.dataEntrada ? isoParaSerial(base.dataEntrada) : null;
  const nome = semMarcaDeParcela(base.descricao.trim());
  const { codigoPagamento, ...semCodigo } = base;
  const avancar = (d: number, k: number) => (frequencia === "Semanal" ? d + 7 * k : edate(d, k));
  return Array.from({ length: n }, (_, k) => {
    const v = avancar(venc, k);
    const comCodigo = codigoPagamento && (k === 0 || repeteCodigo(codigoPagamento));
    return {
      ...semCodigo,
      ...(comCodigo ? { codigoPagamento } : {}),
      id: novoId(),
      descricao: n > 1 ? `${nome} (${k + 1}/${n})` : nome,
      vencimento: serialParaIso(v),
      dataEntrada: serialParaIso(entrada !== null ? avancar(entrada, k) : v),
      recorrente: n > 1 ? frequencia : "",
    };
  });
}

/** "Aluguel (3/10)" → { base: "Aluguel", k: 3, n: 10 }; sem marca de parcela → null. */
export function marcaDeParcela(descricao: string): { base: string; k: number; n: number } | null {
  const m = /^(.*?)\s*\((\d+)\/(\d+)\)\s*$/.exec(descricao);
  return m ? { base: m[1]!.trim(), k: Number(m[2]), n: Number(m[3]) } : null;
}

/** Parcelas seguintes à `original` (mesmo nome, mesmo total, número maior), fora as pagas. */
export function proximasParcelas(lancamentos: Lancamento[], original: Lancamento, pagas: Set<string>): Lancamento[] {
  const m = marcaDeParcela(original.descricao);
  if (!m) return [];
  return lancamentos.filter((l) => {
    const x = marcaDeParcela(l.descricao);
    return l.id !== original.id && !pagas.has(l.id) && !!x && x.base === m.base && x.n === m.n && x.k > m.k && l.tipo === original.tipo;
  });
}

const deslocar = (iso: string | null, dias: number) => (iso && dias ? serialParaIso(isoParaSerial(iso) + dias) : iso);
const diferencaDias = (de: string | null, para: string | null) => (de && para ? isoParaSerial(para) - isoParaSerial(de) : 0);

/**
 * "Deseja alterar as próximas?" (combinado com a usuária): leva para as parcelas seguintes o que mudou
 * na parcela editada: nome (mantendo o "(k/N)" de cada uma), tipo, categoria, valor e o código Pix
 * (boleto não se repete). Se o vencimento ou a data de entrada mudaram, as próximas andam os mesmos dias.
 * As parcelas já pagas (✔) não mudam.
 */
export function alterarProximas(
  lancamentos: Lancamento[], original: Lancamento, editada: Lancamento, pagas: Set<string>,
): { lancamentos: Lancamento[]; alteradas: number } {
  const alvo = new Set(proximasParcelas(lancamentos, original, pagas).map((l) => l.id));
  const base = semMarcaDeParcela(editada.descricao.trim());
  const diasVenc = diferencaDias(original.vencimento, editada.vencimento);
  const diasEntrada = diferencaDias(original.dataEntrada, editada.dataEntrada);
  const codigoMudou = (editada.codigoPagamento ?? "") !== (original.codigoPagamento ?? "");
  const lista = lancamentos.map((l) => {
    if (l.id === original.id) return editada;
    if (!alvo.has(l.id)) return l;
    const m = marcaDeParcela(l.descricao)!;
    const novo: Lancamento = {
      ...l,
      descricao: `${base} (${m.k}/${m.n})`,
      tipo: editada.tipo,
      categoria: editada.categoria,
      valor: editada.valor,
      vencimento: deslocar(l.vencimento, diasVenc),
      dataEntrada: deslocar(l.dataEntrada, diasEntrada),
    };
    if (codigoMudou && (!editada.codigoPagamento || repeteCodigo(editada.codigoPagamento))) {
      if (editada.codigoPagamento) novo.codigoPagamento = editada.codigoPagamento;
      else delete novo.codigoPagamento;
    }
    return novo;
  });
  return { lancamentos: lista, alteradas: alvo.size };
}

// ---------- aportes recorrentes (Investimentos) ----------
// Combinado com a usuária: o aporte pode se repetir (Mensal ou Semanal) N vezes; o nome ganha "(1/N)";
// a data de resgate (se houver) é a MESMA para todos os aportes; ao editar um, pergunta "alterar os próximos?"
// (os já pagos não mudam).

/** Cria os `total` aportes: a data do aporte avança 1 mês ou 7 dias; o resgate é o mesmo para todos. */
export function gerarAportes(
  base: Omit<Investimento, "id">, total: number, novoId: () => string, frequencia: Frequencia = "Mensal",
): Investimento[] {
  const n = Math.trunc(total);
  if (!Number.isFinite(n) || n < 1 || n > MAX_PARCELAS) throw new Error(`O número de vezes deve ser de 1 a ${MAX_PARCELAS}.`);
  if (!base.dataAporte) throw new Error("Informe a data do aporte.");
  const inicio = isoParaSerial(base.dataAporte);
  const nome = semMarcaDeParcela(base.ativo.trim());
  return Array.from({ length: n }, (_, k) => ({
    ...base,
    id: novoId(),
    ativo: n > 1 ? `${nome} (${k + 1}/${n})` : nome,
    dataAporte: serialParaIso(frequencia === "Semanal" ? inicio + 7 * k : edate(inicio, k)),
  }));
}

/** Aportes seguintes ao `original` (mesmo nome, mesmo total, número maior), fora os já pagos. */
export function proximosAportes(investimentos: Investimento[], original: Investimento, pagos: Set<string>): Investimento[] {
  const m = marcaDeParcela(original.ativo);
  if (!m) return [];
  return investimentos.filter((i) => {
    const x = marcaDeParcela(i.ativo);
    return i.id !== original.id && !pagos.has(i.id) && !!x && x.base === m.base && x.n === m.n && x.k > m.k;
  });
}

/** Leva para os aportes seguintes o que mudou: nome, valor, rentabilidade, resgate e (se mudou) o dia do aporte. */
export function alterarProximosAportes(
  investimentos: Investimento[], original: Investimento, editado: Investimento, pagos: Set<string>,
): { investimentos: Investimento[]; alterados: number } {
  const alvo = new Set(proximosAportes(investimentos, original, pagos).map((i) => i.id));
  const base = semMarcaDeParcela(editado.ativo.trim());
  const dias = original.dataAporte && editado.dataAporte ? isoParaSerial(editado.dataAporte) - isoParaSerial(original.dataAporte) : 0;
  const lista = investimentos.map((i) => {
    if (i.id === original.id) return editado;
    if (!alvo.has(i.id)) return i;
    const m = marcaDeParcela(i.ativo)!;
    return {
      ...i,
      ativo: `${base} (${m.k}/${m.n})`,
      valorInvestido: editado.valorInvestido,
      rentabilidadeAA: editado.rentabilidadeAA,
      pctCDI: editado.pctCDI ?? null,
      tipo: editado.tipo,
      dataResgate: editado.dataResgate,
      dataAporte: i.dataAporte && dias ? serialParaIso(isoParaSerial(i.dataAporte) + dias) : i.dataAporte,
    };
  });
  return { investimentos: lista, alterados: alvo.size };
}
