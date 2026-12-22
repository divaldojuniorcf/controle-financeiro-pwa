import { describe, expect, it } from "vitest";
import { chavesParaMarcarTudo, pesquisarItens, totalDosMarcados } from "../contas";
import type { ItemConta } from "../tipos";

const item = (chave: string, descricao: string, valor: number | null, pago = false): ItemConta => ({
  pago, origem: "Lançamento", descricao, categoria: "Casa", vencimento: 46000, valor, chave, indice: 0, ref: chave,
});

const itens = [
  item("a1", "Aluguel (1/3)", 1500),
  item("a2", "Aluguel (2/3)", 1500, true),
  item("a3", "Aluguel (3/3)", 1500.1),
  item("i1", "Internet", 99.9),
];

describe("Marcar vários: marcar tudo e total", () => {
  it("marcar tudo pega só os visíveis da pesquisa e em aberto", () => {
    const visiveis = pesquisarItens(itens, "aluguel");
    expect(chavesParaMarcarTudo(visiveis).sort()).toEqual(["a1", "a3"]);
  });

  it("total soma só os marcados visíveis", () => {
    const visiveis = pesquisarItens(itens, "aluguel");
    const marcados = new Set(["a1", "a3", "i1"]); // Internet ficou escondida pela pesquisa
    expect(totalDosMarcados(visiveis, marcados)).toEqual({ quantidade: 2, total: 3000.1 });
  });

  it("sem valor conta como zero e nada marcado dá zero", () => {
    expect(totalDosMarcados([item("x", "X", null)], new Set(["x"]))).toEqual({ quantidade: 1, total: 0 });
    expect(totalDosMarcados(itens, new Set())).toEqual({ quantidade: 0, total: 0 });
  });
});
