import { Marca } from "../ui/componentes";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { gerarLembretes } from "../core/lembretes";
import { registrarSituacao, sincronizarLembretes } from "./notificacoes";
import { BoasVindas } from "../ui/telas/BoasVindas";
import { Contas } from "../ui/telas/Contas";
import { Dashboard } from "../ui/telas/Dashboard";
import { Instantaneas } from "../ui/telas/Instantaneas";
import { Investimentos } from "../ui/telas/Investimentos";
import { Lancamentos } from "../ui/telas/Lancamentos";
import { PagasRecebidas } from "../ui/telas/PagasRecebidas";
import { PossoComprar } from "../ui/telas/PossoComprar";
import { Orcamento } from "../ui/telas/Orcamento";
import { Parametros } from "../ui/telas/Parametros";
import { diasSemBackup, precisaAvisarBackup } from "../core/backup";
import { ProvedorApp, useApp } from "./estado";
import { exportarJson } from "./transferencia";

type Aba = "dashboard" | "pagar" | "receber" | "instantaneas" | "possocomprar" | "orcamento" | "pagas" | "lancamentos" | "investimentos" | "parametros";

const s = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round", strokeLinejoin: "round" } as const;
const ICONES: Record<Aba, ReactNode> = {
  dashboard: <svg viewBox="0 0 24 24" {...s}><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></svg>,
  pagar: <svg viewBox="0 0 24 24" {...s}><path d="M12 4v14M6 12l6 6 6-6" /></svg>,
  receber: <svg viewBox="0 0 24 24" {...s}><path d="M12 20V6M6 12l6-6 6 6" /></svg>,
  instantaneas: <svg viewBox="0 0 24 24" {...s}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>,
  possocomprar: <svg viewBox="0 0 24 24" {...s}><path d="M3 4h2l2.4 11h10.2L20 8H6.2" /><circle cx="9" cy="19" r="1.5" /><circle cx="17" cy="19" r="1.5" /></svg>,
  orcamento: <svg viewBox="0 0 24 24" {...s}><circle cx="12" cy="12" r="9" /><path d="M12 3v9l6.4 6.4" /></svg>,
  pagas: <svg viewBox="0 0 24 24" {...s}><path d="M4 12l5 5L20 6" /></svg>,
  lancamentos: <svg viewBox="0 0 24 24" {...s}><path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01" /></svg>,
  investimentos: <svg viewBox="0 0 24 24" {...s}><path d="M3 17l6-6 4 4 8-8M15 7h6v6" /></svg>,
  parametros: <svg viewBox="0 0 24 24" {...s}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M4.9 19.1L7 17M17 7l2.1-2.1" /></svg>,
};

const ABAS: { id: Aba; rotulo: string; curto: string }[] = [
  { id: "dashboard", rotulo: "Dashboard", curto: "Dashboard" },
  { id: "pagar", rotulo: "Pagar", curto: "Pagar" },
  { id: "receber", rotulo: "Receber", curto: "Receber" },
  { id: "instantaneas", rotulo: "Contas instantâneas", curto: "Instantâneas" },
  { id: "possocomprar", rotulo: "Posso comprar?", curto: "Posso comprar?" },
  { id: "orcamento", rotulo: "Orçamento", curto: "Orçamento" },
  { id: "pagas", rotulo: "Pagas/Recebidas", curto: "Pagas/Rec." },
  { id: "lancamentos", rotulo: "Lançamentos", curto: "Lançam." },
  { id: "investimentos", rotulo: "Investimentos", curto: "Investim." },
  { id: "parametros", rotulo: "Parâmetros", curto: "Parâm." },
];

/** Mantém os lembretes de vencimento em dia sempre que as contas mudam (baixa, edição, recorrência). */
function SincronizarLembretes() {
  const { contas, ui } = useApp();
  const cfg = ui.notificacoes;
  const enviado = useRef("");
  useEffect(() => {
    if (!cfg) return;
    const lembretes = gerarLembretes(contas.pagar, contas.receber, new Date());
    const chave = cfg.id + JSON.stringify(lembretes);
    if (chave === enviado.current) return;
    const t = setTimeout(() => {
      sincronizarLembretes(cfg, lembretes)
        .then(() => {
          enviado.current = chave;
          registrarSituacao({ ultima: new Date(), agendados: lembretes.reduce((n, l) => n + l.horarios.length, 0), erro: null });
        })
        .catch((e: Error) => registrarSituacao({ ultima: null, agendados: 0, erro: e.message }));
    }, 1500);
    return () => clearTimeout(t);
  }, [contas, cfg]);
  return null;
}

/** Aviso quando passa de 30 dias sem "Exportar JSON". */
function AvisoBackup() {
  const { estado, ui, alterarUi } = useApp();
  const [erro, setErro] = useState<string | null>(null);
  if (!precisaAvisarBackup(ui.ultimoBackup, ui.inicio)) return null;
  const dias = diasSemBackup(ui.ultimoBackup, ui.inicio)!;
  async function exportar() {
    try {
      await exportarJson(estado, ui.dataAnalise);
      alterarUi((u) => ({ ...u, ultimoBackup: new Date().toISOString() }));
    } catch (e) {
      if ((e as Error).name !== "AbortError") setErro((e as Error).message);
    }
  }
  return (
    <div className="faixa-backup" role="alert">
      <span>
        {ui.ultimoBackup ? `Faz ${dias} dias que você não exporta um backup.` : `Você ainda não exportou nenhum backup (${dias} dias).`}
        {erro ? ` ${erro}` : ""}
      </span>
      <button className="botao" onClick={exportar}>Exportar JSON</button>
    </div>
  );
}

function Telas() {
  const [aba, setAba] = useState<Aba>(() => (sessionStorage.getItem("aba") as Aba | null) ?? "dashboard");
  useEffect(() => {
    sessionStorage.setItem("aba", aba);
    window.scrollTo(0, 0);
  }, [aba]);

  return (
    <div className="app">
      <AvisoBackup />
      <Marca />
      <SincronizarLembretes />
      {aba === "dashboard" && <Dashboard />}
      {aba === "pagar" && <Contas key="pagar" tipo="Pagar" />}
      {aba === "receber" && <Contas key="receber" tipo="Receber" />}
      {aba === "instantaneas" && <Instantaneas />}
      {aba === "possocomprar" && <PossoComprar />}
      {aba === "orcamento" && <Orcamento />}
      {aba === "pagas" && <PagasRecebidas />}
      {aba === "lancamentos" && <Lancamentos />}
      {aba === "investimentos" && <Investimentos />}
      {aba === "parametros" && <Parametros />}
      <nav className="nav">
        {ABAS.map((a) => (
          <button key={a.id} className={aba === a.id ? "ativa" : ""} onClick={() => setAba(a.id)} aria-label={a.rotulo}>
            {ICONES[a.id]}
            <span>{a.curto}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}

export function App() {
  return (
    <ProvedorApp vazio={(iniciar) => <BoasVindas iniciar={iniciar} />}>
      <Telas />
    </ProvedorApp>
  );
}
