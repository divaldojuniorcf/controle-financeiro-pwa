// Aviso de atualização do app: o dono dispara pela página /admin; os aparelhos com
// lembretes ativos recebem um push vazio e o service worker busca o aviso aqui.

export interface Aviso {
  /** Identificador único (data e hora do envio). */
  versao: string;
  /** Texto curto da notificação (sem dados pessoais). */
  corpo: string;
  criadoEm: number;
}

export const CHAVE_AVISO = "aviso:atual";
/** Depois disso o aviso deixa de ser entregue (quem estava sem internet vê as novidades ao abrir o app). */
export const VALIDADE_AVISO_MS = 24 * 3_600_000;
export const CORPO_PADRAO = "Toque para ver o que mudou.";

export function novoAviso(corpo: unknown, agora = Date.now()): Aviso {
  const texto = typeof corpo === "string" ? corpo.trim().slice(0, 140) : "";
  return { versao: new Date(agora).toISOString(), corpo: texto || CORPO_PADRAO, criadoEm: agora };
}

/** Versão das novidades (data aaaa-mm-dd, como em src/app/novidades.json). */
export function versaoNovidadesValida(v: unknown): v is string {
  return typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
}

export function avisoAtivo(a: Aviso | null, agora = Date.now()): Aviso | null {
  return a && agora - a.criadoEm <= VALIDADE_AVISO_MS ? a : null;
}
