// Áudio das Contas instantâneas: grava enquanto o botão fica pressionado (como no WhatsApp) e, ao soltar,
// manda para o servidor transcrever (Workers AI). O servidor não guarda o áudio nem o texto.
import { lerConviteLocal } from "../storage/db";

const URL_SERVIDOR = (import.meta.env.VITE_URL_LEMBRETES ?? "").replace(/\/$/, "");
/** Para sozinho depois disso, para o áudio não ficar grande demais. */
export const DURACAO_MAXIMA_MS = 60_000;
/** Menos que isso é um toque, não uma fala. */
export const DURACAO_MINIMA_MS = 600;

export const gravacaoDisponivel = () =>
  !!URL_SERVIDOR && typeof MediaRecorder !== "undefined" && !!navigator.mediaDevices?.getUserMedia;

/** Formato que o aparelho grava: no iPhone, AAC (mp4); no Chrome, Opus (webm). */
function formato(): string | undefined {
  return ["audio/mp4", "audio/webm;codecs=opus", "audio/webm", "audio/ogg;codecs=opus"].find((t) => MediaRecorder.isTypeSupported(t));
}

export class Gravacao {
  private gravador: MediaRecorder | null = null;
  private stream: MediaStream | null = null;
  private partes: Blob[] = [];
  private inicio = 0;

  /** Pede o microfone (na primeira vez o iPhone pergunta) e começa a gravar. */
  async comecar(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const mimeType = formato();
    this.gravador = new MediaRecorder(this.stream, mimeType ? { mimeType } : undefined);
    this.partes = [];
    this.gravador.ondataavailable = (e) => e.data.size > 0 && this.partes.push(e.data);
    this.gravador.start(250);
    this.inicio = Date.now();
  }

  /** Para de gravar, solta o microfone e devolve o áudio (null se foi curto demais). */
  parar(): Promise<{ audio: Blob; duracao: number } | null> {
    const g = this.gravador;
    if (!g) return Promise.resolve(null);
    return new Promise((ok) => {
      g.onstop = () => {
        this.soltarMicrofone();
        const duracao = Date.now() - this.inicio;
        const audio = new Blob(this.partes, { type: (g.mimeType || "audio/mp4").split(";")[0] });
        ok(duracao < DURACAO_MINIMA_MS || audio.size === 0 ? null : { audio, duracao });
      };
      if (g.state === "inactive") g.onstop(new Event("stop"));
      else g.stop();
    });
  }

  cancelar(): void {
    try {
      if (this.gravador?.state !== "inactive") this.gravador?.stop();
    } catch {
      /* já parado */
    }
    this.soltarMicrofone();
  }

  private soltarMicrofone() {
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    this.gravador = null;
  }
}

const MENSAGENS: Record<number, string> = {
  403: "Este aparelho não tem um convite válido para usar o áudio.",
  413: "O áudio ficou longo demais. Fale de forma mais curta.",
  429: "Limite de áudios de hoje atingido. Digite o gasto ou tente amanhã.",
};

/** Manda o áudio para o servidor e devolve o texto. */
export async function transcrever(audio: Blob): Promise<string> {
  const c = await lerConviteLocal();
  if (!c || c.isento) throw new Error(MENSAGENS[403]);
  let r: Response;
  try {
    r = await fetch(`${URL_SERVIDOR}/transcrever`, {
      method: "POST",
      headers: { "Content-Type": audio.type || "audio/mp4", Authorization: `Bearer ${c.token}`, "X-Convite": c.codigo, "X-Aparelho": c.aparelho },
      body: audio,
    });
  } catch {
    throw new Error("Sem internet: o áudio precisa de conexão para virar texto. Digite o gasto.");
  }
  if (!r.ok) throw new Error(MENSAGENS[r.status] ?? "Não consegui transcrever o áudio. Tente de novo ou digite.");
  const { texto } = (await r.json()) as { texto?: string };
  if (!texto) throw new Error("Não entendi o áudio. Segure o botão, fale perto do microfone e solte no fim.");
  return texto;
}
