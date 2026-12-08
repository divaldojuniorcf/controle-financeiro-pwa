// Transcrição do áudio das Contas instantâneas (combinado com a usuária): o app grava enquanto o botão
// fica pressionado e manda o áudio para cá; o Workers AI (Whisper) devolve o texto. O áudio e o texto
// não são guardados nem registrados em log. Só aparelhos com convite válido podem usar.

export const MODELO = "@cf/openai/whisper-large-v3-turbo";
/** ~2 minutos de áudio AAC/Opus do iPhone com folga. */
export const TAMANHO_MAXIMO = 4 * 1024 * 1024;
/** Por aparelho, por dia (protege a cota gratuita). */
export const LIMITE_DIARIO = 150;
/** Ajuda o modelo com o vocabulário do app. */
export const DICA = "Gasto em reais: abasteci 50 reais no Pix, categoria transporte. Mercado 120,50 no cartão de crédito. Débito, dinheiro.";

export type ResultadoAudio = { ok: true } | { ok: false; status: number; erro: string };

export function validarAudio(tipo: string | null, tamanho: number): ResultadoAudio {
  if (!tipo || !/^(audio|video)\//.test(tipo)) return { ok: false, status: 415, erro: "formato de áudio não aceito" };
  if (tamanho <= 0) return { ok: false, status: 400, erro: "áudio vazio" };
  if (tamanho > TAMANHO_MAXIMO) return { ok: false, status: 413, erro: "áudio longo demais" };
  return { ok: true };
}

export function base64(bytes: Uint8Array): string {
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Texto do resultado do modelo, sem espaços sobrando. */
export function textoDaTranscricao(r: unknown): string {
  const t = (r as { text?: unknown } | null)?.text;
  return typeof t === "string" ? t.replace(/\s+/g, " ").trim() : "";
}

/** Chave do contador diário do aparelho (expira sozinha). */
export const chaveDoContador = (aparelho: string, agora = Date.now()) =>
  `t:${aparelho}:${new Date(agora).toISOString().slice(0, 10)}`;
