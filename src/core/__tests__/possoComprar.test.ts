import { describe, expect, it } from "vitest";
import { isoParaSerial, serialParaIso } from "../datas";
import { PARAMETROS_PADRAO } from "../importacao";
import { frasesDasSugestoes, lancamentosDaCompra, observacaoVencidas, possoComprar, valoresDasParcelas, vencimentoDaFatura } from "../possoComprar";
import type { Estado, Lancamento } from "../tipos";

let n = 0;
const l = (p: Partial<Lancamento>): Lancamento => ({
  id: `x${++n}`, dataEntrada: null, vencimento: "2026-12-10", descricao: `Conta ${n}`, tipo: "Saída",
  categoria: "Moradia", valor: 100, recorrente: "", ...p,
});
const sal = (venc: string, valor = 5000) => l({ descricao: "Salário", tipo: "Entrada", categoria: "Salário", vencimento: venc, valor });
const estado = (lancamentos: Lancamento[], extra: Partial<Estado["parametros"]> = {}): Estado => ({
  lancamentos, investimentos: [], baixas: [], parametros: { ...PARAMETROS_PADRAO, hojeFixo: "2026-12-07", ...extra },
});
const fatura = (compra: string, venc: number, fech: number | null) =>
  serialParaIso(vencimentoDaFatura(isoParaSerial(compra), venc, fech));

describe("Fatura do cartão", () => {
  it("compra até o fechamento vence na próxima data de vencimento; depois do fechamento, na seguinte", () => {
    expect(fatura("2026-12-05", 15, 8)).toBe("2026-12-15");
    expect(fatura("2026-12-08", 15, 8)).toBe("2026-12-15");
    expect(fatura("2026-12-09", 15, 8)).toBe("2027-01-15");
    // vencimento no começo do mês e fechamento no fim do mês anterior
    expect(fatura("2026-12-20", 5, 26)).toBe("2027-01-05");
    expect(fatura("2026-12-27", 5, 26)).toBe("2027-02-05");
  });
  it("sem dia de fechamento: 7 dias antes do vencimento", () => {
    expect(fatura("2026-12-07", 15, null)).toBe("2026-12-15");
    expect(fatura("2026-12-09", 15, null)).toBe("2027-01-15");
  });
  it("dia 31 em mês curto vira o último dia", () => {
    expect(fatura("2027-02-10", 31, 20)).toBe("2027-02-28");
  });
});

describe("Posso comprar?", () => {
  // Dezembro: entra 5.000 no dia 20; sai 2.000 no dia 10. Janeiro e fevereiro: 5.000 entram, 4.000 saem.
  const base = (extra: Partial<Estado["parametros"]> = {}) => estado([
    sal("2026-12-20"), l({ vencimento: "2026-12-10", valor: 2000 }),
    sal("2027-01-20"), l({ vencimento: "2027-01-10", valor: 4000 }),
    sal("2027-02-20"), l({ vencimento: "2027-02-10", valor: 4000 }),
  ], extra);
  const vista = (valor: number, data: string) => ({ produto: "TV", valor, data, forma: "vista" as const, parcelas: 1 });
  const cartao = (valor: number, parcelas: number) => ({ produto: "Celular", valor, data: "2026-12-07", forma: "cartao" as const, parcelas });

  it("à vista: cabe depois que o salário entra", () => {
    const r = possoComprar(base(), vista(1500, "2026-12-21"));
    expect(r).toMatchObject({ pode: true, aPartirDe: null, sugestoes: [] });
  });

  it("à vista: antes do salário falta dinheiro na data; diz a partir de quando pode e quanto precisaria entrar", () => {
    const r = possoComprar(base(), vista(1500, "2026-12-15"));
    expect(r.pode).toBe(false);
    expect(r.motivos.join(" ")).toMatch(/Do dia 1 até 15\/12, o saldo ficaria em déficit de R\$ 3\.500,00/);
    expect(r.aPartirDe).toBe("2026-12-20");
    expect(r.sugestoes[0]).toMatchObject({ forma: "vista", jaPode: false });
    expect(r.sugestoes[0]!.faltas[0]!.extra).toBe(3500);
  });

  it("à vista grande demais: sugere a entrada a mais no Pix e no cartão em 1x, abaixo de 95%", () => {
    const r = possoComprar(base(), vista(3500, "2026-12-21"));
    expect(r.pode).toBe(false); // dezembro: 5.500 de saídas para 5.000 de entradas
    expect(r.aPartirDe).toBeNull(); // janeiro e fevereiro também não comportam
    const [pix, cart] = r.sugestoes;
    expect(pix!.faltas.map((f) => f.extra)).toEqual([789.48]); // 5.500 ÷ 0,95 − 5.000, um centavo acima
    expect(pix!.faltas[0]!.comprometimentoComExtra).toBeLessThan(0.95);
    expect(cart).toMatchObject({ forma: "cartao", parcelas: 1 });
    expect(cart!.faltas.map((f) => [serialParaIso(f.data), f.extra])).toEqual([["2027-01-31", 2894.74]]);
  });

  it("cartão: até abaixo de 95% pode; em 95% ou mais não pode, mês a mês", () => {
    expect(possoComprar(base(), cartao(1200, 2)).pode).toBe(true); // 4.600 ÷ 5.000 = 92%
    const igual = possoComprar(base(), cartao(1500, 2)); // 4.750 ÷ 5.000 = 95%
    expect(igual.pode).toBe(false);
    expect(igual.motivos.some((m) => /janeiro\/2027.*95,0%.*limite 95%/.test(m))).toBe(true);
    const grande = possoComprar(base(), cartao(2000, 2)); // 5.000 ÷ 5.000 = 100%
    const sug = grande.sugestoes.find((s) => s.forma === "cartao")!;
    expect(sug.parcelas).toBe(2);
    expect(sug.faltas.map((f) => [serialParaIso(f.data), f.extra])).toEqual([["2027-01-31", 263.16], ["2027-02-28", 263.16]]);
  });

  it("o limite do Posso comprar é o de Parâmetros, separado do limite do Dashboard", () => {
    expect(possoComprar(base({ limitePossoComprar: 0.9 }), cartao(1200, 2)).pode).toBe(false);
    expect(possoComprar(base({ limiteComprometimento: 0.5 }), cartao(1200, 2)).pode).toBe(true);
  });

  it("contas vencidas em aberto não impedem: viram observação", () => {
    const e = base();
    e.lancamentos.push(l({ vencimento: "2026-12-01", valor: 10 }));
    const r = possoComprar(e, vista(10, "2026-12-21"));
    expect(r.pode).toBe(true);
    expect(r.vencidasEmAberto).toBe(10);
    const depois = possoComprar(e, vista(1500, "2026-12-15"));
    expect(depois).toMatchObject({ pode: false, aPartirDe: "2026-12-20", vencidasEmAberto: 10 });
  });

  it("parcelas em centavos exatos e lançamentos da compra no cartão", () => {
    expect(valoresDasParcelas(100, 3)).toEqual([33.33, 33.33, 33.34]);
    const ls = lancamentosDaCompra({ produto: "Sofá", valor: 100, data: "2026-12-07", forma: "cartao", parcelas: 3 }, 15, () => "id");
    expect(ls.map((x) => [x.descricao, x.vencimento, x.valor])).toEqual([
      ["Sofá (1/3)", "2027-01-15", 33.33], ["Sofá (2/3)", "2027-02-15", 33.33], ["Sofá (3/3)", "2027-03-15", 33.34],
    ]);
  });
});

describe("Posso comprar?: mês sem entradas", () => {
  it("diz que não há entradas cadastradas, em vez de falar em porcentagem", () => {
    const e = estado([sal("2026-12-20")]);
    const r = possoComprar(e, { produto: "Bike", valor: 300, data: "2026-12-21", forma: "cartao", parcelas: 1 });
    expect(r.pode).toBe(false);
    expect(r.motivos).toContain("Não há entradas cadastradas em janeiro/2027 (lance o salário e outras entradas desse mês).");
    expect(r.motivos.join(" ")).not.toMatch(/100,0%/);
    expect(r.sugestoes[1]!.faltas[0]!.extra).toBe(315.79); // 300 ÷ 0,95
  });
});

describe("Posso comprar?: textos", () => {
  const e = estado([
    sal("2026-12-20"), l({ vencimento: "2026-12-10", valor: 2000 }), l({ vencimento: "2026-12-01", valor: 10 }),
    sal("2027-01-20"), l({ vencimento: "2027-01-10", valor: 4000 }),
    sal("2027-02-20"), l({ vencimento: "2027-02-10", valor: 4000 }),
  ]);
  it("explica a entrada a mais no Pix e mês a mês no cartão", () => {
    const sim = { produto: "Celular", valor: 2000, data: "2026-12-07", forma: "cartao" as const, parcelas: 2 };
    const r = possoComprar(e, sim);
    const [pix, cart] = frasesDasSugestoes(r, sim, 0.95);
    // Até 07/12 saíram a conta vencida (10) e a compra (2.000); dezembro fica em 80%: falta só o dinheiro na data.
    expect(pix).toBe("No Pix / à vista: com mais R$ 2.010,00 de entrada até 07/12, poderá comprar já. Assim o saldo do dia 1 até a compra não fica negativo.");
    expect(cart).toBe("No cartão em 2x: com R$ 263,16 a mais em janeiro/2027 (saídas em 94,9%); R$ 263,16 a mais em fevereiro/2027 (saídas em 94,9%), poderá comprar já. Com essas entradas, as saídas de cada mês ficam abaixo de 95% da renda.");
  });
  it("observação das contas vencidas com a data em que poderá comprar", () => {
    const r = possoComprar(e, { produto: "TV", valor: 1500, data: "2026-12-15", forma: "vista", parcelas: 1 });
    expect(observacaoVencidas(r)).toBe("Você tem R$ 10,00 em contas a pagar vencidas e em aberto. Quitando essas contas, poderá comprar a partir de 20/12/2026.");
  });
});
