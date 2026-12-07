import { describe, expect, it } from "vitest";
import { acharValor, entenderGasto, numeroPorExtenso } from "../fala";

const CATS = [
  "Moradia", "Alimentação", "Transporte", "Saúde", "Educação", "Lazer", "Cartão de crédito",
  "Contas da casa", "Impostos e taxas", "Dívidas e empréstimos", "Investimentos", "Outras saídas",
];

describe("Contas instantâneas: entender a frase", () => {
  it("exemplo da usuária", () => {
    expect(entenderGasto("abasteci 50 reais no dinheiro, coloque na categoria transporte", CATS)).toEqual({
      descricao: "Abasteci", valor: 50, forma: "dinheiro", categoria: "Transporte",
    });
  });

  it("como o ditado do iPhone costuma escrever", () => {
    expect(entenderGasto("Abasteci R$ 50 no dinheiro coloque na categoria Transporte", CATS)).toMatchObject({
      descricao: "Abasteci", valor: 50, forma: "dinheiro", categoria: "Transporte",
    });
    expect(entenderGasto("Gastei 32,90 no mercado no pix", CATS)).toEqual({
      descricao: "Mercado", valor: 32.9, forma: "pix", categoria: "Alimentação",
    });
    expect(entenderGasto("farmácia 1.250,00 no cartão de crédito", CATS)).toEqual({
      descricao: "Farmácia", valor: 1250, forma: "cartao", categoria: "Saúde",
    });
  });

  it("categoria dita vale mais que a pista; débito não vira cartão", () => {
    expect(entenderGasto("almoço 40 reais no cartão de débito categoria lazer", CATS)).toMatchObject({
      valor: 40, forma: "debito", categoria: "Lazer",
    });
    expect(entenderGasto("conta de luz 180 reais no pix categoria contas da casa", CATS)).toMatchObject({
      descricao: "Conta de luz", valor: 180, forma: "pix", categoria: "Contas da casa",
    });
  });

  it("valor por extenso", () => {
    expect(numeroPorExtenso(["mil", "duzentos", "e", "cinquenta"])).toBe(1250);
    expect(acharValor("paguei cinquenta reais")).toMatchObject({ valor: 50 });
    expect(acharValor("vinte e cinco reais e noventa centavos")).toMatchObject({ valor: 25.9 });
    expect(entenderGasto("comprei pão quinze reais no dinheiro", CATS)).toMatchObject({ valor: 15, forma: "dinheiro" });
  });

  it("sem valor, forma ou categoria: fica para a pessoa preencher", () => {
    expect(entenderGasto("presente da Ana", CATS)).toEqual({
      descricao: "Presente da Ana", valor: null, forma: null, categoria: "Outras saídas",
    });
  });
});
