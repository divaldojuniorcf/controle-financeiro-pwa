// Regras da seção 4 e 5 com dados pequenos, independentes do dados.json.
import { describe, expect, it } from "vitest";
import { alternarBaixas } from "../baixas";
import { contasDoEstado } from "../calculo";
import { cardsDeContas, listaDeContas, marcasPorDia, pesquisarItens, tituloDaLista } from "../contas";
import { importarCsv, lancamentosParaCsv } from "../csv";
import { calcularDashboard, classificar } from "../dashboard";
import { date, edate, eomonth, formatarData, isoParaSerial, serialParaIso } from "../datas";
import { PARAMETROS_PADRAO } from "../importacao";
import { fixo, moedaCard, textoExcel } from "../numeros";
import { gerarParcelas, semMarcaDeParcela } from "../recorrencia";
import type { Estado, Lancamento } from "../tipos";

let seq = 0;
const id = () => `t${++seq}`;

function lanc(p: Partial<Lancamento>): Lancamento {
  return {
    id: id(), dataEntrada: null, vencimento: "2026-11-10", descricao: "Conta",
    tipo: "Saída", categoria: "Moradia", valor: 100, recorrente: "", ...p,
  };
}

function estado(lancamentos: Lancamento[], hoje = "2026-11-17"): Estado {
  return {
    lancamentos,
    investimentos: [],
    baixas: [],
    parametros: { ...PARAMETROS_PADRAO, hojeFixo: hoje },
  };
}

describe("Datas (seriais do Excel)", () => {
  it("converte ISO ↔ serial", () => {
    expect(isoParaSerial("2026-11-17")).toBe(46343);
    expect(serialParaIso(46346)).toBe("2026-11-20");
    expect(formatarData(46343)).toBe("17/11/2026");
  });
  it("EDATE e EOMONTH como no Excel", () => {
    const jan31 = date(2027, 1, 31);
    expect(serialParaIso(edate(jan31, 1))).toBe("2027-02-28");
    expect(serialParaIso(edate(jan31, 2))).toBe("2027-03-31");
    expect(serialParaIso(edate(date(2028, 1, 31), 1))).toBe("2028-02-29");
    expect(serialParaIso(eomonth(isoParaSerial("2026-11-17"), 3))).toBe("2027-02-28");
  });
});

describe("Números", () => {
  it("texto do Excel com 15 dígitos e vírgula", () => {
    expect(textoExcel(120)).toBe("120");
    expect(textoExcel(712.50000000000034)).toBe("712,5");
    expect(textoExcel(89.999999999999943)).toBe("89,9999999999999");
    expect(textoExcel(770.70544234989939)).toBe("770,705442349899");
    expect(textoExcel(99.9)).toBe("99,9");
  });
  it("FIXED e cards", () => {
    expect(fixo(8600, 2)).toBe("8.600,00");
    expect(fixo(1234567.005, 2)).toBe("1.234.567,01");
    expect(fixo(99.01162790697674, 1)).toBe("99,0");
    expect(moedaCard(0)).toBe("-");
    expect(moedaCard(-50)).toBe("-R$ 50,00");
  });
});

describe("Chave do item (4.3)", () => {
  it("N distingue lançamentos idênticos", () => {
    const c = contasDoEstado(estado([lanc({ descricao: "Internet", valor: 120 }), lanc({ descricao: "Internet", valor: 120 })]));
    expect(c.pagar.map((i) => i.chave)).toEqual([
      "Lançamento|Internet|46336|120|1",
      "Lançamento|Internet|46336|120|2",
    ]);
  });
  it("linha sem descrição não vira item", () => {
    const c = contasDoEstado(estado([lanc({ descricao: "" })]));
    expect(c.pagar).toHaveLength(0);
  });
  it("Entrada vai para Receber, Saída para Pagar", () => {
    const c = contasDoEstado(estado([lanc({ tipo: "Entrada" }), lanc({})]));
    expect(c.receber).toHaveLength(1);
    expect(c.pagar).toHaveLength(1);
  });
});

describe("Baixa ✔ e desfazer (4.4, 4.5, 4.6)", () => {
  const e = estado([
    lanc({ descricao: "A", vencimento: "2026-11-05" }),
    lanc({ descricao: "B", vencimento: "2026-11-20" }),
    lanc({ descricao: "C", vencimento: "2026-11-01" }),
  ]);
  const filtro = { dataEscolhida: null, visualizar: "Data / mês atual" as const };

  it("dar baixa grava em Baixas e move o item para o fim; desfazer volta", () => {
    let c = contasDoEstado(e);
    expect(listaDeContas(c.pagar, filtro, c.hoje).map((i) => i.descricao)).toEqual(["C", "A", "B"]);

    const itemC = c.pagar.find((i) => i.descricao === "C")!;
    e.baixas = alternarBaixas(e.baixas, [itemC], "Pagar", "2026-11-18");
    expect(e.baixas).toEqual([{
      chave: "Lançamento|C|46327|100|1", tipo: "Pagar", descricao: "C",
      vencimento: "2026-11-01", valor: 100, dataBaixa: "2026-11-18", observacao: "",
    }]);
    c = contasDoEstado(e);
    expect(listaDeContas(c.pagar, filtro, c.hoje).map((i) => i.descricao)).toEqual(["A", "B", "C"]);
    expect(cardsDeContas(c.pagar, filtro, c.hoje)).toEqual({
      totalNoPeriodo: 300, emAbertoNoPeriodo: 200, totalEmAberto: 200, emAtraso: 100,
    });

    e.baixas = alternarBaixas(e.baixas, [c.pagar.find((i) => i.descricao === "C")!], "Pagar", "2026-11-18");
    expect(e.baixas).toEqual([]);
    c = contasDoEstado(e);
    expect(listaDeContas(c.pagar, filtro, c.hoje).map((i) => i.descricao)).toEqual(["C", "A", "B"]);
  });

  it("marca vários itens de uma vez", () => {
    const c = contasDoEstado(e);
    const b = alternarBaixas([], c.pagar, "Pagar", "2026-11-18");
    expect(b).toHaveLength(3);
    expect(contasDoEstado({ ...e, baixas: b }).pagar.every((i) => i.pago)).toBe(true);
  });

  it("baixa de Pagar não marca item de Receber com a mesma chave", () => {
    const e2 = estado([lanc({ descricao: "X", tipo: "Entrada" })]);
    const c = contasDoEstado(e2);
    e2.baixas = [{ ...alternarBaixas([], c.receber, "Receber", "2026-11-18")[0]!, tipo: "Pagar" }];
    expect(contasDoEstado(e2).receber[0]!.pago).toBe(false);
  });

  it("títulos da lista", () => {
    expect(tituloDaLista("Pagar", filtro)).toBe("CONTAS DO MÊS ATUAL (pagas no final)");
    expect(tituloDaLista("Receber", { dataEscolhida: 46346, visualizar: "Data / mês atual" })).toBe(
      "RECEBIMENTOS DA DATA ESCOLHIDA (recebidos no final)");
    expect(tituloDaLista("Pagar", { dataEscolhida: 46346, visualizar: "Todas as datas" })).toBe(
      "TODAS AS CONTAS (pagas no final)");
  });
});

describe("Parcelas (recorrência escolhida ao lançar)", () => {
  const base = (p: Partial<Lancamento> = {}) => {
    const { id: _id, ...l } = lanc({ descricao: "Geladeira", vencimento: "2027-01-31", dataEntrada: "2027-01-10", valor: 300, recorrente: "Mensal", ...p });
    return l;
  };

  it("cria todas as parcelas na hora, com (1/N) no nome e vencimento mês a mês (fim de mês ajustado)", () => {
    const p = gerarParcelas(base(), 4, id);
    expect(p.map((x) => [x.descricao, x.vencimento, x.dataEntrada, x.valor, x.recorrente])).toEqual([
      ["Geladeira (1/4)", "2027-01-31", "2027-01-10", 300, "Mensal"],
      ["Geladeira (2/4)", "2027-02-28", "2027-02-10", 300, "Mensal"],
      ["Geladeira (3/4)", "2027-03-31", "2027-03-10", 300, "Mensal"],
      ["Geladeira (4/4)", "2027-04-30", "2027-04-10", 300, "Mensal"],
    ]);
    expect(new Set(p.map((x) => x.id)).size).toBe(4);
  });

  it("1 vez = lançamento único, sem número no nome; limites de 1 a 120", () => {
    expect(gerarParcelas(base(), 1, id).map((x) => [x.descricao, x.recorrente])).toEqual([["Geladeira", ""]]);
    expect(() => gerarParcelas(base(), 0, id)).toThrow();
    expect(() => gerarParcelas(base(), 121, id)).toThrow();
  });

  it("duplicar uma parcela: o nome volta sem o número", () => {
    expect(semMarcaDeParcela("Geladeira (3/10)")).toBe("Geladeira");
    expect(gerarParcelas(base({ descricao: "Geladeira (3/10)" }), 2, id).map((x) => x.descricao)).toEqual(["Geladeira (1/2)", "Geladeira (2/2)"]);
  });

  it("Pix se repete em todas; código de barras do boleto fica só na primeira", () => {
    const pix = "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D";
    expect(gerarParcelas(base({ codigoPagamento: pix }), 3, id).map((x) => x.codigoPagamento)).toEqual([pix, pix, pix]);
    const linha = "23793381286000000000400000000406184340000006990";
    for (const codigo of [linha, "2".repeat(44), "8".repeat(48)]) {
      const p = gerarParcelas(base({ codigoPagamento: codigo }), 2, id);
      expect(p[0]!.codigoPagamento).toBe(codigo);
      expect(p[1]).not.toHaveProperty("codigoPagamento");
    }
  });

  it("parcelas aparecem em Contas a Pagar", () => {
    const c = contasDoEstado(estado(gerarParcelas(base(), 3, id)));
    expect(c.pagar.map((i) => i.descricao)).toEqual(["Geladeira (1/3)", "Geladeira (2/3)", "Geladeira (3/3)"]);
  });
});

describe("Diagnóstico (seção 5): três cenários", () => {
  it("regra de classificação", () => {
    expect(classificar(-1, 100, 0, 0.5, 0.9)).toBe("❌ FORA DE CONTROLE");
    expect(classificar(10, -1, 0, 0.5, 0.9)).toBe("⚠️ ATENÇÃO");
    expect(classificar(10, 1, 50, 0.5, 0.9)).toBe("⚠️ ATENÇÃO");
    expect(classificar(10, 1, 0, 0.95, 0.9)).toBe("⚠️ ATENÇÃO");
    expect(classificar(10, 1, 0, 0.9, 0.9)).toBe("✅ CONTAS EM CONTROLE");
  });

  it("cenários completos com frases", () => {
    const sal = lanc({ descricao: "Salário", tipo: "Entrada", categoria: "Salário", valor: 1000, vencimento: "2026-11-20" });
    const ok = calcularDashboard(contasDoEstado(estado([sal, lanc({ valor: 500, vencimento: "2026-11-25" })])), null);
    expect(ok.situacao).toBe("✅ CONTAS EM CONTROLE");
    expect(ok.frases[3]).toBe("Comprometimento da renda no mês: 50,0% (limite definido: 90%).");

    const atraso = calcularDashboard(contasDoEstado(estado([sal, lanc({ valor: 300, vencimento: "2026-11-02" })])), null);
    expect(atraso.situacao).toBe("⚠️ ATENÇÃO");
    expect(atraso.frases[2]).toBe("Há R$ 300,00 em contas a pagar vencidas e ainda em aberto.");

    const fora = calcularDashboard(contasDoEstado(estado([sal, lanc({ valor: 1500, vencimento: "2026-11-25" })])), null);
    expect(fora.situacao).toBe("❌ FORA DE CONTROLE");
    expect(fora.frases[0]).toBe("Mês analisado: déficit de R$ 500,00 (entradas R$ 1.000,00 × saídas R$ 1.500,00).");
  });

  it("comprometimento sem entradas", () => {
    expect(calcularDashboard(contasDoEstado(estado([lanc({})])), null).comprometimento).toBe(1);
    expect(calcularDashboard(contasDoEstado(estado([])), null).comprometimento).toBe(0);
  });
});

describe("Melhorias: calendário e código de pagamento", () => {
  it("bolinhas: em aberto vence sobre pago no mesmo dia", () => {
    const e = estado([
      lanc({ descricao: "A", vencimento: "2026-11-05" }),
      lanc({ descricao: "B", vencimento: "2026-11-05" }),
      lanc({ descricao: "C", vencimento: "2026-11-10" }),
    ]);
    const c = contasDoEstado(e);
    e.baixas = alternarBaixas([], c.pagar.filter((i) => i.descricao !== "B"), "Pagar", "2026-11-18");
    const m = marcasPorDia(contasDoEstado(e).pagar);
    expect(m.get(isoParaSerial("2026-11-05"))).toBe("aberto");
    expect(m.get(isoParaSerial("2026-11-10"))).toBe("pago");
    expect(m.has(isoParaSerial("2026-11-11"))).toBe(false);
  });

  it("código de pagamento chega em Contas a Pagar", () => {
    const l = lanc({ descricao: "Luz", vencimento: "2026-11-25", codigoPagamento: "8".repeat(48) });
    expect(contasDoEstado(estado([l])).pagar[0]!.codigoPagamento).toBe("8".repeat(48));
  });

  it("CSV de Lançamentos guarda o código como texto e aceita o formato antigo", () => {
    const l = lanc({ descricao: "Internet", codigoPagamento: "00020126" + "0".repeat(20) + "6304ABCD" });
    const csv = lancamentosParaCsv([l]);
    expect(csv).toContain('"=""00020126');
    const volta = importarCsv(csv);
    expect((volta.dados as Omit<Lancamento, "id">[])[0]).toMatchObject({ codigoPagamento: l.codigoPagamento });
    const antigo = "Data de entrada;Vencimento;Descrição;Tipo;Categoria;Valor;Recorrente\r\n;10/11/2026;Água;Saída;Moradia;80;\r\n";
    expect((importarCsv(antigo).dados as Omit<Lancamento, "id">[])[0]).not.toHaveProperty("codigoPagamento");
  });
});

describe("Pesquisa por nome em Contas", () => {
  it("acha em qualquer data, sem diferenciar maiúsculas e acentos", () => {
    const c = contasDoEstado(estado([
      lanc({ descricao: "Conta de Água", vencimento: "2027-03-10" }),
      lanc({ descricao: "Aluguel", vencimento: "2026-11-10" }),
      lanc({ descricao: "ÁGUA mineral", vencimento: "2026-01-05" }),
    ]));
    expect(pesquisarItens(c.pagar, "agua").map((i) => i.descricao)).toEqual(["ÁGUA mineral", "Conta de Água"]);
    expect(pesquisarItens(c.pagar, "  ")).toEqual([]);
    expect(pesquisarItens(c.pagar, "xyz")).toEqual([]);
  });
});

describe("Categorias sem limite (pedido da usuária)", () => {
  it("todas as categorias cadastradas aparecem no menu e no Dashboard", async () => {
    const { categoriasDoTipo } = await import("../dashboard");
    const muitas = Array.from({ length: 20 }, (_, k) => `Saída ${k + 1}`);
    const p = { ...PARAMETROS_PADRAO, categoriasSaida: [...muitas, ""], categoriasEntrada: ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"] };
    expect(categoriasDoTipo(p, "Saída")).toHaveLength(20);
    expect(categoriasDoTipo(p, "Entrada")).toHaveLength(10);
    const e = { lancamentos: [], investimentos: [], baixas: [], parametros: { ...p, hojeFixo: "2026-12-12" } };
    const d = calcularDashboard(contasDoEstado(e), null);
    expect(d.categoriasSaida).toHaveLength(20);
    expect(d.fontesEntrada).toHaveLength(10);
  });
});

describe("Repetição semanal (pedido da usuária)", () => {
  it("vencimento e entrada avançam 7 dias; nome com (1/N) e Recorrente = Semanal", () => {
    const base = { dataEntrada: "2026-12-11", vencimento: "2026-12-12", descricao: "Diária", tipo: "Entrada", categoria: "Salário", valor: 300, recorrente: "Semanal" };
    const ps = gerarParcelas(base, 4, () => "id", "Semanal");
    expect(ps.map((p) => [p.descricao, p.vencimento, p.dataEntrada, p.recorrente])).toEqual([
      ["Diária (1/4)", "2026-12-12", "2026-12-11", "Semanal"],
      ["Diária (2/4)", "2026-12-19", "2026-12-18", "Semanal"],
      ["Diária (3/4)", "2026-12-26", "2026-12-25", "Semanal"],
      ["Diária (4/4)", "2027-01-02", "2027-01-01", "Semanal"],
    ]);
  });
  it("sem frequência continua mensal", () => {
    const ps = gerarParcelas({ dataEntrada: null, vencimento: "2027-01-31", descricao: "Aluguel", tipo: "Saída", categoria: "Moradia", valor: 1, recorrente: "Mensal" }, 2, () => "id");
    expect(ps.map((p) => [p.vencimento, p.recorrente])).toEqual([["2027-01-31", "Mensal"], ["2027-02-28", "Mensal"]]);
  });
});

describe("Contas: ver por mês escolhido (pedido da usuária)", () => {
  it("mostra o mês inteiro escolhido, com o total e o que falta pagar", () => {
    const e = estado([
      lanc({ descricao: "Nov", vencimento: "2026-11-20", valor: 50 }),
      lanc({ descricao: "Jan1", vencimento: "2027-01-01", valor: 100 }),
      lanc({ descricao: "Jan31", vencimento: "2027-01-31", valor: 200 }),
      lanc({ descricao: "Fev", vencimento: "2027-02-01", valor: 300 }),
    ]);
    const c = contasDoEstado(e);
    const jan = { dataEscolhida: null, visualizar: "Mês escolhido" as const, mesEscolhido: isoParaSerial("2027-01-15") };
    expect(listaDeContas(c.pagar, jan, c.hoje).map((i) => i.descricao)).toEqual(["Jan1", "Jan31"]);
    expect(cardsDeContas(c.pagar, jan, c.hoje)).toMatchObject({ totalNoPeriodo: 300, emAbertoNoPeriodo: 300 });
    e.baixas = alternarBaixas(e.baixas, [c.pagar.find((i) => i.descricao === "Jan1")!], "Pagar", "2026-12-12");
    const c2 = contasDoEstado(e);
    expect(cardsDeContas(c2.pagar, jan, c2.hoje)).toMatchObject({ totalNoPeriodo: 300, emAbertoNoPeriodo: 200 });
    expect(tituloDaLista("Pagar", jan)).toBe("CONTAS DE JANEIRO/2027 (pagas no final)");
    expect(tituloDaLista("Receber", jan)).toBe("RECEBIMENTOS DE JANEIRO/2027 (recebidos no final)");
  });
});

describe("Contas: ver por período (pedido da usuária)", () => {
  const e = estado([
    lanc({ descricao: "D1", vencimento: "2026-12-01", valor: 10 }),
    lanc({ descricao: "D10", vencimento: "2026-12-10", valor: 20 }),
    lanc({ descricao: "D20", vencimento: "2026-12-20", valor: 30 }),
    lanc({ descricao: "D21", vencimento: "2026-12-21", valor: 40 }),
  ], "2026-12-20");
  const c = contasDoEstado(e);
  const s = (iso: string) => isoParaSerial(iso);

  it("do dia escolhido até outro dia, incluindo os dois", () => {
    const f = { dataEscolhida: null, visualizar: "Período" as const, periodoDe: s("2026-12-01"), periodoAte: s("2026-12-20") };
    expect(listaDeContas(c.pagar, f, c.hoje).map((i) => i.descricao)).toEqual(["D1", "D10", "D20"]);
    expect(cardsDeContas(c.pagar, f, c.hoje).totalNoPeriodo).toBe(60);
    expect(tituloDaLista("Pagar", f, c.hoje)).toBe("CONTAS DE 01/12/2026 A 20/12/2026 (pagas no final)");
  });
  it("um dia só quando De e Até são iguais; datas invertidas também funcionam", () => {
    const um = { dataEscolhida: null, visualizar: "Período" as const, periodoDe: s("2026-12-10"), periodoAte: s("2026-12-10") };
    expect(listaDeContas(c.pagar, um, c.hoje).map((i) => i.descricao)).toEqual(["D10"]);
    expect(tituloDaLista("Pagar", um, c.hoje)).toBe("CONTAS DE 10/12/2026 (pagas no final)");
    const invertido = { ...um, periodoDe: s("2026-12-21"), periodoAte: s("2026-12-20") };
    expect(listaDeContas(c.pagar, invertido, c.hoje).map((i) => i.descricao)).toEqual(["D20", "D21"]);
  });
  it("sem datas: do dia 1 do mês até hoje", () => {
    const f = { dataEscolhida: null, visualizar: "Período" as const };
    expect(listaDeContas(c.pagar, f, c.hoje).map((i) => i.descricao)).toEqual(["D1", "D10", "D20"]);
  });
});

describe("Gráficos só com categorias que têm valor (pedido da usuária)", () => {
  it("tira as zeradas e ordena do maior para o menor", async () => {
    const { soComValor } = await import("../dashboard");
    const itens = [{ nome: "Lazer", valor: 0 }, { nome: "Moradia", valor: 1800 }, { nome: "Pets", valor: 120 }, { nome: "Saúde", valor: 0 }, { nome: "Mercado", valor: 950 }];
    expect(soComValor(itens, (x) => x.valor).map((x) => x.nome)).toEqual(["Moradia", "Mercado", "Pets"]);
    expect(soComValor([{ valor: 0 }], (x) => x.valor)).toEqual([]);
  });
});

describe("Editar parcela: alterar as próximas (pedido da usuária)", () => {
  it("leva valor, nome, categoria e a mudança de dia para as seguintes, sem mexer nas anteriores nem nas pagas", async () => {
    const { alterarProximas, proximasParcelas } = await import("../recorrencia");
    let k = 0;
    const ps = gerarParcelas({ dataEntrada: "2027-01-01", vencimento: "2027-01-10", descricao: "Curso", tipo: "Saída", categoria: "Educação", valor: 100, recorrente: "Mensal" }, 5, () => `p${++k}`);
    const outra = lanc({ id: "x", descricao: "Curso (3/5)", tipo: "Entrada" }); // mesmo nome, outro tipo: não entra
    const todos = [...ps, outra];
    const pagas = new Set(["p4"]);
    const original = ps[1]!; // (2/5)
    expect(proximasParcelas(todos, original, pagas).map((l) => l.id)).toEqual(["p3", "p5"]);
    const editada = { ...original, descricao: "Curso de inglês (2/5)", valor: 150, categoria: "Lazer", vencimento: "2027-02-15" };
    const r = alterarProximas(todos, original, editada, pagas);
    expect(r.alteradas).toBe(2);
    const por = (id: string) => r.lancamentos.find((l) => l.id === id)!;
    expect(por("p1")).toEqual(ps[0]); // anterior não muda
    expect(por("p2")).toEqual(editada);
    expect([por("p3").descricao, por("p3").valor, por("p3").categoria, por("p3").vencimento]).toEqual(["Curso de inglês (3/5)", 150, "Lazer", "2027-03-15"]);
    expect(por("p4")).toEqual(ps[3]); // paga: não muda
    expect([por("p5").descricao, por("p5").vencimento]).toEqual(["Curso de inglês (5/5)", "2027-05-15"]);
    expect(por("x")).toEqual(outra);
  });
  it("sem marca de parcela, não há próximas", async () => {
    const { proximasParcelas } = await import("../recorrencia");
    const l = lanc({ id: "a", descricao: "Avulsa" });
    expect(proximasParcelas([l], l, new Set())).toEqual([]);
  });
});

describe("Pesquisa por nome em Lançamentos (pedido da usuária)", () => {
  it("acha pelo pedaço do nome, sem diferenciar maiúsculas e acentos, na ordem da lista", async () => {
    const { pesquisarLancamentos } = await import("../contas");
    const ls = [lanc({ id: "1", descricao: "Curso de Inglês (1/4)" }), lanc({ id: "2", descricao: "Aluguel" }), lanc({ id: "3", descricao: "curso de ingles (2/4)" })];
    expect(pesquisarLancamentos(ls, "INGLES").map((l) => l.id)).toEqual(["1", "3"]);
    expect(pesquisarLancamentos(ls, "  ")).toHaveLength(3);
    expect(pesquisarLancamentos(ls, "luz")).toEqual([]);
  });
});

describe("Aportes recorrentes em Investimentos (pedido da usuária)", () => {
  const base = { dataAporte: "2027-01-10", ativo: "Tesouro", valorInvestido: 200, rentabilidadeAA: 0.12, dataResgate: "2027-12-31" };

  it("mensal e semanal, com (k/N) no nome e o mesmo resgate para todos", async () => {
    const { gerarAportes } = await import("../recorrencia");
    let k = 0;
    const m = gerarAportes(base, 3, () => `a${++k}`);
    expect(m.map((i) => [i.ativo, i.dataAporte, i.dataResgate])).toEqual([
      ["Tesouro (1/3)", "2027-01-10", "2027-12-31"], ["Tesouro (2/3)", "2027-02-10", "2027-12-31"], ["Tesouro (3/3)", "2027-03-10", "2027-12-31"],
    ]);
    expect(gerarAportes(base, 2, () => "x", "Semanal").map((i) => i.dataAporte)).toEqual(["2027-01-10", "2027-01-17"]);
    expect(gerarAportes(base, 1, () => "x")[0]!.ativo).toBe("Tesouro");
  });

  it("alterar os próximos: leva valor, rentabilidade, resgate e o dia; não mexe nos anteriores nem nos pagos", async () => {
    const { gerarAportes, alterarProximosAportes } = await import("../recorrencia");
    let k = 0;
    const lista = gerarAportes(base, 4, () => `a${++k}`);
    const original = lista[1]!;
    const editado = { ...original, valorInvestido: 300, rentabilidadeAA: 0.13, dataAporte: "2027-02-15", dataResgate: "2028-06-30" };
    const r = alterarProximosAportes(lista, original, editado, new Set(["a4"]));
    expect(r.alterados).toBe(1);
    expect(r.investimentos.map((i) => [i.valorInvestido, i.dataAporte, i.dataResgate])).toEqual([
      [200, "2027-01-10", "2027-12-31"], [300, "2027-02-15", "2028-06-30"], [300, "2027-03-15", "2028-06-30"], [200, "2027-04-10", "2027-12-31"],
    ]);
  });
});

describe("Pesquisa por nome em Orçamento e Investimentos (pedido da usuária)", () => {
  it("acha pela categoria do orçamento e pelo ativo do investimento", async () => {
    const { pesquisarPorNome } = await import("../contas");
    const orcs = [{ categoria: "Alimentação" }, { categoria: "Lazer" }, { categoria: "Educação" }];
    expect(pesquisarPorNome(orcs, "acao", (o) => o.categoria).map((o) => o.categoria)).toEqual(["Alimentação", "Educação"]);
    const invs = [{ ativo: "Tesouro Selic (1/3)" }, { ativo: "CDB Banco" }];
    expect(pesquisarPorNome(invs, "TESOURO", (i) => i.ativo)).toHaveLength(1);
    expect(pesquisarPorNome(invs, "", (i) => i.ativo)).toHaveLength(2);
  });
});
