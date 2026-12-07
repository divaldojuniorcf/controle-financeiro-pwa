import { useEffect, useState, type FormEvent } from "react";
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

  async function biometria() {
    if (!aoBiometria) return;
    setOcupado(true);
    setErro(null);
    try {
      await aoBiometria();
    } catch (x) {
      setErro((x as Error).message);
      setOcupado(false);
    }
  }

  async function apagar() {
    if (!confirm(CONFIRMA_APAGAR[0]) || !confirm(CONFIRMA_APAGAR[1])) return;
    await aoApagar();
  }

  return (
    <main className="boas-vindas">
      <h1 className="titulo-tela grande">Controle Financeiro</h1>
      {aoBiometria && (
        <div className="botoes">
          <button className="botao primario" onClick={biometria} disabled={ocupado}>Entrar com Face ID / Touch ID</button>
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
