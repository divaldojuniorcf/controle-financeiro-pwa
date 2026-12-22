import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { contasDoEstado, hojeDoEstado, type Contas } from "../core/calculo";
import { ultimoCDI, usarSerieCDI } from "../core/cdi";
import { serialParaIso } from "../core/datas";
import { carregarSerieCDI } from "./cdi";
import { hojeDoAparelho } from "../core/datas";
import type { Estado } from "../core/tipos";
import { deveOferecerBiometria, naoPerguntarDepois, type RespostaOferta } from "../core/biometria";
import { deveOferecerNotificacoes } from "../core/ofertaNotificacoes";
import { ativarNotificacoes, motivoSemSuporte } from "./notificacoes";
import { biometriaDisponivel, criarPasskey, obterSegredo } from "../storage/biometria";
import {
  abrirComBiometria, abrirComCodigoRecuperacao, abrirComPin, abrirEmbrulhoDeSenha, embrulhar, embrulharComSenha,
  gerarCodigoRecuperacao, kekDaBiometria, novaChaveDosDados, prepararChaves,
  type Chaves, type CifradoQualquer, type CifradoV2,
} from "../storage/cripto";
import {
  apagarTudo, completarUi, lerConviteLocal, lerNovidadeVista, lerSituacao, pedirArmazenamentoPersistente, salvarCifrado,
  salvarConfigServiceWorker, salvarConviteLocal, salvarNovidadeVista, UI_PADRAO,
  type ConviteLocal, type EstadoUi, type Gravado,
} from "../storage/db";
import { AcessoBloqueado, SemConexao, TelaConvite, TelaInstalar } from "../ui/telas/Convite";
import { TelaNovidades } from "../ui/telas/Novidades";
import { CodigoRecuperacao, CriarPin, Desbloquear, OfertaBiometria, OfertaNotificacoes, Recuperar } from "../ui/telas/Pin";
import { confirmarConvite, dentroDoPrazoOffline, INTERVALO_CONFIRMACAO_MS } from "./convite";
import { versaoLiberada } from "./liberacao";
import { novidadesNaoVistas, VERSAO_NOVIDADES, type Novidade } from "./novidades";
import { ehIOS, emModoApp } from "./plataforma";

interface ContextoApp {
  estado: Estado;
  ui: EstadoUi;
  contas: Contas;
  alterarEstado: (f: (e: Estado) => Estado) => void;
  alterarUi: (f: (u: EstadoUi) => EstadoUi) => void;
  substituirTudo: (estado: Estado, ui?: Partial<EstadoUi>) => void;
  bloquear: () => void;
  /** Lança PinIncorreto se o PIN atual estiver errado. */
  trocarPin: (atual: string, novo: string) => Promise<void>;
  /** Confere o PIN, gera um código de recuperação novo (o antigo deixa de valer) e o devolve. */
  novoCodigoRecuperacao: (pin: string) => Promise<string>;
  /** Lança PinIncorreto se o PIN estiver errado (usado antes de ações que não têm volta). */
  conferirPin: (pin: string) => Promise<void>;
  /** Último CDI diário conhecido (Banco Central), para os investimentos em % do CDI; null se ainda não carregou. */
  cdi: { data: string; taxaDiaria: number } | null;
  temBiometria: boolean;
  ativarBiometria: () => Promise<void>;
  desativarBiometria: () => void;
}

const Ctx = createContext<ContextoApp | null>(null);

export function useApp(): ContextoApp {
  const c = useContext(Ctx);
  if (!c) throw new Error("useApp fora do ProvedorApp");
  return c;
}

export const novoId = () =>
  typeof crypto.randomUUID === "function" ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Bloqueia de novo se o app ficar em segundo plano por mais que isto. */
const BLOQUEIO_MS = 60_000;

/** Chave dos dados (em memória enquanto o app está aberto) e os embrulhos gravados com os dados. */
interface Cofre { bruta: Uint8Array; chaves: Chaves }
type Pronto = { tipo: "pronto"; estado: Estado; ui: EstadoUi; cofre: Cofre };
type Situacao =
  | { tipo: "carregando" }
  | { tipo: "vazio" }
  | { tipo: "criar-pin"; pendente: Gravado; migracao: boolean }
  | { tipo: "bloqueado"; cifrado: CifradoQualquer }
  | { tipo: "recuperar"; cifrado: CifradoV2 }
  | { tipo: "codigo-recuperacao"; codigo: string; motivo: "novo" | "migracao"; depois: Pronto }
  | { tipo: "oferta-biometria"; depois: Pronto }
  | { tipo: "oferta-notificacoes"; depois: Pronto }
  | { tipo: "convite" }
  | { tipo: "acesso-bloqueado"; cifrado: CifradoQualquer | null }
  | { tipo: "sem-conexao" }
  | { tipo: "novidades"; lista: Novidade[]; depois: Situacao }
  | Pronto
  | { tipo: "erro"; msg: string };

/** Situação dos dados ao abrir: PIN, migração ou nenhum dado ainda. */
async function situacaoDosDados(): Promise<Situacao> {
  const g = await lerSituacao();
  if (g.tipo === "cifrado") return { tipo: "bloqueado", cifrado: g.cifrado };
  if (g.tipo === "sem-cifra") return { tipo: "criar-pin", pendente: g.gravado, migracao: true };
  return { tipo: "vazio" };
}

/**
 * Depois do convite: mostra as novidades liberadas pelo dono e ainda não vistas (antes do PIN) e segue para os dados.
 * Aparelho sem dados é instalação nova: nada a mostrar, tudo conta como visto.
 */
async function aposAcesso(): Promise<Situacao> {
  const depois = await situacaoDosDados();
  if (depois.tipo === "vazio") {
    await salvarNovidadeVista(VERSAO_NOVIDADES);
    return depois;
  }
  const lista = novidadesNaoVistas(await lerNovidadeVista(), await versaoLiberada());
  return lista.length ? { tipo: "novidades", lista, depois } : depois;
}

/**
 * Confere o convite antes de tudo. Todo aparelho precisa de convite, inclusive os que já tinham
 * dados (a isenção antiga não vale mais: eles colam um convite uma vez e seguem para o PIN).
 * Sem internet, vale por 7 dias desde a última confirmação.
 */
async function verificarAcesso(): Promise<"livre" | Situacao> {
  const [g, c] = await Promise.all([lerSituacao(), lerConviteLocal()]);
  if (!c || c.isento) return { tipo: "convite" };
  const r = await confirmarConvite(c);
  if (r === "ok") {
    await salvarConviteLocal({ ...c, ultimaConfirmacao: Date.now() });
    return "livre";
  }
  if (r === "sem-conexao") return dentroDoPrazoOffline(c.ultimaConfirmacao) ? "livre" : { tipo: "sem-conexao" };
  return { tipo: "acesso-bloqueado", cifrado: g.tipo === "cifrado" ? g.cifrado : null };
}

/** Dados prontos para gravar, também enquanto a tela do código de recuperação está aberta. */
function prontoDe(s: Situacao): Pronto | null {
  if (s.tipo === "pronto") return s;
  if (s.tipo === "codigo-recuperacao" || s.tipo === "oferta-biometria" || s.tipo === "oferta-notificacoes") return s.depois;
  return null;
}

/** Depois de entrar com o PIN: oferece o Face ID / Touch ID ou segue direto para o app. */
async function entrarOuOferecer(p: Pronto): Promise<Situacao> {
  const oferecer = deveOferecerBiometria({
    aparelhoSuporta: await biometriaDisponivel(),
    ativada: !!p.cofre.chaves.biometria,
    naoPerguntar: p.ui.naoOferecerBiometria,
  });
  return oferecer ? { tipo: "oferta-biometria", depois: p } : oferecerNotificacoesOuEntrar(p);
}

/** Depois da oferta do Face ID: oferece ativar os lembretes (regra em src/core/ofertaNotificacoes.ts) ou entra. */
function oferecerNotificacoesOuEntrar(p: Pronto): Situacao {
  const suportado = motivoSemSuporte() === null;
  const oferecer = deveOferecerNotificacoes({
    suportado,
    ativas: !!p.ui.notificacoes,
    permissao: suportado ? Notification.permission : "denied",
    naoPerguntar: !!p.ui.naoOferecerNotificacoes,
  });
  return oferecer ? { tipo: "oferta-notificacoes", depois: p } : p;
}

export function ProvedorApp({ vazio, children }: { vazio: (iniciar: ContextoApp["substituirTudo"]) => ReactNode; children: ReactNode }) {
  const [s, setS] = useState<Situacao>({ tipo: "carregando" });
  // Fora do iPhone, quem quiser pode usar direto no navegador em vez de instalar.
  const [noNavegador, setNoNavegador] = useState(false);
  // Muda quando o dia vira ou o app volta ao primeiro plano, para recalcular "Hoje".
  const [dia, setDia] = useState(hojeDoAparelho());
  const fila = useRef(Promise.resolve());

  const bloquear = useCallback(() => {
    // Espera a última gravação e volta para a tela do PIN.
    fila.current = fila.current.then(async () => {
      const g = await lerSituacao();
      if (g.tipo === "cifrado")
        setS((x) => (x.tipo === "pronto" || x.tipo === "oferta-biometria" || x.tipo === "oferta-notificacoes" ? { tipo: "bloqueado", cifrado: g.cifrado } : x));
    });
  }, []);

  const ultimaVerificacao = useRef(0);
  const abrir = useCallback(async () => {
    try {
      const a = await verificarAcesso();
      ultimaVerificacao.current = Date.now();
      setS(a === "livre" ? await aposAcesso() : a);
    } catch (e) {
      setS({ tipo: "erro", msg: (e as Error).message });
    }
  }, []);

  useEffect(() => {
    void abrir();
    void salvarConfigServiceWorker(import.meta.env.VITE_URL_LEMBRETES ?? "");
    void pedirArmazenamentoPersistente();

    let escondidoEm: number | null = null;
    const ver = () => {
      if (document.visibilityState === "hidden") {
        escondidoEm = Date.now();
        return;
      }
      if (escondidoEm !== null && Date.now() - escondidoEm >= BLOQUEIO_MS) bloquear();
      escondidoEm = null;
      setDia(hojeDoAparelho());
      // App aberto há muito tempo: confere o convite de novo (é aqui que um bloqueio passa a valer).
      if (Date.now() - ultimaVerificacao.current >= INTERVALO_CONFIRMACAO_MS) {
        ultimaVerificacao.current = Date.now();
        void verificarAcesso().then((a) => {
          if (a !== "livre") setS(a);
        });
      }
    };
    document.addEventListener("visibilitychange", ver);
    const t = setInterval(() => setDia(hojeDoAparelho()), 60_000);
    return () => {
      document.removeEventListener("visibilitychange", ver);
      clearInterval(t);
    };
  }, [bloquear, abrir]);

  // Grava cifrado a cada alteração (em sequência, para não perder a última).
  const pronto = prontoDe(s);
  useEffect(() => {
    if (!pronto) return;
    const g = { estado: pronto.estado, ui: pronto.ui };
    const { bruta, chaves } = pronto.cofre;
    fila.current = fila.current.then(() => salvarCifrado(g, bruta, chaves)).catch((e) => console.error("Falha ao salvar", e));
  }, [pronto]);

  const alterarEstado = useCallback((f: (e: Estado) => Estado) => {
    setS((x) => (x.tipo === "pronto" ? { ...x, estado: f(x.estado) } : x));
  }, []);
  const alterarUi = useCallback((f: (u: EstadoUi) => EstadoUi) => {
    setS((x) => (x.tipo === "pronto" ? { ...x, ui: f(x.ui) } : x));
  }, []);
  const mudarChaves = useCallback((f: (c: Chaves) => Chaves) => {
    setS((x) => (x.tipo === "pronto" ? { ...x, cofre: { ...x.cofre, chaves: f(x.cofre.chaves) } } : x));
  }, []);
  const substituirTudo = useCallback((estado: Estado, ui?: Partial<EstadoUi>) => {
    setS((x) => {
      if (x.tipo === "pronto") return { ...x, estado, ui: { ...x.ui, ...ui } };
      // Primeira importação: falta criar o PIN.
      return { tipo: "criar-pin", pendente: { estado, ui: { ...UI_PADRAO, ...ui, inicio: new Date().toISOString() } }, migracao: false };
    });
  }, []);

  const cofreAtual = pronto?.cofre ?? null;

  const trocarPin = useCallback(async (atual: string, novo: string) => {
    if (!cofreAtual) throw new Error("App bloqueado.");
    await abrirEmbrulhoDeSenha(atual, cofreAtual.chaves.pin); // lança PinIncorreto
    const pin = await embrulharComSenha(novo, cofreAtual.bruta);
    mudarChaves((c) => ({ ...c, pin }));
  }, [cofreAtual, mudarChaves]);

  const novoCodigoRecuperacao = useCallback(async (pin: string) => {
    if (!cofreAtual) throw new Error("App bloqueado.");
    await abrirEmbrulhoDeSenha(pin, cofreAtual.chaves.pin); // lança PinIncorreto
    const codigo = gerarCodigoRecuperacao();
    const recuperacao = await embrulharComSenha(codigo, cofreAtual.bruta);
    mudarChaves((c) => ({ ...c, recuperacao }));
    return codigo;
  }, [cofreAtual, mudarChaves]);

  const conferirPin = useCallback(async (pin: string) => {
    if (!cofreAtual) throw new Error("App bloqueado.");
    await abrirEmbrulhoDeSenha(pin, cofreAtual.chaves.pin); // lança PinIncorreto
  }, [cofreAtual]);

  const ativarBiometria = useCallback(async () => {
    if (!cofreAtual) throw new Error("App bloqueado.");
    const { credencial, prfSalt, segredo } = await criarPasskey();
    const biometria = { ...(await embrulhar(await kekDaBiometria(segredo), cofreAtual.bruta)), credencial, prfSalt };
    mudarChaves((c) => ({ ...c, biometria }));
  }, [cofreAtual, mudarChaves]);

  const desativarBiometria = useCallback(() => {
    mudarChaves(({ biometria: _b, ...resto }) => resto);
    // Quem desativou escolheu não usar: a oferta depois do PIN não volta.
    alterarUi((u) => ({ ...u, naoOferecerBiometria: true }));
  }, [mudarChaves, alterarUi]);

  /** Botão "Ativar" da oferta depois do PIN (mesmo processo de Parâmetros). */
  async function ativarNaOferta() {
    if (s.tipo !== "oferta-biometria") return;
    const p = s.depois;
    const { credencial, prfSalt, segredo } = await criarPasskey();
    const biometria = { ...(await embrulhar(await kekDaBiometria(segredo), p.cofre.bruta)), credencial, prfSalt };
    setS(oferecerNotificacoesOuEntrar({ ...p, cofre: { ...p.cofre, chaves: { ...p.cofre.chaves, biometria } } }));
  }

  function responderOferta(r: RespostaOferta) {
    if (s.tipo !== "oferta-biometria") return;
    const p = s.depois;
    setS(oferecerNotificacoesOuEntrar({ ...p, ui: { ...p.ui, naoOferecerBiometria: naoPerguntarDepois(p.ui.naoOferecerBiometria, r) } }));
  }

  /** Botão "Ativar lembretes" da oferta ao abrir (mesmo processo de Parâmetros). */
  async function ativarNotificacoesNaOferta() {
    if (s.tipo !== "oferta-notificacoes") return;
    const p = s.depois;
    const notificacoes = await ativarNotificacoes();
    setS({ ...p, ui: { ...p.ui, notificacoes } });
  }

  function responderOfertaNotificacoes(r: RespostaOferta) {
    if (s.tipo !== "oferta-notificacoes") return;
    const p = s.depois;
    setS({ ...p, ui: { ...p.ui, naoOferecerNotificacoes: naoPerguntarDepois(!!p.ui.naoOferecerNotificacoes, r) } });
  }

  /** Novo formato de chaves com um código de recuperação novo: mostra o código antes de entrar. */
  async function entrarComCodigoNovo(g: Gravado, pin: string, motivo: "novo" | "migracao") {
    const bruta = novaChaveDosDados();
    const codigo = gerarCodigoRecuperacao();
    const chaves = await prepararChaves(pin, codigo, bruta);
    setS({ tipo: "codigo-recuperacao", codigo, motivo, depois: { tipo: "pronto", estado: g.estado, ui: g.ui, cofre: { bruta, chaves } } });
  }

  async function criarPin(pin: string) {
    if (s.tipo !== "criar-pin") return;
    const g = s.pendente;
    await entrarComCodigoNovo({ estado: g.estado, ui: { ...g.ui, inicio: g.ui.inicio ?? new Date().toISOString() } }, pin, "novo");
  }

  async function desbloquear(pin: string) {
    if (s.tipo !== "bloqueado") return;
    const { valor, bruta } = await abrirComPin<Gravado>(pin, s.cifrado); // lança PinIncorreto
    const g = completarUi(valor);
    // Formato antigo: migra para o novo (com código de recuperação) na primeira abertura.
    if (!bruta) return entrarComCodigoNovo(g, pin, "migracao");
    if (s.cifrado.versao === 2) setS(await entrarOuOferecer({ tipo: "pronto", ...g, cofre: { bruta, chaves: s.cifrado.chaves } }));
  }

  async function desbloquearComBiometria() {
    if (s.tipo !== "bloqueado" || s.cifrado.versao !== 2 || !s.cifrado.chaves.biometria) return;
    const { credencial, prfSalt } = s.cifrado.chaves.biometria;
    const { valor, bruta } = await abrirComBiometria<Gravado>(await obterSegredo(credencial, prfSalt), s.cifrado);
    setS({ tipo: "pronto", ...completarUi(valor), cofre: { bruta, chaves: s.cifrado.chaves } });
  }

  async function recuperar(codigo: string, novoPin: string) {
    if (s.tipo !== "recuperar") return;
    const { valor, bruta } = await abrirComCodigoRecuperacao<Gravado>(codigo, s.cifrado); // lança se o código estiver errado
    const pin = await embrulharComSenha(novoPin, bruta);
    setS(await entrarOuOferecer({ tipo: "pronto", ...completarUi(valor), cofre: { bruta, chaves: { ...s.cifrado.chaves, pin } } }));
  }

  function esqueciPin() {
    if (s.tipo === "bloqueado" && s.cifrado.versao === 2) setS({ tipo: "recuperar", cifrado: s.cifrado });
  }

  async function apagarDados() {
    await apagarTudo();
    setS({ tipo: "vazio" });
  }

  const estado = s.tipo === "pronto" ? s.estado : null;
  // Série do CDI (só se houver investimento em % do CDI): carrega a cópia do aparelho e atualiza pela internet.
  const [cdiVersao, setCdiVersao] = useState(0);
  const [cdi, setCdi] = useState<ContextoApp["cdi"]>(null);
  const hojeIso = estado ? serialParaIso(hojeDoEstado(estado)) : null;
  // Desde o aporte mais antigo em % do CDI; sem nenhum, só os últimos dias (para mostrar o CDI de hoje no formulário).
  const inicioCDI = estado && hojeIso
    ? estado.investimentos.filter((i) => i.pctCDI && i.dataAporte).map((i) => i.dataAporte!).sort()[0] ?? serialParaIso(hojeDoEstado(estado) - 15)
    : null;
  useEffect(() => {
    if (!inicioCDI || !hojeIso) return;
    let ativo = true;
    void carregarSerieCDI(inicioCDI, hojeIso).then((serie) => {
      if (!ativo || !serie) return;
      usarSerieCDI(serie);
      setCdi(ultimoCDI(serie));
      setCdiVersao((v) => v + 1);
    });
    return () => { ativo = false; };
  }, [inicioCDI, hojeIso]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const contas = useMemo(() => (estado ? contasDoEstado(estado) : null), [estado, dia, cdiVersao]);

  if (s.tipo === "carregando") return <div className="centro">Carregando…</div>;
  if (s.tipo === "erro") return <div className="centro erro">Não foi possível abrir os dados: {s.msg}</div>;
  if (s.tipo === "vazio") return <>{vazio(substituirTudo)}</>;
  if (s.tipo === "criar-pin") return <CriarPin migracao={s.migracao} aoCriar={criarPin} />;
  if (s.tipo === "codigo-recuperacao")
    return <CodigoRecuperacao codigo={s.codigo} motivo={s.motivo} aoContinuar={async () => setS(await entrarOuOferecer(s.depois))} />;
  if (s.tipo === "oferta-biometria") return <OfertaBiometria aoAtivar={ativarNaOferta} aoResponder={responderOferta} />;
  if (s.tipo === "oferta-notificacoes") return <OfertaNotificacoes aoAtivar={ativarNotificacoesNaOferta} aoResponder={responderOfertaNotificacoes} />;
  if (s.tipo === "bloqueado") {
    const v2 = s.cifrado.versao === 2;
    return (
      <Desbloquear
        aoDesbloquear={desbloquear}
        aoBiometria={s.cifrado.versao === 2 && s.cifrado.chaves.biometria ? desbloquearComBiometria : undefined}
        aoEsquecer={v2 ? esqueciPin : undefined}
        aoApagar={apagarDados}
      />
    );
  }
  if (s.tipo === "recuperar")
    return <Recuperar aoRecuperar={recuperar} aoVoltar={() => setS({ tipo: "bloqueado", cifrado: s.cifrado })} aoApagar={apagarDados} />;
  if (s.tipo === "convite" && !emModoApp() && !noNavegador)
    return <TelaInstalar aoContinuar={ehIOS() ? undefined : () => setNoNavegador(true)} />;
  if (s.tipo === "convite")
    return <TelaConvite aoUsar={async (c: ConviteLocal) => { await salvarConviteLocal(c); setS(await aposAcesso()); }} />;
  if (s.tipo === "acesso-bloqueado") return <AcessoBloqueado cifrado={s.cifrado} />;
  if (s.tipo === "novidades")
    return <TelaNovidades novidades={s.lista} aoFechar={async () => { await salvarNovidadeVista(s.lista[0]!.versao); setS(s.depois); }} />;
  if (s.tipo === "sem-conexao") return <SemConexao aoTentar={() => { setS({ tipo: "carregando" }); void abrir(); }} />;
  return (
    <Ctx.Provider
      value={{
        estado: s.estado, ui: s.ui, contas: contas!, alterarEstado, alterarUi, substituirTudo, bloquear,
        trocarPin, novoCodigoRecuperacao, conferirPin, cdi, temBiometria: !!s.cofre.chaves.biometria, ativarBiometria, desativarBiometria,
      }}
    >
      {children}
    </Ctx.Provider>
  );
}
