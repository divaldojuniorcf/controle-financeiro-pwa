import { describe, expect, it } from "vitest";
import { ATRASO_MAXIMO_MS, separarVencidos, validarAssinatura, validarHorarios } from "./agenda";
import { autorizacaoVapid, b64url } from "./vapid";
import { versaoNovidadesValida } from "./avisos";
import { base64, chaveDoContador, TAMANHO_MAXIMO, textoDaTranscricao, validarAudio } from "./transcricao";

describe("Agendador", () => {
  const agora = 1_000_000_000_000;
  it("envia uma vez quando chega a hora e guarda o resto", () => {
    expect(separarVencidos([agora - 60_000, agora + 1, agora + 2], agora)).toEqual({ enviar: true, restantes: [agora + 1, agora + 2] });
    expect(separarVencidos([agora + 1], agora)).toEqual({ enviar: false, restantes: [agora + 1] });
  });
  it("descarta aviso muito atrasado sem enviar", () => {
    expect(separarVencidos([agora - ATRASO_MAXIMO_MS - 1], agora)).toEqual({ enviar: false, restantes: [] });
  });
  it("aceita só horários numéricos e serviços de push conhecidos", () => {
    expect(validarHorarios([3, 1, 3])).toEqual([1, 3]);
    expect(validarHorarios(["1"])).toBeNull();
    expect(validarAssinatura({ endpoint: "https://web.push.apple.com/QWx" })).toEqual({ endpoint: "https://web.push.apple.com/QWx" });
    expect(validarAssinatura({ endpoint: "https://exemplo.com/roubar" })).toBeNull();
    expect(validarAssinatura({ endpoint: "http://web.push.apple.com/x" })).toBeNull();
  });
});

describe("Liberar novidades", () => {
  it("aceita a versão no formato aaaa-mm-dd e recusa o resto", () => {
    expect(versaoNovidadesValida("2026-12-10")).toBe(true);
    expect(versaoNovidadesValida("dddd-dd-dd")).toBe(false);
    expect(versaoNovidadesValida("10/12/2026")).toBe(false);
    expect(versaoNovidadesValida(20261210)).toBe(false);
  });
});

describe("VAPID", () => {
  it("gera um JWT ES256 válido para a origem do serviço de push", async () => {
    const par = await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"]);
    const jwk = await crypto.subtle.exportKey("jwk", par.privateKey);
    const pub = b64url(await crypto.subtle.exportKey("raw", par.publicKey));
    const h = await autorizacaoVapid("https://web.push.apple.com/abc", jwk, pub, "https://exemplo.github.io/app/", 1_700_000_000_000);
    const [, jwt, k] = /^vapid t=([^,]+), k=(.+)$/.exec(h)!;
    expect(k).toBe(pub);
    const [cab, corpo, sig] = jwt!.split(".");
    const dec = (s: string) => JSON.parse(Buffer.from(s, "base64url").toString());
    expect(dec(cab!)).toEqual({ typ: "JWT", alg: "ES256" });
    expect(dec(corpo!)).toEqual({ aud: "https://web.push.apple.com", exp: 1_700_000_000 + 43_200, sub: "https://exemplo.github.io/app/" });
    const ok = await crypto.subtle.verify(
      { name: "ECDSA", hash: "SHA-256" }, par.publicKey, Buffer.from(sig!, "base64url"), new TextEncoder().encode(`${cab}.${corpo}`),
    );
    expect(ok).toBe(true);
  });
});

describe("Transcrição do áudio", () => {
  it("aceita áudio do iPhone e do Chrome; recusa vazio, grande demais ou outro tipo", () => {
    expect(validarAudio("audio/mp4", 1000)).toEqual({ ok: true });
    expect(validarAudio("audio/webm;codecs=opus", 1000)).toEqual({ ok: true });
    expect(validarAudio("text/plain", 1000)).toMatchObject({ ok: false, status: 415 });
    expect(validarAudio("audio/mp4", 0)).toMatchObject({ ok: false, status: 400 });
    expect(validarAudio("audio/mp4", TAMANHO_MAXIMO + 1)).toMatchObject({ ok: false, status: 413 });
  });
  it("codifica em base64 em blocos e limpa o texto do modelo", () => {
    const grande = new Uint8Array(100_000).map((_, i) => i % 256);
    expect(Buffer.from(base64(grande), "base64").equals(Buffer.from(grande))).toBe(true);
    expect(textoDaTranscricao({ text: "  abasteci 50 reais\n no Pix " })).toBe("abasteci 50 reais no Pix");
    expect(textoDaTranscricao(null)).toBe("");
  });
  it("contador diário por aparelho", () => {
    expect(chaveDoContador("abc", Date.UTC(2026, 11, 8, 15))).toBe("t:abc:2026-12-08");
  });
});
