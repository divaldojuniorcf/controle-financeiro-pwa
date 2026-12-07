// "Posso comprar?": simula a compra nas contas cadastradas e confere se o diagnóstico do
// Dashboard continua "CONTAS EM CONTROLE". Se não, procura a primeira data em que continuaria.
import { contasDoEstado } from "./calculo";
import { calcularDashboard } from "./dashboard";
import { ano, date, edate, eomonth, formatarData, isoParaSerial, mes, nomeDoMes, serialParaIso } from "./datas";
import { fixo } from "./numeros";
import type { DataISO, Estado, Lancamento } from "./tipos";

/** Dias de busca por uma data possível. */
export const DIAS_BUSCA = 366;
export const CATEGORIA_COMPRA = "Outras saídas";

// ---------- fatura do cartão ----------

const diaDe = (serial: number) => Number(serialParaIso(serial).slice(8, 10));

/** Data com o dia pedido, ajustado ao fim do mês (dia 31 em fevereiro → 28/29). */
function noDia(anoMes: number, dia: number): number {
  return Math.min(date(ano(anoMes), mes(anoMes), dia), eomonth(anoMes, 0));
}

/**
 * Vencimento da fatura em que cai uma compra no cartão: a fatura fecha no dia de fechamento;
 * compras até o fechamento vencem no próximo dia de vencimento depois dele; depois do
 * fechamento, entram na fatura seguinte. Sem dia de fechamento, considera 7 dias antes do vencimento.
 */
export function vencimentoDaFatura(compra: number, diaVencimento: number, diaFechamento: number | null): number {
  const primeiro = date(ano(compra), mes(compra), 1);
  let fechamento = diaFechamento
    ? noDia(primeiro, diaFechamento)
    : (() => {
        // fechamento = vencimento − 7 dias, do ciclo cujo fechamento é o próximo a partir da compra
        let v = noDia(primeiro, diaVencimento);
        while (v - 7 < compra) v = noDia(edate(v, 1), diaVencimento);
        return v - 7;
      })();
  if (diaFechamento && fechamento < compra) fechamento = noDia(edate(primeiro, 1), diaFechamento);
  let venc = noDia(date(ano(fechamento), mes(fechamento), 1), diaVencimento);
  if (venc <= fechamento) venc = noDia(edate(date(ano(fechamento), mes(fechamento), 1), 1), diaVencimento);
  return venc;
}

// ---------- simulação ----------

export interface Simulacao {
  produto: string;
  valor: number;
  /** Data da compra. */
  data: DataISO;
  /** "vista": dinheiro, Pix ou débito na data; "cartao": parcelas nos meses seguintes. */
  forma: "vista" | "cartao";
  parcelas: number;
  /** Categoria usada ao lançar a compra (padrão: Outras saídas). */
  categoria?: string;
}

export interface Avaliacao {
  pode: boolean;
  motivos: string[];
}

export interface Resposta extends Avaliacao {
  /** Primeira data em que a compra caberia (quando hoje não cabe). */
  aPartirDe: DataISO | null;
  /** Há contas vencidas em aberto: nenhuma data resolve até elas serem pagas. */
  vencidasEmAberto: number;
}

/** Valor de cada parcela em centavos exatos; a última absorve a diferença. */
export function valoresDasParcelas(valor: number, n: number): number[] {
  const centavos = Math.round(valor * 100);
  const base = Math.floor(centavos / n);
  return Array.from({ length: n }, (_, k) => (k === n - 1 ? centavos - base * (n - 1) : base) / 100);
}

/** Lançamentos que a compra criaria (usados na simulação e no botão "Lançar compra"). */
export function lancamentosDaCompra(sim: Simulacao, diaCartao: number | null, novoId: () => string): Lancamento[] {
  const compra = isoParaSerial(sim.data);
  const nome = sim.produto.trim() || "Compra";
  if (sim.forma === "vista") {
    return [{ id: novoId(), dataEntrada: sim.data, vencimento: sim.data, descricao: nome, tipo: "Saída", categoria: sim.categoria || CATEGORIA_COMPRA, valor: sim.valor, recorrente: "" }];
  }
  const n = Math.max(1, Math.trunc(sim.parcelas));
  const primeiroMes = edate(date(ano(compra), mes(compra), 1), 1);
  const dia = diaCartao ?? diaDe(compra);
  return valoresDasParcelas(sim.valor, n).map((v, k) => {
    const venc = noDia(edate(primeiroMes, k), dia);
    return {
      id: novoId(), dataEntrada: sim.data, vencimento: serialParaIso(venc), descricao: n > 1 ? `${nome} (${k + 1}/${n})` : nome,
      tipo: "Saída", categoria: sim.categoria || CATEGORIA_COMPRA, valor: v, recorrente: n > 1 ? "Mensal" : "",
    };
  });
}

const mesAno = (serial: number) => `${nomeDoMes(serial)}/${ano(serial)}`;

/** Avalia a compra numa data: o diagnóstico tem de continuar "CONTAS EM CONTROLE". */
export function avaliarCompra(estado: Estado, sim: Simulacao, agora = new Date()): Avaliacao {
  const novos = lancamentosDaCompra(sim, estado.parametros.cartaoVencimento ?? null, () => "simulacao");
  const contas = contasDoEstado({ ...estado, lancamentos: [...estado.lancamentos, ...novos] }, agora);
  const datas = sim.forma === "vista"
    ? [isoParaSerial(sim.data)]
    : novos.map((l) => eomonth(isoParaSerial(l.vencimento!), 0));
  const motivos: string[] = [];
  for (const d of datas) {
    const r = calcularDashboard(contas, d);
    if (r.situacao === "✅ CONTAS EM CONTROLE") continue;
    if (sim.forma === "vista" && r.saldoData < 0)
      motivos.push(`Do dia 1 até ${formatarData(d).slice(0, 5)}, o saldo ficaria em déficit de R$ ${fixo(-r.saldoData, 2)}.`);
    if (r.saldoMes < 0) motivos.push(`O saldo de ${mesAno(d)} ficaria em déficit de R$ ${fixo(-r.saldoMes, 2)}.`);
    if (r.entradasMes === 0)
      motivos.push(`Não há entradas cadastradas em ${mesAno(d)} (lance o salário e outras entradas desse mês).`);
    else if (r.comprometimento > r.limiteComprometimento)
      motivos.push(`Em ${mesAno(d)}, as saídas iriam para ${fixo(r.comprometimento * 100, 1)}% das entradas (limite ${fixo(r.limiteComprometimento * 100, 0)}%).`);
    if (r.pagarVencidasEmAberto > 0) motivos.push(`Há R$ ${fixo(r.pagarVencidasEmAberto, 2)} em contas a pagar vencidas e ainda em aberto.`);
  }
  return { pode: motivos.length === 0, motivos: [...new Set(motivos)] };
}

/** Avalia na data pedida e, se não couber, procura a primeira data em que caberia. */
export function possoComprar(estado: Estado, sim: Simulacao, agora = new Date()): Resposta {
  const atual = avaliarCompra(estado, sim, agora);
  const vencidas = calcularDashboard(contasDoEstado(estado, agora), null).pagarVencidasEmAberto;
  if (atual.pode) return { ...atual, aPartirDe: null, vencidasEmAberto: vencidas };
  // Contas vencidas não se resolvem esperando: nenhuma data muda isso.
  if (vencidas > 0) return { ...atual, aPartirDe: null, vencidasEmAberto: vencidas };
  const inicio = isoParaSerial(sim.data);
  for (let d = inicio + 1; d <= inicio + DIAS_BUSCA; d++) {
    if (avaliarCompra(estado, { ...sim, data: serialParaIso(d) }, agora).pode)
      return { ...atual, aPartirDe: serialParaIso(d), vencidasEmAberto: 0 };
  }
  return { ...atual, aPartirDe: null, vencidasEmAberto: 0 };
}
