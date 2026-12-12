import { describe, expect, it } from "vitest";
import { date } from "../datas";
import { interpretarLeitura, modulo10, valorDoPix, vencimentoDoFator } from "../leitura";
import { analisarCodigo, crc16Pix } from "../pagamento";

/** DV do código de barras bancário calculado à parte (pesos 2..9 da direita; 0, 10, 11 → 1). */
function dvIndependente(n: string): number {
  const pesos = [2, 3, 4, 5, 6, 7, 8, 9];
  const soma = [...n].reverse().reduce((s, d, i) => s + Number(d) * pesos[i % 8]!, 0);
  const r = 11 - (soma % 11);
  return [0, 10, 11].includes(r) ? 1 : r;
}

/** Monta um código de barras bancário válido: banco 237, moeda 9, fator, valor e campo livre. */
function barrasBancario(fator: number, centavos: number, livre = "1234567890123456789012345"): string {
  const semDv = "2379" + String(fator).padStart(4, "0") + String(centavos).padStart(10, "0") + livre;
  return semDv.slice(0, 4) + dvIndependente(semDv) + semDv.slice(4);
}

describe("Leitura do boleto pela câmera", () => {
  it("fator de vencimento: base antiga (1997) e a nova, que recomeçou em 1000 em 22/02/2025", () => {
    expect(vencimentoDoFator(1000, date(2026, 12, 12))).toBe("2025-02-22");
    expect(vencimentoDoFator(9999, date(2025, 2, 1))).toBe("2025-02-21");
    expect(vencimentoDoFator(0, date(2026, 12, 12))).toBeNull();
  });

  it("boleto bancário: vira linha digitável conferida, com valor e vencimento", () => {
    const fator = 1000 + (date(2027, 1, 10) - date(2025, 2, 22));
    const b = barrasBancario(fator, 15990);
    const r = interpretarLeitura(b, "2026-12-12")!;
    expect(r).toMatchObject({ tipo: "boleto", valor: 159.9, vencimento: "2027-01-10" });
    expect(r.codigo).toHaveLength(47);
    expect(analisarCodigo(r.codigo)).toMatchObject({ tipo: "boleto", valido: true }); // conferência que o app já fazia
  });

  it("leitura com um dígito errado é recusada (a câmera tenta de novo)", () => {
    const b = barrasBancario(2000, 5000);
    const errado = b.slice(0, 30) + ((Number(b[30]) + 1) % 10) + b.slice(31);
    expect(interpretarLeitura(errado, "2026-12-12")).toBeNull();
    expect(interpretarLeitura("123", "2026-12-12")).toBeNull();
  });

  it("conta de consumo (começa com 8): 48 dígitos em 4 blocos; valor quando o identificador é 6", () => {
    const semDv = "826" + "00000012345" + "0001" + "2026121200000000123456789"; // 3 + 11 + 29 = 43 dígitos
    const b = semDv.slice(0, 3) + modulo10(semDv) + semDv.slice(3);
    expect(b).toHaveLength(44);
    const r = interpretarLeitura(b, "2026-12-12")!;
    expect(r).toMatchObject({ tipo: "convenio", valor: 123.45, vencimento: null });
    expect(r.codigo).toHaveLength(48);
    expect(r.codigo.slice(0, 11)).toBe(b.slice(0, 11));
    expect(Number(r.codigo[11])).toBe(modulo10(b.slice(0, 11)));
  });

  it("QR Code do Pix: guarda o copia e cola e pega o valor, se houver", () => {
    const corpo = "00020126330014BR.GOV.BCB.PIX0111123456789015204000053039865406123.455802BR5905TESTE6009SAO PAULO62070503***6304";
    const pix = corpo + crc16Pix(corpo);
    expect(valorDoPix(pix)).toBe(123.45);
    expect(interpretarLeitura(pix, "2026-12-12")).toEqual({ tipo: "pix", codigo: pix, valor: 123.45, vencimento: null });
    expect(analisarCodigo(pix)?.valido).toBe(true);
  });
});
