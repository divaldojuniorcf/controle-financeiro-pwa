import { describe, expect, it } from "vitest";
import { PARAMETROS_PADRAO } from "../importacao";
import { limparDados, resumoDaLimpeza } from "../limpeza";
import type { Estado } from "../tipos";

describe("Limpar dados", () => {
  const e: Estado = {
    lancamentos: [
      { id: "a", dataEntrada: null, vencimento: "2026-12-10", descricao: "Teste", tipo: "Saída", categoria: "Pets", valor: 10, recorrente: "" },
      { id: "b", dataEntrada: null, vencimento: "2026-12-11", descricao: "Teste 2", tipo: "Entrada", categoria: "Salário", valor: 20, recorrente: "" },
    ],
    baixas: [{ chave: "x", tipo: "Pagar", descricao: "Teste", vencimento: "2026-12-10", valor: 10, dataBaixa: "2026-12-10", observacao: "" }],
    investimentos: [{ dataAporte: "2026-01-01", ativo: "CDB", valorInvestido: 100, rentabilidadeAA: 0.1, dataResgate: null } as unknown as Estado["investimentos"][number]],
    parametros: { ...PARAMETROS_PADRAO, categoriasSaida: ["Pets"], limitePossoComprar: 0.95, cartaoVencimento: 10 },
  };

  it("apaga lançamentos, baixas e investimentos e mantém os parâmetros", () => {
    const l = limparDados(e);
    expect(l.lancamentos).toEqual([]);
    expect(l.baixas).toEqual([]);
    expect(l.investimentos).toEqual([]);
    expect(l.parametros).toBe(e.parametros);
  });

  it("resume o que será apagado", () => {
    expect(resumoDaLimpeza(e)).toBe("2 lançamentos, 1 baixa e 1 investimento");
    expect(resumoDaLimpeza(limparDados(e))).toBe("0 lançamentos, 0 baixas e 0 investimentos");
  });
});
