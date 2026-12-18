import { describe, expect, it } from "vitest";
import { anualDoDiario, diasUteis, fatorCDI, juntarSeries, mensalDoAnual, serieDoBancoCentral, type SerieCDI } from "../cdi";
import { isoParaSerial } from "../datas";
import { agruparInvestimentos, calcularInvestimento } from "../investimentos";
import type { Investimento } from "../tipos";

const s = (iso: string) => isoParaSerial(iso);
// Seg 14/12 a sex 18/12/2026: o CDI muda na quarta (como uma decisão do Copom).
const serie: SerieCDI = { dias: [["2026-12-14", 0.05], ["2026-12-15", 0.05], ["2026-12-16", 0.06], ["2026-12-17", 0.06], ["2026-12-18", 0.06]] };

describe("CDI diário (como bancos e corretoras)", () => {
  it("converte a resposta do Banco Central", () => {
    expect(serieDoBancoCentral([{ data: "17/12/2026", valor: "0.050788" }, { data: "16/12/2026", valor: "0.050788" }]).dias)
      .toEqual([["2026-12-16", 0.050788], ["2026-12-17", 0.050788]]);
    expect(juntarSeries({ dias: [["2026-12-16", 1]] }, { dias: [["2026-12-16", 2], ["2026-12-17", 3]] }).dias).toEqual([["2026-12-16", 2], ["2026-12-17", 3]]);
  });

  it("taxa ao ano (252 dias úteis) e ao mês", () => {
    expect(anualDoDiario(0.050788)).toBeCloseTo(1.00050788 ** 252 - 1, 12);
    expect(anualDoDiario(0.050788, 1.1)).toBeCloseTo((1 + 1.1 * 0.00050788) ** 252 - 1, 12);
    expect(mensalDoAnual(0.12)).toBeCloseTo(1.12 ** (1 / 12) - 1, 12);
  });

  it("cada dia rende o CDI daquele dia: antes da mudança a taxa antiga, depois a nova", () => {
    // Aplicou na segunda 14/12, olhando na quinta 17/12: rendeu seg e ter a 0,05% e qua a 0,06%.
    expect(fatorCDI(serie, s("2026-12-14"), s("2026-12-17"), 1)).toBeCloseTo(1.0005 * 1.0005 * 1.0006, 12);
    // 110% do CDI
    expect(fatorCDI(serie, s("2026-12-14"), s("2026-12-16"), 1.1)).toBeCloseTo((1 + 1.1 * 0.0005) ** 2, 12);
  });

  it("depois do último dia publicado, usa a última taxa só em dias úteis", () => {
    expect(diasUteis(s("2026-12-19"), s("2026-12-22"))).toBe(1); // sáb, dom, seg → 1
    // do dia 14 até terça 22: série (14 a 18) + seg 21
    expect(fatorCDI(serie, s("2026-12-14"), s("2026-12-22"), 1)).toBeCloseTo(1.0005 ** 2 * 1.0006 ** 3 * 1.0006, 12);
    expect(fatorCDI(null, s("2026-12-14"), s("2026-12-22"), 1)).toBeNull();
  });

  it("investimento em % do CDI: rendimento até hoje, projeção, resgate e taxa equivalente", () => {
    const inv: Investimento = { id: "a", dataAporte: "2026-12-14", ativo: "Revisões do carro", tipo: "CDB (Renda fixa)", valorInvestido: 1000, rentabilidadeAA: null, pctCDI: 1, dataResgate: "2026-12-22" };
    const c = calcularInvestimento(inv, s("2026-12-17"), 365, serie);
    expect(c.rendimentoAteHoje).toBeCloseTo(1000 * (1.0005 * 1.0005 * 1.0006 - 1), 9);
    expect(c.valorAtual).toBeCloseTo(1000 + c.rendimentoAteHoje!, 9);
    expect(c.rendimentoNoResgate).toBeCloseTo(1000 * (1.0005 ** 2 * 1.0006 ** 4 - 1), 9);
    expect(c.rendimentoProjetado12m).toBeCloseTo(c.rendimentoNoResgate!, 9); // projeção para no resgate
    expect(c.taxaAA).toBeCloseTo(1.0006 ** 252 - 1, 12);
    // Sem a série ainda (primeira abertura sem internet): não inventa rendimento.
    expect(calcularInvestimento(inv, s("2026-12-17"), 365, null).rendimentoAteHoje).toBe(0);
  });

  it("investimento em % ao ano continua igual (a série não interfere)", () => {
    const inv: Investimento = { id: "b", dataAporte: "2026-01-01", ativo: "Tesouro", valorInvestido: 1000, rentabilidadeAA: 0.12, dataResgate: null };
    const com = calcularInvestimento(inv, s("2026-12-17"), 365, serie);
    const sem = calcularInvestimento(inv, s("2026-12-17"), 365, null);
    expect(com.rendimentoAteHoje).toBe(sem.rendimentoAteHoje);
    expect(com.taxaAA).toBe(0.12);
  });
});

describe("Totais por nome e por tipo", () => {
  it("soma só aportes já feitos e agrupa (sem tipo → \"Sem tipo\")", () => {
    const hoje = s("2026-12-17");
    const invs: Investimento[] = [
      { id: "1", dataAporte: "2026-01-10", ativo: "Revisões do carro (1/2)", tipo: "CDB (Renda fixa)", valorInvestido: 100, rentabilidadeAA: 0, dataResgate: null },
      { id: "2", dataAporte: "2026-02-10", ativo: "Revisões do carro (2/2)", tipo: "CDB (Renda fixa)", valorInvestido: 100, rentabilidadeAA: 0, dataResgate: null },
      { id: "3", dataAporte: "2026-03-01", ativo: "Reserva de emergência", tipo: "Fundo imobiliário (FII)", valorInvestido: 500, rentabilidadeAA: 0, dataResgate: null },
      { id: "4", dataAporte: "2027-01-01", ativo: "Reserva de emergência", tipo: "Fundo imobiliário (FII)", valorInvestido: 999, rentabilidadeAA: 0, dataResgate: null }, // futuro
      { id: "5", dataAporte: "2026-05-01", ativo: "Viagem", valorInvestido: 50, rentabilidadeAA: 0, dataResgate: null },
    ];
    const calc = invs.map((i) => calcularInvestimento(i, hoje, 365, null));
    const porNome = agruparInvestimentos(calc, hoje, (i) => i.ativo.replace(/\s*\(\d+\/\d+\)\s*$/, ""));
    expect(porNome.map((g) => [g.nome, g.investido, g.aportes])).toEqual([["Reserva de emergência", 500, 1], ["Revisões do carro", 200, 2], ["Viagem", 50, 1]]);
    const porTipo = agruparInvestimentos(calc, hoje, (i) => i.tipo ?? "");
    expect(porTipo.map((g) => g.nome)).toEqual(["Fundo imobiliário (FII)", "CDB (Renda fixa)", "Sem tipo"]);
  });
});
