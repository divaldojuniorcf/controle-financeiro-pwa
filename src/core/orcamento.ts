// Orçamento por categoria (pedido da usuária, 12/2026). Regras combinadas:
// - só para categorias de saída (gastos);
// - cada orçamento vale de um mês até outro, ou "sem data para acabar" (ate = null);
// - se dois orçamentos da mesma categoria valem no mesmo mês, vale o cadastrado por último;
// - gasto do mês = tudo o que vence no mês naquela categoria, pago ou em aberto (como as saídas do Dashboard);
// - a partir de 80% do orçamento, aviso; acima de 100%, estourado;
// - sem orçamento, nada muda: o diagnóstico do Dashboard é o mesmo; o orçamento só acrescenta comentários.
import { serialParaIso } from "./datas";
import { textoIgual } from "./itens";
import { fixo, somar } from "./numeros";
import type { ItemConta } from "./tipos";

export interface Orcamento {
  id: string;
  categoria: string;
  /** Valor por mês (R$). */
  valor: number;
  /** Primeiro mês, "aaaa-mm". */
  de: string;
  /** Último mês, "aaaa-mm"; null = sem data para acabar. */
  ate: string | null;
}

export const LIMITE_AVISO = 0.8;
const MES_VALIDO = /^\d{4}-(0[1-9]|1[0-2])$/;

/** "aaaa-mm" do mês de um serial. */
export const mesDoSerial = (serial: number) => serialParaIso(serial).slice(0, 7);

const NOMES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
/** "2027-01" → "jan/2027". */
export const mesCurto = (mes: string) => `${NOMES[Number(mes.slice(5, 7)) - 1]}/${mes.slice(0, 4)}`;

/** Texto do período: "jan/2027 a dez/2027", "a partir de jan/2027" ou "só jan/2027". */
export function textoDoPeriodo(o: Pick<Orcamento, "de" | "ate">): string {
  if (o.ate === null) return `a partir de ${mesCurto(o.de)}`;
  if (o.ate === o.de) return `só ${mesCurto(o.de)}`;
  return `${mesCurto(o.de)} a ${mesCurto(o.ate)}`;
}

/** Problemas no cadastro (vazio = tudo certo). */
export function validarOrcamento(o: Omit<Orcamento, "id">): Partial<Record<"categoria" | "valor" | "de" | "ate", string>> {
  const e: Partial<Record<"categoria" | "valor" | "de" | "ate", string>> = {};
  if (!o.categoria.trim()) e.categoria = "Escolha a categoria.";
  if (!(o.valor > 0)) e.valor = "Informe o valor do orçamento.";
  if (!MES_VALIDO.test(o.de)) e.de = "Escolha o mês de início.";
  if (o.ate !== null && !MES_VALIDO.test(o.ate)) e.ate = "Escolha o mês final ou marque sem data para acabar.";
  else if (o.ate !== null && MES_VALIDO.test(o.de) && o.ate < o.de) e.ate = "O mês final não pode ser antes do inicial.";
  return e;
}

const vale = (o: Orcamento, mes: string) => o.de <= mes && (o.ate === null || mes <= o.ate);

/** Orçamento da categoria no mês ("aaaa-mm"): o último cadastrado que vale nesse mês, ou null. */
export function orcamentoNoMes(orcamentos: Orcamento[], categoria: string, mes: string): Orcamento | null {
  for (let k = orcamentos.length - 1; k >= 0; k--) {
    const o = orcamentos[k]!;
    if (textoIgual(o.categoria, categoria) && vale(o, mes)) return o;
  }
  return null;
}

export type SituacaoOrcamento = "estourado" | "atencao" | "dentro";

export interface LinhaOrcamento {
  categoria: string;
  orcado: number;
  gasto: number;
  /** gasto ÷ orçado. */
  uso: number;
  situacao: SituacaoOrcamento;
}

/** Orçamentos que valem no mês do `diaDoMes`, com o gasto de cada categoria (estourados primeiro). */
export function avaliarOrcamentos(orcamentos: Orcamento[] | undefined, pagar: ItemConta[], diaDoMes: number): LinhaOrcamento[] {
  if (!orcamentos?.length) return [];
  const mes = mesDoSerial(diaDoMes);
  const categorias = [...new Set(orcamentos.filter((o) => vale(o, mes)).map((o) => o.categoria))];
  return categorias
    .map((categoria) => {
      const orcado = orcamentoNoMes(orcamentos, categoria, mes)!.valor;
      const gasto = somar(pagar.filter((i) => mesDoSerial(i.vencimento) === mes && textoIgual(i.categoria, categoria)).map((i) => i.valor));
      const uso = orcado > 0 ? gasto / orcado : 0;
      const situacao: SituacaoOrcamento = uso > 1 + 1e-9 ? "estourado" : uso >= LIMITE_AVISO ? "atencao" : "dentro";
      return { categoria, orcado, gasto, uso, situacao };
    })
    .sort((a, b) => b.uso - a.uso);
}

const reais = (v: number) => `R$ ${fixo(v, 2)}`;
const pct = (x: number) => `${fixo(Math.floor(x * 1000 + 1e-9) / 10, 1)}%`;

/** Uma frase por categoria orçada. */
export function fraseDaLinha(l: LinhaOrcamento): string {
  if (l.situacao === "estourado")
    return `${l.categoria} estourou o orçamento em ${pct(l.uso - 1)} (${reais(l.gasto - l.orcado)} acima dos ${reais(l.orcado)} orçados).`;
  if (l.situacao === "atencao")
    return Math.abs(l.gasto - l.orcado) < 0.005
      ? `${l.categoria} chegou a 100% do orçamento (${reais(l.orcado)}).`
      : `${l.categoria} já usou ${pct(l.uso)} do orçamento (faltam ${reais(l.orcado - l.gasto)} de ${reais(l.orcado)}).`;
  return `${l.categoria} dentro do planejado: usou ${pct(l.uso)} (sobram ${reais(l.orcado - l.gasto)} de ${reais(l.orcado)}).`;
}

/** Resumo do mês, ligando o orçamento ao saldo do mês (déficit ou superávit). */
export function resumoDoOrcamento(linhas: LinhaOrcamento[], saldoMes: number): string {
  if (!linhas.length) return "";
  const estourados = linhas.filter((l) => l.situacao === "estourado").map((l) => l.categoria);
  const atencao = linhas.filter((l) => l.situacao === "atencao").map((l) => l.categoria);
  const lista = (n: string[]) => (n.length === 1 ? n[0]! : `${n.slice(0, -1).join(", ")} e ${n.at(-1)}`);
  if (estourados.length) {
    const quais = `${estourados.length === 1 ? "Orçamento estourado" : "Orçamentos estourados"}: ${lista(estourados)}.`;
    return saldoMes < 0
      ? `O mês está em déficit. ${quais}`
      : `O mês está em superávit, mas fugiu do planejado. ${quais}`;
  }
  const olho = atencao.length ? ` Fique de olho em ${lista(atencao)}, perto do limite.` : "";
  return saldoMes < 0
    ? `O mês está em déficit, mas não por causa das categorias orçadas: todas ficaram dentro do planejado.${olho}`
    : `Tudo correu dentro do planejamento.${olho}`;
}
