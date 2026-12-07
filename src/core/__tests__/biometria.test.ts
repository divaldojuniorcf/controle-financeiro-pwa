import { describe, expect, it } from "vitest";
import { deveOferecerBiometria, naoPerguntarDepois } from "../biometria";

describe("Oferta de Face ID / Touch ID ao entrar", () => {
  const base = { aparelhoSuporta: true, ativada: false, naoPerguntar: false };

  it("oferece quando o aparelho suporta e ainda não está ativado", () => {
    expect(deveOferecerBiometria(base)).toBe(true);
  });
  it("não oferece se o aparelho não suporta, se já está ativado ou se a pessoa pediu para não perguntar", () => {
    expect(deveOferecerBiometria({ ...base, aparelhoSuporta: false })).toBe(false);
    expect(deveOferecerBiometria({ ...base, ativada: true })).toBe(false);
    expect(deveOferecerBiometria({ ...base, naoPerguntar: true })).toBe(false);
  });
  it("\"Agora não\" pergunta de novo na próxima entrada; \"Não perguntar mais\" para de perguntar", () => {
    expect(naoPerguntarDepois(false, "agora-nao")).toBe(false);
    expect(naoPerguntarDepois(false, "nao-perguntar")).toBe(true);
    expect(naoPerguntarDepois(true, "agora-nao")).toBe(true);
  });
});
