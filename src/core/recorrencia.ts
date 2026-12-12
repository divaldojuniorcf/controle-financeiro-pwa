// Contas recorrentes: ao lançar, escolhe-se quantas vezes a conta se repete e o app cria
// todas as parcelas na hora (a geração automática de "meses futuros" da planilha foi retirada
// a pedido da usuária).
import { edate, isoParaSerial, serialParaIso } from "./datas";
import { analisarCodigo } from "./pagamento";
import type { Lancamento } from "./tipos";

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
