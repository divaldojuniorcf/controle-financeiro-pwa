import { useEffect, useRef, useState, type FormEvent } from "react";
import type { RespostaOferta } from "../../core/biometria";
import { HORA_LEMBRETE, HORA_LEMBRETE_HOJE } from "../../core/lembretes";
import { esperarAbertura } from "../Abertura";
import { criptografiaDisponivel, MSG_SEM_HTTPS, PIN_VALIDO, PinIncorreto } from "../../storage/cripto";

const MAX_TENTATIVAS = 5;
const ESPERA_S = 30;

function CampoPin({ rotulo, valor, onChange, autoFocus }: { rotulo: string; valor: string; onChange: (v: string) => void; autoFocus?: boolean }) {
  return (
    <label className="campo">
      <span>{rotulo}</span>
      <input
        className="pin"
        type="password"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        maxLength={8}
        autoFocus={autoFocus}
        value={valor}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))}
      />
    </label>
  );
}

const CONFIRMA_APAGAR = [
  "Sem o PIN e sem o código de recuperação não há como abrir os dados. Você pode APAGAR os dados deste app e começar de novo importando um backup (Exportar JSON). Continuar?",
  "Confirma apagar TODOS os dados deste app? Isso não pode ser desfeito.",
];

export function CriarPin({ migracao, aoCriar }: { migracao: boolean; aoCriar: (pin: string) => Promise<void> }) {
  const [pin, setPin] = useState("");
  const [conf, setConf] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (!PIN_VALIDO.test(pin)) return setErro("O PIN deve ter de 4 a 8 números.");
    if (pin !== conf) return setErro("Os dois PINs não são iguais.");
    setOcupado(true);
    try {
      await aoCriar(pin);
    } catch (x) {
      setErro((x as Error).message);
      setOcupado(false);
    }
  }

  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Crie um PIN</h1>
      <p className="ajuda">
        {migracao ? "Os dados deste aparelho passam a ser protegidos por PIN. " : ""}
        O PIN bloqueia o app e cifra os dados no aparelho. Em seguida, o app mostra um <b>código de recuperação</b> para você
        criar um PIN novo se esquecer este.
      </p>
      {!criptografiaDisponivel() && <p className="aviso">{MSG_SEM_HTTPS}</p>}
      <form onSubmit={enviar}>
        <CampoPin rotulo="PIN (4 a 8 números)" valor={pin} onChange={setPin} autoFocus />
        <CampoPin rotulo="Repita o PIN" valor={conf} onChange={setConf} />
        {erro && <p className="aviso">{erro}</p>}
        <div className="botoes">
          <button className="botao primario" type="submit" disabled={ocupado}>{ocupado ? "Protegendo…" : "Criar PIN"}</button>
        </div>
      </form>
    </main>
  );
}

export function Desbloquear({
  aoDesbloquear, aoBiometria, aoEsquecer, aoApagar,
}: {
  aoDesbloquear: (pin: string) => Promise<void>;
  /** Presente quando o Face ID/Touch ID está ativado. */
  aoBiometria?: () => Promise<void>;
  /** Presente quando há código de recuperação (formato novo). */
  aoEsquecer?: () => void;
  aoApagar: () => Promise<void>;
}) {
  const [pin, setPin] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [erros, setErros] = useState(0);
  const [espera, setEspera] = useState(0);

  useEffect(() => {
    if (espera <= 0) return;
    const t = setTimeout(() => setEspera((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [espera]);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (espera > 0 || pin === "") return;
    setOcupado(true);
    setErro(null);
    try {
      await aoDesbloquear(pin);
    } catch (x) {
      setPin("");
      setOcupado(false);
      if (!(x instanceof PinIncorreto)) return setErro((x as Error).message);
      const n = erros + 1;
      setErros(n);
      if (n % MAX_TENTATIVAS === 0) {
        setEspera(ESPERA_S);
        setErro(`PIN incorreto ${n} vezes. Aguarde ${ESPERA_S} segundos.`);
      } else setErro("PIN incorreto.");
    }
  }

  async function biometria(automatico = false) {
    if (!aoBiometria) return;
    setOcupado(true);
    setErro(null);
    try {
      await aoBiometria();
    } catch (x) {
      // Na tentativa automática, cancelar (ou o iPhone exigir um toque) não é erro: o botão continua ali.
      if (!automatico) setErro((x as Error).message);
      setOcupado(false);
    }
  }

  // Chama o Face ID sozinho uma vez, assim que a tela aparece (com o app visível).
  const tentouSozinho = useRef(false);
  useEffect(() => {
    if (!aoBiometria) return;
    const tentar = () => {
      if (tentouSozinho.current || document.visibilityState !== "visible") return;
      tentouSozinho.current = true;
      void biometria(true);
    };
    // Espera a animação de abertura sair da tela antes de chamar o Face ID.
    void esperarAbertura().then(tentar);
    document.addEventListener("visibilitychange", tentar);
    return () => document.removeEventListener("visibilitychange", tentar);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function apagar() {
    if (!confirm(CONFIRMA_APAGAR[0]) || !confirm(CONFIRMA_APAGAR[1])) return;
    await aoApagar();
  }

  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Vérano Finance</h1>
      {aoBiometria && (
        <div className="botoes">
          <button className="botao primario" onClick={() => void biometria()} disabled={ocupado}>Entrar com Face ID / Touch ID</button>
        </div>
      )}
      <p className="ajuda">{aoBiometria ? "Ou digite o PIN:" : "Digite o PIN para abrir."}</p>
      <form onSubmit={enviar}>
        <CampoPin rotulo="PIN" valor={pin} onChange={setPin} autoFocus={!aoBiometria} />
        {erro && <p className="aviso">{erro}{espera > 0 ? ` (${espera}s)` : ""}</p>}
        <div className="botoes">
          <button className={`botao${aoBiometria ? "" : " primario"}`} type="submit" disabled={ocupado || espera > 0 || pin === ""}>
            {ocupado ? "Abrindo…" : "Entrar com PIN"}
          </button>
        </div>
      </form>
      <div className="botoes" style={{ marginTop: 32 }}>
        {aoEsquecer ? (
          <button className="botao" onClick={aoEsquecer}>Esqueci o PIN</button>
        ) : (
          <button className="botao perigo" onClick={apagar}>Esqueci o PIN</button>
        )}
      </div>
    </main>
  );
}

/** Depois de entrar com o PIN: oferece ativar o Face ID / Touch ID (regra em src/core/biometria.ts). */
export function OfertaBiometria({
  aoAtivar, aoResponder,
}: { aoAtivar: () => Promise<void>; aoResponder: (r: Exclude<RespostaOferta, "ativou">) => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function ativar() {
    setOcupado(true);
    setErro(null);
    try {
      await aoAtivar();
    } catch (x) {
      setErro((x as Error).message);
      setOcupado(false);
    }
  }

  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Entrar com Face ID?</h1>
      <p className="ajuda">
        Nas próximas vezes, o app pode abrir com <b>Face ID</b> ou <b>Touch ID</b>, sem digitar o PIN. O PIN continua
        valendo. O iPhone vai pedir para salvar uma chave-senha do app: confirme.
      </p>
      {erro && <p className="aviso">{erro}</p>}
      <div className="botoes">
        <button className="botao primario" onClick={() => void ativar()} disabled={ocupado}>
          {ocupado ? "Ativando…" : "Ativar Face ID / Touch ID"}
        </button>
        <button className="botao" onClick={() => aoResponder("agora-nao")} disabled={ocupado}>Agora não</button>
      </div>
      <div className="botoes" style={{ marginTop: 32 }}>
        <button className="botao" onClick={() => aoResponder("nao-perguntar")} disabled={ocupado}>Não perguntar mais</button>
      </div>
      <p className="sec">Dá para ativar ou desativar depois em Parâmetros → Segurança.</p>
    </main>
  );
}

/** Ao abrir o app: oferece ativar os lembretes de vencimento (regra em src/core/ofertaNotificacoes.ts). */
export function OfertaNotificacoes({
  aoAtivar, aoResponder,
}: { aoAtivar: () => Promise<void>; aoResponder: (r: Exclude<RespostaOferta, "ativou">) => void }) {
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function ativar() {
    setOcupado(true);
    setErro(null);
    try {
      await aoAtivar();
    } catch (x) {
      setErro((x as Error).message);
      setOcupado(false);
    }
  }

  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Ativar os lembretes?</h1>
      <p className="ajuda">
        O app avisa as contas a pagar e a receber <b>na véspera, às {HORA_LEMBRETE}h</b>, e <b>no dia do vencimento, às {HORA_LEMBRETE_HOJE}h</b>, mesmo
        fechado. A notificação mostra só os nomes das contas, sem valores. O iPhone vai pedir para permitir notificações: toque em <b>Permitir</b>.
      </p>
      {erro && <p className="aviso">{erro}</p>}
      <div className="botoes">
        <button className="botao primario" onClick={() => void ativar()} disabled={ocupado}>
          {ocupado ? "Ativando…" : "Ativar lembretes"}
        </button>
        <button className="botao" onClick={() => aoResponder("agora-nao")} disabled={ocupado}>{erro ? "Continuar" : "Agora não"}</button>
      </div>
      <div className="botoes" style={{ marginTop: 32 }}>
        <button className="botao" onClick={() => aoResponder("nao-perguntar")} disabled={ocupado}>Não perguntar mais</button>
      </div>
      <p className="sec">Dá para ativar ou desativar depois em Parâmetros → Lembretes de vencimento.</p>
    </main>
  );
}

/** Mostra o código de recuperação para a pessoa guardar (ao criar o PIN ou na migração). */
export function CodigoRecuperacao({ codigo, motivo, aoContinuar }: { codigo: string; motivo: "novo" | "migracao"; aoContinuar: () => void }) {
  const [guardou, setGuardou] = useState(false);
  const [copiado, setCopiado] = useState(false);

  async function copiar() {
    try {
      await navigator.clipboard.writeText(codigo);
      setCopiado(true);
    } catch {
      /* o código continua visível para anotar */
    }
  }

  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Código de recuperação</h1>
      <p className="ajuda">
        {motivo === "migracao" ? "Novidade: agora dá para recuperar o PIN. " : ""}
        Se esquecer o PIN, este código permite criar um PIN novo sem perder os dados. Guarde num lugar seguro, fora deste app:
        no app <b>Senhas</b> ou nas <b>Notas</b> do iPhone, ou anotado em papel.
      </p>
      <div className="card" style={{ margin: "12px 0" }}>
        <div className="rotulo">Seu código</div>
        <div className="valor" style={{ fontFamily: "ui-monospace, Menlo, monospace", letterSpacing: ".06em", fontSize: "13pt" }}>{codigo}</div>
        <div className="botoes">
          <button className="botao" onClick={copiar}>{copiado ? "Copiado ✔" : "Copiar código"}</button>
        </div>
      </div>
      <p className="aviso">Ele só aparece agora. Se perder, gere outro em Parâmetros → Segurança (com o PIN).</p>
      <label className="campo" style={{ display: "flex", gap: 8, alignItems: "center" }}>
        <input type="checkbox" checked={guardou} onChange={(e) => setGuardou(e.target.checked)} style={{ width: 24, minHeight: 24 }} />
        <span>Guardei o código em um lugar seguro</span>
      </label>
      <div className="botoes">
        <button className="botao primario" disabled={!guardou} onClick={aoContinuar}>Continuar</button>
      </div>
    </main>
  );
}

/** Esqueci o PIN: código de recuperação + PIN novo. */
export function Recuperar({
  aoRecuperar, aoVoltar, aoApagar,
}: { aoRecuperar: (codigo: string, pin: string) => Promise<void>; aoVoltar: () => void; aoApagar: () => Promise<void> }) {
  const [codigo, setCodigo] = useState("");
  const [pin, setPin] = useState("");
  const [conf, setConf] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function enviar(e: FormEvent) {
    e.preventDefault();
    if (codigo.replace(/[^A-Za-z0-9]/g, "").length !== 20) return setErro("O código de recuperação tem 20 letras e números.");
    if (!PIN_VALIDO.test(pin)) return setErro("O novo PIN deve ter de 4 a 8 números.");
    if (pin !== conf) return setErro("Os dois PINs não são iguais.");
    setOcupado(true);
    setErro(null);
    try {
      await aoRecuperar(codigo, pin);
    } catch (x) {
      setErro((x as Error).message);
      setOcupado(false);
    }
  }

  async function colar() {
    try {
      setCodigo((await navigator.clipboard.readText()).trim().toUpperCase());
    } catch {
      setErro("Não foi possível colar. Toque e segure no campo e escolha Colar.");
    }
  }

  async function apagar() {
    if (!confirm(CONFIRMA_APAGAR[0]) || !confirm(CONFIRMA_APAGAR[1])) return;
    await aoApagar();
  }

  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Recuperar o PIN</h1>
      <p className="ajuda">Digite o código de recuperação (o que apareceu ao criar o PIN) e escolha um PIN novo. Seus dados continuam como estão.</p>
      <form onSubmit={enviar}>
        <label className="campo">
          <span>Código de recuperação</span>
          <input value={codigo} onChange={(e) => setCodigo(e.target.value.toUpperCase())} placeholder="ABCD-EFGH-JKLM-NPQR-STUV"
            autoComplete="off" autoCapitalize="characters" autoCorrect="off" spellCheck={false}
            style={{ fontFamily: "ui-monospace, Menlo, monospace" }} />
        </label>
        <div className="botoes"><button type="button" className="botao" onClick={colar}>Colar</button></div>
        <CampoPin rotulo="Novo PIN (4 a 8 números)" valor={pin} onChange={setPin} />
        <CampoPin rotulo="Repita o novo PIN" valor={conf} onChange={setConf} />
        {erro && <p className="aviso">{erro}</p>}
        <div className="botoes">
          <button className="botao primario" type="submit" disabled={ocupado}>{ocupado ? "Conferindo…" : "Criar PIN novo"}</button>
          <button className="botao" type="button" onClick={aoVoltar}>Voltar</button>
        </div>
      </form>
      <div className="botoes" style={{ marginTop: 32 }}>
        <button className="botao perigo" onClick={apagar}>Não tenho o código: apagar os dados</button>
      </div>
    </main>
  );
}
