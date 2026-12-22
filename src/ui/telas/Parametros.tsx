import { useState } from "react";
import { useApp } from "../../app/estado";
import { aplicarCsv, exportarCsv, exportarJson, lerJson, resumoDaImportacao } from "../../app/transferencia";
import { formatarData, hojeDoAparelho } from "../../core/datas";
import { limitePossoComprar } from "../../core/possoComprar";
import { TIPOS_INVESTIMENTO_PADRAO } from "../../core/investimentos";
import type { Parametros as P } from "../../core/tipos";
import { escolherArquivo } from "../../storage/arquivos";
import { PIN_VALIDO, PinIncorreto } from "../../storage/cripto";
import { limparDados, resumoDaLimpeza } from "../../core/limpeza";
import {
  ativarNotificacoes, desativarNotificacoes, motivoSemSuporte, registrarSituacao, testarNotificacao, useSituacaoLembretes,
} from "../../app/notificacoes";
import { DIAS_LEMBRETES, HORA_LEMBRETE, HORA_LEMBRETE_HOJE } from "../../core/lembretes";
import { CampoData, CampoNumero, Faixa, Tela } from "../componentes";

/** Nomes que a planilha usa nas regras e não podem mudar. */
const FIXAS = new Set(["Investimentos", "Rendimentos de investimentos"]);

function ListaCategorias({ titulo, itens, onChange }: { titulo: string; itens: string[]; onChange: (l: string[]) => void }) {
  const [nova, setNova] = useState("");
  return (
    <>
      <Faixa cor="tabela">{titulo}</Faixa>
      <div className="lista">
        {itens.map((c, k) => (
          <div key={k} className="item" style={{ gridTemplateColumns: "24px 1fr auto", alignItems: "center" }}>
            <span className="sec">{k + 1}</span>
            {FIXAS.has(c) ? (
              <span className="editavel">{c} <span className="etiqueta">fixa</span></span>
            ) : (
              <input
                className="editavel"
                style={{ border: 0, background: "transparent", fontSize: 16, minHeight: 32, width: "100%" }}
                value={c}
                onChange={(e) => onChange(itens.map((x, i) => (i === k ? e.target.value : x)))}
              />
            )}
            {!FIXAS.has(c) && (
              <button className="botao perigo" style={{ minHeight: 32, padding: "2px 10px" }}
                onClick={() => confirm(`Remover a categoria "${c}"?`) && onChange(itens.filter((_, i) => i !== k))}>
                Remover
              </button>
            )}
          </div>
        ))}
      </div>
      <div className="botoes">
        <input className="campo" style={{ flex: "2 1 160px", minHeight: 44, padding: "8px 10px", border: "1px solid #c9cdd0", borderRadius: 8, fontSize: 16, color: "var(--editavel)" }}
          placeholder="Nova categoria" value={nova} onChange={(e) => setNova(e.target.value)} />
        <button className="botao" disabled={nova.trim() === "" || itens.includes(nova.trim())}
          onClick={() => { onChange([...itens, nova.trim()]); setNova(""); }}>
          Adicionar
        </button>
      </div>
    </>
  );
}

function Lembretes() {
  const { ui, alterarUi } = useApp();
  const situacao = useSituacaoLembretes();
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const cfg = ui.notificacoes;
  const semSuporte = motivoSemSuporte();

  async function rodar(f: () => Promise<void>) {
    setOcupado(true);
    setMsg(null);
    try {
      await f();
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Faixa cor="tabela">Lembretes de vencimento</Faixa>
      <p className="ajuda">
        Às {HORA_LEMBRETE}h da véspera ("vencem amanhã") e às {HORA_LEMBRETE_HOJE}h do próprio dia ("vencem hoje"), uma notificação com os nomes
        das contas a pagar e a receber (sem valores). Funciona com o app fechado. O servidor de lembretes recebe só os horários dos avisos; os nomes ficam no aparelho.
      </p>
      {!cfg && semSuporte && <p className="aviso">{semSuporte}</p>}
      {!cfg ? (
        <div className="botoes">
          <button className="botao primario" disabled={ocupado || !!semSuporte}
            onClick={() => rodar(async () => {
              const novo = await ativarNotificacoes();
              alterarUi((u) => ({ ...u, notificacoes: novo }));
              setMsg("Lembretes ativados.");
            })}>
            Ativar lembretes
          </button>
        </div>
      ) : (
        <>
          <p className="sec">
            {situacao.erro ? <span className="neg">Falha ao sincronizar: {situacao.erro}</span>
              : situacao.ultima ? `Ativos. ${situacao.agendados} aviso${situacao.agendados === 1 ? "" : "s"} agendado${situacao.agendados === 1 ? "" : "s"} (próximos ${DIAS_LEMBRETES} dias).`
              : "Ativos. Sincronizando…"}
          </p>
          <div className="botoes">
            <button className="botao" disabled={ocupado}
              onClick={() => rodar(async () => {
                await testarNotificacao(cfg);
                setMsg("Notificação de teste enviada. Ela mostra as contas que vencem amanhã (pode levar alguns segundos).");
              })}>
              Enviar notificação de teste
            </button>
            <button className="botao perigo" disabled={ocupado}
              onClick={() => confirm("Desativar os lembretes de vencimento neste aparelho?") && rodar(async () => {
                try {
                  await desativarNotificacoes(cfg);
                } finally {
                  // Quem desativou escolheu não usar: a oferta ao abrir o app não volta.
                  alterarUi((u) => ({ ...u, notificacoes: null, naoOferecerNotificacoes: true }));
                  registrarSituacao({ ultima: null, agendados: 0, erro: null });
                }
                setMsg("Lembretes desativados.");
              })}>
              Desativar
            </button>
          </div>
        </>
      )}
      {msg && <p className="aviso">{msg}</p>}
    </>
  );
}

function Seguranca() {
  const { bloquear, trocarPin, novoCodigoRecuperacao, temBiometria, ativarBiometria, desativarBiometria } = useApp();
  const [pinCodigo, setPinCodigo] = useState("");
  const [abertoCodigo, setAbertoCodigo] = useState(false);
  const [codigo, setCodigo] = useState<string | null>(null);
  const [aberto, setAberto] = useState(false);
  const [atual, setAtual] = useState("");
  const [novo, setNovo] = useState("");
  const [conf, setConf] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const pinProps = { type: "password", inputMode: "numeric", pattern: "[0-9]*", autoComplete: "off", maxLength: 8, className: "pin" } as const;
  const soNumeros = (f: (v: string) => void) => (e: React.ChangeEvent<HTMLInputElement>) => f(e.target.value.replace(/\D/g, ""));

  async function trocar() {
    if (!PIN_VALIDO.test(novo)) return setMsg("O novo PIN deve ter de 4 a 8 números.");
    if (novo !== conf) return setMsg("Os dois PINs novos não são iguais.");
    setOcupado(true);
    try {
      await trocarPin(atual, novo);
      setMsg("PIN trocado.");
      setAtual(""); setNovo(""); setConf(""); setAberto(false);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function gerarCodigo() {
    setOcupado(true);
    setMsg(null);
    try {
      setCodigo(await novoCodigoRecuperacao(pinCodigo));
      setPinCodigo("");
      setAbertoCodigo(false);
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  async function alternarBiometria() {
    setMsg(null);
    if (temBiometria) {
      if (!confirm("Desativar a entrada com Face ID/Touch ID? O app passa a pedir só o PIN.")) return;
      desativarBiometria();
      setMsg("Face ID/Touch ID desativado. Se quiser, apague a chave de acesso \"divaldojuniorcf.github.io\" no app Senhas.");
      return;
    }
    setOcupado(true);
    try {
      await ativarBiometria();
      setMsg("Pronto: na próxima abertura, o Face ID / Touch ID abre sozinho.");
    } catch (e) {
      setMsg((e as Error).message);
    } finally {
      setOcupado(false);
    }
  }

  return (
    <>
      <Faixa cor="tabela">Segurança</Faixa>
      <p className="ajuda">O app pede o PIN (ou o Face ID, se ativado) ao abrir e depois de 1 minuto em segundo plano. Os dados ficam cifrados no aparelho.</p>
      <div className="botoes">
        <button className="botao primario" disabled={ocupado} onClick={alternarBiometria}>
          {temBiometria ? "Desativar Face ID / Touch ID" : "Entrar com Face ID / Touch ID"}
        </button>
      </div>
      <p className="sec">{temBiometria ? "Ativado: na abertura, o Face ID / Touch ID abre sozinho (ou toque no botão). O PIN continua valendo." : "No iPhone, requer iOS 18 ou mais novo. O PIN continua valendo como alternativa."}</p>
      <div className="botoes">
        <button className="botao" onClick={bloquear}>Bloquear agora</button>
        <button className="botao" onClick={() => { setAberto(!aberto); setMsg(null); }}>Trocar PIN</button>
        <button className="botao" onClick={() => { setAbertoCodigo(!abertoCodigo); setCodigo(null); setMsg(null); }}>Novo código de recuperação</button>
      </div>
      {abertoCodigo && (
        <div>
          <p className="ajuda">Gera um código de recuperação novo. O antigo deixa de valer.</p>
          <label className="campo"><span>PIN atual</span><input {...pinProps} value={pinCodigo} onChange={soNumeros(setPinCodigo)} /></label>
          <div className="botoes"><button className="botao primario" disabled={ocupado || pinCodigo === ""} onClick={gerarCodigo}>{ocupado ? "Gerando…" : "Gerar código"}</button></div>
        </div>
      )}
      {codigo && (
        <div className="card" style={{ margin: "8px 0" }}>
          <div className="rotulo">Novo código de recuperação (guarde fora do app; ele só aparece agora)</div>
          <div className="valor" style={{ fontFamily: "ui-monospace, Menlo, monospace", fontSize: "13pt" }}>{codigo}</div>
          <div className="botoes">
            <button className="botao" onClick={() => navigator.clipboard.writeText(codigo).then(() => setMsg("Código copiado."), () => undefined)}>Copiar código</button>
            <button className="botao" onClick={() => setCodigo(null)}>Já guardei</button>
          </div>
        </div>
      )}
      {aberto && (
        <div>
          <label className="campo"><span>PIN atual</span><input {...pinProps} value={atual} onChange={soNumeros(setAtual)} /></label>
          <label className="campo"><span>Novo PIN (4 a 8 números)</span><input {...pinProps} value={novo} onChange={soNumeros(setNovo)} /></label>
          <label className="campo"><span>Repita o novo PIN</span><input {...pinProps} value={conf} onChange={soNumeros(setConf)} /></label>
          <div className="botoes"><button className="botao primario" disabled={ocupado} onClick={trocar}>{ocupado ? "Trocando…" : "Salvar novo PIN"}</button></div>
        </div>
      )}
      {msg && <p className="aviso">{msg}</p>}
    </>
  );
}

/** Limpar dados: apaga lançamentos, baixas e investimentos (regra em src/core/limpeza.ts). Pede o PIN. */
function LimparDados({ aoExportar }: { aoExportar: () => void }) {
  const { estado, conferirPin, substituirTudo } = useApp();
  const [aberto, setAberto] = useState(false);
  const [pin, setPin] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function apagar() {
    setMsg(null);
    setOcupado(true);
    try {
      await conferirPin(pin);
    } catch (e) {
      setOcupado(false);
      return setMsg(e instanceof PinIncorreto ? "PIN incorreto." : (e as Error).message);
    }
    setOcupado(false);
    if (!confirm(`Apagar ${resumoDaLimpeza(estado)}? Isso não pode ser desfeito (só com um backup).`)) return;
    substituirTudo(limparDados(estado));
    setPin("");
    setAberto(false);
    setMsg("Pronto: lançamentos, baixas e investimentos apagados. Categorias, limites, cartão, PIN e lembretes continuam.");
  }

  return (
    <>
      <div className="botoes">
        <button className="botao perigo" onClick={() => { setAberto(!aberto); setMsg(null); setPin(""); }}>Limpar dados</button>
      </div>
      {aberto && (
        <div className="card" style={{ margin: "8px 0" }}>
          <div className="rotulo">Limpar dados para recomeçar</div>
          <p className="ajuda" style={{ margin: "6px 0" }}>
            Apaga <b>{resumoDaLimpeza(estado)}</b>. Continuam: categorias, limites, dias do cartão, PIN, Face ID e lembretes.
            Não tem como desfazer: antes, salve um backup.
          </p>
          <div className="botoes"><button className="botao" onClick={aoExportar}>Exportar JSON antes (backup)</button></div>
          <label className="campo"><span>Digite o PIN para confirmar</span>
            <input className="pin" type="password" inputMode="numeric" pattern="[0-9]*" autoComplete="off" maxLength={8}
              value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} />
          </label>
          <div className="botoes">
            <button className="botao perigo" disabled={ocupado || pin === ""} onClick={() => void apagar()}>{ocupado ? "Conferindo…" : "Apagar tudo isso"}</button>
            <button className="botao" onClick={() => { setAberto(false); setPin(""); }}>Cancelar</button>
          </div>
        </div>
      )}
      {msg && <p className="aviso">{msg}</p>}
    </>
  );
}

export function Parametros() {
  const { estado, ui, alterarEstado, alterarUi, substituirTudo } = useApp();
  const p = estado.parametros;
  const [msg, setMsg] = useState<string | null>(null);
  const mudar = (parcial: Partial<P>) => alterarEstado((s) => ({ ...s, parametros: { ...s.parametros, ...parcial } }));

  async function rodar(f: () => Promise<void>) {
    setMsg(null);
    try {
      await f();
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMsg((e as Error).message);
    }
  }

  const exportar = () => rodar(async () => {
    await exportarJson(estado, ui.dataAnalise);
    alterarUi((u) => ({ ...u, ultimoBackup: new Date().toISOString() }));
  });

  const importarJson = () => rodar(async () => {
    const arq = await escolherArquivo(".json,application/json");
    if (!arq) return;
    const { estado: novo, dataAnalise } = await lerJson(arq);
    if (!confirm(`Substituir TODOS os dados atuais por: ${resumoDaImportacao(novo)}?`)) return;
    substituirTudo(novo, { dataAnalise });
    setMsg(`Importados: ${resumoDaImportacao(novo)}`);
  });

  const importarCsv = () => rodar(async () => {
    const arq = await escolherArquivo(".csv,text/csv");
    if (!arq) return;
    const r = await aplicarCsv(arq, estado);
    if (!confirm(`Importar ${r.descricao}?`)) return;
    substituirTudo(r.estado);
    setMsg(`Importado: ${r.descricao}.`);
  });

  return (
    <Tela titulo="Parâmetros e listas" ajuda="Campos e valores em roxo são editáveis. As listas abaixo alimentam os menus de categoria dos Lançamentos e o Dashboard.">
      <Faixa cor="tabela">Parâmetros gerais</Faixa>
      <label className="campo">
        <span>Data de hoje</span>
        <select value={p.hojeFixo === null ? "atual" : "fixa"}
          onChange={(e) => mudar({ hojeFixo: e.target.value === "atual" ? null : hojeDoAparelho() })}>
          <option value="atual">Data atual ({formatarData(hojeDoAparelho())})</option>
          <option value="fixa">Data fixa</option>
        </select>
      </label>
      {p.hojeFixo !== null && (
        <CampoData rotulo="Data fixa usada como Hoje" valor={p.hojeFixo} onChange={(v) => mudar({ hojeFixo: v ?? hojeDoAparelho() })} />
      )}
      <CampoNumero rotulo="Limite do Dashboard: acima dele, ATENÇÃO (saídas ÷ entradas)" sufixo="%" escala={100}
        valor={p.limiteComprometimento} onChange={(v) => v !== null && mudar({ limiteComprometimento: v })} />
      <CampoNumero rotulo="Limite do Posso comprar?: a partir dele, não pode" sufixo="%" escala={100}
        valor={limitePossoComprar(p)} onChange={(v) => v !== null && mudar({ limitePossoComprar: v })} />
      <CampoNumero inteiro rotulo="Dias da projeção de rendimentos" valor={p.diasProjecao} onChange={(v) => v !== null && mudar({ diasProjecao: v })} />

      <Faixa cor="tabela">Cartão de crédito</Faixa>
      <p className="ajuda">Compras no cartão (em Contas instantâneas e no Posso comprar?) entram na fatura: as feitas até o fechamento vencem no próximo vencimento; depois do fechamento, na fatura seguinte.</p>
      <div className="linha-campos">
        <CampoNumero inteiro rotulo="Dia do vencimento da fatura" valor={p.cartaoVencimento ?? null}
          onChange={(v) => mudar({ cartaoVencimento: v && v >= 1 && v <= 31 ? Math.trunc(v) : null })} />
        <CampoNumero inteiro rotulo="Dia do fechamento (opcional)" valor={p.cartaoFechamento ?? null}
          onChange={(v) => mudar({ cartaoFechamento: v && v >= 1 && v <= 31 ? Math.trunc(v) : null })} />
      </div>
      <p className="sec" style={{ marginTop: -6 }}>Sem o dia do fechamento, o app considera 7 dias antes do vencimento.</p>

      <ListaCategorias titulo="Categorias de saída" itens={p.categoriasSaida} onChange={(l) => mudar({ categoriasSaida: l })} />
      <ListaCategorias titulo="Categorias de entrada" itens={p.categoriasEntrada} onChange={(l) => mudar({ categoriasEntrada: l })} />
      <ListaCategorias titulo="Tipos de investimento" itens={p.tiposInvestimento?.length ? p.tiposInvestimento : TIPOS_INVESTIMENTO_PADRAO} onChange={(l) => mudar({ tiposInvestimento: l })} />
      <p className="ajuda">Obs.: 'Investimentos' = aportes (saída). 'Rendimentos de investimentos' = rendimentos no resgate (entrada). Mantenha esses nomes.</p>

      <Faixa cor="tabela">Backup e dados</Faixa>
      <p className="ajuda">
        Os dados ficam só neste aparelho. Exporte um backup com frequência e guarde no iCloud Drive ou no computador. O arquivo exportado não é cifrado: guarde-o em local seguro.
        {" "}Último backup: {ui.ultimoBackup ? formatarData(ui.ultimoBackup.slice(0, 10)) : "nunca"}.
      </p>
      <div className="botoes">
        <button className="botao primario" onClick={exportar}>Exportar JSON</button>
        <button className="botao" onClick={importarJson}>Importar JSON</button>
      </div>
      <p className="sec">Importar JSON aceita o backup do app e o dados.json da planilha (substitui todos os dados).</p>
      <div className="botoes">
        <button className="botao" onClick={() => rodar(() => exportarCsv(estado, "lancamentos"))}>CSV Lançamentos</button>
        <button className="botao" onClick={() => rodar(() => exportarCsv(estado, "investimentos"))}>CSV Investimentos</button>
        <button className="botao" onClick={() => rodar(() => exportarCsv(estado, "baixas"))}>CSV Baixas</button>
        <button className="botao" onClick={() => rodar(() => exportarCsv(estado, "parametros"))}>CSV Parâmetros</button>
      </div>
      <div className="botoes">
        <button className="botao" onClick={importarCsv}>Importar CSV</button>
      </div>
      <p className="sec">Importar CSV substitui só a tabela do arquivo (reconhecida pelo cabeçalho). Abre no Excel com acentos e vírgula decimal.</p>
      {msg && <p className="aviso">{msg}</p>}
      <LimparDados aoExportar={exportar} />

      <Lembretes />
      <Seguranca />
    </Tela>
  );
}
