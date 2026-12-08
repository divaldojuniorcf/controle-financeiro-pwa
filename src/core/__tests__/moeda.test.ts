import { describe, expect, it } from "vitest";
import { textoDoValor, valorDosDigitos } from "../moeda";

describe("Campo de valor como em app de banco", () => {
  it("cada dígito entra pela direita, nos centavos", () => {
    const passos = ["1", "12", "123", "1234", "123456"].map((d) => textoDoValor(valorDosDigitos(d)));
    expect(passos).toEqual(["0,01", "0,12", "1,23", "12,34", "1.234,56"]);
  });
  it("digitar sobre o texto formatado continua certo (o campo manda o texto inteiro)", () => {
    expect(valorDosDigitos("1.234,567")).toBe(12345.67); // digitou 7 depois de 1.234,56
    expect(valorDosDigitos("1.234,5")).toBe(123.45); // apagou o 6
    expect(textoDoValor(valorDosDigitos("0,0"))).toBe("");
  });
  it("vazio ou só zeros é vazio; milhões com pontos", () => {
    expect(valorDosDigitos("")).toBeNull();
    expect(valorDosDigitos("000")).toBeNull();
    expect(textoDoValor(1500000)).toBe("1.500.000,00");
    expect(textoDoValor(89.9999999999999)).toBe("90,00");
    expect(textoDoValor(null)).toBe("");
  });
});
