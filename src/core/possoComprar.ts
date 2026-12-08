// "Posso comprar?": simula a compra nas contas cadastradas. Não pode se as saídas do mês chegarem
// ao limite do Posso comprar (95%) ou, no Pix, faltar dinheiro na data. Sugere a data e a renda a mais.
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

/** Um mês (ou a data, no Pix) em que a compra passaria do limite, com a entrada a mais que resolveria. */
export interface Falta {
  /** Data conferida: a da compra (Pix) ou o fim do mês da parcela (cartão). */
  data: number;
  /** Entrada a mais (R$) que faria a compra caber, recebida até essa data. */
  extra: number;
  /** Comprometimento com a compra, sem e com a entrada a mais. */
  comprometimento: number;
  comprometimentoComExtra: number;
  /** No Pix: faltava dinheiro do dia 1 até a data da compra. */
  faltaDinheiro: boolean;
}

export interface Avaliacao {
  pode: boolean;
  motivos: string[];
  faltas: Falta[];
}

/** Sugestão de quanto a renda precisaria aumentar para comprar já, numa forma de pagamento. */
export interface Sugestao {
  forma: "vista" | "cartao";
  parcelas: number;
  /** Já cabe nesta forma (sem entrada a mais). */
  jaPode: boolean;
  faltas: Falta[];
}

export interface Resposta extends Avaliacao {
  /** Primeira data em que a compra caberia (quando na data pedida não cabe). */
  aPartirDe: DataISO | null;
  /** Total das contas a pagar vencidas em aberto (não impede: vira observação). */
  vencidasEmAberto: number;
  /** Quando não pode: à vista (Pix) e no cartão. */
  sugestoes: Sugestao[];
}

export const LIMITE_POSSO_COMPRAR_PADRAO = 0.95;
export const limitePossoComprar = (p: Estado["parametros"]) => p.limitePossoComprar ?? LIMITE_POSSO_COMPRAR_PADRAO;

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

/** Menor valor em centavos estritamente maior que x (para ficar abaixo do limite). */
const centavoAcima = (x: number) => (Math.floor(x * 100 + 1e-7) + 1) / 100;
/** Menor valor em centavos maior ou igual a x. */
const centavoAteh = (x: number) => Math.ceil(x * 100 - 1e-7) / 100;

/**
 * Avalia a compra (regras combinadas com a usuária): não pode se, no mês, as saídas chegarem ao limite
 * do "Posso comprar?" (95%) das entradas ou passarem dele; no Pix, também não pode se o saldo do dia 1
 * até a data da compra ficar negativo. Contas vencidas em aberto não impedem (viram observação).
 */
export function avaliarCompra(estado: Estado, sim: Simulacao, agora = new Date()): Avaliacao {
  const novos = lancamentosDaCompra(sim, estado.parametros.cartaoVencimento ?? null, () => "simulacao");
  const contas = contasDoEstado({ ...estado, lancamentos: [...estado.lancamentos, ...novos] }, agora);
  const limite = limitePossoComprar(estado.parametros);
  const datas = sim.forma === "vista"
    ? [isoParaSerial(sim.data)]
    : novos.map((l) => eomonth(isoParaSerial(l.vencimento!), 0));
  const motivos: string[] = [];
  const faltas: Falta[] = [];
  for (const d of datas) {
    const r = calcularDashboard(contas, d);
    const porComprometimento = r.comprometimento >= limite;
    const porCaixa = sim.forma === "vista" && r.saldoData < 0;
    if (!porComprometimento && !porCaixa) continue;
    if (porCaixa)
      motivos.push(`Do dia 1 até ${formatarData(d).slice(0, 5)}, o saldo ficaria em déficit de R$ ${fixo(-r.saldoData, 2)}.`);
    if (porComprometimento) {
      if (r.entradasMes === 0)
        motivos.push(`Não há entradas cadastradas em ${mesAno(d)} (lance o salário e outras entradas desse mês).`);
      else
        motivos.push(`Em ${mesAno(d)}, as saídas iriam para ${fixo(r.comprometimento * 100, 1)}% das entradas (limite ${fixo(limite * 100, 0)}%).`);
    }
    const extra = Math.max(
      porComprometimento ? centavoAcima(r.saidasMes / limite - r.entradasMes) : 0,
      porCaixa ? centavoAteh(-r.saldoData) : 0,
    );
    faltas.push({ data: d, extra, comprometimento: r.comprometimento, comprometimentoComExtra: r.saidasMes / (r.entradasMes + extra), faltaDinheiro: porCaixa });
  }
  return { pode: motivos.length === 0, motivos: [...new Set(motivos)], faltas };
}

/** Na data pedida; se não couber, a primeira data em que caberia e quanto a renda precisaria aumentar. */
export function possoComprar(estado: Estado, sim: Simulacao, agora = new Date()): Resposta {
  const atual = avaliarCompra(estado, sim, agora);
  const vencidas = calcularDashboard(contasDoEstado(estado, agora), null).pagarVencidasEmAberto;
  if (atual.pode) return { ...atual, aPartirDe: null, vencidasEmAberto: vencidas, sugestoes: [] };
  const inicio = isoParaSerial(sim.data);
  let aPartirDe: DataISO | null = null;
  for (let d = inicio + 1; d <= inicio + DIAS_BUSCA; d++) {
    if (avaliarCompra(estado, { ...sim, data: serialParaIso(d) }, agora).pode) {
      aPartirDe = serialParaIso(d);
      break;
    }
  }
  // As duas formas, na data pedida. No cartão, as parcelas escolhidas (ou 1x, se a simulação era à vista).
  const sugestoes: Sugestao[] = (["vista", "cartao"] as const).map((forma) => {
    const parcelas = forma === "cartao" && sim.forma === "cartao" ? Math.max(1, Math.trunc(sim.parcelas)) : 1;
    const a = avaliarCompra(estado, { ...sim, forma, parcelas }, agora);
    return { forma, parcelas, jaPode: a.pode, faltas: a.faltas };
  });
  return { ...atual, aPartirDe, vencidasEmAberto: vencidas, sugestoes };
}

// ---------- textos da resposta ----------

/** Porcentagem com 1 casa, arredondada para baixo (94,99% aparece como 94,9%, não 95,0%). */
const pct = (x: number) => `${fixo(Math.floor(x * 1000 + 1e-9) / 10, 1)}%`;

/** Uma frase por forma de pagamento: quanto a renda precisaria aumentar para comprar na data pedida. */
export function frasesDasSugestoes(r: Resposta, sim: Simulacao, limite: number): string[] {
  const lim = `${fixo(limite * 100, 0)}%`;
  return r.sugestoes.map((s) => {
    const nome = s.forma === "vista" ? "No Pix / à vista" : `No cartão em ${s.parcelas}x`;
    if (s.jaPode) return `${nome}: já pode comprar em ${formatarData(isoParaSerial(sim.data))}.`;
    if (s.forma === "vista") {
      const f = s.faltas[0]!;
      const porque = [
        f.comprometimento >= limite ? ` As saídas de ${mesAno(f.data)} ficariam em ${pct(f.comprometimentoComExtra)} da renda, abaixo de ${lim}.` : "",
        f.faltaDinheiro ? " Assim o saldo do dia 1 até a compra não fica negativo." : "",
      ].join("");
      return `${nome}: com mais R$ ${fixo(f.extra, 2)} de entrada até ${formatarData(f.data).slice(0, 5)}, poderá comprar já.${porque}`;
    }
    const meses = s.faltas.map((f) => `R$ ${fixo(f.extra, 2)} a mais em ${mesAno(f.data)} (saídas em ${pct(f.comprometimentoComExtra)})`);
    return `${nome}: com ${meses.join("; ")}, poderá comprar já. Com essas entradas, as saídas de cada mês ficam abaixo de ${lim} da renda.`;
  });
}

/** Observação quando há contas vencidas em aberto (elas não impedem a compra). */
export function observacaoVencidas(r: Resposta): string | null {
  if (r.vencidasEmAberto <= 0) return null;
  const total = `Você tem R$ ${fixo(r.vencidasEmAberto, 2)} em contas a pagar vencidas e em aberto.`;
  if (!r.pode && !r.aPartirDe) return `${total} Quite essas contas também antes da compra.`;
  return `${total} Quitando essas contas, ${r.pode ? "pode comprar nesta data" : `poderá comprar a partir de ${formatarData(isoParaSerial(r.aPartirDe!))}`}.`;
}
