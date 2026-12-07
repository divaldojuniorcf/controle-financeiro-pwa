// Face ID / Touch ID com passkey (WebAuthn) e a extensão PRF: depois da biometria, o iPhone
// entrega um segredo fixo desta passkey, usado para abrir a chave dos dados. Sem a biometria
// (ou em outro aparelho) o segredo não sai. Requer iOS 18 ou mais novo.

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = "";
  for (const x of b) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function deB64url(s: string): Uint8Array {
  const b = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(b, (c) => c.charCodeAt(0));
}

interface ResultadoPrf {
  prf?: { enabled?: boolean; results?: { first?: ArrayBuffer } };
}

const MSG_SEM_SUPORTE = "Este aparelho não permite entrar com Face ID/Touch ID no app. No iPhone, é preciso o iOS 18 ou mais novo.";

function traduzirErro(e: unknown): Error {
  const nome = (e as Error)?.name;
  if (nome === "NotAllowedError") return new Error("Face ID cancelado ou não reconhecido.");
  if (nome === "InvalidStateError") return new Error("Já existe uma chave de acesso deste app neste aparelho. Desative e ative de novo.");
  if (/pending/i.test((e as Error)?.message ?? "")) return new Error("Já há uma confirmação de Face ID aberta. Conclua ou cancele a anterior e tente de novo.");
  return e instanceof Error ? e : new Error(String(e));
}

/** O aparelho tem biometria disponível para passkeys (não garante PRF; isso só se sabe ao ativar). */
export async function biometriaDisponivel(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && (await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable());
  } catch {
    return false;
  }
}

/** Pede a biometria e devolve o segredo PRF da passkey. */
export async function obterSegredo(credencial: string, prfSalt: Uint8Array): Promise<Uint8Array> {
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rpId: location.hostname,
        allowCredentials: [{ type: "public-key", id: deB64url(credencial) }],
        userVerification: "required",
        timeout: 60_000,
        extensions: { prf: { eval: { first: prfSalt } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (e) {
    throw traduzirErro(e);
  }
  const primeiro = (cred?.getClientExtensionResults() as ResultadoPrf | undefined)?.prf?.results?.first;
  if (!primeiro) throw new Error(MSG_SEM_SUPORTE);
  return new Uint8Array(primeiro);
}

/** Cria a passkey do app (pede a biometria) e devolve o segredo PRF dela. */
export async function criarPasskey(): Promise<{ credencial: string; prfSalt: Uint8Array; segredo: Uint8Array }> {
  if (!(await biometriaDisponivel())) throw new Error(MSG_SEM_SUPORTE);
  const prfSalt = crypto.getRandomValues(new Uint8Array(32));
  let cred: PublicKeyCredential | null;
  try {
    cred = (await navigator.credentials.create({
      publicKey: {
        rp: { name: "Controle Financeiro", id: location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: "controle-financeiro", displayName: "Controle Financeiro" },
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        pubKeyCredParams: [{ type: "public-key", alg: -7 }, { type: "public-key", alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: "platform", residentKey: "required", userVerification: "required" },
        timeout: 60_000,
        extensions: { prf: { eval: { first: prfSalt } } } as AuthenticationExtensionsClientInputs,
      },
    })) as PublicKeyCredential | null;
  } catch (e) {
    throw traduzirErro(e);
  }
  if (!cred) throw new Error(MSG_SEM_SUPORTE);
  const credencial = b64url(cred.rawId);
  const prf = (cred.getClientExtensionResults() as ResultadoPrf).prf;
  if (!prf || prf.enabled === false) throw new Error(MSG_SEM_SUPORTE);
  // Alguns aparelhos só entregam o segredo numa segunda leitura (pede o Face ID de novo).
  const segredo = prf.results?.first ? new Uint8Array(prf.results.first) : await obterSegredo(credencial, prfSalt);
  return { credencial, prfSalt, segredo };
}
