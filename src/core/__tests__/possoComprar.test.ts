import { describe, expect, it } from "vitest";
import { isoParaSerial, serialParaIso } from "../datas";
import { PARAMETROS_PADRAO } from "../importacao";
import { lancamentosDaCompra, possoComprar, valoresDasParcelas, vencimentoDaFatura } from "../possoComprar";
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
  const base = () => estado([
    sal("2026-12-20"), l({ vencimento: "2026-12-10", valor: 2000 }),
    sal("2027-01-20"), l({ vencimento: "2027-01-10", valor: 4000 }),
    sal("2027-02-20"), l({ vencimento: "2027-02-10", valor: 4000 }),
  ]);
  const vista = (valor: number, data: string) => ({ produto: "TV", valor, data, forma: "vista" as const, parcelas: 1 });

  it("à vista: cabe depois que o salário entra", () => {
    const r = possoComprar(base(), vista(1500, "2026-12-21"));
    expect(r).toMatchObject({ pode: true, aPartirDe: null });
  });

  it("à vista: antes do salário, não pode e diz a partir de quando pode", () => {
    const r = possoComprar(base(), vista(1500, "2026-12-15"));
    expect(r.pode).toBe(false);
    expect(r.motivos.join(" ")).toMatch(/Do dia 1 até 15\/12, o saldo ficaria em déficit de R\$ 3\.500,00/);
    expect(r.aPartirDe).toBe("2026-12-20");
  });

  it("à vista: grande demais para o mês todo; acha o primeiro mês em que cabe", () => {
    const r = possoComprar(base(), vista(3500, "2026-12-21"));
    expect(r.pode).toBe(false); // 5.000 - 2.000 - 3.500 < 0 em dezembro
    // janeiro e fevereiro sobram só 1.000; sem salário cadastrado depois, não há data possível
    expect(r.aPartirDe).toBeNull();
  });

  it("cartão: confere os meses seguintes, uma parcela por mês", () => {
    const ok = possoComprar(base(), { produto: "Celular", valor: 1200, data: "2026-12-07", forma: "cartao", parcelas: 2 });
    expect(ok.pode).toBe(false); // 4.000 + 600 = 4.600 > 90% de 5.000 em janeiro e fevereiro
    expect(ok.motivos.some((m) => /janeiro\/2027.*92,0%/.test(m))).toBe(true);
    const menor = possoComprar(base(), { produto: "Fone", valor: 600, data: "2026-12-07", forma: "cartao", parcelas: 2 });
    expect(menor.pode).toBe(true); // 4.300 / 5.000 = 86%
  });

  it("contas vencidas em aberto: não pode e nenhuma data resolve até pagar", () => {
    const e = base();
    e.lancamentos.push(l({ vencimento: "2026-12-01", valor: 10 }));
    const r = possoComprar(e, vista(10, "2026-12-21"));
    expect(r.pode).toBe(false);
    expect(r.vencidasEmAberto).toBe(10);
    expect(r.aPartirDe).toBeNull();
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
  });
});
