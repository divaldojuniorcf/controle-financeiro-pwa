import { ano, eomonth, formatarData, nomeDoMes, primeiroDiaDoMes } from "./datas";
import { somar } from "./numeros";
import type { ItemConta, Lancamento, TipoBaixa } from "./tipos";

/** "Mês escolhido": o mês inteiro. "Período": de uma data até outra (um dia só, se forem iguais). Pedidos da usuária. */
export type Visualizar = "Data / mês atual" | "Mês escolhido" | "Período" | "Todas as datas";
export const OPCOES_VISUALIZAR: Visualizar[] = ["Data / mês atual", "Mês escolhido", "Período", "Todas as datas"];

export interface FiltroContas {
  /** Serial da data escolhida; null = mês de Hoje. */
  dataEscolhida: number | null;
  visualizar: Visualizar;
  /** Serial de um dia do mês escolhido (modo "Mês escolhido"); null = mês de Hoje. */
  mesEscolhido?: number | null;
  /** Modo "Período" (seriais); vazios = do dia 1 do mês de Hoje até Hoje. */
  periodoDe?: number | null;
  periodoAte?: number | null;
}

/** Período do modo "Período": de/até (em qualquer ordem); vazio = do dia 1 do mês de Hoje até Hoje. */
export function periodoEscolhido(filtro: FiltroContas, hoje: number): Periodo {
  const de = filtro.periodoDe ?? primeiroDiaDoMes(hoje);
  const ate = filtro.periodoAte ?? hoje;
  return { inicio: Math.min(de, ate), fim: Math.max(de, ate) };
}

export interface Periodo {
  inicio: number;
  fim: number;
}

/** Mês de Hoje (sem data escolhida) ou a data exata. */
export function periodoDoFiltro(dataEscolhida: number | null, hoje: number): Periodo {
  if (dataEscolhida === null) return { inicio: primeiroDiaDoMes(hoje), fim: eomonth(hoje, 0) };
  return { inicio: dataEscolhida, fim: dataEscolhida };
}

const dentro = (v: number, p: Periodo) => v >= p.inicio && v <= p.fim;

/** Itens do filtro (seção 4.6), sem ordenar. */
export function filtrarItens(itens: ItemConta[], filtro: FiltroContas, hoje: number): ItemConta[] {
  if (filtro.visualizar === "Todas as datas") return itens;
  const p = filtro.visualizar === "Mês escolhido" ? periodoDoFiltro(null, filtro.mesEscolhido ?? hoje)
    : filtro.visualizar === "Período" ? periodoEscolhido(filtro, hoje)
    : periodoDoFiltro(filtro.dataEscolhida, hoje);
  return itens.filter((i) => dentro(i.vencimento, p));
}

/** Em aberto primeiro, depois pagos; dentro de cada grupo, vencimento crescente (ordem estável). */
export function ordenarItens(itens: ItemConta[]): ItemConta[] {
  return [...itens].sort(
    (a, b) => Number(a.pago) - Number(b.pago) || a.vencimento - b.vencimento || a.indice - b.indice,
  );
}

export function listaDeContas(itens: ItemConta[], filtro: FiltroContas, hoje: number): ItemConta[] {
  return ordenarItens(filtrarItens(itens, filtro, hoje));
}

export interface CardsContas {
  totalNoPeriodo: number;
  emAbertoNoPeriodo: number;
  totalEmAberto: number;
  emAtraso: number;
}

/** Cards de Contas a Pagar/Receber (seção 4.7). */
export function cardsDeContas(itens: ItemConta[], filtro: FiltroContas, hoje: number): CardsContas {
  const doFiltro = filtrarItens(itens, filtro, hoje);
  const abertos = itens.filter((i) => !i.pago);
  return {
    totalNoPeriodo: somar(doFiltro.map((i) => i.valor)),
    emAbertoNoPeriodo: somar(doFiltro.filter((i) => !i.pago).map((i) => i.valor)),
    totalEmAberto: somar(abertos.map((i) => i.valor)),
    emAtraso: somar(abertos.filter((i) => i.vencimento < hoje).map((i) => i.valor)),
  };
}

/** Textos que mudam entre Contas a Pagar e Contas a Receber. */
export const TEXTOS_CONTAS = {
  Pagar: {
    titulo: "Contas a Pagar",
    ajuda:
      "Marque ✔ na conta paga: ela vai para o final da lista. Para desfazer, marque ✔ de novo.",
    listaTodas: "TODAS AS CONTAS",
    listaMes: "CONTAS DO MÊS ATUAL",
    listaDoMes: "CONTAS DE",
    listaData: "CONTAS DA DATA ESCOLHIDA",
    sufixo: " (pagas no final)",
    vazio: "Nenhuma conta neste período",
    situacaoBaixado: "✔ Pago",
    emAtraso: "Em atraso (vencidas e abertas)",
  },
  Receber: {
    titulo: "Contas a Receber",
    ajuda:
      "Marque ✔ no valor recebido: ele vai para o final da lista. Para desfazer, marque ✔ de novo.",
    listaTodas: "TODOS OS RECEBIMENTOS",
    listaMes: "RECEBIMENTOS DO MÊS ATUAL",
    listaDoMes: "RECEBIMENTOS DE",
    listaData: "RECEBIMENTOS DA DATA ESCOLHIDA",
    sufixo: " (recebidos no final)",
    vazio: "Nenhum recebimento neste período",
    situacaoBaixado: "✔ Recebido",
    emAtraso: "Em atraso (vencidos e abertos)",
  },
} as const;

export function tituloDaLista(tipo: TipoBaixa, filtro: FiltroContas, hoje = 0): string {
  const t = TEXTOS_CONTAS[tipo];
  const p = periodoEscolhido(filtro, hoje);
  const base =
    filtro.visualizar === "Todas as datas" ? t.listaTodas
      : filtro.visualizar === "Período" ? (p.inicio === p.fim ? `${t.listaDoMes} ${formatarData(p.inicio)}` : `${t.listaDoMes} ${formatarData(p.inicio)} A ${formatarData(p.fim)}`)
      : filtro.visualizar === "Mês escolhido" ? `${t.listaDoMes} ${nomeDoMes(filtro.mesEscolhido ?? 0).toUpperCase()}/${ano(filtro.mesEscolhido ?? 0)}`
      : filtro.dataEscolhida === null ? t.listaMes
      : t.listaData;
  return base + t.sufixo;
}

export function situacaoDoItem(tipo: TipoBaixa, item: ItemConta): string {
  return item.pago ? TEXTOS_CONTAS[tipo].situacaoBaixado : "Em aberto";
}

// ---------- Pagas e Recebidas (seção 4.8) ----------

export interface LinhaBaixada {
  tipo: "Pago" | "Recebido";
  item: ItemConta;
}

export interface PagasERecebidas {
  totalPago: number;
  totalRecebido: number;
  saldo: number;
  tituloLista: string;
  /** Baixas do mês de Hoje ou da data escolhida, por vencimento. */
  doPeriodo: LinhaBaixada[];
  /** Todas as baixas, por vencimento. */
  todas: LinhaBaixada[];
}

export function pagasERecebidas(
  pagar: ItemConta[],
  receber: ItemConta[],
  dataEscolhida: number | null,
  hoje: number,
): PagasERecebidas {
  const totalPago = somar(pagar.filter((i) => i.pago).map((i) => i.valor));
  const totalRecebido = somar(receber.filter((i) => i.pago).map((i) => i.valor));
  // Pagos primeiro e depois recebidos, ordenados por vencimento (ordem estável).
  const juntas: LinhaBaixada[] = [
    ...pagar.filter((i) => i.pago).map((item) => ({ tipo: "Pago" as const, item })),
    ...receber.filter((i) => i.pago).map((item) => ({ tipo: "Recebido" as const, item })),
  ];
  const todas = juntas
    .map((l, pos) => ({ l, pos }))
    .sort((a, b) => a.l.item.vencimento - b.l.item.vencimento || a.pos - b.pos)
    .map((x) => x.l);
  const p = periodoDoFiltro(dataEscolhida, hoje);
  return {
    totalPago,
    totalRecebido,
    saldo: totalRecebido - totalPago,
    tituloLista: dataEscolhida === null ? "BAIXAS DO MÊS ATUAL" : "BAIXAS DA DATA ESCOLHIDA",
    doPeriodo: todas.filter((l) => dentro(l.item.vencimento, p)),
    todas,
  };
}

export const VAZIO_BAIXAS_PERIODO = "Nenhuma baixa neste período";
export const VAZIO_BAIXAS_TODAS = "Nenhuma baixa registrada";

// ---------- Bolinhas do calendário de "Data escolhida" ----------

/** "aberto": o dia tem alguma conta em aberto; "pago": todas as contas do dia já foram baixadas. */
export type MarcaDia = "aberto" | "pago";

export function marcasPorDia(itens: ItemConta[]): Map<number, MarcaDia> {
  const marcas = new Map<number, MarcaDia>();
  for (const i of itens) {
    if (!i.vencimento) continue;
    if (!i.pago) marcas.set(i.vencimento, "aberto");
    else if (!marcas.has(i.vencimento)) marcas.set(i.vencimento, "pago");
  }
  return marcas;
}

// ---------- Pesquisa por nome (todas as datas) ----------

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

/** Contas cujo nome contém o termo (sem diferenciar maiúsculas e acentos), em qualquer data, na ordem da lista. */
export function pesquisarItens(itens: ItemConta[], termo: string): ItemConta[] {
  const t = semAcento(termo.trim());
  if (t === "") return [];
  return ordenarItens(itens.filter((i) => semAcento(i.descricao).includes(t)));
}

/** Itens cujo nome contém o termo (sem diferenciar maiúsculas e acentos), na ordem da lista. Vazio = todos. */
export function pesquisarPorNome<T>(itens: T[], termo: string, nome: (x: T) => string): T[] {
  const t = semAcento(termo.trim());
  return t === "" ? itens : itens.filter((x) => semAcento(nome(x)).includes(t));
}

/** Lançamentos pela descrição. */
export const pesquisarLancamentos = (lancamentos: Lancamento[], termo: string) => pesquisarPorNome(lancamentos, termo, (l) => l.descricao);

/** "Marcar tudo" no "Marcar vários": só as contas visíveis na lista que ainda estão em aberto (sem ✔). */
export function chavesParaMarcarTudo(lista: ItemConta[]): string[] {
  return lista.filter((i) => !i.pago).map((i) => i.chave);
}

/** Total e quantidade dos selecionados que estão visíveis na lista (os escondidos pela pesquisa não contam). */
export function totalDosMarcados(lista: ItemConta[], marcados: ReadonlySet<string>): { quantidade: number; total: number } {
  let quantidade = 0;
  let total = 0;
  for (const i of lista) {
    if (!marcados.has(i.chave)) continue;
    quantidade++;
    total += i.valor ?? 0;
  }
  return { quantidade, total: Math.round(total * 100) / 100 };
}
