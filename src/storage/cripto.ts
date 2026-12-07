// Criptografia dos dados no aparelho (AES-GCM).
//
// Versão 2: os dados são cifrados por uma CHAVE DOS DADOS sorteada uma única vez. Essa chave
// é guardada "embrulhada" (cifrada) por cada meio de abrir o app:
//   - PIN                     (chave derivada do PIN com PBKDF2-SHA-256)
//   - código de recuperação   (idem, a partir do código mostrado ao criar o PIN)
//   - Face ID / Touch ID      (segredo da passkey via extensão PRF do WebAuthn), se ativado
// Trocar o PIN ou recuperar o acesso só troca o embrulho, sem recifrar os dados.
//
// Versão 1 (antiga): os dados eram cifrados direto pela chave do PIN. É lida para migrar.

export const ITERACOES = 310_000;

/** Formato antigo (v1). */
export interface Cifrado {
  versao: 1;
  salt: Uint8Array;
  iv: Uint8Array;
  iteracoes: number;
  dados: ArrayBuffer;
}

/** Chave dos dados cifrada por outra chave. */
export interface Embrulho {
  iv: Uint8Array;
  embrulhada: ArrayBuffer;
}

/** Embrulho por senha (PIN ou código de recuperação). */
export interface EmbrulhoSenha extends Embrulho {
  salt: Uint8Array;
  iteracoes: number;
}

/** Embrulho pelo Face ID / Touch ID. */
export interface EmbrulhoBiometria extends Embrulho {
  /** id da passkey (base64url). */
  credencial: string;
  /** Entrada fixa do PRF desta passkey. */
  prfSalt: Uint8Array;
}

export interface Chaves {
  pin: EmbrulhoSenha;
  recuperacao: EmbrulhoSenha;
  biometria?: EmbrulhoBiometria;
}

export interface CifradoV2 {
  versao: 2;
  chaves: Chaves;
  iv: Uint8Array;
  dados: ArrayBuffer;
}

export type CifradoQualquer = Cifrado | CifradoV2;

export const PIN_VALIDO = /^\d{4,8}$/;

/** O navegador só oferece criptografia em endereços seguros (https:// ou localhost). */
export function criptografiaDisponivel(): boolean {
  return typeof crypto !== "undefined" && crypto.subtle !== undefined;
}

export const MSG_SEM_HTTPS =
  "Este endereço não é seguro (falta HTTPS) e o navegador bloqueia a criptografia do PIN. Abra o app pelo endereço https:// (o publicado ou o de teste com https).";

export class PinIncorreto extends Error {
  constructor(msg = "PIN incorreto.") {
    super(msg);
  }
}

export async function derivarChave(senha: string, salt: Uint8Array, iteracoes = ITERACOES): Promise<CryptoKey> {
  if (!criptografiaDisponivel()) throw new Error(MSG_SEM_HTTPS);
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: iteracoes, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

export function novoSalt(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(16));
}

const novoIv = () => crypto.getRandomValues(new Uint8Array(12));

// ---------- chave dos dados ----------

/** Sorteia a chave dos dados (32 bytes). */
export function novaChaveDosDados(): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(32));
}

export function importarChaveDosDados(bruta: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bruta, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

export async function embrulhar(kek: CryptoKey, bruta: Uint8Array): Promise<Embrulho> {
  const iv = novoIv();
  return { iv, embrulhada: await crypto.subtle.encrypt({ name: "AES-GCM", iv }, kek, bruta) };
}

/** Lança PinIncorreto (com a mensagem dada) se a chave não abrir o embrulho. */
export async function desembrulhar(kek: CryptoKey, e: Embrulho, msgErro?: string): Promise<Uint8Array> {
  try {
    return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: e.iv }, kek, e.embrulhada));
  } catch {
    throw new PinIncorreto(msgErro);
  }
}

export async function embrulharComSenha(senha: string, bruta: Uint8Array): Promise<EmbrulhoSenha> {
  const salt = novoSalt();
  return { ...(await embrulhar(await derivarChave(senha, salt), bruta)), salt, iteracoes: ITERACOES };
}

export async function abrirEmbrulhoDeSenha(senha: string, e: EmbrulhoSenha, msgErro?: string): Promise<Uint8Array> {
  return desembrulhar(await derivarChave(senha, e.salt, e.iteracoes), e, msgErro);
}

/** Chave AES a partir dos 32 bytes do PRF da passkey. */
export function kekDaBiometria(segredo: ArrayBuffer | Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", segredo, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

// ---------- código de recuperação ----------

/** Sem 0/O e 1/I, para não confundir ao anotar. */
const ALFABETO = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/** 20 caracteres (100 bits) em grupos de 4: ABCD-EFGH-JKLM-NPQR-STUV. */
export function gerarCodigoRecuperacao(): string {
  const b = crypto.getRandomValues(new Uint8Array(20));
  return [...b].map((x) => ALFABETO[x % 32]).join("").match(/.{4}/g)!.join("-");
}

export function normalizarCodigoRecuperacao(s: string): string {
  const c = s.toUpperCase().replace(/[^A-Z0-9]/g, "");
  return c.length === 20 ? c.match(/.{4}/g)!.join("-") : c;
}

// ---------- dados ----------

export async function cifrarDados(bruta: Uint8Array, chaves: Chaves, valor: unknown): Promise<CifradoV2> {
  const iv = novoIv();
  const dados = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv },
    await importarChaveDosDados(bruta),
    new TextEncoder().encode(JSON.stringify(valor)),
  );
  return { versao: 2, chaves, iv, dados };
}

export async function decifrarDados<T>(bruta: Uint8Array, c: CifradoV2): Promise<T> {
  let claro: ArrayBuffer;
  try {
    claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.iv }, await importarChaveDosDados(bruta), c.dados);
  } catch {
    throw new Error("Os dados deste aparelho estão corrompidos.");
  }
  return JSON.parse(new TextDecoder().decode(claro)) as T;
}

/** Formato novo: chave dos dados + embrulhos de PIN e código de recuperação. */
export async function prepararChaves(pin: string, codigo: string, bruta: Uint8Array): Promise<Chaves> {
  const [p, r] = await Promise.all([embrulharComSenha(pin, bruta), embrulharComSenha(normalizarCodigoRecuperacao(codigo), bruta)]);
  return { pin: p, recuperacao: r };
}

/** Abre com o PIN (formato novo ou antigo). No antigo, `bruta` é null: o app migra em seguida. */
export async function abrirComPin<T>(pin: string, c: CifradoQualquer): Promise<{ valor: T; bruta: Uint8Array | null }> {
  if (c.versao === 2) {
    const bruta = await abrirEmbrulhoDeSenha(pin, c.chaves.pin);
    return { valor: await decifrarDados<T>(bruta, c), bruta };
  }
  const chave = await derivarChave(pin, c.salt, c.iteracoes);
  let claro: ArrayBuffer;
  try {
    claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: c.iv }, chave, c.dados);
  } catch {
    throw new PinIncorreto();
  }
  return { valor: JSON.parse(new TextDecoder().decode(claro)) as T, bruta: null };
}

export async function abrirComCodigoRecuperacao<T>(codigo: string, c: CifradoV2): Promise<{ valor: T; bruta: Uint8Array }> {
  const bruta = await abrirEmbrulhoDeSenha(normalizarCodigoRecuperacao(codigo), c.chaves.recuperacao, "Código de recuperação incorreto.");
  return { valor: await decifrarDados<T>(bruta, c), bruta };
}

export async function abrirComBiometria<T>(segredo: ArrayBuffer | Uint8Array, c: CifradoV2): Promise<{ valor: T; bruta: Uint8Array }> {
  if (!c.chaves.biometria) throw new Error("Face ID não está ativado neste aparelho.");
  const bruta = await desembrulhar(await kekDaBiometria(segredo), c.chaves.biometria, "Não foi possível abrir com o Face ID. Use o PIN.");
  return { valor: await decifrarDados<T>(bruta, c), bruta };
}
