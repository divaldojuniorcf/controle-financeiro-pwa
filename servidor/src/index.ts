// Servidor do app (Cloudflare Worker): convites e lembretes de vencimento.
// Lembretes: guarda, por aparelho, só a assinatura de push e os HORÁRIOS dos avisos.
// Na hora marcada envia um push vazio; o próprio iPhone monta a notificação com os nomes.
// Convites: cada código libera o app em 1 aparelho; o dono gerencia em /admin.
import { paginaAdmin } from "./admin";
import { avisoAtivo, CHAVE_AVISO, novoAviso, versaoNovidadesValida, type Aviso } from "./avisos";
import { ID_VALIDO, separarVencidos, validarAssinatura, validarHorarios, type Dispositivo } from "./agenda";
import {
  aplicarAcao, criarConvite, listarConvites, normalizarCodigo, usarConvite, verificarConvite, vincularLembrete,
  type AcaoAdmin, type KV,
} from "./convites";
import { autorizacaoVapid, sha256Hex } from "./vapid";
import { base64, chaveDoContador, DICA, LIMITE_DIARIO, MODELO, textoDaTranscricao, validarAudio } from "./transcricao";

interface Env {
  DISPOSITIVOS: KV;
  VAPID_PUBLICA: string;
  VAPID_PRIVADA: string; // segredo: JWK em JSON
  ADMIN_SENHA: string; // segredo: senha da página /admin
  ORIGENS: string; // origens permitidas, separadas por vírgula
  ASSUNTO: string; // "sub" do VAPID e endereço do app
  AI: { run(modelo: string, entrada: Record<string, unknown>): Promise<unknown> }; // Workers AI (transcrição)
}

const PREFIXO = "d:";

function cors(req: Request, env: Env): Record<string, string> {
  const origem = req.headers.get("Origin") ?? "";
  const permitidas = env.ORIGENS.split(",").map((s) => s.trim());
  return permitidas.includes(origem)
    ? {
        "Access-Control-Allow-Origin": origem,
        "Access-Control-Allow-Methods": "PUT, DELETE, POST, OPTIONS",
        "Access-Control-Allow-Headers": "Content-Type, Authorization, X-Convite, X-Aparelho",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
      }
    : {};
}

const json = (corpo: unknown, status: number, extra: Record<string, string>) =>
  new Response(JSON.stringify(corpo), { status, headers: { "Content-Type": "application/json", ...extra } });

/** Comparação em tempo constante (não revela quantos caracteres da senha acertaram). */
async function mesmaSenha(a: string, b: string): Promise<boolean> {
  const [ha, hb] = await Promise.all([sha256Hex(a), sha256Hex(b)]);
  let dif = 0;
  for (let i = 0; i < ha.length; i++) dif |= ha.charCodeAt(i) ^ hb.charCodeAt(i);
  return dif === 0 && !!b;
}

/** Versão das novidades liberada pelo dono: o app só mostra a tela "Novidades" até ela. */
const CHAVE_LIBERADA = "novidades:liberada";

/** Aviso de atualização: guarda o texto e manda um push vazio a cada aparelho com lembretes. */
async function enviarAviso(env: Env, texto: unknown): Promise<number> {
  await env.DISPOSITIVOS.put(CHAVE_AVISO, JSON.stringify(novoAviso(texto)));
  let enviados = 0;
  for (const chave of await chavesDeAparelhos(env)) {
    const bruto = await env.DISPOSITIVOS.get(chave);
    if (!bruto) continue;
    if (await enviarPush(JSON.parse(bruto) as Dispositivo, env)) enviados++;
    else await env.DISPOSITIVOS.delete(chave);
  }
  return enviados;
}

/** Chaves dos aparelhos com lembretes ativos. */
async function chavesDeAparelhos(env: Env): Promise<string[]> {
  const chaves: string[] = [];
  let cursor: string | undefined;
  do {
    const p = await env.DISPOSITIVOS.list({ prefix: PREFIXO, cursor });
    chaves.push(...p.keys.map((k) => k.name));
    cursor = p.list_complete ? undefined : p.cursor;
  } while (cursor);
  return chaves;
}

/** Envia um push vazio. Devolve false se a assinatura não vale mais (app desinstalado, permissão retirada). */
async function enviarPush(d: Dispositivo, env: Env): Promise<boolean> {
  const auth = await autorizacaoVapid(d.assinatura.endpoint, JSON.parse(env.VAPID_PRIVADA), env.VAPID_PUBLICA, env.ASSUNTO);
  const r = await fetch(d.assinatura.endpoint, {
    method: "POST",
    headers: { Authorization: auth, TTL: "21600", Urgency: "high", "Content-Length": "0" },
  });
  if (r.status === 404 || r.status === 410) return false;
  if (!r.ok) console.log("push recusado", r.status, await r.text());
  return true;
}

async function autenticar(req: Request, env: Env, id: string): Promise<{ hash: string; atual: Dispositivo | null } | null> {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (token.length < 32) return null;
  const hash = await sha256Hex(token);
  const bruto = await env.DISPOSITIVOS.get(PREFIXO + id);
  const atual = bruto ? (JSON.parse(bruto) as Dispositivo) : null;
  if (atual && atual.hash !== hash) return null;
  return { hash, atual };
}

interface CredencialConvite { codigo?: unknown; aparelho?: unknown; token?: unknown }

async function conviteValido(env: Env, c: CredencialConvite | undefined): Promise<"ok" | "bloqueado" | "invalido"> {
  if (typeof c?.codigo !== "string" || typeof c.aparelho !== "string" || typeof c.token !== "string") return "invalido";
  return verificarConvite(env.DISPOSITIVOS, c.codigo, c.aparelho, c.token);
}

/** Página e API de administração (mesma origem, senha no cabeçalho). */
async function admin(req: Request, env: Env, caminho: string): Promise<Response> {
  const seguro = { "Cache-Control": "no-store", "X-Robots-Tag": "noindex", "X-Frame-Options": "DENY" };
  if (caminho === "/admin" && req.method === "GET") {
    return new Response(paginaAdmin(env.ASSUNTO), { headers: { "Content-Type": "text/html; charset=utf-8", ...seguro } });
  }
  const senha = (req.headers.get("Authorization") ?? "").replace(/^Bearer /, "");
  if (!env.ADMIN_SENHA || !(await mesmaSenha(senha, env.ADMIN_SENHA))) return json({ erro: "senha incorreta" }, 401, seguro);

  if (caminho === "/admin/api/convites" && req.method === "GET") {
    const convites = (await listarConvites(env.DISPOSITIVOS)).map(({ tokenHash: _t, lembrete: _l, ...c }) => c);
    return json({ convites }, 200, seguro);
  }
  if (caminho === "/admin/api/convites" && req.method === "POST") {
    const corpo = (await req.json().catch(() => ({}))) as { nome?: unknown };
    const c = await criarConvite(env.DISPOSITIVOS, typeof corpo.nome === "string" ? corpo.nome : "");
    return json({ convite: { codigo: c.codigo, nome: c.nome } }, 200, seguro);
  }
  if (caminho === "/admin/api/avisos" && req.method === "GET") {
    return json({ aparelhos: (await chavesDeAparelhos(env)).length }, 200, seguro);
  }
  if (caminho === "/admin/api/avisos" && req.method === "POST") {
    const corpo = (await req.json().catch(() => ({}))) as { corpo?: unknown };
    return json({ enviados: await enviarAviso(env, corpo.corpo) }, 200, seguro);
  }
  if (caminho === "/admin/api/novidades" && req.method === "GET") {
    // Novidades da versão publicada do app (novidades.json no site) e a versão já liberada.
    let publicada: unknown = null;
    try {
      const r = await fetch(new URL("novidades.json", env.ASSUNTO).href, { cf: { cacheTtl: 0 } } as RequestInit);
      if (r.ok) publicada = ((await r.json()) as unknown[])[0] ?? null;
    } catch {
      /* site fora do ar: a página mostra o aviso */
    }
    return json({ publicada, liberada: await env.DISPOSITIVOS.get(CHAVE_LIBERADA), aparelhos: (await chavesDeAparelhos(env)).length }, 200, seguro);
  }
  if (caminho === "/admin/api/novidades/liberar" && req.method === "POST") {
    const corpo = (await req.json().catch(() => ({}))) as { versao?: unknown; notificar?: unknown; corpo?: unknown };
    if (!versaoNovidadesValida(corpo.versao)) return json({ erro: "versão inválida" }, 400, seguro);
    await env.DISPOSITIVOS.put(CHAVE_LIBERADA, corpo.versao);
    const enviados = corpo.notificar === true ? await enviarAviso(env, corpo.corpo) : null;
    return json({ ok: true, enviados }, 200, seguro);
  }
  const m = /^\/admin\/api\/convites\/([A-Z0-9]+)\/(bloquear|desbloquear|liberar|excluir)$/.exec(caminho);
  if (m && req.method === "POST") {
    const c = await aplicarAcao(env.DISPOSITIVOS, m[1]!, m[2] as AcaoAdmin, PREFIXO);
    return c ? json({ ok: true }, 200, seguro) : json({ erro: "convite não encontrado" }, 404, seguro);
  }
  return json({ erro: "não encontrado" }, 404, seguro);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const caminho = new URL(req.url).pathname;
    if (caminho === "/admin" || caminho.startsWith("/admin/")) return admin(req, env, caminho);

    const h = cors(req, env);
    if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: h });
    if (!h["Access-Control-Allow-Origin"]) return json({ erro: "origem não permitida" }, 403, {});

    // ---------- convites ----------
    if (caminho === "/convites/usar" && req.method === "POST") {
      const corpo = (await req.json().catch(() => ({}))) as { codigo?: unknown; aparelho?: unknown };
      if (typeof corpo.aparelho !== "string" || !ID_VALIDO.test(corpo.aparelho)) return json({ erro: "dados inválidos" }, 400, h);
      const r = await usarConvite(env.DISPOSITIVOS, normalizarCodigo(corpo.codigo), corpo.aparelho);
      return json(r, r.situacao === "ok" ? 200 : 403, h);
    }
    if (caminho === "/convites/verificar" && req.method === "POST") {
      const corpo = (await req.json().catch(() => ({}))) as CredencialConvite;
      return json({ situacao: await conviteValido(env, corpo) }, 200, h);
    }

    // ---------- transcrição do áudio (Contas instantâneas); nada é guardado ----------
    if (caminho === "/transcrever" && req.method === "POST") {
      const credencial = {
        codigo: req.headers.get("X-Convite") ?? undefined,
        aparelho: req.headers.get("X-Aparelho") ?? undefined,
        token: (req.headers.get("Authorization") ?? "").replace(/^Bearer /, ""),
      };
      if ((await conviteValido(env, credencial)) !== "ok") return json({ erro: "convite inválido" }, 403, h);
      const audio = new Uint8Array(await req.arrayBuffer());
      const v = validarAudio(req.headers.get("Content-Type"), audio.length);
      if (!v.ok) return json({ erro: v.erro }, v.status, h);
      const chave = chaveDoContador(credencial.aparelho!);
      const usados = Number((await env.DISPOSITIVOS.get(chave)) ?? 0);
      if (usados >= LIMITE_DIARIO) return json({ erro: "limite diário de áudios atingido" }, 429, h);
      await env.DISPOSITIVOS.put(chave, String(usados + 1), { expirationTtl: 2 * 86_400 });
      try {
        const r = await env.AI.run(MODELO, { audio: base64(audio), language: "pt", initial_prompt: DICA, vad_filter: true });
        return json({ texto: textoDaTranscricao(r) }, 200, { ...h, "Cache-Control": "no-store" });
      } catch {
        return json({ erro: "falha na transcrição" }, 502, h);
      }
    }

    // ---------- novidades liberadas (lido pelo app ao abrir) ----------
    if (caminho === "/novidades/liberada" && req.method === "GET") {
      return json({ versao: await env.DISPOSITIVOS.get(CHAVE_LIBERADA) }, 200, { ...h, "Cache-Control": "no-store" });
    }

    // ---------- aviso de atualização (lido pelo service worker ao receber um push) ----------
    if (caminho === "/avisos/atual" && req.method === "GET") {
      const bruto = await env.DISPOSITIVOS.get(CHAVE_AVISO);
      const aviso = avisoAtivo(bruto ? (JSON.parse(bruto) as Aviso) : null);
      return json({ aviso: aviso ? { versao: aviso.versao, corpo: aviso.corpo } : null }, 200, { ...h, "Cache-Control": "no-store" });
    }

    // ---------- lembretes ----------
    const m = /^\/dispositivos\/([^/]+)(\/teste)?$/.exec(caminho);
    if (!m || !ID_VALIDO.test(m[1]!)) return json({ erro: "não encontrado" }, 404, h);
    const id = m[1]!;
    const a = await autenticar(req, env, id);
    if (!a) return json({ erro: "não autorizado" }, 403, h);

    if (req.method === "PUT" && !m[2]) {
      const corpo = (await req.json().catch(() => null)) as { assinatura?: unknown; horarios?: unknown; convite?: CredencialConvite } | null;
      const assinatura = validarAssinatura(corpo?.assinatura);
      const horarios = validarHorarios(corpo?.horarios);
      if (!assinatura || !horarios) return json({ erro: "dados inválidos" }, 400, h);
      // Só agenda para aparelho com convite válido; sem convite ou bloqueado, apaga o que houver.
      if ((await conviteValido(env, corpo?.convite)) !== "ok") {
        await env.DISPOSITIVOS.delete(PREFIXO + id);
        return json({ erro: "convite inválido ou bloqueado" }, 403, h);
      }
      const convite = normalizarCodigo(corpo!.convite!.codigo);
      await vincularLembrete(env.DISPOSITIVOS, convite, id);
      const d: Dispositivo = { hash: a.hash, assinatura, horarios, convite };
      await env.DISPOSITIVOS.put(PREFIXO + id, JSON.stringify(d));
      return json({ ok: true, agendados: horarios.length }, 200, h);
    }
    if (req.method === "DELETE" && !m[2]) {
      await env.DISPOSITIVOS.delete(PREFIXO + id);
      return json({ ok: true }, 200, h);
    }
    if (req.method === "POST" && m[2]) {
      if (!a.atual) return json({ erro: "aparelho não cadastrado" }, 404, h);
      const valido = await enviarPush(a.atual, env);
      if (!valido) await env.DISPOSITIVOS.delete(PREFIXO + id);
      return json({ ok: valido }, valido ? 200 : 410, h);
    }
    return json({ erro: "método não permitido" }, 405, h);
  },

  /** A cada 5 minutos: envia os avisos cuja hora chegou. */
  async scheduled(_evento: unknown, env: Env): Promise<void> {
    const agora = Date.now();
    let cursor: string | undefined;
    do {
      const pagina = await env.DISPOSITIVOS.list({ prefix: PREFIXO, cursor });
      for (const { name } of pagina.keys) {
        const bruto = await env.DISPOSITIVOS.get(name);
        if (!bruto) continue;
        const d = JSON.parse(bruto) as Dispositivo;
        const { enviar, restantes } = separarVencidos(d.horarios, agora);
        if (restantes.length === d.horarios.length) continue;
        if (enviar && !(await enviarPush(d, env))) {
          await env.DISPOSITIVOS.delete(name);
          continue;
        }
        await env.DISPOSITIVOS.put(name, JSON.stringify({ ...d, horarios: restantes }));
      }
      cursor = pagina.list_complete ? undefined : pagina.cursor;
    } while (cursor);
  },
};
