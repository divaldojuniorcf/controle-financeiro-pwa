import { describe, expect, it } from "vitest";
import { isoParaSerial } from "../datas";
import {
  avaliarOrcamentos, fraseDaLinha, orcamentoNoMes, resumoDoOrcamento, textoDoPeriodo, validarOrcamento, type Orcamento,
} from "../orcamento";
import type { ItemConta } from "../tipos";

let n = 0;
const item = (categoria: string, venc: string, valor: number, pago = false): ItemConta => ({
  pago, origem: "Lançamento", descricao: `x${++n}`, categoria, vencimento: isoParaSerial(venc), valor, chave: `k${n}`, indice: n, ref: `r${n}`,
});
const orc = (categoria: string, valor: number, de: string, ate: string | null, id = `o${++n}`): Orcamento => ({ id, categoria, valor, de, ate });
const dia = (iso: string) => isoParaSerial(iso);

describe("Orçamento por categoria", () => {
  it("vale de um mês até outro ou sem data para acabar; o cadastrado por último vence", () => {
    const os = [orc("Alimentação", 1000, "2027-01", "2027-12"), orc("Alimentação", 1500, "2027-12", "2027-12"), orc("Lazer", 300, "2027-03", null)];
    expect(orcamentoNoMes(os, "Alimentação", "2027-06")?.valor).toBe(1000);
    expect(orcamentoNoMes(os, "ALIMENTAÇÃO", "2027-12")?.valor).toBe(1500); // sem diferenciar maiúscula, como a planilha
    expect(orcamentoNoMes(os, "Alimentação", "2028-01")).toBeNull();
    expect(orcamentoNoMes(os, "Lazer", "2030-07")?.valor).toBe(300);
    expect(orcamentoNoMes(os, "Lazer", "2027-02")).toBeNull();
    expect(os.map(textoDoPeriodo)).toEqual(["jan/2027 a dez/2027", "só dez/2027", "a partir de mar/2027"]);
  });

  it("gasto = tudo que vence no mês (pago ou em aberto); estourado, aviso a partir de 80% e dentro", () => {
    const pagar = [
      item("Alimentação", "2027-01-05", 400, true), item("Alimentação", "2027-01-20", 190), // 590 de 500
      item("Lazer", "2027-01-10", 170), // 85% de 200
      item("Moradia", "2027-01-10", 1200), // 60% de 2000
      item("Alimentação", "2027-02-01", 999), // outro mês
      item("Saúde", "2027-01-15", 800), // sem orçamento
    ];
    const os = [orc("Alimentação", 500, "2027-01", null), orc("Lazer", 200, "2027-01", null), orc("Moradia", 2000, "2027-01", "2027-06")];
    const linhas = avaliarOrcamentos(os, pagar, dia("2027-01-17"));
    expect(linhas.map((l) => [l.categoria, l.gasto, l.situacao])).toEqual([
      ["Alimentação", 590, "estourado"], ["Lazer", 170, "atencao"], ["Moradia", 1200, "dentro"],
    ]);
    expect(linhas.map(fraseDaLinha)).toEqual([
      "Alimentação estourou o orçamento em 18,0% (R$ 90,00 acima dos R$ 500,00 orçados).",
      "Lazer já usou 85,0% do orçamento (faltam R$ 30,00 de R$ 200,00).",
      "Moradia dentro do planejado: usou 60,0% (sobram R$ 800,00 de R$ 2.000,00).",
    ]);
  });

  it("sem orçamento não há nada a comentar; o Dashboard segue normal", () => {
    expect(avaliarOrcamentos(undefined, [item("X", "2027-01-01", 10)], dia("2027-01-01"))).toEqual([]);
    expect(avaliarOrcamentos([orc("Lazer", 100, "2027-05", null)], [], dia("2027-01-01"))).toEqual([]);
    expect(resumoDoOrcamento([], -500)).toBe("");
  });

  it("resumo: déficit sem culpa da categoria orçada, superávit com estouro e tudo dentro", () => {
    const dentro = avaliarOrcamentos([orc("Lazer", 300, "2027-01", null)], [item("Lazer", "2027-01-10", 100)], dia("2027-01-01"));
    expect(resumoDoOrcamento(dentro, -800)).toBe("O mês está em déficit, mas não por causa das categorias orçadas: todas ficaram dentro do planejado.");
    expect(resumoDoOrcamento(dentro, 500)).toBe("Tudo correu dentro do planejamento.");
    const estourou = avaliarOrcamentos([orc("Lazer", 100, "2027-01", null), orc("Pets", 100, "2027-01", null)],
      [item("Lazer", "2027-01-10", 150), item("Pets", "2027-01-10", 120)], dia("2027-01-01"));
    expect(resumoDoOrcamento(estourou, 900)).toBe("O mês está em superávit, mas fugiu do planejado. Orçamentos estourados: Lazer e Pets.");
    expect(resumoDoOrcamento(estourou, -10)).toBe("O mês está em déficit. Orçamentos estourados: Lazer e Pets.");
  });

  it("valida o cadastro", () => {
    expect(validarOrcamento({ categoria: "Lazer", valor: 100, de: "2027-01", ate: null })).toEqual({});
    expect(validarOrcamento({ categoria: "", valor: 0, de: "", ate: "2026-12" })).toMatchObject({ categoria: expect.any(String), valor: expect.any(String), de: expect.any(String) });
    expect(validarOrcamento({ categoria: "Lazer", valor: 10, de: "2027-05", ate: "2027-01" }).ate).toMatch(/antes/);
  });
});
