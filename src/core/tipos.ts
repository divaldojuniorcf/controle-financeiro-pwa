/** Data civil no formato "aaaa-mm-dd" (sem hora e sem fuso). */
export type DataISO = string;

export type TipoLancamento = "Entrada" | "Saída";
export type TipoBaixa = "Pagar" | "Receber";
export type Origem = "Lançamento" | "Investimento";

/** Linha da tabela tblLanc. A ordem do array é a ordem das linhas na planilha. */
export interface Lancamento {
  id: string;
  dataEntrada: DataISO | null;
  vencimento: DataISO | null;
  descricao: string;
  tipo: string; // "Entrada" | "Saída" (texto livre na planilha; só esses dois geram itens)
  categoria: string;
  valor: number | null;
  recorrente: string; // "" | "Mensal" | "Semanal"
  /** Como foi pago (contas instantâneas). */
  formaPagamento?: "dinheiro" | "pix" | "debito" | "cartao";
  /** Pix copia e cola ou linha digitável/código de barras do boleto (só para saídas; não existe na planilha). */
  codigoPagamento?: string;
}

/** Linha da tabela tblInv (só os campos digitados). */
export interface Investimento {
  id: string;
  dataAporte: DataISO | null;
  ativo: string;
  valorInvestido: number | null;
  rentabilidadeAA: number | null; // 0,135 = 13,5% a.a.
  dataResgate: DataISO | null;
  /** Rende em % do CDI (1,1 = 110% do CDI), no lugar da % ao ano. Vazio = usa rentabilidadeAA. */
  pctCDI?: number | null;
  /** Tipo do investimento (ex.: "CDB (Renda fixa)"); o campo `ativo` é o nome (para que é). */
  tipo?: string;
}

/** Linha da aba Baixas. */
export interface Baixa {
  chave: string;
  tipo: TipoBaixa;
  descricao: string;
  vencimento: DataISO | null;
  valor: number | null;
  dataBaixa: DataISO;
  observacao: string;
}

export interface Parametros {
  /** null = data atual do aparelho (como HOJE() na planilha). */
  hojeFixo: DataISO | null;
  /** Limite do Dashboard: acima dele, ATENÇÃO. */
  limiteComprometimento: number;
  /** Limite do "Posso comprar?": a partir dele, não pode (vazio = 95%). */
  limitePossoComprar?: number | null;
  diasProjecao: number;
  /** null ou inválido = 1, como na macro. */
  mesesRecorrencia: number | null;
  categoriasSaida: string[];
  categoriasEntrada: string[];
  /** Dia de vencimento da fatura do cartão (compras no cartão entram nela). */
  cartaoVencimento?: number | null;
  /** Dia de fechamento da fatura; vazio = 7 dias antes do vencimento. */
  cartaoFechamento?: number | null;
  /** Tipos de investimento (lista editável em Parâmetros); vazio = lista padrão. */
  tiposInvestimento?: string[];
}

import type { Orcamento } from "./orcamento";

export interface Estado {
  lancamentos: Lancamento[];
  investimentos: Investimento[];
  baixas: Baixa[];
  parametros: Parametros;
  /** Orçamentos por categoria de saída (aba Orçamento). Vazio ou ausente = sem orçamento. */
  orcamentos?: Orcamento[];
}

/** Item de Contas a Pagar ou Contas a Receber (colunas AA:AG da planilha). */
export interface ItemConta {
  pago: boolean;
  origem: Origem;
  descricao: string;
  categoria: string;
  /** Número serial do Excel (0 se a data estiver vazia, como o FILTER faz). */
  vencimento: number;
  /** null quando a célula de origem está vazia (fica fora de todas as somas). */
  valor: number | null;
  chave: string;
  /** Posição na base da planilha (lançamentos primeiro, depois investimentos). */
  indice: number;
  /** id do lançamento ou investimento que gerou o item. */
  ref: string;
  /** Código Pix ou do boleto, copiado pelo botão "Pagar". */
  codigoPagamento?: string;
}
