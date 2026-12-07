// Contas instantâneas: entende uma frase falada (ou digitada) como um gasto.
// Ex.: "abasteci 50 reais no dinheiro, coloque na categoria transporte"
//   → { descricao: "Abasteci", valor: 50, forma: "dinheiro", categoria: "Transporte" }
// Tudo é feito no aparelho, por regras simples; a pessoa confere antes de salvar.

export type FormaPagamento = "dinheiro" | "pix" | "debito" | "cartao";

export const ROTULO_FORMA: Record<FormaPagamento, string> = {
  dinheiro: "Dinheiro",
  pix: "Pix",
  debito: "Débito",
  cartao: "Cartão de crédito",
};

export interface GastoEntendido {
  descricao: string;
  valor: number | null;
  forma: FormaPagamento | null;
  categoria: string | null;
}

const sem = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

// ---------- números por extenso ----------

const UNIDADES: Record<string, number> = {
  zero: 0, um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9,
  dez: 10, onze: 11, doze: 12, treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17,
  dezoito: 18, dezenove: 19, vinte: 20, trinta: 30, quarenta: 40, cinquenta: 50, sessenta: 60, setenta: 70,
  oitenta: 80, noventa: 90, cem: 100, cento: 100, duzentos: 200, duzentas: 200, trezentos: 300, trezentas: 300,
  quatrocentos: 400, quinhentos: 500, seiscentos: 600, setecentos: 700, oitocentos: 800, novecentos: 900,
};

/** "mil duzentos e cinquenta" → 1250; null se não for número por extenso. */
export function numeroPorExtenso(palavras: string[]): number | null {
  if (!palavras.length) return null;
  let total = 0;
  let parcial = 0;
  let viu = false;
  for (const p of palavras) {
    if (p === "e") continue;
    if (p === "mil") {
      total += (parcial || 1) * 1000;
      parcial = 0;
      viu = true;
    } else if (p in UNIDADES) {
      parcial += UNIDADES[p]!;
      viu = true;
    } else return null;
  }
  return viu ? total + parcial : null;
}

const PALAVRA_NUMERO = /^(e|mil|zero|uma?|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|qu?atorze|quinze|dez[ae]sseis|dez[ae]ssete|dezoito|dezenove|vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa|cem|cento|duzent[oa]s|trezent[oa]s|quatrocentos|quinhentos|seiscentos|setecentos|oitocentos|novecentos)$/;

/** Acha o valor: "R$ 50", "50 reais", "50,90", "cinquenta reais e noventa centavos". */
export function acharValor(texto: string): { valor: number; trecho: string } | null {
  const t = sem(texto);
  // Algarismos: R$ 1.234,56 · 50 reais · 49,90 · 49.90
  const dig = /(?:r\$\s*)?(\d{1,3}(?:\.\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)(\s*(?:reais|real|conto|contos|pila))?(\s*e\s*(\d{1,2})\s*centavos)?/.exec(t);
  if (dig) {
    let s = dig[1]!;
    if (/\.\d{3}/.test(s)) s = s.replace(/\./g, "");
    let valor = Number(s.replace(",", "."));
    if (dig[4]) valor += Number(dig[4]) / 100;
    if (Number.isFinite(valor) && valor > 0) return { valor: Math.round(valor * 100) / 100, trecho: dig[0] };
  }
  // Por extenso, antes de "reais": "cinquenta reais", "mil e duzentos reais e trinta centavos"
  const palavras = t.replace(/[^\w\s$]/g, " ").split(/\s+/).filter(Boolean);
  const i = palavras.findIndex((p) => p === "reais" || p === "real");
  if (i > 0) {
    let ini = i;
    while (ini > 0 && PALAVRA_NUMERO.test(palavras[ini - 1]!)) ini--;
    const reais = numeroPorExtenso(palavras.slice(ini, i));
    if (reais !== null) {
      let fim = i + 1;
      let centavos = 0;
      const j = palavras.indexOf("centavos", i);
      if (j > i && palavras[i + 1] === "e") {
        const c = numeroPorExtenso(palavras.slice(i + 2, j));
        if (c !== null && c < 100) {
          centavos = c;
          fim = j + 1;
        }
      }
      return { valor: reais + centavos / 100, trecho: palavras.slice(ini, fim).join(" ") };
    }
  }
  return null;
}

// ---------- forma de pagamento ----------

const FORMAS: [RegExp, FormaPagamento][] = [
  [/\b(?:no |na |com |em )?(?:cartao de debito|debito)\b/, "debito"],
  [/\b(?:no |na |com |em |pelo |por )?pix\b/, "pix"],
  [/\b(?:no |na |com |em )?(?:cartao(?: de credito)?|credito)\b/, "cartao"],
  [/\b(?:no |na |com |em )?(?:dinheiro|especie|a vista)\b/, "dinheiro"],
];

// ---------- categoria ----------

/** Palavras que indicam a categoria quando ela não é dita. */
const PISTAS: [RegExp, string][] = [
  [/\b(abasteci|abastecer|gasolina|etanol|alcool|diesel|combustivel|posto|uber|99|taxi|onibus|metro|estacionamento|pedagio|oficina|mecanico)\b/, "Transporte"],
  [/\b(mercado|supermercado|padaria|acougue|feira|hortifruti|almoco|almocei|jantar|jantei|lanche|lanchei|cafe|ifood|marmita|comida)\b/, "Alimentação"],
  [/\b(farmacia|remedio|medico|consulta|exame|dentista|hospital|plano de saude)\b/, "Saúde"],
  [/\b(cinema|bar|show|passeio|viagem|ingresso|restaurante|pizza|sorvete)\b/, "Lazer"],
  [/\b(luz|energia|agua|gas|internet|telefone|celular)\b/, "Contas da casa"],
  [/\b(aluguel|condominio)\b/, "Moradia"],
  [/\b(escola|curso|livro|faculdade|mensalidade|material escolar)\b/, "Educação"],
  [/\b(imposto|ipva|iptu|taxa|multa)\b/, "Impostos e taxas"],
];

function acharCategoria(t: string, categorias: string[]): { categoria: string | null; trecho: string | null } {
  // Dita: "categoria transporte", "na categoria contas da casa"
  const m = /(?:,?\s*(?:e\s+)?(?:coloque|coloca|bota|lanca|lance|registre)?\s*(?:na|em)?\s*categoria\s+)([a-z ]+)/.exec(t);
  if (m) {
    const dito = m[1]!.trim();
    const achada = categorias.find((c) => dito.startsWith(sem(c))) ?? categorias.find((c) => sem(c).startsWith(dito.split(" ")[0]!));
    if (achada) return { categoria: achada, trecho: m[0] };
  }
  for (const [re, cat] of PISTAS) {
    if (re.test(t)) {
      const achada = categorias.find((c) => sem(c) === sem(cat));
      if (achada) return { categoria: achada, trecho: null };
    }
  }
  return { categoria: categorias.find((c) => sem(c) === "outras saidas") ?? null, trecho: null };
}

// ---------- descrição ----------

const ENCHIMENTO = /^(?:eu\s+)?(?:gastei|paguei|comprei(?=\s+no|\s+na)|foi|dei)\s+/;

function capitalizar(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

export function entenderGasto(texto: string, categorias: string[]): GastoEntendido {
  const original = texto.trim();
  const t = sem(original);
  const valor = acharValor(original);
  const forma = FORMAS.find(([re]) => re.test(t));
  const cat = acharCategoria(t, categorias);

  // Descrição: o que sobra depois de tirar valor, forma, categoria e palavras de ligação.
  let resto = t;
  if (cat.trecho) resto = resto.replace(cat.trecho, " ");
  if (valor) resto = resto.replace(sem(valor.trecho), " ");
  if (forma) resto = resto.replace(forma[0], " ");
  resto = resto
    .replace(/[,.;!?]/g, " ")
    .replace(/\b(reais|real|conto|contos|centavos)\b/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(ENCHIMENTO, "")
    .replace(/^(?:no|na|nos|nas|em|com|de|do|da|pra|para|o|a)\s+/, "")
    .replace(/\s+(?:no|na|em|com|de|do|da|e)$/, "")
    .trim();
  // Recupera os acentos do texto original para as palavras que sobraram.
  const palavrasOriginais = original.split(/\s+/);
  const descricao = resto
    .split(" ")
    .map((p) => palavrasOriginais.find((o) => sem(o).replace(/[^\w]/g, "") === p)?.replace(/[,.;!?]/g, "") ?? p)
    .join(" ");

  return {
    descricao: capitalizar(descricao).slice(0, 60) || "Gasto",
    valor: valor?.valor ?? null,
    forma: forma?.[1] ?? null,
    categoria: cat.categoria,
  };
}
