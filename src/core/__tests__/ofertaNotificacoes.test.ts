import { describe, expect, it } from "vitest";
import { deveOferecerNotificacoes } from "../ofertaNotificacoes";

const base = { suportado: true, ativas: false, permissao: "default", naoPerguntar: false };

describe("Oferta de ativar os lembretes ao abrir o app", () => {
  it("oferece quando ainda não estão ativos", () => {
    expect(deveOferecerNotificacoes(base)).toBe(true);
    expect(deveOferecerNotificacoes({ ...base, permissao: "granted" })).toBe(true);
  });
  it("não oferece se já estão ativos, sem suporte, permissão recusada ou 'não perguntar mais'", () => {
    expect(deveOferecerNotificacoes({ ...base, ativas: true })).toBe(false);
    expect(deveOferecerNotificacoes({ ...base, suportado: false })).toBe(false);
    expect(deveOferecerNotificacoes({ ...base, permissao: "denied" })).toBe(false);
    expect(deveOferecerNotificacoes({ ...base, naoPerguntar: true })).toBe(false);
  });
});
