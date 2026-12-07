import { describe, expect, it } from "vitest";
import {
  abrirComBiometria, abrirComCodigoRecuperacao, abrirComPin, abrirEmbrulhoDeSenha, cifrarDados, derivarChave, embrulhar,
  embrulharComSenha, gerarCodigoRecuperacao, kekDaBiometria, novaChaveDosDados, normalizarCodigoRecuperacao, novoSalt,
  PIN_VALIDO, PinIncorreto, prepararChaves, type Cifrado,
} from "../cripto";

const dados = { lancamentos: [{ descricao: "Aluguel", valor: 1800 }], ui: { dataAnalise: null } };

describe("Criptografia dos dados (formato novo)", () => {
  it("abre com o PIN e com o código de recuperação; PIN e código errados são recusados", async () => {
    const bruta = novaChaveDosDados();
    const codigo = gerarCodigoRecuperacao();
    const c = await cifrarDados(bruta, await prepararChaves("2468", codigo, bruta), dados);
    expect(new TextDecoder().decode(c.dados)).not.toContain("Aluguel");
    expect((await abrirComPin("2468", c)).valor).toEqual(dados);
    expect((await abrirComCodigoRecuperacao(codigo.toLowerCase().replace(/-/g, " "), c)).valor).toEqual(dados);
    await expect(abrirComPin("1357", c)).rejects.toBeInstanceOf(PinIncorreto);
    await expect(abrirComCodigoRecuperacao(gerarCodigoRecuperacao(), c)).rejects.toThrow("Código de recuperação incorreto.");
  });

  it("recuperar: com o código, cria um PIN novo e o antigo deixa de valer, sem recifrar os dados", async () => {
    const bruta = novaChaveDosDados();
    const codigo = gerarCodigoRecuperacao();
    const c = await cifrarDados(bruta, await prepararChaves("2468", codigo, bruta), dados);
    const { bruta: recuperada } = await abrirComCodigoRecuperacao(codigo, c);
    const c2 = { ...c, chaves: { ...c.chaves, pin: await embrulharComSenha("9999", recuperada) } };
    expect((await abrirComPin("9999", c2)).valor).toEqual(dados);
    await expect(abrirComPin("2468", c2)).rejects.toBeInstanceOf(PinIncorreto);
    expect(c2.dados).toBe(c.dados);
  });

  it("Face ID: o segredo da passkey abre; outro segredo não", async () => {
    const bruta = novaChaveDosDados();
    const segredo = crypto.getRandomValues(new Uint8Array(32));
    const base = await prepararChaves("2468", gerarCodigoRecuperacao(), bruta);
    const biometria = { ...(await embrulhar(await kekDaBiometria(segredo), bruta)), credencial: "abc", prfSalt: novoSalt() };
    const c = await cifrarDados(bruta, { ...base, biometria }, dados);
    expect((await abrirComBiometria(segredo, c)).valor).toEqual(dados);
    await expect(abrirComBiometria(crypto.getRandomValues(new Uint8Array(32)), c)).rejects.toBeInstanceOf(PinIncorreto);
  });

  it("código de recuperação: 20 caracteres legíveis em grupos de 4", () => {
    for (let i = 0; i < 20; i++) expect(gerarCodigoRecuperacao()).toMatch(/^([A-HJ-NP-Z2-9]{4}-){4}[A-HJ-NP-Z2-9]{4}$/);
    expect(normalizarCodigoRecuperacao("abcd efgh-jklm npqr stuv")).toBe("ABCD-EFGH-JKLM-NPQR-STUV");
  });

  it("abrirEmbrulhoDeSenha recusa senha errada", async () => {
    const e = await embrulharComSenha("1111", novaChaveDosDados());
    await expect(abrirEmbrulhoDeSenha("2222", e)).rejects.toBeInstanceOf(PinIncorreto);
  });

  it("PIN tem de 4 a 8 dígitos", () => {
    expect(PIN_VALIDO.test("1234")).toBe(true);
    expect(PIN_VALIDO.test("12345678")).toBe(true);
    expect(PIN_VALIDO.test("123")).toBe(false);
    expect(PIN_VALIDO.test("12a4")).toBe(false);
  });
});

describe("Formato antigo (para migrar)", () => {
  it("abre o formato antigo com o PIN e avisa que precisa migrar (bruta = null)", async () => {
    const salt = novoSalt();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const chave = await derivarChave("2468", salt, 1000);
    const antigo: Cifrado = {
      versao: 1, salt, iv, iteracoes: 1000,
      dados: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, chave, new TextEncoder().encode(JSON.stringify(dados))),
    };
    const r = await abrirComPin("2468", antigo);
    expect(r).toEqual({ valor: dados, bruta: null });
    await expect(abrirComPin("0000", antigo)).rejects.toBeInstanceOf(PinIncorreto);
  });
});
